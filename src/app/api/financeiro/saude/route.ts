import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo, filtroEscopo } from '@/lib/escopo';
import { valorNumerico } from '@/lib/financeiro-calculo';
import {
  construirSaudeFinanceira,
  partesDataFortaleza,
  chaveMesFortaleza,
  type PontoMensal,
} from '@/lib/financeiro-saude';
import { fechamentosDoPeriodo, type ClienteRelatorio } from '@/lib/relatorios-contabeis';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function inicioMesUTC(ano: number, mes: number): Date {
  return new Date(Date.UTC(ano, mes - 1, 1));
}

function somarMeses(ano: number, mes: number, delta: number): { ano: number; mes: number } {
  const d = new Date(Date.UTC(ano, mes - 1 + delta, 1));
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 };
}

function centavos(valor: unknown): number {
  const n = parseFloat(String(valor ?? 0));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function reais(c: number): number {
  return Math.round(c) / 100;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar saúde financeira' }, { status: 403 });

    const escopo = await getEscopo(request);
    const whereEscopo = filtroEscopo(escopo);
    const agora = new Date();
    const { ano, mes } = partesDataFortaleza(agora);
    const mesAtual = chaveMesFortaleza(agora);
    const inicioAtual = inicioMesUTC(ano, mes);
    const prox = somarMeses(ano, mes, 1);
    const fimAtual = inicioMesUTC(prox.ano, prox.mes);
    const ant = somarMeses(ano, mes, -1);
    const inicioAnterior = inicioMesUTC(ant.ano, ant.mes);
    const inicioSerie = inicioMesUTC(somarMeses(ano, mes, -11).ano, somarMeses(ano, mes, -11).mes);

    const [lancamentos, pendencias, saldoEntradas, saldoSaidas] = await Promise.all([
      prisma.eventoFinanceiro.findMany({
        where: { ...whereEscopo, quando: { gte: inicioSerie, lt: fimAtual } },
        select: {
          valor: true,
          generoMovimentacao: true,
          quando: true,
          eventoId: true,
          congregacaoId: true,
          categoriaFinanceiraId: true,
        },
      }),
      prisma.despesaPendente.findMany({
        where: { ...whereEscopo, status: { in: ['PENDENTE', 'AGUARDANDO_APROVACAO', 'APROVADA'] } },
        select: { valor: true, vencimento: true, status: true },
      }),
      prisma.eventoFinanceiro.aggregate({
        where: { ...whereEscopo, generoMovimentacao: 'ENTRADA' },
        _sum: { valor: true },
      }),
      prisma.eventoFinanceiro.aggregate({
        where: { ...whereEscopo, generoMovimentacao: 'SAIDA' },
        _sum: { valor: true },
      }),
    ]);

    const porMes = new Map<string, { entradas: number; saidas: number }>();
    const porCongregacao = new Map<string, { entradas: number; saidas: number }>();
    const porEvento = new Map<string, number>();
    let entradaAtual = 0;
    let saidaAtual = 0;
    let entradaAnterior = 0;
    let saidaAnterior = 0;

    for (const l of lancamentos) {
      const chave = `${l.quando.getUTCFullYear()}-${String(l.quando.getUTCMonth() + 1).padStart(2, '0')}`;
      const valor = centavos(l.valor);
      const entrada = l.generoMovimentacao === 'ENTRADA';
      const acumulado = porMes.get(chave) || { entradas: 0, saidas: 0 };
      if (entrada) acumulado.entradas += valor;
      else acumulado.saidas += valor;
      porMes.set(chave, acumulado);

      const dentroAtual = l.quando >= inicioAtual && l.quando < fimAtual;
      const dentroAnterior = l.quando >= inicioAnterior && l.quando < inicioAtual;
      if (dentroAtual) {
        if (entrada) entradaAtual += valor;
        else saidaAtual += valor;
        if (l.congregacaoId) {
          const cong = porCongregacao.get(l.congregacaoId) || { entradas: 0, saidas: 0 };
          if (entrada) cong.entradas += valor;
          else cong.saidas += valor;
          porCongregacao.set(l.congregacaoId, cong);
        }
        if (entrada && l.eventoId) {
          porEvento.set(l.eventoId, (porEvento.get(l.eventoId) || 0) + valor);
        }
      } else if (dentroAnterior) {
        if (entrada) entradaAnterior += valor;
        else saidaAnterior += valor;
      }
    }

    const serieMensal: PontoMensal[] = [];
    for (let i = 11; i >= 0; i--) {
      const ref = somarMeses(ano, mes, -i);
      const chave = `${ref.ano}-${String(ref.mes).padStart(2, '0')}`;
      const agg = porMes.get(chave) || { entradas: 0, saidas: 0 };
      serieMensal.push({ mes: chave, entradas: reais(agg.entradas), saidas: reais(agg.saidas) });
    }

    const [configuracoes, orcamentos] = await Promise.all([
      escopo.organizacaoId
        ? prisma.configuracaoFinanceira.findUnique({ where: { organizacaoId: escopo.organizacaoId } })
        : prisma.configuracaoFinanceira.findMany({
            where: escopo.congregacoes.length
              ? { organizacaoId: { in: Array.from(new Set(escopo.congregacoes.map((c) => c.organizacaoId))) } }
              : undefined,
          }),
      prisma.orcamentoCategoria.findMany({
        where: { ...whereEscopo, anoMes: mesAtual },
        include: {
          categoriaFinanceira: { select: { id: true, nome: true, genero: true } },
          congregacao: { select: { id: true, nome: true } },
        },
        orderBy: { categoriaFinanceira: { nome: 'asc' } },
      }),
    ]);

    const listaConfig = Array.isArray(configuracoes) ? configuracoes : configuracoes ? [configuracoes] : [];
    const configuracao = listaConfig.length
      ? {
          fundoReservaMetaMeses: Math.max(6, ...listaConfig.map((c) => c.fundoReservaMetaMeses)),
          fundoReservaAtual: reais(listaConfig.reduce((acc, c) => acc + centavos(c.fundoReservaAtual), 0)),
          despesaFixaMensal: reais(listaConfig.reduce((acc, c) => acc + centavos(c.despesaFixaMensal), 0)),
          mesesHistorico: Math.max(6, ...listaConfig.map((c) => c.mesesHistorico)),
          organizacoes: listaConfig.length,
        }
      : {
          fundoReservaMetaMeses: 6,
          fundoReservaAtual: 0,
          despesaFixaMensal: 0,
          mesesHistorico: 6,
          organizacoes: 0,
        };

    const eventosComReceita = Array.from(porEvento.values());
    const totalEventos = eventosComReceita.reduce((a, b) => a + b, 0);
    const maiorEvento = eventosComReceita.length ? Math.max(...eventosComReceita) : 0;

    const saldoAcumulado = reais(centavos(saldoEntradas._sum.valor) - centavos(saldoSaidas._sum.valor));

    const saude = construirSaudeFinanceira({
      entradas: reais(entradaAtual),
      saidas: reais(saidaAtual),
      entradasAnterior: reais(entradaAnterior),
      saidasAnterior: reais(saidaAnterior),
      serieMensal,
      hoje: agora,
      despesaFixaMensal: configuracao.despesaFixaMensal,
      reservaAtual: configuracao.fundoReservaAtual,
      reservaMetaMeses: configuracao.fundoReservaMetaMeses,
      despesasPendentes: pendencias.map((p) => ({
        valor: valorNumerico(p.valor),
        vencimento: p.vencimento,
        status: p.status,
      })),
      concentracaoReceita:
        totalEventos > 0 ? { maiorEvento: reais(maiorEvento), totalEventos: reais(totalEventos), eventos: eventosComReceita.length } : null,
      saldoAcumulado,
      horizonteProjecaoMeses: 12,
    });

    const realizadoPorCategoria = new Map<string, number>();
    for (const l of lancamentos) {
      if (l.generoMovimentacao !== 'SAIDA' || !l.categoriaFinanceiraId) continue;
      if (l.quando < inicioAtual || l.quando >= fimAtual) continue;
      const chave = `${l.congregacaoId || ''}:${l.categoriaFinanceiraId}`;
      realizadoPorCategoria.set(chave, (realizadoPorCategoria.get(chave) || 0) + centavos(l.valor));
    }

    const itensOrcamento = orcamentos.map((o) => {
      const previsto = valorNumerico(o.valorPrevisto);
      const realizado = reais(realizadoPorCategoria.get(`${o.congregacaoId}:${o.categoriaFinanceiraId}`) || 0);
      return {
        id: o.id,
        congregacaoId: o.congregacaoId,
        congregacaoNome: o.congregacao?.nome || null,
        categoriaFinanceiraId: o.categoriaFinanceiraId,
        categoriaNome: o.categoriaFinanceira?.nome || 'Sem categoria',
        anoMes: o.anoMes,
        valorPrevisto: previsto,
        realizado,
        percentual: previsto > 0 ? Math.round((realizado / previsto) * 10000) / 100 : null,
        excedido: previsto > 0 && realizado > previsto,
      };
    });

    // Fechamento mensal (por organização): último mês fechado e meses anteriores ainda abertos.
    // Só com uma igreja selecionada; o mês corrente não entra (só pode ser fechado depois que acabar).
    let fechamento: {
      ultimoFechado: { anoMes: string; fechadoEm: string | null; fechadoPor: string | null } | null;
      pendentes: { anoMes: string; reaberto: boolean; reabertoEm: string | null; reabertoPor: string | null; motivoReabertura: string | null }[];
    } | null = null;
    if (escopo.organizacaoId) {
      const ini = somarMeses(ano, mes, -11);
      const chave = (a: number, m: number) => `${a}-${String(m).padStart(2, '0')}`;
      const meses = await fechamentosDoPeriodo(prisma as unknown as ClienteRelatorio, escopo.organizacaoId, {
        inicio: chave(ini.ano, ini.mes),
        fim: chave(ant.ano, ant.mes),
      });
      const comMovimento = new Set(lancamentos.map((l) => chaveMesFortaleza(l.quando)));
      const fechados = meses.filter((f) => f.status === 'FECHADO');
      const ultimo = fechados[fechados.length - 1] as { anoMes: string; fechadoEm?: string | null; fechadoPor?: string | null } | undefined;
      fechamento = {
        ultimoFechado: ultimo ? { anoMes: ultimo.anoMes, fechadoEm: ultimo.fechadoEm ?? null, fechadoPor: ultimo.fechadoPor ?? null } : null,
        pendentes: meses
          .filter((f) => f.status !== 'FECHADO' && (f.status !== null || comMovimento.has(f.anoMes)))
          .map((f) => {
            const r = f as { anoMes: string; reabertoEm?: string | null; reabertoPor?: string | null; motivoReabertura?: string | null };
            return { anoMes: r.anoMes, reaberto: !!r.reabertoEm, reabertoEm: r.reabertoEm ?? null, reabertoPor: r.reabertoPor ?? null, motivoReabertura: r.motivoReabertura ?? null };
          }),
      };
    }

    let comparativoCongregacoes: { congregacaoId: string; nome: string; receitas: number; despesas: number; resultado: number }[] = [];
    if (escopo.isMaster && escopo.modo === 'ALL' && porCongregacao.size > 0) {
      const ids = Array.from(porCongregacao.keys());
      const congregacoes = await prisma.congregacao.findMany({
        where: { id: { in: ids } },
        select: { id: true, nome: true },
      });
      const nomes = new Map(congregacoes.map((c) => [c.id, c.nome]));
      comparativoCongregacoes = ids
        .map((id) => {
          const agg = porCongregacao.get(id)!;
          return {
            congregacaoId: id,
            nome: nomes.get(id) || 'Congregação',
            receitas: reais(agg.entradas),
            despesas: reais(agg.saidas),
            resultado: reais(agg.entradas - agg.saidas),
          };
        })
        .sort((a, b) => b.receitas - a.receitas);
    }

    return NextResponse.json({
      escopo: {
        isMaster: escopo.isMaster,
        modo: escopo.modo,
        congregacaoId: escopo.congregacaoId,
        congregacoes: escopo.congregacoes,
      },
      periodo: {
        mes: mesAtual,
        label: `${MESES[mes - 1]} de ${ano}`,
        inicio: inicioAtual.toISOString(),
        fim: fimAtual.toISOString(),
        anteriorInicio: inicioAnterior.toISOString(),
      },
      configuracao,
      saude,
      orcamento: {
        mes: mesAtual,
        itens: itensOrcamento,
        totalPrevisto: reais(itensOrcamento.reduce((acc, i) => acc + centavos(i.valorPrevisto), 0)),
        totalRealizado: reais(itensOrcamento.reduce((acc, i) => acc + centavos(i.realizado), 0)),
        excedidos: itensOrcamento.filter((i) => i.excedido).length,
      },
      comparativoCongregacoes,
      fechamento,
      saldoAcumulado,
      origemDados: 'EventoFinanceiro (livro-razão, regime de caixa)',
      atualizadoEm: agora.toISOString(),
      estimado: true,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('[financeiro/saude] erro:', error);
    return NextResponse.json({ error: 'Erro ao calcular saúde financeira' }, { status: 500 });
  }
}
