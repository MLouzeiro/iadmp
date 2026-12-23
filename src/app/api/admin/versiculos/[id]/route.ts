import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission, canManageOrganization } from '@/lib/auth-helpers';
import { getEscopoOrganizacao, filtroOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { versiculoEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const escopo = await getEscopoOrganizacao(request);
    if (!(await hasPermission(escopo.user.id, 'comunicacao', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar versículos' }, { status: 403 });
    }
    const { id } = await params;

    const versiculo = await prisma.versiculoDiario.findUnique({
      where: { id },
      include: {
        organizacao: { select: { id: true, nome: true } },
        historico: { orderBy: { slot: 'desc' }, take: 10 },
      },
    });

    if (!versiculo) {
      return NextResponse.json({ error: 'Versículo não encontrado' }, { status: 404 });
    }

    await garantirOrganizacao(escopo, versiculo.organizacaoId, { entidade: 'VersiculoDiario', entidadeId: id, req: request });

    return NextResponse.json({ versiculo });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/admin/versiculos/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar versículos compartilhados' }, { status: 403 });
    const hasPerm = await hasPermission(user.id, 'comunicacao', 'editar');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para editar versículos' }, { status: 403 });

    const { id } = await params;
    const body = await lerCorpo(request, versiculoEscritaSchema);
    const { referencia, versiculo, reflexao, ativo } = body;

    const existing = await prisma.versiculoDiario.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Versículo não encontrado' }, { status: 404 });
    }

    const canManage = await canManageOrganization(user.id, existing.organizacaoId);
    if (!canManage) return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });

    const updated = await prisma.versiculoDiario.update({
      where: { id },
      data: {
        ...(referencia !== undefined && { referencia }),
        ...(versiculo !== undefined && { versiculo }),
        ...(reflexao !== undefined && { reflexao }),
        ...(ativo !== undefined && { ativo }),
      },
      include: {
        organizacao: { select: { id: true, nome: true } },
      },
    });

    return NextResponse.json({ versiculo: updated });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('PUT /api/admin/versiculos/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar versículos compartilhados' }, { status: 403 });
    const hasPerm = await hasPermission(user.id, 'comunicacao', 'excluir');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para excluir versículos' }, { status: 403 });

    const { id } = await params;

    const existing = await prisma.versiculoDiario.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Versículo não encontrado' }, { status: 404 });
    }

    const canManage = await canManageOrganization(user.id, existing.organizacaoId);
    if (!canManage) return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });

    await prisma.versiculoHistorico.deleteMany({ where: { versiculoId: id } });
    await prisma.versiculoDiario.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('DELETE /api/admin/versiculos/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
