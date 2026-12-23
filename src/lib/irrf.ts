import { Prisma } from '@prisma/client';

/**
 * Cálculo de INSS e IRRF sobre prebenda/rendimento do trabalho sem vínculo.
 * Funções puras: os valores vêm sempre da TabelaFiscal do ano (cadastrada e
 * conferida pelo contador). Nada de alíquota ou faixa fixa aqui.
 */

type Num = Prisma.Decimal.Value;
const D = (v: Num) => new Prisma.Decimal(v);
const centavos = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const max0 = (v: Prisma.Decimal) => (v.isNegative() ? D(0) : v);

export interface FaixaIrrf {
  /** Limite superior da base; null na última faixa. */
  ate: number | null;
  /** Percentual (7.5 = 7,5%). */
  aliquota: number;
  /** Parcela a deduzir. */
  deducao: number;
}

/** Redução mensal sobre o imposto (regra vigente a partir de 2026; conferir com o contador). */
export interface RedutorIrrf {
  /** Rendimento até este valor: redução até `reducaoMaxima` (zera o imposto). */
  ate: number;
  reducaoMaxima: number;
  /** Rendimento entre `ate` e `ateParcial`: redução = constante − fator × rendimento. */
  ateParcial: number;
  constante: number;
  fator: number;
}

export interface TabelaCalculo {
  faixasIrrf: FaixaIrrf[];
  deducaoDependente: Num;
  descontoSimplificado: Num;
  redutor?: RedutorIrrf | null;
  minimoRetencao?: Num;
  inssAliquota: Num;
  inssTeto: Num;
}

export interface EntradaCalculo {
  bruto: Num;
  dependentes?: number;
  reterInss?: boolean;
}

export interface ResultadoCalculo {
  bruto: string;
  inss: string;
  deducaoDependentes: string;
  deducoesLegais: string;
  descontoSimplificado: boolean;
  deducaoAplicada: string;
  baseCalculo: string;
  aliquota: string;
  irrfTabela: string;
  redutor: string;
  irrf: string;
  liquido: string;
}

/** Garante faixas em ordem crescente, com a última aberta (ate = null). */
export function validarFaixas(faixas: FaixaIrrf[]): string | null {
  if (!faixas.length) return 'Informe ao menos uma faixa';
  for (let i = 0; i < faixas.length; i++) {
    const f = faixas[i];
    const ultima = i === faixas.length - 1;
    if (ultima && f.ate !== null) return 'A última faixa deve ficar sem limite (ate = null)';
    if (!ultima && (f.ate === null || (i > 0 && f.ate <= (faixas[i - 1].ate as number)))) {
      return 'Faixas devem estar em ordem crescente de limite';
    }
    if (f.aliquota < 0 || f.aliquota > 100 || f.deducao < 0) return 'Alíquota ou dedução inválida';
  }
  return null;
}

/** INSS retido do contribuinte individual: alíquota sobre o bruto, limitado ao teto. */
export function calcularInss(bruto: Num, tabela: Pick<TabelaCalculo, 'inssAliquota' | 'inssTeto'>): Prisma.Decimal {
  const base = Prisma.Decimal.min(D(bruto), D(tabela.inssTeto));
  return centavos(max0(base).mul(D(tabela.inssAliquota)).div(100));
}

function faixaDa(base: Prisma.Decimal, faixas: FaixaIrrf[]): FaixaIrrf {
  return faixas.find((f) => f.ate === null || base.lte(f.ate)) ?? faixas[faixas.length - 1];
}

function reducao(bruto: Prisma.Decimal, imposto: Prisma.Decimal, redutor?: RedutorIrrf | null): Prisma.Decimal {
  if (!redutor || imposto.isZero()) return D(0);
  let valor = D(0);
  if (bruto.lte(redutor.ate)) valor = D(redutor.reducaoMaxima);
  else if (bruto.lte(redutor.ateParcial)) valor = max0(D(redutor.constante).sub(D(redutor.fator).mul(bruto)));
  return centavos(Prisma.Decimal.min(valor, imposto));
}

/**
 * Bruto → INSS → deduções (legais ou desconto simplificado, o que for maior)
 * → base → imposto da faixa → redutor → IRRF (dispensado se ≤ mínimo) → líquido.
 */
export function calcularPrebenda(entrada: EntradaCalculo, tabela: TabelaCalculo): ResultadoCalculo {
  const bruto = centavos(D(entrada.bruto));
  if (bruto.isNegative()) throw new Error('Valor bruto não pode ser negativo');
  const dependentes = Math.max(0, Math.trunc(entrada.dependentes ?? 0));

  const inss = entrada.reterInss ? calcularInss(bruto, tabela) : D(0);
  const deducaoDependentes = centavos(D(tabela.deducaoDependente).mul(dependentes));
  const deducoesLegais = inss.add(deducaoDependentes);
  const simplificado = D(tabela.descontoSimplificado);
  const usaSimplificado = simplificado.gt(deducoesLegais);
  const deducaoAplicada = usaSimplificado ? simplificado : deducoesLegais;

  const base = centavos(max0(bruto.sub(deducaoAplicada)));
  const faixa = faixaDa(base, tabela.faixasIrrf);
  const irrfTabela = centavos(max0(base.mul(faixa.aliquota).div(100).sub(faixa.deducao)));
  const redutor = reducao(bruto, irrfTabela, tabela.redutor);
  let irrf = irrfTabela.sub(redutor);
  if (irrf.lte(D(tabela.minimoRetencao ?? 0))) irrf = D(0);

  return {
    bruto: bruto.toFixed(2),
    inss: inss.toFixed(2),
    deducaoDependentes: deducaoDependentes.toFixed(2),
    deducoesLegais: deducoesLegais.toFixed(2),
    descontoSimplificado: usaSimplificado,
    deducaoAplicada: deducaoAplicada.toFixed(2),
    baseCalculo: base.toFixed(2),
    aliquota: D(faixa.aliquota).toFixed(2),
    irrfTabela: irrfTabela.toFixed(2),
    redutor: redutor.toFixed(2),
    irrf: irrf.toFixed(2),
    liquido: bruto.sub(inss).sub(irrf).toFixed(2),
  };
}
