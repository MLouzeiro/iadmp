/**
 * Backfill do livro-razão a partir de Pagamentos órfãos.
 *
 * Decisão: EventoFinanceiro é o livro-razão ÚNICO de receitas/despesas.
 * Inscricao.valorPago e Pagamento são controle operacional.
 *
 * O que faz:
 *  1. Pagamento PAGO sem eventoFinanceiroId  -> cria EventoFinanceiro ENTRADA
 *     (categoria INSCRICAO) e vincula via eventoFinanceiroId.
 *  2. Pagamento ESTORNADO sem saída          -> cria EventoFinanceiro SAÍDA
 *     (categoria OUTRO, descrição "Estorno de inscrição ...", observações
 *     "Estorno do pagamento {id}" — marcador usado para idempotência).
 *  3. Recalcula Evento.totalReceitas/totalDespesas e Campanha.valorArrecadado
 *     a partir do livro-razão para todos os eventos afetados.
 *
 * Idempotente: pode rodar quantas vezes quiser — nada é criado duas vezes.
 *
 * Uso:
 *   node prisma/backfill-financeiro.js --dry-run   # só imprime o que faria
 *   node prisma/backfill-financeiro.js             # aplica (após aprovar o dry-run)
 */

const MARCA_ESTORNO = (pagamentoId) => `Estorno do pagamento ${pagamentoId}`;

function arredondar2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function valorNumerico(v) {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : 0;
}

