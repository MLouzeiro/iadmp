import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolvePublicOrganizacaoId } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

const CAMPOS_PUBLICOS = {
  id: true,
  nome: true,
  tema: true,
  dataInicio: true,
  dataEvento: true,
  dataFim: true,
  exibirContagemRegressiva: true,
  inscricoesAbremEm: true,
  inscricoesFechamEm: true,
  aceitaInscricoes: true,
  local: true,
  status: true,
  preletores: true,
  imagemUrl: true,
} as const;

/**
 * GET /api/public/eventos
 * - escopo=geral: eventos em destaque no portal geral (curadoria do master),
 *   publicados, futuros primeiro — de todas as congregações.
 * - slug=X / organizacaoId=X: eventos publicados daquela igreja.
 * Sem parâmetros: eventos da organização padrão (compatibilidade).
 * Nunca expõe campos de curadoria nem dados internos.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get('slug');
    const organizacaoId = searchParams.get('organizacaoId');
    const escopo = searchParams.get('escopo');
    const limit = parseInt(searchParams.get('limit') || '4', 10);

    if (escopo === 'geral') {
      const agora = new Date();
      const eventos = await prisma.evento.findMany({
        where: {
          publicarNoSite: true,
          destaqueNoPortalGeral: true,
          dataEvento: { gte: agora },
        },
        select: {
          ...CAMPOS_PUBLICOS,
          organizacao: { select: { id: true, nome: true, slug: true } },
          congregacao: { select: { id: true, nome: true } },
        },
        orderBy: { dataEvento: 'asc' },
        take: limit,
      });
      return NextResponse.json({ eventos, agoraServidor: new Date().toISOString() });
    }

    const orgId = await resolvePublicOrganizacaoId({ slug, organizacaoId });

    if (!orgId) {
      return NextResponse.json({ eventos: [] });
    }

    const eventos = await prisma.evento.findMany({
      where: {
        organizacaoId: orgId,
        publicarNoSite: true,
      },
      select: CAMPOS_PUBLICOS,
      orderBy: { dataEvento: 'asc' },
      take: limit,
    });

    return NextResponse.json({ eventos, agoraServidor: new Date().toISOString() });
  } catch (error) {
    console.error('GET /api/public/eventos error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
