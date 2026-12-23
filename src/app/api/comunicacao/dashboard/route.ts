import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import {
  resolveOrgScope,
  ORG_FORBIDDEN,
  orgForbiddenResponse,
} from '@/lib/tenant';
import { indicadoresComunicacaoLegado } from '@/lib/indicadores';

/**
 * Mantido por compatibilidade com o painel de comunicação.
 * Os números vêm do core `src/lib/indicadores.ts` — não recalcular aqui.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'comunicacao', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar comunicação' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const congregacaoId = searchParams.get('congregacaoId');

    const scope = await resolveOrgScope(user, organizacaoId, congregacaoId);

    const filtros = {
      organizacaoIds: scope.requestedOrgId
        ? [scope.requestedOrgId]
        : scope.mode === 'ALL'
          ? []
          : scope.orgIds,
      congregacaoId: scope.congregacaoId,
      eventoId: null,
      categoria: null,
      status: null,
    };

    const dados = await indicadoresComunicacaoLegado(filtros);
    return NextResponse.json(dados);
  } catch (error: unknown) {
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (err.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    console.error('GET /api/comunicacao/dashboard error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
