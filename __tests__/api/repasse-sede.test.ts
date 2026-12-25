/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo, getEscopoOrganizacao } from '@/lib/escopo';
import { prisma } from '@/lib/prisma';
import { calcularValorRepasse, gerarRepasseDoMes } from '@/lib/repasse-sede';

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
  requireSuperAdmin: jest.fn(),
  canAssignRole: jest.fn(),
  canManageOrganization: jest.fn(),
  getUserPermissions: jest.fn().mockResolvedValue([]),
  getUserOrganizations: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/lib/audit', () => ({ writeAudit: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/escopo', () => ({ ...jest.requireActual('@/lib/escopo'), getEscopo: jest.fn(), getEscopoOrganizacao: jest.fn() }));

jest.mock('@/lib/prisma', () => {
  const m = () => jest.fn();
  const prisma: Record<string, unknown> = {
    organizacao: { findUnique: m(), findFirst: m() },
    configuracaoFinanceira: { findUnique: m(), upsert: m() },
    eventoFinanceiro: { aggregate: m(), create: m() },
    repasseSede: { findUnique: m(), findMany: m(), upsert: m(), updateMany: m() },
    categoriaFinanceira: { findUnique: m(), create: m() },
    contaContabil: { findFirst: m() },
    fechamentoMensal: { findFirst: m(), findUnique: m() },
    auditLog: { create: m() },
  };
  prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
  return { prisma };
});

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const tesoureiro = { id: 'u-tes', role: 'FINANCEIRO' };
const master = { id: 'u-master', role: 'SUPER_ADMIN' };
const escopoIgreja = { user: tesoureiro, isMaster: false, modo: 'SINGLE', organizacaoId: 'org-a', congregacaoId: 'c1', congregacoes: [] };

