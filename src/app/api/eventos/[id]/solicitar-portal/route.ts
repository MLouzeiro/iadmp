import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth-helpers';
import { assertOrgAccess, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';
import { writeAudit } from '@/lib/audit';
import { solicitarPortalSchema } from '@/lib/validations';

/**
 * PATCH /api/eventos/[id]/solicitar-portal
 * Admin da congregação do evento (ou master) liga/desliga o pedido de
 * destaque no portal geral. Só funciona com publicarNoSite=true.
 * O destaque em si (destaqueNoPortalGeral) é exclusivo do master via curadoria.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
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
    await assertOrgAccess(user.id, evento.organizacaoId, request, evento.congregacaoId);

    const body = await request.json();
    const { solicitado } = solicitarPortalSchema.parse(body);

    if (solicitado && !evento.publicarNoSite) {
      return NextResponse.json(
        { error: 'Publique o evento na página da congregação antes de solicitar destaque no portal geral' },
        { status: 400 }
      );
    }
    if (solicitado && evento.destaqueNoPortalGeral) {
      return NextResponse.json(
        { error: 'Este evento já está em destaque no portal geral' },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = solicitado
      ? {
          solicitadoPortalGeral: true,
          solicitadoPorId: user.id,
          solicitadoEm: new Date(),
          curadoriaStatus: 'SOLICITADA',
        }
      : {
          solicitadoPortalGeral: false,
          solicitadoPorId: null,
          solicitadoEm: null,
          // Cancela só o pedido pendente; aprovação/rejeição do master é preservada.
          ...(evento.curadoriaStatus === 'SOLICITADA' ? { curadoriaStatus: 'NENHUMA' } : {}),
        };

    const atualizado = await prisma.evento.update({
      where: { id },
      data,
      include: {
        congregacao: { select: { id: true, nome: true } },
        organizacao: { select: { id: true, nome: true } },
        solicitadoPor: { select: { id: true, name: true } },
        curadoriaPor: { select: { id: true, name: true } },
      },
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: evento.organizacaoId,
      congregacaoId: evento.congregacaoId,
      acao: solicitado ? 'PUBLISH' : 'UNPUBLISH',
      entidade: 'Evento',
      entidadeId: evento.id,
      antes: { solicitadoPortalGeral: evento.solicitadoPortalGeral, curadoriaStatus: evento.curadoriaStatus },
      depois: { solicitadoPortalGeral: solicitado, curadoriaStatus: atualizado.curadoriaStatus },
      detalhes: { tipo: 'solicitacaoPortalGeral', solicitado },
      req: request,
    });

    return NextResponse.json(atualizado);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (msg === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as unknown as { issues?: { message: string }[] }).issues;
      return NextResponse.json({ error: issues?.[0]?.message || 'Dados inválidos' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao atualizar solicitação de destaque' }, { status: 500 });
  }
}
