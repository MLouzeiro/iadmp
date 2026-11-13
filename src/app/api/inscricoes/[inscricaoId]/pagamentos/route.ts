import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { pagamentoInscricaoSchema } from '@/lib/validations';
import { parseDataDateOnly } from '@/lib/datas';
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

    const valor = validated.valor;
    const dataPagamento = validated.data ? parseDataDateOnly(validated.data) : new Date();
    const congregacaoId = congregacaoIdParaCriar(escopo, inscricao.congregacaoId);
    const organizacaoId = organizacaoIdParaCriar(escopo, inscricao.organizacaoId);
    const descricao = `Inscrição — ${inscricao.evento.nome} — ${inscricao.nome}`;

    if (inscricao.status === 'CANCELADA') {
      return NextResponse.json({ error: 'Inscrição cancelada; não é possível registrar pagamento' }, { status: 400 });
    }

    // Regime de CAIXA: o recebimento gera lançamento no livro-razão na data do pagamento.
    const lancamento = await prisma.eventoFinanceiro.create({
      data: {
        organizacaoId,
        congregacaoId,
        descricao,
        valor,
        quando: dataPagamento,
        generoMovimentacao: 'ENTRADA',
        categoria: 'INSCRICAO',
        eventoId: inscricao.eventoId,
        responsavel: inscricao.nome,
        observacoes: validated.observacoes || null,
      },
    });

    const pagamento = await prisma.pagamento.create({
      data: {
        organizacaoId,
        congregacaoId,
        inscricaoId: inscricao.id,
        eventoFinanceiroId: lancamento.id,
        descricao,
        valor,
        forma: validated.forma || 'DINHEIRO',
        status: 'PAGO',
        dataPagamento,
        observacoes: validated.observacoes || null,
        createdById: user.id,
      },
    });

    const totalPago = Number(inscricao.valorPago || 0) + valor;
    const previsto = inscricao.valorPrevisto != null ? Number(inscricao.valorPrevisto) : valor;
    const quitada = totalPago >= previsto;

    const atualizada = await prisma.inscricao.update({
      where: { id: inscricao.id },
      data: {
        valorPago: { increment: valor },
        ...(quitada && inscricao.status !== 'CONFIRMADA' && inscricao.status !== 'REALIZADA'
          ? { status: 'CONFIRMADA' }
          : {}),
      },
      include: {
        membro: { select: { id: true, nome: true } },
        pagamentos: { select: { id: true, valor: true, forma: true, status: true, dataPagamento: true } },
      },
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'CREATE',
      entidade: 'Pagamento',
      entidadeId: pagamento.id,
      detalhes: { inscricaoId: inscricao.id, eventoFinanceiroId: lancamento.id, valor, forma: validated.forma || 'DINHEIRO' },
      req: request,
    });

    return NextResponse.json(atualizada, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error?.message === DENIED) return NextResponse.json({ error: 'Registro fora do seu escopo de congregação' }, { status: 403 });
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as { issues?: { message: string }[] }).issues;
      const msg = issues?.[0]?.message || 'Dados inválidos';
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error('POST /api/inscricoes/[inscricaoId]/pagamentos error:', error);
    return NextResponse.json({ error: 'Erro ao registrar pagamento' }, { status: 500 });
  }
}
