/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as fechGET, POST as fechPOST } from '@/app/api/financeiro/fechamentos/route';
import { PATCH as reabrirPATCH } from '@/app/api/financeiro/fechamentos/[id]/reabrir/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo } from '@/lib/escopo';
import { writeAudit } from '@/lib/audit';
import { fecharMes, reabrirMes, FechamentoError } from '@/lib/financeiro-fechamento';

const g = () => globalThis as unknown as Record<string, jest.Mock>;
Object.assign(globalThis, {
  __fFindMany: jest.fn(),
  __fFindUnique: jest.fn(),
  __orgFindFirst: jest.fn(),
});

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) => fn({}),
    fechamentoMensal: {
      findMany: (...a: unknown[]) => g().__fFindMany(...a),
      findUnique: (...a: unknown[]) => g().__fFindUnique(...a),
    },
    organizacao: { findFirst: (...a: unknown[]) => g().__orgFindFirst(...a) },
  },
}));
jest.mock('@/lib/auth-helpers', () => ({ requireAuth: jest.fn(), hasPermission: jest.fn() }));
jest.mock('@/lib/audit', () => ({ writeAudit: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/escopo', () => ({ ...jest.requireActual('@/lib/escopo'), getEscopo: jest.fn() }));
// Sprint 3: o fechamento chama a geração do repasse (testada em repasse-sede.test.ts).
jest.mock('@/lib/repasse-sede', () => ({
  ...jest.requireActual('@/lib/repasse-sede'),
  gerarRepasseDoMes: jest.fn().mockResolvedValue({ repasse: null, motivo: 'Percentual de repasse não configurado' }),
}));
jest.mock('@/lib/financeiro-fechamento', () => ({
  ...jest.requireActual('@/lib/financeiro-fechamento'),
  fecharMes: jest.fn(),
  reabrirMes: jest.fn(),
}));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;
const mockEscopo = getEscopo as jest.Mock;
const mockFechar = fecharMes as jest.Mock;
const mockReabrir = reabrirMes as jest.Mock;

const tesoureiro = { id: 'u1', role: 'FINANCEIRO' };
const escopoTesoureiro = {
  user: tesoureiro, isMaster: false, modo: 'SINGLE', congregacaoId: 'c1', organizacaoId: 'org1', congregacoes: [],
};
const escopoMaster = {
  user: { id: 'adm', role: 'SUPER_ADMIN' }, isMaster: true, modo: 'ALL', congregacaoId: null, organizacaoId: null, congregacoes: [],
};

function req(url: string, method = 'GET', body?: unknown) {
  return new NextRequest(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
}
const URL_F = 'http://localhost/api/financeiro/fechamentos';
const params = (id = 'f1') => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue(tesoureiro);
  mockPerm.mockResolvedValue(true);
  mockEscopo.mockResolvedValue(escopoTesoureiro);
  g().__fFindMany.mockResolvedValue([]);
  g().__orgFindFirst.mockResolvedValue({ id: 'org1' });
  mockFechar.mockResolvedValue({ id: 'f1', anoMes: '2026-03', saldoInicial: '10.5', totalEntradas: '5', totalSaidas: '2', saldoFinal: '13.5', fechadoEm: new Date('2026-04-02T12:00:00Z') });
});

describe('GET /api/financeiro/fechamentos', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await fechGET(req(URL_F))).status).toBe(401);
  });

  it('retorna 403 sem financeiro:visualizar', async () => {
    mockPerm.mockResolvedValue(false);
    expect((await fechGET(req(URL_F))).status).toBe(403);
  });

  it('filtra pela organização do usuário e converte Decimal em number', async () => {
    g().__fFindMany.mockResolvedValue([{ id: 'f1', saldoFinal: '99.9', fechadoEm: new Date('2026-04-01T00:00:00Z') }]);
    const res = await fechGET(req(`${URL_F}?ano=2026`));
    expect(res.status).toBe(200);
    const where = g().__fFindMany.mock.calls[0][0].where;
    expect(where).toEqual({ organizacaoId: 'org1', anoMes: { startsWith: '2026-' } });
    const [f] = await res.json();
    expect(f.saldoFinal).toBe(99.9);
    expect(f.fechadoEm).toBe('2026-04-01T00:00:00.000Z');
  });
});

