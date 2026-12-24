import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirPertence } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { lerCorpo } from '@/lib/validacao-http';
import { pagamentoDespesaSchema } from '@/lib/validations';
import { alcadaDaOrganizacao, pagarDespesa, serializarDespesa } from '@/lib/despesas-aprovacao';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { parseDataFinanceira } from '@/lib/datas';

/**
 * Paga uma despesa PENDENTE (dentro da alçada) ou APROVADA: exige comprovante, respeita a
 * trava de período e gera o lançamento de SAÍDA no caixa, tudo numa transação.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await exigirPermissaoFinanceira('criar', 'Sem permissão para pagar despesas (exige financeiro:criar)');
    const { id } = await params;
    const body = await lerCorpo(request, pagamentoDespesaSchema);

    const despesa = await prisma.despesaPendente.findUnique({ where: { id } });
    if (!despesa) throw new ErroFinanceiro(404, 'Despesa pendente não encontrada');
    const escopo = await getEscopo(request);
    await garantirPertence(escopo, despesa, { entidade: 'DespesaPendente', entidadeId: id, req: request });

    const atualizada = await prisma.$transaction(async (tx) => {
      const cliente = tx as unknown as Parameters<typeof pagarDespesa>[0];
      const alcada = await alcadaDaOrganizacao(cliente, despesa.organizacaoId);
      return pagarDespesa(cliente, despesa, {
        userId: user.id,
        dataPagamento: parseDataFinanceira(body.dataPagamento),
        comprovante: body.comprovante,
        alcada,
      });
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: despesa.organizacaoId,
      congregacaoId: despesa.congregacaoId,
      acao: 'PAGAMENTO_DESPESA',
      entidade: 'DespesaPendente',
      entidadeId: id,
      antes: despesa,
      depois: atualizada,
      req: request,
    });
    return NextResponse.json(serializarDespesa(atualizada as Record<string, unknown>));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao pagar a despesa');
  }
}
