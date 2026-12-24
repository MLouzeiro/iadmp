import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import {
  getEscopo,
  filtroEscopo,
  organizacaoIdParaCriar,
  congregacaoIdParaCriar,
} from '@/lib/escopo';
import { orcamentoCategoriaSchema } from '@/lib/validations';
import { valorNumerico } from '@/lib/financeiro-calculo';
import { chaveMesFortaleza } from '@/lib/financeiro-saude';

function janelaMes(anoMes: string): { inicio: Date; fim: Date } {
  const [ano, mes] = anoMes.split('-').map(Number);
  return {
    inicio: new Date(Date.UTC(ano, mes - 1, 1)),
    fim: new Date(Date.UTC(ano, mes, 1)),
  };
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar orçamentos' }, { status: 403 });

    const escopo = await getEscopo(request);
    const { searchParams } = new URL(request.url);
    const solicitado = searchParams.get('anoMes');
    const anoMes = solicitado && /^\d{4}-(0[1-9]|1[0-2])$/.test(solicitado) ? solicitado : chaveMesFortaleza(new Date());
    const where = { ...filtroEscopo(escopo), anoMes };

    const [orcamentos, lancamentos] = await Promise.all([
      prisma.orcamentoCategoria.findMany({
        where,
        include: {
          categoriaFinanceira: { select: { id: true, nome: true, genero: true } },
          congregacao: { select: { id: true, nome: true } },
        },
        orderBy: { categoriaFinanceira: { nome: 'asc' } },
      }),
      prisma.eventoFinanceiro.findMany({
        where: {
          ...filtroEscopo(escopo),
          generoMovimentacao: 'SAIDA',
          quando: { gte: janelaMes(anoMes).inicio, lt: janelaMes(anoMes).fim },
          categoriaFinanceiraId: { not: null },
        },
        select: { valor: true, categoriaFinanceiraId: true, congregacaoId: true },
      }),
    ]);

    const realizado = new Map<string, number>();
    for (const l of lancamentos) {
      if (!l.categoriaFinanceiraId) continue;
      const chave = `${l.congregacaoId || ''}:${l.categoriaFinanceiraId}`;
      realizado.set(chave, (realizado.get(chave) || 0) + valorNumerico(l.valor));
    }

    const itens = orcamentos.map((o) => {
      const previsto = valorNumerico(o.valorPrevisto);
      const gasto = realizado.get(`${o.congregacaoId}:${o.categoriaFinanceiraId}`) || 0;
      return {
        id: o.id,
        organizacaoId: o.organizacaoId,
        congregacaoId: o.congregacaoId,
        congregacaoNome: o.congregacao?.nome || null,
        categoriaFinanceiraId: o.categoriaFinanceiraId,
        categoriaNome: o.categoriaFinanceira?.nome || 'Sem categoria',
        anoMes: o.anoMes,
        valorPrevisto: previsto,
        realizado: gasto,
        percentual: previsto > 0 ? Math.round((gasto / previsto) * 10000) / 100 : null,
        excedido: previsto > 0 && gasto > previsto,
      };
    });

    return NextResponse.json({
      anoMes,
      itens,
      totalPrevisto: itens.reduce((acc, i) => acc + i.valorPrevisto, 0),
      totalRealizado: itens.reduce((acc, i) => acc + i.realizado, 0),
      excedidos: itens.filter((i) => i.excedido).length,
      origemRealizado: 'EventoFinanceiro (SAIDA por categoriaFinanceiraId)',
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('[financeiro/orcamentos] erro:', error);
    return NextResponse.json({ error: 'Erro ao buscar orçamentos' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para editar orçamentos' }, { status: 403 });

    const escopo = await getEscopo(request);
    const body = await request.json();
    const validado = orcamentoCategoriaSchema.parse(body);

    let organizacaoId: string;
    let congregacaoId: string;
    try {
      organizacaoId = organizacaoIdParaCriar(escopo, body.organizacaoId);
      congregacaoId = congregacaoIdParaCriar(escopo, validado.congregacaoId || body.congregacaoId);
    } catch (e) {
      if (e instanceof Error && (e.message === 'ORG_REQUIRED' || e.message === 'CONGREGACAO_REQUIRED')) {
        return NextResponse.json({ error: 'Selecione a congregação' }, { status: 400 });
      }
      throw e;
    }

    const [congregacao, categoria] = await Promise.all([
      prisma.congregacao.findFirst({ where: { id: congregacaoId, organizacaoId, ativo: true }, select: { id: true } }),
      prisma.categoriaFinanceira.findFirst({ where: { id: validado.categoriaFinanceiraId, organizacaoId }, select: { id: true } }),
    ]);
    if (!congregacao) return NextResponse.json({ error: 'Congregação inválida para a organização' }, { status: 400 });
    if (!categoria) return NextResponse.json({ error: 'Categoria inválida para a organização' }, { status: 400 });

    const orcamento = await prisma.orcamentoCategoria.upsert({
      where: {
        congregacaoId_categoriaFinanceiraId_anoMes: {
          congregacaoId,
          categoriaFinanceiraId: validado.categoriaFinanceiraId,
          anoMes: validado.anoMes,
        },
      },
      create: {
        organizacaoId,
        congregacaoId,
        categoriaFinanceiraId: validado.categoriaFinanceiraId,
        anoMes: validado.anoMes,
        valorPrevisto: validado.valorPrevisto,
      },
      update: { valorPrevisto: validado.valorPrevisto },
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      congregacaoId,
      acao: 'UPSERT',
      entidade: 'OrcamentoCategoria',
      entidadeId: orcamento.id,
      depois: orcamento,
      req: request,
    });

    return NextResponse.json(
      { ...orcamento, valorPrevisto: valorNumerico(orcamento.valorPrevisto) },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error instanceof Error && error.name === 'ZodError') return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });
    console.error('[financeiro/orcamentos] erro:', error);
    return NextResponse.json({ error: 'Erro ao salvar orçamento' }, { status: 500 });
  }
}
