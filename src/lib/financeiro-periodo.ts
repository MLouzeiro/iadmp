import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { chaveMesFortaleza } from '@/lib/financeiro-saude';

/**
 * Trava de período (Financeiro v2).
 * A unidade do fechamento é a ORGANIZAÇÃO (cada igreja local): vale para todos os
 * lançamentos dela, com ou sem congregação. Um mês está travado se ele OU algum mês
 * posterior estiver FECHADO: não aceita criar, editar, excluir ou estornar lançamentos.
 */
export const PERIODO_FECHADO = 'PERIODO_FECHADO';
export const MENSAGEM_PERIODO_FECHADO =
  'Período fechado: este mês já foi fechado. Peça a reabertura ao responsável para alterar.';

type FechamentoClient = {
  fechamentoMensal: {
    findFirst: (args: {
      where: { organizacaoId: string; anoMes: { gte: string }; status: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
};

/** Mês contábil (YYYY-MM) de uma data, no fuso da igreja (America/Fortaleza). */
export function anoMesDe(data: Date): string {
  return chaveMesFortaleza(data);
}

export async function periodoFechado(
  organizacaoId: string | null | undefined,
  data: Date,
  client: FechamentoClient = prisma as unknown as FechamentoClient
): Promise<boolean> {
  if (!organizacaoId) return false;
  const fechamento = await client.fechamentoMensal.findFirst({
    // Fechado = o próprio mês ou qualquer mês posterior já fechado (a cadeia de
    // saldos depende de todo o histórico até o último fechamento).
    where: { organizacaoId, anoMes: { gte: anoMesDe(data) }, status: 'FECHADO' },
    select: { id: true },
  });
  return !!fechamento;
}

export async function assertPeriodoAberto(
  organizacaoId: string | null | undefined,
  data: Date,
  client?: FechamentoClient
): Promise<void> {
  if (await periodoFechado(organizacaoId, data, client)) throw new Error(PERIODO_FECHADO);
}

export function periodoFechadoResponse() {
  return NextResponse.json({ error: MENSAGEM_PERIODO_FECHADO }, { status: 400 });
}
