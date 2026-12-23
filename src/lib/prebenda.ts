import { Prisma } from '@prisma/client';
import { calcularPrebenda, type FaixaIrrf, type RedutorIrrf, type ResultadoCalculo, type TabelaCalculo } from '@/lib/irrf';
import { periodoFechado, MENSAGEM_PERIODO_FECHADO, anoMesDe } from '@/lib/financeiro-periodo';
import { intervaloMes } from '@/lib/financeiro-fechamento';
import { mascararCpf, formatarCpf } from '@/lib/cpf';

/**
 * Prebenda pastoral (Sprint 4B), regime de caixa:
 * - no pagamento sai o LÍQUIDO (categoria "Prebenda pastoral", conta 4.3);
 * - as retenções (IRRF/INSS) ficam como obrigação a recolher (conta 2.2, saldo derivado);
 * - no recolhimento (DARF) sai o valor retido (categoria "Retenções sobre prebenda", conta 4.3).
 * Assim a despesa total de prebenda no caixa é o bruto, e nada sai do caixa antes de sair de verdade.
 */

export class PrebendaError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'PrebendaError';
  }
}

export const CATEGORIA_PREBENDA = 'Prebenda pastoral';
export const CATEGORIA_RETENCOES = 'Retenções sobre prebenda (IRRF/INSS)';
export const AVISO_CONTADOR =
  'Cálculo automático com a tabela fiscal cadastrada. Confira com o contador antes de pagar e declarar.';

type Tx = Prisma.TransactionClient;
type TabelaRow = Prisma.TabelaFiscalGetPayload<object>;
type PagamentoRow = Prisma.PagamentoPrebendaGetPayload<object>;
type BeneficiarioRow = Prisma.BeneficiarioGetPayload<object>;

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v.toString()));
const iso = (v: Date | null | undefined) => (v ? v.toISOString() : null);

export function tabelaParaCalculo(t: TabelaRow): TabelaCalculo {
  return {
    faixasIrrf: t.faixasIrrf as unknown as FaixaIrrf[],
    deducaoDependente: t.deducaoDependente,
    descontoSimplificado: t.descontoSimplificado,
    redutor: (t.redutor as unknown as RedutorIrrf | null) ?? null,
    minimoRetencao: t.minimoRetencao,
    inssAliquota: t.inssAliquota,
    inssTeto: t.inssTeto,
  };
}

/** Ano-calendário do pagamento (fato gerador do IRRF), no fuso de Fortaleza. */
export function anoDoPagamento(data: Date): number {
  return Number(anoMesDe(data).slice(0, 4));
}

export async function carregarTabela(client: Pick<Tx, 'tabelaFiscal'>, ano: number): Promise<TabelaRow> {
  const tabela = await client.tabelaFiscal.findUnique({ where: { ano } });
  if (!tabela) throw new PrebendaError(400, `Cadastre a tabela fiscal de ${ano} antes de calcular a prebenda`);
  return tabela;
}

export async function simular(
  client: Pick<Tx, 'tabelaFiscal'>,
  entrada: { valorBruto: number; dependentes: number; reterInss: boolean; dataPagamento: Date }
): Promise<{ calculo: ResultadoCalculo; tabelaAno: number; tabelaConferida: boolean; aviso: string }> {
  const ano = anoDoPagamento(entrada.dataPagamento);
  const tabela = await carregarTabela(client, ano);
  const calculo = calcularPrebenda(
    { bruto: entrada.valorBruto, dependentes: entrada.dependentes, reterInss: entrada.reterInss },
    tabelaParaCalculo(tabela)
  );
  return { calculo, tabelaAno: ano, tabelaConferida: tabela.conferida, aviso: AVISO_CONTADOR };
}

