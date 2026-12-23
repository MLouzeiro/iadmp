import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { criarPlanoPadrao, type ContaClient } from '@/lib/plano-contas';
import { respostaErroFinanceiro } from '@/lib/financeiro-http';
import { organizacaoAlvoSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

/** Cria o plano de contas padrão de igreja, se a organização ainda não tiver contas. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'aprovar'))) {
      return NextResponse.json({ error: 'Sem permissão para alterar o plano de contas' }, { status: 403 });
    }
    const body = await lerCorpo(request, organizacaoAlvoSchema, { opcional: true });
    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, body?.organizacaoId);

    const criadas = await prisma.$transaction((tx) => criarPlanoPadrao(tx as unknown as ContaClient, organizacaoId));
    if (criadas === 0) {
      return NextResponse.json({ error: 'A organização já possui plano de contas' }, { status: 400 });
    }
    await writeAudit({
      userId: user.id, organizacaoId, acao: 'CREATE', entidade: 'ContaContabil',
      detalhes: { planoPadrao: true, contas: criadas }, req: request,
    });
    return NextResponse.json({ criadas }, { status: 201 });
  } catch (error) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    return respostaErroFinanceiro(error, 'Erro ao criar o plano de contas padrão');
  }
}
