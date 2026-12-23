import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { intervaloMes } from '@/lib/financeiro-fechamento';
import { formatarCpf } from '@/lib/cpf';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { serializarPagamento, PrebendaError, AVISO_CONTADOR } from '@/lib/prebenda';

/** Relatório mensal para o contador (base de cálculo e retenções dos pagamentos feitos no mês). */
export async function GET(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para o relatório (exige financeiro:aprovar)');
    const { searchParams } = new URL(request.url);
    const mes = searchParams.get('mes') || '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new PrebendaError(400, 'Informe o mês (AAAA-MM)');

    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, searchParams.get('organizacaoId'));
    const { inicio, fim } = intervaloMes(mes);
    const pagamentos = await prisma.pagamentoPrebenda.findMany({
      where: { organizacaoId, status: { not: 'CANCELADO' }, dataPagamento: { gte: inicio, lt: fim } },
      include: { beneficiario: true },
      orderBy: { dataPagamento: 'asc' },
    });

    const soma = (campo: 'valorBruto' | 'inss' | 'baseCalculo' | 'irrf' | 'liquido') =>
      Number(pagamentos.reduce((s, p) => s.add(p[campo]), new Prisma.Decimal(0)).toFixed(2));

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'VISUALIZAR_RELATORIO_PREBENDA',
      entidade: 'PagamentoPrebenda',
      detalhes: { mes },
      req: request,
    });
    return NextResponse.json({
      mes,
      itens: pagamentos.map((p) => ({
        ...serializarPagamento(p),
        beneficiario: { id: p.beneficiario.id, nome: p.beneficiario.nome, cpf: formatarCpf(p.beneficiario.cpf), tipo: p.beneficiario.tipo },
      })),
      totais: {
        valorBruto: soma('valorBruto'),
        inss: soma('inss'),
        baseCalculo: soma('baseCalculo'),
        irrf: soma('irrf'),
        liquido: soma('liquido'),
      },
      aviso: AVISO_CONTADOR,
    });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao gerar relatório da prebenda');
  }
}
