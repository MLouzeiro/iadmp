import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopoOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { lerCorpo } from '@/lib/validacao-http';
import { cancelamentoReciboSchema } from '@/lib/validations';
import { cancelarRecibo, serializarRecibo } from '@/lib/recibos';
import { ErroFinanceiro } from '@/lib/financeiro-erro';

/** Cancela o recibo (exige motivo). O número nunca é reaproveitado. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await exigirPermissaoFinanceira('recibos', 'Sem permissão para recibos (exige financeiro:recibos)');
    const { id } = await params;
    const body = await lerCorpo(request, cancelamentoReciboSchema);
    const recibo = await prisma.documentoEmitido.findUnique({ where: { id } });
    if (!recibo) throw new ErroFinanceiro(404, 'Recibo não encontrado');
    const escopo = await getEscopoOrganizacao(request);
    await garantirOrganizacao(escopo, recibo.organizacaoId, { entidade: 'DocumentoEmitido', entidadeId: id, req: request });

    const cancelado = await prisma.$transaction((tx) =>
      cancelarRecibo(tx as unknown as Parameters<typeof cancelarRecibo>[0], recibo, { userId: user.id, motivo: body.motivo })
    );

    await writeAudit({
      userId: user.id,
      organizacaoId: recibo.organizacaoId,
      acao: 'CANCELAMENTO_RECIBO',
      entidade: 'DocumentoEmitido',
      entidadeId: id,
      antes: { numero: recibo.numero, ano: recibo.ano, status: recibo.status },
      detalhes: { motivo: body.motivo },
      req: request,
    });
    return NextResponse.json(serializarRecibo(cancelado as Record<string, unknown>));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao cancelar recibo');
  }
}
