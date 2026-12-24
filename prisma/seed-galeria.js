const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const IMAGENS = Array.from({ length: 15 }, (_, i) => `/images/iadmp/Galeria/gallery${i + 1}.jpg`);

async function main() {
  const org = await prisma.organizacao.findFirst({
    where: { ativo: true },
    select: { id: true, nome: true },
    orderBy: { createdAt: 'asc' },
  });

  if (!org) {
    console.error('Nenhuma organização ativa encontrada.');
    process.exit(1);
  }

  console.log(`Populando galeria da organização: ${org.nome} (${org.id})`);

  let criados = 0;
  for (let i = 0; i < IMAGENS.length; i++) {
    const url = IMAGENS[i];
    const existe = await prisma.galeriaItem.findFirst({
      where: { organizacaoId: org.id, url },
      select: { id: true },
    });
    if (existe) continue;

    await prisma.galeriaItem.create({
      data: {
        organizacaoId: org.id,
        url,
        ordem: i,
        classArquivo: 'FOTO',
      },
    });
    criados++;
  }

  console.log(`Galeria populada: ${criados} novos itens.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
