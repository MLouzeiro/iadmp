import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission, canManageOrganization } from '@/lib/auth-helpers';
import { getEscopoOrganizacao, filtroOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { canalEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest) {
  try {
    const escopo = await getEscopoOrganizacao(request);
    if (!(await hasPermission(escopo.user.id, 'comunicacao', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar canais' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const tipo = searchParams.get('tipo');
    const ativo = searchParams.get('ativo');

    const where: Record<string, unknown> = {
      ...(await filtroOrganizacao(escopo, organizacaoId, { entidade: 'CanalOficial', req: request })),
    };
    if (tipo) where.tipo = tipo;
    if (ativo !== null && ativo !== undefined && ativo !== '') where.ativo = ativo === 'true';


    const canais = await prisma.canalOficial.findMany({
      where,
      include: { organizacao: { select: { id: true, nome: true } } },
      orderBy: [{ ordem: 'asc' }, { createdAt: 'desc' }],
    });

    return NextResponse.json({ canais });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/comunicacao/canais error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar canais compartilhados' }, { status: 403 });
    const hasPerm = await hasPermission(user.id, 'comunicacao', 'gerenciar_canais');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para gerenciar canais' }, { status: 403 });

    const body = await lerCorpo(request, canalEscritaSchema);
    const { organizacaoId, tipo, nome, url, descricao, ativo, ordem } = body;

    if (!organizacaoId || !tipo || !nome || !url) {
      return NextResponse.json({ error: 'Selecione a organiza\u00e7\u00e3o e preencha tipo, nome e URL' }, { status: 400 });
    }

    const canManage = await canManageOrganization(user.id, organizacaoId);
    if (!canManage) return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });

    const tiposValidos = ['youtube', 'instagram', 'facebook', 'tiktok', 'whatsapp', 'site', 'telegram'];
    if (!tiposValidos.includes(tipo)) {
      return NextResponse.json({ error: 'Tipo de canal inválido' }, { status: 400 });
    }

    try {
      new URL(url);
    } catch {
      return NextResponse.json({ error: 'URL inválida' }, { status: 400 });
    }

    if (url.startsWith('javascript:') || url.startsWith('data:')) {
      return NextResponse.json({ error: 'URL contém esquema não permitido' }, { status: 400 });
    }

    const canal = await prisma.canalOficial.create({
      data: {
        organizacaoId,
        tipo,
        nome,
        url,
        descricao: descricao || null,
        ativo: ativo !== undefined ? ativo : true,
        ordem: ordem || 0,
        createdById: user.id,
        updatedById: user.id,
      },
      include: { organizacao: { select: { id: true, nome: true } } },
    });

    return NextResponse.json({ canal }, { status: 201 });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('POST /api/comunicacao/canais error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
