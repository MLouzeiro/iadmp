import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth-helpers';

const STATUS_VALIDOS = ['NENHUMA', 'SOLICITADA', 'APROVADA', 'REJEITADA'];

/**
 * GET /api/curadoria/eventos
 * Somente SUPER_ADMIN (master). Lista eventos publicados de todas as
 * congregações, com filtros (congregação, status, período, busca) e paginação.
 */
export async function GET(request: NextRequest) {
  try {
    await requireSuperAdmin();

    const { searchParams } = new URL(request.url);
    const congregacaoId = searchParams.get('congregacaoId');
    const status = searchParams.get('status');
    const destaque = searchParams.get('destaque') === 'true';
    const de = searchParams.get('de');
    const ate = searchParams.get('ate');
    const q = searchParams.get('q')?.trim();
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 100);

    const where: Record<string, unknown> = { publicarNoSite: true };
    if (congregacaoId) where.congregacaoId = congregacaoId;
    if (status && STATUS_VALIDOS.includes(status)) where.curadoriaStatus = status;
    if (destaque) where.destaqueNoPortalGeral = true;
    if (de || ate) {
      const faixa: Record<string, Date> = {};
      if (de) faixa.gte = new Date(`${de}T00:00:00.000Z`);
      if (ate) faixa.lte = new Date(`${ate}T23:59:59.999Z`);
      where.dataEvento = faixa;
    }
    if (q) where.nome = { contains: q, mode: 'insensitive' };

    const [eventos, total, aguardando, noPortalGeral, publicados] = await prisma.$transaction([
      prisma.evento.findMany({
        where,
        include: {
          organizacao: { select: { id: true, nome: true, slug: true } },
          congregacao: { select: { id: true, nome: true } },
          solicitadoPor: { select: { id: true, name: true, email: true } },
          curadoriaPor: { select: { id: true, name: true } },
        },
        orderBy: { dataEvento: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.evento.count({ where }),
      prisma.evento.count({ where: { publicarNoSite: true, curadoriaStatus: 'SOLICITADA' } }),
      prisma.evento.count({ where: { destaqueNoPortalGeral: true } }),
      prisma.evento.count({ where: { publicarNoSite: true } }),
    ]);

    return NextResponse.json({
      eventos,
      total,
      page,
      limit,
      kpis: { aguardando, noPortalGeral, publicados },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    return NextResponse.json({ error: 'Erro ao listar eventos para curadoria' }, { status: 500 });
  }
}
