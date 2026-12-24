import { prisma } from '@/lib/prisma';

export async function marcarCerimoniaComoRealizada(cerimoniaId: string) {
  return prisma.$transaction(async (tx) => {
    const cerimonia = await tx.batismoCerimonia.findUnique({
      where: { id: cerimoniaId },
      include: { candidatos: true },
    });
    if (!cerimonia) throw new Error('NOT_FOUND');
    if (cerimonia.status === 'CANCELADO') throw new Error('INVALID_STATUS');

    const dataBatismo = new Date();
    await tx.batismoCandidato.updateMany({
      where: { cerimoniaId },
      data: { status: 'BATIZADO', dataBatismo },
    });
    const membros = cerimonia.candidatos.flatMap((candidato) => candidato.membroId ? [candidato.membroId] : []);
    if (membros.length) {
      await tx.membro.updateMany({ where: { id: { in: membros } }, data: { dataBatismo } });
    }
    return tx.batismoCerimonia.update({
      where: { id: cerimoniaId },
      data: { status: 'REALIZADO' },
      include: { candidatos: true },
    });
  });
}
