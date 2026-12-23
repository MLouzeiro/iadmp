import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirOrganizacao } from '@/lib/escopo';
import { pagamentoPrebendaSchema } from '@/lib/validations';
import { lerCorpo } from '@/lib/validacao-http';
import { parseDataFinanceira } from '@/lib/datas';
import { intervaloMes } from '@/lib/financeiro-fechamento';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { registrarPagamento, serializarPagamento, PrebendaError, AVISO_CONTADOR } from '@/lib/prebenda';

const SEM_PERMISSAO = 'Sem permissão para a prebenda (exige financeiro:aprovar)';

export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('aprovar', SEM_PERMISSAO);
    const escopo = await getEscopo(request);
    const { searchParams } = new URL(request.url);
    const ano = searchParams.get('ano');
    const beneficiarioId = searchParams.get('beneficiarioId');
    const intervalo =
      ano && /^\d{4}$/.test(ano)
        ? { gte: intervaloMes(`${ano}-01`).inicio, lt: intervaloMes(`${Number(ano) + 1}-01`).inicio }
        : undefined;

    const pagamentos = await prisma.pagamentoPrebenda.findMany({
      where: {
        ...(escopo.organizacaoId ? { organizacaoId: escopo.organizacaoId } : {}),
        ...(beneficiarioId ? { beneficiarioId } : {}),
        ...(intervalo ? { dataPagamento: intervalo } : {}),
      },
      include: { beneficiario: true },
      orderBy: [{ dataPagamento: 'desc' }, { createdAt: 'desc' }],
    });
    return NextResponse.json(pagamentos.map(serializarPagamento));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar pagamentos de prebenda');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', SEM_PERMISSAO);
    const body = await lerCorpo(request, pagamentoPrebendaSchema);
    const escopo = await getEscopo(request);

    const beneficiario = await prisma.beneficiario.findUnique({ where: { id: body.beneficiarioId } });
    if (!beneficiario) throw new PrebendaError(404, 'Beneficiário não encontrado');
    await garantirOrganizacao(escopo, beneficiario.organizacaoId, {
      entidade: 'Beneficiario',
      entidadeId: beneficiario.id,
      req: request,
    });

    const resultado = await prisma.$transaction((tx) =>
      registrarPagamento(tx, {
        organizacaoId: beneficiario.organizacaoId,
        beneficiario,
        competencia: body.competencia,
        dataPagamento: parseDataFinanceira(body.dataPagamento),
        valorBruto: body.valorBruto,
        dependentes: body.dependentes,
        observacoes: body.observacoes,
        userId: user.id,
      })
    );

    await writeAudit({
      userId: user.id,
      organizacaoId: beneficiario.organizacaoId,
      acao: 'PAGAMENTO_PREBENDA',
      entidade: 'PagamentoPrebenda',
      entidadeId: resultado.pagamento.id,
      depois: serializarPagamento(resultado.pagamento),
      req: request,
    });
    return NextResponse.json(
      {
        pagamento: serializarPagamento({ ...resultado.pagamento, beneficiario }),
        calculo: resultado.calculo,
        tabelaConferida: resultado.tabelaConferida,
        aviso: AVISO_CONTADOR,
      },
      { status: 201 }
    );
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao registrar pagamento de prebenda');
  }
}