/** Categoria de saída ligada à conta 4.3 do plano da organização (cria se faltar). */
export async function garantirCategoria(tx: Tx, organizacaoId: string, nome: string): Promise<string> {
  const existente = await tx.categoriaFinanceira.findUnique({
    where: { organizacaoId_nome: { organizacaoId, nome } },
    select: { id: true },
  });
  if (existente) return existente.id;
  const conta = await tx.contaContabil.findFirst({
    where: { organizacaoId, codigo: '4.3', ativo: true },
    select: { id: true },
  });
  const criada = await tx.categoriaFinanceira.create({
    data: {
      organizacaoId,
      nome,
      genero: 'SAIDA',
      essencial: true,
      descricao: 'Criada automaticamente pela prebenda',
      contaContabilId: conta?.id ?? null,
    },
    select: { id: true },
  });
  return criada.id;
}

async function exigirPeriodoAberto(tx: Tx, organizacaoId: string, data: Date) {
  if (await periodoFechado(organizacaoId, data, tx)) throw new PrebendaError(400, MENSAGEM_PERIODO_FECHADO);
}

export async function registrarPagamento(
  tx: Tx,
  input: {
    organizacaoId: string;
    beneficiario: BeneficiarioRow;
    competencia: string;
    dataPagamento: Date;
    valorBruto: number;
    dependentes?: number;
    observacoes?: string | null;
    userId: string;
  }
) {
  const { organizacaoId, beneficiario } = input;
  if (!beneficiario.ativo) throw new PrebendaError(400, 'Beneficiário inativo');
  await exigirPeriodoAberto(tx, organizacaoId, input.dataPagamento);

  const duplicado = await tx.pagamentoPrebenda.findFirst({
    where: { beneficiarioId: beneficiario.id, competencia: input.competencia, status: { not: 'CANCELADO' } },
    select: { id: true },
  });
  if (duplicado) throw new PrebendaError(400, 'Já existe pagamento desta competência para o beneficiário');

  const dependentes = input.dependentes ?? beneficiario.dependentes;
  const { calculo, tabelaAno, tabelaConferida } = await simular(tx, {
    valorBruto: input.valorBruto,
    dependentes,
    reterInss: beneficiario.reterInss,
    dataPagamento: input.dataPagamento,
  });

  const categoriaId = await garantirCategoria(tx, organizacaoId, CATEGORIA_PREBENDA);
  const lancamento = await tx.eventoFinanceiro.create({
    data: {
      organizacaoId,
      descricao: `Prebenda ${input.competencia} — ${beneficiario.nome} (líquido)`,
      valor: calculo.liquido,
      quando: input.dataPagamento,
      generoMovimentacao: 'SAIDA',
      categoria: 'DESPESA',
      categoriaFinanceiraId: categoriaId,
      fornecedor: beneficiario.nome,
      observacoes: `Bruto R$ ${calculo.bruto} · INSS R$ ${calculo.inss} · IRRF R$ ${calculo.irrf} (a recolher)`,
    },
  });

  try {
    const pagamento = await tx.pagamentoPrebenda.create({
      data: {
        organizacaoId,
        beneficiarioId: beneficiario.id,
        competencia: input.competencia,
        dataPagamento: input.dataPagamento,
        tabelaAno,
        valorBruto: calculo.bruto,
        inss: calculo.inss,
        dependentes,
        deducaoDependentes: calculo.deducaoDependentes,
        descontoSimplificado: calculo.descontoSimplificado,
        baseCalculo: calculo.baseCalculo,
        aliquota: calculo.aliquota,
        irrfTabela: calculo.irrfTabela,
        redutor: calculo.redutor,
        irrf: calculo.irrf,
        liquido: calculo.liquido,
        status: 'PAGO',
        lancamentoId: lancamento.id,
        observacoes: input.observacoes || null,
        createdById: input.userId,
      },
    });
    return { pagamento, calculo, tabelaConferida };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new PrebendaError(400, 'Já existe pagamento desta competência para o beneficiário');
    }
    throw e;
  }
}

