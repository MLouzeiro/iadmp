import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { marcarCerimoniaComoRealizada } from '@/lib/batismos';
import { assertOrgAccess, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'editar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id } = await params;
    const before = await prisma.batismoCerimonia.findUnique({ where: { id }, include: { candidatos: true } });
    if (!before) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, before.organizacaoId, request, before.congregacaoId);
    const cerimonia = await marcarCerimoniaComoRealizada(id);
    await writeAudit({ userId: user.id, organizacaoId: before.organizacaoId, acao: 'BATISMO_REALIZADO', entidade: 'BatismoCerimonia', entidadeId: id, antes: before, depois: cerimonia, req: request });
    return NextResponse.json(cerimonia);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'INVALID_STATUS') return NextResponse.json({ error: 'Cerimônia cancelada não pode ser realizada' }, { status: 400 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao realizar cerimônia' }, { status: 500 });
  }
}
