/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as financeiroGET, POST as financeiroPOST } from '@/app/api/financeiro/route';
import { DELETE as lancamentoDELETE, PUT as lancamentoPUT } from '@/app/api/financeiro/[id]/route';
import { assertPeriodoAberto } from '@/lib/financeiro-periodo';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';

const efCreate = jest.fn();
const efAggregate = jest.fn();
const efFindUnique = jest.fn();
const eventoFindUnique = jest.fn();
const eventoUpdate = jest.fn();
const campanhaFindMany = jest.fn();
const campanhaFindFirst = jest.fn();
const campanhaUpdate = jest.fn();
const efDelete = jest.fn();
const pagCount = jest.fn();

const gi = globalThis as unknown as Record<string, jest.Mock>;
gi.__efCreate = efCreate;
gi.__efAggregate = efAggregate;
gi.__efFindUnique = efFindUnique;
gi.__eventoFindUnique = eventoFindUnique;
gi.__eventoUpdate = eventoUpdate;
gi.__campanhaFindMany = campanhaFindMany;
gi.__campanhaFindFirst = campanhaFindFirst;
gi.__campanhaUpdate = campanhaUpdate;
gi.__efDelete = efDelete;
gi.__pagCount = pagCount;

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) => fn((globalThis as unknown as Record<string, unknown>).__tx),
    // Vínculo com a prebenda (Sprint 4B): padrão sem vínculo; um teste troca via __ppFindFirst.
    pagamentoPrebenda: {
      findFirst: (...a: unknown[]) =>
        ((globalThis as unknown as Record<string, jest.Mock | undefined>).__ppFindFirst ?? (async () => null))(...a),
    },
    // Vínculo com despesa paga (Sprint 2): padrão sem vínculo.
    despesaPendente: { findFirst: async () => null },
    repasseSede: { findFirst: async () => null },
    documentoEmitido: { findFirst: async () => null },
    eventoFinanceiro: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efFindUnique(...a),
      create: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efCreate(...a),
      delete: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efDelete(...a),
      aggregate: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efAggregate(...a),
    },
    evento: {
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__eventoFindUnique(...a),
      update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__eventoUpdate(...a),
    },
    campanha: {
      findMany: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindMany(...a),
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindMany(...a),
      findFirst: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindFirst(...a),
      update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaUpdate(...a),
    },
    pagamento: { count: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagCount(...a) },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
  extractRequestMeta: jest.fn().mockReturnValue({ ip: '127.0.0.1', userAgent: 'test' }),
}));

jest.mock('@/lib/tenant', () => ({
  resolveOrgScope: jest.fn().mockResolvedValue({ mode: 'SINGLE', orgIds: ['org1'], requestedOrgId: null }),
  resolveTargetOrgId: jest.fn().mockResolvedValue('org1'),
  resolveCongregacaoId: jest.fn().mockResolvedValue('cg1'),
  assertOrgAccess: jest.fn().mockResolvedValue(undefined),
  resolvePublicOrganizacaoId: jest.fn().mockResolvedValue('org1'),
  ORG_FORBIDDEN: 'ORG_FORBIDDEN',
  ORG_REQUIRED: 'ORG_REQUIRED',
  orgForbiddenResponse: () => new Response(JSON.stringify({ error: 'Acesso negado' }), { status: 403 }),
}));

jest.mock('@/lib/financeiro-periodo', () => ({
  ...jest.requireActual('@/lib/financeiro-periodo'),
  assertPeriodoAberto: jest.fn(),
}));

const mockPeriodo = assertPeriodoAberto as jest.Mock;
const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
}

