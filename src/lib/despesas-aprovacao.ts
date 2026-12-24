import { Prisma } from '@prisma/client';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { assertPeriodoAberto } from '@/lib/financeiro-periodo';

/**
 * Aprovação de despesas por alçada (Financeiro v2, Sprint 2).
 *
 * PENDENTE ─────────────────────────────┐
 * AGUARDANDO_APROVACAO → APROVADA ──────┴→ PAGA (gera o EventoFinanceiro SAIDA)
 *                      → REJEITADA (editar a despesa a reenvia)
 * Qualquer estado em aberto → CANCELADA
 *
 * Valor ACIMA da alçada da organização exige aprovação de outra pessoa com
 * financeiro:aprovar (segregação de funções: quem solicitou não aprova).
 */
export const STATUS_EM_ABERTO = ['PENDENTE', 'AGUARDANDO_APROVACAO', 'APROVADA'] as const;
export const STATUS_EDITAVEIS = ['PENDENTE', 'AGUARDANDO_APROVACAO', 'APROVADA', 'REJEITADA'] as const;

type Decimalish = Prisma.Decimal | number | string | { toString(): string };

export interface DespesaRow {
  id: string;
  organizacaoId: string;
  congregacaoId: string;
  descricao: string;
  valor: Decimalish;
  status: string;
  categoriaFinanceiraId: string | null;
  fornecedor: string | null;
  solicitanteId: string | null;
}

// Cliente mínimo (transação Prisma ou mock de teste).
type Tx = {
  configuracaoFinanceira: {
    findUnique: (args: { where: { organizacaoId: string }; select: { valorAlcadaAprovacao: true } }) => Promise<{ valorAlcadaAprovacao: Decimalish | null } | null>;
  };
  despesaPendente: {
    updateMany: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
    findUnique: (args: { where: { id: string } }) => Promise<unknown>;
  };
  eventoFinanceiro: {
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
  };
  fechamentoMensal: unknown;
};

const dec = (v: Decimalish) => new Prisma.Decimal(v.toString());

export function exigeAprovacao(valor: Decimalish, alcada: Decimalish | null | undefined): boolean {
  if (alcada === null || alcada === undefined) return false;
  return dec(valor).gt(dec(alcada));
}

export function statusInicial(valor: Decimalish, alcada: Decimalish | null | undefined) {
  return exigeAprovacao(valor, alcada) ? 'AGUARDANDO_APROVACAO' : 'PENDENTE';
}

export async function alcadaDaOrganizacao(client: Pick<Tx, 'configuracaoFinanceira'>, organizacaoId: string) {
  const cfg = await client.configuracaoFinanceira.findUnique({
    where: { organizacaoId },
    select: { valorAlcadaAprovacao: true },
  });
  return cfg?.valorAlcadaAprovacao ?? null;
}

/**
 * Status depois de uma edição: mudar o valor (ou editar uma REJEITADA) reavalia a alçada.
 * Uma APROVADA cujo valor mudou volta para aprovação se continuar acima da alçada.
 */
export function statusAposEdicao(
  atual: { status: string; valor: Decimalish },
  novoValor: Decimalish | undefined,
  alcada: Decimalish | null
): { status: string; limparAprovacao: boolean } {
  const valorMudou = novoValor !== undefined && !dec(novoValor).eq(dec(atual.valor));
  if (atual.status === 'REJEITADA' || valorMudou) {
    return { status: statusInicial(novoValor ?? atual.valor, alcada), limparAprovacao: true };
  }
  return { status: atual.status, limparAprovacao: false };
}

