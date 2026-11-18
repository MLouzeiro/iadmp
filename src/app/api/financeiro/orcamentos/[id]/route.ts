import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirPertence } from '@/lib/escopo';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para excluir orçamento' }, { status: 403 });

    const { id } = await params;
    const registro = await prisma.orcamentoCategoria.findUnique({ where: { id } });
    if (!registro) return NextResponse.json({ error: 'Orçamento não encontrado' }, { status: 404 });

    const escopo = await getEscopo(request);
    await garantirPertence(escopo, registro, { entidade: 'OrcamentoCategoria', entidadeId: id, req: request });

    await prisma.orcamentoCategoria.delete({ where: { id } });
    await writeAudit({
      userId: user.id,
      organizacaoId: registro.organizacaoId,
      congregacaoId: registro.congregacaoId,
      acao: 'DELETE',
      entidade: 'OrcamentoCategoria',
      entidadeId: id,
      antes: registro,
      req: request,
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
    console.error('[financeiro/orcamentos/[id]] erro:', error);
    return NextResponse.json({ error: 'Erro ao excluir orçamento' }, { status: 500 });
  }
}
