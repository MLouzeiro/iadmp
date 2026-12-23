import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, filtroEscopo, congregacaoIdParaCriar } from '@/lib/escopo';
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
      where: { ...filtroEscopo(escopo), ...(ano && /^\d{4}$/.test(ano) ? { anoMes: { startsWith: `${ano}-` } } : {}) },
      include: { congregacao: { select: { id: true, nome: true } } },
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
    const escopo = await getEscopo(request, validado.congregacaoId ?? null);
    const congregacaoId = congregacaoIdParaCriar(escopo, validado.congregacaoId);

    const congregacao = await prisma.congregacao.findFirst({
      where: { id: congregacaoId, ativo: true },
      select: { id: true, organizacaoId: true },
    });
    if (!congregacao) return NextResponse.json({ error: 'Congregação não encontrada' }, { status: 400 });
    if (!escopo.isMaster && congregacao.organizacaoId !== escopo.organizacaoId) {
      return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
    }

    const fechamento = await prisma.$transaction((tx) =>
      fecharMes(tx as unknown as FechamentoTx, {
        organizacaoId: congregacao.organizacaoId,
        congregacaoId,
        anoMes: validado.anoMes,
        userId: user.id,
      })
    );

    await writeAudit({
      userId: user.id,
      organizacaoId: congregacao.organizacaoId,
      congregacaoId,
      acao: 'FECHAMENTO_MES',
      entidade: 'FechamentoMensal',
      entidadeId: fechamento.id,
      depois: serializarFechamento(fechamento),
      req: request,
    });

    return NextResponse.json(serializarFechamento(fechamento), { status: 201 });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao fechar o mês');
  }
}
