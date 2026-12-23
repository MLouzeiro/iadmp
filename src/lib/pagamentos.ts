import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { atualizarTotaisEvento, valorNumerico } from '@/lib/financeiro-calculo';
import { periodoFechado, MENSAGEM_PERIODO_FECHADO } from '@/lib/financeiro-periodo';

/**
 * PONTO ÚNICO de escrita de pagamentos de inscrição.
 *
 * Livro-razão único: toda receita/despesa é um EventoFinanceiro.
 * Inscricao.valorPago e Pagamento são controle operacional.
 *
 * Toda função aqui roda em prisma.$transaction (mais de uma escrita).
 */

export type FormaPagamentoValor =
  | 'DINHEIRO' | 'PIX' | 'CARTAO' | 'TRANSFERENCIA' | 'BOLETO' | 'OUTRO';

export class PagamentoError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'PagamentoError';
    this.status = status;
  }
}

export interface RegistrarPagamentoInput {
  inscricaoId: string;
  createdById: string;
  /** Organização para o EventoFinanceiro (do escopo da sessão). */
  organizacaoId: string;
  /** Congregação para o EventoFinanceiro (do escopo da sessão). */
  congregacaoId?: string | null;
  /** Obrigatório quando não há pagamentoExistenteId (novo recebimento). */
  valor?: number;
  forma?: FormaPagamentoValor;
  dataPagamento?: Date;
  observacoes?: string | null;
  /**
   * Pagamento já existente (ex.: PIX pendente do site) a ser quitado.
   * Idempotente: se o Pagamento já está PAGO com eventoFinanceiroId,
   * nada é criado nem somado novamente.
   */
  pagamentoExistenteId?: string | null;
}

export interface RegistroPagamentoResultado {
  pagamento: {
    id: string;
    valor: number;
    forma: string;
    status: string;
    eventoFinanceiroId: string | null;
  };
  /** Lançamento ENTRADA criado agora; null quando idempotente. */
  lancamento: { id: string; valor: number } | null;
  inscricao: unknown;
  idempotente: boolean;
}

export interface EstornarPagamentoInput {
  pagamentoId: string;
  userId: string;
  organizacaoId: string;
  congregacaoId?: string | null;
  motivo?: string | null;
}

export interface EstornoResultado {
  pagamento: { id: string; status: string };
  /** Lançamento SAÍDA criado; null quando o pagamento já estava estornado. */
  saida: { id: string; valor: number } | null;
  inscricao: unknown;
  idempotente: boolean;
}

