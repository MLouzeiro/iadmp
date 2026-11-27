/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/financeiro/campanhas/route';
import { PATCH, DELETE } from '@/app/api/financeiro/campanhas/[id]/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';

const campanhaFindMany = jest.fn();
const campanhaFindUnique = jest.fn();
const campanhaFindFirst = jest.fn();
const campanhaCount = jest.fn();
const campanhaCreate = jest.fn();
const campanhaUpdate = jest.fn();
const campanhaUpdateMany = jest.fn();
const campanhaDelete = jest.fn();
const campanhaFindUniqueOrThrow = jest.fn();
const eventoFindUnique = jest.fn();

const gi = globalThis as unknown as Record<string, unknown>;
gi.__campanhaFindMany = campanhaFindMany;
gi.__campanhaFindUnique = campanhaFindUnique;
gi.__campanhaFindFirst = campanhaFindFirst;
gi.__campanhaCount = campanhaCount;
gi.__campanhaCreate = campanhaCreate;
gi.__campanhaUpdate = campanhaUpdate;
gi.__campanhaUpdateMany = campanhaUpdateMany;
gi.__campanhaDelete = campanhaDelete;
gi.__campanhaFindUniqueOrThrow = campanhaFindUniqueOrThrow;
gi.__eventoFindUnique = eventoFindUnique;

const campanhaMock = () => ({
  findMany: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindMany(...a),
  findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindUnique(...a),
  findFirst: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindFirst(...a),
  findUniqueOrThrow: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindUniqueOrThrow(...a),
  count: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaCount(...a),
  create: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaCreate(...a),
  update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaUpdate(...a),
  updateMany: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaUpdateMany(...a),
  delete: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaDelete(...a),
});

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) => fn((globalThis as unknown as Record<string, unknown>).__tx),
    campanha: {
      findMany: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindMany(...a),
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindUnique(...a),
      findFirst: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindFirst(...a),
      count: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaCount(...a),
    },
    evento: {
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__eventoFindUnique(...a),
    },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/financeiro-calculo', () => ({
  atualizarTotaisEvento: jest.fn().mockResolvedValue({ totalReceitas: 0, totalDespesas: 0 }),
}));

jest.mock('@/lib/tenant', () => ({
  resolveOrgScope: jest.fn().mockResolvedValue({
    mode: 'SINGLE',
    orgIds: ['org1'],
    requestedOrgId: 'org1',
    congregacaoId: 'cg1',
  }),
  resolveTargetOrgId: jest.fn().mockResolvedValue('org1'),
  assertOrgAccess: jest.fn().mockResolvedValue(undefined),
  ORG_FORBIDDEN: 'ORG_FORBIDDEN',
  ORG_REQUIRED: 'ORG_REQUIRED',
  orgForbiddenResponse: () => new Response(JSON.stringify({ error: 'Acesso negado' }), { status: 403 }),
}));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function idParams(id = 'c1') {
  return { params: Promise.resolve({ id }) };
}

const evento = { id: 'ev1', organizacaoId: 'org1', congregacaoId: 'cg1', nome: 'Congresso' };
const campanha = {
  id: 'c1',
  organizacaoId: 'org1',
  congregacaoId: 'cg1',
  eventoId: 'ev1',
  nome: 'Missões',
  principal: true,
  meta: '5000',
  valorArrecadado: '0',
  dataInicio: new Date('2026-01-01T00:00:00Z'),
  dataFim: new Date('2026-02-01T00:00:00Z'),
  descricao: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', role: 'ADMIN', congregacao: { id: 'cg1' } });
  mockPerm.mockResolvedValue(true);
  campanhaFindMany.mockResolvedValue([]);
  campanhaFindUnique.mockResolvedValue(campanha);
  campanhaFindFirst.mockResolvedValue(campanha);
  campanhaCount.mockResolvedValue(0);
  campanhaCreate.mockResolvedValue(campanha);
  campanhaUpdate.mockResolvedValue(campanha);
  campanhaUpdateMany.mockResolvedValue({ count: 0 });
  campanhaDelete.mockResolvedValue({});
  campanhaFindUniqueOrThrow.mockResolvedValue(campanha);
  eventoFindUnique.mockResolvedValue(evento);
  gi.__tx = {
    campanha: campanhaMock(),
  };
});

describe('GET /api/financeiro/campanhas', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await GET(new NextRequest('http://localhost/api/financeiro/campanhas'));
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:visualizar', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await GET(new NextRequest('http://localhost/api/financeiro/campanhas'));
    expect(res.status).toBe(403);
  });

  it('lista campanhas no escopo', async () => {
    campanhaFindMany.mockResolvedValue([campanha]);
    const res = await GET(new NextRequest('http://localhost/api/financeiro/campanhas?eventoId=ev1'));
    expect(res.status).toBe(200);
    expect(campanhaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ eventoId: 'ev1', organizacaoId: 'org1' }) })
    );
  });
});