/** Recolhe (DARF) as retenções de todos os pagamentos feitos no mês e ainda não recolhidos. */
export async function registrarRecolhimento(
  tx: Tx,
  input: { organizacaoId: string; mesPagamento: string; dataRecolhimento: Date }
) {
  await exigirPeriodoAberto(tx, input.organizacaoId, input.dataRecolhimento);
  const { inicio, fim } = intervaloMes(input.mesPagamento);
  const pendentes = await tx.pagamentoPrebenda.findMany({
    where: {
      organizacaoId: input.organizacaoId,
      status: 'PAGO',
      dataPagamento: { gte: inicio, lt: fim },
    },
  });
  if (!pendentes.length) throw new PrebendaError(400, 'Não há retenções pendentes de recolhimento neste mês');
  if (input.dataRecolhimento < pendentes.reduce((m, p) => (p.dataPagamento > m ? p.dataPagamento : m), pendentes[0].dataPagamento)) {
    throw new PrebendaError(400, 'A data do recolhimento não pode ser anterior ao pagamento da prebenda');
  }

  const total = pendentes.reduce((s, p) => s.add(p.irrf).add(p.inss), new Prisma.Decimal(0));
  let lancamentoId: string | null = null;
  if (total.gt(0)) {
    const categoriaId = await garantirCategoria(tx, input.organizacaoId, CATEGORIA_RETENCOES);
    const lancamento = await tx.eventoFinanceiro.create({
      data: {
        organizacaoId: input.organizacaoId,
        descricao: `Recolhimento IRRF/INSS da prebenda — pagamentos de ${input.mesPagamento} (DARF)`,
        valor: total.toFixed(2),
        quando: input.dataRecolhimento,
        generoMovimentacao: 'SAIDA',
        categoria: 'DESPESA',
        categoriaFinanceiraId: categoriaId,
        fornecedor: 'Receita Federal',
      },
    });
    lancamentoId = lancamento.id;
  }
  // status:'PAGO' no where evita DARF em duplicidade (dois cliques ou requisições simultâneas).
  const { count } = await tx.pagamentoPrebenda.updateMany({
    where: { id: { in: pendentes.map((p) => p.id) }, status: 'PAGO' },
    data: { status: 'RECOLHIDO', recolhidoEm: input.dataRecolhimento, recolhimentoLancamentoId: lancamentoId },
  });
  if (count !== pendentes.length) {
    throw new PrebendaError(409, 'Estes pagamentos acabaram de ser recolhidos por outra operação; atualize a tela');
  }
  return { quantidade: pendentes.length, total: total.toFixed(2), lancamentoId };
}

/**
 * Cancela (logicamente) um pagamento ainda não recolhido, em período aberto.
 * O PagamentoPrebenda fica como CANCELADO, com usuário, data e motivo (trilha para o contador);
 * o lançamento do líquido sai do caixa, como na exclusão comum de lançamentos.
 */
export async function cancelarPagamento(
  tx: Tx,
  pagamento: PagamentoRow,
  opts: { userId: string; motivo?: string | null }
) {
  if (pagamento.status === 'CANCELADO') throw new PrebendaError(400, 'Este pagamento já foi cancelado');
  if (pagamento.status === 'RECOLHIDO') {
    throw new PrebendaError(400, 'As retenções deste pagamento já foram recolhidas; ele não pode ser cancelado');
  }
  await exigirPeriodoAberto(tx, pagamento.organizacaoId, pagamento.dataPagamento);
  const { count } = await tx.pagamentoPrebenda.updateMany({
    where: { id: pagamento.id, status: 'PAGO' },
    data: {
      status: 'CANCELADO',
      lancamentoId: null,
      canceladoEm: new Date(),
      canceladoPorId: opts.userId,
      motivoCancelamento: opts.motivo || null,
    },
  });
  if (count !== 1) throw new PrebendaError(409, 'O pagamento mudou de situação; atualize a tela');
  if (pagamento.lancamentoId) await tx.eventoFinanceiro.delete({ where: { id: pagamento.lancamentoId } });
}

export function serializarBeneficiario(b: BeneficiarioRow, opts?: { cpfCompleto?: boolean }) {
  return {
    id: b.id,
    organizacaoId: b.organizacaoId,
    nome: b.nome,
    cpf: opts?.cpfCompleto ? formatarCpf(b.cpf) : mascararCpf(b.cpf),
    tipo: b.tipo,
    dependentes: b.dependentes,
    reterInss: b.reterInss,
    valorPadrao: num(b.valorPadrao),
    ativo: b.ativo,
    createdAt: iso(b.createdAt),
    updatedAt: iso(b.updatedAt),
  };
}

