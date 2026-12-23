import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { tabelaFiscalSchema } from '@/lib/validations';
import { lerCorpo } from '@/lib/validacao-http';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { serializarTabela, PrebendaError } from '@/lib/prebenda';
import sugerida from '@/data/tabela-fiscal-sugerida.json';

/** Tabelas fiscais são nacionais: qualquer aprovador lê, só o SUPER_ADMIN grava e confere. */
export async function GET() {
  try {
    await exigirPermissaoFinanceira('aprovar', 'Sem permissão para a prebenda (exige financeiro:aprovar)');
    const tabelas = await prisma.tabelaFiscal.findMany({ orderBy: { ano: 'desc' } });
    return NextResponse.json(tabelas.map(serializarTabela));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar tabelas fiscais');
  }
}

/**
 * Cria ou atualiza a tabela de um ano. `{ "usarSugestao": true }` carrega a sugestão
 * de `src/data/tabela-fiscal-sugerida.json` como NÃO conferida.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para a prebenda (exige financeiro:aprovar)');
    if (user.role !== 'SUPER_ADMIN') throw new PrebendaError(403, 'Somente o MASTER altera a tabela fiscal (vale para todas as igrejas)');

    const corpo = await lerCorpo(request, z.looseObject({ usarSugestao: z.boolean().optional() }));
    const usarSugestao = corpo.usarSugestao === true;
    const dados = tabelaFiscalSchema.parse(usarSugestao ? { ...sugerida, conferida: false } : corpo);

    const data = {
      faixasIrrf: dados.faixasIrrf as unknown as Prisma.InputJsonValue,
      deducaoDependente: dados.deducaoDependente,
      descontoSimplificado: dados.descontoSimplificado,
      redutor: (dados.redutor ?? Prisma.JsonNull) as Prisma.InputJsonValue | typeof Prisma.JsonNull,
      minimoRetencao: dados.minimoRetencao,
      inssAliquota: dados.inssAliquota,
      inssTeto: dados.inssTeto,
      prazos: dados.prazos as unknown as Prisma.InputJsonValue,
      conferida: dados.conferida,
      conferidaPorId: dados.conferida ? user.id : null,
      conferidaEm: dados.conferida ? new Date() : null,
      observacoes: dados.observacoes ?? null,
    };
    const antes = await prisma.tabelaFiscal.findUnique({ where: { ano: dados.ano } });
    if (usarSugestao && antes) throw new PrebendaError(400, `A tabela de ${dados.ano} já existe; edite-a em vez de carregar a sugestão`);

    const tabela = await prisma.tabelaFiscal.upsert({
      where: { ano: dados.ano },
      create: { ano: dados.ano, ...data },
      update: data,
    });
    await writeAudit({
      userId: user.id,
      acao: antes ? 'UPDATE' : 'CREATE',
      entidade: 'TabelaFiscal',
      entidadeId: tabela.id,
      antes: antes ? serializarTabela(antes) : undefined,
      depois: serializarTabela(tabela),
      req: request,
    });
    return NextResponse.json(serializarTabela(tabela), { status: antes ? 200 : 201 });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao salvar tabela fiscal');
  }
}
