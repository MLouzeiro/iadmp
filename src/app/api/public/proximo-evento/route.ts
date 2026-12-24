import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolvePublicOrganizacaoId } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/proximo-evento
 * - escopo=geral: próximo evento futuro em destaque no portal geral
 *   (curadoria do master), de todas as congregações.
 * - slug=X / organizacaoId=X: próximo evento futuro publicado da igreja.
 * Devolve { evento: null } quando não há próximo evento.
 * Nunca expõe campos de curadoria nem dados internos.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get('slug');
    const organizacaoId = searchParams.get('organizacaoId');
    const escopo = searchParams.get('escopo');
    const agora = new Date();
    // Próximo = futuro OU em andamento (fim futuro; sem dataFim, até 3h após o início).
    const proximoOuEmAndamento = [
      { dataEvento: { gte: agora } },
      { dataFim: { gt: agora } },
      { dataEvento: { gt: new Date(agora.getTime() - 3 * 3600 * 1000) } },
    ];

    if (escopo === 'geral') {
      const evento = await prisma.evento.findFirst({
        where: {
          publicarNoSite: true,
          destaqueNoPortalGeral: true,
          OR: proximoOuEmAndamento,
        },
        select: {
          id: true,
          nome: true,
          tema: true,
          dataEvento: true,
          dataFim: true,
          local: true,
          imagemUrl: true,
          exibirContagemRegressiva: true,
          organizacao: { select: { nome: true, slug: true } },
          congregacao: { select: { nome: true } },
        },
        orderBy: { dataEvento: 'asc' },
        take: 1,
      });
      return NextResponse.json({ evento: evento || null, agoraServidor: new Date().toISOString() });
    }

    const orgId = await resolvePublicOrganizacaoId({ slug, organizacaoId });
    if (!orgId) {
      return NextResponse.json({ evento: null, agoraServidor: new Date().toISOString() });
    }

    const evento = await prisma.evento.findFirst({
      where: {
        organizacaoId: orgId,
        publicarNoSite: true,
        OR: proximoOuEmAndamento,
      },
      select: {
        id: true,
        nome: true,
        tema: true,
        dataEvento: true,
        dataFim: true,
        local: true,
        imagemUrl: true,
        exibirContagemRegressiva: true,
      },
      orderBy: { dataEvento: 'asc' },
      take: 1,
    });

    return NextResponse.json({ evento: evento || null, agoraServidor: new Date().toISOString() });
  } catch (error) {
    console.error('GET /api/public/proximo-evento error:', error);
    return NextResponse.json({ evento: null, agoraServidor: new Date().toISOString() });
  }
}