export function serializarPagamento(p: PagamentoRow & { beneficiario?: BeneficiarioRow | null }) {
  return {
    id: p.id,
    organizacaoId: p.organizacaoId,
    beneficiarioId: p.beneficiarioId,
    beneficiario: p.beneficiario ? { id: p.beneficiario.id, nome: p.beneficiario.nome, cpf: mascararCpf(p.beneficiario.cpf) } : undefined,
    competencia: p.competencia,
    dataPagamento: iso(p.dataPagamento),
    tabelaAno: p.tabelaAno,
    valorBruto: num(p.valorBruto),
    inss: num(p.inss),
    dependentes: p.dependentes,
    deducaoDependentes: num(p.deducaoDependentes),
    descontoSimplificado: p.descontoSimplificado,
    baseCalculo: num(p.baseCalculo),
    aliquota: num(p.aliquota),
    irrfTabela: num(p.irrfTabela),
    redutor: num(p.redutor),
    irrf: num(p.irrf),
    liquido: num(p.liquido),
    status: p.status,
    lancamentoId: p.lancamentoId,
    recolhimentoLancamentoId: p.recolhimentoLancamentoId,
    recolhidoEm: iso(p.recolhidoEm),
    canceladoEm: iso(p.canceladoEm),
    motivoCancelamento: p.motivoCancelamento,
    observacoes: p.observacoes,
    createdAt: iso(p.createdAt),
  };
}

