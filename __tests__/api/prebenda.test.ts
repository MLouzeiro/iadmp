/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo } from '@/lib/escopo';
import { prisma } from '@/lib/prisma';
import sugerida from '@/data/tabela-fiscal-sugerida.json';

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
    beneficiario: { findMany: m(), findUnique: m(), create: m(), update: m() },
    tabelaFiscal: { findMany: m(), findUnique: m(), upsert: m() },
    pagamentoPrebenda: { findMany: m(), findUnique: m(), findFirst: m(), create: m(), delete: m(), updateMany: m() },
    eventoFinanceiro: { create: m(), delete: m() },
    categoriaFinanceira: { findUnique: m(), create: m() },
    contaContabil: { findFirst: m() },
    fechamentoMensal: { findFirst: m() },
    organizacao: { findFirst: m(), findUnique: m() },
    configuracaoFinanceira: { findUnique: m() },
    auditLog: { create: m() },
  };
  prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
  return { prisma };
});

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const tesoureiro = { id: 'u1', role: 'ADMIN_IGREJA' };
const escopoOrg = { user: tesoureiro, isMaster: false, modo: 'SINGLE', organizacaoId: 'org1', congregacaoId: 'c1', congregacoes: [] };
const tabela2026 = {
  ...sugerida, id: 't26',
  deducaoDependente: new Prisma.Decimal(sugerida.deducaoDependente),
  descontoSimplificado: new Prisma.Decimal(sugerida.descontoSimplificado),
  minimoRetencao: new Prisma.Decimal(10), inssAliquota: new Prisma.Decimal(11), inssTeto: new Prisma.Decimal(sugerida.inssTeto),
  conferida: false, conferidaPorId: null, conferidaEm: null, createdAt: new Date(), updatedAt: new Date(),
};
const pastor = {
  id: 'b1', organizacaoId: 'org1', nome: 'Pr. João da Silva', cpf: '52998224725', tipo: 'PASTOR',
  dependentes: 0, reterInss: false, valorPadrao: null, ativo: true, createdAt: new Date(), updatedAt: new Date(),
};

function json(url: string, method: string, body?: unknown) {
  return new NextRequest(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  jest.clearAllMocks();
  (requireAuth as jest.Mock).mockResolvedValue(tesoureiro);
  (hasPermission as jest.Mock).mockResolvedValue(true);
  (getEscopo as jest.Mock).mockResolvedValue(escopoOrg);
  db.fechamentoMensal.findFirst.mockResolvedValue(null);
  db.tabelaFiscal.findUnique.mockResolvedValue(tabela2026);
  db.beneficiario.findUnique.mockResolvedValue(pastor);
  db.categoriaFinanceira.findUnique.mockResolvedValue({ id: 'cat-prebenda' });
  db.eventoFinanceiro.create.mockImplementation(async ({ data }) => ({ id: 'lanc1', ...data }));
  db.pagamentoPrebenda.findUnique.mockResolvedValue(null);
  db.pagamentoPrebenda.findFirst.mockResolvedValue(null);
  db.pagamentoPrebenda.updateMany.mockImplementation(async ({ where }) => ({ count: Array.isArray(where?.id?.in) ? where.id.in.length : 1 }));
  db.pagamentoPrebenda.create.mockImplementation(async ({ data }) => ({ id: 'pp1', createdAt: new Date(), updatedAt: new Date(), recolhidoEm: null, recolhimentoLancamentoId: null, ...data }));
});

