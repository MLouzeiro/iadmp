import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo, filtroEscopo, type EscopoSessao } from '@/lib/escopo';

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

type PeriodoTipo = '7' | '30' | 'trimestre' | 'ano';

/** Data civil de hoje em America/Fortaleza como YYYY-MM-DD. */
function hojeFortalezaISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date());
}

interface Janela {
  inicio: Date;
  fim: Date;
  label: string;
}

/** Janela do período (regime de CAIXA: baseada em `quando`), limites em meia-noite UTC da data civil de Fortaleza. */
function janelaPeriodo(periodo: PeriodoTipo): Janela {
  const [y, m, d] = hojeFortalezaISO().split('-').map(Number);
  const hoje = Date.UTC(y, m - 1, d);
  const DIA = 86400000;
  if (periodo === '7') {
    return { inicio: new Date(hoje - 6 * DIA), fim: new Date(hoje + DIA), label: 'Últimos 7 dias' };
  }
  if (periodo === '30') {
    return { inicio: new Date(hoje - 29 * DIA), fim: new Date(hoje + DIA), label: 'Últimos 30 dias' };
  }
  if (periodo === 'trimestre') {
    return { inicio: new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3, 1)), fim: new Date(hoje + DIA), label: 'Trimestre atual' };
  }
  return { inicio: new Date(Date.UTC(y, 0, 1)), fim: new Date(hoje + DIA), label: 'Ano atual' };
}

function paraCentavos(v: string | number | bigint | { toString(): string } | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'bigint' ? Number(v) : parseFloat(String(v));
  if (!isFinite(n)) return 0;
  return Math.round(n * 100);
}

function centavosParaReais(c: number): number {
  return Math.round(c) / 100;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar relatórios financeiros' }, { status: 403 });

    const escopo: EscopoSessao = await getEscopo(request);
    const { searchParams } = new URL(request.url);
    const periodoParam = searchParams.get('periodo');
    const periodo: PeriodoTipo =
      periodoParam === '7' || periodoParam === '30' || periodoParam === 'trimestre' || periodoParam === 'ano'
        ? periodoParam
        : '30';

    const janela = janelaPeriodo(periodo);
    const where: Record<string, unknown> = {
      ...filtroEscopo(escopo),
      quando: { gte: janela.inicio, lt: janela.fim },
    };

    const lancamentos = await prisma.eventoFinanceiro.findMany({
      where,
      select: { valor: true, generoMovimentacao: true, categoria: true, quando: true },
    });

    let entradaCents = 0;
    let saidaCents = 0;
    const porMesMap = new Map<string, { entradas: number; saidas: number }>();
    const porCategoriaMap = new Map<string, { entradas: number; saidas: number }>();

    const pushMes = (d: Date, genero: string, cents: number) => {
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const atual = porMesMap.get(key) || { entradas: 0, saidas: 0 };
      if (genero === 'ENTRADA') atual.entradas += cents;
      else atual.saidas += cents;
      porMesMap.set(key, atual);
    };

    for (const l of lancamentos) {
      const cents = paraCentavos(l.valor);
      const genero = l.generoMovimentacao === 'SAIDA' ? 'SAIDA' : 'ENTRADA';
      if (genero === 'ENTRADA') entradaCents += cents;
      else saidaCents += cents;

      pushMes(l.quando, genero, cents);

      const cat = porCategoriaMap.get(l.categoria) || { entradas: 0, saidas: 0 };
      if (genero === 'ENTRADA') cat.entradas += cents;
      else cat.saidas += cents;
      porCategoriaMap.set(l.categoria, cat);
    }

    // Série mensal completa do período (meses sem movimento entram zerados)
    const porMes: { mes: string; label: string; entradas: number; saidas: number }[] = [];
    const cursor = new Date(Date.UTC(janela.inicio.getUTCFullYear(), janela.inicio.getUTCMonth(), 1));
    while (cursor.getTime() <= janela.fim.getTime()) {
      const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
      const agg = porMesMap.get(key) || { entradas: 0, saidas: 0 };
      porMes.push({
        mes: key,
        label: `${MESES_ABREV[cursor.getUTCMonth()]}/${String(cursor.getUTCFullYear()).slice(2)}`,
        entradas: centavosParaReais(agg.entradas),
        saidas: centavosParaReais(agg.saidas),
      });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    const porCategoria = Array.from(porCategoriaMap.entries())
      .map(([categoria, agg]) => ({
        categoria,
        entradas: centavosParaReais(agg.entradas),
        saidas: centavosParaReais(agg.saidas),
      }))
      .sort((a, b) => b.entradas + b.saidas - (a.entradas + a.saidas));

    let novosMembros: number | null = null;
    const podeVerMembros = await hasPermission(user.id, 'membros', 'visualizar');
    if (podeVerMembros) {
      novosMembros = await prisma.membro.count({
        where: { ...filtroEscopo(escopo), dataEntrada: { gte: janela.inicio, lt: janela.fim } },
      });
    }

    return NextResponse.json({
      periodo: {
        tipo: periodo,
        label: janela.label,
        inicio: janela.inicio.toISOString(),
        fim: janela.fim.toISOString(),
      },
      kpis: {
        entradas: centavosParaReais(entradaCents),
        saidas: centavosParaReais(saidaCents),
        saldo: centavosParaReais(entradaCents - saidaCents),
        novosMembros,
      },
      porMes,
      porCategoria,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error?.message === 'FORBIDDEN') return NextResponse.json({ error: 'Registro fora do seu escopo de congregação' }, { status: 403 });
    console.error('[relatorios] erro:', error);
    return NextResponse.json({ error: 'Erro ao gerar relatório financeiro' }, { status: 500 });
  }
}
