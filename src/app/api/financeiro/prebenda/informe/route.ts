import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { montarInforme, PrebendaError } from '@/lib/prebenda';

/** Informe de Rendimentos do ano-calendário. Único lugar (com o relatório do contador) com CPF completo. */
export async function GET(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para o informe (exige financeiro:aprovar)');
    const { searchParams } = new URL(request.url);
    const ano = Number(searchParams.get('ano'));
    const beneficiarioId = searchParams.get('beneficiarioId');
    if (!Number.isInteger(ano) || ano < 2020 || ano > 2100) throw new PrebendaError(400, 'Informe o ano (AAAA)');
    if (!beneficiarioId) throw new PrebendaError(400, 'Informe o beneficiário');

    const escopo = await getEscopo(request);
    const beneficiario = await prisma.beneficiario.findUnique({ where: { id: beneficiarioId } });
    if (!beneficiario) throw new PrebendaError(404, 'Beneficiário não encontrado');
    await garantirOrganizacao(escopo, beneficiario.organizacaoId, { entidade: 'Beneficiario', entidadeId: beneficiarioId, req: request });

    const informe = await montarInforme(prisma, beneficiario, ano);
    // LGPD: acesso ao CPF completo fica registrado.
    await writeAudit({
      userId: user.id,
      organizacaoId: beneficiario.organizacaoId,
      acao: 'VISUALIZAR_INFORME',
      entidade: 'Beneficiario',
      entidadeId: beneficiarioId,
      detalhes: { ano },
      req: request,
    });
    return NextResponse.json(informe);
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao gerar informe de rendimentos');
  }
}
