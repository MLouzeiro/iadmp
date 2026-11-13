import type { Prisma } from '@prisma/client';

/**
 * Totais de Evento e Campanha derivados EXCLUSIVAMENTE do livro-razão
 * (EventoFinanceiro). Regime de caixa: `generoMovimentacao` define entrada/saída
 * e `quando` define a data. Inscricao.valorPago e Pagamento são controle
 * operacional e NUNCA entram aqui.
 *
 * Chamado dentro da mesma transação que grava o lançamento, para que
 * Evento.totalReceitas/totalDespesas e Campanha.valorArrecadado nunca fiquem
 * defasados nem dependentes de campos fixos em 0.
 */

function arredondar2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function valorNumerico(v: { toString(): string } | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : 0;
}

export interface TotaisEvento {
  totalReceitas: number;
  totalDespesas: number;
}

/**
 * Recalcula e grava totalReceitas/totalDespesas do Evento e
 * valorArrecadado da Campanha vinculada (se houver), a partir do livro-razão.
 */
export async function atualizarTotaisEvento(
  db: Prisma.TransactionClient,
  eventoId: string
): Promise<TotaisEvento> {
  const [entradas, saidas] = await Promise.all([
    db.eventoFinanceiro.aggregate({
      where: { eventoId, generoMovimentacao: 'ENTRADA' },
      _sum: { valor: true },
    }),
    db.eventoFinanceiro.aggregate({
      where: { eventoId, generoMovimentacao: 'SAIDA' },
      _sum: { valor: true },
    }),
  ]);

  const totalReceitas = arredondar2(valorNumerico(entradas._sum.valor));
  const totalDespesas = arredondar2(valorNumerico(saidas._sum.valor));

  await db.evento.update({
    where: { id: eventoId },
    data: { totalReceitas, totalDespesas },
  });

  const campanha = await db.campanha.findUnique({
    where: { eventoId },
    select: { id: true, valorArrecadado: true },
  });
  if (campanha && valorNumerico(campanha.valorArrecadado) !== totalReceitas) {
    await db.campanha.update({
      where: { id: campanha.id },
      data: { valorArrecadado: totalReceitas },
    });
  }

  return { totalReceitas, totalDespesas };
}
