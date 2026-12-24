/**
 * @jest-environment node
 */
import { DIA_MS, janelaDiariaFortaleza, slotDiarioFortaleza } from '@/lib/versiculos';

describe('versiculos diários (Fortaleza/UTC-3)', () => {
  it('troca o slot exatamente à meia-noite de Fortaleza', () => {
    const antes = new Date('2026-06-10T02:59:59.999Z');
    const depois = new Date('2026-06-10T03:00:00.000Z');

    expect(slotDiarioFortaleza(antes)).toBe(slotDiarioFortaleza(new Date('2026-06-10T00:00:00.000Z')));
    expect(slotDiarioFortaleza(depois)).toBe(slotDiarioFortaleza(antes) + 1);
  });

  it('não troca o versículo ao meio-dia local (evita rotação a cada 12h)', () => {
    const manha = new Date('2026-06-10T12:00:00.000Z');
    const tarde = new Date('2026-06-10T21:00:00.000Z');

    expect(slotDiarioFortaleza(manha)).toBe(slotDiarioFortaleza(tarde));
  });

  it('retorna início e próximo versículo na meia-noite seguinte de Fortaleza', () => {
    const janela = janelaDiariaFortaleza(new Date('2026-06-10T15:30:00.000Z'));

    expect(janela.inicio.toISOString()).toBe('2026-06-10T03:00:00.000Z');
    expect(janela.proximoEm.toISOString()).toBe('2026-06-11T03:00:00.000Z');
    expect(janela.proximoEm.getTime() - janela.inicio.getTime()).toBe(DIA_MS);
  });

  it('aceita timestamp numérico', () => {
    const agora = new Date('2026-06-10T15:30:00.000Z').getTime();
    expect(slotDiarioFortaleza(agora)).toBe(slotDiarioFortaleza(new Date(agora)));
  });
});
