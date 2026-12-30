import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { eventoCreateSchema } from '@/lib/validations';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { combinarDataHora, parseDataDateOnly } from '@/lib/datas';
import {
  resolveOrgScope,
  resolveTargetOrgId,
  resolveCongregacaoId,
  ORG_FORBIDDEN,
  ORG_REQUIRED,
  orgForbiddenResponse,
} from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'eventos', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar eventos' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const organizacaoId = searchParams.get('organizacaoId');
    const congregacaoId = searchParams.get('congregacaoId');
    const status = searchParams.get('status');

    const scope = await resolveOrgScope(user, organizacaoId, congregacaoId);

    const where: Record<string, unknown> = {};
    if (scope.requestedOrgId) {
      where.organizacaoId = scope.requestedOrgId;
    } else if (scope.mode !== 'ALL') {
      where.organizacaoId = { in: scope.orgIds };
    }
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;
    if (status) where.status = status;

    const eventos = await prisma.evento.findMany({
      where,
      include: {
        categoria: true,
        campanhas: { orderBy: [{ principal: 'desc' }, { createdAt: 'asc' }] },
        avaliacao: true,
        congregacao: { select: { id: true, nome: true } },
        organizacao: { select: { id: true, nome: true } },
        organizadores: {
          include: {
            lideranca: { select: { id: true, nome: true, cargo: true } },
            membro: { select: { id: true, nome: true } },
            user: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { dataEvento: 'desc' },
    });
    return NextResponse.json(eventos);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (msg === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar eventos' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeCriar = await hasPermission(user.id, 'eventos', 'criar');
    if (!podeCriar) return NextResponse.json({ error: 'Sem permissão para criar eventos' }, { status: 403 });

    const body = await request.json();
    const validated = eventoCreateSchema.parse(body);
    const organizacaoId = await resolveTargetOrgId(user, body.organizacaoId);

    const congregacaoId = await resolveCongregacaoId(organizacaoId, {
      congregacaoId: body.congregacaoId,
      congregacao: body.congregacao,
    });

    // dataEvento = instante exato de início (data + hora, Fortaleza); dataInicio sincronizada.
    const inicioInstante = combinarDataHora(validated.dataEvento, validated.horaInicio);
    const fimInstante = validated.dataFim
      ? combinarDataHora(validated.dataFim, validated.horaFim || '23:59')
      : null;

    // Destaque no portal geral: só o master define (já aprovado); de não-master é ignorado.
    const destacar =
      user.role === 'SUPER_ADMIN' && validated.destaqueNoPortalGeral === true && validated.publicarNoSite === true;

    const evento = await prisma.$transaction(async (tx) => {
      const created = await tx.evento.create({
        data: {
          organizacaoId,
          congregacaoId,
          nome: validated.nome,
          categoriaId: validated.categoriaId || null,
          dataInicio: inicioInstante,
          dataEvento: inicioInstante,
          dataFim: fimInstante,
          inscricoesAbremEm: validated.inscricoesAbremEm ? parseDataDateOnly(validated.inscricoesAbremEm) : null,
          inscricoesFechamEm: validated.inscricoesFechamEm ? parseDataDateOnly(validated.inscricoesFechamEm) : null,
          tema: validated.tema || null,
          preletores: validated.preletores || [],
          diasDuracao: validated.diasDuracao || null,
          status: validated.status || 'PLANEJADO',
          observacoes: validated.observacoes || null,
          local: validated.local || null,
          responsavelGeral: validated.responsavelGeral || null,
          imagemUrl: validated.imagemUrl || null,
          publicarNoSite: validated.publicarNoSite ?? false,
          exibirContagemRegressiva: validated.exibirContagemRegressiva ?? true,
          orcamentoPrevisto: validated.orcamentoPrevisto || null,
          aceitaInscricoes: validated.aceitaInscricoes ?? false,
          limiteInscricoes: validated.limiteInscricoes ?? null,
          taxaInscricao: validated.taxaInscricao ?? null,
          chavePix: validated.chavePix || null,
          tipoChavePix: validated.tipoChavePix || null,
          nomeRecebedor: validated.nomeRecebedor || null,
          cidadeRecebedor: validated.cidadeRecebedor || null,
          ...(destacar
            ? { destaqueNoPortalGeral: true, curadoriaStatus: 'APROVADA', curadoriaPorId: user.id, curadoriaEm: new Date() }
            : {}),
        },
        include: { categoria: true, congregacao: { select: { id: true, nome: true } } },
      });

      if (body.organizadores && Array.isArray(body.organizadores)) {
        for (const org of body.organizadores) {
          await tx.eventoOrganizador.create({
            data: {
              eventoId: created.id,
              liderancaId: org.liderancaId || null,
              membroId: org.membroId || null,
              userId: org.userId || null,
              funcao: org.funcao || 'APOIO',
              principal: org.principal || false,
            },
          });
        }
      }

      return created;
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'CREATE',
      entidade: 'Evento',
      entidadeId: evento.id,
      depois: evento,
      req: request,
    });

    return NextResponse.json(evento, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (msg === ORG_FORBIDDEN) return orgForbiddenResponse();
    if (msg === ORG_REQUIRED) {
      return NextResponse.json({ error: 'Selecione a organiza\u00e7\u00e3o do evento' }, { status: 400 });
    }
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as unknown as { issues?: { message: string }[] }).issues;
      const mensagem = issues?.[0]?.message || 'Dados inválidos';
      return NextResponse.json({ error: mensagem }, { status: 400 });
    }
    return NextResponse.json({ error: 'Erro ao criar evento' }, { status: 500 });
  }
}