function idParams(id = 'id1') {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', email: 'a@a.com', name: 'User', role: 'ADMIN', congregacao: { id: 'cg1' } });
  mockPerm.mockResolvedValue(true);
  mockPeriodo.mockResolvedValue(undefined);
  efCreate.mockResolvedValue({ id: 'ef1', valor: 100 });
  efAggregate.mockResolvedValue({ _sum: { valor: 100 } });
  efFindUnique.mockResolvedValue(null);
  eventoFindUnique.mockResolvedValue({ id: 'ev1', organizacaoId: 'org1' });
  eventoUpdate.mockResolvedValue({});
  campanhaFindMany.mockResolvedValue([]);
  campanhaFindFirst.mockResolvedValue(null);
  efDelete.mockResolvedValue({});
  pagCount.mockResolvedValue(0);
  (gi as unknown as Record<string, unknown>).__tx = {
    eventoFinanceiro: { create: efCreate, delete: efDelete, aggregate: efAggregate, findUnique: efFindUnique },
    evento: { findUnique: eventoFindUnique, update: eventoUpdate },
    campanha: { findMany: campanhaFindMany, findUnique: campanhaFindMany, update: campanhaUpdate, updateMany: jest.fn(), delete: jest.fn(), findFirst: jest.fn() },
    pagamento: { count: pagCount },
  };
});

describe('GET /api/financeiro', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await financeiroGET(new NextRequest('http://localhost/api/financeiro'));
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:visualizar', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await financeiroGET(new NextRequest('http://localhost/api/financeiro'));
    expect(res.status).toBe(403);
  });
});

describe('POST /api/financeiro', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', { descricao: 'X', valor: 10 }));
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:criar', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', { descricao: 'X', valor: 10 }));
    expect(res.status).toBe(403);
  });

  it('retorna 400 quando valor e negativo', async () => {
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', { descricao: 'X', valor: -10 }));
    expect(res.status).toBe(400);
  });

  it('cria lancamento comum sem evento (201)', async () => {
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', {
      descricao: 'Dizimo', valor: 100, tipo: 'ENTRADA', categoria: 'DIZIMO',
    }));
    expect(res.status).toBe(201);
    expect(eventoFindUnique).not.toHaveBeenCalled();
    expect(eventoUpdate).not.toHaveBeenCalled();
  });

  it('bloqueia INSCRICAO manual em evento com recebimentos automaticos (400)', async () => {
    pagCount.mockResolvedValue(3);
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', {
      descricao: 'Inscricao manual', valor: 100, tipo: 'ENTRADA', categoria: 'INSCRICAO', eventoId: 'ev1',
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('recebimentos automáticos');
    expect(efCreate).not.toHaveBeenCalled();
  });

  it('cria lancamento INSCRICAO vinculado a evento sem recebimentos e recalcula totals', async () => {
    efAggregate.mockResolvedValue({ _sum: { valor: 250 } });
    campanhaFindMany.mockResolvedValue([{ id: 'c1', principal: true, valorArrecadado: 0 }]);

    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', {
      descricao: 'Inscricao manual', valor: 250, tipo: 'ENTRADA', categoria: 'INSCRICAO', eventoId: 'ev1',
    }));

    expect(res.status).toBe(201);
    expect(efCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ eventoId: 'ev1', categoria: 'INSCRICAO' }) })
    );
    expect(eventoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ev1' }, data: { totalReceitas: 250, totalDespesas: 250 } })
    );
    expect(campanhaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1' }, data: { valorArrecadado: 250 } })
    );
  });

  it('retorna 404 quando evento nao existe', async () => {
    eventoFindUnique.mockResolvedValue(null);
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', {
      descricao: 'Inscricao manual', valor: 100, tipo: 'ENTRADA', categoria: 'INSCRICAO', eventoId: 'xx',
    }));
    expect(res.status).toBe(404);
  });

  it('rejeita evento de outra organizacao (400)', async () => {
    eventoFindUnique.mockResolvedValue({ id: 'ev2', organizacaoId: 'org2' });
    const res = await financeiroPOST(jsonRequest('http://localhost/api/financeiro', 'POST', {
      descricao: 'Inscricao manual', valor: 100, tipo: 'ENTRADA', categoria: 'INSCRICAO', eventoId: 'ev2',
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('outra organização');
  });
});

describe('DELETE /api/financeiro/[id]', () => {
  it('retorna 404 quando nao existe', async () => {
    const res = await lancamentoDELETE(jsonRequest('http://localhost/api/financeiro/x', 'DELETE'), idParams());
    expect(res.status).toBe(404);
  });

  it('deleta lancamento e recalcula totals do evento vinculado', async () => {
    efFindUnique.mockResolvedValue({ id: 'l1', eventoId: 'ev1', organizacaoId: 'org1', congregacaoId: 'cg1' });

    const res = await lancamentoDELETE(jsonRequest('http://localhost/api/financeiro/l1', 'DELETE'), idParams('l1'));
    expect(res.status).toBe(200);
    expect(efDelete).toHaveBeenCalledWith({ where: { id: 'l1' } });
    expect(eventoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ev1' }, data: { totalReceitas: 100, totalDespesas: 100 } })
    );
  });
});

describe('Trava de período fechado', () => {
  const fechado = () => mockPeriodo.mockRejectedValue(new Error('PERIODO_FECHADO'));

  it('POST em mês fechado retorna 400 e não cria lançamento', async () => {
    fechado();
    const res = await financeiroPOST(
      jsonRequest('http://localhost/api/financeiro', 'POST', { descricao: 'Oferta', valor: 10, tipo: 'ENTRADA', data: '2026-01-10' })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/fechado/i);
    expect(efCreate).not.toHaveBeenCalled();
    expect(mockPeriodo).toHaveBeenCalledWith('org1', expect.any(Date));
  });

  it('PUT de lançamento em mês fechado retorna 400', async () => {
    efFindUnique.mockResolvedValue({ id: 'l1', eventoId: null, organizacaoId: 'org1', congregacaoId: 'cg1', quando: new Date('2026-01-10T12:00:00Z') });
    fechado();
    const res = await lancamentoPUT(jsonRequest('http://localhost/api/financeiro/l1', 'PUT', { descricao: 'Novo' }), idParams('l1'));
    expect(res.status).toBe(400);
  });

  it('PUT que move o lançamento para mês fechado retorna 400', async () => {
    efFindUnique.mockResolvedValue({ id: 'l1', eventoId: null, organizacaoId: 'org1', congregacaoId: 'cg1', quando: new Date('2026-03-10T12:00:00Z') });
    mockPeriodo.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('PERIODO_FECHADO'));
    const res = await lancamentoPUT(jsonRequest('http://localhost/api/financeiro/l1', 'PUT', { data: '2026-01-10' }), idParams('l1'));
    expect(res.status).toBe(400);
    expect(mockPeriodo).toHaveBeenCalledTimes(2);
  });

  it('DELETE em mês fechado retorna 400 e não exclui', async () => {
    efFindUnique.mockResolvedValue({ id: 'l1', eventoId: null, organizacaoId: 'org1', congregacaoId: 'cg1', quando: new Date('2026-01-10T12:00:00Z') });
    fechado();
    const res = await lancamentoDELETE(jsonRequest('http://localhost/api/financeiro/l1', 'DELETE'), idParams('l1'));
    expect(res.status).toBe(400);
    expect(efDelete).not.toHaveBeenCalled();
  });
});

