import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { pagamentoInscricaoSchema } from '@/lib/validations';
import { parseDataFinanceira } from '@/lib/datas';
import { registrarPagamento, PagamentoError } from '@/lib/pagamentos';
import { getEscopo, garantirPertence, congregacaoIdParaCriar, organizacaoIdParaCriar, type EscopoSessao } from '@/lib/escopo';

const DENIED = 'FORBIDDEN';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ inscricaoId: string }> }
) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'eventos', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const escopo: EscopoSessao = await getEscopo(request);
    const { inscricaoId } = await params;

    const inscricao = await prisma.inscricao.findUnique({
      where: { id: inscricaoId },
      select: {
        id: true,
        nome: true,
        organizacaoId: true,
        congregacaoId: true,
        valorPrevisto: true,
        valorPago: true,
        status: true,
        pagamentos: {
          select: {
            id: true,
            descricao: true,
            valor: true,
            forma: true,
            status: true,
            dataPagamento: true,
            observacoes: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!inscricao) return NextResponse.json({ error: 'Inscrição não encontrada' }, { status: 404 });

    await garantirPertence(escopo, inscricao, { entidade: 'Inscricao', entidadeId: inscricao.id, req: request });

    return NextResponse.json(inscricao.pagamentos);
  } catch (error: unknown) {
    if (error instanceof Error && error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error?.message === DENIED) return NextResponse.json({ error: 'Registro fora do seu escopo de congregação' }, { status: 403 });
    console.error('GET /api/inscricoes/[inscricaoId]/pagamentos error:', error);
    return NextResponse.json({ error: 'Erro ao buscar pagamentos' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ inscricaoId: string }> }
) {
  try {
    const user = await requireAuth();
    const podeRegistrar = await hasPermission(user.id, 'financeiro', 'criar');
    if (!podeRegistrar) return NextResponse.json({ error: 'Sem permissão para registrar pagamentos' }, { status: 403 });

    const escopo: EscopoSessao = await getEscopo(request);
    const { inscricaoId } = await params;

    const inscricao = await prisma.inscricao.findUnique({
      where: { id: inscricaoId },
      select: {
        id: true,
        nome: true,
        organizacaoId: true,
        congregacaoId: true,
        eventoId: true,
        status: true,
        valorPrevisto: true,
        valorPago: true,
        evento: { select: { nome: true } },
      },
    });
    if (!inscricao) return NextResponse.json({ error: 'Inscrição não encontrada' }, { status: 404 });

    await garantirPertence(escopo, inscricao, { entidade: 'Inscricao', entidadeId: inscricao.id, req: request });

    const body = await request.json();
    const validated = pagamentoInscricaoSchema.parse(body);

    if (inscricao.status === 'CANCELADA') {
      return NextResponse.json({ error: 'Inscrição cancelada; não é possível registrar pagamento' }, { status: 400 });
    }

    const congregacaoId = congregacaoIdParaCriar(escopo, inscricao.congregacaoId);
    const organizacaoId = organizacaoIdParaCriar(escopo, inscricao.organizacaoId);

    const resultado = await registrarPagamento({
      inscricaoId: inscricao.id,
      createdById: user.id,
      organizacaoId,
      congregacaoId,
      valor: validated.valor,
      forma: validated.forma,
      dataPagamento: validated.data ? parseDataFinanceira(validated.data) : new Date(),
      observacoes: validated.observacoes || null,
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'CREATE',
      entidade: 'Pagamento',
      entidadeId: resultado.pagamento.id,
      detalhes: {
        inscricaoId: inscricao.id,
        eventoFinanceiroId: resultado.lancamento?.id ?? null,
        valor: resultado.pagamento.valor,
        forma: resultado.pagamento.forma,
        idempotente: resultado.idempotente,
      },
      req: request,
    });

    return NextResponse.json(resultado.inscricao, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error?.message === DENIED) return NextResponse.json({ error: 'Registro fora do seu escopo de congregação' }, { status: 403 });
    if (error instanceof PagamentoError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as { issues?: { message: string }[] }).issues;
      const msg = issues?.[0]?.message || 'Dados inválidos';
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error('POST /api/inscricoes/[inscricaoId]/pagamentos error:', error);
    return NextResponse.json({ error: 'Erro ao registrar pagamento' }, { status: 500 });
  }
}
