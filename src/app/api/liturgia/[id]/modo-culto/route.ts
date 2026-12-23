import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { assertOrgAccess } from '@/lib/tenant';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'liturgia', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar liturgia' }, { status: 403 });
    }
    const { id } = await params;

    const liturgia = await prisma.liturgia.findUnique({
      where: { id },
      include: {
        itens: {
          orderBy: { ordem: 'asc' },
          include: { musica: true },
        },
        organizacao: { select: { nome: true } },
      },
    });

    if (!liturgia) return NextResponse.json({ error: 'Liturgia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, liturgia.organizacaoId, request, liturgia.congregacaoId);

    return NextResponse.json({ liturgia });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/liturgia/[id]/modo-culto error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
