/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { POST as publicacaoPOST } from '@/app/api/publicacoes/route';
import { PUT as publicacaoPUT } from '@/app/api/publicacoes/[id]/route';
import { GET as publicasGET } from '@/app/api/public/publicacoes/route';
import { prisma } from '@/lib/prisma';
import { requireAuth, requireSuperAdmin } from '@/lib/auth-helpers';
import { resolvePublicOrganizacaoId } from '@/lib/tenant';
import { publicacaoVigenteWhere } from '@/lib/publicacoes';

jest.mock('@/lib/prisma', () => {
  const tx = {
    publicacao: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    publicacaoOrganizacao: {
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    organizacao: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    usuarioOrganizacao: {
      findMany: jest.fn(),
    },
  };
  return {
    prisma: {
      ...tx,
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
    },
  };
});

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  requireSuperAdmin: jest.fn(),
  hasPermission: jest.fn().mockResolvedValue(true),
  canManageOrganization: jest.fn().mockResolvedValue(true),
  getSessionUser: jest.fn(),
  getUserPermissions: jest.fn().mockResolvedValue([]),
  getUserOrganizations: jest.fn().mockResolvedValue([]),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
  extractRequestMeta: jest.fn(() => ({ ip: null, userAgent: null })),
}));

jest.mock('@/lib/tenant', () => ({
  resolvePublicOrganizacaoId: jest.fn(),
}));

const mockAuth = requireAuth as jest.Mock;
const mockSuperAdmin = requireSuperAdmin as jest.Mock;
const mockResolvePublicOrg = resolvePublicOrganizacaoId as jest.Mock;

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', role: 'SUPER_ADMIN', name: 'Master', email: 'master@iadmp.com' });
  mockSuperAdmin.mockResolvedValue({ id: 'u1', role: 'SUPER_ADMIN' });
  mockResolvePublicOrg.mockResolvedValue('org-a');
  (prisma.organizacao.findMany as jest.Mock).mockResolvedValue([{ id: 'org-a' }, { id: 'org-b' }]);
  (prisma.publicacao.create as jest.Mock).mockImplementation(({ data }) => Promise.resolve({ id: 'p1', ...data }));
  (prisma.publicacaoOrganizacao.create as jest.Mock).mockResolvedValue({});
  (prisma.publicacaoOrganizacao.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
  (prisma.publicacaoOrganizacao.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
  (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
  (prisma.publicacao.findMany as jest.Mock).mockResolvedValue([]);
});

describe('POST /api/publicacoes', () => {
  it('retorna 401 sem sessão', async () => {
    mockSuperAdmin.mockRejectedValueOnce(new Error('UNAUTHORIZED'));
    const res = await publicacaoPOST(
      jsonRequest('http://localhost/api/publicacoes', 'POST', {
        titulo: 'Aviso',
        conteudo: 'Conteúdo',
        publicarEmTodas: true,
      })
    );
    expect(res.status).toBe(401);
    expect(prisma.publicacao.create).not.toHaveBeenCalled();
  });

  it('publica automaticamente em todas as organizações ativas quando publicarEmTodas é true', async () => {
    const res = await publicacaoPOST(
      jsonRequest('http://localhost/api/publicacoes', 'POST', {
        titulo: 'Aviso geral',
        conteudo: 'Conteúdo geral',
        publicarEmTodas: true,
      })
    );

    expect(res.status).toBe(201);
    expect(prisma.publicacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PUBLICADA',
          publicarEmTodas: true,
          publicadoPorId: 'u1',
          dataInicio: null,
          dataFim: null,
        }),
      })
    );
    expect(prisma.publicacaoOrganizacao.create).toHaveBeenCalledTimes(2);
    expect(prisma.publicacaoOrganizacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizacaoId: 'org-a', status: 'PUBLICADO', publicadoPorId: 'u1' }),
      })
    );
    expect(prisma.publicacaoOrganizacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizacaoId: 'org-b', status: 'PUBLICADO', publicadoPorId: 'u1' }),
      })
    );
  });

  it('mantém rascunho com destinos pendentes no modo individual', async () => {
    const res = await publicacaoPOST(
      jsonRequest('http://localhost/api/publicacoes', 'POST', {
        titulo: 'Aviso local',
        conteudo: 'Conteúdo local',
        publicarEmTodas: false,
        organizacoesIds: ['org-a'],
      })
    );

    expect(res.status).toBe(201);
    expect(prisma.publicacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'RASCUNHO',
          publicarEmTodas: false,
          publicadoEm: null,
          publicadoPorId: null,
        }),
      })
    );
    expect(prisma.publicacaoOrganizacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizacaoId: 'org-a', status: 'PENDENTE' }),
      })
    );
  });

  it('rejeita o modo individual sem organizações', async () => {
    const res = await publicacaoPOST(
      jsonRequest('http://localhost/api/publicacoes', 'POST', {
        titulo: 'Aviso sem destino',
        conteudo: 'Conteúdo',
        publicarEmTodas: false,
        organizacoesIds: [],
      })
    );
    expect(res.status).toBe(400);
    expect(prisma.publicacao.create).not.toHaveBeenCalled();
  });

  it('rejeita período em que a data final é anterior à inicial', async () => {
    const res = await publicacaoPOST(
      jsonRequest('http://localhost/api/publicacoes', 'POST', {
        titulo: 'Aviso com período inválido',
        conteudo: 'Conteúdo',
        publicarEmTodas: true,
        dataInicio: '2026-12-20',
        dataFim: '2026-12-10',
      })
    );
    expect(res.status).toBe(400);
    expect(prisma.publicacao.create).not.toHaveBeenCalled();
  });
});

