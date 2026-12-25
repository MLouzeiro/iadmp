import { Prisma } from '@prisma/client';
import { travarPeriodo } from '@/lib/financeiro-periodo';
import { chaveMesFortaleza } from '@/lib/financeiro-saude';

/**
 * Fechamento mensal de caixa por organização — cada igreja local (Financeiro v2).
 *
 * Regras (ITG 2002 / regime de caixa):
 * - Só fecha meses já encerrados (anteriores ao mês atual em Fortaleza).
 * - Ordem cronológica: com histórico, o mês anterior precisa estar FECHADO.
 *   O primeiro fechamento usa como saldo inicial a soma de todos os movimentos anteriores.
 * - Saldo final = saldo inicial + entradas − saídas (Decimal, sem ponto flutuante).
 * - Só o último mês fechado pode ser reaberto (mantém a cadeia de saldos íntegra).
 */

export class FechamentoError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'FechamentoError';
  }
}

type Decimalish = Prisma.Decimal | number | string | null | undefined;

interface FechamentoRegistro {
  id: string;
  organizacaoId?: string;
  anoMes: string;
  status: string;
  saldoFinal?: Decimalish;
}

export interface FechamentoTx {
  eventoFinanceiro: {
    aggregate: (args: {
      where: Record<string, unknown>;
      _sum: { valor: true };
    }) => Promise<{ _sum: { valor: Decimalish } }>;
  };
  fechamentoMensal: {
    findUnique: (args: { where: Record<string, unknown> }) => Promise<FechamentoRegistro | null>;
    findFirst: (args: {
      where: Record<string, unknown>;
      orderBy?: Record<string, 'asc' | 'desc'>;
    }) => Promise<FechamentoRegistro | null>;
    upsert: (args: {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => Promise<Record<string, unknown> & { id: string }>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<Record<string, unknown> & { id: string }>;
  };
}

const dec = (v: Decimalish) => new Prisma.Decimal(v ?? 0);

export function anoMesAnterior(anoMes: string): string {
  const [ano, mes] = anoMes.split('-').map(Number);
  return mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, '0')}`;
}

/** Intervalo [inicio, fim) do mês no fuso America/Fortaleza (UTC-3, sem horário de verão). */
export function intervaloMes(anoMes: string): { inicio: Date; fim: Date } {
  const [ano, mes] = anoMes.split('-').map(Number);
  return {
    inicio: new Date(Date.UTC(ano, mes - 1, 1, 3)),
    fim: new Date(Date.UTC(ano, mes, 1, 3)),
  };
}

async function somar(
  tx: FechamentoTx,
  organizacaoId: string,
  genero: 'ENTRADA' | 'SAIDA',
  quando: { gte?: Date; lt: Date }
) {
  const r = await tx.eventoFinanceiro.aggregate({
    where: { organizacaoId, generoMovimentacao: genero, quando },
    _sum: { valor: true },
  });
  return dec(r._sum.valor);
}

export async function fecharMes(
  tx: FechamentoTx,
  input: { organizacaoId: string; anoMes: string; userId: string; agora?: Date }
) {
  const { organizacaoId, anoMes, userId } = input;
  const agora = input.agora ?? new Date();
  // Mesma trava das escritas: ninguém grava neste período enquanto o mês é fechado.
  await travarPeriodo(tx, organizacaoId);

  if (anoMes >= chaveMesFortaleza(agora)) {
    throw new FechamentoError(400, 'Só é possível fechar meses já encerrados');
  }

  const existente = await tx.fechamentoMensal.findUnique({
    where: { organizacaoId_anoMes: { organizacaoId, anoMes } },
  });
  if (existente?.status === 'FECHADO') throw new FechamentoError(400, `O mês ${anoMes} já está fechado`);

  const posterior = await tx.fechamentoMensal.findFirst({
    where: { organizacaoId, status: 'FECHADO', anoMes: { gt: anoMes } },
  });
  if (posterior) {
    throw new FechamentoError(400, `Existe mês posterior fechado (${posterior.anoMes}); reabra-o primeiro`);
  }

  const { inicio, fim } = intervaloMes(anoMes);
  const anterior = await tx.fechamentoMensal.findFirst({
    where: { organizacaoId, anoMes: { lt: anoMes } },
    orderBy: { anoMes: 'desc' },
  });

  let saldoInicial: Prisma.Decimal;
  if (anterior) {
    const esperado = anoMesAnterior(anoMes);
    if (anterior.anoMes !== esperado || anterior.status !== 'FECHADO') {
      throw new FechamentoError(400, `Feche primeiro o mês ${esperado}`);
    }
    saldoInicial = dec(anterior.saldoFinal);
  } else {
    const entradasAntes = await somar(tx, organizacaoId, 'ENTRADA', { lt: inicio });
    const saidasAntes = await somar(tx, organizacaoId, 'SAIDA', { lt: inicio });
    saldoInicial = entradasAntes.minus(saidasAntes);
  }

  const totalEntradas = await somar(tx, organizacaoId, 'ENTRADA', { gte: inicio, lt: fim });
  const totalSaidas = await somar(tx, organizacaoId, 'SAIDA', { gte: inicio, lt: fim });
  const saldoFinal = saldoInicial.plus(totalEntradas).minus(totalSaidas);

  const valores = {
    saldoInicial,
    totalEntradas,
    totalSaidas,
    saldoFinal,
    status: 'FECHADO',
    fechadoPorId: userId,
    fechadoEm: agora,
  };

  return tx.fechamentoMensal.upsert({
    where: { organizacaoId_anoMes: { organizacaoId, anoMes } },
    create: { organizacaoId, anoMes, ...valores },
    update: valores,
  });
}

export async function reabrirMes(
  tx: FechamentoTx,
  input: { id: string; userId: string; motivo: string; agora?: Date }
) {
  const fechamento = await tx.fechamentoMensal.findUnique({ where: { id: input.id } });
  if (!fechamento) throw new FechamentoError(404, 'Fechamento não encontrado');
  if (fechamento.status !== 'FECHADO') throw new FechamentoError(400, 'Este mês não está fechado');

  const posterior = await tx.fechamentoMensal.findFirst({
    where: { organizacaoId: fechamento.organizacaoId, status: 'FECHADO', anoMes: { gt: fechamento.anoMes } },
  });
  if (posterior) {
    throw new FechamentoError(400, `Reabra primeiro o mês posterior (${posterior.anoMes})`);
  }

  return tx.fechamentoMensal.update({
    where: { id: input.id },
    data: {
      status: 'ABERTO',
      reabertoPorId: input.userId,
      reabertoEm: input.agora ?? new Date(),
      motivoReabertura: input.motivo,
    },
  });
}
