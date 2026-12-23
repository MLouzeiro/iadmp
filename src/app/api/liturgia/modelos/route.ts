import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { resolveOrgScope, resolveTargetOrgId, resolveCongregacaoId, withOrgScope, assertOrgAccess } from '@/lib/tenant';
import { modeloLiturgiaEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'liturgia', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar liturgia' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');

    const scope = await resolveOrgScope(user, organizacaoId);
    const where: any = withOrgScope({ ativo: true }, scope);

    const modelos = await prisma.liturgiaModelo.findMany({
      where,
      include: { momentos: { orderBy: { ordem: 'asc' } } },
      orderBy: { nome: 'asc' },
    });

    return NextResponse.json({ modelos });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/liturgia/modelos error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const hasPerm = await hasPermission(user.id, 'liturgia', 'gerenciar_modelos');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para gerenciar modelos' }, { status: 403 });

    const body = await lerCorpo(request, modeloLiturgiaEscritaSchema);
    const { organizacaoId, nome, descricao, tipoCulto, momentos } = body;

    if (!nome) return NextResponse.json({ error: 'Informe o nome' }, { status: 400 });
    const targetOrgId = await resolveTargetOrgId(user, organizacaoId);
    const targetCongregacaoId = await resolveCongregacaoId(targetOrgId, { congregacaoId: body.congregacaoId });
    await assertOrgAccess(user.id, targetOrgId, request);

    const modelo = await prisma.liturgiaModelo.create({
      data: {
        organizacaoId: targetOrgId,
        congregacaoId: targetCongregacaoId,
        nome,
        descricao: descricao || null,
        tipoCulto: tipoCulto || null,
        createdById: user.id,
        momentos: momentos ? {
          create: momentos.map((m: any, idx: number) => ({
            ordem: m.ordem || idx + 1,
            tipo: m.tipo,
            titulo: m.titulo,
            duracaoPrevista: m.duracaoPrevista || null,
            descricao: m.descricao || null,
            observacoes: m.observacoes || null,
            musicaId: m.musicaId || null,
            referenciaBiblica: m.referenciaBiblica || null,
          })),
        } : undefined,
      },
      include: { momentos: { orderBy: { ordem: 'asc' } } },
    });

    return NextResponse.json({ modelo }, { status: 201 });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === 'ORG_FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('POST /api/liturgia/modelos error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
