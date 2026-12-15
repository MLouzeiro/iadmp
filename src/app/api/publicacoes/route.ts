import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth, requireSuperAdmin, hasPermission, canManageOrganization } from '@/lib/auth-helpers';
import {
  criarPublicacaoSchema,
  parseDataPublicacao,
  validarPeriodoPublicacao,
} from '@/lib/publicacoes';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'comunicacao', 'visualizar');
    if (!podeVer && user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Sem permissão para listar publicações' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status') || '';
    const tipo = searchParams.get('tipo') || '';
    const organizacaoId = searchParams.get('organizacaoId') || '';
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');

    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { titulo: { contains: search, mode: 'insensitive' } },
        { conteudo: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (status) where.status = status;
    if (tipo) where.tipo = tipo;

    if (organizacaoId) {
      if (user.role !== 'SUPER_ADMIN') {
        const allowed = await canManageOrganization(user.id, organizacaoId);
        if (!allowed) return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
      }
      where.destinos = { some: { organizacaoId } };
    } else if (user.role !== 'SUPER_ADMIN') {
      const userOrgs = await prisma.usuarioOrganizacao.findMany({
        where: { userId: user.id, ativo: true, organizacao: { ativo: true } },
        select: { organizacaoId: true },
      });
      const orgIds = userOrgs.map(u => u.organizacaoId);
      where.destinos = { some: { organizacaoId: { in: orgIds } } };
    }

    const [publicacoes, total] = await Promise.all([
      prisma.publicacao.findMany({
        where,
        include: {
          autor: { select: { id: true, name: true, email: true } },
          publicadoPor: { select: { id: true, name: true, email: true } },
          destinos: {
            include: {
              organizacao: { select: { id: true, nome: true, slug: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.publicacao.count({ where }),
    ]);

    return NextResponse.json({ publicacoes, total, page, limit });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (message === 'FORBIDDEN') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
    return NextResponse.json({ error: 'Erro ao buscar publicações' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSuperAdmin();
    const user = await requireAuth();

    const body = await request.json();
    const validated = criarPublicacaoSchema.parse(body);

    const publicarAgora = validated.publicarEmTodas;
    let destinosIds = Array.from(new Set(validated.organizacoesIds));

    if (publicarAgora) {
      const organizacoes = await prisma.organizacao.findMany({
        where: { ativo: true },
        select: { id: true },
      });
      destinosIds = organizacoes.map((organizacao) => organizacao.id);
      if (destinosIds.length === 0) {
        return NextResponse.json({ error: 'Nenhuma organização ativa disponível' }, { status: 400 });
      }
    }

    const erroPeriodo = validarPeriodoPublicacao(body?.dataInicio, body?.dataFim);
    if (erroPeriodo) {
      return NextResponse.json({ error: erroPeriodo }, { status: 400 });
    }

    const agora = new Date();
    const dataInicio = parseDataPublicacao(validated.dataInicio);
    const dataFim = parseDataPublicacao(validated.dataFim);

    const result = await prisma.$transaction(async (tx) => {
      const publicacao = await tx.publicacao.create({
        data: {
          titulo: validated.titulo,
          conteudo: validated.conteudo,
          tipo: validated.tipo,
          autorId: user.id,
          status: publicarAgora ? 'PUBLICADA' : 'RASCUNHO',
          publicarEmTodas: publicarAgora,
          dataInicio,
          dataFim,
          publicadoEm: publicarAgora ? agora : null,
          publicadoPorId: publicarAgora ? user.id : null,
        },
      });

      for (const orgId of destinosIds) {
        await tx.publicacaoOrganizacao.create({
          data: {
            publicacaoId: publicacao.id,
            organizacaoId: orgId,
            status: publicarAgora ? 'PUBLICADO' : 'PENDENTE',
            publicadoEm: publicarAgora ? agora : null,
            publicadoPorId: publicarAgora ? user.id : null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          acao: 'CRIAR_PUBLICACAO',
          entidade: 'Publicacao',
          entidadeId: publicacao.id,
          depois: {
            titulo: publicacao.titulo,
            tipo: publicacao.tipo,
            publicarEmTodas: publicarAgora,
            dataInicio,
            dataFim,
            destinos: destinosIds,
          },
        },
      });

      return publicacao;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      const msg = error.issues.map(i => i.message).join('; ');
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : '';
    if (message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (message === 'FORBIDDEN') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
    return NextResponse.json({ error: 'Erro ao criar publicação' }, { status: 500 });
  }
}