export async function registrarPagamento(
  input: RegistrarPagamentoInput
): Promise<RegistroPagamentoResultado> {
  return prisma.$transaction(async (tx) => {
    const inscricao = await tx.inscricao.findUnique({
      where: { id: input.inscricaoId },
      select: {
        id: true,
        nome: true,
        status: true,
        eventoId: true,
        valorPrevisto: true,
        valorPago: true,
        evento: { select: { nome: true } },
      },
    });
    if (!inscricao) throw new PagamentoError(404, 'Inscrição não encontrada');
    if (inscricao.status === 'CANCELADA') {
      throw new PagamentoError(400, 'Inscrição cancelada; não é possível registrar pagamento');
    }

    let pagamentoExistente: {
      id: string;
      valor: Prisma.Decimal | number;
      forma: FormaPagamentoValor;
      status: string;
      eventoFinanceiroId: string | null;
      dataPagamento: Date | null;
    } | null = null;

    if (input.pagamentoExistenteId) {
      pagamentoExistente = await tx.pagamento.findUnique({
        where: { id: input.pagamentoExistenteId },
        select: {
          id: true,
          valor: true,
          forma: true,
          status: true,
          eventoFinanceiroId: true,
          dataPagamento: true,
        },
      });
      if (!pagamentoExistente) throw new PagamentoError(404, 'Pagamento não encontrado');
      if (pagamentoExistente.status === 'ESTORNADO') {
        throw new PagamentoError(400, 'Pagamento estornado; registre um novo recebimento');
      }
      if (pagamentoExistente.status === 'PAGO' && pagamentoExistente.eventoFinanceiroId) {
        // Idempotência: este pagamento já está no livro-razão.
        const atualizada = await tx.inscricao.findUnique({
          where: { id: inscricao.id },
          include: {
            membro: { select: { id: true, nome: true } },
            pagamentos: { select: { id: true, valor: true, forma: true, status: true, dataPagamento: true } },
          },
        });
        return {
          pagamento: { ...pagamentoExistente, valor: valorNumerico(pagamentoExistente.valor) },
          lancamento: null,
          inscricao: atualizada,
          idempotente: true,
        };
      }
    }

    const valor = pagamentoExistente
      ? valorNumerico(pagamentoExistente.valor)
      : Number(input.valor ?? 0);
    if (!(valor > 0)) {
      throw new PagamentoError(400, 'Valor do pagamento deve ser maior que zero');
    }

    // Legado: Pagamento PAGO sem lançamento — valorPago já contava este valor;
    // cria apenas o lançamento que faltava, sem somar de novo.
    const legadoPago = pagamentoExistente?.status === 'PAGO';

    const forma = (pagamentoExistente?.forma ?? input.forma ?? 'DINHEIRO') as FormaPagamentoValor;
    const dataPagamento =
      input.dataPagamento ??
      pagamentoExistente?.dataPagamento ??
      new Date();
    const descricao = `Inscrição — ${inscricao.evento.nome} — ${inscricao.nome}`;

    if (await periodoFechado(input.congregacaoId ?? null, dataPagamento, tx)) {
      throw new PagamentoError(400, MENSAGEM_PERIODO_FECHADO);
    }

    // Regime de CAIXA: o recebimento gera lançamento no livro-razão na data do pagamento.
    const lancamento = await tx.eventoFinanceiro.create({
      data: {
        organizacaoId: input.organizacaoId,
        congregacaoId: input.congregacaoId ?? null,
        descricao,
        valor,
        quando: dataPagamento,
        generoMovimentacao: 'ENTRADA',
        categoria: 'INSCRICAO',
        eventoId: inscricao.eventoId,
        responsavel: inscricao.nome,
        observacoes: input.observacoes ?? null,
      },
      select: { id: true, valor: true },
    });

    let pagamento: { id: string; valor: number; forma: string; status: string; eventoFinanceiroId: string | null };
    if (pagamentoExistente) {
      const pago = await tx.pagamento.update({
        where: { id: pagamentoExistente.id },
        data: {
          status: 'PAGO',
          dataPagamento,
          eventoFinanceiroId: lancamento.id,
        },
        select: { id: true, valor: true, forma: true, status: true, eventoFinanceiroId: true },
      });
      pagamento = { id: pago.id, valor: valorNumerico(pago.valor), forma: pago.forma, status: pago.status, eventoFinanceiroId: pago.eventoFinanceiroId };
    } else {
      const criado = await tx.pagamento.create({
        data: {
          organizacaoId: input.organizacaoId,
          congregacaoId: input.congregacaoId ?? null,
          inscricaoId: inscricao.id,
          eventoFinanceiroId: lancamento.id,
          descricao,
          valor,
          forma,
          status: 'PAGO',
          dataPagamento,
          observacoes: input.observacoes ?? null,
          createdById: input.createdById,
        },
        select: { id: true, valor: true, forma: true, status: true, eventoFinanceiroId: true },
      });
      pagamento = { id: criado.id, valor: valorNumerico(criado.valor), forma: criado.forma, status: criado.status, eventoFinanceiroId: criado.eventoFinanceiroId };
    }

    const totalPago = Number(inscricao.valorPago || 0) + (legadoPago ? 0 : valor);
    const previsto = inscricao.valorPrevisto != null ? Number(inscricao.valorPrevisto) : valor;
    const quitada = totalPago >= previsto;

    const inscricaoData: Prisma.InscricaoUncheckedUpdateInput = {};
    if (!legadoPago) inscricaoData.valorPago = { increment: valor };
    if (quitada && inscricao.status !== 'CONFIRMADA' && inscricao.status !== 'REALIZADA') {
      inscricaoData.status = 'CONFIRMADA';
    }

    const inscricaoAtualizada = await tx.inscricao.update({
      where: { id: inscricao.id },
      data: inscricaoData,
      include: {
        membro: { select: { id: true, nome: true } },
        pagamentos: { select: { id: true, valor: true, forma: true, status: true, dataPagamento: true } },
      },
    });

    if (inscricao.eventoId) {
      await atualizarTotaisEvento(tx, inscricao.eventoId);
    }

    return {
      pagamento: { ...pagamento, valor },
      lancamento: { id: lancamento.id, valor },
      inscricao: inscricaoAtualizada,
      idempotente: false,
    };
  });
}

