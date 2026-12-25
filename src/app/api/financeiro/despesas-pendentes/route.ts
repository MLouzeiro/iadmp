import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, filtroEscopo, organizacaoIdParaCriar, congregacaoIdParaCriar } from '@/lib/escopo';
import { despesaPendenteSchema } from '@/lib/validations';
import { parseDataDateOnly } from '@/lib/datas';
import { valorNumerico } from '@/lib/financeiro-calculo';
import { STATUS_EM_ABERTO, alcadaDaOrganizacao, statusInicial } from '@/lib/despesas-aprovacao';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar despesas pendentes' }, { status: 403 });

    const escopo = await getEscopo(request);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    const despesas = await prisma.despesaPendente.findMany({
      // status=EM_ABERTO: pendentes, aguardando aprovação e aprovadas (ainda não pagas).
      where: {
        ...filtroEscopo(escopo),
        ...(status === 'EM_ABERTO' ? { status: { in: [...STATUS_EM_ABERTO] } } : status ? { status } : {}),
      },
      include: {
        categoriaFinanceira: { select: { id: true, nome: true } },
        congregacao: { select: { id: true, nome: true } },
      },
      orderBy: [{ status: 'asc' }, { vencimento: 'asc' }],
    });

    return NextResponse.json(
      despesas.map((d) => ({
        ...d,
        valor: valorNumerico(d.valor),
        vencimento: d.vencimento.toISOString(),
        dataPagamento: d.dataPagamento ? d.dataPagamento.toISOString() : null,
        aprovadaEm: d.aprovadaEm ? d.aprovadaEm.toISOString() : null,
      }))
    );
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('[financeiro/despesas-pendentes] erro:', error);
    return NextResponse.json({ error: 'Erro ao buscar despesas pendentes' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeCriar = await hasPermission(user.id, 'financeiro', 'criar');
    if (!podeCriar) return NextResponse.json({ error: 'Sem permissão para criar despesa pendente' }, { status: 403 });

    const escopo = await getEscopo(request);
    const body = await request.json();
    const validado = despesaPendenteSchema.parse(body);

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

    const congregacao = await prisma.congregacao.findFirst({
      where: { id: congregacaoId, organizacaoId, ativo: true },
      select: { id: true },
    });
    if (!congregacao) return NextResponse.json({ error: 'Congregação inválida para a organização' }, { status: 400 });

    let categoriaFinanceiraId: string | null = null;
    if (validado.categoriaFinanceiraId) {
      const categoria = await prisma.categoriaFinanceira.findFirst({
        where: { id: validado.categoriaFinanceiraId, organizacaoId },
        select: { id: true },
      });
      if (!categoria) return NextResponse.json({ error: 'Categoria inválida para a organização' }, { status: 400 });
      categoriaFinanceiraId = categoria.id;
    }

    // Status inicial pela alçada; pagar e aprovar têm rotas próprias (nunca nasce PAGA).
    if (validado.status === 'PAGA') {
      return NextResponse.json({ error: 'Cadastre a despesa e use "Pagar" (exige comprovante)' }, { status: 400 });
    }
    const alcada = await alcadaDaOrganizacao(prisma, organizacaoId);
    const despesa = await prisma.despesaPendente.create({
      data: {
        organizacaoId,
        congregacaoId,
        descricao: validado.descricao,
        valor: validado.valor,
        vencimento: parseDataDateOnly(validado.vencimento),
        status: statusInicial(validado.valor, alcada),
        solicitanteId: user.id,
        categoriaFinanceiraId,
        fornecedor: validado.fornecedor || null,
        observacoes: validado.observacoes || null,
      },
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      congregacaoId,
      acao: 'CREATE',
      entidade: 'DespesaPendente',
      entidadeId: despesa.id,
      depois: despesa,
      req: request,
    });

    return NextResponse.json(
      { ...despesa, valor: valorNumerico(despesa.valor), vencimento: despesa.vencimento.toISOString() },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error instanceof Error && error.name === 'ZodError') return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });
    console.error('[financeiro/despesas-pendentes] erro:', error);
    return NextResponse.json({ error: 'Erro ao criar despesa pendente' }, { status: 500 });
  }
}
