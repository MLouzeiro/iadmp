import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopoOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { lerCorpo } from '@/lib/validacao-http';
import { emissaoReciboSchema } from '@/lib/validations';
import { emitirRecibo, serializarRecibo } from '@/lib/recibos';
import { ErroFinanceiro } from '@/lib/financeiro-erro';

/** Lista recibos da organização. Filtros: ?ano, ?status, ?eventoFinanceiroId, ?organizacaoId (MASTER). */
export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('recibos', 'Sem permissão para recibos (exige financeiro:recibos)');
    const escopo = await getEscopoOrganizacao(request);
    const { searchParams } = new URL(request.url);
    const ano = searchParams.get('ano');
    const status = searchParams.get('status');
    const eventoFinanceiroId = searchParams.get('eventoFinanceiroId');
    const organizacaoId = escopo.isMaster ? searchParams.get('organizacaoId') : escopo.organizacaoId;

    const recibos = await prisma.documentoEmitido.findMany({
      where: {
        ...(organizacaoId ? { organizacaoId } : {}),
        ...(ano && /^\d{4}$/.test(ano) ? { ano: Number(ano) } : {}),
        ...(status ? { status } : {}),
        ...(eventoFinanceiroId ? { eventoFinanceiroId } : {}),
      },
      orderBy: [{ ano: 'desc' }, { numero: 'desc' }],
      take: 500,
    });
    return NextResponse.json(recibos.map((r) => serializarRecibo(r as unknown as Record<string, unknown>)));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar recibos');
  }
}

/** Emite o recibo de um lançamento de dízimo, oferta ou doação. */
export async function POST(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('recibos', 'Sem permissão para emitir recibos (exige financeiro:recibos)');
    const body = await lerCorpo(request, emissaoReciboSchema);
    const lancamento = await prisma.eventoFinanceiro.findUnique({
      where: { id: body.eventoFinanceiroId },
      select: { id: true, organizacaoId: true, generoMovimentacao: true, categoria: true, valor: true, quando: true, descricao: true },
    });
    if (!lancamento) throw new ErroFinanceiro(404, 'Lançamento não encontrado');
    const escopo = await getEscopoOrganizacao(request);
    await garantirOrganizacao(escopo, lancamento.organizacaoId, { entidade: 'EventoFinanceiro', entidadeId: lancamento.id, req: request });
    if (body.membroId) {
      const membro = await prisma.membro.findFirst({
        where: { id: body.membroId, organizacaoId: lancamento.organizacaoId },
        select: { id: true },
      });
      if (!membro) throw new ErroFinanceiro(400, 'Membro não encontrado nesta igreja');
    }

    let recibo;
    try {
      recibo = await prisma.$transaction((tx) =>
        emitirRecibo(tx as unknown as Parameters<typeof emitirRecibo>[0], lancamento, {
          userId: user.id,
          contribuinteNome: body.contribuinteNome,
          contribuinteDocumento: body.contribuinteDocumento,
          membroId: body.membroId,
          tipo: body.tipo,
        })
      );
    } catch (e) {
      // Corrida rara na criação do primeiro contador do ano: pede para tentar de novo.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ErroFinanceiro(409, 'Outro recibo foi emitido ao mesmo tempo; tente novamente');
      }
      throw e;
    }

    await writeAudit({
      userId: user.id,
      organizacaoId: lancamento.organizacaoId,
      acao: 'EMISSAO_RECIBO',
      entidade: 'DocumentoEmitido',
      entidadeId: recibo.id,
      depois: { numero: recibo.numero, ano: recibo.ano, valor: recibo.valor?.toString(), eventoFinanceiroId: lancamento.id },
      req: request,
    });
    return NextResponse.json(serializarRecibo(recibo), { status: 201 });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao emitir recibo');
  }
}
