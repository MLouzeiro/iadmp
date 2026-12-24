import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { cancelarPagamento, serializarPagamento, PrebendaError } from '@/lib/prebenda';
import { lerCorpo } from '@/lib/validacao-http';
import { cancelamentoPrebendaSchema } from '@/lib/validations';

/**
 * Cancela (logicamente) um pagamento não recolhido, em período aberto.
 * O registro fica como CANCELADO; o lançamento do líquido sai do caixa. Corpo opcional: { motivo }.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para a prebenda (exige financeiro:aprovar)');
    const { id } = await params;
    const body = await lerCorpo(request, cancelamentoPrebendaSchema, { opcional: true });
    const escopo = await getEscopo(request);

    const pagamento = await prisma.pagamentoPrebenda.findUnique({ where: { id } });
    if (!pagamento) throw new PrebendaError(404, 'Pagamento não encontrado');
    await garantirOrganizacao(escopo, pagamento.organizacaoId, { entidade: 'PagamentoPrebenda', entidadeId: id, req: request });

    await prisma.$transaction((tx) => cancelarPagamento(tx, pagamento, { userId: user.id, motivo: body?.motivo }));
    await writeAudit({
      userId: user.id,
      organizacaoId: pagamento.organizacaoId,
      acao: 'CANCELAMENTO_PREBENDA',
      entidade: 'PagamentoPrebenda',
      entidadeId: id,
      antes: serializarPagamento(pagamento),
      detalhes: { motivo: body?.motivo ?? null },
      req: request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao cancelar pagamento de prebenda');
  }
}
