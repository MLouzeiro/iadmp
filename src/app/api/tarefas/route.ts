import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { tarefaInternaSchema } from '@/lib/validations';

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

async function podeAdministrar(userId: string, role: string) {
  if (role === 'SUPER_ADMIN') return true;
  return hasPermission(userId, 'tarefas', 'visualizar');
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await podeAdministrar(user.id, user.role))) {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    if (searchParams.get('contagem') === '1') {
      const [abertas, urgentes, itens] = await Promise.all([
        prisma.tarefaInterna.count({ where: { status: { not: 'CONCLUIDO' } } }),
        prisma.tarefaInterna.count({
          where: { status: { not: 'CONCLUIDO' }, prioridade: 'URGENTE' },
        }),
        prisma.tarefaInterna.findMany({
          where: { status: { not: 'CONCLUIDO' } },
          select: { id: true, titulo: true, tipo: true, status: true, prioridade: true, createdAt: true },
          orderBy: [{ prioridade: 'desc' }, { createdAt: 'desc' }],
          take: 10,
        }),
      ]);
      return NextResponse.json({ abertas, urgentes, itens });
    }

    const status = searchParams.get('status');
    const tipo = searchParams.get('tipo');
    const prioridade = searchParams.get('prioridade');
    const q = searchParams.get('q')?.trim();

    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (tipo) where.tipo = tipo;
    if (prioridade) where.prioridade = prioridade;
    if (q) {
      where.OR = [
        { titulo: { contains: q, mode: 'insensitive' } },
        { descricao: { contains: q, mode: 'insensitive' } },
        { rota: { contains: q, mode: 'insensitive' } },
      ];
    }

    const tarefas = await prisma.tarefaInterna.findMany({
      where,
      select: TAREFA_SELECT,
      orderBy: [{ prioridade: 'desc' }, { createdAt: 'desc' }],
    });

    return NextResponse.json(tarefas);
  } catch (error: unknown) {
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    return NextResponse.json({ error: 'Erro ao buscar tarefas' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const validated = tarefaInternaSchema.parse(body);
    const isMaster = user.role === 'SUPER_ADMIN';

    const tipoPermitido = isMaster
      ? validated.tipo
      : validated.tipo === 'TAREFA'
        ? 'SUGESTAO'
        : validated.tipo;

    const tarefa = await prisma.tarefaInterna.create({
      data: {
        titulo: validated.titulo,
        descricao: validated.descricao || null,
        tipo: tipoPermitido,
        status: isMaster ? validated.status : 'BACKLOG',
        prioridade: isMaster ? validated.prioridade : 'MEDIA',
        origem: validated.origem,
        rota: validated.rota || null,
        contexto: (validated.contexto ?? {}) as Prisma.InputJsonValue,
        notificar: validated.notificar,
        criadoPorId: user.id,
        atribuidoAId: isMaster ? validated.atribuidoAId || null : null,
      },
      select: TAREFA_SELECT,
    });

    await writeAudit({
      userId: user.id,
      acao: 'CREATE',
      entidade: 'TarefaInterna',
      entidadeId: tarefa.id,
      depois: { titulo: tarefa.titulo, tipo: tarefa.tipo, prioridade: tarefa.prioridade, rota: tarefa.rota },
      req: request,
    });

    return NextResponse.json(tarefa, { status: 201 });
  } catch (error: unknown) {
    const err = error as { message?: string; name?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (err.name === 'ZodError') {
      return NextResponse.json({ error: 'Dados inválidos para a tarefa' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao criar tarefa' }, { status: 500 });
  }
}
