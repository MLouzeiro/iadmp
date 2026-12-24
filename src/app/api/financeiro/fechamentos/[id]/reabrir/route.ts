import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo } from '@/lib/escopo';
import { reaberturaFechamentoSchema } from '@/lib/validations';
import { reabrirMes, type FechamentoTx } from '@/lib/financeiro-fechamento';
import { respostaErroFinanceiro, serializarFechamento } from '@/lib/financeiro-http';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'aprovar'))) {
      return NextResponse.json({ error: 'Sem permissão para reabrir o mês' }, { status: 403 });
    }
    const { id } = await params;
    const existente = await prisma.fechamentoMensal.findUnique({ where: { id } });
    if (!existente) return NextResponse.json({ error: 'Fechamento não encontrado' }, { status: 404 });

    const escopo = await getEscopo(request);
    if (!escopo.isMaster && existente.organizacaoId !== escopo.organizacaoId) {
      await writeAudit({
        userId: user.id, organizacaoId: existente.organizacaoId, acao: 'ACESSO_NEGADO', entidade: 'FechamentoMensal',
        entidadeId: id, resultado: 'NEGADO', detalhes: { motivo: 'fechamento de outra organização' }, req: request,
      });
      return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
    }

    const { motivo } = reaberturaFechamentoSchema.parse(await request.json());
    const reaberto = await prisma.$transaction((tx) =>
      reabrirMes(tx as unknown as FechamentoTx, { id, userId: user.id, motivo })
    );

    await writeAudit({
      userId: user.id,
      organizacaoId: existente.organizacaoId,
      acao: 'REABERTURA_MES',
      entidade: 'FechamentoMensal',
      entidadeId: id,
      antes: serializarFechamento(existente as unknown as Record<string, unknown>),
      depois: serializarFechamento(reaberto),
      detalhes: { motivo },
      req: request,
    });

    return NextResponse.json(serializarFechamento(reaberto));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao reabrir o mês');
  }
}