describe('PUT /api/publicacoes/[id]', () => {
  it('ao escolher todas, publica em todas as organizações e atualiza o período', async () => {
    const existing = {
      id: 'p1',
      titulo: 'Aviso',
      conteudo: 'Conteúdo',
      tipo: 'AVISO',
      status: 'RASCUNHO',
      publicarEmTodas: false,
      dataInicio: null,
      dataFim: null,
      destinos: [{ id: 'd1', organizacaoId: 'org-a', status: 'PENDENTE' }],
    };
    (prisma.publicacao.findUnique as jest.Mock).mockResolvedValueOnce(existing);
    (prisma.publicacao.update as jest.Mock).mockImplementationOnce(({ data }) => Promise.resolve({ ...existing, ...data }));

    const res = await publicacaoPUT(
      jsonRequest('http://localhost/api/publicacoes/p1', 'PUT', {
        publicarEmTodas: true,
        dataInicio: '2026-12-01',
        dataFim: '2026-12-31',
      }),
      { params: Promise.resolve({ id: 'p1' }) }
    );

    expect(res.status).toBe(200);
    expect(prisma.publicacao.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        data: expect.objectContaining({
          publicarEmTodas: true,
          status: 'PUBLICADA',
          publicadoPorId: 'u1',
          dataInicio: new Date('2026-12-01T00:00:00.000Z'),
          dataFim: new Date('2026-12-31T00:00:00.000Z'),
        }),
      })
    );
    expect(prisma.publicacaoOrganizacao.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { publicacaoId: 'p1', organizacaoId: { in: ['org-a', 'org-b'] }, status: { not: 'PUBLICADO' } },
        data: expect.objectContaining({ status: 'PUBLICADO', publicadoPorId: 'u1' }),
      })
    );
    expect(prisma.publicacaoOrganizacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizacaoId: 'org-b', status: 'PUBLICADO' }),
      })
    );
  });

  it('rejeita período inválido considerando as datas já salvas', async () => {
    (prisma.publicacao.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'p1',
      status: 'PUBLICADA',
      dataInicio: new Date('2026-12-20T00:00:00.000Z'),
      dataFim: new Date('2026-12-31T00:00:00.000Z'),
      destinos: [],
    });

    const res = await publicacaoPUT(
      jsonRequest('http://localhost/api/publicacoes/p1', 'PUT', { dataFim: '2026-12-10' }),
      { params: Promise.resolve({ id: 'p1' }) }
    );
    expect(res.status).toBe(400);
    expect(prisma.publicacao.update).not.toHaveBeenCalled();
  });
});

describe('GET /api/public/publicacoes', () => {
  it('consulta sem sessão apenas publicações publicadas, com destino publicado e vigentes', async () => {
    (prisma.publicacao.findMany as jest.Mock).mockResolvedValueOnce([
      { id: 'p1', titulo: 'Publicação vigente', conteudo: 'Texto', tipo: 'AVISO' },
    ]);

    const res = await publicasGET(new NextRequest('http://localhost/api/public/publicacoes?slug=matriz&limit=3'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.publicacoes).toHaveLength(1);
    expect(resolvePublicOrganizacaoId).toHaveBeenCalledWith({ slug: 'matriz', organizacaoId: null });
    expect(prisma.publicacao.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'PUBLICADA',
          destinos: { some: { organizacaoId: 'org-a', status: 'PUBLICADO' } },
          AND: expect.any(Array),
        }),
        take: 3,
      })
    );
    expect(requireAuth).not.toHaveBeenCalled();
  });

  it('retorna lista vazia quando a organização pública não existe', async () => {
    mockResolvePublicOrg.mockResolvedValueOnce(null);
    const res = await publicasGET(new NextRequest('http://localhost/api/public/publicacoes?slug=inexistente'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ publicacoes: [] });
    expect(prisma.publicacao.findMany).not.toHaveBeenCalled();
  });
});

describe('publicacaoVigenteWhere', () => {
  it('usa a data civil de Fortaleza como corte para início e fim', () => {
    const where = publicacaoVigenteWhere(new Date('2026-12-16T02:00:00.000Z'));
    const inicio = (where.AND[0] as { OR: Array<{ dataInicio?: { lte?: Date } }> }).OR[1].dataInicio?.lte;
    const fim = (where.AND[1] as { OR: Array<{ dataFim?: { gte?: Date } }> }).OR[1].dataFim?.gte;
    expect(inicio?.toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(fim?.toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
});
