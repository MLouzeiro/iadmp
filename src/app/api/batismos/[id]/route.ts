import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { batismoCerimoniaSchema } from '@/lib/validations';
import { assertOrgAccess, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

type Context = { params: Promise<{ id: string }> };

async function getCerimonia(id: string) {
  return prisma.batismoCerimonia.findUnique({ where: { id }, include: { candidatos: { include: { membro: { select: { id: true, nome: true, dataNascimento: true, telefone: true } } } }, congregacao: { select: { id: true, nome: true } } } });
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'visualizar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id } = await params;
    const cerimonia = await getCerimonia(id);
    if (!cerimonia) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, cerimonia.organizacaoId, request, cerimonia.congregacaoId);
    return NextResponse.json(cerimonia);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar cerimônia' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'editar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id } = await params;
    const before = await prisma.batismoCerimonia.findUnique({ where: { id } });
    if (!before) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, before.organizacaoId, request, before.congregacaoId);
    const parsed = batismoCerimoniaSchema.partial().safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos', details: parsed.error.flatten() }, { status: 400 });
    const { congregacaoId: _congregacaoId, ...fields } = parsed.data;
    const updated = await prisma.batismoCerimonia.update({ where: { id }, data: { ...fields, ...(fields.data ? { data: new Date(fields.data) } : {}) } });
    await writeAudit({ userId: user.id, organizacaoId: before.organizacaoId, acao: 'UPDATE', entidade: 'BatismoCerimonia', entidadeId: id, antes: before, depois: updated, req: request });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao atualizar cerimônia' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'excluir'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id } = await params;
    const before = await prisma.batismoCerimonia.findUnique({ where: { id } });
    if (!before) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, before.organizacaoId, request, before.congregacaoId);
    await prisma.batismoCerimonia.delete({ where: { id } });
    await writeAudit({ userId: user.id, organizacaoId: before.organizacaoId, acao: 'DELETE', entidade: 'BatismoCerimonia', entidadeId: id, antes: before, req: request });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao excluir cerimônia' }, { status: 500 });
  }
}
