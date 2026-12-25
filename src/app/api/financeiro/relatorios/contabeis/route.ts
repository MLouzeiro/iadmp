import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getEscopoOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { TIPOS_RELATORIO, gerarRelatorio, validarPeriodo, type ClienteRelatorio, type TipoRelatorio } from '@/lib/relatorios-contabeis';

/**
 * GET /api/financeiro/relatorios/contabeis?tipo=&inicio=AAAA-MM&fim=AAAA-MM&organizacaoId=
 * tipo: livro-caixa | demonstracao-resultado | balancete | prestacao-contas (usa só `inicio`).
 * A igreja vê a própria organização; o MASTER informa organizacaoId.
 */
export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('visualizar', 'Sem permissão para relatórios financeiros');
    const { searchParams } = new URL(request.url);
    const tipo = searchParams.get('tipo') as TipoRelatorio | null;
    if (!tipo || !(TIPOS_RELATORIO as readonly string[]).includes(tipo)) {
      throw new ErroFinanceiro(400, `Tipo de relatório inválido (use ${TIPOS_RELATORIO.join(', ')})`);
    }
    const periodo = validarPeriodo(searchParams.get('inicio'), searchParams.get('fim'));

    const escopo = await getEscopoOrganizacao(request);
    const solicitada = searchParams.get('organizacaoId');
    if (!escopo.isMaster && solicitada && solicitada !== escopo.organizacaoId) {
      throw new ErroFinanceiro(403, 'Sem permissão para esta organização');
    }
    const organizacaoId = escopo.isMaster ? solicitada : escopo.organizacaoId;
    if (!organizacaoId) throw new ErroFinanceiro(400, 'Selecione a organização');

    const organizacao = await prisma.organizacao.findUnique({ where: { id: organizacaoId }, select: { id: true, nome: true } });
    if (!organizacao) throw new ErroFinanceiro(404, 'Organização não encontrada');

    const dados = await gerarRelatorio(prisma as unknown as ClienteRelatorio, tipo, organizacaoId, periodo);
    return NextResponse.json({ tipo, periodo, organizacao, geradoEm: new Date().toISOString(), dados });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao gerar relatório contábil');
  }
}
