import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { tarefaInternaUpdateSchema } from '@/lib/validations';

const TAREFA_SELECT = {
  id: true,
  titulo: true,
  descricao: true,
  tipo: true,
  status: true,
  prioridade: true,
  origem: true,
  rota: true,
  contexto: true,
  resolucao: true,
  notificar: true,
  criadoPorId: true,
  atribuidoAId: true,
  concluidaEm: true,
  createdAt: true,
  updatedAt: true,
  criadoPor: { select: { id: true, name: true, email: true } },
  atribuidoA: { select: { id: true, name: true, email: true } },
} as const;

async function exigirAdmin(userId: string, role: string) {
  if (role === 'SUPER_ADMIN') return;
  const permitido = await hasPermission(userId, 'tarefas', 'editar');
  if (!permitido) {
    const erro = new Error('FORBIDDEN');
    throw erro;
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth();
    await exigirAdmin(user.id, user.role);
    const { id } = await params;
    const body = await request.json();
    const validated = tarefaInternaUpdateSchema.parse(body);

    const existente = await prisma.tarefaInterna.findUnique({ where: { id } });
    if (!existente) return NextResponse.json({ error: 'Tarefa não encontrada' }, { status: 404 });

    if (validated.atribuidoAId) {
      const responsavel = await prisma.user.findUnique({
        where: { id: validated.atribuidoAId },
        select: { id: true },
      });
      if (!responsavel) return NextResponse.json({ error: 'Responsável inválido' }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    if (validated.titulo !== undefined) data.titulo = validated.titulo;
    if (validated.descricao !== undefined) data.descricao = validated.descricao || null;
    if (validated.tipo !== undefined) data.tipo = validated.tipo;
    if (validated.prioridade !== undefined) data.prioridade = validated.prioridade;
    if (validated.rota !== undefined) data.rota = validated.rota || null;
    if (validated.resolucao !== undefined) data.resolucao = validated.resolucao || null;
    if (validated.notificar !== undefined) data.notificar = validated.notificar;
    if (validated.atribuidoAId !== undefined) data.atribuidoAId = validated.atribuidoAId || null;
    if (validated.status !== undefined) {
      data.status = validated.status;
      data.concluidaEm = validated.status === 'CONCLUIDO' ? new Date() : null;
    }

    const tarefa = await prisma.tarefaInterna.update({
      where: { id },
      data,
      select: TAREFA_SELECT,
    });

    await writeAudit({
      userId: user.id,
      acao: 'UPDATE',
      entidade: 'TarefaInterna',
      entidadeId: id,
      antes: { status: existente.status, prioridade: existente.prioridade, atribuidoAId: existente.atribuidoAId },
      depois: { status: tarefa.status, prioridade: tarefa.prioridade, atribuidoAId: tarefa.atribuidoAId },
      req: request,
    });

    return NextResponse.json(tarefa);
  } catch (error: unknown) {
    const err = error as { message?: string; name?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (err.name === 'ZodError') return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });
    return NextResponse.json({ error: 'Erro ao atualizar tarefa' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth();
    await exigirAdmin(user.id, user.role);
    const { id } = await params;

    const existente = await prisma.tarefaInterna.findUnique({ where: { id }, select: { id: true, titulo: true } });
    if (!existente) return NextResponse.json({ error: 'Tarefa não encontrada' }, { status: 404 });

    await prisma.tarefaInterna.delete({ where: { id } });
    await writeAudit({
      userId: user.id,
      acao: 'DELETE',
      entidade: 'TarefaInterna',
      entidadeId: id,
      antes: existente,
      req: request,
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    return NextResponse.json({ error: 'Erro ao excluir tarefa' }, { status: 500 });
  }
}
