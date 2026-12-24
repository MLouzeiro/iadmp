import { marcarCerimoniaComoRealizada } from '@/lib/batismos';
import { prisma } from '@/lib/prisma';

jest.mock('@/lib/prisma', () => ({ prisma: { $transaction: jest.fn() } }));

describe('marcarCerimoniaComoRealizada', () => {
  it('marca candidatos como batizados e grava data no cadastro do membro', async () => {
    const cerimonia = { id: 'c1', status: 'CONFIRMADO', candidatos: [{ membroId: 'm1' }, { membroId: null }] };
    const tx = {
      batismoCerimonia: {
        findUnique: jest.fn().mockResolvedValue(cerimonia),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...cerimonia, ...data })),
      },
      batismoCandidato: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      membro: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    (prisma.$transaction as jest.Mock).mockImplementation((fn) => fn(tx));

    await marcarCerimoniaComoRealizada('c1');

    expect(tx.batismoCandidato.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { cerimoniaId: 'c1' }, data: expect.objectContaining({ status: 'BATIZADO', dataBatismo: expect.any(Date) }) }));
    expect(tx.membro.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['m1'] } }, data: { dataBatismo: expect.any(Date) } }));
    expect(tx.batismoCerimonia.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c1' }, data: { status: 'REALIZADO' } }));
  });
});
