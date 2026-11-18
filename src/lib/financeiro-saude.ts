/**
 * Saúde financeira — cálculos puros sobre o livro-razão (EventoFinanceiro).
 *
 * Regras:
 * - Regime de caixa: totais vêm de entradas/saídas já agregadas, nunca de
 *   Pagamento ou Inscricao.valorPago.
 * - Nada aqui acessa banco: a rota monta a entrada, esta lib calcula.
 * - Previsões são sempre marcadas como "estimado".
 * - Datas de competência seguem o calendário civil de America/Fortaleza.
 */

export interface PontoMensal {
  /** YYYY-MM */
  mes: string;
  entradas: number;
  saidas: number;
}

export interface DespesaPendenteResumo {
  valor: number;
  vencimento: string | Date;
  status?: string | null;
}

export interface ConcentracaoReceita {
  maiorEvento: number;
  totalEventos: number;
  eventos: number;
}

export interface EntradaSaudeFinanceira {
  /** Totais do período corrente (mês atual). */
  entradas: number;
  saidas: number;
  /** Mesmo período do mês anterior, para variação. */
  entradasAnterior?: number | null;
  saidasAnterior?: number | null;
  /** Série mensal em ordem crescente, podendo incluir o mês corrente. */
  serieMensal: PontoMensal[];
  /** Instante de referência; nunca usar Date.now dentro dos cálculos. */
  hoje: Date;
  /** Compromissos recorrentes configurados manualmente (R$/mês). */
  despesaFixaMensal: number;
  reservaAtual: number;
  reservaMetaMeses: number;
  despesasPendentes?: DespesaPendenteResumo[] | null;
  concentracaoReceita?: ConcentracaoReceita | null;
  /** Saldo acumulado de todo o histórico (caixa). Se ausente, usa o período. */
  saldoAcumulado?: number | null;
  horizonteProjecaoMeses?: number;
}

export type NivelSaude = 'SAUDAVEL' | 'ATENCAO' | 'ALERTA' | 'CRITICO';
export type StatusCriterio = 'bom' | 'atencao' | 'ruim' | 'neutro';

export interface CriterioScore {
  chave: string;
  titulo: string;
  peso: number;
  pontos: number;
  valor: number | null;
  valorFormatado: string;
  disponivel: boolean;
  status: StatusCriterio;
  explicacao: string;
  origem: string;
}

export interface ResultadoScore {
  total: number;
  nivel: NivelSaude;
  nivelLabel: string;
  criterios: CriterioScore[];
}

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIA_MS = 86400000;

export function arredondar2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function numero(v: number | null | undefined): number {
  const n = typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
}

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return valores.reduce((a, b) => a + b, 0) / valores.length;
}

function percentualVariacao(atual: number, anterior: number | null | undefined): number | null {
  if (anterior === null || anterior === undefined || anterior === 0) return null;
  return arredondar2(((atual - anterior) / Math.abs(anterior)) * 100);
}

/** Partes da data civil de Fortaleza (UTC-3), independentes do fuso do servidor. */
export function partesDataFortaleza(instante: Date): { ano: number; mes: number; dia: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const partes = fmt.formatToParts(instante);
  const obter = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value || 0);
  return { ano: obter('year'), mes: obter('month'), dia: obter('day') };
}

