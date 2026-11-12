import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission, canManageOrganization } from '@/lib/auth-helpers';
import { resolveOrgScope, resolveTargetOrgId, resolveCongregacaoId, withOrgScope } from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const categoria = searchParams.get('categoria');
    const busca = searchParams.get('busca');

    const scope = await resolveOrgScope(user, organizacaoId);
    const where: any = withOrgScope({ ativo: true }, scope);
    if (categoria) where.categoria = categoria;
    if (busca) {
      where.OR = [
        { titulo: { contains: busca, mode: 'insensitive' } },
        { compositor: { contains: busca, mode: 'insensitive' } },
        { artista: { contains: busca, mode: 'insensitive' } },
      ];
    }

    const musicas = await prisma.liturgiaMusica.findMany({
      where,
      orderBy: { titulo: 'asc' },
    });

    return NextResponse.json({ musicas });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/liturgia/musicas error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const hasPerm = await hasPermission(user.id, 'liturgia', 'gerenciar_musicas');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para gerenciar músicas' }, { status: 403 });

    const body = await request.json();
    const { organizacaoId, titulo, compositor, artista, tom, categoria, letra, link, observacoes } = body;

    if (!titulo) return NextResponse.json({ error: 'Informe o título' }, { status: 400 });
    const targetOrgId = await resolveTargetOrgId(user, organizacaoId);
    const targetCongregacaoId = await resolveCongregacaoId(targetOrgId, { congregacaoId: body.congregacaoId });
    const podeCriar = await canManageOrganization(user.id, targetOrgId);
    if (!podeCriar) return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });

    const musica = await prisma.liturgiaMusica.create({
      data: {
        organizacaoId: targetOrgId,
        congregacaoId: targetCongregacaoId,
        titulo,
        compositor: compositor || null,
        artista: artista || null,
        tom: tom || null,
        categoria: categoria || 'Adoração',
        letra: letra || null,
        link: link || null,
        observacoes: observacoes || null,
      },
    });

    return NextResponse.json({ musica }, { status: 201 });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('POST /api/liturgia/musicas error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
