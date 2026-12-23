/**
 * @jest-environment node
 */
import {
  anoMesAnterior,
  intervaloMes,
  fecharMes,
  reabrirMes,
  FechamentoError,
  type FechamentoTx,
} from '@/lib/financeiro-fechamento';

const AGORA = new Date('2026-04-15T12:00:00.000Z'); // mês atual = 2026-04

function criarTx(opts: {
  existente?: Record<string, unknown> | null;
  posterior?: Record<string, unknown> | null;
  anterior?: Record<string, unknown> | null;
  somas?: { entrada?: number; saida?: number; entradaAntes?: number; saidaAntes?: number };
} = {}) {
  const somas = { entrada: 0, saida: 0, entradaAntes: 0, saidaAntes: 0, ...opts.somas };
  const aggregate = jest.fn(async (args: { where: { generoMovimentacao: string; quando: { gte?: Date; lt: Date } } }) => {
    const antes = !args.where.quando.gte;
    const entrada = args.where.generoMovimentacao === 'ENTRADA';
    const v = antes ? (entrada ? somas.entradaAntes : somas.saidaAntes) : entrada ? somas.entrada : somas.saida;
    return { _sum: { valor: v } };
  });
  const findFirst = jest.fn(async (args: { where: { anoMes: { gt?: string; lt?: string } } }) => {
    if (args.where.anoMes.gt) return opts.posterior ?? null;
    return opts.anterior ?? null;
  });
  const upsert = jest.fn(async (args: { create: Record<string, unknown> }) => ({ id: 'f1', ...args.create }));
  const update = jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'f1', ...(opts.existente || {}), ...args.data }));
  const tx = {
    eventoFinanceiro: { aggregate },
    fechamentoMensal: {
      findUnique: jest.fn().mockResolvedValue(opts.existente ?? null),
      findFirst,
      upsert,
      update,
    },
  };
  return { tx: tx as unknown as FechamentoTx, aggregate, upsert, update };
}

const base = { organizacaoId: 'org1', userId: 'u1', agora: AGORA };

