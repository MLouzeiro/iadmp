import { Prisma } from '@prisma/client';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { intervaloMes, anoMesAnterior } from '@/lib/financeiro-fechamento';
import { chaveMesFortaleza } from '@/lib/financeiro-saude';

/**
 * Relatórios contábeis (Financeiro v2, Sprint 5) — regime de caixa, ITG 2002 (R1).
 * Unidade: ORGANIZAÇÃO (cada igreja). Somas com Prisma.Decimal; a resposta traz números.
 *
 * - livro-caixa: lançamentos do período em ordem, com saldo acumulado a partir do saldo anterior; traz o fechamento de cada mês.
 * - demonstracao-resultado: receitas e despesas por conta do plano; superávit = receitas − despesas; traz o fechamento de cada mês.
 * - balancete: entradas e saídas por conta no período + movimento do caixa (anterior, entradas, saídas, final); traz o fechamento de cada mês.
 * - prestacao-contas: resumo do mês (fechamento, repasse à sede, despesas pagas, orçamento × realizado).
 */
export const TIPOS_RELATORIO = ['livro-caixa', 'demonstracao-resultado', 'balancete', 'prestacao-contas'] as const;
export type TipoRelatorio = (typeof TIPOS_RELATORIO)[number];

type Decimalish = Prisma.Decimal | number | string | { toString(): string } | null | undefined;
const dec = (v: Decimalish) => new Prisma.Decimal(v === null || v === undefined ? 0 : v.toString());
const num = (d: Prisma.Decimal) => Number(d.toFixed(2));
const SEM_CONTA = { codigo: '—', nome: 'Sem conta contábil (categorize o lançamento)' };
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null) ?? null);