export function serializarTabela(t: TabelaRow) {
  return {
    id: t.id,
    ano: t.ano,
    faixasIrrf: t.faixasIrrf,
    deducaoDependente: num(t.deducaoDependente),
    descontoSimplificado: num(t.descontoSimplificado),
    redutor: t.redutor,
    minimoRetencao: num(t.minimoRetencao),
    inssAliquota: num(t.inssAliquota),
    inssTeto: num(t.inssTeto),
    prazos: t.prazos,
    conferida: t.conferida,
    conferidaPorId: t.conferidaPorId,
    conferidaEm: iso(t.conferidaEm),
    observacoes: t.observacoes,
    updatedAt: iso(t.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Informe de rendimentos e obrigações
// ---------------------------------------------------------------------------

type ClienteLeitura = Pick<Tx, 'pagamentoPrebenda' | 'beneficiario' | 'organizacao' | 'configuracaoFinanceira' | 'tabelaFiscal'>;

function intervaloAno(ano: number) {
  return { inicio: intervaloMes(`${ano}-01`).inicio, fim: intervaloMes(`${ano + 1}-01`).inicio };
}

/** Informe anual: rendimentos pagos no ano-calendário (regime de caixa), por mês de pagamento. */
export async function montarInforme(client: ClienteLeitura, beneficiario: BeneficiarioRow, ano: number) {
  const { inicio, fim } = intervaloAno(ano);
  const [pagamentos, organizacao, config] = await Promise.all([
    client.pagamentoPrebenda.findMany({
      where: { beneficiarioId: beneficiario.id, status: { not: 'CANCELADO' }, dataPagamento: { gte: inicio, lt: fim } },
      orderBy: { dataPagamento: 'asc' },
    }),
    client.organizacao.findUnique({ where: { id: beneficiario.organizacaoId }, select: { id: true, nome: true } }),
    client.configuracaoFinanceira.findUnique({ where: { organizacaoId: beneficiario.organizacaoId }, select: { cnpj: true } }),
  ]);

  const zero = () => new Prisma.Decimal(0);
  const meses = Array.from({ length: 12 }, (_, i) => ({
    mes: `${ano}-${String(i + 1).padStart(2, '0')}`,
    rendimentos: zero(),
    inss: zero(),
    irrf: zero(),
    pagamentos: 0,
  }));
  for (const p of pagamentos) {
    const m = meses[Number(anoMesDe(p.dataPagamento).slice(5, 7)) - 1];
    m.rendimentos = m.rendimentos.add(p.valorBruto);
    m.inss = m.inss.add(p.inss);
    m.irrf = m.irrf.add(p.irrf);
    m.pagamentos += 1;
  }
  const total = meses.reduce(
    (t, m) => ({ rendimentos: t.rendimentos.add(m.rendimentos), inss: t.inss.add(m.inss), irrf: t.irrf.add(m.irrf) }),
    { rendimentos: zero(), inss: zero(), irrf: zero() }
  );
  const cnpj = config?.cnpj || null;
  return {
    ano,
    fontePagadora: {
      nome: organizacao?.nome ?? '',
      cnpj: cnpj ? cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : null,
    },
    beneficiario: { id: beneficiario.id, nome: beneficiario.nome, cpf: formatarCpf(beneficiario.cpf), tipo: beneficiario.tipo },
    meses: meses.map((m) => ({
      mes: m.mes,
      rendimentos: Number(m.rendimentos.toFixed(2)),
      inss: Number(m.inss.toFixed(2)),
      irrf: Number(m.irrf.toFixed(2)),
      pagamentos: m.pagamentos,
    })),
    totais: {
      rendimentos: Number(total.rendimentos.toFixed(2)),
      inss: Number(total.inss.toFixed(2)),
      irrf: Number(total.irrf.toFixed(2)),
    },
    alertas: cnpj
      ? []
      : ['CNPJ da fonte pagadora não cadastrado: preencha em Financeiro › Configuração antes de entregar o informe.'],
    observacoes: [
      'Contribuição previdenciária oficial: só o INSS efetivamente retido pela igreja. O recolhimento próprio do beneficiário como contribuinte individual não aparece aqui.',
      'Este informe não trata 13º (tributação exclusiva) nem pensão alimentícia.',
    ],
    emitidoEm: new Date().toISOString(),
    aviso: AVISO_CONTADOR,
  };
}

export interface Prazos {
  darfDia: number;
  reinfDia: number;
  dctfwebDia: number;
  informeMes: number;
  informeDia: number;
  ecfMes: number;
  ecfDia: number;
}

/** Data de vencimento (meio-dia de Fortaleza), limitando o dia ao último dia do mês. */
function vencimento(ano: number, mes: number, dia: number): Date {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes - 1, Math.min(dia, ultimo), 15));
}

function mesSeguinte(ano: number, mes: number) {
  return mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 };
}

export type SituacaoObrigacao = 'RECOLHIDO' | 'PENDENTE' | 'ATRASADO' | 'A_VENCER' | 'CONFERIR' | 'DISPENSADO';

export interface Obrigacao {
  tipo: 'DARF_IRRF' | 'DARF_INSS' | 'EFD_REINF' | 'DCTFWEB' | 'INFORME' | 'ECF';
  titulo: string;
  referencia: string;
  vencimento: string;
  valor: number | null;
  situacao: SituacaoObrigacao;
  observacao?: string;
}

/**
 * Calendário do ano: por mês com prebenda paga, DARF do IRRF (código 0588) e do INSS retido,
 * EFD-Reinf R-4010 e DCTFWeb; mais o informe de rendimentos e a ECF do ano seguinte.
 * O sistema não transmite nada: declarações vencidas aparecem como "CONFERIR" com o contador.
 */
