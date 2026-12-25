import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { financeiroSchema } from '@/lib/validations';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { assertPeriodoAberto, PERIODO_FECHADO, periodoFechadoResponse } from '@/lib/financeiro-periodo';
import { writeAudit } from '@/lib/audit';
import { parseDataFinanceira } from '@/lib/datas';
import { atualizarTotaisEvento } from '@/lib/financeiro-calculo';
import {
  resolveOrgScope,
  resolveTargetOrgId,
  resolveCongregacaoId,
  ORG_FORBIDDEN,
  ORG_REQUIRED,
  orgForbiddenResponse,
} from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar financeiro' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const congregacaoId = searchParams.get('congregacaoId');
    const categoria = searchParams.get('categoria');
    const tipo = searchParams.get('tipo');

    const scope = await resolveOrgScope(user, organizacaoId, congregacaoId);

    const where: Record<string, unknown> = {};
    if (scope.requestedOrgId) {
      where.organizacaoId = scope.requestedOrgId;
    } else if (scope.mode !== 'ALL') {
      where.organizacaoId = { in: scope.orgIds };
    }
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;
    if (categoria) where.categoria = categoria;
    if (tipo) where.generoMovimentacao = tipo;

    const lancamentos = await prisma.eventoFinanceiro.findMany({
      where,
      include: {
        congregacao: { select: { id: true, nome: true } },
        evento: { select: { id: true, nome: true } },
        campanha: { select: { id: true, nome: true, principal: true } },
      },
      orderBy: { quando: 'desc' },
    });

    return NextResponse.json(lancamentos);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar lançamentos' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeCriar = await hasPermission(user.id, 'financeiro', 'criar');
    if (!podeCriar) return NextResponse.json({ error: 'Sem permissão para criar lançamentos' }, { status: 403 });

    const body = await request.json();
    const validated = financeiroSchema.parse(body);
    const organizacaoId = await resolveTargetOrgId(user, body.organizacaoId);

    const congregacaoId = await resolveCongregacaoId(organizacaoId, {
      congregacaoId: body.congregacaoId,
      congregacao: body.congregacao,
    });

    let eventoId: string | null = null;
    if (validated.eventoId && validated.eventoId !== '') {
      const evento = await prisma.evento.findUnique({
        where: { id: validated.eventoId },
        select: { id: true, organizacaoId: true, congregacaoId: true },
      });
      if (!evento) return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });
      if (evento.organizacaoId !== organizacaoId) {
        return NextResponse.json({ error: 'Evento pertence a outra organização' }, { status: 400 });
      }
      if (evento.congregacaoId && congregacaoId && evento.congregacaoId !== congregacaoId) {
        return NextResponse.json({ error: 'Evento pertence a outra congregação' }, { status: 400 });
      }
      eventoId = evento.id;
    }

    let campanhaId: string | null = null;
    if (validated.campanhaId) {
      if (!eventoId) {
        return NextResponse.json({ error: 'Selecione o evento antes da campanha' }, { status: 400 });
      }
      const campanha = await prisma.campanha.findFirst({
        where: { id: validated.campanhaId, eventoId },
        select: { id: true, organizacaoId: true, congregacaoId: true },
      });
      if (!campanha) {
        return NextResponse.json({ error: 'Campanha não encontrada para este evento' }, { status: 400 });
      }
      if (campanha.organizacaoId !== organizacaoId) {
        return NextResponse.json({ error: 'Campanha pertence a outra organização' }, { status: 400 });
      }
      if (campanha.congregacaoId && congregacaoId && campanha.congregacaoId !== congregacaoId) {
        return NextResponse.json({ error: 'Campanha pertence a outra congregação' }, { status: 400 });
      }
      campanhaId = campanha.id;
    }

    // Livro-razão único: INSCRICAO manual em evento com recebimentos automáticos
    // duplicaria a receita (o recebimento por inscrição já lança EventoFinanceiro).
    if (eventoId && validated.categoria === 'INSCRICAO') {
      const recebidos = await prisma.pagamento.count({
        where: { status: 'PAGO', inscricao: { eventoId } },
      });
      if (recebidos > 0) {
        return NextResponse.json(
          { error: 'Já existem recebimentos automáticos deste evento (inscrições). Registre novos recebimentos na tela de inscrições do evento.' },
          { status: 400 }
        );
      }
    }

    const quando = validated.data ? parseDataFinanceira(validated.data) : new Date();
    await assertPeriodoAberto(organizacaoId, quando);

    const lancamento = await prisma.$transaction(async (tx) => {
      // Rechecagem sob a trava do período (evita corrida com um fechamento simultâneo).
      await assertPeriodoAberto(organizacaoId, quando, tx as unknown as Parameters<typeof assertPeriodoAberto>[2]);
      const criado = await tx.eventoFinanceiro.create({
        data: {
          organizacaoId,
          congregacaoId,
          descricao: validated.descricao,
          valor: validated.valor,
          quando,
          generoMovimentacao: validated.tipo,
          categoria: (validated.categoria as 'DIZIMO' | 'OFERTA' | 'DOACAO' | 'INSCRICAO' | 'DESPESA' | 'OUTRO') || 'OUTRO',
          fornecedor: validated.fornecedor || null,
          responsavel: validated.responsavel || null,
          observacoes: validated.observacoes || null,
          categoriaFinanceiraId: validated.categoriaFinanceiraId || null,
          eventoId,
          campanhaId,
        },
        include: {
          congregacao: { select: { id: true, nome: true } },
          campanha: { select: { id: true, nome: true, principal: true } },
        },
      });

      if (eventoId) await atualizarTotaisEvento(tx, eventoId);

      return criado;
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'CREATE',
      entidade: 'EventoFinanceiro',
      entidadeId: lancamento.id,
      depois: lancamento,
      req: request,
    });

    return NextResponse.json(lancamento, { status: 201 });
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (mensagem === PERIODO_FECHADO) return periodoFechadoResponse();
    if (mensagem === ORG_REQUIRED) {
      return NextResponse.json({ error: 'Selecione a organiza\u00e7\u00e3o do registro' }, { status: 400 });
    }
    if (error instanceof Error && error.name === 'ZodError') {
      return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao criar lançamento' }, { status: 500 });
  }
}
