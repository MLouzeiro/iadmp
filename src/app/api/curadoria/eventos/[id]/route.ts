import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { curadoriaAcaoSchema } from '@/lib/validations';

const AUDIT_ACAO: Record<string, string> = {
  APROVAR: 'APPROVE',
  REJEITAR: 'REJECT',
  REMOVER: 'UNPUBLISH',
};

/**
 * PATCH /api/curadoria/eventos/[id]
 * Somente SUPER_ADMIN (master). Ações:
 * - APROVAR: evento entra em destaque no portal geral.
 * - REJEITAR: pedido marcado como rejeitado, com nota opcional.
 * - REMOVER: destaque ligado é desligado (evento continua publicado na congregação).
 * Grava sempre curadoriaPorId/curadoriaEm e a nota opcional.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireSuperAdmin();
    const { id } = await params;
    const evento = await prisma.evento.findUnique({
      where: { id },
      select: {
        id: true,
        organizacaoId: true,
        congregacaoId: true,
        nome: true,
        publicarNoSite: true,
        solicitadoPortalGeral: true,
        destaqueNoPortalGeral: true,
        curadoriaStatus: true,
      },
    });
    if (!evento) {
      return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });
    }

    const body = await request.json();
    const { acao, nota } = curadoriaAcaoSchema.parse(body);

    if (acao === 'APROVAR' && !evento.publicarNoSite) {
      return NextResponse.json(
        { error: 'O evento precisa estar publicado na congregação para entrar no portal geral' },
        { status: 400 }
      );
    }
    if (acao === 'REJEITAR' && !evento.solicitadoPortalGeral && evento.curadoriaStatus !== 'SOLICITADA') {
      return NextResponse.json(
        { error: 'Este evento não tem pedido de destaque pendente' },
        { status: 400 }
      );
    }
    if (acao === 'REMOVER' && !evento.destaqueNoPortalGeral) {
      return NextResponse.json(
        { error: 'Este evento não está em destaque no portal geral' },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {
      curadoriaPorId: user.id,
      curadoriaEm: new Date(),
      ...(nota !== undefined ? { curadoriaNota: nota } : {}),
    };
    if (acao === 'APROVAR') {
      data.destaqueNoPortalGeral = true;
      data.curadoriaStatus = 'APROVADA';
    } else if (acao === 'REJEITAR') {
      data.destaqueNoPortalGeral = false;
      data.curadoriaStatus = 'REJEITADA';
    } else {
      data.destaqueNoPortalGeral = false;
      data.curadoriaStatus = 'NENHUMA';
    }

    const atualizado = await prisma.evento.update({
      where: { id },
      data,
      include: {
        congregacao: { select: { id: true, nome: true } },
        organizacao: { select: { id: true, nome: true, slug: true } },
        solicitadoPor: { select: { id: true, name: true, email: true } },
        curadoriaPor: { select: { id: true, name: true } },
      },
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: evento.organizacaoId,
      congregacaoId: evento.congregacaoId,
      acao: AUDIT_ACAO[acao],
      entidade: 'Evento',
      entidadeId: evento.id,
      antes: { destaqueNoPortalGeral: evento.destaqueNoPortalGeral, curadoriaStatus: evento.curadoriaStatus },
      depois: { destaqueNoPortalGeral: atualizado.destaqueNoPortalGeral, curadoriaStatus: atualizado.curadoriaStatus },
      detalhes: { tipo: 'curadoriaPortalGeral', acao, nota: nota ?? null },
      req: request,
    });

    return NextResponse.json(atualizado);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as unknown as { issues?: { message: string }[] }).issues;
      return NextResponse.json({ error: issues?.[0]?.message || 'Dados inválidos' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao processar ação de curadoria' }, { status: 500 });
  }
}
