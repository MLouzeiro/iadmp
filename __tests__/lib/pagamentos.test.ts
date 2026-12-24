/**
 * @jest-environment node
 */
import { registrarPagamento, estornarPagamento, PagamentoError } from '@/lib/pagamentos';
import { prisma } from '@/lib/prisma';

const inscricaoFindUnique = jest.fn();
const inscricaoUpdate = jest.fn();
const efCreate = jest.fn();
const efAggregate = jest.fn();
const eventoUpdate = jest.fn();
const campanhaFindMany = jest.fn();
const campanhaUpdate = jest.fn();
const pagCreate = jest.fn();
const pagFindUnique = jest.fn();
const pagUpdate = jest.fn();

const txObj = {
  inscricao: { findUnique: inscricaoFindUnique, update: inscricaoUpdate },
  eventoFinanceiro: { create: efCreate, aggregate: efAggregate },
  fechamentoMensal: { findFirst: jest.fn().mockResolvedValue(null) },
  evento: { update: eventoUpdate },
  campanha: { findMany: campanhaFindMany, update: campanhaUpdate },
  pagamento: { create: pagCreate, findUnique: pagFindUnique, update: pagUpdate },
};

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn((globalThis as unknown as Record<string, unknown>).__tx)),
    inscricao: { findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__inscricaoFindUnique(...a) },
    eventoFinanceiro: {
      create: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efCreate(...a),
      aggregate: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efAggregate(...a),
    },
    evento: { update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__eventoUpdate(...a) },
    campanha: { findMany: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindMany(...a) },
    pagamento: {
      create: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagCreate(...a),
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagFindUnique(...a),
      update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagUpdate(...a),
    },
  },
}));

const INSCRICAO = {
  id: 'insc1',
  nome: 'Ana Silva',
  organizacaoId: 'org1',
  congregacaoId: 'cg1',
  eventoId: 'ev1',
  status: 'PENDENTE',
  valorPrevisto: '100',
  valorPago: '0',
  evento: { nome: 'Congresso de Jovens' },
};

beforeEach(() => {
  jest.clearAllMocks();
  inscricaoFindUnique.mockResolvedValue(INSCRICAO);
  inscricaoUpdate.mockResolvedValue({ id: 'insc1' });
  efCreate.mockResolvedValue({ id: 'ef1', valor: 50 });
  efAggregate.mockResolvedValue({ _sum: { valor: 50 } });
  eventoUpdate.mockResolvedValue({});
  campanhaFindMany.mockResolvedValue([]);
  pagCreate.mockResolvedValue({ id: 'pag1' });
  pagFindUnique.mockResolvedValue(null);
  pagUpdate.mockResolvedValue({ id: 'pag1', status: 'ESTORNADO' });
  (globalThis as unknown as Record<string, unknown>).__tx = txObj;
});