export function chaveMesFortaleza(instante: Date): string {
  const { ano, mes } = partesDataFortaleza(instante);
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

export function rotuloMes(chave: string): string {
  const [ano, mes] = chave.split('-').map(Number);
  if (!ano || !mes) return chave;
  return `${MESES_ABREV[mes - 1]}/${String(ano).slice(2)}`;
}

function mesesConcluidos(serie: PontoMensal[], chaveAtual: string): PontoMensal[] {
  return serie.filter((p) => p.mes < chaveAtual).sort((a, b) => a.mes.localeCompare(b.mes));
}

function somaSerie(pontos: PontoMensal[], campo: 'entradas' | 'saidas'): number[] {
  return pontos.map((p) => numero(p[campo]));
}

/** Média mensal dos últimos N meses concluídos (exclui o mês corrente parcial). */
export function mediaMensalHistorico(
  serie: PontoMensal[],
  campo: 'entradas' | 'saidas',
  hoje: Date,
  meses = 6
): number | null {
  const concluidos = mesesConcluidos(serie, chaveMesFortaleza(hoje));
  const base = concluidos.slice(-Math.max(1, meses));
  return media(somaSerie(base, campo));
}

export interface FechamentoMes {
  mes: string;
  receitasEstimadas: number;
  despesasEstimadas: number;
  resultadoEstimado: number;
  receitasRealizadas: number;
  despesasRealizadas: number;
  diasDecorridos: number;
  diasNoMes: number;
  base: string;
  estimado: true;
}

/** Projeta o fechamento do mês corrente pelo ritmo (run-rate) dos dias decorridos. */
export function preverFechamentoMes(
  entradas: number,
  saidas: number,
  hoje: Date
): FechamentoMes {
  const { ano, mes, dia } = partesDataFortaleza(hoje);
  const chave = `${ano}-${String(mes).padStart(2, '0')}`;
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const diasDecorridos = Math.min(Math.max(dia, 1), diasNoMes);
  const fator = diasDecorridos / diasNoMes;
  const projetar = (v: number) => arredondar2(fator > 0 ? v / fator : v);

  return {
    mes: chave,
    receitasEstimadas: projetar(numero(entradas)),
    despesasEstimadas: projetar(numero(saidas)),
    resultadoEstimado: arredondar2(projetar(numero(entradas)) - projetar(numero(saidas))),
    receitasRealizadas: arredondar2(numero(entradas)),
    despesasRealizadas: arredondar2(numero(saidas)),
    diasDecorridos,
    diasNoMes,
    base: 'ritmo do mês corrente (dias decorridos)',
    estimado: true,
  };
}

export interface MesProjetado {
  mes: string;
  label: string;
  receitaEstimada: number;
  despesaEstimada: number;
  resultadoEstimado: number;
  saldoProjetado: number;
}

export interface ProjecaoFutura {
  meses: MesProjetado[];
  mesesBase: number;
  mediaReceita: number;
  mediaDespesa: number;
  saldoInicial: number;
  estimado: true;
  aviso: string;
}

function avancarMes(chave: string, quantidade: number): string {
  const [ano, mes] = chave.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1 + quantidade, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Projeta os próximos N meses pela média histórica, acumulando o saldo. */
export function preverProximosMeses(
  serie: PontoMensal[],
  hoje: Date,
  saldoInicial: number,
  horizonteMeses = 12
): ProjecaoFutura {
  const concluidos = mesesConcluidos(serie, chaveMesFortaleza(hoje)).slice(-6);
  const mediaReceita = media(somaSerie(concluidos, 'entradas')) ?? 0;
  const mediaDespesa = media(somaSerie(concluidos, 'saidas')) ?? 0;
  const horizonte = Math.min(12, Math.max(3, Math.trunc(horizonteMeses)));

  let saldo = numero(saldoInicial);
  const meses: MesProjetado[] = [];
  for (let i = 1; i <= horizonte; i++) {
    const mes = avancarMes(chaveMesFortaleza(hoje), i);
    const receitaEstimada = arredondar2(mediaReceita);
    const despesaEstimada = arredondar2(mediaDespesa);
    const resultadoEstimado = arredondar2(receitaEstimada - despesaEstimada);
    saldo = arredondar2(saldo + resultadoEstimado);
    meses.push({
      mes,
      label: rotuloMes(mes),
      receitaEstimada,
      despesaEstimada,
      resultadoEstimado,
      saldoProjetado: saldo,
    });
  }

  return {
    meses,
    mesesBase: concluidos.length,
    mediaReceita: arredondar2(mediaReceita),
    mediaDespesa: arredondar2(mediaDespesa),
    saldoInicial: arredondar2(numero(saldoInicial)),
    estimado: true,
    aviso:
      concluidos.length === 0
        ? 'Sem meses históricos concluídos: projeção zerada até haver dados.'
        : `Projeção estimada pela média de ${concluidos.length} mês(es) concluído(s).`,
  };
}

export interface ResumoReserva {
  atual: number;
  metaMeses: number;
  mediaDespesaMensal: number | null;
  mesesCobertos: number | null;
  valorMeta: number | null;
  falta: number | null;
  percentual: number;
}

export function calcularReserva(
  reservaAtual: number,
  metaMeses: number,
  mediaDespesaMensal: number | null
): ResumoReserva {
  const atual = arredondar2(numero(reservaAtual));
  const meta = Math.max(0, Math.trunc(numero(metaMeses)));
  if (mediaDespesaMensal === null || mediaDespesaMensal <= 0) {
    return {
      atual,
      metaMeses: meta,
      mediaDespesaMensal: mediaDespesaMensal === null ? null : arredondar2(mediaDespesaMensal),
      mesesCobertos: null,
      valorMeta: null,
      falta: null,
      percentual: meta === 0 ? 100 : 0,
    };
  }
  const valorMeta = arredondar2(mediaDespesaMensal * meta);
  const mesesCobertos = arredondar2(atual / mediaDespesaMensal);
  return {
    atual,
    metaMeses: meta,
    mediaDespesaMensal: arredondar2(mediaDespesaMensal),
    mesesCobertos,
    valorMeta,
    falta: arredondar2(Math.max(0, valorMeta - atual)),
    percentual: valorMeta > 0 ? Math.min(100, arredondar2((atual / valorMeta) * 100)) : 100,
  };
}

export interface ResumoConcentracao {
  percentual: number | null;
  maiorEvento: number;
  totalEventos: number;
  eventos: number;
  disponivel: boolean;
}

export function calcularConcentracao(
  concentracao: ConcentracaoReceita | null | undefined
): ResumoConcentracao {
  if (!concentracao || concentracao.totalEventos <= 0 || concentracao.maiorEvento <= 0) {
    return {
      percentual: null,
      maiorEvento: arredondar2(numero(concentracao?.maiorEvento)),
      totalEventos: arredondar2(numero(concentracao?.totalEventos)),
      eventos: Math.max(0, Math.trunc(numero(concentracao?.eventos))),
      disponivel: false,
    };
  }
  return {
    percentual: arredondar2((concentracao.maiorEvento / concentracao.totalEventos) * 100),
    maiorEvento: arredondar2(concentracao.maiorEvento),
    totalEventos: arredondar2(concentracao.totalEventos),
    eventos: Math.max(0, Math.trunc(concentracao.eventos)),
    disponivel: true,
  };
}

export interface ResumoPendencias {
  quantidade: number;
  valorTotal: number;
  vencidasQuantidade: number;
  vencidasValor: number;
  disponivel: boolean;
}

function inicioDoDiaUTC(instante: Date): number {
  const { ano, mes, dia } = partesDataFortaleza(instante);
  return Date.UTC(ano, mes - 1, dia);
}

export function calcularPendencias(
  despesas: DespesaPendenteResumo[] | null | undefined,
  hoje: Date
): ResumoPendencias {
  if (!despesas) {
    return { quantidade: 0, valorTotal: 0, vencidasQuantidade: 0, vencidasValor: 0, disponivel: false };
  }
  const hojeUTC = inicioDoDiaUTC(hoje);
  let valorTotal = 0;
  let vencidasValor = 0;
  let vencidasQuantidade = 0;
  let quantidade = 0;

  for (const d of despesas) {
    if ((d.status || 'PENDENTE').toUpperCase() !== 'PENDENTE') continue;
    quantidade += 1;
    const valor = numero(d.valor);
    valorTotal += valor;
    const vencimento = new Date(d.vencimento);
    const vencUTC = Number.isNaN(vencimento.getTime())
      ? hojeUTC
      : Date.UTC(vencimento.getUTCFullYear(), vencimento.getUTCMonth(), vencimento.getUTCDate());
    if (vencUTC < hojeUTC) {
      vencidasQuantidade += 1;
      vencidasValor += valor;
    }
  }

  return {
    quantidade,
    valorTotal: arredondar2(valorTotal),
    vencidasQuantidade,
    vencidasValor: arredondar2(vencidasValor),
    disponivel: true,
  };
}

function statusPorNota(pontos: number, peso: number): StatusCriterio {
  if (pontos >= peso * 0.8) return 'bom';
  if (pontos >= peso * 0.5) return 'atencao';
  if (pontos > 0) return 'ruim';
  return 'ruim';
}

function nivelPorTotal(total: number): { nivel: NivelSaude; nivelLabel: string } {
  if (total >= 80) return { nivel: 'SAUDAVEL', nivelLabel: 'Saudável' };
  if (total >= 60) return { nivel: 'ATENCAO', nivelLabel: 'Atenção' };
  if (total >= 40) return { nivel: 'ALERTA', nivelLabel: 'Alerta' };
  return { nivel: 'CRITICO', nivelLabel: 'Crítico' };
}

function variacaoDespesas(serie: PontoMensal[], hoje: Date): { percentual: number | null; recentes: number[]; anteriores: number[] } {
  const concluidos = mesesConcluidos(serie, chaveMesFortaleza(hoje));
  const recentes = somaSerie(concluidos.slice(-3), 'saidas');
  const anteriores = somaSerie(concluidos.slice(-6, -3), 'saidas');
  const mediaRecente = media(recentes);
  const mediaAnterior = media(anteriores);
  if (recentes.length < 3 || anteriores.length < 1 || mediaRecente === null || mediaAnterior === null) {
    return { percentual: null, recentes, anteriores };
  }
  if (mediaAnterior === 0) return { percentual: mediaRecente > 0 ? 100 : 0, recentes, anteriores };
  return {
    percentual: arredondar2(((mediaRecente - mediaAnterior) / mediaAnterior) * 100),
    recentes,
    anteriores,
  };
}

export function calcularScore(input: EntradaSaudeFinanceira): ResultadoScore {
  const entradas = numero(input.entradas);
  const saidas = numero(input.saidas);
  const resultado = arredondar2(entradas - saidas);
  const mediaReceita = mediaMensalHistorico(input.serieMensal, 'entradas', input.hoje, 6);
  const mediaDespesa = mediaMensalHistorico(input.serieMensal, 'saidas', input.hoje, 6);
  const reserva = calcularReserva(input.reservaAtual, input.reservaMetaMeses, mediaDespesa);
  const concentracao = calcularConcentracao(input.concentracaoReceita);
  const pendencias = calcularPendencias(input.despesasPendentes, input.hoje);
  const tendencia = variacaoDespesas(input.serieMensal, input.hoje);
  const criterios: CriterioScore[] = [];

  // 1) Resultado positivo no período (25)
  const pontosResultado = resultado > 0 ? 25 : resultado === 0 ? 12 : 0;
  criterios.push({
    chave: 'resultado',
    titulo: 'Resultado positivo no período',
    peso: 25,
    pontos: pontosResultado,
    valor: resultado,
    valorFormatado: formatarMoeda(resultado),
    disponivel: true,
    status: statusPorNota(pontosResultado, 25),
    explicacao:
      resultado > 0
        ? 'As entradas superam as saídas do mês corrente.'
        : resultado === 0
          ? 'Entradas e saídas empatadas no mês corrente.'
          : 'As saídas superam as entradas do mês corrente.',
    origem: 'EventoFinanceiro (ENTRADA − SAIDA do mês)',
  });

  // 2) Cobertura das despesas fixas pela arrecadação média (20)
  const cobertura = input.despesaFixaMensal > 0 && mediaReceita !== null ? mediaReceita / input.despesaFixaMensal : null;
  const pontosCobertura =
    cobertura === null ? 12 : cobertura >= 1.5 ? 20 : cobertura >= 1 ? 16 : cobertura >= 0.75 ? 10 : 0;
  criterios.push({
    chave: 'cobertura_fixas',
    titulo: 'Cobertura das despesas fixas',
    peso: 20,
    pontos: pontosCobertura,
    valor: cobertura === null ? null : arredondar2(cobertura),
    valorFormatado: cobertura === null ? 'não configurado' : `${arredondar2(cobertura * 100)}%`,
    disponivel: cobertura !== null,
    status: cobertura === null ? 'neutro' : statusPorNota(pontosCobertura, 20),
    explicacao:
      cobertura === null
        ? 'Informe a despesa fixa mensal para avaliar a cobertura pela arrecadação média.'
        : `A arrecadação média cobre ${arredondar2(cobertura * 100)}% da despesa fixa mensal configurada.`,
    origem: 'Média de entradas (6 meses) ÷ despesaFixaMensal (configuração)',
  });

  // 3) Meses de reserva frente à meta (20)
  const metaMeses = Math.max(0, Math.trunc(numero(input.reservaMetaMeses)));
  const pontosReserva =
    reserva.mesesCobertos === null
      ? 12
      : metaMeses <= 0
        ? 20
        : reserva.mesesCobertos >= metaMeses
          ? 20
          : reserva.mesesCobertos >= metaMeses * 0.5
            ? 12
            : reserva.mesesCobertos > 0
              ? 6
              : 0;
  criterios.push({
    chave: 'reserva',
    titulo: 'Meses de reserva',
    peso: 20,
    pontos: pontosReserva,
    valor: reserva.mesesCobertos,
    valorFormatado:
      reserva.mesesCobertos === null
        ? 'sem base de despesa'
        : `${reserva.mesesCobertos.toLocaleString('pt-BR')} de ${metaMeses} mês(es)`,
    disponivel: reserva.mesesCobertos !== null,
    status: reserva.mesesCobertos === null ? 'neutro' : statusPorNota(pontosReserva, 20),
    explicacao:
      reserva.mesesCobertos === null
        ? 'Sem histórico de despesas para calcular a reserva.'
        : `O fundo de reserva cobre ${reserva.mesesCobertos.toLocaleString('pt-BR')} mês(es) de despesa média (meta: ${metaMeses}).`,
    origem: 'fundoReservaAtual ÷ média de despesas (6 meses)',
  });

  // 4) Concentração de receita em poucos eventos (15)
  const pontosConcentracao =
    concentracao.percentual === null
      ? 9
      : concentracao.percentual <= 40
        ? 15
        : concentracao.percentual <= 70
          ? 10
          : concentracao.percentual <= 90
            ? 4
            : 0;
  criterios.push({
    chave: 'concentracao',
    titulo: 'Concentração de receita',
    peso: 15,
    pontos: pontosConcentracao,
    valor: concentracao.percentual,
    valorFormatado: concentracao.percentual === null ? 'sem receita por evento' : `${concentracao.percentual}% no maior evento`,
    disponivel: concentracao.percentual !== null,
    status: concentracao.percentual === null ? 'neutro' : statusPorNota(pontosConcentracao, 15),
    explicacao:
      concentracao.percentual === null
        ? 'Não há receita vinculada a eventos no período para medir concentração.'
        : `O maior evento responde por ${concentracao.percentual}% da receita vinculada a eventos.`,
    origem: 'EventoFinanceiro agrupado por eventoId (ENTRADA)',
  });

  // 5) Despesas pendentes/vencidas (10)
  const limiar20 = (mediaReceita ?? 0) * 0.2;
  const limiar50 = (mediaReceita ?? 0) * 0.5;
  const pontosPendencias = !pendencias.disponivel
    ? 6
    : pendencias.vencidasQuantidade > 0
      ? 0
      : pendencias.valorTotal > limiar50
        ? 3
        : pendencias.valorTotal > limiar20
          ? 6
          : 10;
  criterios.push({
    chave: 'pendencias',
    titulo: 'Despesas pendentes e vencidas',
    peso: 10,
    pontos: pontosPendencias,
    valor: pendencias.valorTotal,
    valorFormatado: pendencias.disponivel
      ? `${pendencias.quantidade} pendente(s) · ${formatarMoeda(pendencias.valorTotal)}`
      : 'não consultado',
    disponivel: pendencias.disponivel,
    status: !pendencias.disponivel ? 'neutro' : statusPorNota(pontosPendencias, 10),
    explicacao: !pendencias.disponivel
      ? 'Sem dados de despesas pendentes para este escopo.'
      : pendencias.vencidasQuantidade > 0
        ? `${pendencias.vencidasQuantidade} despesa(s) vencida(s) somando ${formatarMoeda(pendencias.vencidasValor)}.`
        : `${pendencias.quantidade} despesa(s) pendente(s), nenhuma vencida.`,
    origem: 'DespesaPendente (status PENDENTE)',
  });

  // 6) Tendência de despesas (10)
  const pontosTendencia =
    tendencia.percentual === null
      ? 6
      : tendencia.percentual <= 0
        ? 10
        : tendencia.percentual <= 10
          ? 7
          : tendencia.percentual <= 25
            ? 4
            : 0;
  criterios.push({
    chave: 'tendencia_despesas',
    titulo: 'Tendência de despesas',
    peso: 10,
    pontos: pontosTendencia,
    valor: tendencia.percentual,
    valorFormatado:
      tendencia.percentual === null ? 'histórico insuficiente' : `${tendencia.percentual > 0 ? '+' : ''}${tendencia.percentual}%`,
    disponivel: tendencia.percentual !== null,
    status: tendencia.percentual === null ? 'neutro' : statusPorNota(pontosTendencia, 10),
    explicacao:
      tendencia.percentual === null
        ? 'São necessários ao menos 3 meses concluídos (e 1 anterior) para medir tendência.'
        : tendencia.percentual <= 0
          ? 'As despesas recentes estão estáveis ou em queda.'
          : `As despesas dos últimos 3 meses cresceram ${tendencia.percentual}% frente ao período anterior.`,
    origem: 'Média de SAIDA dos últimos 3 meses ÷ 3 meses anteriores',
  });

  const total = Math.max(0, Math.min(100, Math.round(criterios.reduce((acc, c) => acc + c.pontos, 0))));
  const { nivel, nivelLabel } = nivelPorTotal(total);
  return { total, nivel, nivelLabel, criterios };
}

export interface KpisSaude {
  receitas: number;
  despesas: number;
  resultado: number;
  margem: number | null;
  variacaoReceitas: number | null;
  variacaoDespesas: number | null;
  mediaReceitaHistorico: number | null;
  mediaDespesaHistorico: number | null;
  mesesHistorico: number;
}

export interface SaudeFinanceira {
  kpis: KpisSaude;
  fechamentoMes: FechamentoMes;
  projecao: ProjecaoFutura;
  reserva: ResumoReserva;
  concentracao: ResumoConcentracao;
  pendencias: ResumoPendencias;
  score: ResultadoScore;
  origemDados: string;
  estimado: true;
  geradoEm: string;
}

export function construirSaudeFinanceira(input: EntradaSaudeFinanceira): SaudeFinanceira {
  const entradas = arredondar2(numero(input.entradas));
  const saidas = arredondar2(numero(input.saidas));
  const resultado = arredondar2(entradas - saidas);
  const mediaReceita = mediaMensalHistorico(input.serieMensal, 'entradas', input.hoje, 6);
  const mediaDespesa = mediaMensalHistorico(input.serieMensal, 'saidas', input.hoje, 6);
  const saldoInicial = input.saldoAcumulado !== undefined && input.saldoAcumulado !== null
    ? numero(input.saldoAcumulado)
    : resultado;
  const projecao = preverProximosMeses(
    input.serieMensal,
    input.hoje,
    saldoInicial,
    input.horizonteProjecaoMeses ?? 12
  );

  return {
    kpis: {
      receitas: entradas,
      despesas: saidas,
      resultado,
      margem: entradas > 0 ? arredondar2((resultado / entradas) * 100) : null,
      variacaoReceitas: percentualVariacao(entradas, input.entradasAnterior),
      variacaoDespesas: percentualVariacao(saidas, input.saidasAnterior),
      mediaReceitaHistorico: mediaReceita === null ? null : arredondar2(mediaReceita),
      mediaDespesaHistorico: mediaDespesa === null ? null : arredondar2(mediaDespesa),
      mesesHistorico: mesesConcluidos(input.serieMensal, chaveMesFortaleza(input.hoje)).length,
    },
    fechamentoMes: preverFechamentoMes(entradas, saidas, input.hoje),
    projecao,
    reserva: calcularReserva(input.reservaAtual, input.reservaMetaMeses, mediaDespesa),
    concentracao: calcularConcentracao(input.concentracaoReceita),
    pendencias: calcularPendencias(input.despesasPendentes, input.hoje),
    score: calcularScore(input),
    origemDados: 'EventoFinanceiro (livro-razão, regime de caixa)',
    estimado: true,
    geradoEm: input.hoje.toISOString(),
  };
}

export function formatarMoeda(valor: number): string {
  return (numero(valor)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export { DIA_MS };
