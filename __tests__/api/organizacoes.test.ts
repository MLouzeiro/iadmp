/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as organizacoesGET } from '@/app/api/organizacoes/route';
import { prisma } from '@/lib/prisma';
import { requireAuth, getUserOrganizations } from '@/lib/auth-helpers';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    organizacao: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    configuracoesIgreja: {
      create: jest.fn(),
    },
    paginaPublica: {
      create: jest.fn(),
    },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  getSessionUser: jest.fn(),
  requireSuperAdmin: jest.fn(),
  getUserOrganizations: jest.fn(),
  canManageOrganization: jest.fn(),
  hasPermission: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

const mockAuth = requireAuth as jest.Mock;
const mockGetUserOrganizations = getUserOrganizations as jest.Mock;
const mockFindMany = prisma.organizacao.findMany as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', role: 'SUPER_ADMIN' });
  mockGetUserOrganizations.mockResolvedValue([{ id: 'org-a', nome: 'Sede', ativo: true }]);
  mockFindMany.mockResolvedValue([]);
});

describe('GET /api/organizacoes', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValueOnce(new Error('UNAUTHORIZED'));

    const res = await organizacoesGET(new NextRequest('http://localhost/api/organizacoes'));

    expect(res.status).toBe(401);
    expect(mockGetUserOrganizations).not.toHaveBeenCalled();
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('SUPER_ADMIN sem parâmetro recebe apenas organizações ativas', async () => {
    const res = await organizacoesGET(new NextRequest('http://localhost/api/organizacoes'));

    expect(res.status).toBe(200);
    expect(mockGetUserOrganizations).toHaveBeenCalledWith('u1');
    expect(mockFindMany).not.toHaveBeenCalled();
    expect(await res.json()).toEqual([{ id: 'org-a', nome: 'Sede', ativo: true }]);
  });

  it('SUPER_ADMIN com incluirInativas=true recebe também as desativadas', async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: 'org-a', nome: 'Sede', ativo: true, _count: { membros: 10 } },
      { id: 'org-b', nome: 'Congregação Antiga', ativo: false, _count: { membros: 2 } },
    ]);

    const res = await organizacoesGET(
      new NextRequest('http://localhost/api/organizacoes?incluirInativas=true')
    );

    expect(res.status).toBe(200);
    expect(mockGetUserOrganizations).not.toHaveBeenCalled();
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { nome: 'asc' },
        include: expect.objectContaining({ _count: expect.any(Object) }),
      })
    );
    expect(mockFindMany.mock.calls[0][0].where).toBeUndefined();
    const body = await res.json();
    expect(body).toHaveLength(2);
    expect(body[1]).toMatchObject({ id: 'org-b', ativo: false });
  });

  it('não-SUPER_ADMIN não consegue listar inativas mesmo com o parâmetro', async () => {
    mockAuth.mockResolvedValueOnce({ id: 'u2', role: 'ADMIN_IGREJA' });

    const res = await organizacoesGET(
      new NextRequest('http://localhost/api/organizacoes?incluirInativas=true')
    );

    expect(res.status).toBe(200);
    expect(mockGetUserOrganizations).toHaveBeenCalledWith('u2');
    expect(mockFindMany).not.toHaveBeenCalled();
  });
});
