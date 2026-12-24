import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { montarObrigacoes, PrebendaError } from '@/lib/prebenda';

/** Calendário de obrigações fiscais do ano (DARF, EFD-Reinf, DCTFWeb, informe, ECF). */
export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('aprovar', 'Sem permissão para as obrigações (exige financeiro:aprovar)');
    const { searchParams } = new URL(request.url);
    const ano = Number(searchParams.get('ano'));
    if (!Number.isInteger(ano) || ano < 2020 || ano > 2100) throw new PrebendaError(400, 'Informe o ano (AAAA)');

    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, searchParams.get('organizacaoId'));
    return NextResponse.json(await montarObrigacoes(prisma, organizacaoId, ano));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao montar obrigações fiscais');
  }
}