export async function estornarPagamento(
  input: EstornarPagamentoInput
): Promise<EstornoResultado> {
  return prisma.$transaction(async (tx) => {
    const pagamento = await tx.pagamento.findUnique({
      where: { id: input.pagamentoId },
      include: {
        inscricao: {
          select: {
            id: true,
            nome: true,
            status: true,
            eventoId: true,
            valorPrevisto: true,
            valorPago: true,
            evento: { select: { nome: true } },
          },
        },
      },
    });
    if (!pagamento) throw new PagamentoError(404, 'Pagamento não encontrado');

    if (pagamento.status === 'ESTORNADO') {
      // Idempotência: já tem saída de estorno no livro-razão.
      const inscricao = pagamento.inscricaoId
        ? await tx.inscricao.findUnique({
            where: { id: pagamento.inscricaoId },
            include: {
              membro: { select: { id: true, nome: true } },
              pagamentos: { select: { id: true, valor: true, forma: true, status: true, dataPagamento: true } },
            },
          })
        : null;
      return { pagamento, saida: null, inscricao, idempotente: true };
    }
    if (pagamento.status !== 'PAGO') {
      throw new PagamentoError(400, 'Só pagamentos pagos podem ser estornados');
    }

    const valor = valorNumerico(pagamento.valor);
    const descricao = pagamento.inscricao
      ? `Estorno de inscrição — ${pagamento.inscricao.evento.nome} — ${pagamento.inscricao.nome}`
      : `Estorno — ${pagamento.descricao}`;

    const dataEstorno = new Date();
    if (await periodoFechado(input.congregacaoId ?? pagamento.congregacaoId, dataEstorno, tx)) {
      throw new PagamentoError(400, MENSAGEM_PERIODO_FECHADO);
    }

    // Histórico preservado: o lançamento original continua no livro-razão;
    // o estorno entra como SAÍDA marcada com o id do pagamento.
    const saida = await tx.eventoFinanceiro.create({
      data: {
        organizacaoId: input.organizacaoId,
        congregacaoId: input.congregacaoId ?? pagamento.congregacaoId,
        descricao,
        valor,
        quando: dataEstorno,
        generoMovimentacao: 'SAIDA',
        categoria: 'OUTRO',
        eventoId: pagamento.inscricao?.eventoId ?? null,
        responsavel: pagamento.inscricao?.nome ?? null,
        observacoes: `Estorno do pagamento ${pagamento.id}`,
      },
      select: { id: true, valor: true },
    });

    const pago = await tx.pagamento.update({
      where: { id: pagamento.id },
      data: {
        status: 'ESTORNADO',
        observacoes: input.motivo
          ? `${pagamento.observacoes ? `${pagamento.observacoes} ` : ''}Estorno: ${input.motivo}`.trim()
          : pagamento.observacoes,
      },
      select: { id: true, status: true },
    });

    let inscricao: unknown = null;
    if (pagamento.inscricao) {
      const novoPago = Math.max(0, valorNumerico(pagamento.inscricao.valorPago) - valor);
      const previsto =
        pagamento.inscricao.valorPrevisto != null
          ? Number(pagamento.inscricao.valorPrevisto)
          : null;
      const voltouPendente =
        previsto != null &&
        novoPago < previsto &&
        pagamento.inscricao.status === 'CONFIRMADA';

      inscricao = await tx.inscricao.update({
        where: { id: pagamento.inscricao.id },
        data: { valorPago: novoPago, ...(voltouPendente ? { status: 'PENDENTE' } : {}) },
        include: {
          membro: { select: { id: true, nome: true } },
          pagamentos: { select: { id: true, valor: true, forma: true, status: true, dataPagamento: true } },
        },
      });

      if (pagamento.inscricao.eventoId) {
        await atualizarTotaisEvento(tx, pagamento.inscricao.eventoId);
      }
    }

    return {
      pagamento: pago,
      saida: { id: saida.id, valor },
      inscricao,
      idempotente: false,
    };
  });
}
