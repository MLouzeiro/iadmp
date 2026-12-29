/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { resolveOrgScope } from '@/lib/tenant';
import { prisma } from '@/lib/prisma';
import { GET } from '@/app/api/dashboard/route';

jest.mock('@/lib/auth-helpers', () => ({ requireAuth: jest.fn(), hasPermission: jest.fn() }));
jest.mock('@/lib/tenant', () => ({
  resolveOrgScope: jest.fn(),
  ORG_FORBIDDEN: 'ORG_FORBIDDEN',
  orgForbiddenResponse: jest.fn(),
}));
jest.mock('@/lib/indicadores', () => ({
  indicadoresDashboardLegado: jest.fn().mockResolvedValue({ totalMembros: 10, eventosFuturos: 2, avisosAtivos: 1 }),
}));
jest.mock('@/lib/prisma', () => ({
  prisma: {
    eventoFinanceiro: { findMany: jest.fn() },
    fechamentoMensal: { findMany: jest.fn(), findUnique: jest.fn() },
    user: { findMany: jest.fn() },
  },
}));

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const req = () => new NextRequest('http://localhost/api/dashboard');

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-15T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'] });
  (requireAuth as jest.Mock).mockResolvedValue({ id: 'u1', role: 'ADMIN_IGREJA' });
  (hasPermission as jest.Mock).mockResolvedValue(true);
  (resolveOrgScope as jest.Mock).mockResolvedValue({ mode: 'SINGLE', orgIds: ['org1'], requestedOrgId: 'org1', congregacaoId: null });
  db.eventoFinanceiro.findMany.mockResolvedValue([{ quando: new Date('2026-11-10T15:00:00Z') }]);
  db.fechamentoMensal.findMany.mockResolvedValue([
    { anoMes: '2026-10', status: 'FECHADO', saldoInicial: 0, saldoFinal: 0, fechadoEm: new Date('2026-11-03T18:30:00Z'), fechadoPorId: 'u1' },
  ]);
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'Ana Tesoureira' }]);
});
afterEach(() => jest.useRealTimers());

describe('GET /api/dashboard (fechamento mensal)', () => {
  it('com permissão do financeiro e uma igreja: traz o último fechado e os meses pendentes', async () => {
    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.totalMembros).toBe(10);
    expect(hasPermission).toHaveBeenCalledWith('u1', 'financeiro', 'visualizar');
    expect(db.eventoFinanceiro.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizacaoId: 'org1' }), select: { quando: true } }));
    expect(body.fechamento).toEqual({
      ultimoFechado: { anoMes: '2026-10', fechadoEm: '2026-11-03T18:30:00.000Z', fechadoPor: 'Ana Tesoureira' },
      pendentes: [{ anoMes: '2026-11', reaberto: false, reabertoEm: null, reabertoPor: null, motivoReabertura: null }],
    });
  });

  it('sem permissão do financeiro: não consulta nem devolve o fechamento', async () => {
    (hasPermission as jest.Mock).mockResolvedValue(false);
    const body = await (await GET(req())).json();
    expect(body.fechamento).toBeNull();
    expect(db.fechamentoMensal.findMany).not.toHaveBeenCalled();
  });

  it('todas as igrejas (SUPER_ADMIN sem seleção): fechamento nulo', async () => {
    (resolveOrgScope as jest.Mock).mockResolvedValue({ mode: 'ALL', orgIds: [], requestedOrgId: null });
    const body = await (await GET(req())).json();
    expect(body.fechamento).toBeNull();
    expect(db.fechamentoMensal.findMany).not.toHaveBeenCalled();
  });

  it('erro ao calcular o fechamento não derruba o dashboard', async () => {
    db.fechamentoMensal.findMany.mockRejectedValue(new Error('falha'));
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect((await res.json()).fechamento).toBeNull();
  });

  it('401 sem sessão', async () => {
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await GET(req())).status).toBe(401);
  });
});
