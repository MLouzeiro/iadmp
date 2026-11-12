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