function req(method: string, body?: unknown, url = 'http://localhost/x') {
  return new NextRequest(url, {
    method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
}
const repassePendente = (extra: Record<string, unknown> = {}) => ({
  id: 'r1', organizacaoId: 'org-a', sedeId: 'org-sede', anoMes: '2026-11', baseTipo: 'DIZIMO',
  base: new Prisma.Decimal('10000.00'), percentual: new Prisma.Decimal('10.00'), valor: new Prisma.Decimal('1000.00'),
  status: 'PENDENTE', pagoEm: null, comprovante: null, organizacao: { nome: 'IADMP - Vila Sarney' },
  createdAt: new Date(), updatedAt: new Date(), ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  (requireAuth as jest.Mock).mockResolvedValue(tesoureiro);
  (hasPermission as jest.Mock).mockResolvedValue(true);
  (getEscopo as jest.Mock).mockResolvedValue(escopoIgreja);
  (getEscopoOrganizacao as jest.Mock).mockImplementation(async () => {
    const user = await (requireAuth as jest.Mock)();
    return { user, isMaster: false, organizacaoId: 'org-a' };
  });
  db.organizacao.findUnique.mockResolvedValue({ id: 'org-a', sede: false });
  db.organizacao.findFirst.mockResolvedValue({ id: 'org-sede' });
  db.configuracaoFinanceira.findUnique.mockResolvedValue({ percentualRepasse: new Prisma.Decimal('10'), baseRepasse: 'DIZIMO' });
  db.eventoFinanceiro.aggregate.mockResolvedValue({ _sum: { valor: new Prisma.Decimal('12345.67') } });
  db.repasseSede.findUnique.mockResolvedValue(null);
  db.repasseSede.upsert.mockImplementation(async ({ create }) => ({ id: 'r1', ...create }));
  db.repasseSede.updateMany.mockResolvedValue({ count: 1 });
  db.fechamentoMensal.findFirst.mockResolvedValue(null);
  db.categoriaFinanceira.findUnique.mockResolvedValue(null);
  db.contaContabil.findFirst.mockResolvedValue({ id: 'conta' });
  db.categoriaFinanceira.create.mockImplementation(async ({ data }) => ({ id: `cat-${data.organizacaoId}` }));
  db.eventoFinanceiro.create.mockImplementation(async ({ data }) => ({ id: `lanc-${data.generoMovimentacao}` }));
});

describe('cálculo do repasse (lib)', () => {
  it('valor = base × percentual / 100, arredondado a centavos', () => {
    expect(calcularValorRepasse('12345.67', '10').toFixed(2)).toBe('1234.57');
    expect(calcularValorRepasse('100.05', '10').toFixed(2)).toBe('10.01'); // 10,005 → 10,01 (meio para cima)
    expect(calcularValorRepasse('0', '10').toFixed(2)).toBe('0.00');
  });

  it('gera o repasse com a base de dízimos do mês, sem contar repasses recebidos', async () => {
    const r = await gerarRepasseDoMes(db as never, { organizacaoId: 'org-a', anoMes: '2026-11' });
    expect(r.motivo).toBeNull();
    expect(db.eventoFinanceiro.aggregate.mock.calls[0][0].where).toMatchObject({
      organizacaoId: 'org-a', generoMovimentacao: 'ENTRADA', categoria: 'DIZIMO', repasseSede: { is: null },
    });
    expect(db.repasseSede.upsert.mock.calls[0][0].create).toMatchObject({
      organizacaoId: 'org-a', sedeId: 'org-sede', anoMes: '2026-11', base: '12345.67', percentual: '10.00', valor: '1234.57', status: 'PENDENTE',
    });
  });

  it('base DIZIMO_OFERTA soma dízimos e ofertas', async () => {
    db.configuracaoFinanceira.findUnique.mockResolvedValue({ percentualRepasse: new Prisma.Decimal('5'), baseRepasse: 'DIZIMO_OFERTA' });
    await gerarRepasseDoMes(db as never, { organizacaoId: 'org-a', anoMes: '2026-11' });
    expect(db.eventoFinanceiro.aggregate.mock.calls[0][0].where.categoria).toEqual({ in: ['DIZIMO', 'OFERTA'] });
  });

  it('a sede não gera repasse para si mesma', async () => {
    db.organizacao.findUnique.mockResolvedValue({ id: 'org-sede', sede: true });
    const r = await gerarRepasseDoMes(db as never, { organizacaoId: 'org-sede', anoMes: '2026-11' });
    expect(r.repasse).toBeNull();
    expect(db.repasseSede.upsert).not.toHaveBeenCalled();
  });

  it('sem percentual ou sem sede cadastrada não gera repasse', async () => {
    db.configuracaoFinanceira.findUnique.mockResolvedValue({ percentualRepasse: null, baseRepasse: 'DIZIMO' });
    expect((await gerarRepasseDoMes(db as never, { organizacaoId: 'org-a', anoMes: '2026-11' })).motivo).toMatch(/Percentual/);
    db.configuracaoFinanceira.findUnique.mockResolvedValue({ percentualRepasse: new Prisma.Decimal('10'), baseRepasse: 'DIZIMO' });
    db.organizacao.findFirst.mockResolvedValue(null);
    expect((await gerarRepasseDoMes(db as never, { organizacaoId: 'org-a', anoMes: '2026-11' })).motivo).toMatch(/sede/);
    expect(db.repasseSede.upsert).not.toHaveBeenCalled();
  });

  it('repasse já PAGO nunca é recalculado', async () => {
    db.repasseSede.findUnique.mockResolvedValue(repassePendente({ status: 'PAGO' }));
    const r = await gerarRepasseDoMes(db as never, { organizacaoId: 'org-a', anoMes: '2026-11' });
    expect(r.repasse).toMatchObject({ status: 'PAGO' });
    expect(db.repasseSede.upsert).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/financeiro/repasses/[id]/pagar', () => {
  const ctx = { params: Promise.resolve({ id: 'r1' }) };

  it('gera os 2 lançamentos espelhados (saída na igreja, entrada na sede) e marca PAGO', async () => {
    db.repasseSede.findUnique
      .mockResolvedValueOnce(repassePendente())
      .mockResolvedValueOnce(repassePendente({ status: 'PAGO', lancamentoOrigemId: 'lanc-SAIDA', lancamentoSedeId: 'lanc-ENTRADA' }));
    const { PATCH } = await import('@/app/api/financeiro/repasses/[id]/pagar/route');
    const res = await PATCH(req('PATCH', { dataPagamento: '2026-12-10' }), ctx);
    expect(res.status).toBe(200);
    const criados = db.eventoFinanceiro.create.mock.calls.map((c) => c[0].data);
    expect(criados).toEqual([
      expect.objectContaining({ organizacaoId: 'org-a', generoMovimentacao: 'SAIDA', valor: '1000.00', categoriaFinanceiraId: 'cat-org-a' }),
      expect.objectContaining({ organizacaoId: 'org-sede', generoMovimentacao: 'ENTRADA', valor: '1000.00', categoriaFinanceiraId: 'cat-org-sede' }),
    ]);
    expect(db.repasseSede.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'r1', status: 'PENDENTE' },
      data: { status: 'PAGO', lancamentoOrigemId: 'lanc-SAIDA', lancamentoSedeId: 'lanc-ENTRADA' },
    });
  });

  it('período fechado na sede também bloqueia (400) e nada é lançado', async () => {
    db.repasseSede.findUnique.mockResolvedValue(repassePendente());
    db.fechamentoMensal.findFirst.mockImplementation(async ({ where }) => (where.organizacaoId === 'org-sede' ? { id: 'f' } : null));
    const { PATCH } = await import('@/app/api/financeiro/repasses/[id]/pagar/route');
    const res = await PATCH(req('PATCH', { dataPagamento: '2026-12-10' }), ctx);
    expect(res.status).toBe(400);
    expect(db.eventoFinanceiro.create).not.toHaveBeenCalled();
  });

  it('igreja que não é a de origem não paga o repasse de outra → 403', async () => {
    db.repasseSede.findUnique.mockResolvedValue(repassePendente({ organizacaoId: 'org-outra' }));
    const { PATCH } = await import('@/app/api/financeiro/repasses/[id]/pagar/route');
    expect((await PATCH(req('PATCH', { dataPagamento: '2026-12-10' }), ctx)).status).toBe(403);
    expect(db.eventoFinanceiro.create).not.toHaveBeenCalled();
  });

  it('repasse já pago → 400', async () => {
    db.repasseSede.findUnique.mockResolvedValue(repassePendente({ status: 'PAGO' }));
    const { PATCH } = await import('@/app/api/financeiro/repasses/[id]/pagar/route');
    expect((await PATCH(req('PATCH', { dataPagamento: '2026-12-10' }), ctx)).status).toBe(400);
  });
});

describe('GET /api/financeiro/repasses (escopo)', () => {
  beforeEach(() => db.repasseSede.findMany.mockResolvedValue([]));

  it('a igreja vê só o que envia ou (se sede) recebe', async () => {
    const { GET } = await import('@/app/api/financeiro/repasses/route');
    expect((await GET(req('GET', undefined, 'http://localhost/api/financeiro/repasses?organizacaoId=org-outra'))).status).toBe(200);
    expect(db.repasseSede.findMany.mock.calls[0][0].where.OR).toEqual([{ organizacaoId: 'org-a' }, { sedeId: 'org-a' }]);
  });

  it('sem financeiro:visualizar → 403; sem sessão → 401', async () => {
    (hasPermission as jest.Mock).mockResolvedValue(false);
    const { GET } = await import('@/app/api/financeiro/repasses/route');
    expect((await GET(req('GET'))).status).toBe(403);
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await GET(req('GET'))).status).toBe(401);
  });
});

