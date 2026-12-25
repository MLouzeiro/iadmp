import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopoOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { lerCorpo } from '@/lib/validacao-http';
import { pagamentoRepasseSchema } from '@/lib/validations';
import { pagarRepasse, serializarRepasse } from '@/lib/repasse-sede';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { parseDataFinanceira } from '@/lib/datas';

/** A igreja que repassa (ou o MASTER) paga: SAÍDA na igreja e ENTRADA na sede, na mesma transação. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await exigirPermissaoFinanceira('criar', 'Sem permissão para pagar o repasse (exige financeiro:criar)');
    const { id } = await params;
    const body = await lerCorpo(request, pagamentoRepasseSchema);

    const repasse = await prisma.repasseSede.findUnique({
      where: { id },
      include: { organizacao: { select: { nome: true } } },
    });
    if (!repasse) throw new ErroFinanceiro(404, 'Repasse não encontrado');
    const escopo = await getEscopoOrganizacao(request);
    await garantirOrganizacao(escopo, repasse.organizacaoId, { entidade: 'RepasseSede', entidadeId: id, req: request });

    const atualizado = await prisma.$transaction((tx) =>
      pagarRepasse(tx as unknown as Parameters<typeof pagarRepasse>[0], repasse, {
        userId: user.id,
        dataPagamento: parseDataFinanceira(body.dataPagamento),
        comprovante: body.comprovante,
        nomeOrigem: repasse.organizacao.nome,
      })
    );

    await writeAudit({
      userId: user.id,
      organizacaoId: repasse.organizacaoId,
      acao: 'PAGAMENTO_REPASSE',
      entidade: 'RepasseSede',
      entidadeId: id,
      antes: serializarRepasse(repasse as unknown as Record<string, unknown>),
      depois: atualizado ? serializarRepasse(atualizado) : undefined,
      req: request,
    });
    return NextResponse.json(serializarRepasse(atualizado as Record<string, unknown>));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao pagar o repasse');
  }
}
