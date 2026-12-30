/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as eventosGET, POST as eventosPOST } from '@/app/api/eventos/route';
import {
  GET as eventoGET,
  PUT as eventoPUT,
  DELETE as eventoDELETE,
} from '@/app/api/eventos/[id]/route';
import { requireAuth, hasPermission, canManageOrganization } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    evento: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    congregacao: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'cong1' }),
    },
    usuarioOrganizacao: {
      findMany: jest.fn().mockResolvedValue([{ organizacaoId: 'org-a' }]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    eventoOrganizador: {
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn((cb) => cb(prisma)),
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
  canManageOrganization: jest.fn(),
}));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;
const mockCan = canManageOrganization as jest.Mock;
const mockFindUnique = prisma.evento.findUnique as jest.Mock;
const mockFindMany = prisma.evento.findMany as jest.Mock;

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function idParams(id = 'id1') {
  return { params: Promise.resolve({ id }) };
}

function dataFutura(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', email: 'a@a.com', name: 'User', role: 'PASTOR' });
  mockPerm.mockResolvedValue(true);
  mockCan.mockResolvedValue(true);
});

describe('isolamento de eventos por organizacao', () => {
  it('GET /api/eventos filtra pelos vinculos do usuario', async () => {
    const res = await eventosGET(new NextRequest('http://localhost/api/eventos'));
    expect(res.status).toBe(200);
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizacaoId: { in: ['org-a'] } }),
      })
    );
  });

  it('GET /api/eventos com organizacaoId alheio retorna 403', async () => {
    const res = await eventosGET(new NextRequest('http://localhost/api/eventos?organizacaoId=org-b'));
    expect(res.status).toBe(403);
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('GET /api/eventos/[id] de outra organizacao retorna 403', async () => {
    mockFindUnique.mockResolvedValue({ id: 'id1', organizacaoId: 'org-outra' });
    mockCan.mockResolvedValue(false);
    const res = await eventoGET(new NextRequest('http://localhost/api/eventos/id1'), idParams());
    expect(res.status).toBe(403);
  });

  it('PUT /api/eventos/[id] de outra organizacao retorna 403 e nao edita', async () => {
    mockFindUnique.mockResolvedValue({ id: 'id1', organizacaoId: 'org-outra' });
    mockCan.mockResolvedValue(false);
    const res = await eventoPUT(
      jsonRequest('http://localhost/api/eventos/id1', 'PUT', { nome: 'Hackeado' }),
      idParams()
    );
    expect(res.status).toBe(403);
    expect(prisma.evento.update).not.toHaveBeenCalled();
  });

  it('DELETE /api/eventos/[id] de outra organizacao retorna 403 e nao exclui', async () => {
    mockFindUnique.mockResolvedValue({ id: 'id1', organizacaoId: 'org-outra' });
    mockCan.mockResolvedValue(false);
    const res = await eventoDELETE(jsonRequest('http://localhost/api/eventos/id1', 'DELETE'), idParams());
    expect(res.status).toBe(403);
    expect(prisma.evento.delete).not.toHaveBeenCalled();
  });

  it('POST /api/eventos recusa organizacaoId alheio no corpo', async () => {
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', {
        nome: 'Culto',
        dataInicio: dataFutura(),
        dataEvento: dataFutura(),
        horaInicio: '19:00',
        organizacaoId: 'org-outra',
      })
    );
    expect(res.status).toBe(403);
    expect(prisma.evento.create).not.toHaveBeenCalled();
  });

  it('POST /api/eventos grava na organizacao alvo quando autorizado', async () => {
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', {
        nome: 'Culto',
        dataInicio: dataFutura(),
        dataEvento: dataFutura(),
        horaInicio: '19:00',
        organizacaoId: 'org-a',
      })
    );
    expect(res.status).toBe(201);
    expect(prisma.evento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizacaoId: 'org-a', nome: 'Culto' }),
      })
    );
  });

  it('POST /api/eventos combina data + hora no instante de inicio (Fortaleza)', async () => {
    const data = dataFutura();
    await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', {
        nome: 'Culto',
        dataInicio: data,
        dataEvento: data,
        horaInicio: '19:30',
        organizacaoId: 'org-a',
      })
    );
    expect(prisma.evento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dataEvento: new Date(`${data}T22:30:00.000Z`),
          dataInicio: new Date(`${data}T22:30:00.000Z`),
        }),
      })
    );
  });

  it('POST /api/eventos recusa inicio no passado', async () => {
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', {
        nome: 'Culto',
        dataInicio: '2020-01-01',
        dataEvento: '2020-01-01',
        horaInicio: '19:00',
      })
    );
    expect(res.status).toBe(400);
    expect(prisma.evento.create).not.toHaveBeenCalled();
  });

  it('POST /api/eventos exige hora de inicio', async () => {
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', {
        nome: 'Culto',
        dataInicio: dataFutura(),
        dataEvento: dataFutura(),
      })
    );
    expect(res.status).toBe(400);
    expect(prisma.evento.create).not.toHaveBeenCalled();
  });

  it('POST /api/eventos sem permissao retorna 403', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', {
        nome: 'Culto',
        dataInicio: dataFutura(),
        dataEvento: dataFutura(),
        horaInicio: '19:00',
      })
    );
    expect(res.status).toBe(403);
  });

  it('PUT /api/eventos/[id] recusa termino anterior ao inicio', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'id1',
      organizacaoId: 'org-a',
      dataEvento: new Date('2026-12-20T22:30:00.000Z'),
      dataFim: null,
    });
    const res = await eventoPUT(
      jsonRequest('http://localhost/api/eventos/id1', 'PUT', {
        dataEvento: '2026-12-20',
        horaInicio: '19:30',
        dataFim: '2026-12-20',
        horaFim: '18:00',
      }),
      idParams()
    );
    expect(res.status).toBe(400);
    expect(prisma.evento.update).not.toHaveBeenCalled();
  });

  it('PUT /api/eventos/[id] combina data + hora e sincroniza dataInicio', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'id1',
      organizacaoId: 'org-a',
      dataEvento: new Date('2026-12-20T22:30:00.000Z'),
      dataFim: null,
    });
    await eventoPUT(
      jsonRequest('http://localhost/api/eventos/id1', 'PUT', {
        dataEvento: '2026-12-20',
        horaInicio: '19:30',
      }),
      idParams()
    );
    expect(prisma.evento.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dataEvento: new Date('2026-12-20T22:30:00.000Z'),
          dataInicio: new Date('2026-12-20T22:30:00.000Z'),
        }),
      })
    );
  });
});