describe('POST /api/financeiro/campanhas', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {}));
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:criar', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {}));
    expect(res.status).toBe(403);
  });

  it('retorna 400 com meta invalida', async () => {
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {
      eventoId: 'ev1',
      nome: 'Missões',
      meta: 0,
      dataInicio: '2026-01-01',
      dataFim: '2026-02-01',
    }));
    expect(res.status).toBe(400);
    expect(campanhaCreate).not.toHaveBeenCalled();
  });

  it('primeira campanha do evento vira principal', async () => {
    campanhaCount.mockResolvedValue(0);
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {
      eventoId: 'ev1',
      nome: 'Missões',
      meta: 5000,
      dataInicio: '2026-01-01',
      dataFim: '2026-02-01',
    }));
    expect(res.status).toBe(201);
    expect(campanhaCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ principal: true, eventoId: 'ev1' }) })
    );
  });

  it('forca principal quando o evento ainda nao tem campanha principal', async () => {
    campanhaCount.mockResolvedValue(0);
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {
      eventoId: 'ev1',
      nome: 'Missoes',
      meta: 5000,
      dataInicio: '2026-01-01',
      dataFim: '2026-02-01',
      principal: false,
    }));
    expect(res.status).toBe(201);
    expect(campanhaCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ principal: true }) })
    );
  });

  it('permite segunda campanha no mesmo evento como nao principal', async () => {
    campanhaCount.mockResolvedValue(1);
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {
      eventoId: 'ev1',
      nome: 'Construção',
      meta: 8000,
      dataInicio: '2026-01-01',
      dataFim: '2026-02-01',
    }));
    expect(res.status).toBe(201);
    expect(campanhaCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ principal: false }) })
    );
    expect(campanhaUpdateMany).not.toHaveBeenCalled();
  });

  it('rejeita evento de outra organizacao (400)', async () => {
    eventoFindUnique.mockResolvedValue({ ...evento, organizacaoId: 'org2' });
    const res = await POST(jsonRequest('http://localhost/api/financeiro/campanhas', 'POST', {
      eventoId: 'ev1',
      nome: 'Missões',
      meta: 5000,
      dataInicio: '2026-01-01',
      dataFim: '2026-02-01',
    }));
    expect(res.status).toBe(400);
    expect(campanhaCreate).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/financeiro/campanhas/[id]', () => {
  it('promove campanha a principal e desmarca as demais', async () => {
    campanhaFindUnique.mockResolvedValue({ ...campanha, principal: false });
    const res = await PATCH(jsonRequest('http://localhost/api/financeiro/campanhas/c1', 'PATCH', {
      nome: 'Missões 2026',
      principal: true,
    }), idParams('c1'));
    expect(res.status).toBe(200);
    expect(campanhaUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ eventoId: 'ev1', id: { not: 'c1' } }) })
    );
    expect(campanhaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1' }, data: expect.objectContaining({ principal: true }) })
    );
  });

  it('rejeita desmarcar a unica campanha principal', async () => {
    campanhaFindFirst.mockResolvedValue(null);
    const res = await PATCH(jsonRequest('http://localhost/api/financeiro/campanhas/c1', 'PATCH', {
      principal: false,
    }), idParams('c1'));
    expect(res.status).toBe(400);
    expect(campanhaUpdate).not.toHaveBeenCalled();
  });

  it('promove outra campanha ao desmarcar a principal', async () => {
    campanhaFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'c2' });
    const res = await PATCH(jsonRequest('http://localhost/api/financeiro/campanhas/c1', 'PATCH', {
      principal: false,
    }), idParams('c1'));
    expect(res.status).toBe(200);
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c2' }, data: { principal: true } });
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { principal: false } });
  });

  it('retorna 400 quando fim e anterior ao inicio', async () => {
    const res = await PATCH(jsonRequest('http://localhost/api/financeiro/campanhas/c1', 'PATCH', {
      dataInicio: '2026-03-01',
      dataFim: '2026-02-01',
    }), idParams('c1'));
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/financeiro/campanhas/[id]', () => {
  it('exclui campanha principal e promove a proxima', async () => {
    campanhaFindUnique.mockResolvedValue({ ...campanha, principal: true });
    campanhaFindFirst.mockResolvedValue({ id: 'c2' });
    const res = await DELETE(jsonRequest('http://localhost/api/financeiro/campanhas/c1', 'DELETE'), idParams('c1'));
    expect(res.status).toBe(200);
    expect(campanhaDelete).toHaveBeenCalledWith({ where: { id: 'c1' } });
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c2' }, data: { principal: true } });
  });
});
