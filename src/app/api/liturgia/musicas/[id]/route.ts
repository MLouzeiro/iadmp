import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { assertOrgAccess } from '@/lib/tenant';
import { musicaEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'liturgia', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar liturgia' }, { status: 403 });
    }
    const { id } = await params;

    const musica = await prisma.liturgiaMusica.findUnique({ where: { id } });
    if (!musica) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, musica.organizacaoId, request, musica.congregacaoId);

    return NextResponse.json({ musica });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/liturgia/musicas/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const hasPerm = await hasPermission(user.id, 'liturgia', 'gerenciar_musicas');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const existing = await prisma.liturgiaMusica.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    const body = await lerCorpo(request, musicaEscritaSchema);
    const musica = await prisma.liturgiaMusica.update({
      where: { id },
      data: {
        titulo: body.titulo,
        compositor: body.compositor,
        artista: body.artista,
        tom: body.tom,
        categoria: body.categoria,
        letra: body.letra,
        link: body.link,
        observacoes: body.observacoes,
      },
    });

    return NextResponse.json({ musica });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('PUT /api/liturgia/musicas/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const hasPerm = await hasPermission(user.id, 'liturgia', 'gerenciar_musicas');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

    const existing = await prisma.liturgiaMusica.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    await prisma.liturgiaMusica.update({ where: { id }, data: { ativo: false } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('DELETE /api/liturgia/musicas/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
