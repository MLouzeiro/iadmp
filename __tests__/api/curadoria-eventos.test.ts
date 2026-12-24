/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { PATCH as solicitarPortalPATCH } from '@/app/api/eventos/[id]/solicitar-portal/route';
import { GET as curadoriaGET } from '@/app/api/curadoria/eventos/route';
import { PATCH as curadoriaEventoPATCH } from '@/app/api/curadoria/eventos/[id]/route';
import { GET as publicEventosGET } from '@/app/api/public/eventos/route';
import { PUT as eventoPUT } from '@/app/api/eventos/[id]/route';
import { requireAuth, hasPermission, canManageOrganization, requireSuperAdmin } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    evento: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(0),
    },
    congregacao: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'cong1' }),
    },
    organizacao: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    usuarioOrganizacao: {
      findMany: jest.fn().mockResolvedValue([{ organizacaoId: 'org-a' }]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn((arg) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  requireSuperAdmin: jest.fn(),
  hasPermission: jest.fn(),
  canManageOrganization: jest.fn(),
}));

const mockAuth = requireAuth as jest.Mock;
const mockSuper = requireSuperAdmin as jest.Mock;
const mockPerm = hasPermission as jest.Mock;
const mockCan = canManageOrganization as jest.Mock;
const mockFindUnique = prisma.evento.findUnique as jest.Mock;
const mockUpdate = prisma.evento.update as jest.Mock;
const mockFindFirst = prisma.evento.findFirst as jest.Mock;
const mockFindMany = prisma.evento.findMany as jest.Mock;
const mockOrgFindFirst = prisma.organizacao.findFirst as jest.Mock;
const mockCount = prisma.evento.count as jest.Mock;
const mockUserFindUnique = prisma.user.findUnique as jest.Mock;

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function idParams(id = 'ev1') {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({
    id: 'u1',
    email: 'a@a.com',
    name: 'Admin Congregação',
    role: 'ADMIN_IGREJA',
    congregacaoId: 'cong-a',
    congregacao: { id: 'cong-a', organizacaoId: 'org-a', ativo: true },
  });
  mockSuper.mockRejectedValue(new Error('FORBIDDEN'));
  mockPerm.mockResolvedValue(true);
  mockCan.mockResolvedValue(true);
  mockOrgFindFirst.mockResolvedValue(null);
  mockUpdate.mockResolvedValue({});
  mockCount.mockResolvedValue(0);
  mockUserFindUnique.mockResolvedValue({ role: 'ADMIN_IGREJA', congregacaoId: 'cong-a' });
});

describe('PATCH /api/eventos/[id]/solicitar-portal', () => {
  it('liga o pedido quando publicado e sem destaque ativo', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      publicarNoSite: true,
      solicitadoPortalGeral: false,
      destaqueNoPortalGeral: false,
      curadoriaStatus: 'NENHUMA',
    });
    const res = await solicitarPortalPATCH(
      jsonRequest('http://localhost/api/eventos/ev1/solicitar-portal', 'PATCH', { solicitado: true }),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ solicitadoPortalGeral: true, curadoriaStatus: 'SOLICITADA' }),
      })
    );
  });

  it('recusa pedido em evento nao publicado', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      publicarNoSite: false,
      solicitadoPortalGeral: false,
      destaqueNoPortalGeral: false,
      curadoriaStatus: 'NENHUMA',
    });
    const res = await solicitarPortalPATCH(
      jsonRequest('http://localhost/api/eventos/ev1/solicitar-portal', 'PATCH', { solicitado: true }),
      idParams()
    );
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('usuario de outra congregacao nao solicita (isolamento)', async () => {
    mockCan.mockResolvedValue(false);
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-b',
      congregacaoId: 'cong-b',
      publicarNoSite: true,
      solicitadoPortalGeral: false,
      destaqueNoPortalGeral: false,
      curadoriaStatus: 'NENHUMA',
    });
    const res = await solicitarPortalPATCH(
      jsonRequest('http://localhost/api/eventos/ev1/solicitar-portal', 'PATCH', { solicitado: true }),
      idParams()
    );
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe('GET /api/curadoria/eventos (somente master)', () => {
  it('nao-master recebe 403', async () => {
    const res = await curadoriaGET(new NextRequest('http://localhost/api/curadoria/eventos'));
    expect(res.status).toBe(403);
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('master recebe lista com KPIs e filtros aplicados', async () => {
    mockSuper.mockResolvedValue({ id: 'master', role: 'SUPER_ADMIN' });
    const res = await curadoriaGET(
      new NextRequest('http://localhost/api/curadoria/eventos?congregacaoId=cong-a&status=SOLICITADA')
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('kpis');
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ publicarNoSite: true, congregacaoId: 'cong-a', curadoriaStatus: 'SOLICITADA' }),
      })
    );
  });
});

