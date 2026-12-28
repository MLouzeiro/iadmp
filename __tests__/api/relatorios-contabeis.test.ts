/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopoOrganizacao } from '@/lib/escopo';
import { prisma } from '@/lib/prisma';
import { validarPeriodo } from '@/lib/relatorios-contabeis';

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
jest.mock('@/lib/escopo', () => ({ ...jest.requireActual('@/lib/escopo'), getEscopoOrganizacao: jest.fn() }));

// Banco em memória: lançamentos de novembro/2026 de uma igreja, com agregações reais.
const D = (v: string) => new Prisma.Decimal(v);
const LANCAMENTOS = [
  { id: 'a0', quando: new Date('2026-10-20T15:00:00Z'), descricao: 'Saldo de outubro', valor: D('500.00'), generoMovimentacao: 'ENTRADA', categoria: 'OFERTA', categoriaFinanceiraId: 'cat-of', createdAt: new Date(1) },
  { id: 'a1', quando: new Date('2026-11-05T15:00:00Z'), descricao: 'Dízimos culto', valor: D('3000.10'), generoMovimentacao: 'ENTRADA', categoria: 'DIZIMO', categoriaFinanceiraId: 'cat-diz', createdAt: new Date(2) },
  { id: 'a2', quando: new Date('2026-11-06T15:00:00Z'), descricao: 'Oferta', valor: D('450.20'), generoMovimentacao: 'ENTRADA', categoria: 'OFERTA', categoriaFinanceiraId: 'cat-of', createdAt: new Date(3) },
  { id: 'a3', quando: new Date('2026-11-10T15:00:00Z'), descricao: 'Conta de luz', valor: D('380.30'), generoMovimentacao: 'SAIDA', categoria: 'DESPESA', categoriaFinanceiraId: 'cat-luz', createdAt: new Date(4) },
  { id: 'a4', quando: new Date('2026-11-20T15:00:00Z'), descricao: 'Compra sem categoria', valor: D('100.00'), generoMovimentacao: 'SAIDA', categoria: 'DESPESA', categoriaFinanceiraId: null, createdAt: new Date(5) },
];
const CATEGORIAS = [
  { id: 'cat-diz', nome: 'Dízimos', contaContabil: { codigo: '3.1', nome: 'Dízimos' } },
  { id: 'cat-of', nome: 'Ofertas', contaContabil: { codigo: '3.2', nome: 'Ofertas' } },
  { id: 'cat-luz', nome: 'Energia', contaContabil: { codigo: '4.1', nome: 'Administrativas' } },
];

type Where = { organizacaoId?: string; generoMovimentacao?: string; quando?: { gte?: Date; lt?: Date }; categoriaFinanceiraId?: { not: null } };
const filtra = (w: Where) =>
  LANCAMENTOS.filter(
    (l) =>
      (!w.generoMovimentacao || l.generoMovimentacao === w.generoMovimentacao) &&
      (!w.quando?.gte || l.quando >= w.quando.gte) &&
      (!w.quando?.lt || l.quando < w.quando.lt) &&
      (!w.categoriaFinanceiraId || l.categoriaFinanceiraId !== null)
  );
const soma = (ls: typeof LANCAMENTOS) => ls.reduce((s, l) => s.plus(l.valor), D('0'));

