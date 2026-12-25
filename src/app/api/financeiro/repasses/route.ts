import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopoOrganizacao } from '@/lib/escopo';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { lerCorpo } from '@/lib/validacao-http';
import { gerarRepasseSchema } from '@/lib/validations';
import { gerarRepasseDoMes, serializarRepasse } from '@/lib/repasse-sede';
import { ErroFinanceiro } from '@/lib/financeiro-erro';

const incluir = {
  organizacao: { select: { id: true, nome: true } },
  sede: { select: { id: true, nome: true } },
} as const;

/**
 * Lista repasses. MASTER vê todos (filtro ?organizacaoId); a igreja vê os que ela envia
 * e, se for a sede, os que recebe. Filtros: ?anoMes, ?status.
 */
export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('visualizar', 'Sem permissão para visualizar o financeiro');
    const escopo = await getEscopoOrganizacao(request);
    const { searchParams } = new URL(request.url);
    const anoMes = searchParams.get('anoMes');
    const status = searchParams.get('status');
    const orgFiltro = searchParams.get('organizacaoId');

    const where: Record<string, unknown> = {
      ...(anoMes ? { anoMes } : {}),
      ...(status ? { status } : {}),
    };
    if (escopo.isMaster) {
      if (orgFiltro) where.OR = [{ organizacaoId: orgFiltro }, { sedeId: orgFiltro }];
    } else {
      where.OR = [{ organizacaoId: escopo.organizacaoId }, { sedeId: escopo.organizacaoId }];
    }

    const repasses = await prisma.repasseSede.findMany({
      where,
      include: incluir,
      orderBy: [{ anoMes: 'desc' }, { createdAt: 'desc' }],
    });
    return NextResponse.json(repasses.map((r) => serializarRepasse(r as unknown as Record<string, unknown>)));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar repasses');
  }
}

/**
 * Gera ou recalcula o repasse de um mês JÁ FECHADO (ex.: meses fechados antes da configuração).
 * Exige financeiro:fechar. Repasse pago não muda.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('fechar', 'Sem permissão para gerar repasses (exige financeiro:fechar)');
    const body = await lerCorpo(request, gerarRepasseSchema);
    const escopo = await getEscopoOrganizacao(request);
    const organizacaoId = escopo.isMaster ? body.organizacaoId : escopo.organizacaoId;
    if (!organizacaoId) throw new ErroFinanceiro(400, 'Selecione a organização');
    if (!escopo.isMaster && body.organizacaoId && body.organizacaoId !== escopo.organizacaoId) {
      throw new ErroFinanceiro(403, 'Sem permissão para esta organização');
    }

    const fechamento = await prisma.fechamentoMensal.findUnique({
      where: { organizacaoId_anoMes: { organizacaoId, anoMes: body.anoMes } },
      select: { status: true },
    });
    if (fechamento?.status !== 'FECHADO') throw new ErroFinanceiro(400, `Feche o mês ${body.anoMes} antes de gerar o repasse`);

    const resultado = await prisma.$transaction((tx) =>
      gerarRepasseDoMes(tx as unknown as Parameters<typeof gerarRepasseDoMes>[0], { organizacaoId, anoMes: body.anoMes })
    );
    if (!resultado.repasse) throw new ErroFinanceiro(400, resultado.motivo || 'Sem repasse para este mês');

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'GERAR_REPASSE',
      entidade: 'RepasseSede',
      entidadeId: resultado.repasse.id,
      depois: serializarRepasse(resultado.repasse),
      req: request,
    });
    return NextResponse.json(serializarRepasse(resultado.repasse), { status: 201 });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao gerar repasse');
  }
}