describe('registrarPagamento', () => {
  it('bloqueia recebimento com data em mês fechado (Financeiro v2)', async () => {
    pagFindUnique.mockResolvedValue({ id: 'pag-px', status: 'PENDENTE', eventoFinanceiroId: null, valor: '100', forma: 'PIX' });
    txObj.fechamentoMensal.findFirst.mockResolvedValueOnce({ id: 'f1' });

    await expect(
      registrarPagamento({
        inscricaoId: 'insc1',
        pagamentoExistenteId: 'pag-px',
        createdById: 'u1',
        organizacaoId: 'org1',
        congregacaoId: 'cg1',
        dataPagamento: new Date('2026-11-13T10:00:00Z'),
      })
    ).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/Período fechado/) });
    expect(efCreate).not.toHaveBeenCalled();
  });

  it('cria lancamento ENTRADA/INSCRICAO, quita pagamento e soma valorPago', async () => {
    pagFindUnique.mockResolvedValue({ id: 'pag-px', status: 'PENDENTE', eventoFinanceiroId: null, valor: '100', forma: 'PIX' });

    const result = await registrarPagamento({
      inscricaoId: 'insc1',
      pagamentoExistenteId: 'pag-px',
      createdById: 'u1',
      organizacaoId: 'org1',
      congregacaoId: 'cg1',
      dataPagamento: new Date('2026-11-13T10:00:00Z'),
    });

    expect(result.idempotente).toBe(false);
    expect(efCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          generoMovimentacao: 'ENTRADA',
          categoria: 'INSCRICAO',
          valor: 100,
          eventoId: 'ev1',
          quando: new Date('2026-11-13T10:00:00Z'),
        }),
      })
    );
    expect(pagUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pag-px' },
        data: expect.objectContaining({ status: 'PAGO', eventoFinanceiroId: 'ef1' }),
      })
    );
    expect(inscricaoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'insc1' },
        data: expect.objectContaining({ valorPago: { increment: 100 }, status: 'CONFIRMADA' }),
      })
    );
    expect(eventoUpdate).toHaveBeenCalled();
  });

  it('eh idempotente quando pagamento ja PAGO com lancamento vinculado', async () => {
    pagFindUnique.mockResolvedValue({ id: 'pag-px', status: 'PAGO', eventoFinanceiroId: 'ef1', valor: '100' });

    const result = await registrarPagamento({
      inscricaoId: 'insc1',
      pagamentoExistenteId: 'pag-px',
      createdById: 'u1',
      organizacaoId: 'org1',
    });

    expect(result.idempotente).toBe(true);
    expect(efCreate).not.toHaveBeenCalled();
    expect(pagCreate).not.toHaveBeenCalled();
    expect(inscricaoUpdate).not.toHaveBeenCalled();
  });

  it('pagamento PAGO legado (sem lancamento) cria lancamento sem somar valorPago', async () => {
    pagFindUnique.mockResolvedValue({ id: 'pag-px', status: 'PAGO', eventoFinanceiroId: null, valor: '100', forma: 'DINHEIRO' });
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, valorPago: '100' });

    await registrarPagamento({
      inscricaoId: 'insc1',
      pagamentoExistenteId: 'pag-px',
      createdById: 'u1',
      organizacaoId: 'org1',
    });

    expect(efCreate).toHaveBeenCalled();
    const updData = inscricaoUpdate.mock.calls[0][0].data;
    expect(updData.valorPago).toBeUndefined();
    expect(updData.status).toBe('CONFIRMADA');
  });

  it('cria novo pagamento quando nao ha pagamentoExistenteId', async () => {
    await registrarPagamento({
      inscricaoId: 'insc1',
      valor: 50,
      forma: 'DINHEIRO',
      createdById: 'u1',
      organizacaoId: 'org1',
      congregacaoId: 'cg1',
    });

    expect(pagCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          inscricaoId: 'insc1',
          status: 'PAGO',
          forma: 'DINHEIRO',
          eventoFinanceiroId: 'ef1',
        }),
      })
    );
  });

  it('lanca PagamentoError 400 para inscricao cancelada', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, status: 'CANCELADA' });

    await expect(
      registrarPagamento({ inscricaoId: 'insc1', valor: 50, forma: 'PIX', createdById: 'u1', organizacaoId: 'org1' })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('executa dentro de $transaction', async () => {
    await registrarPagamento({ inscricaoId: 'insc1', valor: 50, forma: 'PIX', createdById: 'u1', organizacaoId: 'org1' });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

describe('estornarPagamento', () => {
  const PAGO = {
    id: 'pag1',
    status: 'PAGO',
    valor: '100',
    inscricaoId: 'insc1',
    inscricao: {
      id: 'insc1',
      nome: 'Ana Silva',
      eventoId: 'ev1',
      status: 'CONFIRMADA',
      valorPrevisto: '100',
      valorPago: '100',
      evento: { nome: 'Congresso de Jovens' },
    },
  };

  it('cria lancamento SAIDA com marcador e reduz valorPago a zero', async () => {
    pagFindUnique.mockResolvedValue(PAGO);
    efAggregate.mockResolvedValue({ _sum: { valor: 0 } });

    const result = await estornarPagamento({
      pagamentoId: 'pag1',
      userId: 'u1',
      organizacaoId: 'org1',
      motivo: 'Duplicado',
    });

    expect(result.pagamento.status).toBe('ESTORNADO');
    expect(efCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          generoMovimentacao: 'SAIDA',
          categoria: 'OUTRO',
          valor: 100,
          eventoId: 'ev1',
          observacoes: 'Estorno do pagamento pag1',
        }),
      })
    );
    expect(inscricaoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'insc1' },
        data: expect.objectContaining({ valorPago: 0, status: 'PENDENTE' }),
      })
    );
  });

  it('eh idempotente: pagamento ja ESTORNADO nao cria nova saida', async () => {
    pagFindUnique.mockResolvedValue({ ...PAGO, status: 'ESTORNADO' });

    const result = await estornarPagamento({ pagamentoId: 'pag1', userId: 'u1', organizacaoId: 'org1' });

    expect(result.idempotente).toBe(true);
    expect(efCreate).not.toHaveBeenCalled();
  });

  it('lanca PagamentoError 400 para pagamento nao PAGO', async () => {
    pagFindUnique.mockResolvedValue({ ...PAGO, status: 'PENDENTE' });

    await expect(estornarPagamento({ pagamentoId: 'pag1', userId: 'u1', organizacaoId: 'org1' })).rejects.toMatchObject({ status: 400 });
  });

  it('lanca PagamentoError 404 quando pagamento nao existe', async () => {
    pagFindUnique.mockResolvedValue(null);

    await expect(estornarPagamento({ pagamentoId: 'xx', userId: 'u1', organizacaoId: 'org1' })).rejects.toBeInstanceOf(PagamentoError);
  });
});