jest.mock('@/lib/prisma', () => ({ prisma: {} }));

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const tesoureiro = { id: 'u-tes', role: 'FINANCEIRO' };
const get = (qs: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/contabeis?${qs}`);

beforeAll(() => {
  Object.assign(db, {
    organizacao: { findUnique: jest.fn().mockResolvedValue({ id: 'org-a', nome: 'IADMP - Vila Sarney' }) },
    eventoFinanceiro: {
      findMany: jest.fn(async ({ where }: { where: Where }) => filtra(where)),
      aggregate: jest.fn(async ({ where }: { where: Where }) => ({ _sum: { valor: soma(filtra(where)) } })),
      groupBy: jest.fn(async ({ by, where }: { by: string[]; where: Where }) => {
        const grupos = new Map<string, { chave: Record<string, unknown>; total: Prisma.Decimal }>();
        for (const l of filtra(where)) {
          const chave = Object.fromEntries(by.map((k) => [k, (l as Record<string, unknown>)[k]]));
          const id = JSON.stringify(chave);
          const g = grupos.get(id) ?? { chave, total: D('0') };
          g.total = g.total.plus(l.valor);
          grupos.set(id, g);
        }
        return [...grupos.values()].map((g) => ({ ...g.chave, _sum: { valor: g.total } }));
      }),
    },
    categoriaFinanceira: { findMany: jest.fn().mockResolvedValue(CATEGORIAS) },
    fechamentoMensal: {
      findUnique: jest.fn().mockResolvedValue({ status: 'FECHADO', saldoInicial: D('500'), saldoFinal: D('3470.00'), fechadoEm: new Date('2026-12-02T18:30:00Z'), fechadoPorId: 'u-tes' }),
      findMany: jest.fn().mockResolvedValue([
        { anoMes: '2026-11', status: 'FECHADO', saldoInicial: D('500'), saldoFinal: D('3470.00'), fechadoEm: new Date('2026-12-02T18:30:00Z'), fechadoPorId: 'u-tes' },
        {
          anoMes: '2026-12', status: 'ABERTO', saldoInicial: D('3470.00'), saldoFinal: D('3500.00'), fechadoEm: new Date('2027-01-03T12:00:00Z'), fechadoPorId: 'u-tes',
          reabertoEm: new Date('2027-01-05T13:00:00Z'), reabertoPorId: 'u-pas', motivoReabertura: 'Oferta esquecida',
        },
      ]),
    },
    user: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => [{ id: 'u-tes', name: 'Ana Tesoureira' }, { id: 'u-pas', name: 'Pr. Carlos' }].filter((u) => where.id.in.includes(u.id))) },
    repasseSede: { findMany: jest.fn().mockResolvedValue([{ organizacaoId: 'org-a', valor: D('300.01'), status: 'PENDENTE', organizacao: { nome: 'IADMP - Vila Sarney' } }]) },
    despesaPendente: { findMany: jest.fn().mockResolvedValue([{ descricao: 'Conta de luz', valor: D('380.30'), dataPagamento: new Date('2026-11-10T15:00:00Z'), aprovadorId: null, fornecedor: 'Equatorial' }]) },
    orcamentoCategoria: { findMany: jest.fn().mockResolvedValue([{ categoriaFinanceiraId: 'cat-luz', valorPrevisto: D('400.00') }]) },
  });
});

beforeEach(() => {
  (requireAuth as jest.Mock).mockResolvedValue(tesoureiro);
  (hasPermission as jest.Mock).mockResolvedValue(true);
  (getEscopoOrganizacao as jest.Mock).mockResolvedValue({ user: tesoureiro, isMaster: false, organizacaoId: 'org-a' });
});

describe('GET /api/financeiro/relatorios/contabeis', () => {
  it('balancete: a soma das contas é igual à soma dos lançamentos do período, e o caixa fecha', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const res = await GET(get('tipo=balancete&inicio=2026-11'));
    expect(res.status).toBe(200);
    const { dados } = await res.json();
    expect(dados.totais).toEqual({ entradas: 3450.3, saidas: 480.3 });
    const somaContas = dados.contas.reduce((s: number, c: { entradas: number; saidas: number }) => s + c.entradas - c.saidas, 0);
    expect(Number(somaContas.toFixed(2))).toBe(2970);
    expect(dados.caixa).toEqual({ saldoAnterior: 500, entradas: 3450.3, saidas: 480.3, saldoFinal: 3470 });
    expect(dados.contas.map((c: { codigo: string }) => c.codigo)).toEqual(['—', '3.1', '3.2', '4.1']);
  });

  it('balancete: traz o fechamento de cada mês do período', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const { dados } = await (await GET(get('tipo=balancete&inicio=2026-11&fim=2026-12'))).json();
    expect(dados.fechamentos.map((f: { anoMes: string; status: string | null }) => [f.anoMes, f.status])).toEqual([['2026-11', 'FECHADO'], ['2026-12', 'ABERTO']]);
    expect(dados.fechamentos[0].fechadoPor).toBe('Ana Tesoureira');
    expect(dados.fechamentos[1]).toMatchObject({ reabertoPor: 'Pr. Carlos', motivoReabertura: 'Oferta esquecida' });
  });

  it('demonstração: superávit = receitas − despesas, por conta', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const { dados } = await (await GET(get('tipo=demonstracao-resultado&inicio=2026-11&fim=2026-11'))).json();
    expect(dados.totalReceitas).toBe(3450.3);
    expect(dados.totalDespesas).toBe(480.3);
    expect(dados.resultado).toBe(2970);
    expect(dados.situacao).toBe('SUPERAVIT');
    expect(dados.receitas).toEqual([{ codigo: '3.1', nome: 'Dízimos', valor: 3000.1 }, { codigo: '3.2', nome: 'Ofertas', valor: 450.2 }]);
  });

  it('demonstração: traz o fechamento de cada mês do período, com responsáveis', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const { dados } = await (await GET(get('tipo=demonstracao-resultado&inicio=2026-10&fim=2026-12'))).json();
    expect(db.fechamentoMensal.findMany).toHaveBeenCalledWith({ where: { organizacaoId: 'org-a', anoMes: { gte: '2026-10', lte: '2026-12' } } });
    expect(dados.fechamentos).toEqual([
      { anoMes: '2026-10', status: null },
      {
        anoMes: '2026-11', status: 'FECHADO', saldoInicial: 500, saldoFinal: 3470, fechadoEm: '2026-12-02T18:30:00.000Z',
        fechadoPor: 'Ana Tesoureira', reabertoEm: null, reabertoPor: null, motivoReabertura: null,
      },
      {
        anoMes: '2026-12', status: 'ABERTO', saldoInicial: 3470, saldoFinal: 3500, fechadoEm: '2027-01-03T12:00:00.000Z',
        fechadoPor: 'Ana Tesoureira', reabertoEm: '2027-01-05T13:00:00.000Z', reabertoPor: 'Pr. Carlos', motivoReabertura: 'Oferta esquecida',
      },
    ]);
  });

  it('livro-caixa: saldo acumulado a partir do saldo anterior', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const { dados } = await (await GET(get('tipo=livro-caixa&inicio=2026-11'))).json();
    expect(dados.saldoAnterior).toBe(500);
    expect(dados.linhas.map((l: { saldo: number }) => l.saldo)).toEqual([3500.1, 3950.3, 3570, 3470]);
    expect(dados.saldoFinal).toBe(3470);
    expect(dados.fechamentos).toEqual([expect.objectContaining({ anoMes: '2026-11', status: 'FECHADO', fechadoPor: 'Ana Tesoureira' })]);
  });

  it('prestação de contas: fechamento, repasse, despesas pagas e orçamento × realizado', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const { dados } = await (await GET(get('tipo=prestacao-contas&inicio=2026-11'))).json();
    expect(dados.fechamento).toEqual({
      status: 'FECHADO', saldoInicial: 500, saldoFinal: 3470, fechadoEm: '2026-12-02T18:30:00.000Z',
      fechadoPor: 'Ana Tesoureira', reabertoEm: null, reabertoPor: null, motivoReabertura: null,
    });
    expect(db.user.findMany).toHaveBeenCalledWith({ where: { id: { in: ['u-tes'] } }, select: { id: true, name: true } });
    expect(dados.repasses).toEqual([{ sentido: 'ENVIADO', igreja: 'IADMP - Vila Sarney', valor: 300.01, status: 'PENDENTE' }]);
    expect(dados.despesasPagas[0]).toMatchObject({ descricao: 'Conta de luz', valor: 380.3, aprovada: false });
    expect(dados.orcamentoXRealizado).toEqual([{ categoria: 'Energia', previsto: 400, realizado: 380.3, diferenca: 19.7, percentual: 95.1 }]);
  });

  it('prestação de contas: mês reaberto traz quem reabriu e o motivo', async () => {
    db.fechamentoMensal.findUnique.mockResolvedValueOnce({
      status: 'ABERTO', saldoInicial: D('500'), saldoFinal: D('3470.00'), fechadoEm: new Date('2026-12-02T18:30:00Z'), fechadoPorId: 'u-tes',
      reabertoEm: new Date('2026-12-10T13:00:00Z'), reabertoPorId: 'u-pas', motivoReabertura: 'Lançamento de oferta esquecido',
    });
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    const { dados } = await (await GET(get('tipo=prestacao-contas&inicio=2026-11'))).json();
    expect(dados.fechamento).toMatchObject({
      status: 'ABERTO', fechadoPor: 'Ana Tesoureira', reabertoEm: '2026-12-10T13:00:00.000Z', reabertoPor: 'Pr. Carlos', motivoReabertura: 'Lançamento de oferta esquecido',
    });
  });

  it('escopo: tesoureiro não consulta outra organização (403)', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    expect((await GET(get('tipo=balancete&inicio=2026-11&organizacaoId=org-outra'))).status).toBe(403);
  });

  it('401 sem sessão, 403 sem permissão, 400 com tipo ou período inválido', async () => {
    const { GET } = await import('@/app/api/financeiro/relatorios/contabeis/route');
    expect((await GET(get('tipo=xpto&inicio=2026-11'))).status).toBe(400);
    expect((await GET(get('tipo=balancete&inicio=2026-13'))).status).toBe(400);
    (hasPermission as jest.Mock).mockResolvedValue(false);
    expect((await GET(get('tipo=balancete&inicio=2026-11'))).status).toBe(403);
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await GET(get('tipo=balancete&inicio=2026-11'))).status).toBe(401);
  });
});

describe('validarPeriodo', () => {
  it('fim padrão = início; fim antes do início e mais de 24 meses → erro', () => {
    expect(validarPeriodo('2026-01', null)).toEqual({ inicio: '2026-01', fim: '2026-01' });
    expect(() => validarPeriodo('2026-05', '2026-04')).toThrow(/anterior/);
    expect(() => validarPeriodo('2024-01', '2026-01')).toThrow(/24 meses/);
    expect(validarPeriodo('2025-02', '2027-01').fim).toBe('2027-01');
  });
});
