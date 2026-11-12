import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { batismoCandidatoStatusSchema } from '@/lib/validations';
import { ORG_FORBIDDEN, orgForbiddenResponse, assertOrgAccess } from '@/lib/tenant';

type Context = { params: Promise<{ id: string; candidateId: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'editar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id, candidateId } = await params;
    const cerimonia = await prisma.batismoCerimonia.findUnique({ where: { id } });
    if (!cerimonia) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, cerimonia.organizacaoId, request, cerimonia.congregacaoId);
    const before = await prisma.batismoCandidato.findFirst({ where: { id: candidateId, cerimoniaId: id, organizacaoId: cerimonia.organizacaoId, congregacaoId: cerimonia.congregacaoId } });
    if (!before) return NextResponse.json({ error: 'Candidato não encontrado' }, { status: 404 });
    const parsed = batismoCandidatoStatusSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: 'Status inválido', details: parsed.error.flatten() }, { status: 400 });
    const updated = await prisma.batismoCandidato.update({ where: { id: candidateId }, data: { status: parsed.data.status, ...(parsed.data.dataPreparacao ? { dataPreparacao: new Date(parsed.data.dataPreparacao) } : {}) } });
    await writeAudit({ userId: user.id, organizacaoId: cerimonia.organizacaoId, acao: 'UPDATE', entidade: 'BatismoCandidato', entidadeId: candidateId, antes: before, depois: updated, req: request });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao atualizar candidato' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'excluir'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id, candidateId } = await params;
    const cerimonia = await prisma.batismoCerimonia.findUnique({ where: { id } });
    if (!cerimonia) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, cerimonia.organizacaoId, request, cerimonia.congregacaoId);
    const before = await prisma.batismoCandidato.findFirst({ where: { id: candidateId, cerimoniaId: id, organizacaoId: cerimonia.organizacaoId, congregacaoId: cerimonia.congregacaoId } });
    if (!before) return NextResponse.json({ error: 'Candidato não encontrado' }, { status: 404 });
    await prisma.batismoCandidato.delete({ where: { id: candidateId } });
    await writeAudit({ userId: user.id, organizacaoId: cerimonia.organizacaoId, acao: 'DELETE', entidade: 'BatismoCandidato', entidadeId: candidateId, antes: before, req: request });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao remover candidato' }, { status: 500 });
  }
}
