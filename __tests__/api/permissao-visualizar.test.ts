/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';

// Prisma: qualquer modelo/método vira um mock vazio. Se a rota consultar o banco
// antes de checar a permissão, o teste de "não consulta" falha.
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

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;

type Handler = (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

const casos: Array<{ rota: string; modulo: string; carregar: () => Promise<{ GET: unknown }> }> = [
  { rota: 'membros', modulo: 'membros', carregar: () => import('@/app/api/membros/route') },
  { rota: 'membros/[id]', modulo: 'membros', carregar: () => import('@/app/api/membros/[id]/route') },
  { rota: 'usuarios', modulo: 'usuarios', carregar: () => import('@/app/api/usuarios/route') },
  { rota: 'usuarios/[id]', modulo: 'usuarios', carregar: () => import('@/app/api/usuarios/[id]/route') },
  { rota: 'financeiro/[id]', modulo: 'financeiro', carregar: () => import('@/app/api/financeiro/[id]/route') },
  { rota: 'financeiro/campanhas/[id]', modulo: 'financeiro', carregar: () => import('@/app/api/financeiro/campanhas/[id]/route') },
  { rota: 'financeiro/categorias/[id]', modulo: 'financeiro', carregar: () => import('@/app/api/financeiro/categorias/[id]/route') },
  { rota: 'lideranca', modulo: 'lideranca', carregar: () => import('@/app/api/lideranca/route') },
  { rota: 'lideranca/[id]', modulo: 'lideranca', carregar: () => import('@/app/api/lideranca/[id]/route') },
  { rota: 'lideranca/indicadores', modulo: 'lideranca', carregar: () => import('@/app/api/lideranca/indicadores/route') },
  { rota: 'indicadores/lideranca-detalhada', modulo: 'lideranca', carregar: () => import('@/app/api/indicadores/lideranca-detalhada/route') },
  { rota: 'aniversariantes/configuracao', modulo: 'aniversariantes', carregar: () => import('@/app/api/aniversariantes/configuracao/route') },
  { rota: 'avisos', modulo: 'avisos', carregar: () => import('@/app/api/avisos/route') },
  { rota: 'avisos/[id]', modulo: 'avisos', carregar: () => import('@/app/api/avisos/[id]/route') },
  { rota: 'eventos', modulo: 'eventos', carregar: () => import('@/app/api/eventos/route') },
  { rota: 'eventos/[id]', modulo: 'eventos', carregar: () => import('@/app/api/eventos/[id]/route') },
  { rota: 'galeria/[id]', modulo: 'galeria', carregar: () => import('@/app/api/galeria/[id]/route') },
  { rota: 'banners/[id]', modulo: 'banners', carregar: () => import('@/app/api/banners/[id]/route') },
  { rota: 'oportunidades/[id]', modulo: 'oportunidades', carregar: () => import('@/app/api/oportunidades/[id]/route') },
  { rota: 'ministerios/[id]', modulo: 'ministerios', carregar: () => import('@/app/api/ministerios/[id]/route') },
  { rota: 'comunicacao/dashboard', modulo: 'comunicacao', carregar: () => import('@/app/api/comunicacao/dashboard/route') },
];

const membro = { id: 'u-membro', role: 'MEMBER', organizacoes: ['org-a'] };

function chamar(GET: unknown, id = 'outro-id') {
  const req = new NextRequest('http://localhost/api/teste');
  return (GET as Handler)(req, { params: Promise.resolve({ id }) });
}

describe('GET das listagens exige permissão visualizar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    chamadasPrisma.length = 0;
    mockAuth.mockResolvedValue(membro);
  });

  it.each(casos)('$rota retorna 403 sem $modulo:visualizar e não consulta o banco', async ({ modulo, carregar }) => {
    mockPerm.mockResolvedValue(false);
    const { GET } = await carregar();
    const res = await chamar(GET);

    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Sem permissão/);
    expect(mockPerm).toHaveBeenCalledWith(membro.id, modulo, 'visualizar');
    expect(chamadasPrisma).toEqual([]);
  });

  it.each(casos)('$rota retorna 401 sem sessão', async ({ carregar }) => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const { GET } = await carregar();
    const res = await chamar(GET);
    expect(res.status).toBe(401);
  });

  it('usuarios/[id]: o próprio usuário consulta o seu cadastro sem usuarios:visualizar', async () => {
    mockPerm.mockResolvedValue(false);
    const { GET } = await import('@/app/api/usuarios/[id]/route');
    const res = await chamar(GET, membro.id);
    expect(res.status).not.toBe(403);
  });
});
