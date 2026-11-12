import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth-helpers';

export async function GET() {
  try {
    const user = await requireAuth();
    if (user.role === 'SUPER_ADMIN') {
      const congregacoes = await prisma.congregacao.findMany({
        where: { ativo: true, organizacao: { ativo: true } },
        select: { id: true, nome: true, organizacaoId: true, organizacao: { select: { nome: true } } },
        orderBy: [{ organizacao: { nome: 'asc' } }, { nome: 'asc' }],
      });
      return NextResponse.json(congregacoes);
    }

    const congregacao = await prisma.congregacao.findFirst({
      where: { id: user.congregacao?.id || '__sem_congregacao__', ativo: true, organizacao: { ativo: true } },
      select: { id: true, nome: true, organizacaoId: true, organizacao: { select: { nome: true } } },
    });
    if (!congregacao) return NextResponse.json({ error: 'Congregação não vinculada' }, { status: 403 });
    return NextResponse.json([congregacao]);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Erro ao buscar congregações' }, { status: 500 });
  }
}
