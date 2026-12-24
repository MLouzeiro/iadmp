import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { estornarPagamento, PagamentoError } from '@/lib/pagamentos';
import { getEscopo, garantirPertence, congregacaoIdParaCriar, organizacaoIdParaCriar, type EscopoSessao } from '@/lib/escopo';
import { estornoPagamentoSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

const DENIED = 'FORBIDDEN';

/**
 * POST /api/inscricoes/[inscricaoId]/pagamentos/[pagamentoId]/estornar
 * Marca o pagamento como ESTORNADO, desconta Inscricao.valorPago e cria
 * EventoFinanceiro de SAÍDA ("Estorno de inscrição ...") no livro-razão,
 * preservando o lançamento original de ENTRADA.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ inscricaoId: string; pagamentoId: string }> }
) {
  try {
    const user = await requireAuth();
    const podeEstornar = await hasPermission(user.id, 'financeiro', 'excluir');
    if (!podeEstornar) return NextResponse.json({ error: 'Sem permissão para estornar pagamentos' }, { status: 403 });

    const escopo: EscopoSessao = await getEscopo(request);
    const { inscricaoId, pagamentoId } = await params;

    const inscricao = await prisma.inscricao.findUnique({
      where: { id: inscricaoId },
      select: { id: true, nome: true, organizacaoId: true, congregacaoId: true },
    });
    if (!inscricao) return NextResponse.json({ error: 'Inscrição não encontrada' }, { status: 404 });

    await garantirPertence(escopo, inscricao, { entidade: 'Inscricao', entidadeId: inscricao.id, req: request });

    const congregacaoId = congregacaoIdParaCriar(escopo, inscricao.congregacaoId);
    const organizacaoId = organizacaoIdParaCriar(escopo, inscricao.organizacaoId);

    // Corpo facultativo; se vier, é validado.
    const body = await lerCorpo(request, estornoPagamentoSchema, { opcional: true });
    const motivo: string | null = body.motivo ? body.motivo.slice(0, 300) : null;

    const resultado = await estornarPagamento({
      pagamentoId,
      userId: user.id,
      organizacaoId,
      congregacaoId,
      motivo,
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'UPDATE',
      entidade: 'Pagamento',
      entidadeId: pagamentoId,
      detalhes: {
        inscricaoId: inscricao.id,
        eventoFinanceiroSaidaId: resultado.saida?.id ?? null,
        estorno: true,
        motivo,
        idempotente: resultado.idempotente,
      },
      req: request,
    });

    return NextResponse.json(resultado.inscricao ?? { pagamento: resultado.pagamento, saida: resultado.saida });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error instanceof Error && error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error?.message === DENIED) return NextResponse.json({ error: 'Registro fora do seu escopo de congregação' }, { status: 403 });
    if (error instanceof PagamentoError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('POST /api/inscricoes/[inscricaoId]/pagamentos/[pagamentoId]/estornar error:', error);
    return NextResponse.json({ error: 'Erro ao estornar pagamento' }, { status: 500 });
  }
}
