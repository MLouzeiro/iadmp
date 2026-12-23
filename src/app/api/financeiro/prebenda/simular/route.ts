import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { simulacaoPrebendaSchema } from '@/lib/validations';
import { lerCorpo } from '@/lib/validacao-http';
import { parseDataFinanceira } from '@/lib/datas';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { simular } from '@/lib/prebenda';

/** Calcula sem gravar: bruto → INSS → base → IRRF → líquido, com a tabela do ano do pagamento. */
export async function POST(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('aprovar', 'Sem permissão para a prebenda (exige financeiro:aprovar)');
    const body = await lerCorpo(request, simulacaoPrebendaSchema);
    const resultado = await simular(prisma, {
      valorBruto: body.valorBruto,
      dependentes: body.dependentes,
      reterInss: body.reterInss,
      dataPagamento: parseDataFinanceira(body.dataPagamento),
    });
    return NextResponse.json(resultado);
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao simular prebenda');
  }
}
