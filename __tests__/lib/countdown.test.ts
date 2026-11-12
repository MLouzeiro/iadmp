import { calcularTempoRestante } from '@/lib/countdown';

describe('calcularTempoRestante', () => {
  it('divide o tempo restante em dias, horas, minutos e segundos', () => {
    const agora = new Date('2026-01-01T00:00:00.000Z');
    const alvo = new Date('2026-01-03T04:05:06.000Z');
    expect(calcularTempoRestante(alvo, agora)).toMatchObject({
      dias: 2,
      horas: 4,
      minutos: 5,
      segundos: 6,
    });
  });

  it('retorna null quando o evento já começou ou a data não é válida', () => {
    const agora = new Date('2026-01-01T00:00:00.000Z');
    expect(calcularTempoRestante('2025-12-31T23:59:59.000Z', agora)).toBeNull();
    expect(calcularTempoRestante('data inválida', agora)).toBeNull();
  });
});
