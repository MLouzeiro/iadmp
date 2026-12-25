import { Prisma } from '@prisma/client';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { assertPeriodoAberto } from '@/lib/financeiro-periodo';
import { intervaloMes } from '@/lib/financeiro-fechamento';

/**
 * Repasse mensal à sede (Financeiro v2, Sprint 3). A unidade é a ORGANIZAÇÃO (cada igreja):
 * a igreja com `percentualRepasse` configurado repassa à organização marcada como `sede`.
 *
 * - Gerado (ou recalculado, enquanto PENDENTE) ao fechar o mês da igreja.
 * - valor = base × percentual / 100, arredondado a centavos (ROUND_HALF_UP).
 * - A sede não repassa para si mesma.
 * - Pagar cria, na MESMA transação, a SAÍDA na igreja (conta 4.7) e a ENTRADA na sede (conta 3.5);
 *   os dois períodos precisam estar abertos.
 */
export const BASES_REPASSE = ['DIZIMO', 'DIZIMO_OFERTA', 'TOTAL_ENTRADAS'] as const;
export type BaseRepasse = (typeof BASES_REPASSE)[number];

export const CATEGORIA_REPASSE_ENVIADO = 'Repasse à sede';
export const CATEGORIA_REPASSE_RECEBIDO = 'Repasses recebidos';

type Decimalish = Prisma.Decimal | number | string | { toString(): string } | null | undefined;
const dec = (v: Decimalish) => new Prisma.Decimal(v === null || v === undefined ? 0 : v.toString());

export interface RepasseRow {
  id: string;
  organizacaoId: string;
  sedeId: string;
  anoMes: string;
  valor: Decimalish;
  status: string;
}