export async function montarObrigacoes(client: ClienteLeitura, organizacaoId: string, ano: number, hoje = new Date()) {
  const tabela = await client.tabelaFiscal.findUnique({ where: { ano } });
  if (!tabela) throw new PrebendaError(400, `Cadastre a tabela fiscal de ${ano} para ver os prazos`);
  const prazos = tabela.prazos as unknown as Prazos;
  const { inicio, fim } = intervaloAno(ano);
  const pagamentos = await client.pagamentoPrebenda.findMany({
    where: { organizacaoId, status: { not: 'CANCELADO' }, dataPagamento: { gte: inicio, lt: fim } },
    select: { dataPagamento: true, irrf: true, inss: true, status: true },
  });

  const porMes = new Map<number, { irrf: Prisma.Decimal; inss: Prisma.Decimal; pendente: boolean }>();
  for (const p of pagamentos) {
    const mes = Number(anoMesDe(p.dataPagamento).slice(5, 7));
    const atual = porMes.get(mes) ?? { irrf: new Prisma.Decimal(0), inss: new Prisma.Decimal(0), pendente: false };
    atual.irrf = atual.irrf.add(p.irrf);
    atual.inss = atual.inss.add(p.inss);
    atual.pendente = atual.pendente || p.status !== 'RECOLHIDO';
    porMes.set(mes, atual);
  }

  const situacaoDarf = (valor: Prisma.Decimal, pendente: boolean, venc: Date): SituacaoObrigacao => {
    if (valor.isZero()) return 'DISPENSADO';
    if (!pendente) return 'RECOLHIDO';
    return hoje > venc ? 'ATRASADO' : 'PENDENTE';
  };
  const situacaoDeclaracao = (venc: Date): SituacaoObrigacao => (hoje > venc ? 'CONFERIR' : 'A_VENCER');

  const itens: Obrigacao[] = [];
  for (const [mes, v] of [...porMes.entries()].sort((a, b) => a[0] - b[0])) {
    const ref = `${ano}-${String(mes).padStart(2, '0')}`;
    const seg = mesSeguinte(ano, mes);
    const vDarf = vencimento(seg.ano, seg.mes, prazos.darfDia);
    itens.push({
      tipo: 'DARF_IRRF',
      titulo: 'DARF do IRRF retido (código 0588)',
      referencia: ref,
      vencimento: vDarf.toISOString(),
      valor: Number(v.irrf.toFixed(2)),
      situacao: situacaoDarf(v.irrf, v.pendente, vDarf),
    });
    if (v.inss.gt(0)) {
      itens.push({
        tipo: 'DARF_INSS',
        titulo: 'DARF do INSS retido (via DCTFWeb)',
        referencia: ref,
        vencimento: vDarf.toISOString(),
        valor: Number(v.inss.toFixed(2)),
        situacao: situacaoDarf(v.inss, v.pendente, vDarf),
      });
    }
    const vReinf = vencimento(seg.ano, seg.mes, prazos.reinfDia);
    itens.push({
      tipo: 'EFD_REINF',
      titulo: 'EFD-Reinf R-4010 (rendimentos pagos a pessoa física)',
      referencia: ref,
      vencimento: vReinf.toISOString(),
      valor: null,
      situacao: situacaoDeclaracao(vReinf),
      observacao: 'Transmitida pelo contador',
    });
    const vDctf = vencimento(seg.ano, seg.mes, prazos.dctfwebDia);
    itens.push({
      tipo: 'DCTFWEB',
      titulo: 'DCTFWeb',
      referencia: ref,
      vencimento: vDctf.toISOString(),
      valor: null,
      situacao: situacaoDeclaracao(vDctf),
      observacao: 'Transmitida pelo contador',
    });
  }

  if (pagamentos.length) {
    const vInforme = vencimento(ano + 1, prazos.informeMes, prazos.informeDia);
    itens.push({
      tipo: 'INFORME',
      titulo: 'Entrega do Informe de Rendimentos ao beneficiário',
      referencia: String(ano),
      vencimento: vInforme.toISOString(),
      valor: null,
      situacao: situacaoDeclaracao(vInforme),
    });
  }
  const vEcf = vencimento(ano + 1, prazos.ecfMes, prazos.ecfDia);
  itens.push({
    tipo: 'ECF',
    titulo: 'ECF (entidade imune/isenta)',
    referencia: String(ano),
    vencimento: vEcf.toISOString(),
    valor: null,
    situacao: situacaoDeclaracao(vEcf),
    observacao: 'Transmitida pelo contador',
  });

  itens.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  return {
    ano,
    tabelaConferida: tabela.conferida,
    itens,
    aviso: 'Prazos configurados na tabela fiscal; dias não úteis podem antecipar ou prorrogar o vencimento. Confira com o contador.',
  };
}