describe('/api/financeiro/prebenda/beneficiarios', () => {
  it('403 sem financeiro:aprovar', async () => {
    (hasPermission as jest.Mock).mockResolvedValue(false);
    const { GET } = await import('@/app/api/financeiro/prebenda/beneficiarios/route');
    const res = await GET(new NextRequest('http://localhost/api/financeiro/prebenda/beneficiarios'));
    expect(res.status).toBe(403);
    expect(hasPermission).toHaveBeenCalledWith('u1', 'financeiro', 'aprovar');
  });

  it('401 sem sessão', async () => {
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    const { GET } = await import('@/app/api/financeiro/prebenda/beneficiarios/route');
    expect((await GET(new NextRequest('http://localhost/x'))).status).toBe(401);
  });

  it('CPF inválido → 400', async () => {
    const { POST } = await import('@/app/api/financeiro/prebenda/beneficiarios/route');
    const res = await POST(json('http://localhost/x', 'POST', { nome: 'Pr. João', cpf: '529.982.247-24' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/CPF inválido/);
    expect(db.beneficiario.create).not.toHaveBeenCalled();
  });

  it('cadastra na organização do escopo e nunca devolve o CPF completo', async () => {
    db.organizacao.findFirst.mockResolvedValue({ id: 'org1' });
    db.beneficiario.create.mockImplementation(async ({ data }) => ({ ...pastor, ...data }));
    const { POST, GET } = await import('@/app/api/financeiro/prebenda/beneficiarios/route');
    const res = await POST(json('http://localhost/x', 'POST', { nome: 'Pr. João da Silva', cpf: '529.982.247-25', organizacaoId: 'org-outra' }));
    expect(res.status).toBe(201);
    expect(db.beneficiario.create.mock.calls[0][0].data).toMatchObject({ organizacaoId: 'org1', cpf: '52998224725' });
    expect((await res.json()).cpf).toBe('***.982.247-**');

    db.beneficiario.findMany.mockResolvedValue([pastor]);
    const lista = await (await GET(new NextRequest('http://localhost/x'))).json();
    expect(JSON.stringify(lista)).not.toContain('52998224725');
    expect(lista[0].cpf).toBe('***.982.247-**');
  });
});

describe('/api/financeiro/prebenda/pagamentos', () => {
  const corpo = { beneficiarioId: 'b1', competencia: '2026-11', dataPagamento: '2026-11-30', valorBruto: 6000 };

  it('registra o pagamento: lançamento do LÍQUIDO e cálculo congelado', async () => {
    const { POST } = await import('@/app/api/financeiro/prebenda/pagamentos/route');
    const res = await POST(json('http://localhost/x', 'POST', corpo));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.calculo).toMatchObject({ irrf: '394.54', liquido: '5605.46' });
    expect(body.tabelaConferida).toBe(false);
    expect(body.aviso).toMatch(/contador/);
    expect(db.eventoFinanceiro.create.mock.calls[0][0].data).toMatchObject({
      organizacaoId: 'org1', valor: '5605.46', generoMovimentacao: 'SAIDA', categoriaFinanceiraId: 'cat-prebenda',
    });
    expect(db.pagamentoPrebenda.create.mock.calls[0][0].data).toMatchObject({
      competencia: '2026-11', valorBruto: '6000.00', irrf: '394.54', liquido: '5605.46', lancamentoId: 'lanc1', tabelaAno: 2026,
    });
  });

  it('competência paga em mês fechado → 400, sem gravar', async () => {
    db.fechamentoMensal.findFirst.mockResolvedValue({ id: 'f1' });
    const { POST } = await import('@/app/api/financeiro/prebenda/pagamentos/route');
    const res = await POST(json('http://localhost/x', 'POST', corpo));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/fechado/i);
    expect(db.eventoFinanceiro.create).not.toHaveBeenCalled();
  });

  it('não duplica pagamento da mesma competência', async () => {
    db.pagamentoPrebenda.findFirst.mockResolvedValue({ id: 'pp-antigo' });
    const { POST } = await import('@/app/api/financeiro/prebenda/pagamentos/route');
    const res = await POST(json('http://localhost/x', 'POST', corpo));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Já existe pagamento/);
    expect(db.eventoFinanceiro.create).not.toHaveBeenCalled();
  });

  it('sem tabela fiscal do ano → 400 orientando o cadastro', async () => {
    db.tabelaFiscal.findUnique.mockResolvedValue(null);
    const { POST } = await import('@/app/api/financeiro/prebenda/pagamentos/route');
    const res = await POST(json('http://localhost/x', 'POST', corpo));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/tabela fiscal de 2026/);
  });

  it('beneficiário de outra organização → 403', async () => {
    db.beneficiario.findUnique.mockResolvedValue({ ...pastor, organizacaoId: 'org-outra' });
    const { POST } = await import('@/app/api/financeiro/prebenda/pagamentos/route');
    expect((await POST(json('http://localhost/x', 'POST', corpo))).status).toBe(403);
  });
});

