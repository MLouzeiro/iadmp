import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirPertence } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { lerCorpo } from '@/lib/validacao-http';
import { aprovacaoDespesaSchema } from '@/lib/validations';
import { decidirAprovacao, serializarDespesa } from '@/lib/despesas-aprovacao';
import { ErroFinanceiro } from '@/lib/financeiro-erro';

/** Aprova ou rejeita uma despesa acima da alçada. Exige financeiro:aprovar e aprovador ≠ solicitante. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para aprovar despesas (exige financeiro:aprovar)');
    const { id } = await params;
    const body = await lerCorpo(request, aprovacaoDespesaSchema);

    const despesa = await prisma.despesaPendente.findUnique({ where: { id } });
    if (!despesa) throw new ErroFinanceiro(404, 'Despesa pendente não encontrada');
    const escopo = await getEscopo(request);
    await garantirPertence(escopo, despesa, { entidade: 'DespesaPendente', entidadeId: id, req: request });

    const atualizada = await prisma.$transaction((tx) =>
      decidirAprovacao(tx as unknown as Parameters<typeof decidirAprovacao>[0], despesa, {
        userId: user.id,
        decisao: body.decisao,
        motivo: body.motivo,
      })
    );

    await writeAudit({
      userId: user.id,
      organizacaoId: despesa.organizacaoId,
      congregacaoId: despesa.congregacaoId,
      acao: body.decisao === 'APROVAR' ? 'APROVACAO_DESPESA' : 'REJEICAO_DESPESA',
      entidade: 'DespesaPendente',
      entidadeId: id,
      antes: despesa,
      depois: atualizada,
      detalhes: body.motivo ? { motivo: body.motivo } : undefined,
      req: request,
    });
    return NextResponse.json(serializarDespesa(atualizada as Record<string, unknown>));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao decidir a aprovação da despesa');
  }
}
