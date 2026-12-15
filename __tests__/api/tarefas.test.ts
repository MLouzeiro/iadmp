/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as tarefasGET, POST as tarefasPOST } from '@/app/api/tarefas/route';
import { PATCH as tarefaPATCH, DELETE as tarefaDELETE } from '@/app/api/tarefas/[id]/route';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    tarefaInterna: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(0),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ congregacaoId: null }),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({}),
    },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
  requireSuperAdmin: jest.fn(),
  getSessionUser: jest.fn(),
  getUserPermissions: jest.fn().mockResolvedValue([]),
}));

const mockAuth = requireAuth as jest.Mock;
const mockHasPermission = hasPermission as jest.Mock;

function requisicao(url: string, method = 'GET', body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function params(id = 't1') {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', email: 'dev@iadmp.com', name: 'Dev', role: 'SUPER_ADMIN' });
  mockHasPermission.mockResolvedValue(false);
  (prisma.tarefaInterna.findMany as jest.Mock).mockResolvedValue([]);
  (prisma.tarefaInterna.create as jest.Mock).mockResolvedValue({
    id: 't1', titulo: 'Erro no upload', tipo: 'BUG', status: 'BACKLOG', prioridade: 'MEDIA', origem: 'USUARIO',
  });
  (prisma.tarefaInterna.findUnique as jest.Mock).mockResolvedValue({
    id: 't1', titulo: 'Erro no upload', tipo: 'BUG', status: 'BACKLOG', prioridade: 'MEDIA', atribuidoAId: null,
  });
  (prisma.tarefaInterna.update as jest.Mock).mockResolvedValue({
    id: 't1', titulo: 'Erro no upload', tipo: 'BUG', status: 'CONCLUIDO', prioridade: 'MEDIA', atribuidoAId: null,
  });
});

describe('GET /api/tarefas', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValueOnce(new Error('UNAUTHORIZED'));
    const res = await tarefasGET(requisicao('http://localhost/api/tarefas'));
    expect(res.status).toBe(401);
  });

  it('retorna 403 para não-master sem permissão', async () => {
    mockAuth.mockResolvedValueOnce({ id: 'u2', role: 'MEMBER' });
    mockHasPermission.mockResolvedValueOnce(false);
    const res = await tarefasGET(requisicao('http://localhost/api/tarefas'));
    expect(res.status).toBe(403);
  });

  it('retorna 200 para SUPER_ADMIN', async () => {
    const res = await tarefasGET(requisicao('http://localhost/api/tarefas'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('retorna contagem e assuntos dos chamados abertos', async () => {
    const itens = [
      { id: 't1', titulo: 'Erro no upload', tipo: 'BUG', status: 'BACKLOG', prioridade: 'ALTA', createdAt: '2026-12-15T10:00:00.000Z' },
    ];
    (prisma.tarefaInterna.count as jest.Mock).mockResolvedValueOnce(4).mockResolvedValueOnce(1);
    (prisma.tarefaInterna.findMany as jest.Mock).mockResolvedValueOnce(itens);
    const res = await tarefasGET(requisicao('http://localhost/api/tarefas?contagem=1'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ abertas: 4, urgentes: 1, itens });
    expect(prisma.tarefaInterna.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: { not: 'CONCLUIDO' } },
      take: 10,
    }));
  });
});

describe('POST /api/tarefas', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValueOnce(new Error('UNAUTHORIZED'));
    const res = await tarefasPOST(requisicao('http://localhost/api/tarefas', 'POST', { titulo: 'Bug no upload' }));
    expect(res.status).toBe(401);
  });

  it('retorna 400 para título inválido', async () => {
    const res = await tarefasPOST(requisicao('http://localhost/api/tarefas', 'POST', { titulo: 'x' }));
    expect(res.status).toBe(400);
    expect(prisma.tarefaInterna.create).not.toHaveBeenCalled();
  });

  it('cria tarefa e audita', async () => {
    const res = await tarefasPOST(
      requisicao('http://localhost/api/tarefas', 'POST', {
        titulo: 'Erro no upload de banner',
        descricao: 'Ao enviar o arquivo aparece erro',
        tipo: 'BUG',
        origem: 'LEVI',
        rota: '/admin/banners',
        contexto: { pathname: '/admin/banners' },
      }),
    );
    expect(res.status).toBe(201);
    expect(prisma.tarefaInterna.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          titulo: 'Erro no upload de banner',
          tipo: 'BUG',
          origem: 'LEVI',
          criadoPorId: 'u1',
          rota: '/admin/banners',
        }),
      }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('força status e prioridade padrão para usuário comum', async () => {
    mockAuth.mockResolvedValueOnce({ id: 'u2', role: 'MEMBER' });
    await tarefasPOST(
      requisicao('http://localhost/api/tarefas', 'POST', {
        titulo: 'Sugestão de melhoria',
        tipo: 'TAREFA',
        status: 'CONCLUIDO',
        prioridade: 'URGENTE',
      }),
    );
    expect(prisma.tarefaInterna.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: 'SUGESTAO',
          status: 'BACKLOG',
          prioridade: 'MEDIA',
          atribuidoAId: null,
        }),
      }),
    );
  });
});

describe('PATCH /api/tarefas/[id]', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValueOnce(new Error('UNAUTHORIZED'));
    const res = await tarefaPATCH(requisicao('http://localhost/api/tarefas/t1', 'PATCH', { status: 'REVISAO' }), params());
    expect(res.status).toBe(401);
  });

  it('retorna 404 quando a tarefa não existe', async () => {
    (prisma.tarefaInterna.findUnique as jest.Mock).mockResolvedValueOnce(null);
    const res = await tarefaPATCH(requisicao('http://localhost/api/tarefas/t1', 'PATCH', { status: 'REVISAO' }), params());
    expect(res.status).toBe(404);
  });

  it('conclui a tarefa preenchendo concluidaEm', async () => {
    const res = await tarefaPATCH(requisicao('http://localhost/api/tarefas/t1', 'PATCH', { status: 'CONCLUIDO' }), params());
    expect(res.status).toBe(200);
    expect(prisma.tarefaInterna.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 't1' },
        data: expect.objectContaining({ status: 'CONCLUIDO', concluidaEm: expect.any(Date) }),
      }),
    );
  });

  it('retorna 403 para não-master sem permissão', async () => {
    mockAuth.mockResolvedValueOnce({ id: 'u2', role: 'MEMBER' });
    mockHasPermission.mockResolvedValueOnce(false);
    const res = await tarefaPATCH(requisicao('http://localhost/api/tarefas/t1', 'PATCH', { status: 'REVISAO' }), params());
    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/tarefas/[id]', () => {
  it('exclui a tarefa e audita', async () => {
    const res = await tarefaDELETE(requisicao('http://localhost/api/tarefas/t1', 'DELETE'), params());
    expect(res.status).toBe(200);
    expect(prisma.tarefaInterna.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });
});
