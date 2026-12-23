import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { chaveMesFortaleza } from '@/lib/financeiro-saude';

/**
 * Trava de período (Financeiro v2).
 * Um mês está travado se ele OU algum mês posterior estiver FECHADO
 * (FechamentoMensal): não aceita criar, editar, excluir ou estornar lançamentos.
 * Lançamentos sem congregação não são travados (o fechamento é por congregação).
 */
export const PERIODO_FECHADO = 'PERIODO_FECHADO';
export const MENSAGEM_PERIODO_FECHADO =
  'Período fechado: este mês já foi fechado. Peça a reabertura ao responsável para alterar.';

type FechamentoClient = {
  fechamentoMensal: {
    findFirst: (args: {
      where: { congregacaoId: string; anoMes: { gte: string }; status: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
};

/** Mês contábil (YYYY-MM) de uma data, no fuso da igreja (America/Fortaleza). */
export function anoMesDe(data: Date): string {
  return chaveMesFortaleza(data);
}

export async function periodoFechado(
  congregacaoId: string | null | undefined,
  data: Date,
  client: FechamentoClient = prisma as unknown as FechamentoClient
): Promise<boolean> {
  if (!congregacaoId) return false;
  const fechamento = await client.fechamentoMensal.findFirst({
    // Fechado = o próprio mês ou qualquer mês posterior já fechado (a cadeia de
    // saldos depende de todo o histórico até o último fechamento).
    where: { congregacaoId, anoMes: { gte: anoMesDe(data) }, status: 'FECHADO' },
    select: { id: true },
  });
  return !!fechamento;
}

export async function assertPeriodoAberto(
  congregacaoId: string | null | undefined,
  data: Date,
  client?: FechamentoClient
): Promise<void> {
  if (await periodoFechado(congregacaoId, data, client)) throw new Error(PERIODO_FECHADO);
}

export function periodoFechadoResponse() {
  return NextResponse.json({ error: MENSAGEM_PERIODO_FECHADO }, { status: 400 });
}
