import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { categoriaFinanceiraAtualizarSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';
import {
  assertOrgAccess,
  ORG_FORBIDDEN,
  orgForbiddenResponse,
} from '@/lib/tenant';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar financeiro' }, { status: 403 });
    }
    const { id } = await params;
    const categoria = await prisma.categoriaFinanceira.findUnique({ where: { id } });
    if (!categoria) return NextResponse.json({ error: 'Categoria não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, categoria.organizacaoId, request);
    return NextResponse.json(categoria);
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error?.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error?.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar categoria' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar categorias compartilhadas' }, { status: 403 });
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.categoriaFinanceira.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Categoria não encontrada' }, { status: 404 });

    await assertOrgAccess(user.id, existing.organizacaoId, request);

    const body = await lerCorpo(request, categoriaFinanceiraAtualizarSchema);
    const data: Record<string, unknown> = {};
    if (body.nome !== undefined) data.nome = body.nome;
    if (body.genero !== undefined) data.genero = body.genero;
    if (body.descricao !== undefined) data.descricao = body.descricao || null;
    if (body.ativo !== undefined) data.ativo = Boolean(body.ativo);
    if (body.contaContabilId !== undefined) {
      if (body.contaContabilId) {
        const conta = await prisma.contaContabil.findFirst({
          where: { id: String(body.contaContabilId), organizacaoId: existing.organizacaoId, ativo: true },
          select: { id: true },
        });
        if (!conta) return NextResponse.json({ error: 'Conta contábil inválida para esta organização' }, { status: 400 });
        data.contaContabilId = conta.id;
      } else {
        data.contaContabilId = null;
      }
    }

    const categoria = await prisma.categoriaFinanceira.update({ where: { id }, data });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'UPDATE',
      entidade: 'CategoriaFinanceira',
      entidadeId: categoria.id,
      antes: existing,
      depois: categoria,
      req: request,
    });

    return NextResponse.json(categoria);
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error?.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error?.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao atualizar categoria' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar categorias compartilhadas' }, { status: 403 });
    const podeExcluir = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeExcluir) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.categoriaFinanceira.findUnique({
      where: { id },
      include: { _count: { select: { movimentacoes: true } } },
    });
    if (!existing) return NextResponse.json({ error: 'Categoria não encontrada' }, { status: 404 });

    await assertOrgAccess(user.id, existing.organizacaoId, request);

    if (existing._count.movimentacoes > 0) {
      return NextResponse.json(
        { error: 'Categoria possui lançamentos vinculados. Desative-a em vez de excluir.' },
        { status: 400 }
      );
    }

    await prisma.categoriaFinanceira.delete({ where: { id } });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'DELETE',
      entidade: 'CategoriaFinanceira',
      entidadeId: id,
      antes: existing,
      req: request,
    });

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error?.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error?.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao excluir categoria' }, { status: 500 });
  }
}
