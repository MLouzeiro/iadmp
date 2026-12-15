export const DIA_MS = 24 * 60 * 60 * 1000;
const OFFSET_FORTALEZA_MS = 3 * 60 * 60 * 1000;

export function slotDiarioFortaleza(agora: Date | number = Date.now()): number {
  const ms = typeof agora === 'number' ? agora : agora.getTime();
  return Math.floor((ms - OFFSET_FORTALEZA_MS) / DIA_MS);
}

export function janelaDiariaFortaleza(agora: Date | number = Date.now()): {
  slot: number;
  inicio: Date;
  proximoEm: Date;
} {
  const slot = slotDiarioFortaleza(agora);
  const inicio = new Date(slot * DIA_MS + OFFSET_FORTALEZA_MS);
  return {
    slot,
    inicio,
    proximoEm: new Date(inicio.getTime() + DIA_MS),
  };
}
