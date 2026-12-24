/**
 * @jest-environment node
 */
import type { Prisma } from '@prisma/client';
import { atualizarTotaisEvento } from '@/lib/financeiro-calculo';

const aggregate = jest.fn();
const eventoUpdate = jest.fn();
const campanhaFindMany = jest.fn();
const campanhaUpdate = jest.fn();

function makeDb() {
  return {
    eventoFinanceiro: { aggregate },
    evento: { update: eventoUpdate },
    campanha: { findMany: campanhaFindMany, update: campanhaUpdate },
  } as unknown as Prisma.TransactionClient;
}

beforeEach(() => {
  jest.clearAllMocks();
  eventoUpdate.mockResolvedValue({});
  campanhaUpdate.mockResolvedValue({});
});

describe('atualizarTotaisEvento (multi-campanha)', () => {
  it('rateia lancamentos explicitos e joga os sem vinculo na principal', async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { valor: 250 } })
      .mockResolvedValueOnce({ _sum: { valor: 80 } })
      .mockResolvedValueOnce({ _sum: { valor: 100 } })
      .mockResolvedValueOnce({ _sum: { valor: 50 } });
    campanhaFindMany.mockResolvedValue([
      { id: 'c1', principal: true, valorArrecadado: 0 },
      { id: 'c2', principal: false, valorArrecadado: 0 },
    ]);

    const totais = await atualizarTotaisEvento(makeDb(), 'ev1');

    expect(totais).toEqual({ totalReceitas: 250, totalDespesas: 80 });
    expect(eventoUpdate).toHaveBeenCalledWith({
      where: { id: 'ev1' },
      data: { totalReceitas: 250, totalDespesas: 80 },
    });
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { valorArrecadado: 200 } });
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c2' }, data: { valorArrecadado: 50 } });
  });

  it('usa a primeira campanha como principal quando nenhuma esta marcada', async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { valor: 250 } })
      .mockResolvedValueOnce({ _sum: { valor: 0 } })
      .mockResolvedValueOnce({ _sum: { valor: 100 } })
      .mockResolvedValueOnce({ _sum: { valor: 50 } });
    campanhaFindMany.mockResolvedValue([
      { id: 'c1', principal: false, valorArrecadado: 0 },
      { id: 'c2', principal: false, valorArrecadado: 0 },
    ]);

    await atualizarTotaisEvento(makeDb(), 'ev1');

    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { valorArrecadado: 200 } });
    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c2' }, data: { valorArrecadado: 50 } });
  });

  it('campanha unica recebe 100% das entradas mesmo com lancamentos antigos sem vinculo', async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { valor: 300 } })
      .mockResolvedValueOnce({ _sum: { valor: 0 } })
      .mockResolvedValueOnce({ _sum: { valor: 0 } });
    campanhaFindMany.mockResolvedValue([{ id: 'c1', principal: true, valorArrecadado: 0 }]);

    await atualizarTotaisEvento(makeDb(), 'ev1');

    expect(campanhaUpdate).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { valorArrecadado: 300 } });
  });

  it('nao atualiza campanha sem variacao de valor', async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { valor: 100 } })
      .mockResolvedValueOnce({ _sum: { valor: 0 } })
      .mockResolvedValueOnce({ _sum: { valor: 100 } });
    campanhaFindMany.mockResolvedValue([{ id: 'c1', principal: true, valorArrecadado: 100 }]);

    await atualizarTotaisEvento(makeDb(), 'ev1');

    expect(campanhaUpdate).not.toHaveBeenCalled();
  });

  it('evento sem campanhas atualiza apenas os totais', async () => {
    aggregate
      .mockResolvedValueOnce({ _sum: { valor: 90 } })
      .mockResolvedValueOnce({ _sum: { valor: 10 } });
    campanhaFindMany.mockResolvedValue([]);

    await atualizarTotaisEvento(makeDb(), 'ev1');

    expect(eventoUpdate).toHaveBeenCalledWith({
      where: { id: 'ev1' },
      data: { totalReceitas: 90, totalDespesas: 10 },
    });
    expect(campanhaUpdate).not.toHaveBeenCalled();
  });
});
