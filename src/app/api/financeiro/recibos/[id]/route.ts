import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getEscopoOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { serializarRecibo } from '@/lib/recibos';
import { ErroFinanceiro } from '@/lib/financeiro-erro';

/** Recibo com os dados da igreja para a página de impressão. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await exigirPermissaoFinanceira('recibos', 'Sem permissão para recibos (exige financeiro:recibos)');
    const { id } = await params;
    const recibo = await prisma.documentoEmitido.findUnique({ where: { id } });
    if (!recibo) throw new ErroFinanceiro(404, 'Recibo não encontrado');
    const escopo = await getEscopoOrganizacao(request);
    await garantirOrganizacao(escopo, recibo.organizacaoId, { entidade: 'DocumentoEmitido', entidadeId: id, req: request });

    const [organizacao, igreja, financeiro, lancamento] = await Promise.all([
      prisma.organizacao.findUnique({ where: { id: recibo.organizacaoId }, select: { nome: true } }),
      prisma.configuracoesIgreja.findUnique({
        where: { organizacaoId: recibo.organizacaoId },
        select: { nomeIgreja: true, logoUrl: true, rodapeEndereco: true, rodapeTelefone: true, rodapeEmail: true },
      }),
      prisma.configuracaoFinanceira.findUnique({ where: { organizacaoId: recibo.organizacaoId }, select: { cnpj: true } }),
      prisma.eventoFinanceiro.findUnique({ where: { id: recibo.eventoFinanceiroId }, select: { quando: true, categoria: true } }),
    ]);
    const cnpj = financeiro?.cnpj || null;
    return NextResponse.json({
      ...serializarRecibo(recibo as unknown as Record<string, unknown>),
      dataLancamento: lancamento?.quando?.toISOString() ?? null,
      categoria: lancamento?.categoria ?? null,
      igreja: {
        nome: igreja?.nomeIgreja || organizacao?.nome || '',
        organizacao: organizacao?.nome ?? '',
        cnpj: cnpj ? cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : null,
        logoUrl: igreja?.logoUrl ?? null,
        endereco: igreja?.rodapeEndereco ?? null,
        telefone: igreja?.rodapeTelefone ?? null,
        email: igreja?.rodapeEmail ?? null,
      },
    });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao buscar recibo');
  }
}
