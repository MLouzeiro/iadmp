import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { assertOrgAccess } from '@/lib/tenant';
import { modeloLiturgiaEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'liturgia', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar liturgia' }, { status: 403 });
    }
    const { id } = await params;

    const modelo = await prisma.liturgiaModelo.findUnique({
      where: { id },
      include: { momentos: { orderBy: { ordem: 'asc' } } },
    });

    if (!modelo) return NextResponse.json({ error: 'Modelo não encontrado' }, { status: 404 });

    await assertOrgAccess(user.id, modelo.organizacaoId, request, modelo.congregacaoId);

    return NextResponse.json({ modelo });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/liturgia/modelos/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const hasPerm = await hasPermission(user.id, 'liturgia', 'gerenciar_modelos');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const existing = await prisma.liturgiaModelo.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Modelo não encontrado' }, { status: 404 });

    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    const body = await lerCorpo(request, modeloLiturgiaEscritaSchema);
    const { nome, descricao, tipoCulto, momentos } = body;

    const modelo = await prisma.$transaction(async (tx) => {
      if (momentos) {
        await tx.liturgiaModeloMomento.deleteMany({ where: { modeloId: id } });
      }

      return tx.liturgiaModelo.update({
        where: { id },
        data: {
          nome,
          descricao,
          tipoCulto,
          momentos: momentos ? {
            create: momentos.map((m: any, idx: number) => ({
              ordem: m.ordem || idx + 1,
              tipo: m.tipo,
              titulo: m.titulo,
              duracaoPrevista: m.duracaoPrevista || null,
              descricao: m.descricao || null,
              observacoes: m.observacoes || null,
              musicaId: m.musicaId || null,
              referenciaBiblica: m.referenciaBiblica || null,
            })),
          } : undefined,
        },
        include: { momentos: { orderBy: { ordem: 'asc' } } },
      });
    });

    return NextResponse.json({ modelo });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('PUT /api/liturgia/modelos/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const hasPerm = await hasPermission(user.id, 'liturgia', 'gerenciar_modelos');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const existing = await prisma.liturgiaModelo.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Modelo não encontrado' }, { status: 404 });

    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    await prisma.liturgiaModelo.update({ where: { id }, data: { ativo: false } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('DELETE /api/liturgia/modelos/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
