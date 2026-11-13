/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as relatoriosGET } from '@/app/api/financeiro/relatorios/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';

const findManyEventoFinanceiro = jest.fn();
const countMembro = jest.fn();

jest.mock('@/lib/prisma', () => ({
  prisma: {
    eventoFinanceiro: { findMany: (...a: unknown[]) => (globalThis as any).__findManyEF(...a) },
    membro: { count: (...a: unknown[]) => (globalThis as any).__countMembro(...a) },
    congregacao: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  },
}));

(globalThis as any).__findManyEF = findManyEventoFinanceiro;
(globalThis as any).__countMembro = countMembro;

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
}));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;

const LANCAMENTOS = [
  { valor: '100.50', generoMovimentacao: 'ENTRADA', categoria: 'DIZIMO', quando: new Date('2026-11-05T00:00:00.000Z') },
  { valor: '50.25', generoMovimentacao: 'ENTRADA', categoria: 'OFERTA', quando: new Date('2026-11-08T00:00:00.000Z') },
  { valor: '30.10', generoMovimentacao: 'SAIDA', categoria: 'DESPESA', quando: new Date('2026-11-06T00:00:00.000Z') },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', email: 'a@a.com', name: 'User', role: 'SUPER_ADMIN' });
  mockPerm.mockResolvedValue(true);
  findManyEventoFinanceiro.mockResolvedValue(LANCAMENTOS);
  countMembro.mockResolvedValue(38);
  (prisma.congregacao.findFirst as jest.Mock).mockResolvedValue(null);
});

describe('GET /api/financeiro/relatorios', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await relatoriosGET(new NextRequest('http://localhost/api/financeiro/relatorios'));
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:visualizar', async () => {
    mockPerm.mockImplementation(async (_uid: string, modulo: string) => modulo !== 'financeiro');
    const res = await relatoriosGET(new NextRequest('http://localhost/api/financeiro/relatorios'));
    expect(res.status).toBe(403);
  });

  it('retorna 400 para periodo invalido não é aceito — cai no default 30', async () => {
    const res = await relatoriosGET(new NextRequest('http://localhost/api/financeiro/relatorios?periodo=bogus'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.periodo.tipo).toBe('30');
  });

  it('calcula KPIs, serie mensal e categorias em regime de caixa', async () => {
    const res = await relatoriosGET(new NextRequest('http://localhost/api/financeiro/relatorios?periodo=30'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.periodo).toMatchObject({ tipo: '30', label: 'Últimos 30 dias' });
    // 100.50 + 50.25 = 150.75 ; 30.10 ; saldo 120.65
    expect(body.kpis.entradas).toBeCloseTo(150.75, 2);
    expect(body.kpis.saidas).toBeCloseTo(30.1, 2);
    expect(body.kpis.saldo).toBeCloseTo(120.65, 2);
    expect(body.kpis.novosMembros).toBe(38);

    const mesNov = body.porMes.find((m: any) => m.mes === '2026-11');
    expect(mesNov.entradas).toBeCloseTo(150.75, 2);
    expect(mesNov.saidas).toBeCloseTo(30.1, 2);

    const dizimo = body.porCategoria.find((c: any) => c.categoria === 'DIZIMO');
    expect(dizimo.entradas).toBeCloseTo(100.5, 2);
    expect(dizimo.saidas).toBe(0);
  });

  it('usuario nao-master so ve a propria congregacao', async () => {
    mockAuth.mockResolvedValue({
      id: 'u2',
      email: 'b@b.com',
      name: 'Pastor',
      role: 'PASTOR',
      congregacao: { id: 'cg1' },
    });
    (prisma.congregacao.findFirst as jest.Mock).mockResolvedValue({
      id: 'cg1',
      nome: 'Sede',
      organizacaoId: 'org1',
    });

    const res = await relatoriosGET(new NextRequest('http://localhost/api/financeiro/relatorios'));
    expect(res.status).toBe(200);

    const where = findManyEventoFinanceiro.mock.calls[0][0].where;
    expect(where.congregacaoId).toBe('cg1');
    expect(where.organizacaoId).toBe('org1');
    expect(where.quando).toBeDefined();
  });

  it('master em modo ALL ve consolidado (sem filtro de congregacao)', async () => {
    const res = await relatoriosGET(new NextRequest('http://localhost/api/financeiro/relatorios'));
    expect(res.status).toBe(200);
    const where = findManyEventoFinanceiro.mock.calls[0][0].where;
    expect(where.congregacaoId).toBeUndefined();
    expect(where.organizacaoId).toBeUndefined();
  });
});
