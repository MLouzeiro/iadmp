/**
 * @jest-environment node
 */
import {
  anoMesDe,
  assertPeriodoAberto,
  periodoFechado,
  PERIODO_FECHADO,
} from '@/lib/financeiro-periodo';
import { parseDataFinanceira, paraInputDate } from '@/lib/datas';

function clienteCom(fechado: boolean) {
  const findFirst = jest.fn().mockResolvedValue(fechado ? { id: 'f1' } : null);
  return { client: { fechamentoMensal: { findFirst } }, findFirst };
}

describe('financeiro-periodo', () => {
  describe('anoMesDe', () => {
    it('usa o fuso de Fortaleza (UTC-3) para definir o mês', () => {
      // 01/02 02:00 UTC ainda é 31/01 em Fortaleza
      expect(anoMesDe(new Date('2026-02-01T02:00:00.000Z'))).toBe('2026-01');
      expect(anoMesDe(new Date('2026-02-01T12:00:00.000Z'))).toBe('2026-02');
    });
  });

  describe('parseDataFinanceira (competência do dia 1 e do último dia)', () => {
    it('lançamento do dia 1 pertence ao próprio mês e exibe a mesma data', () => {
      const d = parseDataFinanceira('2026-06-01');
      expect(anoMesDe(d)).toBe('2026-06');
      expect(paraInputDate(d)).toBe('2026-06-01');
    });

    it('lançamento do dia 31 não vaza para o mês seguinte', () => {
      const d = parseDataFinanceira('2026-05-31');
      expect(anoMesDe(d)).toBe('2026-05');
      expect(paraInputDate(d)).toBe('2026-05-31');
    });
  });

  describe('periodoFechado', () => {
    it('trava o mês da data e todo mês anterior ao último fechamento', async () => {
      const { client, findFirst } = clienteCom(true);
      await expect(periodoFechado('c1', new Date('2026-03-15T12:00:00Z'), client)).resolves.toBe(true);
      expect(findFirst).toHaveBeenCalledWith({
        where: { congregacaoId: 'c1', anoMes: { gte: '2026-03' }, status: 'FECHADO' },
        select: { id: true },
      });
    });

    it('retorna false quando não há fechamento', async () => {
      const { client } = clienteCom(false);
      await expect(periodoFechado('c1', new Date('2026-03-15T12:00:00Z'), client)).resolves.toBe(false);
    });

    it('lançamento sem congregação não é travado', async () => {
      const { client, findFirst } = clienteCom(true);
      await expect(periodoFechado(null, new Date(), client)).resolves.toBe(false);
      expect(findFirst).not.toHaveBeenCalled();
    });
  });

  describe('assertPeriodoAberto', () => {
    it('lança PERIODO_FECHADO quando o mês está fechado', async () => {
      const { client } = clienteCom(true);
      await expect(assertPeriodoAberto('c1', new Date(), client)).rejects.toThrow(PERIODO_FECHADO);
    });

    it('não lança quando o mês está aberto', async () => {
      const { client } = clienteCom(false);
      await expect(assertPeriodoAberto('c1', new Date(), client)).resolves.toBeUndefined();
    });
  });
});
