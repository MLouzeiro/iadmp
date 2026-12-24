/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { requireAuth, hasPermission, canManageOrganization } from '@/lib/auth-helpers';

// Prisma: qualquer chamada fica registrada; corpo inválido não pode chegar a gravar.
const chamadasPrisma: string[] = [];
jest.mock('@/lib/prisma', () => {
  const modelo = (nome: string) =>
    new Proxy({}, {
      get: (_t, metodo: string) => jest.fn(async () => {
        chamadasPrisma.push(`${nome}.${metodo}`);
        return metodo === 'count' ? 0 : metodo.startsWith('findMany') ? [] : null;
      }),
    });
  return { prisma: new Proxy({}, { get: (_t, nome: string) => modelo(nome) }) };
});

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  requireSuperAdmin: jest.fn(),
  hasPermission: jest.fn(),
  canAssignRole: jest.fn(),
  canManageOrganization: jest.fn(),
  getUserPermissions: jest.fn().mockResolvedValue([]),
  getUserOrganizations: jest.fn().mockResolvedValue([]),
}));

const master = { id: 'u-master', role: 'SUPER_ADMIN' };

function post(url: string, body: string) {
  return new NextRequest(url, { method: 'POST', body, headers: { 'content-type': 'application/json' } });
}

const gravacoes = () => chamadasPrisma.filter((c) => /\.(create|update|upsert|delete)/.test(c));

describe('rotas de escrita validam o corpo antes do Prisma', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    chamadasPrisma.length = 0;
    (requireAuth as jest.Mock).mockResolvedValue(master);
    (hasPermission as jest.Mock).mockResolvedValue(true);
    (canManageOrganization as jest.Mock).mockResolvedValue(true);
  });

  it('POST /api/comunicacao/canais rejeita URL javascript:', async () => {
    const { POST } = await import('@/app/api/comunicacao/canais/route');
    const res = await POST(post('http://localhost/api/comunicacao/canais',
      JSON.stringify({ organizacaoId: 'org1', tipo: 'site', nome: 'Site', url: 'javascript:alert(1)' })));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Campo "url": endereço não permitido');
    expect(gravacoes()).toEqual([]);
  });

  it('POST /api/comunicacao/canais com JSON malformado retorna 400 (antes era 500)', async () => {
    const { POST } = await import('@/app/api/comunicacao/canais/route');
    const res = await POST(post('http://localhost/api/comunicacao/canais', '{quebrado'));
    expect(res.status).toBe(400);
  });

  it('POST /api/comunicacao/pregacoes rejeita status fora do enum', async () => {
    const { POST } = await import('@/app/api/comunicacao/pregacoes/route');
    const res = await POST(post('http://localhost/api/comunicacao/pregacoes',
      JSON.stringify({ organizacaoId: 'org1', titulo: 'T', data: '2026-12-20', status: 'APAGADA' })));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^Campo "status"/);
    expect(gravacoes()).toEqual([]);
  });

  it('POST /api/admin/versiculos rejeita tipo errado', async () => {
    const { POST } = await import('@/app/api/admin/versiculos/route');
    const res = await POST(post('http://localhost/api/admin/versiculos',
      JSON.stringify({ organizacaoId: 'org1', referencia: 316, versiculo: 'v', reflexao: 'r' })));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Campo "referencia": deve ser um texto');
    expect(gravacoes()).toEqual([]);
  });

  it('PATCH /api/liturgia/[id]/status rejeita status inválido sem consultar o banco', async () => {
    const { PATCH } = await import('@/app/api/liturgia/[id]/status/route');
    const req = new NextRequest('http://localhost/api/liturgia/l1/status', {
      method: 'PATCH', body: JSON.stringify({ status: 'XYZ' }), headers: { 'content-type': 'application/json' },
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: 'l1' }) });
    expect(res.status).toBe(400);
    expect(chamadasPrisma).toEqual([]);
  });
});