describe('/api/financeiro/prebenda/recolhimentos', () => {
  it('soma IRRF + INSS pendentes do mês num único lançamento e marca RECOLHIDO', async () => {
    db.pagamentoPrebenda.findMany.mockResolvedValue([
      { id: 'p1', dataPagamento: new Date('2026-11-30T15:00:00Z'), irrf: new Prisma.Decimal('394.54'), inss: new Prisma.Decimal(0) },
      { id: 'p2', dataPagamento: new Date('2026-11-30T15:00:00Z'), irrf: new Prisma.Decimal('100.00'), inss: new Prisma.Decimal('110.00') },
    ]);
    const { POST } = await import('@/app/api/financeiro/prebenda/recolhimentos/route');
    const res = await POST(json('http://localhost/x', 'POST', { mesPagamento: '2026-11', dataRecolhimento: '2026-12-18' }));
    expect(res.status).toBe(201);
    expect((await res.json()).total).toBe('604.54');
    expect(db.eventoFinanceiro.create.mock.calls[0][0].data).toMatchObject({ valor: '604.54', generoMovimentacao: 'SAIDA' });
    expect(db.pagamentoPrebenda.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: { in: ['p1', 'p2'] }, status: 'PAGO' },
      data: { status: 'RECOLHIDO', recolhimentoLancamentoId: 'lanc1' },
    });
  });

  it('recolhimento concorrente (já recolhido por outra operação) → 409 e nada é gravado', async () => {
    db.pagamentoPrebenda.findMany.mockResolvedValue([
      { id: 'p1', dataPagamento: new Date('2026-11-30T15:00:00Z'), irrf: new Prisma.Decimal('394.54'), inss: new Prisma.Decimal(0) },
    ]);
    db.pagamentoPrebenda.updateMany.mockResolvedValue({ count: 0 });
    const { POST } = await import('@/app/api/financeiro/prebenda/recolhimentos/route');
    const res = await POST(json('http://localhost/x', 'POST', { mesPagamento: '2026-11', dataRecolhimento: '2026-12-18' }));
    expect(res.status).toBe(409);
  });

  it('mês sem pendências → 400', async () => {
    db.pagamentoPrebenda.findMany.mockResolvedValue([]);
    const { POST } = await import('@/app/api/financeiro/prebenda/recolhimentos/route');
    const res = await POST(json('http://localhost/x', 'POST', { mesPagamento: '2026-10', dataRecolhimento: '2026-11-18' }));
    expect(res.status).toBe(400);
  });
});

describe('/api/financeiro/prebenda/pagamentos/[id] (cancelar)', () => {
  it('não cancela pagamento já recolhido', async () => {
    db.pagamentoPrebenda.findUnique.mockResolvedValue({ id: 'pp1', organizacaoId: 'org1', status: 'RECOLHIDO', dataPagamento: new Date(), lancamentoId: 'l1' });
    const { DELETE } = await import('@/app/api/financeiro/prebenda/pagamentos/[id]/route');
    const res = await DELETE(new NextRequest('http://localhost/x', { method: 'DELETE' }), { params: Promise.resolve({ id: 'pp1' }) });
    expect(res.status).toBe(400);
    expect(db.pagamentoPrebenda.updateMany).not.toHaveBeenCalled();
  });

  it('cancela logicamente (CANCELADO + motivo) e remove o lançamento do líquido', async () => {
    db.pagamentoPrebenda.findUnique.mockResolvedValue({ id: 'pp1', organizacaoId: 'org1', status: 'PAGO', dataPagamento: new Date(), lancamentoId: 'l1' });
    const { DELETE } = await import('@/app/api/financeiro/prebenda/pagamentos/[id]/route');
    const req = new NextRequest('http://localhost/x', { method: 'DELETE', body: JSON.stringify({ motivo: 'Valor errado' }), headers: { 'content-type': 'application/json' } });
    const res = await DELETE(req, { params: Promise.resolve({ id: 'pp1' }) });
    expect(res.status).toBe(200);
    expect(db.pagamentoPrebenda.delete).not.toHaveBeenCalled();
    expect(db.pagamentoPrebenda.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'pp1', status: 'PAGO' },
      data: { status: 'CANCELADO', lancamentoId: null, motivoCancelamento: 'Valor errado' },
    });
    expect(db.eventoFinanceiro.delete).toHaveBeenCalledWith({ where: { id: 'l1' } });
  });
});

