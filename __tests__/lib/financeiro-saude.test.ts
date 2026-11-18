/**
 * @jest-environment node
 */
import {
  calcularReserva,
  calcularScore,
  construirSaudeFinanceira,
  mediaMensalHistorico,
  partesDataFortaleza,
  preverFechamentoMes,
  preverProximosMeses,
  type PontoMensal,
} from '@/lib/financeiro-saude';

const HOJE = new Date('2026-11-18T12:00:00.000Z');

function serieMensal(): PontoMensal[] {
  const meses = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
  const base = meses.map((mes) => ({ mes, entradas: 1000, saidas: 700 }));
  return [...base, { mes: '2026-11', entradas: 500, saidas: 200 }];
}

function entradaBase() {
  return {
    entradas: 500,
    saidas: 200,
    entradasAnterior: 400,
    saidasAnterior: 250,
    serieMensal: serieMensal(),
    hoje: HOJE,
    despesaFixaMensal: 600,
    reservaAtual: 4200,
    reservaMetaMeses: 6,
    despesasPendentes: [] as { valor: number; vencimento: string; status?: string }[],
    concentracaoReceita: { maiorEvento: 300, totalEventos: 1000, eventos: 3 },
    saldoAcumulado: 1000,
    horizonteProjecaoMeses: 12,
  };
}

describe('financeiro-saude', () => {
  it('usa a data civil de America/Fortaleza', () => {
    expect(partesDataFortaleza(new Date('2026-11-18T02:30:00.000Z'))).toEqual({
      ano: 2026,
      mes: 11,
      dia: 17,
    });
  });

  it('exclui o mês corrente parcial da média histórica', () => {
    const serie = serieMensal();
    serie[serie.length - 1] = { mes: '2026-11', entradas: 99999, saidas: 99999 };
    expect(mediaMensalHistorico(serie, 'entradas', HOJE, 6)).toBe(1000);
    expect(mediaMensalHistorico(serie, 'saidas', HOJE, 6)).toBe(700);
  });

  it('projeta o fechamento do mês pelo ritmo dos dias decorridos', () => {
    const fechamento = preverFechamentoMes(500, 200, HOJE);
    expect(fechamento.diasDecorridos).toBe(18);
    expect(fechamento.diasNoMes).toBe(30);
    expect(fechamento.receitasEstimadas).toBeCloseTo(833.33, 2);
    expect(fechamento.despesasEstimadas).toBeCloseTo(333.33, 2);
    expect(fechamento.resultadoEstimado).toBeCloseTo(500, 2);
    expect(fechamento.estimado).toBe(true);
  });

  it('projeta os próximos meses pela média histórica acumulando saldo', () => {
    const projecao = preverProximosMeses(serieMensal(), HOJE, 1000, 12);
    expect(projecao.meses).toHaveLength(12);
    expect(projecao.meses[0].mes).toBe('2026-12');
    expect(projecao.meses[11].mes).toBe('2027-11');
    expect(projecao.mediaReceita).toBe(1000);
    expect(projecao.mediaDespesa).toBe(700);
    expect(projecao.meses[0].saldoProjetado).toBe(1300);
    expect(projecao.meses[11].saldoProjetado).toBe(4600);
    expect(projecao.estimado).toBe(true);
  });

  it('limita o horizonte de projeção entre 3 e 12 meses', () => {
    expect(preverProximosMeses(serieMensal(), HOJE, 0, 1).meses).toHaveLength(3);
    expect(preverProximosMeses(serieMensal(), HOJE, 0, 99).meses).toHaveLength(12);
  });

  it('calcula meses de reserva e quanto falta para a meta', () => {
    const reserva = calcularReserva(1400, 6, 700);
    expect(reserva.mesesCobertos).toBe(2);
    expect(reserva.valorMeta).toBe(4200);
    expect(reserva.falta).toBe(2800);
    expect(reserva.percentual).toBeCloseTo(33.33, 2);
  });

  it('retorna score máximo com fundamentos saudáveis', () => {
    const score = calcularScore(entradaBase());
    expect(score.total).toBe(100);
    expect(score.nivel).toBe('SAUDAVEL');
    expect(score.criterios).toHaveLength(6);
    expect(score.criterios.every((c) => c.origem.length > 0)).toBe(true);
  });

  it('penaliza caixa negativo, reserva vazia, concentração e vencidas', () => {
    const critico = {
      ...entradaBase(),
      entradas: 100,
      saidas: 900,
      serieMensal: [
        { mes: '2026-05', entradas: 500, saidas: 300 },
        { mes: '2026-06', entradas: 500, saidas: 300 },
        { mes: '2026-07', entradas: 500, saidas: 300 },
        { mes: '2026-08', entradas: 500, saidas: 900 },
        { mes: '2026-09', entradas: 500, saidas: 900 },
        { mes: '2026-10', entradas: 500, saidas: 900 },
        { mes: '2026-11', entradas: 100, saidas: 900 },
      ],
      despesaFixaMensal: 1000,
      reservaAtual: 0,
      concentracaoReceita: { maiorEvento: 950, totalEventos: 1000, eventos: 2 },
      despesasPendentes: [
        { valor: 500, vencimento: '2026-11-10', status: 'PENDENTE' },
        { valor: 300, vencimento: '2026-11-01', status: 'PENDENTE' },
      ],
    };
    const score = calcularScore(critico);
    expect(score.nivel).toBe('CRITICO');
    expect(score.total).toBeLessThan(40);
    const resultado = score.criterios.find((c) => c.chave === 'resultado');
    expect(resultado?.pontos).toBe(0);
    const pendencias = score.criterios.find((c) => c.chave === 'pendencias');
    expect(pendencias?.pontos).toBe(0);
  });

  it('marca critérios como indisponíveis quando faltam dados, sem zerar tudo', () => {
    const score = calcularScore({
      ...entradaBase(),
      despesaFixaMensal: 0,
      concentracaoReceita: null,
      despesasPendentes: undefined,
      serieMensal: [{ mes: '2026-11', entradas: 100, saidas: 50 }],
      reservaAtual: 0,
    });
    const cobertura = score.criterios.find((c) => c.chave === 'cobertura_fixas');
    const concentracao = score.criterios.find((c) => c.chave === 'concentracao');
    const pendencias = score.criterios.find((c) => c.chave === 'pendencias');
    const tendencia = score.criterios.find((c) => c.chave === 'tendencia_despesas');
    expect(cobertura?.disponivel).toBe(false);
    expect(concentracao?.disponivel).toBe(false);
    expect(pendencias?.disponivel).toBe(false);
    expect(tendencia?.disponivel).toBe(false);
    expect(score.total).toBeGreaterThan(0);
  });

  it('monta o payload completo com origem e rótulo de estimativa', () => {
    const saude = construirSaudeFinanceira(entradaBase());
    expect(saude.kpis.receitas).toBe(500);
    expect(saude.kpis.resultado).toBe(300);
    expect(saude.kpis.margem).toBe(60);
    expect(saude.kpis.variacaoReceitas).toBe(25);
    expect(saude.kpis.mesesHistorico).toBe(6);
    expect(saude.origemDados).toContain('EventoFinanceiro');
    expect(saude.estimado).toBe(true);
    expect(saude.fechamentoMes.estimado).toBe(true);
    expect(saude.projecao.meses).toHaveLength(12);
    expect(saude.reserva.mesesCobertos).toBe(6);
    expect(saude.score.nivel).toBe('SAUDAVEL');
  });
});