async function coletarPlanos(prisma) {
  const planos = [];

  const pagos = await prisma.pagamento.findMany({
    where: {
      status: 'PAGO',
      eventoFinanceiroId: null,
    },
    include: {
      inscricao: {
        select: {
          id: true,
          nome: true,
          eventoId: true,
          evento: { select: { nome: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  for (const pagamento of pagos) {
    if (!pagamento.inscricao) continue; // sem inscrição vinculada, não dá para contextualizar
    planos.push({
      tipo: 'ENTRADA',
      pagamentoId: pagamento.id,
      inscricaoId: pagamento.inscricao.id,
      eventoId: pagamento.inscricao.eventoId,
      organizacaoId: pagamento.organizacaoId,
      congregacaoId: pagamento.congregacaoId,
      valor: valorNumerico(pagamento.valor),
      quando: pagamento.dataPagamento ?? pagamento.updatedAt,
      descricao: `Inscrição — ${pagamento.inscricao.evento.nome} — ${pagamento.inscricao.nome}`,
      responsavel: pagamento.inscricao.nome,
      dados: {
        organizacaoId: pagamento.organizacaoId,
        congregacaoId: pagamento.congregacaoId,
        descricao: `Inscrição — ${pagamento.inscricao.evento.nome} — ${pagamento.inscricao.nome}`,
        valor: valorNumerico(pagamento.valor),
        quando: pagamento.dataPagamento ?? pagamento.updatedAt,
        generoMovimentacao: 'ENTRADA',
        categoria: 'INSCRICAO',
        eventoId: pagamento.inscricao.eventoId,
        responsavel: pagamento.inscricao.nome,
      },
    });
  }

  const estornados = await prisma.pagamento.findMany({
    where: { status: 'ESTORNADO' },
    include: {
      inscricao: {
        select: {
          id: true,
          nome: true,
          eventoId: true,
          evento: { select: { nome: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  for (const pagamento of estornados) {
    const jaTemSaida = await prisma.eventoFinanceiro.findFirst({
      where: { generoMovimentacao: 'SAIDA', observacoes: MARCA_ESTORNO(pagamento.id) },
      select: { id: true },
    });
    if (jaTemSaida) continue;
    if (!pagamento.inscricao) continue;

    planos.push({
      tipo: 'SAIDA',
      pagamentoId: pagamento.id,
      inscricaoId: pagamento.inscricao.id,
      eventoId: pagamento.inscricao.eventoId,
      organizacaoId: pagamento.organizacaoId,
      congregacaoId: pagamento.congregacaoId,
      valor: valorNumerico(pagamento.valor),
      quando: pagamento.updatedAt,
      descricao: `Estorno de inscrição — ${pagamento.inscricao.evento.nome} — ${pagamento.inscricao.nome}`,
      responsavel: pagamento.inscricao.nome,
      dados: {
        organizacaoId: pagamento.organizacaoId,
        congregacaoId: pagamento.congregacaoId,
        descricao: `Estorno de inscrição — ${pagamento.inscricao.evento.nome} — ${pagamento.inscricao.nome}`,
        valor: valorNumerico(pagamento.valor),
        quando: pagamento.updatedAt,
        generoMovimentacao: 'SAIDA',
        categoria: 'OUTRO',
        eventoId: pagamento.inscricao.eventoId,
        responsavel: pagamento.inscricao.nome,
        observacoes: MARCA_ESTORNO(pagamento.id),
      },
    });
  }

  return planos;
}

/**
 * Executa o backfill. `dryRun` apenas imprime o plano; nada é escrito.
 * Retorna { entradas, saidas, eventosAfetados, pulados }.
 */
async function executarBackfill(prisma, { dryRun = false, log = console.log } = {}) {
  const planos = await coletarPlanos(prisma);
  const entradas = planos.filter((p) => p.tipo === 'ENTRADA');
  const saidas = planos.filter((p) => p.tipo === 'SAIDA');

  log(dryRun ? '[DRY-RUN] Plano de backfill:' : 'Aplicando backfill:');
  log(`  - ENTRADAS a criar (Pagamento PAGO sem lançamento): ${entradas.length}`);
  log(`  - SAÍDAS a criar (Pagamento ESTORNADO sem saída):   ${saidas.length}`);

  for (const plano of [...entradas, ...saidas]) {
    log(
      `    [${plano.tipo}] ${plano.quando instanceof Date ? plano.quando.toISOString().slice(0, 10) : String(plano.quando)} · ${plano.descricao} · ${plano.valor.toFixed(2)} (pagamento ${plano.pagamentoId})`
    );
  }

  if (dryRun) {
    log('[DRY-RUN] Nada foi escrito.');
    return { entradas: entradas.length, saidas: saidas.length, eventosAfetados: 0, pulados: 0 };
  }

  const eventosAfetados = new Set();
  let aplicados = 0;

  for (const plano of planos) {
    await prisma.$transaction(async (tx) => {
      if (plano.tipo === 'ENTRADA') {
        const lancamento = await tx.eventoFinanceiro.create({ data: plano.dados });
        await tx.pagamento.update({
          where: { id: plano.pagamentoId },
          data: { eventoFinanceiroId: lancamento.id },
        });
      } else {
        await tx.eventoFinanceiro.create({ data: plano.dados });
      }
      if (plano.eventoId) eventosAfetados.add(plano.eventoId);
    });
    aplicados += 1;
  }

  for (const eventoId of eventosAfetados) {
    const [entradasSum, saidasSum] = await Promise.all([
      prisma.eventoFinanceiro.aggregate({
        where: { eventoId, generoMovimentacao: 'ENTRADA' },
        _sum: { valor: true },
      }),
      prisma.eventoFinanceiro.aggregate({
        where: { eventoId, generoMovimentacao: 'SAIDA' },
        _sum: { valor: true },
      }),
    ]);
    const totalReceitas = arredondar2(valorNumerico(entradasSum._sum.valor));
    const totalDespesas = arredondar2(valorNumerico(saidasSum._sum.valor));
    await prisma.evento.update({
      where: { id: eventoId },
      data: { totalReceitas, totalDespesas },
    });
    const campanhas = await prisma.campanha.findMany({
      where: { eventoId },
      select: { id: true, principal: true, valorArrecadado: true },
      orderBy: [{ principal: 'desc' }, { createdAt: 'asc' }],
    });
    if (campanhas.length > 0) {
      const explicito = new Map();
      let totalExplicito = 0;
      for (const campanha of campanhas) {
        const soma = await prisma.eventoFinanceiro.aggregate({
          where: { eventoId, campanhaId: campanha.id, generoMovimentacao: 'ENTRADA' },
          _sum: { valor: true },
        });
        const valor = arredondar2(valorNumerico(soma._sum.valor));
        explicito.set(campanha.id, valor);
        totalExplicito += valor;
      }
      const semVinculo = arredondar2(Math.max(0, totalReceitas - totalExplicito));
      const principal = campanhas.find((campanha) => campanha.principal);

      for (const campanha of campanhas) {
        let valorFinal = campanhas.length === 1 ? totalReceitas : explicito.get(campanha.id) || 0;
        if (campanhas.length > 1 && principal?.id === campanha.id) {
          valorFinal = arredondar2(valorFinal + semVinculo);
        }
        if (valorNumerico(campanha.valorArrecadado) !== valorFinal) {
          await prisma.campanha.update({
            where: { id: campanha.id },
            data: { valorArrecadado: valorFinal },
          });
        }
      }
    }
  }

  log(`Backfill concluído: ${aplicados} lançamento(s) criado(s), ${eventosAfetados.size} evento(s) recalculado(s).`);
  return {
    entradas: entradas.length,
    saidas: saidas.length,
    eventosAfetados: eventosAfetados.size,
    pulados: 0,
  };
}

module.exports = { executarBackfill, coletarPlanos, MARCA_ESTORNO };

if (require.main === module) {
  (async () => {
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    const dryRun = process.argv.includes('--dry-run');
    try {
      await executarBackfill(prisma, { dryRun });
      if (dryRun) {
        console.log('\nRevise o plano acima. Para aplicar, rode sem --dry-run.');
      }
    } catch (err) {
      console.error('Erro no backfill:', err);
      process.exitCode = 1;
    } finally {
      await prisma.$disconnect();
    }
  })();
}
