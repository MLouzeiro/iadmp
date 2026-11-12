import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { resolveOrgScope, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'aniversariantes', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para ver aniversariantes' }, { status: 403 });
    }
    const params = new URL(request.url).searchParams;
    const scope = await resolveOrgScope(user, params.get('organizacaoId'), params.get('congregacaoId'));
    const search = params.get('search')?.trim();
    const where: Record<string, unknown> = { dataNascimento: { not: null } };
    if (scope.requestedOrgId) where.organizacaoId = scope.requestedOrgId;
    else if (scope.mode !== 'ALL') where.organizacaoId = { in: scope.orgIds };
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;
    if (search) where.nome = { contains: search, mode: 'insensitive' };

    const membros = await prisma.membro.findMany({
      where,
      select: {
        id: true, nome: true, dataNascimento: true, telefone: true, autorizaMensagens: true,
        congregacao: { select: { id: true, nome: true } },
      },
      orderBy: { nome: 'asc' },
    });
    return NextResponse.json(membros);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar aniversariantes' }, { status: 500 });
  }
}
