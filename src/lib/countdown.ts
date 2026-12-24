export interface TempoRestante {
  dias: number;
  horas: number;
  minutos: number;
  segundos: number;
  totalMs: number;
}

export function calcularTempoRestante(alvo: Date | string, agora = new Date()): TempoRestante | null {
  const alvoMs = typeof alvo === 'string' ? new Date(alvo).getTime() : alvo.getTime();
  const totalMs = alvoMs - agora.getTime();
  if (!Number.isFinite(totalMs) || totalMs <= 0) return null;
  const totalSegundos = Math.floor(totalMs / 1000);
  return {
    dias: Math.floor(totalSegundos / 86400),
    horas: Math.floor((totalSegundos % 86400) / 3600),
    minutos: Math.floor((totalSegundos % 3600) / 60),
    segundos: totalSegundos % 60,
    totalMs,
  };
}

export type EstadoContagem = 'FUTURO' | 'AGORA' | 'ENCERRADO';

const DURACAO_PADRAO_MS = 3 * 60 * 60 * 1000;

function paraInstante(valor: Date | string | null | undefined): Date | null {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : new Date(valor);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Estado do evento em relação a `agora`:
 * - FUTURO: antes do instante exato de início.
 * - AGORA: do início até `fim` (ou até 3h depois do início quando não há término).
 * - ENCERRADO: depois do término.
 * Início inválido/ausente é tratado como ENCERRADO (nunca exibir contagem inválida).
 */
export function estadoContagem(
  inicio: Date | string | null | undefined,
  fim: Date | string | null | undefined,
  agora: Date
): { estado: EstadoContagem; fimEfetivo: Date | null } {
  const inicioMs = paraInstante(inicio);
  if (!inicioMs) return { estado: 'ENCERRADO', fimEfetivo: null };
  const fimMs = paraInstante(fim) ?? new Date(inicioMs.getTime() + DURACAO_PADRAO_MS);
  if (agora.getTime() < inicioMs.getTime()) return { estado: 'FUTURO', fimEfetivo: fimMs };
  if (agora.getTime() <= fimMs.getTime()) return { estado: 'AGORA', fimEfetivo: fimMs };
  return { estado: 'ENCERRADO', fimEfetivo: fimMs };
}
