/**
 * Financeiro v2 — corrige a competência de lançamentos antigos (rodar UMA vez,
 * com autorização, ANTES do primeiro fechamento mensal em produção).
 *
 * Lançamentos com data informada eram gravados à meia-noite UTC; em Fortaleza
 * (UTC-3) isso é 21h do dia anterior, e os do dia 1 caíam no mês anterior.
 * Este script move esses registros para 15:00 UTC (meio-dia em Fortaleza),
 * preservando o dia exibido. Só afeta registros com hora exatamente 00:00:00.000 UTC.
 *
 * Uso:  node scripts/financeiro-v2-corrigir-datas.js           (simulação, só conta)
 *       node scripts/financeiro-v2-corrigir-datas.js --aplicar (executa)
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const aplicar = process.argv.includes('--aplicar');

async function main() {
  const filtro = `date_trunc('day', "quando") = "quando"`;
  const [{ total }] = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM "EventoFinanceiro" WHERE ${filtro}`
  );
  console.log(`Lançamentos à meia-noite UTC: ${total}`);
  const fechados = await prisma.fechamentoMensal.count({ where: { status: 'FECHADO' } });
  if (fechados > 0) {
    console.error(`Abortado: já existem ${fechados} meses fechados. Corrigir datas agora alteraria saldos fechados.`);
    process.exitCode = 1;
    return;
  }
  if (!aplicar) {
    console.log('Simulação: nada alterado. Rode com --aplicar para corrigir.');
    return;
  }
  const alterados = await prisma.$transaction((tx) =>
    tx.$executeRawUnsafe(
      `UPDATE "EventoFinanceiro" SET "quando" = "quando" + interval '15 hours' WHERE ${filtro}`
    )
  );
  console.log(`Corrigidos: ${alterados}`);
}

main()
  .catch((e) => { console.error(e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