describe('POST /api/eventos - destaque no portal geral', () => {
  const corpo = (extra: Record<string, unknown>) => ({
    nome: 'Culto da virada',
    dataInicio: dataFutura(),
    dataEvento: dataFutura(),
    horaInicio: '22:00',
    organizacaoId: 'org-a',
    publicarNoSite: true,
    ...extra,
  });

  it('master cria o evento já destacado e aprovado', async () => {
    mockAuth.mockResolvedValue({ id: 'm1', email: 'm@a.com', name: 'Master', role: 'SUPER_ADMIN' });
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', corpo({ destaqueNoPortalGeral: true }))
    );
    expect(res.status).toBe(201);
    expect(prisma.evento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          destaqueNoPortalGeral: true,
          curadoriaStatus: 'APROVADA',
          curadoriaPorId: 'm1',
        }),
      })
    );
  });

  it('não-master não consegue criar evento destacado', async () => {
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', corpo({ destaqueNoPortalGeral: true }))
    );
    expect(res.status).toBe(201);
    const data = (prisma.evento.create as jest.Mock).mock.calls[0][0].data;
    expect(data.destaqueNoPortalGeral).toBeUndefined();
  });

  it('master sem publicar no site não destaca', async () => {
    mockAuth.mockResolvedValue({ id: 'm1', email: 'm@a.com', name: 'Master', role: 'SUPER_ADMIN' });
    const res = await eventosPOST(
      jsonRequest('http://localhost/api/eventos', 'POST', corpo({ publicarNoSite: false, destaqueNoPortalGeral: true }))
    );
    expect(res.status).toBe(201);
    const data = (prisma.evento.create as jest.Mock).mock.calls[0][0].data;
    expect(data.destaqueNoPortalGeral).toBeUndefined();
  });
});
