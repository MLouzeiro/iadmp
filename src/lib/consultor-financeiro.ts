/**
 * Consultor financeiro do painel (Sprint 6 do plano financeiro-v2).
 *
 * - O snapshot é AGREGADO: só números, nomes de categoria e o mês. Nunca vão
 *   para fora nomes de pessoas, CPF, e-mail, IDs de membros nem nomes de igrejas.
 * - Com `ANTHROPIC_API_KEY`, pede as dicas à API da Anthropic; sem chave, ou se a
 *   API falhar/demorar, responde com dicas por regras (`fonte: "regras"`).
 * - Orientação automática: não substitui o contador.
 */

export const LIMITE_DIARIO_CONSULTOR = 20;
export const ACAO_AUDITORIA_CONSULTOR = 'FINANCEIRO_CONSULTOR';
export const AVISO_CONSULTOR = 'Orientação automática, baseada nos números do sistema. Não substitui o contador nem a decisão do conselho.';
export const MODELO_PADRAO_CONSULTOR = 'claude-haiku-5-5';
const TIMEOUT_PADRAO_MS = 20000;

export type Prioridade = 'alta' | 'media' | 'baixa';
export interface Dica {
  prioridade: Prioridade;
  titulo: string;
  texto: string;
}

export interface SnapshotFinanceiro {
  mes: string | null;
  score: { total: number | null; nivel: string | null; criterios: { titulo: string; status: string; valor: string }[] };
  mesAtual: { receitas: number; despesas: number; resultado: number; margemPercentual: number | null; variacaoReceitasPercentual: number | null; variacaoDespesasPercentual: number | null };
  medias6Meses: { receita: number | null; despesa: number | null };
  tendencia: { mes: string; receita: number; despesa: number; saldoProjetado: number }[];
  reserva: { atual: number; metaMeses: number; mesesCobertos: number | null; falta: number | null };
  concentracaoReceita: { percentualMaiorEvento: number | null; eventos: number };
  despesasPendentes: { quantidade: number; valorTotal: number; vencidasQuantidade: number; vencidasValor: number };
  orcamento: { totalPrevisto: number; totalRealizado: number; categoriasExcedidas: number; itens: { categoria: string; previsto: number; realizado: number }[] };
  saldoAcumulado: number | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const numOuNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = (v: unknown, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * Monta o snapshot a partir da resposta de GET /api/financeiro/saude, copiando
 * campo a campo (lista branca). Nada que não esteja listado aqui sai do sistema.
 */
export function montarSnapshot(dadosSaude: unknown): SnapshotFinanceiro {
  const d = obj(dadosSaude);
  const saude = obj(d.saude);
  const score = obj(saude.score);
  const kpis = obj(saude.kpis);
  const reserva = obj(saude.reserva);
  const conc = obj(saude.concentracao);
  const pend = obj(saude.pendencias);
  const proj = obj(saude.projecao);
  const orc = obj(d.orcamento);
  const criterios = Array.isArray(score.criterios) ? score.criterios : [];
  const meses = Array.isArray(proj.meses) ? proj.meses : [];
  const itens = Array.isArray(orc.itens) ? orc.itens : [];

  return {
    mes: txt(obj(d.periodo).mes, 7) || null,
    score: {
      total: numOuNull(score.total),
      nivel: txt(score.nivelLabel || score.nivel, 30) || null,
      criterios: criterios.map((c) => obj(c)).filter((c) => c.disponivel !== false).map((c) => ({
        titulo: txt(c.titulo), status: txt(c.status, 10), valor: txt(c.valorFormatado, 40),
      })),
    },
    mesAtual: {
      receitas: num(kpis.receitas), despesas: num(kpis.despesas), resultado: num(kpis.resultado),
      margemPercentual: numOuNull(kpis.margem),
      variacaoReceitasPercentual: numOuNull(kpis.variacaoReceitas),
      variacaoDespesasPercentual: numOuNull(kpis.variacaoDespesas),
    },
    medias6Meses: { receita: numOuNull(kpis.mediaReceitaHistorico), despesa: numOuNull(kpis.mediaDespesaHistorico) },
    tendencia: meses.slice(0, 6).map((m) => obj(m)).map((m) => ({
      mes: txt(m.mes, 7), receita: num(m.receitaEstimada), despesa: num(m.despesaEstimada), saldoProjetado: num(m.saldoProjetado),
    })),
    reserva: { atual: num(reserva.atual), metaMeses: num(reserva.metaMeses), mesesCobertos: numOuNull(reserva.mesesCobertos), falta: numOuNull(reserva.falta) },
    concentracaoReceita: { percentualMaiorEvento: conc.disponivel ? numOuNull(conc.percentual) : null, eventos: num(conc.eventos) },
    despesasPendentes: {
      quantidade: num(pend.quantidade), valorTotal: num(pend.valorTotal),
      vencidasQuantidade: num(pend.vencidasQuantidade), vencidasValor: num(pend.vencidasValor),
    },
    orcamento: {
      totalPrevisto: num(orc.totalPrevisto), totalRealizado: num(orc.totalRealizado), categoriasExcedidas: num(orc.excedidos),
      itens: itens.map((i) => obj(i)).map((i) => ({ categoria: txt(i.categoriaNome, 60), previsto: num(i.valorPrevisto), realizado: num(i.realizado) })),
    },
    saldoAcumulado: numOuNull(d.saldoAcumulado),
  };
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ORDEM: Record<Prioridade, number> = { alta: 0, media: 1, baixa: 2 };

/** Dicas determinísticas, usadas sem chave de API ou quando a API falha. */
export function dicasPorRegras(s: SnapshotFinanceiro): Dica[] {
  const dicas: Dica[] = [];
  const { mesAtual: m, reserva: r, despesasPendentes: p, orcamento: o } = s;

  if (p.vencidasQuantidade > 0) {
    dicas.push({ prioridade: 'alta', titulo: 'Contas vencidas', texto: `Há ${p.vencidasQuantidade} despesa(s) vencida(s), somando ${brl(p.vencidasValor)}. Priorize o pagamento para evitar multa e juros.` });
  }
  if (m.resultado < 0) {
    dicas.push({ prioridade: 'alta', titulo: 'Mês no vermelho', texto: `As despesas do mês superam as receitas em ${brl(-m.resultado)}. Reveja os gastos não essenciais até o fechamento.` });
  }
  if (s.tendencia.some((t) => t.saldoProjetado < 0)) {
    const mes = s.tendencia.find((t) => t.saldoProjetado < 0)!.mes;
    dicas.push({ prioridade: 'alta', titulo: 'Saldo projetado negativo', texto: `No ritmo atual o caixa fica negativo em ${mes}. Planeje cortes ou campanhas antes disso.` });
  }
  if (r.mesesCobertos !== null && r.mesesCobertos < Math.min(3, r.metaMeses || 3)) {
    dicas.push({ prioridade: 'media', titulo: 'Reserva baixa', texto: `A reserva cobre ${r.mesesCobertos.toFixed(1)} mês(es) de despesas; a meta é ${r.metaMeses}. Separe um valor fixo por mês para o fundo de reserva.` });
  } else if (r.mesesCobertos === null && r.atual === 0) {
    dicas.push({ prioridade: 'media', titulo: 'Sem fundo de reserva', texto: 'Não há reserva registrada. Uma meta comum é guardar de 3 a 6 meses de despesas fixas.' });
  }
  if (o.categoriasExcedidas > 0) {
    const nomes = o.itens.filter((i) => i.previsto > 0 && i.realizado > i.previsto).map((i) => i.categoria).slice(0, 3).join(', ');
    dicas.push({ prioridade: 'media', titulo: 'Orçamento estourado', texto: `${o.categoriasExcedidas} categoria(s) passaram do previsto${nomes ? ` (${nomes})` : ''}. Ajuste o orçamento ou segure novos gastos nelas.` });
  }
  if (s.concentracaoReceita.percentualMaiorEvento !== null && s.concentracaoReceita.percentualMaiorEvento >= 50) {
    dicas.push({ prioridade: 'media', titulo: 'Receita concentrada', texto: `Um único evento responde por ${s.concentracaoReceita.percentualMaiorEvento.toFixed(0)}% da receita de eventos. Diversifique as fontes para reduzir o risco.` });
  }
  if (m.variacaoDespesasPercentual !== null && m.variacaoDespesasPercentual > 20) {
    dicas.push({ prioridade: 'baixa', titulo: 'Despesas subindo', texto: `As despesas cresceram ${m.variacaoDespesasPercentual.toFixed(0)}% em relação ao mês anterior. Confira se o aumento era esperado.` });
  }
  if (o.totalPrevisto === 0) {
    dicas.push({ prioridade: 'baixa', titulo: 'Sem orçamento do mês', texto: 'Cadastre o orçamento por categoria: comparar previsto e realizado é a forma mais simples de controlar gastos.' });
  }
  if (!dicas.length) {
    dicas.push({ prioridade: 'baixa', titulo: 'Finanças equilibradas', texto: 'Os indicadores estão dentro do esperado. Mantenha o fechamento mensal em dia e a reserva crescendo.' });
  }
  return dicas.sort((a, b) => ORDEM[a.prioridade] - ORDEM[b.prioridade]).slice(0, 6);
}

export const PROMPT_SISTEMA_CONSULTOR = `Você é um consultor de saúde financeira de igrejas evangélicas brasileiras (entidades sem fins lucrativos, regime de caixa).
Recebe um resumo AGREGADO das finanças de uma igreja local, em JSON, e às vezes uma pergunta do tesoureiro.
Responda em português do Brasil, com linguagem simples, para tesoureiros e pastores que não são da área.
Dê de 3 a 5 dicas práticas, da mais urgente para a menos urgente, baseadas só nos números recebidos; não invente dados.
Não dê orientação tributária ou jurídica definitiva: nesses casos, recomende falar com o contador.
Formato obrigatório: uma dica por linha, assim:
[alta|media|baixa] Título curto: texto da dica em até duas frases.
Não escreva nada além dessas linhas.`;

/** Converte as linhas "[alta] Título: texto" em dicas; linhas fora do formato são ignoradas. */
export function interpretarRespostaIA(texto: string): Dica[] {
  const dicas: Dica[] = [];
  for (const linha of texto.split('\n')) {
    const m = linha.trim().replace(/^[-*•]\s*/, '').match(/^\[(alta|m[eé]dia|baixa)\]\s*([^:]{2,80}):\s*(.{5,600})$/i);
    if (!m) continue;
    const p = m[1].toLowerCase().replace('é', 'e') as Prioridade;
    dicas.push({ prioridade: p, titulo: m[2].trim(), texto: m[3].trim() });
  }
  return dicas.slice(0, 6);
}

export interface OpcoesIA {
  apiKey: string;
  modelo?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Pede as dicas à Messages API. Lança erro em falha, timeout, recusa ou resposta fora do formato. */
export async function consultarIA(snapshot: SnapshotFinanceiro, pergunta: string | undefined, opcoes: OpcoesIA): Promise<{ dicas: Dica[]; modelo: string }> {
  const modelo = opcoes.modelo || MODELO_PADRAO_CONSULTOR;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS);
  try {
    const conteudo = `Resumo financeiro (valores em reais):\n${JSON.stringify(snapshot)}` +
      (pergunta ? `\n\nPergunta do tesoureiro: ${pergunta}` : '');
    const res = await (opcoes.fetchImpl ?? fetch)('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: controle.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': opcoes.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelo,
        max_tokens: 2000,
        output_config: { effort: 'low' },
        system: PROMPT_SISTEMA_CONSULTOR,
        messages: [{ role: 'user', content: conteudo }],
      }),
    });
    if (!res.ok) throw new Error(`API respondeu ${res.status}`);
    const corpo = obj(await res.json());
    if (corpo.stop_reason === 'refusal') throw new Error('Resposta recusada');
    const blocos = Array.isArray(corpo.content) ? corpo.content.map((b) => obj(b)) : [];
    const texto = blocos.filter((b) => b.type === 'text').map((b) => txt(b.text, 10000)).join('\n');
    const dicas = interpretarRespostaIA(texto);
    if (!dicas.length) throw new Error('Resposta fora do formato');
    return { dicas, modelo: txt(corpo.model, 60) || modelo };
  } finally {
    clearTimeout(timer);
  }
}

/** Início do dia corrente em Fortaleza (UTC-3, sem horário de verão), em UTC. */
export function inicioDoDiaFortaleza(agora: Date = new Date()): Date {
  const local = new Date(agora.getTime() - 3 * 3600000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + 3 * 3600000);
}
