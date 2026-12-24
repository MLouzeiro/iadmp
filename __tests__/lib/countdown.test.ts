import { calcularTempoRestante, estadoContagem } from '@/lib/countdown';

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

describe('estadoContagem', () => {
  const inicio = new Date('2026-11-21T22:30:00.000Z'); // 21/11 19:30 Fortaleza

  it('estado FUTURO antes do instante exato de início', () => {
    const agora = new Date('2026-11-21T00:00:00.000Z');
    expect(estadoContagem(inicio, null, agora).estado).toBe('FUTURO');
  });

  it('estado AGORA exatamente no início', () => {
    expect(estadoContagem(inicio, null, new Date(inicio.getTime())).estado).toBe('AGORA');
  });

  it('estado AGORA em andamento até o término informado', () => {
    const fim = new Date('2026-11-22T01:00:00.000Z');
    expect(estadoContagem(inicio, fim, new Date('2026-11-21T23:00:00.000Z')).estado).toBe('AGORA');
    expect(estadoContagem(inicio, fim, new Date('2026-11-22T01:00:00.000Z')).estado).toBe('AGORA');
  });

  it('sem término, usa 3h depois do início como fim efetivo', () => {
    const { estado, fimEfetivo } = estadoContagem(inicio, null, new Date('2026-11-22T01:00:00.000Z'));
    expect(estado).toBe('AGORA');
    expect(fimEfetivo?.getTime()).toBe(inicio.getTime() + 3 * 60 * 60 * 1000);
    expect(estadoContagem(inicio, null, new Date('2026-11-22T01:30:01.000Z')).estado).toBe('ENCERRADO');
  });

  it('estado ENCERRADO depois do término', () => {
    const fim = new Date('2026-11-22T01:00:00.000Z');
    expect(estadoContagem(inicio, fim, new Date('2026-11-22T02:00:00.000Z')).estado).toBe('ENCERRADO');
  });

  it('início inválido ou ausente é ENCERRADO (nunca contagem inválida)', () => {
    expect(estadoContagem('data inválida', null, new Date()).estado).toBe('ENCERRADO');
    expect(estadoContagem(null, null, new Date()).estado).toBe('ENCERRADO');
  });

  it('encerrado quando a data civil (meia-noite UTC) já passou do fim do dia', () => {
    const diaPassado = '2025-04-20T00:00:00.000Z';
    expect(estadoContagem(diaPassado, null, new Date('2025-04-21T12:00:00.000Z')).estado).toBe('ENCERRADO');
  });
});
