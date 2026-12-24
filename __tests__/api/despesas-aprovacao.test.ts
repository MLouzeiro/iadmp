/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo } from '@/lib/escopo';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { exigeAprovacao, statusAposEdicao, statusInicial } from '@/lib/despesas-aprovacao';
import { travarPeriodo } from '@/lib/financeiro-periodo';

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
jest.mock('@/lib/escopo', () => ({ ...jest.requireActual('@/lib/escopo'), getEscopo: jest.fn() }));

jest.mock('@/lib/prisma', () => {
  const m = () => jest.fn();
  const prisma: Record<string, unknown> = {
    despesaPendente: { findUnique: m(), findMany: m(), create: m(), update: m(), updateMany: m() },
    configuracaoFinanceira: { findUnique: m(), upsert: m() },
    congregacao: { findFirst: m() },
    categoriaFinanceira: { findFirst: m() },
    eventoFinanceiro: { create: m() },
    fechamentoMensal: { findFirst: m() },
    auditLog: { create: m() },
  };
  prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
  return { prisma };
});

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const tesoureiro = { id: 'u-tes', role: 'ADMIN_IGREJA' };
const pastor = { id: 'u-pastor', role: 'PASTOR' };
const escopo = (user: { id: string }) => ({
  user, isMaster: false, modo: 'SINGLE', organizacaoId: 'org1', congregacaoId: 'c1', congregacoes: [],
});
const despesa = (extra: Record<string, unknown> = {}) => ({
  id: 'd1', organizacaoId: 'org1', congregacaoId: 'c1', descricao: 'Conserto do telhado',
  valor: new Prisma.Decimal('1500.00'), vencimento: new Date('2026-12-30T15:00:00Z'), status: 'AGUARDANDO_APROVACAO',
  categoriaFinanceiraId: 'cat1', fornecedor: 'Telhados ME', observacoes: null, dataPagamento: null,
  solicitanteId: 'u-tes', aprovadorId: null, aprovadaEm: null, motivoRejeicao: null, comprovante: null,
  pagoPorId: null, lancamentoId: null, createdAt: new Date(), updatedAt: new Date(), ...extra,
});

