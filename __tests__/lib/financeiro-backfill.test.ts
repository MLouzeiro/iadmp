/**
 * @jest-environment node
 */
import { executarBackfill, MARCA_ESTORNO } from '../../prisma/backfill-financeiro';

const pagFindMany = jest.fn();
const pagUpdate = jest.fn();
const efFindFirst = jest.fn();
const efCreate = jest.fn();
const efAggregate = jest.fn();
const eventoUpdate = jest.fn();
const campanhaFindMany = jest.fn();
const campanhaUpdate = jest.fn();

function makePrisma() {
  return {
    pagamento: {
      findMany: (...a: unknown[]) => pagFindMany(...a),
      update: (...a: unknown[]) => pagUpdate(...a),
    },
    eventoFinanceiro: {
      findFirst: (...a: unknown[]) => efFindFirst(...a),
      create: efCreate,
      aggregate: efAggregate,
    },
    evento: { update: eventoUpdate },
    campanha: { findMany: campanhaFindMany, update: campanhaUpdate },
    $transaction: (fn: (tx: unknown) => unknown) => fn(makePrisma()),
  };
}

const PAGO_ORFAO = {
  id: 'pag-1',
  status: 'PAGO',
  valor: '150',
  organizacaoId: 'org1',
  congregacaoId: 'cg1',
  dataPagamento: new Date('2026-11-01T12:00:00Z'),
  updatedAt: new Date('2026-11-01T12:00:00Z'),
  eventoFinanceiroId: null,
  inscricao: { id: 'insc-1', nome: 'Ana', eventoId: 'ev1', evento: { nome: 'Congresso' } },
};

const ESTORNADO_SEM_SAIDA = {
  id: 'pag-2',
  status: 'ESTORNADO',
  valor: '150',
  organizacaoId: 'org1',
  congregacaoId: 'cg1',
  dataPagamento: new Date('2026-11-01T12:00:00Z'),
  updatedAt: new Date('2026-11-02T12:00:00Z'),
  eventoFinanceiroId: null,
  inscricao: { id: 'insc-1', nome: 'Ana', eventoId: 'ev1', evento: { nome: 'Congresso' } },
};

beforeEach(() => {
  jest.clearAllMocks();
  efCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: `ef-${efCreate.mock.calls.length}`, ...data }));
  efAggregate.mockResolvedValue({ _sum: { valor: 300 } });
  efFindFirst.mockResolvedValue(null);
  campanhaFindMany.mockResolvedValue([]);
  pagUpdate.mockResolvedValue({});
  eventoUpdate.mockResolvedValue({});
  campanhaUpdate.mockResolvedValue({});
});

describe('executarBackfill', () => {
  it('dry-run lista o plano sem escrever nada', async () => {
    pagFindMany
      .mockResolvedValueOnce([PAGO_ORFAO])
      .mockResolvedValueOnce([ESTORNADO_SEM_SAIDA]);
    const logs: string[] = [];

    const result = await executarBackfill(makePrisma(), { dryRun: true, log: (m) => logs.push(m) });

    expect(result).toEqual({ entradas: 1, saidas: 1, eventosAfetados: 0, pulados: 0 });
    expect(efCreate).not.toHaveBeenCalled();
    expect(pagUpdate).not.toHaveBeenCalled();
    expect(eventoUpdate).not.toHaveBeenCalled();
    expect(logs.some((l) => l.includes('[DRY-RUN]'))).toBe(true);
    expect(logs.some((l) => l.includes('Inscrição — Congresso — Ana'))).toBe(true);
  });

  it('cria ENTRADA vinculada ao pagamento e SAIDA com marcador de estorno', async () => {
    pagFindMany.mockResolvedValueOnce([PAGO_ORFAO]).mockResolvedValueOnce([ESTORNADO_SEM_SAIDA]);

    const result = await executarBackfill(makePrisma(), {});

    expect(result).toEqual({ entradas: 1, saidas: 1, eventosAfetados: 1, pulados: 0 });
    expect(efCreate).toHaveBeenCalledTimes(2);

    const entrada = efCreate.mock.calls[0][0].data;
    expect(entrada.generoMovimentacao).toBe('ENTRADA');
    expect(entrada.categoria).toBe('INSCRICAO');
    expect(entrada.valor).toBe(150);
    expect(entrada.eventoId).toBe('ev1');
    expect(entrada.quando).toEqual(new Date('2026-11-01T12:00:00Z'));

    expect(pagUpdate).toHaveBeenCalledWith({ where: { id: 'pag-1' }, data: { eventoFinanceiroId: 'ef-1' } });

    const saida = efCreate.mock.calls[1][0].data;
    expect(saida.generoMovimentacao).toBe('SAIDA');
    expect(saida.observacoes).toBe(MARCA_ESTORNO('pag-2'));
  });

  it('recalcula totals do evento e da campanha vinculada', async () => {
    pagFindMany.mockResolvedValueOnce([PAGO_ORFAO]).mockResolvedValueOnce([]);
    campanhaFindMany.mockResolvedValue([{ id: 'c1', principal: true, valorArrecadado: 0 }]);

    await executarBackfill(makePrisma(), {});

    expect(eventoUpdate).toHaveBeenCalledWith({ where: { id: 'ev1' }, data: { totalReceitas: 300, totalDespesas: 300 } });
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { valorArrecadado: 300 } });
  });

  it('segunda execucao e idempotente (nada a fazer)', async () => {
    pagFindMany.mockResolvedValueOnce([]).mockResolvedValueOnce([ESTORNADO_SEM_SAIDA]);
    efFindFirst.mockResolvedValue({ id: 'ef-antigo' });

    const result = await executarBackfill(makePrisma(), {});

    expect(result).toEqual({ entradas: 0, saidas: 0, eventosAfetados: 0, pulados: 0 });
    expect(efCreate).not.toHaveBeenCalled();
  });

  it('ignora pagamentos sem inscricao vinculada', async () => {
    pagFindMany.mockResolvedValueOnce([{ ...PAGO_ORFAO, inscricao: null }]).mockResolvedValueOnce([]);

    const result = await executarBackfill(makePrisma(), {});

    expect(result).toEqual({ entradas: 0, saidas: 0, eventosAfetados: 0, pulados: 0 });
    expect(efCreate).not.toHaveBeenCalled();
  });
});