describe('PATCH /api/curadoria/eventos/[id] (somente master)', () => {
  it('nao-master recebe 403 e nao altera nada', async () => {
    const res = await curadoriaEventoPATCH(
      jsonRequest('http://localhost/api/curadoria/eventos/ev1', 'PATCH', { acao: 'APROVAR' }),
      idParams()
    );
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('master aprova: destaque ligado, status APROVADA e curadoriaPorId gravado', async () => {
    mockSuper.mockResolvedValue({ id: 'master', role: 'SUPER_ADMIN' });
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      publicarNoSite: true,
      solicitadoPortalGeral: true,
      destaqueNoPortalGeral: false,
      curadoriaStatus: 'SOLICITADA',
    });
    const res = await curadoriaEventoPATCH(
      jsonRequest('http://localhost/api/curadoria/eventos/ev1', 'PATCH', { acao: 'APROVAR' }),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          destaqueNoPortalGeral: true,
          curadoriaStatus: 'APROVADA',
          curadoriaPorId: 'master',
        }),
      })
    );
  });

  it('master remove: destaque desligado e status NENHUMA', async () => {
    mockSuper.mockResolvedValue({ id: 'master', role: 'SUPER_ADMIN' });
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      publicarNoSite: true,
      solicitadoPortalGeral: true,
      destaqueNoPortalGeral: true,
      curadoriaStatus: 'APROVADA',
    });
    const res = await curadoriaEventoPATCH(
      jsonRequest('http://localhost/api/curadoria/eventos/ev1', 'PATCH', { acao: 'REMOVER' }),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ destaqueNoPortalGeral: false, curadoriaStatus: 'NENHUMA' }),
      })
    );
  });

  it('recusa aprovar evento nao publicado', async () => {
    mockSuper.mockResolvedValue({ id: 'master', role: 'SUPER_ADMIN' });
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      publicarNoSite: false,
      solicitadoPortalGeral: true,
      destaqueNoPortalGeral: false,
      curadoriaStatus: 'SOLICITADA',
    });
    const res = await curadoriaEventoPATCH(
      jsonRequest('http://localhost/api/curadoria/eventos/ev1', 'PATCH', { acao: 'APROVAR' }),
      idParams()
    );
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe('destaqueNoPortalGeral via PUT /api/eventos/[id]', () => {
  it('nao-master nao consegue ligar destaque (campo ignorado no servidor)', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      dataEvento: new Date('2026-12-20T22:30:00.000Z'),
      dataFim: null,
    });
    const res = await eventoPUT(
      jsonRequest('http://localhost/api/eventos/ev1', 'PUT', {
        destaqueNoPortalGeral: true,
        curadoriaStatus: 'APROVADA',
      }),
      idParams()
    );
    expect(res.status).toBe(200);
    const chamada = mockUpdate.mock.calls[0][0];
    expect(chamada.data).not.toHaveProperty('destaqueNoPortalGeral');
    expect(chamada.data).not.toHaveProperty('curadoriaStatus');
  });

  it('master liga o destaque diretamente', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      dataEvento: new Date('2026-12-20T22:30:00.000Z'),
      dataFim: null,
    });
    mockAuth.mockResolvedValue({
      id: 'master',
      email: 'm@m.com',
      name: 'Master',
      role: 'SUPER_ADMIN',
      congregacaoId: null,
      congregacao: null,
    });
    mockUserFindUnique.mockResolvedValue({ role: 'SUPER_ADMIN' });
    const res = await eventoPUT(
      jsonRequest('http://localhost/api/eventos/ev1', 'PUT', { destaqueNoPortalGeral: true }),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ destaqueNoPortalGeral: true, curadoriaStatus: 'APROVADA' }),
      })
    );
  });

  it('despublicar remove o destaque e o pedido', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'ev1',
      organizacaoId: 'org-a',
      congregacaoId: 'cong-a',
      dataEvento: new Date('2026-12-20T22:30:00.000Z'),
      dataFim: null,
    });
    const res = await eventoPUT(
      jsonRequest('http://localhost/api/eventos/ev1', 'PUT', { publicarNoSite: false }),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          publicarNoSite: false,
          destaqueNoPortalGeral: false,
          solicitadoPortalGeral: false,
          curadoriaStatus: 'NENHUMA',
        }),
      })
    );
  });
});

describe('GET /api/public/eventos?escopo=geral', () => {
  it('devolve somente eventos aprovados (destaque ligado), futuros primeiro', async () => {
    const res = await publicEventosGET(
      new NextRequest('http://localhost/api/public/eventos?escopo=geral')
    );
    expect(res.status).toBe(200);
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          publicarNoSite: true,
          destaqueNoPortalGeral: true,
          dataEvento: expect.objectContaining({ gte: expect.any(Date) }),
        }),
        orderBy: { dataEvento: 'asc' },
      })
    );
    expect(mockOrgFindFirst).not.toHaveBeenCalled();
  });
});

describe('GET /api/public/proximo-evento', () => {
  it('escopo=geral consulta apenas aprovados e em destaque', async () => {
    const { GET } = await import('@/app/api/public/proximo-evento/route');
    const res = await GET(new NextRequest('http://localhost/api/public/proximo-evento?escopo=geral'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('evento');
    expect(mockFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ publicarNoSite: true, destaqueNoPortalGeral: true }),
      })
    );
  });

  it('slug consulta eventos publicados da organizacao', async () => {
    mockOrgFindFirst.mockResolvedValue({ id: 'org-a' });
    const { GET } = await import('@/app/api/public/proximo-evento/route');
    const res = await GET(new NextRequest('http://localhost/api/public/proximo-evento?slug=igreja-x'));
    expect(res.status).toBe(200);
    expect(mockFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizacaoId: 'org-a', publicarNoSite: true }),
      })
    );
  });
});
