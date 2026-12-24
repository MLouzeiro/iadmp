/**
 * Financeiro v2 — setup idempotente (pode rodar várias vezes).
 * - Cria permissões financeiro:fechar|aprovar|recibos
 * - Vincula: ADMIN_IGREJA e PASTOR → fechar, aprovar, recibos; FINANCEIRO/TESOUREIRO → fechar, recibos
 * - Cria o plano de contas padrão em cada organização que ainda não tiver contas
 * Uso: node scripts/financeiro-v2-setup.js
 */
const { PrismaClient } = require('@prisma/client');
const PLANO = require('../src/data/plano-contas-padrao.json');

const prisma = new PrismaClient();
const NOVAS = ['fechar', 'aprovar', 'recibos'];
const VINCULOS = {
  ADMIN_IGREJA: ['fechar', 'aprovar', 'recibos'],
  PASTOR: ['fechar', 'aprovar', 'recibos'],
  FINANCEIRO: ['fechar', 'recibos'],
  TESOUREIRO: ['fechar', 'recibos'],
};

async function criarPlanoContas(organizacaoId) {
  const ids = {};
  for (const conta of PLANO) {
    const c = await prisma.contaContabil.upsert({
      where: { organizacaoId_codigo: { organizacaoId, codigo: conta.codigo } },
      update: {},
      create: { organizacaoId, codigo: conta.codigo, nome: conta.nome, tipo: conta.tipo, paiId: conta.pai ? ids[conta.pai] : null },
    });
    ids[conta.codigo] = c.id;
  }
}

async function main() {
  const perms = {};
  for (const acao of NOVAS) {
    perms[acao] = await prisma.permissao.upsert({
      where: { modulo_acao: { modulo: 'Financeiro', acao } },
      update: {},
      create: { modulo: 'Financeiro', acao, descricao: `${acao} Financeiro` },
    });
  }
  for (const [nome, acoes] of Object.entries(VINCULOS)) {
    const perfis = await prisma.perfil.findMany({ where: { nome } });
    for (const perfil of perfis) {
      for (const acao of acoes) {
        await prisma.perfilPermissao.upsert({
          where: { perfilId_permissaoId: { perfilId: perfil.id, permissaoId: perms[acao].id } },
          update: {},
          create: { perfilId: perfil.id, permissaoId: perms[acao].id },
        });
      }
      console.log(`Perfil ${nome}: ${acoes.join(', ')}`);
    }
  }
  const orgs = await prisma.organizacao.findMany({ select: { id: true, nome: true } });
  for (const org of orgs) {
    const total = await prisma.contaContabil.count({ where: { organizacaoId: org.id } });
    if (total === 0) {
      await criarPlanoContas(org.id);
      console.log(`Plano de contas criado: ${org.nome}`);
    }
  }
}

main()
  .catch((e) => { console.error(e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
