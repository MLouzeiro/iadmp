import { NextRequest, NextResponse } from 'next/server';
import { gerarRepasseDoMes, serializarRepasse } from '@/lib/repasse-sede';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { fechamentoMensalSchema } from '@/lib/validations';
import { fecharMes, type FechamentoTx } from '@/lib/financeiro-fechamento';
import { respostaErroFinanceiro, serializarFechamento } from '@/lib/financeiro-http';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar fechamentos' }, { status: 403 });
    }
    const escopo = await getEscopo(request);
    const ano = new URL(request.url).searchParams.get('ano');

    const fechamentos = await prisma.fechamentoMensal.findMany({
      where: {
        ...(escopo.organizacaoId ? { organizacaoId: escopo.organizacaoId } : {}),
        ...(ano && /^\d{4}$/.test(ano) ? { anoMes: { startsWith: `${ano}-` } } : {}),
      },
      include: { organizacao: { select: { id: true, nome: true } } },
      orderBy: [{ anoMes: 'desc' }],
    });
    return NextResponse.json(fechamentos.map((f) => serializarFechamento(f as unknown as Record<string, unknown>)));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar fechamentos');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'fechar'))) {
      return NextResponse.json({ error: 'Sem permissão para fechar o mês' }, { status: 403 });
    }
    const body = await request.json();
    const validado = fechamentoMensalSchema.parse(body);
    const escopo = await getEscopo(request);
    // Não-master: sempre a própria organização (o body não amplia o escopo).
    const organizacaoId = organizacaoIdParaCriar(escopo, validado.organizacaoId);

    const organizacao = await prisma.organizacao.findFirst({
      where: { id: organizacaoId, ativo: true },
      select: { id: true },
    });
    if (!organizacao) return NextResponse.json({ error: 'Organização não encontrada' }, { status: 400 });

    const { fechamento, repasse } = await prisma.$transaction(async (tx) => {
      const f = await fecharMes(tx as unknown as FechamentoTx, {
        organizacaoId,
        anoMes: validado.anoMes,
        userId: user.id,
      });
      // Sprint 3: o fechamento gera (ou recalcula, se pendente) o repasse à sede.
      const r = await gerarRepasseDoMes(tx as unknown as Parameters<typeof gerarRepasseDoMes>[0], {
        organizacaoId,
        anoMes: validado.anoMes,
      });
      return { fechamento: f, repasse: r };
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'FECHAMENTO_MES',
      entidade: 'FechamentoMensal',
      entidadeId: fechamento.id,
      depois: serializarFechamento(fechamento),
      req: request,
    });

    return NextResponse.json(
      {
        ...serializarFechamento(fechamento),
        repasse: repasse.repasse ? serializarRepasse(repasse.repasse) : null,
        repasseMotivo: repasse.motivo,
      },
      { status: 201 }
    );
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao fechar o mês');
  }
}