describe('POST /api/financeiro/repasses (gerar para mês fechado)', () => {
  it('mês ainda aberto → 400', async () => {
    db.fechamentoMensal.findUnique.mockResolvedValue({ status: 'ABERTO' });
    const { POST } = await import('@/app/api/financeiro/repasses/route');
    expect((await POST(req('POST', { anoMes: '2026-11' }))).status).toBe(400);
    expect(db.repasseSede.upsert).not.toHaveBeenCalled();
  });

  it('mês fechado → gera para a própria organização (ignora outra no body do não-master)', async () => {
    db.fechamentoMensal.findUnique.mockResolvedValue({ status: 'FECHADO' });
    const { POST } = await import('@/app/api/financeiro/repasses/route');
    expect((await POST(req('POST', { anoMes: '2026-11' }))).status).toBe(201);
    expect(db.repasseSede.upsert.mock.calls[0][0].create.organizacaoId).toBe('org-a');
    expect((await POST(req('POST', { anoMes: '2026-11', organizacaoId: 'org-outra' }))).status).toBe(403);
  });
});

describe('PATCH /api/financeiro/configuracao (repasse)', () => {
  it('só o MASTER define o percentual de repasse', async () => {
    const { PATCH } = await import('@/app/api/financeiro/configuracao/route');
    expect((await PATCH(req('PATCH', { percentualRepasse: 0 }))).status).toBe(403);
    expect(db.configuracaoFinanceira.upsert).not.toHaveBeenCalled();
  });

  it('MASTER grava percentual e base', async () => {
    (requireAuth as jest.Mock).mockResolvedValue(master);
    (getEscopo as jest.Mock).mockResolvedValue({ ...escopoIgreja, user: master, isMaster: true });
    db.configuracaoFinanceira.upsert.mockImplementation(async ({ create }) => ({
      id: 'cfg', fundoReservaMetaMeses: 6, fundoReservaAtual: 0, despesaFixaMensal: 0, mesesHistorico: 6, updatedAt: new Date(), ...create,
    }));
    const { PATCH } = await import('@/app/api/financeiro/configuracao/route');
    const res = await PATCH(req('PATCH', { percentualRepasse: 10, baseRepasse: 'DIZIMO_OFERTA', organizacaoId: 'org-a' }));
    expect(res.status).toBe(200);
    expect(db.configuracaoFinanceira.upsert.mock.calls[0][0].update).toMatchObject({ percentualRepasse: 10, baseRepasse: 'DIZIMO_OFERTA' });
  });
});