describe('Lançamento gerado pela prebenda', () => {
  afterEach(() => {
    delete (globalThis as unknown as Record<string, unknown>).__ppFindFirst;
  });

  it('DELETE e PUT de lançamento vinculado à prebenda retornam 400', async () => {
    (globalThis as unknown as Record<string, unknown>).__ppFindFirst = jest.fn().mockResolvedValue({ id: 'pp1' });
    (globalThis as unknown as Record<string, jest.Mock>).__efFindUnique = jest.fn().mockResolvedValue({
      id: 'l1', organizacaoId: 'org1', congregacaoId: null, quando: new Date('2026-11-10T15:00:00Z'), eventoId: null, campanhaId: null,
    });
    const { DELETE, PUT } = await import('@/app/api/financeiro/[id]/route');
    const del = await DELETE(new NextRequest('http://localhost/api/financeiro/l1', { method: 'DELETE' }), { params: Promise.resolve({ id: 'l1' }) });
    expect(del.status).toBe(400);
    expect((await del.json()).error).toMatch(/prebenda/);
    const put = await PUT(
      new NextRequest('http://localhost/api/financeiro/l1', { method: 'PUT', body: JSON.stringify({ descricao: 'x' }) }),
      { params: Promise.resolve({ id: 'l1' }) }
    );
    expect(put.status).toBe(400);
  });
});