describe('/api/financeiro/prebenda/tabelas', () => {
  it('só o SUPER_ADMIN grava a tabela fiscal', async () => {
    const { POST } = await import('@/app/api/financeiro/prebenda/tabelas/route');
    const res = await POST(json('http://localhost/x', 'POST', { usarSugestao: true }));
    expect(res.status).toBe(403);
    expect(db.tabelaFiscal.upsert).not.toHaveBeenCalled();
  });

  it('SUPER_ADMIN carrega a sugestão como NÃO conferida', async () => {
    (requireAuth as jest.Mock).mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    db.tabelaFiscal.findUnique.mockResolvedValue(null);
    db.tabelaFiscal.upsert.mockImplementation(async ({ create }) => ({ id: 't', ...create, createdAt: new Date(), updatedAt: new Date() }));
    const { POST } = await import('@/app/api/financeiro/prebenda/tabelas/route');
    const res = await POST(json('http://localhost/x', 'POST', { usarSugestao: true }));
    expect(res.status).toBe(201);
    expect(db.tabelaFiscal.upsert.mock.calls[0][0].create).toMatchObject({ ano: 2026, conferida: false, conferidaPorId: null });
  });

  it('faixas fora de ordem → 400', async () => {
    (requireAuth as jest.Mock).mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    const { POST } = await import('@/app/api/financeiro/prebenda/tabelas/route');
    const invalida = { ...sugerida, faixasIrrf: [{ ate: 3000, aliquota: 0, deducao: 0 }, { ate: 1000, aliquota: 7.5, deducao: 0 }, { ate: null, aliquota: 27.5, deducao: 0 }] };
    const res = await POST(json('http://localhost/x', 'POST', invalida));
    expect(res.status).toBe(400);
  });
});

describe('informe e obrigações', () => {
  const pagos = [
    { dataPagamento: new Date('2026-10-30T15:00:00Z'), valorBruto: new Prisma.Decimal(6000), inss: new Prisma.Decimal(0), irrf: new Prisma.Decimal('394.54'), status: 'RECOLHIDO' },
    { dataPagamento: new Date('2026-11-30T15:00:00Z'), valorBruto: new Prisma.Decimal(6000), inss: new Prisma.Decimal(0), irrf: new Prisma.Decimal('394.54'), status: 'PAGO' },
  ];

  it('informe: totais anuais = soma dos meses pagos, com CPF completo e CNPJ formatado', async () => {
    db.pagamentoPrebenda.findMany.mockResolvedValue(pagos);
    db.organizacao.findUnique.mockResolvedValue({ id: 'org1', nome: 'IADMP Sede' });
    db.configuracaoFinanceira.findUnique.mockResolvedValue({ cnpj: '12345678000199' });
    const { GET } = await import('@/app/api/financeiro/prebenda/informe/route');
    const res = await GET(new NextRequest('http://localhost/x?ano=2026&beneficiarioId=b1'));
    expect(res.status).toBe(200);
    const inf = await res.json();
    expect(inf.totais).toEqual({ rendimentos: 12000, inss: 0, irrf: 789.08 });
    expect(inf.meses[9]).toMatchObject({ mes: '2026-10', rendimentos: 6000, irrf: 394.54 });
    expect(inf.beneficiario.cpf).toBe('529.982.247-25');
    expect(inf.fontePagadora).toEqual({ nome: 'IADMP Sede', cnpj: '12.345.678/0001-99' });
    expect(inf.aviso).toMatch(/contador/);
  });

  it('informe exige financeiro:aprovar', async () => {
    (hasPermission as jest.Mock).mockResolvedValue(false);
    const { GET } = await import('@/app/api/financeiro/prebenda/informe/route');
    expect((await GET(new NextRequest('http://localhost/x?ano=2026&beneficiarioId=b1'))).status).toBe(403);
  });

  it('obrigações: DARF recolhido em outubro, pendente em novembro, com prazos da tabela', async () => {
    db.pagamentoPrebenda.findMany.mockResolvedValue(pagos);
    const { montarObrigacoes } = await import('@/lib/prebenda');
    const r = await montarObrigacoes(prisma as never, 'org1', 2026, new Date('2026-12-10T12:00:00Z'));
    const darfs = r.itens.filter((i) => i.tipo === 'DARF_IRRF');
    expect(darfs.map((d) => [d.referencia, d.situacao, d.vencimento.slice(0, 10)])).toEqual([
      ['2026-10', 'RECOLHIDO', '2026-11-20'],
      ['2026-11', 'PENDENTE', '2026-12-20'],
    ]);
    expect(r.itens.find((i) => i.tipo === 'EFD_REINF' && i.referencia === '2026-10')?.situacao).toBe('CONFERIR');
    expect(r.itens.some((i) => i.tipo === 'INFORME' && i.vencimento.startsWith('2027-02-28'))).toBe(true);
  });
});
