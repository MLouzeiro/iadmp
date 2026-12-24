import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { contaContabilSchema } from '@/lib/validations';
import { validarHierarquia } from '@/lib/plano-contas';
import { respostaErroFinanceiro } from '@/lib/financeiro-http';

/** Plano de contas da organização (compartilhado por todas as congregações). */
export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar o plano de contas' }, { status: 403 });
    }
    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, new URL(request.url).searchParams.get('organizacaoId'));

    const contas = await prisma.contaContabil.findMany({
      where: { organizacaoId },
      include: { _count: { select: { categorias: true } } },
      orderBy: { codigo: 'asc' },
    });
    return NextResponse.json(
      contas.map(({ _count, ...c }) => ({ ...c, totalCategorias: _count.categorias, createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString() }))
    );
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar o plano de contas');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'aprovar'))) {
      return NextResponse.json({ error: 'Sem permissão para alterar o plano de contas' }, { status: 403 });
    }
    const body = await request.json();
    const validado = contaContabilSchema.parse(body);
    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, body.organizacaoId);

    const duplicada = await prisma.contaContabil.findFirst({ where: { organizacaoId, codigo: validado.codigo }, select: { id: true } });
    if (duplicada) return NextResponse.json({ error: `Já existe uma conta com o código ${validado.codigo}` }, { status: 400 });

    let pai: { id: string; codigo: string; tipo: string } | null = null;
    if (validado.paiId) {
      pai = await prisma.contaContabil.findFirst({
        where: { id: validado.paiId, organizacaoId },
        select: { id: true, codigo: true, tipo: true },
      });
      if (!pai) return NextResponse.json({ error: 'Conta pai não encontrada' }, { status: 400 });
    }
    const erroHierarquia = validarHierarquia(validado, pai);
    if (erroHierarquia) return NextResponse.json({ error: erroHierarquia }, { status: 400 });

    const conta = await prisma.contaContabil.create({
      data: { organizacaoId, codigo: validado.codigo, nome: validado.nome, tipo: validado.tipo, paiId: pai?.id ?? null },
    });
    await writeAudit({ userId: user.id, organizacaoId, acao: 'CREATE', entidade: 'ContaContabil', entidadeId: conta.id, depois: conta, req: request });
    return NextResponse.json(conta, { status: 201 });
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao criar conta contábil');
  }
}
