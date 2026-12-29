import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';
import { chaveMesFortaleza } from '@/lib/financeiro-saude';
import { resumoFechamentoRecente, type ClienteRelatorio, type ResumoFechamento } from '@/lib/relatorios-contabeis';
import { resolveOrgScope, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';
import { indicadoresDashboardLegado } from '@/lib/indicadores';

/**
 * Mantido por compatibilidade com o painel atual.
 * Os números vêm do core `src/lib/indicadores.ts` — não recalcular aqui.
 */
export async function GET(request?: NextRequest) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request?.url || 'http://localhost/');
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

    const dados = await indicadoresDashboardLegado(filtros);

    // Fechamento mensal: só para quem vê o financeiro e com uma única igreja no escopo.
    // Falha aqui não derruba o dashboard.
    let fechamento: ResumoFechamento | null = null;
    const orgUnica = scope.requestedOrgId || (scope.mode === 'SINGLE' && scope.orgIds.length === 1 ? scope.orgIds[0] : null);
    if (orgUnica && (await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      try {
        fechamento = await resumoFechamentoRecente(prisma as unknown as ClienteRelatorio, orgUnica, chaveMesFortaleza(new Date()));
      } catch {
        fechamento = null;
      }
    }

    return NextResponse.json({ ...dados, fechamento });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error?.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error?.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar dados do dashboard' }, { status: 500 });
  }
}
