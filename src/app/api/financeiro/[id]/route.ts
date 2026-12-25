import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { parseDataFinanceira } from '@/lib/datas';
import { financeiroSchema } from '@/lib/validations';
import { atualizarTotaisEvento } from '@/lib/financeiro-calculo';
import { assertPeriodoAberto, PERIODO_FECHADO, periodoFechadoResponse } from '@/lib/financeiro-periodo';

/** Lançamentos da prebenda (líquido ou recolhimento) só mudam pela aba Prebenda, para não desalinhar o cálculo. */
async function vinculadoAPrebenda(lancamentoId: string): Promise<boolean> {
  const vinculo = await prisma.pagamentoPrebenda.findFirst({
    where: { OR: [{ lancamentoId }, { recolhimentoLancamentoId: lancamentoId }] },
    select: { id: true },
  });
  return !!vinculo;
}

/** Lançamento criado ao pagar uma despesa pendente: muda só pelo fluxo da despesa. */
async function vinculadoADespesa(lancamentoId: string): Promise<boolean> {
  const vinculo = await prisma.despesaPendente.findFirst({ where: { lancamentoId }, select: { id: true } });
  if (vinculo) return true;
  // Repasse à sede pago (saída na igreja ou entrada na sede) também é protegido.
  const repasse = await prisma.repasseSede.findFirst({
    where: { OR: [{ lancamentoOrigemId: lancamentoId }, { lancamentoSedeId: lancamentoId }] },
    select: { id: true },
  });
  if (repasse) return true;
  // Lançamento com recibo (mesmo cancelado: o recibo guarda o vínculo e o número).
  const recibo = await prisma.documentoEmitido.findFirst({ where: { eventoFinanceiroId: lancamentoId }, select: { id: true } });
  return !!recibo;
}
const MSG_DESPESA = 'Lançamento vinculado a despesa paga, repasse ou recibo emitido: ele não pode ser alterado nem excluído aqui';
import {
  assertOrgAccess,
  resolveCongregacaoId,
  ORG_FORBIDDEN,
  orgForbiddenResponse,
} from '@/lib/tenant';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar financeiro' }, { status: 403 });
    }
    const { id } = await params;
    const lancamento = await prisma.eventoFinanceiro.findUnique({
      where: { id },
      include: {
        congregacao: { select: { id: true, nome: true } },
        evento: { select: { id: true, nome: true } },
        campanha: { select: { id: true, nome: true, principal: true } },
      },
    });
    if (!lancamento) return NextResponse.json({ error: 'Lançamento não encontrado' }, { status: 404 });
    await assertOrgAccess(user.id, lancamento.organizacaoId, request, lancamento.congregacaoId);
    return NextResponse.json(lancamento);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (mensagem === PERIODO_FECHADO) return periodoFechadoResponse();
    return NextResponse.json({ error: 'Erro ao buscar lançamento' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para editar lançamentos' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.eventoFinanceiro.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Lançamento não encontrado' }, { status: 404 });
    if (await vinculadoAPrebenda(id)) {
      return NextResponse.json({ error: 'Lançamento gerado pela prebenda: altere ou cancele pela aba Prebenda' }, { status: 400 });
    }
    if (await vinculadoADespesa(id)) return NextResponse.json({ error: MSG_DESPESA }, { status: 400 });

    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);
    await assertPeriodoAberto(existing.organizacaoId, existing.quando);

    const body = await request.json();
    // Backend nunca confia no cliente: valida tipos/enum dos campos enviados.
    financeiroSchema.partial().parse(body);
    const data: Record<string, unknown> = {};
    if (body.descricao !== undefined) data.descricao = body.descricao;
    if (body.valor !== undefined) data.valor = body.valor;
    if (body.tipo !== undefined) data.generoMovimentacao = body.tipo;
    if (body.categoria !== undefined) data.categoria = body.categoria;
    if (body.fornecedor !== undefined) data.fornecedor = body.fornecedor || null;
    if (body.responsavel !== undefined) data.responsavel = body.responsavel || null;
    if (body.observacoes !== undefined) data.observacoes = body.observacoes || null;
    if (body.categoriaFinanceiraId !== undefined) data.categoriaFinanceiraId = body.categoriaFinanceiraId || null;
    if (body.data !== undefined) data.quando = body.data ? parseDataFinanceira(body.data) : new Date();
    if (body.eventoId !== undefined) data.eventoId = body.eventoId === '' ? null : body.eventoId;
    if (body.congregacaoId !== undefined || body.congregacao !== undefined) {
      data.congregacaoId = await resolveCongregacaoId(existing.organizacaoId, {
        congregacaoId: body.congregacaoId,
        congregacao: body.congregacao,
      });
    }

    const novoEventoId = (data.eventoId as string | null | undefined) ?? existing.eventoId;

    let campanhaIdFinal = body.campanhaId !== undefined
      ? (body.campanhaId ? String(body.campanhaId) : null)
      : existing.campanhaId;
    if (novoEventoId !== existing.eventoId && body.campanhaId === undefined) {
      campanhaIdFinal = null;
    }
    if (campanhaIdFinal) {
      if (!novoEventoId) {
        return NextResponse.json({ error: 'Selecione o evento antes da campanha' }, { status: 400 });
      }
      const campanha = await prisma.campanha.findFirst({
        where: { id: campanhaIdFinal, eventoId: novoEventoId },
        select: { id: true, organizacaoId: true, congregacaoId: true },
      });
      if (!campanha) {
        return NextResponse.json({ error: 'Campanha não encontrada para este evento' }, { status: 400 });
      }
      if (campanha.organizacaoId !== existing.organizacaoId) {
        return NextResponse.json({ error: 'Campanha pertence a outra organização' }, { status: 400 });
      }
      campanhaIdFinal = campanha.id;
    }
    const campanhaAfetada = campanhaIdFinal !== existing.campanhaId;
    if (body.campanhaId !== undefined || campanhaAfetada) {
      data.campanhaId = campanhaIdFinal;
    }

    const eventoAfetado = novoEventoId && novoEventoId !== existing.eventoId;

    // Livro-razão único: INSCRICAO manual em evento com recebimentos automáticos
    // duplicaria a receita.
    if (
      eventoAfetado &&
      novoEventoId &&
      ((data.categoria as string | undefined) ?? existing.categoria) === 'INSCRICAO'
    ) {
      const recebidos = await prisma.pagamento.count({
        where: { status: 'PAGO', inscricao: { eventoId: novoEventoId } },
      });
      if (recebidos > 0) {
        return NextResponse.json(
          { error: 'Já existem recebimentos automáticos deste evento (inscrições). Registre novos recebimentos na tela de inscrições do evento.' },
          { status: 400 }
        );
      }
    }

    // A nova data também precisa estar em período aberto (a unidade é a organização).
    if (data.quando !== undefined) {
      await assertPeriodoAberto(existing.organizacaoId, data.quando as Date);
    }

    const lancamento = await prisma.$transaction(async (tx) => {
      const cliente = tx as unknown as Parameters<typeof assertPeriodoAberto>[2];
      await assertPeriodoAberto(existing.organizacaoId, existing.quando, cliente);
      if (data.quando !== undefined) await assertPeriodoAberto(existing.organizacaoId, data.quando as Date, cliente);
      const atualizado = await tx.eventoFinanceiro.update({
        where: { id },
        data,
        include: {
          congregacao: { select: { id: true, nome: true } },
          campanha: { select: { id: true, nome: true, principal: true } },
        },
      });

      if (eventoAfetado || campanhaAfetada) {
        if (existing.eventoId) await atualizarTotaisEvento(tx, existing.eventoId);
        if (eventoAfetado && novoEventoId) await atualizarTotaisEvento(tx, novoEventoId);
      }

      return atualizado;
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'UPDATE',
      entidade: 'EventoFinanceiro',
      entidadeId: lancamento.id,
      antes: existing,
      depois: lancamento,
      req: request,
    });

    return NextResponse.json(lancamento);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (mensagem === PERIODO_FECHADO) return periodoFechadoResponse();
    if (error instanceof Error && error.name === 'ZodError') {
      return NextResponse.json({ error: 'Dados inválidos para o lançamento' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao atualizar lançamento' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeExcluir = await hasPermission(user.id, 'financeiro', 'excluir');
    if (!podeExcluir) return NextResponse.json({ error: 'Sem permissão para excluir lançamentos' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.eventoFinanceiro.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Lançamento não encontrado' }, { status: 404 });
    if (await vinculadoAPrebenda(id)) {
      return NextResponse.json({ error: 'Lançamento gerado pela prebenda: altere ou cancele pela aba Prebenda' }, { status: 400 });
    }
    if (await vinculadoADespesa(id)) return NextResponse.json({ error: MSG_DESPESA }, { status: 400 });

    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);
    await assertPeriodoAberto(existing.organizacaoId, existing.quando);

    await prisma.$transaction(async (tx) => {
      await assertPeriodoAberto(existing.organizacaoId, existing.quando, tx as unknown as Parameters<typeof assertPeriodoAberto>[2]);
      await tx.eventoFinanceiro.delete({ where: { id } });
      if (existing.eventoId) await atualizarTotaisEvento(tx, existing.eventoId);
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'DELETE',
      entidade: 'EventoFinanceiro',
      entidadeId: id,
      antes: existing,
      req: request,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (mensagem === PERIODO_FECHADO) return periodoFechadoResponse();
    return NextResponse.json({ error: 'Erro ao excluir lançamento' }, { status: 500 });
  }
}
