import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { recolhimentoPrebendaSchema } from '@/lib/validations';
import { lerCorpo } from '@/lib/validacao-http';
import { parseDataFinanceira } from '@/lib/datas';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { registrarRecolhimento } from '@/lib/prebenda';

/** Registra o pagamento do DARF das retenções (IRRF/INSS) dos pagamentos feitos em um mês. */
export async function POST(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para a prebenda (exige financeiro:aprovar)');
    const body = await lerCorpo(request, recolhimentoPrebendaSchema);
    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, body.organizacaoId);

    const resultado = await prisma.$transaction((tx) =>
      registrarRecolhimento(tx, {
        organizacaoId,
        mesPagamento: body.mesPagamento,
        dataRecolhimento: parseDataFinanceira(body.dataRecolhimento),
      })
    );
    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'RECOLHIMENTO_PREBENDA',
      entidade: 'PagamentoPrebenda',
      entidadeId: resultado.lancamentoId,
      detalhes: { mesPagamento: body.mesPagamento, ...resultado },
      req: request,
    });
    return NextResponse.json(resultado, { status: 201 });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao registrar recolhimento');
  }
}