/* eslint-disable @typescript-eslint/no-explicit-any */
export type ClienteRelatorio = {
  eventoFinanceiro: { findMany: (a: any) => Promise<any[]>; aggregate: (a: any) => Promise<any>; groupBy: (a: any) => Promise<any[]> };
  categoriaFinanceira: { findMany: (a: any) => Promise<any[]> };
  fechamentoMensal: { findUnique: (a: any) => Promise<any>; findMany: (a: any) => Promise<any[]> };
  repasseSede: { findMany: (a: any) => Promise<any[]> };
  despesaPendente: { findMany: (a: any) => Promise<any[]> };
  orcamentoCategoria: { findMany: (a: any) => Promise<any[]> };
  user: { findMany: (a: any) => Promise<any[]> };
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface Periodo {
  inicio: string; // AAAA-MM
  fim: string; // AAAA-MM
}

const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export function validarPeriodo(inicio: string | null, fim: string | null): Periodo {
  if (!inicio || !RE_MES.test(inicio)) throw new ErroFinanceiro(400, 'Informe o mês inicial (AAAA-MM)');
  const f = fim || inicio;
  if (!RE_MES.test(f)) throw new ErroFinanceiro(400, 'Mês final deve estar no formato AAAA-MM');
  if (f < inicio) throw new ErroFinanceiro(400, 'O mês final não pode ser anterior ao inicial');
  const [ai, mi] = inicio.split('-').map(Number);
  const [af, mf] = f.split('-').map(Number);
  if ((af - ai) * 12 + (mf - mi) + 1 > 24) throw new ErroFinanceiro(400, 'Período máximo de 24 meses');
  return { inicio, fim: f };
}

/** Meses AAAA-MM do período, em ordem. */
export function mesesDoPeriodo(p: Periodo): string[] {
  const meses: string[] = [];
  let [a, m] = p.inicio.split('-').map(Number);
  for (;;) {
    const chave = `${a}-${String(m).padStart(2, '0')}`;
    meses.push(chave);
    if (chave >= p.fim) return meses;
    m += 1;
    if (m > 12) { m = 1; a += 1; }
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Nome (só o nome) de quem fechou e de quem reabriu cada fechamento. */
async function nomesResponsaveis(c: ClienteRelatorio, fechamentos: any[]) {
  const ids = [...new Set(fechamentos.flatMap((f) => [f?.fechadoPorId, f?.reabertoPorId]).filter((x): x is string => !!x))];
  if (!ids.length) return new Map<string, string>();
  const users = await c.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  return new Map<string, string>(users.map((u: { id: string; name: string }) => [u.id, u.name]));
}

function resumoFechamento(f: any, nomes: Map<string, string>) {
  return {
    status: f.status,
    saldoInicial: num(dec(f.saldoInicial)),
    saldoFinal: num(dec(f.saldoFinal)),
    fechadoEm: iso(f.fechadoEm),
    fechadoPor: (f.fechadoPorId && nomes.get(f.fechadoPorId)) || null,
    reabertoEm: iso(f.reabertoEm),
    reabertoPor: (f.reabertoPorId && nomes.get(f.reabertoPorId)) || null,
    motivoReabertura: f.motivoReabertura ?? null,
  };
}

/** Situação do fechamento de cada mês do período (status null = mês nunca fechado). */
export async function fechamentosDoPeriodo(c: ClienteRelatorio, organizacaoId: string, p: Periodo) {
  const registros = await c.fechamentoMensal.findMany({ where: { organizacaoId, anoMes: { gte: p.inicio, lte: p.fim } } });
  const nomes = await nomesResponsaveis(c, registros);
  const porMes = new Map(registros.map((f) => [f.anoMes, f]));
  return mesesDoPeriodo(p).map((anoMes) => {
    const f = porMes.get(anoMes);
    return f ? { anoMes, ...resumoFechamento(f, nomes) } : { anoMes, status: null };
  });
}
export interface ResumoFechamento {
  ultimoFechado: { anoMes: string; fechadoEm: string | null; fechadoPor: string | null } | null;
  pendentes: { anoMes: string; reaberto: boolean; reabertoEm: string | null; reabertoPor: string | null; motivoReabertura: string | null }[];
}

/**
 * Fechamento recente de uma organização: último mês fechado e meses dos 12 anteriores
 * ao mês corrente que ainda não estão fechados (com movimento ou reabertos).
 * O mês corrente não entra: só pode ser fechado depois que acabar.
 * `comMovimento` (chaves AAAA-MM) evita nova consulta quando quem chama já tem os lançamentos.
 */
export async function resumoFechamentoRecente(
  c: ClienteRelatorio,
  organizacaoId: string,
  mesAtual: string,
  comMovimento?: Set<string>,
): Promise<ResumoFechamento> {
  const fim = anoMesAnterior(mesAtual);
  let inicio = fim;
  for (let i = 0; i < 10; i++) inicio = anoMesAnterior(inicio);
  let movimento = comMovimento;
  if (!movimento) {
    const linhas = await c.eventoFinanceiro.findMany({
      where: { organizacaoId, quando: { gte: intervaloMes(inicio).inicio, lt: intervaloMes(mesAtual).inicio } },
      select: { quando: true },
    });
    movimento = new Set(linhas.map((l) => chaveMesFortaleza(new Date(l.quando))));
  }
  const meses = await fechamentosDoPeriodo(c, organizacaoId, { inicio, fim });
  const fechados = meses.filter((f) => f.status === 'FECHADO') as any[];
  const ultimo = fechados[fechados.length - 1];
  return {
    ultimoFechado: ultimo ? { anoMes: ultimo.anoMes, fechadoEm: ultimo.fechadoEm ?? null, fechadoPor: ultimo.fechadoPor ?? null } : null,
    pendentes: (meses as any[])
      .filter((f) => f.status !== 'FECHADO' && (f.status !== null || movimento!.has(f.anoMes)))
      .map((f) => ({ anoMes: f.anoMes, reaberto: !!f.reabertoEm, reabertoEm: f.reabertoEm ?? null, reabertoPor: f.reabertoPor ?? null, motivoReabertura: f.motivoReabertura ?? null })),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function janela(p: Periodo) {
  return { gte: intervaloMes(p.inicio).inicio, lt: intervaloMes(p.fim).fim };
}

async function saldoAnterior(c: ClienteRelatorio, organizacaoId: string, antes: Date) {
  const [e, s] = await Promise.all([
    c.eventoFinanceiro.aggregate({ where: { organizacaoId, generoMovimentacao: 'ENTRADA', quando: { lt: antes } }, _sum: { valor: true } }),
    c.eventoFinanceiro.aggregate({ where: { organizacaoId, generoMovimentacao: 'SAIDA', quando: { lt: antes } }, _sum: { valor: true } }),
  ]);
  return dec(e?._sum?.valor).minus(dec(s?._sum?.valor));
}

/** Mapa categoriaFinanceiraId → conta contábil (código e nome). */
async function contasPorCategoria(c: ClienteRelatorio, organizacaoId: string) {
  const cats = await c.categoriaFinanceira.findMany({
    where: { organizacaoId },
    select: { id: true, nome: true, contaContabil: { select: { codigo: true, nome: true } } },
  });
  const mapa = new Map<string, { categoria: string; codigo: string; nome: string }>();
  for (const cat of cats) {
    mapa.set(cat.id, {
      categoria: cat.nome,
      codigo: cat.contaContabil?.codigo ?? SEM_CONTA.codigo,
      nome: cat.contaContabil?.nome ?? SEM_CONTA.nome,
    });
  }
  return mapa;
}

export async function livroCaixa(c: ClienteRelatorio, organizacaoId: string, p: Periodo) {
  const w = janela(p);
  const [anterior, lancamentos, contas] = await Promise.all([
    saldoAnterior(c, organizacaoId, w.gte),
    c.eventoFinanceiro.findMany({
      where: { organizacaoId, quando: w },
      select: { id: true, quando: true, descricao: true, valor: true, generoMovimentacao: true, categoria: true, categoriaFinanceiraId: true, fornecedor: true },
      orderBy: [{ quando: 'asc' }, { createdAt: 'asc' }],
    }),
    contasPorCategoria(c, organizacaoId),
  ]);
  let saldo = anterior;
  let entradas = new Prisma.Decimal(0);
  let saidas = new Prisma.Decimal(0);
  const linhas = lancamentos.map((l) => {
    const v = dec(l.valor);
    const entrada = l.generoMovimentacao === 'ENTRADA';
    if (entrada) {
      entradas = entradas.plus(v);
      saldo = saldo.plus(v);
    } else {
      saidas = saidas.plus(v);
      saldo = saldo.minus(v);
    }
    const conta = l.categoriaFinanceiraId ? contas.get(l.categoriaFinanceiraId) : undefined;
    return {
      id: l.id,
      data: l.quando instanceof Date ? l.quando.toISOString() : l.quando,
      descricao: l.descricao,
      fornecedor: l.fornecedor ?? null,
      categoria: conta?.categoria ?? l.categoria,
      conta: conta ? `${conta.codigo} ${conta.nome}` : `${SEM_CONTA.codigo} ${SEM_CONTA.nome}`,
      entrada: entrada ? num(v) : 0,
      saida: entrada ? 0 : num(v),
      saldo: num(saldo),
    };
  });
  return {
    saldoAnterior: num(anterior),
    totalEntradas: num(entradas),
    totalSaidas: num(saidas),
    saldoFinal: num(saldo),
    linhas,
  };
}

/** Entradas e saídas do período agrupadas por conta contábil. */
async function movimentoPorConta(c: ClienteRelatorio, organizacaoId: string, p: Periodo) {
  const [grupos, contas] = await Promise.all([
    c.eventoFinanceiro.groupBy({
      by: ['categoriaFinanceiraId', 'generoMovimentacao'],
      where: { organizacaoId, quando: janela(p) },
      _sum: { valor: true },
    }),
    contasPorCategoria(c, organizacaoId),
  ]);
  const porConta = new Map<string, { codigo: string; nome: string; entradas: Prisma.Decimal; saidas: Prisma.Decimal }>();
  for (const g of grupos) {
    const conta = (g.categoriaFinanceiraId && contas.get(g.categoriaFinanceiraId)) || { codigo: SEM_CONTA.codigo, nome: SEM_CONTA.nome };
    const chave = `${conta.codigo}|${conta.nome}`;
    const atual = porConta.get(chave) ?? { codigo: conta.codigo, nome: conta.nome, entradas: new Prisma.Decimal(0), saidas: new Prisma.Decimal(0) };
    const v = dec(g._sum?.valor);
    if (g.generoMovimentacao === 'ENTRADA') atual.entradas = atual.entradas.plus(v);
    else atual.saidas = atual.saidas.plus(v);
    porConta.set(chave, atual);
  }
  return [...porConta.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
}

export async function demonstracaoResultado(c: ClienteRelatorio, organizacaoId: string, p: Periodo) {
  const contas = await movimentoPorConta(c, organizacaoId, p);
  const receitas = contas.filter((x) => x.entradas.gt(0)).map((x) => ({ codigo: x.codigo, nome: x.nome, valor: num(x.entradas) }));
  const despesas = contas.filter((x) => x.saidas.gt(0)).map((x) => ({ codigo: x.codigo, nome: x.nome, valor: num(x.saidas) }));
  const totalReceitas = contas.reduce((s, x) => s.plus(x.entradas), new Prisma.Decimal(0));
  const totalDespesas = contas.reduce((s, x) => s.plus(x.saidas), new Prisma.Decimal(0));
  const resultado = totalReceitas.minus(totalDespesas);
  return {
    receitas,
    despesas,
    totalReceitas: num(totalReceitas),
    totalDespesas: num(totalDespesas),
    resultado: num(resultado),
    situacao: resultado.gte(0) ? 'SUPERAVIT' : 'DEFICIT',
  };
}

export async function balancete(c: ClienteRelatorio, organizacaoId: string, p: Periodo) {
  const w = janela(p);
  const [contas, anterior] = await Promise.all([movimentoPorConta(c, organizacaoId, p), saldoAnterior(c, organizacaoId, w.gte)]);
  const entradas = contas.reduce((s, x) => s.plus(x.entradas), new Prisma.Decimal(0));
  const saidas = contas.reduce((s, x) => s.plus(x.saidas), new Prisma.Decimal(0));
  return {
    contas: contas.map((x) => ({ codigo: x.codigo, nome: x.nome, entradas: num(x.entradas), saidas: num(x.saidas), saldo: num(x.entradas.minus(x.saidas)) })),
    totais: { entradas: num(entradas), saidas: num(saidas) },
    caixa: { saldoAnterior: num(anterior), entradas: num(entradas), saidas: num(saidas), saldoFinal: num(anterior.plus(entradas).minus(saidas)) },
  };
}

/** Prestação de contas de UM mês (p.inicio). */
export async function prestacaoContas(c: ClienteRelatorio, organizacaoId: string, p: Periodo) {
  const anoMes = p.inicio;
  const mes = { inicio: anoMes, fim: anoMes };
  const { inicio, fim } = intervaloMes(anoMes);
  const [caixa, resultado, fechamento, repasses, despesasPagas, orcamentos, realizadoPorCategoria, cats] = await Promise.all([
    balancete(c, organizacaoId, mes),
    demonstracaoResultado(c, organizacaoId, mes),
    c.fechamentoMensal.findUnique({ where: { organizacaoId_anoMes: { organizacaoId, anoMes } } }),
    c.repasseSede.findMany({ where: { OR: [{ organizacaoId }, { sedeId: organizacaoId }], anoMes }, include: { organizacao: { select: { nome: true } } } }),
    c.despesaPendente.findMany({
      where: { organizacaoId, status: 'PAGA', dataPagamento: { gte: inicio, lt: fim } },
      select: { id: true, descricao: true, valor: true, dataPagamento: true, aprovadorId: true, fornecedor: true },
      orderBy: { dataPagamento: 'asc' },
    }),
    c.orcamentoCategoria.findMany({ where: { organizacaoId, anoMes }, select: { categoriaFinanceiraId: true, valorPrevisto: true } }),
    c.eventoFinanceiro.groupBy({
      by: ['categoriaFinanceiraId'],
      where: { organizacaoId, quando: { gte: inicio, lt: fim }, categoriaFinanceiraId: { not: null } },
      _sum: { valor: true },
    }),
    c.categoriaFinanceira.findMany({ where: { organizacaoId }, select: { id: true, nome: true } }),
  ]);

  const responsaveis = fechamento ? await nomesResponsaveis(c, [fechamento]) : new Map<string, string>();

  const nomes = new Map(cats.map((x: { id: string; nome: string }) => [x.id, x.nome]));
  const previsto = new Map<string, Prisma.Decimal>();
  for (const o of orcamentos) previsto.set(o.categoriaFinanceiraId, (previsto.get(o.categoriaFinanceiraId) ?? new Prisma.Decimal(0)).plus(dec(o.valorPrevisto)));
  const realizado = new Map<string, Prisma.Decimal>(realizadoPorCategoria.map((g) => [g.categoriaFinanceiraId, dec(g._sum?.valor)]));
  const orcamentoXRealizado = [...previsto.entries()].map(([catId, prev]) => {
    const real = realizado.get(catId) ?? new Prisma.Decimal(0);
    return {
      categoria: nomes.get(catId) ?? catId,
      previsto: num(prev),
      realizado: num(real),
      diferenca: num(prev.minus(real)),
      percentual: prev.gt(0) ? Number(real.div(prev).mul(100).toFixed(1)) : null,
    };
  });

  return {
    anoMes,
    fechamento: fechamento ? resumoFechamento(fechamento, responsaveis) : null,
    caixa: caixa.caixa,
    resultado: { totalReceitas: resultado.totalReceitas, totalDespesas: resultado.totalDespesas, resultado: resultado.resultado, situacao: resultado.situacao },
    repasses: repasses.map((r) => ({
      sentido: r.organizacaoId === organizacaoId ? 'ENVIADO' : 'RECEBIDO',
      igreja: r.organizacao?.nome ?? null,
      valor: num(dec(r.valor)),
      status: r.status,
    })),
    despesasPagas: despesasPagas.map((d) => ({
      descricao: d.descricao,
      fornecedor: d.fornecedor ?? null,
      valor: num(dec(d.valor)),
      dataPagamento: d.dataPagamento instanceof Date ? d.dataPagamento.toISOString() : d.dataPagamento,
      aprovada: !!d.aprovadorId,
    })),
    orcamentoXRealizado,
  };
}

export async function gerarRelatorio(c: ClienteRelatorio, tipo: TipoRelatorio, organizacaoId: string, p: Periodo) {
  if (tipo === 'livro-caixa') {
    const [livro, fechamentos] = await Promise.all([livroCaixa(c, organizacaoId, p), fechamentosDoPeriodo(c, organizacaoId, p)]);
    return { ...livro, fechamentos };
  }
  if (tipo === 'demonstracao-resultado') {
    const [dre, fechamentos] = await Promise.all([demonstracaoResultado(c, organizacaoId, p), fechamentosDoPeriodo(c, organizacaoId, p)]);
    return { ...dre, fechamentos };
  }
  if (tipo === 'balancete') {
    const [bal, fechamentos] = await Promise.all([balancete(c, organizacaoId, p), fechamentosDoPeriodo(c, organizacaoId, p)]);
    return { ...bal, fechamentos };
  }
  return prestacaoContas(c, organizacaoId, p);
}
