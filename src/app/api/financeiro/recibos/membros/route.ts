import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getEscopoOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { ErroFinanceiro } from '@/lib/financeiro-erro';

/**
 * GET /api/financeiro/recibos/membros?eventoFinanceiroId=&busca=
 * Sugere membros da organização do lançamento para preencher o recibo.
 * Exige financeiro:recibos (não membros:visualizar) e devolve só id e nome.
 */
export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('recibos', 'Sem permissão para recibos (exige financeiro:recibos)');
    const { searchParams } = new URL(request.url);
    const eventoFinanceiroId = searchParams.get('eventoFinanceiroId');
    const busca = (searchParams.get('busca') || '').trim().slice(0, 80);
    if (!eventoFinanceiroId) throw new ErroFinanceiro(400, 'Informe o lançamento');
    if (busca.length < 2) return NextResponse.json([]);

    const lancamento = await prisma.eventoFinanceiro.findUnique({
      where: { id: eventoFinanceiroId },
      select: { id: true, organizacaoId: true },
    });
    if (!lancamento) throw new ErroFinanceiro(404, 'Lançamento não encontrado');
    const escopo = await getEscopoOrganizacao(request);
    await garantirOrganizacao(escopo, lancamento.organizacaoId, { entidade: 'EventoFinanceiro', entidadeId: lancamento.id, req: request });

    const membros = await prisma.membro.findMany({
      where: {
        organizacaoId: lancamento.organizacaoId,
        status: { in: ['ATIVO', 'INATIVO'] },
        nome: { contains: busca, mode: 'insensitive' },
      },
      select: { id: true, nome: true },
      orderBy: { nome: 'asc' },
      take: 10,
    });
    return NextResponse.json(membros);
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao buscar membros');
  }
}