describe('POST /api/financeiro/fechamentos', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03' }))).status).toBe(401);
  });

  it('retorna 403 sem financeiro:fechar', async () => {
    mockPerm.mockImplementation(async (_u: string, _m: string, acao: string) => acao !== 'fechar');
    expect((await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03' }))).status).toBe(403);
    expect(mockFechar).not.toHaveBeenCalled();
  });

  it('retorna 400 com anoMes inválido', async () => {
    const res = await fechPOST(req(URL_F, 'POST', { anoMes: '03/2026' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/YYYY-MM/);
  });

  it('usuário fecha a própria organização, mesmo enviando outra no body (201 + auditoria)', async () => {
    const res = await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03', organizacaoId: 'outra' }));
    expect(res.status).toBe(201);
    expect(mockFechar).toHaveBeenCalledWith(expect.anything(), {
      organizacaoId: 'org1', anoMes: '2026-03', userId: 'u1',
    });
    expect((await res.json()).saldoFinal).toBe(13.5);
    expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'FECHAMENTO_MES', entidadeId: 'f1' }));
  });

  it('SUPER_ADMIN precisa informar a organização', async () => {
    mockAuth.mockResolvedValue(escopoMaster.user);
    mockEscopo.mockResolvedValue(escopoMaster);
    expect((await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03' }))).status).toBe(400);
  });

  it('SUPER_ADMIN fecha qualquer organização informada (201)', async () => {
    mockAuth.mockResolvedValue(escopoMaster.user);
    mockEscopo.mockResolvedValue(escopoMaster);
    g().__orgFindFirst.mockResolvedValue({ id: 'org9' });
    const res = await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03', organizacaoId: 'org9' }));
    expect(res.status).toBe(201);
    expect(mockFechar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ organizacaoId: 'org9' }));
  });

  it('organização inexistente ou inativa retorna 400', async () => {
    g().__orgFindFirst.mockResolvedValue(null);
    expect((await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03' }))).status).toBe(400);
    expect(mockFechar).not.toHaveBeenCalled();
  });

  it('repassa erro de regra de negócio como 400 legível', async () => {
    mockFechar.mockRejectedValue(new FechamentoError(400, 'Feche primeiro o mês 2026-02'));
    const res = await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Feche primeiro o mês 2026-02');
  });

  it('erro inesperado vira 500 genérico sem detalhes internos', async () => {
    mockFechar.mockRejectedValue(new Error('PrismaClientKnownRequestError: P2002 unique'));
    const res = await fechPOST(req(URL_F, 'POST', { anoMes: '2026-03' }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Erro ao fechar o mês');
  });
});

describe('PATCH /api/financeiro/fechamentos/[id]/reabrir', () => {
  const URL_R = `${URL_F}/f1/reabrir`;
  const existente = { id: 'f1', organizacaoId: 'org1', anoMes: '2026-03', status: 'FECHADO' };

  beforeEach(() => {
    g().__fFindUnique.mockResolvedValue(existente);
    mockReabrir.mockResolvedValue({ ...existente, status: 'ABERTO' });
  });

  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await reabrirPATCH(req(URL_R, 'PATCH', { motivo: 'Lançamento esquecido' }), params())).status).toBe(401);
  });

  it('retorna 403 sem financeiro:aprovar (tesoureiro não reabre sozinho)', async () => {
    mockPerm.mockImplementation(async (_u: string, _m: string, acao: string) => acao !== 'aprovar');
    expect((await reabrirPATCH(req(URL_R, 'PATCH', { motivo: 'Lançamento esquecido' }), params())).status).toBe(403);
    expect(mockReabrir).not.toHaveBeenCalled();
  });

  it('retorna 400 sem motivo suficiente', async () => {
    const res = await reabrirPATCH(req(URL_R, 'PATCH', { motivo: 'erro' }), params());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/motivo/i);
  });

  it('retorna 404 quando não existe', async () => {
    g().__fFindUnique.mockResolvedValue(null);
    expect((await reabrirPATCH(req(URL_R, 'PATCH', { motivo: 'Lançamento esquecido' }), params())).status).toBe(404);
  });

  it('retorna 403 para fechamento de outra organização', async () => {
    g().__fFindUnique.mockResolvedValue({ ...existente, organizacaoId: 'org2' });
    expect((await reabrirPATCH(req(URL_R, 'PATCH', { motivo: 'Lançamento esquecido' }), params())).status).toBe(403);
    expect(mockReabrir).not.toHaveBeenCalled();
  });

  it('reabre com motivo e registra auditoria (200)', async () => {
    const res = await reabrirPATCH(req(URL_R, 'PATCH', { motivo: 'Lançamento esquecido' }), params());
    expect(res.status).toBe(200);
    expect(mockReabrir).toHaveBeenCalledWith(expect.anything(), { id: 'f1', userId: 'u1', motivo: 'Lançamento esquecido' });
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'REABERTURA_MES', detalhes: { motivo: 'Lançamento esquecido' } })
    );
  });
});