describe('financeiro-fechamento', () => {
  describe('helpers de mês', () => {
    it('anoMesAnterior vira o ano em janeiro', () => {
      expect(anoMesAnterior('2026-01')).toBe('2025-12');
      expect(anoMesAnterior('2026-03')).toBe('2026-02');
    });

    it('intervaloMes usa meia-noite de Fortaleza (03:00 UTC)', () => {
      const { inicio, fim } = intervaloMes('2026-12');
      expect(inicio.toISOString()).toBe('2026-12-01T03:00:00.000Z');
      expect(fim.toISOString()).toBe('2027-01-01T03:00:00.000Z');
    });
  });

  describe('fecharMes', () => {
    it('primeiro fechamento: saldo inicial = movimentos anteriores; final = inicial + entradas − saídas', async () => {
      const { tx, upsert } = criarTx({ somas: { entradaAntes: 1000.1, saidaAntes: 200.05, entrada: 500.3, saida: 100.2 } });
      const r = await fecharMes(tx, { ...base, anoMes: '2026-03' });
      const dados = upsert.mock.calls[0][0].create as Record<string, { toString(): string }>;
      expect(dados.saldoInicial.toString()).toBe('800.05');
      expect(dados.totalEntradas.toString()).toBe('500.3');
      expect(dados.totalSaidas.toString()).toBe('100.2');
      expect(dados.saldoFinal.toString()).toBe('1200.15');
      expect(dados.status).toBe('FECHADO');
      expect(dados.fechadoPorId).toBe('u1');
      expect(r.id).toBe('f1');
      expect(dados.organizacaoId).toBe('org1');
    });

    it('usa o saldo final do mês anterior fechado como saldo inicial', async () => {
      const { tx, upsert, aggregate } = criarTx({
        anterior: { anoMes: '2026-02', status: 'FECHADO', saldoFinal: 300 },
        somas: { entrada: 50, saida: 20 },
      });
      await fecharMes(tx, { ...base, anoMes: '2026-03' });
      const dados = upsert.mock.calls[0][0].create as Record<string, { toString(): string }>;
      expect(dados.saldoInicial.toString()).toBe('300');
      expect(dados.saldoFinal.toString()).toBe('330');
      // não precisa somar o histórico anterior
      expect(aggregate).toHaveBeenCalledTimes(2);
    });

    it('não fecha o mês atual nem meses futuros', async () => {
      const { tx } = criarTx();
      await expect(fecharMes(tx, { ...base, anoMes: '2026-04' })).rejects.toThrow(/encerrados/);
      await expect(fecharMes(tx, { ...base, anoMes: '2026-05' })).rejects.toThrow(FechamentoError);
    });

    it('não fecha mês já fechado', async () => {
      const { tx } = criarTx({ existente: { id: 'f0', anoMes: '2026-03', status: 'FECHADO' } });
      await expect(fecharMes(tx, { ...base, anoMes: '2026-03' })).rejects.toThrow(/já está fechado/);
    });

    it('exige o mês anterior fechado quando já existe histórico de fechamentos', async () => {
      const { tx } = criarTx({ anterior: { anoMes: '2026-01', status: 'FECHADO', saldoFinal: 10 } });
      await expect(fecharMes(tx, { ...base, anoMes: '2026-03' })).rejects.toThrow(/2026-02/);
    });

    it('não fecha se o mês anterior foi reaberto', async () => {
      const { tx } = criarTx({ anterior: { anoMes: '2026-02', status: 'ABERTO', saldoFinal: 10 } });
      await expect(fecharMes(tx, { ...base, anoMes: '2026-03' })).rejects.toThrow(/2026-02/);
    });

    it('não fecha se houver mês posterior fechado', async () => {
      const { tx } = criarTx({ posterior: { anoMes: '2026-03', status: 'FECHADO' } });
      await expect(fecharMes(tx, { ...base, anoMes: '2026-02' })).rejects.toThrow(/posterior/);
    });

    it('refecha um mês reaberto recalculando os valores', async () => {
      const { tx, upsert } = criarTx({
        existente: { id: 'f1', anoMes: '2026-03', status: 'ABERTO' },
        anterior: { anoMes: '2026-02', status: 'FECHADO', saldoFinal: 0 },
        somas: { entrada: 10, saida: 0 },
      });
      await fecharMes(tx, { ...base, anoMes: '2026-03' });
      expect((upsert.mock.calls[0][0] as unknown as { update: Record<string, { toString(): string }> }).update.status).toBe('FECHADO');
      expect((upsert.mock.calls[0][0] as unknown as { update: Record<string, { toString(): string }> }).update.saldoFinal.toString()).toBe('10');
    });
  });

  describe('reabrirMes', () => {
    it('reabre o último mês fechado registrando quem e por quê', async () => {
      const { tx, update } = criarTx({ existente: { id: 'f1', organizacaoId: 'org1', anoMes: '2026-03', status: 'FECHADO' } });
      await reabrirMes(tx, { id: 'f1', userId: 'u2', motivo: 'Lançamento esquecido', agora: AGORA });
      expect(update).toHaveBeenCalledWith({
        where: { id: 'f1' },
        data: { status: 'ABERTO', reabertoPorId: 'u2', reabertoEm: AGORA, motivoReabertura: 'Lançamento esquecido' },
      });
    });

    it('não reabre se houver mês posterior fechado', async () => {
      const { tx } = criarTx({
        existente: { id: 'f1', organizacaoId: 'org1', anoMes: '2026-02', status: 'FECHADO' },
        posterior: { anoMes: '2026-03', status: 'FECHADO' },
      });
      await expect(reabrirMes(tx, { id: 'f1', userId: 'u2', motivo: 'x'.repeat(12) })).rejects.toThrow(/posterior/);
    });

    it('não reabre mês que não está fechado', async () => {
      const { tx } = criarTx({ existente: { id: 'f1', organizacaoId: 'org1', anoMes: '2026-02', status: 'ABERTO' } });
      await expect(reabrirMes(tx, { id: 'f1', userId: 'u2', motivo: 'x'.repeat(12) })).rejects.toThrow(/não está fechado/);
    });

    it('404 quando o fechamento não existe', async () => {
      const { tx } = criarTx();
      await expect(reabrirMes(tx, { id: 'nada', userId: 'u2', motivo: 'x'.repeat(12) })).rejects.toMatchObject({ status: 404 });
    });
  });
});
