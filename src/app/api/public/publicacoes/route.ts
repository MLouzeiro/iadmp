import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolvePublicOrganizacaoId } from '@/lib/tenant';
import { publicacaoVigenteWhere } from '@/lib/publicacoes';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get('slug');
    const organizacaoId = searchParams.get('organizacaoId');
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '5', 10) || 5, 1), 20);

    const orgId = await resolvePublicOrganizacaoId({ slug, organizacaoId });

    if (!orgId) {
      return NextResponse.json({ publicacoes: [] });
    }

    const publicacoes = await prisma.publicacao.findMany({
      where: {
        status: 'PUBLICADA',
        destinos: { some: { organizacaoId: orgId, status: 'PUBLICADO' } },
        ...publicacaoVigenteWhere(),
      },
      select: {
        id: true,
        titulo: true,
        conteudo: true,
        tipo: true,
        dataInicio: true,
        dataFim: true,
        publicadoEm: true,
        createdAt: true,
      },
      orderBy: [{ publicadoEm: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });

    return NextResponse.json({ publicacoes });
  } catch (error) {
    console.error('GET /api/public/publicacoes error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
