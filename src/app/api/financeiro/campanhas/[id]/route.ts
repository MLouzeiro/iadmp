import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { campanhaUpdateSchema } from '@/lib/validations';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { parseDataDateOnly } from '@/lib/datas';
import { atualizarTotaisEvento } from '@/lib/financeiro-calculo';
import {
  assertOrgAccess,
  ORG_FORBIDDEN,
  orgForbiddenResponse,
} from '@/lib/tenant';

const PRINCIPAL_OBRIGATORIA = 'PRINCIPAL_OBRIGATORIA';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar financeiro' }, { status: 403 });
    }
    const { id } = await params;
    const campanha = await prisma.campanha.findUnique({
      where: { id },
      include: {
        evento: { select: { id: true, nome: true, dataEvento: true, congregacaoId: true } },
        _count: { select: { lancamentos: true } },
      },
    });
    if (!campanha) return NextResponse.json({ error: 'Campanha não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, campanha.organizacaoId, request, campanha.congregacaoId);
    return NextResponse.json(campanha);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar campanha' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para editar campanhas' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.campanha.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Campanha não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    const body = await request.json();
    const validated = campanhaUpdateSchema.parse(body);

    const dataInicio = validated.dataInicio ? parseDataDateOnly(validated.dataInicio) : existing.dataInicio;
    const dataFim = validated.dataFim ? parseDataDateOnly(validated.dataFim) : existing.dataFim;
    if (dataFim < dataInicio) {
      return NextResponse.json({ error: 'Data de fim não pode ser anterior à data de início' }, { status: 400 });
    }

    const campanha = await prisma.$transaction(async (tx) => {
      if (validated.principal === true) {
        await tx.campanha.updateMany({
          where: { eventoId: existing.eventoId, principal: true, id: { not: id } },
          data: { principal: false },
        });
      }

      if (validated.principal === false && existing.principal) {
        const outraPrincipal = await tx.campanha.findFirst({
          where: { eventoId: existing.eventoId, principal: true, id: { not: id } },
          select: { id: true },
        });
        if (!outraPrincipal) {
          const outra = await tx.campanha.findFirst({
            where: { eventoId: existing.eventoId, id: { not: id } },
            orderBy: { createdAt: 'asc' },
            select: { id: true },
          });
          if (!outra) throw new Error(PRINCIPAL_OBRIGATORIA);
          await tx.campanha.update({ where: { id: outra.id }, data: { principal: true } });
        }
      }

      const data: Record<string, unknown> = {};
      if (validated.nome !== undefined) data.nome = validated.nome;
      if (validated.meta !== undefined) data.meta = validated.meta;
      if (validated.dataInicio !== undefined) data.dataInicio = dataInicio;
      if (validated.dataFim !== undefined) data.dataFim = dataFim;
      if (validated.descricao !== undefined) data.descricao = validated.descricao || null;
      if (validated.principal !== undefined) data.principal = validated.principal;

      await tx.campanha.update({ where: { id }, data });
      await atualizarTotaisEvento(tx, existing.eventoId);

      return tx.campanha.findUniqueOrThrow({ where: { id } });
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'UPDATE',
      entidade: 'Campanha',
      entidadeId: campanha.id,
      antes: existing,
      depois: campanha,
      req: request,
    });

    return NextResponse.json(campanha);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (mensagem === PRINCIPAL_OBRIGATORIA) {
      return NextResponse.json(
        { error: 'Defina outra campanha como principal antes de desmarcar esta' },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as unknown as { issues?: { message: string }[] }).issues;
      return NextResponse.json({ error: issues?.[0]?.message || 'Dados inválidos' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao atualizar campanha' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeExcluir = await hasPermission(user.id, 'financeiro', 'excluir');
    if (!podeExcluir) return NextResponse.json({ error: 'Sem permissão para excluir campanhas' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.campanha.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Campanha não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    await prisma.$transaction(async (tx) => {
      await tx.campanha.delete({ where: { id } });

      if (existing.principal) {
        const restante = await tx.campanha.findFirst({
          where: { eventoId: existing.eventoId },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        if (restante) {
          await tx.campanha.update({ where: { id: restante.id }, data: { principal: true } });
        }
      }

      await atualizarTotaisEvento(tx, existing.eventoId);
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'DELETE',
      entidade: 'Campanha',
      entidadeId: id,
      antes: existing,
      req: request,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao excluir campanha' }, { status: 500 });
  }
}