// Cliente mínimo (transação Prisma ou mock de teste); os tipos reais são mais ricos.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Tx = {
  organizacao: { findUnique: (a: any) => Promise<any>; findFirst: (a: any) => Promise<any> };
  configuracaoFinanceira: { findUnique: (a: any) => Promise<any> };
  eventoFinanceiro: { aggregate: (a: any) => Promise<any>; create: (a: any) => Promise<{ id: string }> };
  repasseSede: {
    findUnique: (a: any) => Promise<any>;
    upsert: (a: any) => Promise<any>;
    updateMany: (a: any) => Promise<{ count: number }>;
  };
  categoriaFinanceira: { findUnique: (a: any) => Promise<any>; create: (a: any) => Promise<{ id: string }> };
  contaContabil: { findFirst: (a: any) => Promise<any> };
  fechamentoMensal: unknown;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export function calcularValorRepasse(base: Decimalish, percentual: Decimalish): Prisma.Decimal {
  return dec(base).mul(dec(percentual)).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

function filtroCategoria(baseTipo: string): Record<string, unknown> {
  if (baseTipo === 'DIZIMO') return { categoria: 'DIZIMO' };
  if (baseTipo === 'DIZIMO_OFERTA') return { categoria: { in: ['DIZIMO', 'OFERTA'] } };
  return {}; // TOTAL_ENTRADAS
}

/** Base do repasse: entradas do mês (regime de caixa), sem contar repasses recebidos. */
export async function calcularBaseRepasse(tx: Pick<Tx, 'eventoFinanceiro'>, organizacaoId: string, anoMes: string, baseTipo: string) {
  const { inicio, fim } = intervaloMes(anoMes);
  const r = await tx.eventoFinanceiro.aggregate({
    where: {
      organizacaoId,
      generoMovimentacao: 'ENTRADA',
      quando: { gte: inicio, lt: fim },
      repasseSede: { is: null },
      ...filtroCategoria(baseTipo),
    },
    _sum: { valor: true },
  });
  return dec(r?._sum?.valor);
}

/**
 * Gera ou recalcula o repasse do mês da igreja. Devolve o repasse, ou `null` com o motivo
 * quando não há repasse (sede, sem percentual, sem sede cadastrada, sem valor).
 * Repasse já PAGO nunca é alterado.
 */
export async function gerarRepasseDoMes(tx: Tx, input: { organizacaoId: string; anoMes: string }) {
  const { organizacaoId, anoMes } = input;
  const org = await tx.organizacao.findUnique({ where: { id: organizacaoId }, select: { id: true, sede: true } });
  if (!org) throw new ErroFinanceiro(404, 'Organização não encontrada');
  if (org.sede) return { repasse: null, motivo: 'A sede não repassa para si mesma' };

  const cfg = await tx.configuracaoFinanceira.findUnique({
    where: { organizacaoId },
    select: { percentualRepasse: true, baseRepasse: true },
  });
  const percentual = dec(cfg?.percentualRepasse);
  if (percentual.lte(0)) return { repasse: null, motivo: 'Percentual de repasse não configurado' };

  const sede = await tx.organizacao.findFirst({
    where: { sede: true, ativo: true, id: { not: organizacaoId } },
    select: { id: true },
  });
  if (!sede) return { repasse: null, motivo: 'Nenhuma organização marcada como sede' };

  const existente = await tx.repasseSede.findUnique({ where: { organizacaoId_anoMes: { organizacaoId, anoMes } } });
  if (existente?.status === 'PAGO') return { repasse: existente, motivo: null };

  const baseTipo = cfg?.baseRepasse || 'DIZIMO';
  const base = await calcularBaseRepasse(tx, organizacaoId, anoMes, baseTipo);
  const valor = calcularValorRepasse(base, percentual);
  if (valor.lte(0) && !existente) return { repasse: null, motivo: 'Sem valor a repassar no mês' };

  const dados = {
    sedeId: sede.id,
    baseTipo,
    base: base.toFixed(2),
    percentual: percentual.toFixed(2),
    valor: valor.toFixed(2),
  };
  const repasse = await tx.repasseSede.upsert({
    where: { organizacaoId_anoMes: { organizacaoId, anoMes } },
    create: { organizacaoId, anoMes, status: 'PENDENTE', ...dados },
    update: dados,
  });
  return { repasse, motivo: null };
}

/** Categoria automática ligada à conta do plano (cria se faltar). */
async function garantirCategoriaRepasse(
  tx: Pick<Tx, 'categoriaFinanceira' | 'contaContabil'>,
  organizacaoId: string,
  nome: string,
  genero: 'ENTRADA' | 'SAIDA',
  codigoConta: string
) {
  const existente = await tx.categoriaFinanceira.findUnique({
    where: { organizacaoId_nome: { organizacaoId, nome } },
    select: { id: true },
  });
  if (existente) return existente.id as string;
  const conta = await tx.contaContabil.findFirst({ where: { organizacaoId, codigo: codigoConta, ativo: true }, select: { id: true } });
  const criada = await tx.categoriaFinanceira.create({
    data: {
      organizacaoId,
      nome,
      genero,
      essencial: genero === 'SAIDA',
      descricao: 'Criada automaticamente pelo repasse à sede',
      contaContabilId: conta?.id ?? null,
    },
    select: { id: true },
  });
  return criada.id;
}

export async function pagarRepasse(
  tx: Tx,
  repasse: RepasseRow,
  input: { userId: string; dataPagamento: Date; comprovante?: string | null; nomeOrigem: string }
) {
  if (repasse.status === 'PAGO') throw new ErroFinanceiro(400, 'Este repasse já foi pago');
  const valor = dec(repasse.valor);
  if (valor.lte(0)) throw new ErroFinanceiro(400, 'Repasse sem valor a pagar');

  const cliente = tx as unknown as Parameters<typeof assertPeriodoAberto>[2];
  await assertPeriodoAberto(repasse.organizacaoId, input.dataPagamento, cliente);
  await assertPeriodoAberto(repasse.sedeId, input.dataPagamento, cliente);

  const catOrigem = await garantirCategoriaRepasse(tx, repasse.organizacaoId, CATEGORIA_REPASSE_ENVIADO, 'SAIDA', '4.7');
  const catSede = await garantirCategoriaRepasse(tx, repasse.sedeId, CATEGORIA_REPASSE_RECEBIDO, 'ENTRADA', '3.5');
  const comprovante = input.comprovante?.trim() || null;

  const saida = await tx.eventoFinanceiro.create({
    data: {
      organizacaoId: repasse.organizacaoId,
      descricao: `Repasse à sede — ${repasse.anoMes}`,
      valor: valor.toFixed(2),
      quando: input.dataPagamento,
      generoMovimentacao: 'SAIDA',
      categoria: 'DESPESA',
      categoriaFinanceiraId: catOrigem,
      comprovante,
    },
  });
  const entrada = await tx.eventoFinanceiro.create({
    data: {
      organizacaoId: repasse.sedeId,
      descricao: `Repasse recebido — ${input.nomeOrigem} (${repasse.anoMes})`,
      valor: valor.toFixed(2),
      quando: input.dataPagamento,
      generoMovimentacao: 'ENTRADA',
      categoria: 'OUTRO',
      categoriaFinanceiraId: catSede,
      comprovante,
    },
  });
  const { count } = await tx.repasseSede.updateMany({
    where: { id: repasse.id, status: 'PENDENTE' },
    data: {
      status: 'PAGO',
      pagoEm: input.dataPagamento,
      pagoPorId: input.userId,
      comprovante,
      lancamentoOrigemId: saida.id,
      lancamentoSedeId: entrada.id,
    },
  });
  if (count !== 1) throw new ErroFinanceiro(409, 'O repasse mudou de situação; atualize a tela');
  return tx.repasseSede.findUnique({ where: { id: repasse.id } });
}

export function serializarRepasse(r: Record<string, unknown>) {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number((v as { toString(): string }).toString()));
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null) ?? null);
  return {
    ...r,
    base: num(r.base),
    percentual: num(r.percentual),
    valor: num(r.valor),
    pagoEm: iso(r.pagoEm),
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}
