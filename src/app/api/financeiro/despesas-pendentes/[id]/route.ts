import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirPertence } from '@/lib/escopo';
import { despesaPendenteSchema } from '@/lib/validations';
import { parseDataDateOnly } from '@/lib/datas';
import { valorNumerico } from '@/lib/financeiro-calculo';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para editar despesa pendente' }, { status: 403 });

    const { id } = await params;
    const existente = await prisma.despesaPendente.findUnique({ where: { id } });
    if (!existente) return NextResponse.json({ error: 'Despesa pendente não encontrada' }, { status: 404 });

    const escopo = await getEscopo(request);
    await garantirPertence(escopo, existente, { entidade: 'DespesaPendente', entidadeId: id, req: request });

    const body = await request.json();
    const validado = despesaPendenteSchema.partial().parse(body);

    const data: Record<string, unknown> = {};
    if (validado.descricao !== undefined) data.descricao = validado.descricao;
    if (validado.valor !== undefined) data.valor = validado.valor;
    if (validado.vencimento !== undefined) data.vencimento = parseDataDateOnly(validado.vencimento);
    if (validado.categoriaFinanceiraId !== undefined) data.categoriaFinanceiraId = validado.categoriaFinanceiraId || null;
    if (validado.fornecedor !== undefined) data.fornecedor = validado.fornecedor || null;
    if (validado.observacoes !== undefined) data.observacoes = validado.observacoes || null;
    if (validado.status !== undefined) {
      data.status = validado.status;
      data.dataPagamento = validado.status === 'PAGA' ? (existente.dataPagamento ?? new Date()) : null;
    }

    const atualizada = await prisma.despesaPendente.update({ where: { id }, data });

    await writeAudit({
      userId: user.id,
      organizacaoId: existente.organizacaoId,
      congregacaoId: existente.congregacaoId,
      acao: 'UPDATE',
      entidade: 'DespesaPendente',
      entidadeId: id,
      antes: existente,
      depois: atualizada,
      req: request,
    });

    return NextResponse.json({
      ...atualizada,
      valor: valorNumerico(atualizada.valor),
      vencimento: atualizada.vencimento.toISOString(),
      dataPagamento: atualizada.dataPagamento ? atualizada.dataPagamento.toISOString() : null,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
    if (error instanceof Error && error.name === 'ZodError') return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });
    console.error('[financeiro/despesas-pendentes/[id]] erro:', error);
    return NextResponse.json({ error: 'Erro ao atualizar despesa pendente' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeExcluir = await hasPermission(user.id, 'financeiro', 'excluir');
    if (!podeExcluir) return NextResponse.json({ error: 'Sem permissão para cancelar despesa pendente' }, { status: 403 });

    const { id } = await params;
    const existente = await prisma.despesaPendente.findUnique({ where: { id } });
    if (!existente) return NextResponse.json({ error: 'Despesa pendente não encontrada' }, { status: 404 });

    const escopo = await getEscopo(request);
    await garantirPertence(escopo, existente, { entidade: 'DespesaPendente', entidadeId: id, req: request });

    const cancelada = await prisma.despesaPendente.update({
      where: { id },
      data: { status: 'CANCELADA', dataPagamento: null },
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: existente.organizacaoId,
      congregacaoId: existente.congregacaoId,
      acao: 'CANCEL',
      entidade: 'DespesaPendente',
      entidadeId: id,
      antes: existente,
      depois: cancelada,
      req: request,
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
    console.error('[financeiro/despesas-pendentes/[id]] erro:', error);
    return NextResponse.json({ error: 'Erro ao cancelar despesa pendente' }, { status: 500 });
  }
}
