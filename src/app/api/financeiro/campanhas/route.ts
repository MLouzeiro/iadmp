import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { campanhaSchema } from '@/lib/validations';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { parseDataDateOnly } from '@/lib/datas';
import { atualizarTotaisEvento } from '@/lib/financeiro-calculo';
import {
  resolveOrgScope,
  resolveTargetOrgId,
  assertOrgAccess,
  ORG_FORBIDDEN,
  ORG_REQUIRED,
  orgForbiddenResponse,
} from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar campanhas' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const congregacaoId = searchParams.get('congregacaoId');
    const eventoId = searchParams.get('eventoId');

    const scope = await resolveOrgScope(user, organizacaoId, congregacaoId);
    const where: Record<string, unknown> = {};
    if (scope.requestedOrgId) where.organizacaoId = scope.requestedOrgId;
    else if (scope.mode !== 'ALL') where.organizacaoId = { in: scope.orgIds };
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;
    if (eventoId) where.eventoId = eventoId;

    const campanhas = await prisma.campanha.findMany({
      where,
      include: {
        evento: { select: { id: true, nome: true, dataEvento: true, congregacaoId: true } },
        _count: { select: { lancamentos: true } },
      },
      orderBy: [{ principal: 'desc' }, { createdAt: 'asc' }],
    });

    return NextResponse.json(campanhas);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar campanhas' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeCriar = await hasPermission(user.id, 'financeiro', 'criar');
    if (!podeCriar) return NextResponse.json({ error: 'Sem permissão para criar campanhas' }, { status: 403 });

    const body = await request.json();
    const validated = campanhaSchema.parse(body);
    const organizacaoId = await resolveTargetOrgId(user, body.organizacaoId);

    const evento = await prisma.evento.findUnique({
      where: { id: validated.eventoId },
      select: { id: true, organizacaoId: true, congregacaoId: true, nome: true },
    });
    if (!evento) return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });
    if (evento.organizacaoId !== organizacaoId) {
      return NextResponse.json({ error: 'Evento pertence a outra organização' }, { status: 400 });
    }
    await assertOrgAccess(user.id, organizacaoId, request, evento.congregacaoId);

    const principais = await prisma.campanha.count({ where: { eventoId: evento.id, principal: true } });
    const principal = principais === 0 ? true : (validated.principal ?? false);

    const campanha = await prisma.$transaction(async (tx) => {
      if (principal) {
        await tx.campanha.updateMany({
          where: { eventoId: evento.id, principal: true },
          data: { principal: false },
        });
      }

      const criada = await tx.campanha.create({
        data: {
          organizacaoId,
          congregacaoId: evento.congregacaoId,
          eventoId: evento.id,
          nome: validated.nome || 'Campanha',
          principal,
          meta: validated.meta,
          dataInicio: parseDataDateOnly(validated.dataInicio),
          dataFim: parseDataDateOnly(validated.dataFim),
          descricao: validated.descricao || null,
        },
      });

      await atualizarTotaisEvento(tx, evento.id);

      return tx.campanha.findUniqueOrThrow({ where: { id: criada.id } });
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'CREATE',
      entidade: 'Campanha',
      entidadeId: campanha.id,
      depois: campanha,
      req: request,
    });

    return NextResponse.json(campanha, { status: 201 });
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : '';
    if (mensagem === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (mensagem === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (mensagem === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (mensagem === ORG_REQUIRED) {
      return NextResponse.json({ error: 'Selecione a organização do registro' }, { status: 400 });
    }
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as unknown as { issues?: { message: string }[] }).issues;
      return NextResponse.json({ error: issues?.[0]?.message || 'Dados inválidos' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao criar campanha' }, { status: 500 });
  }
}