function req(method: string, body?: unknown) {
  return new NextRequest('http://localhost/x', {
    method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
}
const ctx = { params: Promise.resolve({ id: 'd1' }) };
const comoUsuario = (user: { id: string; role: string }) => {
  (requireAuth as jest.Mock).mockResolvedValue(user);
  (getEscopo as jest.Mock).mockResolvedValue(escopo(user));
};

beforeEach(() => {
  jest.clearAllMocks();
  comoUsuario(tesoureiro);
  (hasPermission as jest.Mock).mockResolvedValue(true);
  db.fechamentoMensal.findFirst.mockResolvedValue(null);
  db.configuracaoFinanceira.findUnique.mockResolvedValue({ valorAlcadaAprovacao: new Prisma.Decimal('1000.00') });
  db.despesaPendente.updateMany.mockResolvedValue({ count: 1 });
  db.despesaPendente.findUnique.mockResolvedValue(despesa());
  db.eventoFinanceiro.create.mockImplementation(async ({ data }) => ({ id: 'lanc1', ...data }));
});

describe('regras da alçada (lib)', () => {
  it('acima da alçada exige aprovação; igual ou abaixo não; sem alçada nunca', () => {
    expect(exigeAprovacao('1000.01', '1000')).toBe(true);
    expect(exigeAprovacao('1000.00', '1000')).toBe(false);
    expect(exigeAprovacao('999999', null)).toBe(false);
    expect(statusInicial('1500', '1000')).toBe('AGUARDANDO_APROVACAO');
    expect(statusInicial('500', '1000')).toBe('PENDENTE');
  });

  it('mudar o valor de uma APROVADA a reenvia para aprovação; editar outro campo não', () => {
    expect(statusAposEdicao({ status: 'APROVADA', valor: '1500' }, 1800, '1000')).toEqual({ status: 'AGUARDANDO_APROVACAO', limparAprovacao: true });
    expect(statusAposEdicao({ status: 'APROVADA', valor: '1500' }, undefined, '1000')).toEqual({ status: 'APROVADA', limparAprovacao: false });
    expect(statusAposEdicao({ status: 'REJEITADA', valor: '1500' }, undefined, '1000').status).toBe('AGUARDANDO_APROVACAO');
    expect(statusAposEdicao({ status: 'APROVADA', valor: '1500' }, 800, '1000').status).toBe('PENDENTE');
  });

  it('travarPeriodo pega a trava transacional da organização e ignora clientes sem $executeRaw', async () => {
    const executeRaw = jest.fn().mockResolvedValue(1);
    await travarPeriodo({ $executeRaw: executeRaw }, 'org1');
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(executeRaw.mock.calls[0].slice(1)).toEqual(['periodo:org1']);
    await expect(travarPeriodo({}, 'org1')).resolves.toBeUndefined();
    await expect(travarPeriodo({ $executeRaw: executeRaw }, null)).resolves.toBeUndefined();
    expect(executeRaw).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/financeiro/despesas-pendentes (status pela alçada)', () => {
  beforeEach(() => {
    db.congregacao.findFirst.mockResolvedValue({ id: 'c1' });
    db.categoriaFinanceira.findFirst.mockResolvedValue({ id: 'cat1' });
    db.despesaPendente.create.mockImplementation(async ({ data }) => ({ id: 'd1', ...data, vencimento: new Date('2026-12-30T15:00:00Z') }));
  });

  it('acima da alçada nasce AGUARDANDO_APROVACAO com o solicitante gravado', async () => {
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/route');
    const res = await POST(req('POST', { descricao: 'Telhado', valor: 1500, vencimento: '2026-12-30', congregacaoId: 'c1' }));
    expect(res.status).toBe(201);
    expect(db.despesaPendente.create.mock.calls[0][0].data).toMatchObject({ status: 'AGUARDANDO_APROVACAO', solicitanteId: 'u-tes' });
  });

  it('não aceita nascer PAGA (pagar tem rota própria com comprovante)', async () => {
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/route');
    const res = await POST(req('POST', { descricao: 'Luz', valor: 100, vencimento: '2026-12-30', congregacaoId: 'c1', status: 'PAGA' }));
    expect(res.status).toBe(400);
    expect(db.despesaPendente.create).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/financeiro/despesas-pendentes/[id]/aprovar', () => {
  it('sem financeiro:aprovar → 403', async () => {
    comoUsuario(pastor);
    (hasPermission as jest.Mock).mockImplementation(async (_u: string, _m: string, acao: string) => acao !== 'aprovar');
    const { PATCH } = await import('@/app/api/financeiro/despesas-pendentes/[id]/aprovar/route');
    expect((await PATCH(req('PATCH', { decisao: 'APROVAR' }), ctx)).status).toBe(403);
    expect(db.despesaPendente.updateMany).not.toHaveBeenCalled();
  });

  it('o solicitante não aprova a própria despesa (segregação) → 403', async () => {
    const { PATCH } = await import('@/app/api/financeiro/despesas-pendentes/[id]/aprovar/route');
    const res = await PATCH(req('PATCH', { decisao: 'APROVAR' }), ctx);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/segregação/);
  });

  it('outra pessoa com financeiro:aprovar aprova → APROVADA e auditoria', async () => {
    comoUsuario(pastor);
    db.despesaPendente.findUnique
      .mockResolvedValueOnce(despesa())
      .mockResolvedValueOnce(despesa({ status: 'APROVADA', aprovadorId: 'u-pastor', aprovadaEm: new Date() }));
    const { PATCH } = await import('@/app/api/financeiro/despesas-pendentes/[id]/aprovar/route');
    const res = await PATCH(req('PATCH', { decisao: 'APROVAR' }), ctx);
    expect(res.status).toBe(200);
    expect(db.despesaPendente.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'd1', status: 'AGUARDANDO_APROVACAO' },
      data: { status: 'APROVADA', aprovadorId: 'u-pastor' },
    });
    expect((writeAudit as jest.Mock).mock.calls[0][0]).toMatchObject({ acao: 'APROVACAO_DESPESA' });
  });

  it('rejeitar exige motivo → 400; com motivo grava REJEITADA e audita o motivo', async () => {
    comoUsuario(pastor);
    const { PATCH } = await import('@/app/api/financeiro/despesas-pendentes/[id]/aprovar/route');
    expect((await PATCH(req('PATCH', { decisao: 'REJEITAR' }), ctx)).status).toBe(400);

    const res = await PATCH(req('PATCH', { decisao: 'REJEITAR', motivo: 'Orçamento acima do mercado' }), ctx);
    expect(res.status).toBe(200);
    expect(db.despesaPendente.updateMany.mock.calls[0][0].data).toMatchObject({ status: 'REJEITADA', motivoRejeicao: 'Orçamento acima do mercado' });
    expect((writeAudit as jest.Mock).mock.calls[0][0]).toMatchObject({ acao: 'REJEICAO_DESPESA', detalhes: { motivo: 'Orçamento acima do mercado' } });
  });

  it('despesa de outra congregação → 403 (escopo)', async () => {
    comoUsuario(pastor);
    db.despesaPendente.findUnique.mockResolvedValue(despesa({ congregacaoId: 'c-outra' }));
    const { PATCH } = await import('@/app/api/financeiro/despesas-pendentes/[id]/aprovar/route');
    expect((await PATCH(req('PATCH', { decisao: 'APROVAR' }), ctx)).status).toBe(403);
  });
});

describe('POST /api/financeiro/despesas-pendentes/[id]/pagar', () => {
  const comprovante = '/api/uploads/org1/comprovantes/nota.pdf';

  it('acima da alçada sem aprovação → 400 e nenhum lançamento', async () => {
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/[id]/pagar/route');
    const res = await POST(req('POST', { dataPagamento: '2026-12-28', comprovante }), ctx);
    expect(res.status).toBe(400);
    expect(db.eventoFinanceiro.create).not.toHaveBeenCalled();
  });

  it('PENDENTE que ficou acima de uma alçada nova também exige aprovação', async () => {
    db.despesaPendente.findUnique.mockResolvedValue(despesa({ status: 'PENDENTE' }));
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/[id]/pagar/route');
    expect((await POST(req('POST', { dataPagamento: '2026-12-28', comprovante }), ctx)).status).toBe(400);
  });

  it('sem comprovante → 400', async () => {
    db.despesaPendente.findUnique.mockResolvedValue(despesa({ status: 'APROVADA' }));
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/[id]/pagar/route');
    const res = await POST(req('POST', { dataPagamento: '2026-12-28' }), ctx);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/comprovante/i);
  });

  it('aprovada com comprovante → lança SAÍDA no caixa e marca PAGA', async () => {
    db.despesaPendente.findUnique
      .mockResolvedValueOnce(despesa({ status: 'APROVADA' }))
      .mockResolvedValueOnce(despesa({ status: 'PAGA', lancamentoId: 'lanc1' }));
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/[id]/pagar/route');
    const res = await POST(req('POST', { dataPagamento: '2026-12-28', comprovante }), ctx);
    expect(res.status).toBe(200);
    expect(db.eventoFinanceiro.create.mock.calls[0][0].data).toMatchObject({
      organizacaoId: 'org1', congregacaoId: 'c1', valor: '1500.00', generoMovimentacao: 'SAIDA', categoria: 'DESPESA', comprovante,
    });
    expect(db.despesaPendente.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'd1', status: 'APROVADA' },
      data: { status: 'PAGA', lancamentoId: 'lanc1', pagoPorId: 'u-tes' },
    });
  });

  it('período fechado → 400 e nada é gravado', async () => {
    db.despesaPendente.findUnique.mockResolvedValue(despesa({ status: 'APROVADA' }));
    db.fechamentoMensal.findFirst.mockResolvedValue({ id: 'f1' });
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/[id]/pagar/route');
    const res = await POST(req('POST', { dataPagamento: '2026-11-28', comprovante }), ctx);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Período fechado/);
    expect(db.eventoFinanceiro.create).not.toHaveBeenCalled();
  });

  it('sem sessão → 401', async () => {
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    const { POST } = await import('@/app/api/financeiro/despesas-pendentes/[id]/pagar/route');
    expect((await POST(req('POST', { dataPagamento: '2026-12-28', comprovante }), ctx)).status).toBe(401);
  });
});

describe('PATCH /api/financeiro/configuracao (alçada)', () => {
  it('quem não tem financeiro:aprovar não altera a alçada → 403', async () => {
    (hasPermission as jest.Mock).mockImplementation(async (_u: string, _m: string, acao: string) => acao !== 'aprovar');
    const { PATCH } = await import('@/app/api/financeiro/configuracao/route');
    const res = await PATCH(req('PATCH', { valorAlcadaAprovacao: 50000 }));
    expect(res.status).toBe(403);
    expect(db.configuracaoFinanceira.upsert).not.toHaveBeenCalled();
  });
});
