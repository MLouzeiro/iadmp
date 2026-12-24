import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { resolveCongregacaoId, resolveOrgScope, resolveTargetOrgId, ORG_FORBIDDEN, orgForbiddenResponse, assertOrgAccess } from '@/lib/tenant';
import { parseDataDateOnly } from '@/lib/datas';
import { liturgiaEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'liturgia', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar liturgia' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const scope = await resolveOrgScope(user, organizacaoId, searchParams.get('congregacaoId'));
    const status = searchParams.get('status');
    const busca = searchParams.get('busca');
    const dataInicio = searchParams.get('dataInicio');
    const dataFim = searchParams.get('dataFim');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');

    const where: any = {};
    if (user.role === 'SUPER_ADMIN') {
      if (organizacaoId) where.organizacaoId = organizacaoId;
    } else {
      // Demais usuários: só a organização da própria congregação (vínculos extras não valem).
      const propria = scope.orgIds[0];
      if (!propria || (organizacaoId && organizacaoId !== propria)) {
        if (organizacaoId) await assertOrgAccess(user.id, organizacaoId, request, null);
        throw new Error(ORG_FORBIDDEN);
      }
      where.organizacaoId = propria;
    }
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;
    if (status) where.status = status;
    if (busca) {
      where.OR = [
        { tema: { contains: busca, mode: 'insensitive' } },
        { dirigente: { contains: busca, mode: 'insensitive' } },
        { pregador: { contains: busca, mode: 'insensitive' } },
      ];
    }
    if (dataInicio || dataFim) {
      where.data = {};
      if (dataInicio) where.data.gte = parseDataDateOnly(dataInicio);
      if (dataFim) where.data.lte = parseDataDateOnly(dataFim);
    }

    const [liturgias, total] = await Promise.all([
      prisma.liturgia.findMany({
        where,
        include: {
          itens: { orderBy: { ordem: 'asc' } },
          organizacao: { select: { id: true, nome: true } },
          congregacao: { select: { id: true, nome: true } },
        },
        orderBy: { data: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.liturgia.count({ where }),
    ]);

    return NextResponse.json({ liturgias, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    console.error('GET /api/liturgia error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const hasPerm = await hasPermission(user.id, 'liturgia', 'criar');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para criar liturgias' }, { status: 403 });

    const body = await lerCorpo(request, liturgiaEscritaSchema);
    const { organizacaoId: organizacaoSolicitada, congregacao, data, horarioInicio, horarioFimPrevisto, tipoCulto, tema, dirigente, pregador, responsavel, observacoes, modeloId, itens } = body;

    if (!data || !horarioInicio) {
      return NextResponse.json({ error: 'Preencha data e hor\u00e1rio de in\u00edcio' }, { status: 400 });
    }

    const organizacaoId = await resolveTargetOrgId(user, organizacaoSolicitada);
    if (!organizacaoId) return NextResponse.json({ error: 'Organiza\u00e7\u00e3o indispon\u00edvel' }, { status: 400 });
    await assertOrgAccess(user.id, organizacaoId, request);

    const congregacaoId = await resolveCongregacaoId(organizacaoId, {
      congregacaoId: body.congregacaoId,
      congregacao,
    });

    const liturgia = await prisma.liturgia.create({
      data: {
        organizacaoId,
        congregacaoId,
        data: parseDataDateOnly(data),
        horarioInicio,
        horarioFimPrevisto: horarioFimPrevisto || null,
        exibirContagemRegressiva: body.exibirContagemRegressiva ?? true,
        tipoCulto: tipoCulto || 'Celebração',
        tema: tema || null,
        dirigente: dirigente || null,
        dirigenteUserId: user.id,
        pregador: pregador || null,
        responsavel: responsavel || null,
        responsavelUserId: user.id,
        observacoes: observacoes || null,
        status: 'RASCUNHO',
        modeloId: modeloId || null,
        createdById: user.id,
        updatedById: user.id,
        itens: itens ? {
          create: itens.map((item: any, idx: number) => ({
            ordem: item.ordem || idx + 1,
            tipo: item.tipo,
            titulo: item.titulo,
            horarioPrevisto: item.horarioPrevisto || null,
            duracaoPrevista: item.duracaoPrevista || null,
            responsavel: item.responsavel || null,
            descricao: item.descricao || null,
            observacoes: item.observacoes || null,
            musicaId: item.musicaId || null,
            referenciaBiblica: item.referenciaBiblica || null,
            livroBiblico: item.livroBiblico || null,
            capituloBiblico: item.capituloBiblico || null,
            versiculoInicio: item.versiculoInicio || null,
            versiculoFim: item.versiculoFim || null,
            textoBiblico: item.textoBiblico || null,
            temaPregacao: item.temaPregacao || null,
            prioridade: item.prioridade || 'NORMAL',
          })),
        } : undefined,
      },
      include: {
        itens: { orderBy: { ordem: 'asc' } },
        organizacao: { select: { id: true, nome: true } },
        congregacao: { select: { id: true, nome: true } },
      },
    });

    return NextResponse.json({ liturgia }, { status: 201 });
  } catch (error: any) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    console.error('POST /api/liturgia error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