export async function decidirAprovacao(
  tx: Tx,
  despesa: DespesaRow,
  input: { userId: string; decisao: 'APROVAR' | 'REJEITAR'; motivo?: string | null }
) {
  if (despesa.status !== 'AGUARDANDO_APROVACAO') {
    throw new ErroFinanceiro(400, 'Esta despesa não está aguardando aprovação');
  }
  if (despesa.solicitanteId && despesa.solicitanteId === input.userId) {
    throw new ErroFinanceiro(403, 'Quem solicitou a despesa não pode aprová-la (segregação de funções)');
  }
  const motivo = input.motivo?.trim() || null;
  if (input.decisao === 'REJEITAR' && !motivo) {
    throw new ErroFinanceiro(400, 'Informe o motivo da rejeição');
  }
  const aprovar = input.decisao === 'APROVAR';
  const { count } = await tx.despesaPendente.updateMany({
    where: { id: despesa.id, status: 'AGUARDANDO_APROVACAO' },
    data: {
      status: aprovar ? 'APROVADA' : 'REJEITADA',
      aprovadorId: input.userId,
      aprovadaEm: new Date(),
      motivoRejeicao: aprovar ? null : motivo,
    },
  });
  if (count !== 1) throw new ErroFinanceiro(409, 'A despesa mudou de situação; atualize a tela');
  return tx.despesaPendente.findUnique({ where: { id: despesa.id } });
}

export async function pagarDespesa(
  tx: Tx,
  despesa: DespesaRow,
  input: { userId: string; dataPagamento: Date; comprovante?: string | null; alcada: Decimalish | null }
) {
  if (despesa.status === 'PAGA') throw new ErroFinanceiro(400, 'Esta despesa já foi paga');
  if (despesa.status === 'CANCELADA' || despesa.status === 'REJEITADA') {
    throw new ErroFinanceiro(400, 'Despesa cancelada ou rejeitada não pode ser paga');
  }
  if (despesa.status === 'AGUARDANDO_APROVACAO') {
    throw new ErroFinanceiro(400, 'Despesa aguardando aprovação: ela só pode ser paga depois de aprovada');
  }
  // Alçada pode ter mudado depois do cadastro: PENDENTE acima dela também precisa de aprovação.
  if (despesa.status === 'PENDENTE' && exigeAprovacao(despesa.valor, input.alcada)) {
    throw new ErroFinanceiro(400, 'Despesa acima da alçada: precisa ser aprovada antes do pagamento');
  }
  const comprovante = input.comprovante?.trim();
  if (!comprovante) throw new ErroFinanceiro(400, 'Anexe o comprovante para pagar a despesa');

  await assertPeriodoAberto(despesa.organizacaoId, input.dataPagamento, tx as unknown as Parameters<typeof assertPeriodoAberto>[2]);

  const lancamento = await tx.eventoFinanceiro.create({
    data: {
      organizacaoId: despesa.organizacaoId,
      congregacaoId: despesa.congregacaoId,
      descricao: despesa.descricao,
      valor: dec(despesa.valor).toFixed(2),
      quando: input.dataPagamento,
      generoMovimentacao: 'SAIDA',
      categoria: 'DESPESA',
      categoriaFinanceiraId: despesa.categoriaFinanceiraId,
      fornecedor: despesa.fornecedor,
      comprovante,
      observacoes: 'Pagamento de despesa pendente',
    },
  });
  const { count } = await tx.despesaPendente.updateMany({
    where: { id: despesa.id, status: despesa.status },
    data: {
      status: 'PAGA',
      dataPagamento: input.dataPagamento,
      comprovante,
      pagoPorId: input.userId,
      lancamentoId: lancamento.id,
    },
  });
  if (count !== 1) throw new ErroFinanceiro(409, 'A despesa mudou de situação; atualize a tela');
  return tx.despesaPendente.findUnique({ where: { id: despesa.id } });
}

export function serializarDespesa(d: Record<string, unknown>) {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number((v as { toString(): string }).toString()));
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null) ?? null);
  return {
    ...d,
    valor: num(d.valor),
    vencimento: iso(d.vencimento),
    dataPagamento: iso(d.dataPagamento),
    aprovadaEm: iso(d.aprovadaEm),
    createdAt: iso(d.createdAt),
    updatedAt: iso(d.updatedAt),
  };
}
