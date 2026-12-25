import { Prisma } from '@prisma/client';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { emissorPara, type TipoDocumento } from '@/lib/documentos/emissor';
import { anoMesDe } from '@/lib/financeiro-periodo';
import { valorPorExtenso } from '@/lib/extenso';

/**
 * Recibos numerados (Financeiro v2, Sprint 4).
 * - Só ENTRADA de DIZIMO, OFERTA ou DOACAO gera recibo; um recibo EMITIDO por lançamento.
 * - Número sequencial por organização, tipo e ano (do lançamento), reservado na mesma
 *   transação da emissão: se algo falhar, nada é gravado e o número não se perde.
 *   O UPDATE atômico do contador trava a linha, então emissões simultâneas esperam a vez.
 * - Cancelar exige motivo e nunca libera o número.
 */
export const CATEGORIAS_COM_RECIBO = ['DIZIMO', 'OFERTA', 'DOACAO'] as const;

export const AVISO_RECIBO =
  'Doações a igrejas não são dedutíveis do Imposto de Renda da pessoa física. Este recibo comprova a contribuição.';

type Decimalish = Prisma.Decimal | number | string | { toString(): string };

export interface LancamentoRecibo {
  id: string;
  organizacaoId: string;
  generoMovimentacao: string;
  categoria: string;
  valor: Decimalish;
  quando: Date;
  descricao: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tx = {
  $executeRaw?: (q: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
  sequenciaDocumento: { upsert: (a: any) => Promise<{ ultimo: number }> };
  documentoEmitido: {
    findFirst: (a: any) => Promise<any>;
    create: (a: any) => Promise<any>;
    updateMany: (a: any) => Promise<{ count: number }>;
    findUnique: (a: any) => Promise<any>;
  };
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const NOME_CATEGORIA: Record<string, string> = { DIZIMO: 'Dízimo', OFERTA: 'Oferta', DOACAO: 'Doação' };

/** Reserva o próximo número (UPSERT atômico: INSERT ... ON CONFLICT DO UPDATE ultimo = ultimo + 1). */
export async function proximoNumero(tx: Tx, organizacaoId: string, tipo: string, ano: number): Promise<number> {
  const seq = await tx.sequenciaDocumento.upsert({
    where: { organizacaoId_tipo_ano: { organizacaoId, tipo, ano } },
    create: { organizacaoId, tipo, ano, ultimo: 1 },
    update: { ultimo: { increment: 1 } },
    select: { ultimo: true },
  });
  return seq.ultimo;
}

export function validarDocumentoContribuinte(doc: string | null | undefined): string | null {
  if (!doc) return null;
  const d = doc.replace(/\D/g, '');
  if (!d) return null;
  if (d.length !== 11 && d.length !== 14) throw new ErroFinanceiro(400, 'Documento do contribuinte deve ser CPF (11 dígitos) ou CNPJ (14 dígitos)');
  return d;
}

export async function emitirRecibo(
  tx: Tx,
  lancamento: LancamentoRecibo,
  input: {
    userId: string;
    contribuinteNome: string;
    contribuinteDocumento?: string | null;
    membroId?: string | null;
    tipo?: TipoDocumento;
  }
) {
  const tipo = input.tipo ?? 'RECIBO';
  const emissor = emissorPara(tipo);
  emissor.verificarDisponivel(); // NFS-e: 400 antes de reservar número

  if (lancamento.generoMovimentacao !== 'ENTRADA' || !(CATEGORIAS_COM_RECIBO as readonly string[]).includes(lancamento.categoria)) {
    throw new ErroFinanceiro(400, 'Só dízimos, ofertas e doações recebidos geram recibo');
  }
  const nome = input.contribuinteNome.trim();
  if (!nome) throw new ErroFinanceiro(400, 'Informe o nome do contribuinte');
  const documento = validarDocumentoContribuinte(input.contribuinteDocumento);

  const ativo = await tx.documentoEmitido.findFirst({
    where: { eventoFinanceiroId: lancamento.id, status: 'EMITIDO' },
    select: { id: true, numero: true, ano: true },
  });
  if (ativo) throw new ErroFinanceiro(400, `Este lançamento já tem o recibo nº ${ativo.numero}/${ativo.ano}; cancele-o para emitir outro`);

  const ano = Number(anoMesDe(lancamento.quando).slice(0, 4));
  const numero = await proximoNumero(tx, lancamento.organizacaoId, tipo, ano);
  const valor = new Prisma.Decimal(lancamento.valor.toString()).toFixed(2);
  const descricao = `${NOME_CATEGORIA[lancamento.categoria] ?? lancamento.categoria}: ${lancamento.descricao}`;
  const externo = await emissor.emitir({
    organizacaoId: lancamento.organizacaoId,
    numero,
    ano,
    valor,
    contribuinteNome: nome,
    contribuinteDocumento: documento,
    descricao,
  });

  return tx.documentoEmitido.create({
    data: {
      organizacaoId: lancamento.organizacaoId,
      tipo,
      ano,
      numero,
      eventoFinanceiroId: lancamento.id,
      membroId: input.membroId || null,
      contribuinteNome: nome,
      contribuinteDocumento: documento,
      valor,
      descricao,
      status: 'EMITIDO',
      emitidoPorId: input.userId,
      provedor: externo.provedor,
      protocoloExterno: externo.protocoloExterno,
    },
  });
}

export async function cancelarRecibo(tx: Tx, recibo: { id: string; status: string }, input: { userId: string; motivo: string }) {
  if (recibo.status === 'CANCELADO') throw new ErroFinanceiro(400, 'Este recibo já foi cancelado');
  const motivo = input.motivo?.trim();
  if (!motivo) throw new ErroFinanceiro(400, 'Informe o motivo do cancelamento');
  const { count } = await tx.documentoEmitido.updateMany({
    where: { id: recibo.id, status: 'EMITIDO' },
    data: { status: 'CANCELADO', motivoCancelamento: motivo, canceladoEm: new Date(), canceladoPorId: input.userId },
  });
  if (count !== 1) throw new ErroFinanceiro(409, 'O recibo mudou de situação; atualize a tela');
  return tx.documentoEmitido.findUnique({ where: { id: recibo.id } });
}

export function serializarRecibo(d: Record<string, unknown>) {
  const valor = d.valor === null || d.valor === undefined ? 0 : Number((d.valor as { toString(): string }).toString());
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null) ?? null);
  return {
    ...d,
    valor,
    valorExtenso: valorPorExtenso(valor),
    numeroFormatado: `${String(d.numero).padStart(6, '0')}/${d.ano}`,
    canceladoEm: iso(d.canceladoEm),
    createdAt: iso(d.createdAt),
    updatedAt: iso(d.updatedAt),
    aviso: AVISO_RECIBO,
  };
}
