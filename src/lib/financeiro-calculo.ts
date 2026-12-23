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

export function arredondar2(n: number): number {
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
 * Recalcula e grava totalReceitas/totalDespesas do Evento e o valorArrecadado
 * de TODAS as campanhas do evento, a partir do livro-razǜo.
 *
 * Regras de rateio:
 * - lançamento com `campanhaId` conta para aquela campanha;
 * - lançamento sem `campanhaId` conta para a campanha `principal`;
 * - evento com uma única campanha continua recebendo 100% das entradas
 *   (modo campanha única), mesmo em lançamentos antigos sem vínculo.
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

  const campanhas = await db.campanha.findMany({
    where: { eventoId },
    select: { id: true, principal: true, valorArrecadado: true },
    orderBy: [{ principal: 'desc' }, { createdAt: 'asc' }],
  });

  if (campanhas.length > 0) {
    const explicitoPorCampanha = new Map<string, number>();
    let totalExplicito = 0;

    for (const campanha of campanhas) {
      const soma = await db.eventoFinanceiro.aggregate({
        where: { eventoId, campanhaId: campanha.id, generoMovimentacao: 'ENTRADA' },
        _sum: { valor: true },
      });
      const valor = arredondar2(valorNumerico(soma._sum.valor));
      explicitoPorCampanha.set(campanha.id, valor);
      totalExplicito += valor;
    }

    const semVinculo = arredondar2(Math.max(0, totalReceitas - totalExplicito));
    const principal = campanhas.find((campanha) => campanha.principal) ?? campanhas[0];

    for (const campanha of campanhas) {
      let valorFinal: number;
      if (campanhas.length === 1) {
        valorFinal = totalReceitas;
      } else {
        valorFinal = explicitoPorCampanha.get(campanha.id) ?? 0;
        if (principal?.id === campanha.id) valorFinal = arredondar2(valorFinal + semVinculo);
      }

      if (valorNumerico(campanha.valorArrecadado) !== valorFinal) {
        await db.campanha.update({
          where: { id: campanha.id },
          data: { valorArrecadado: valorFinal },
        });
      }
    }
  }

  return { totalReceitas, totalDespesas };
}
