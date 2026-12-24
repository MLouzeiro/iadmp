import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { combinarDataHora, parseDataDateOnly, separarDataHora } from '@/lib/datas';
import { eventoAtualizarSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';
import {
  assertOrgAccess,
  resolveCongregacaoId,
  ORG_FORBIDDEN,
  orgForbiddenResponse,
} from '@/lib/tenant';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'eventos', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar eventos' }, { status: 403 });
    }
    const { id } = await params;
    const evento = await prisma.evento.findUnique({
      where: { id },
      include: {
        categoria: true,
        campanhas: { orderBy: [{ principal: 'desc' }, { createdAt: 'asc' }] },
        avaliacao: true,
        participantes: true,
        financeiro: true,
        tarefas: true,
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
    });
    if (!evento) {
      return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });
    }
    await assertOrgAccess(user.id, evento.organizacaoId, request, evento.congregacaoId);
    return NextResponse.json(evento);
  } catch (error) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (msg === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar evento' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'eventos', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para editar eventos' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.evento.findUnique({
      where: { id },
      include: { organizadores: true },
    });
    if (!existing) return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });

    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);

    const body = await lerCorpo(request, eventoAtualizarSchema);
    const data: Record<string, unknown> = {};
    if (body.nome !== undefined) data.nome = body.nome;
    if (body.categoriaId !== undefined) data.categoriaId = body.categoriaId || null;
    // dataEvento é instante exato de início (data + hora em Fortaleza); dataInicio sincronizada.
    // Editar sem informar hora preserva a hora existente (eventos antigos ficam "sem hora definida").
    if (body.dataEvento !== undefined || body.horaInicio !== undefined) {
      const dataBase =
        body.dataEvento !== undefined
          ? String(body.dataEvento)
          : separarDataHora(existing.dataEvento).data;
      const horaBase =
        body.horaInicio !== undefined && body.horaInicio !== ''
          ? String(body.horaInicio)
          : separarDataHora(existing.dataEvento).hora;
      const inicioInstante = combinarDataHora(dataBase, horaBase);
      data.dataEvento = inicioInstante;
      data.dataInicio = inicioInstante;
    } else if (body.dataInicio !== undefined && body.dataInicio !== null) {
      data.dataInicio = parseDataDateOnly(body.dataInicio);
    }
    if (body.dataFim !== undefined) {
      data.dataFim = body.dataFim ? combinarDataHora(String(body.dataFim), body.horaFim || '23:59') : null;
    }
    if (body.inscricoesAbremEm !== undefined) data.inscricoesAbremEm = body.inscricoesAbremEm ? parseDataDateOnly(body.inscricoesAbremEm) : null;
    if (body.inscricoesFechamEm !== undefined) data.inscricoesFechamEm = body.inscricoesFechamEm ? parseDataDateOnly(body.inscricoesFechamEm) : null;
    if (body.tema !== undefined) data.tema = body.tema;
    if (body.preletores !== undefined) data.preletores = body.preletores;
    if (body.diasDuracao !== undefined) data.diasDuracao = body.diasDuracao;
    if (body.status !== undefined) data.status = body.status;
    if (body.observacoes !== undefined) data.observacoes = body.observacoes;
    if (body.local !== undefined) data.local = body.local;
    if (body.responsavelGeral !== undefined) data.responsavelGeral = body.responsavelGeral;
    if (body.imagemUrl !== undefined) data.imagemUrl = body.imagemUrl || null;
    if (body.publicarNoSite !== undefined) {
      data.publicarNoSite = body.publicarNoSite;
      // Regra de curadoria: despublicar na congregação remove o evento do portal geral.
      if (body.publicarNoSite === false) {
        data.destaqueNoPortalGeral = false;
        data.solicitadoPortalGeral = false;
        data.solicitadoPorId = null;
        data.solicitadoEm = null;
        data.curadoriaStatus = 'NENHUMA';
        if (body.destaqueNoPortalGeral === true) {
          return NextResponse.json(
            { error: 'Evento despublicado não pode permanecer em destaque no portal geral' },
            { status: 400 }
          );
        }
      }
    }
    if (body.exibirContagemRegressiva !== undefined) data.exibirContagemRegressiva = body.exibirContagemRegressiva;
    // destaqueNoPortalGeral e campos de curadoria são gerenciados apenas pelo
    // master (aqui ou em /api/curadoria/eventos) — body de não-master é ignorado.
    if (user.role === 'SUPER_ADMIN' && body.destaqueNoPortalGeral !== undefined) {
      if (body.destaqueNoPortalGeral) {
        if (body.publicarNoSite === false) {
          return NextResponse.json(
            { error: 'Evento despublicado não pode permanecer em destaque no portal geral' },
            { status: 400 }
          );
        }
        data.destaqueNoPortalGeral = true;
        data.curadoriaStatus = 'APROVADA';
        data.curadoriaPorId = user.id;
        data.curadoriaEm = new Date();
      } else {
        data.destaqueNoPortalGeral = false;
        data.curadoriaStatus = 'NENHUMA';
        data.curadoriaPorId = user.id;
        data.curadoriaEm = new Date();
      }
    }
    if (body.orcamentoPrevisto !== undefined) data.orcamentoPrevisto = body.orcamentoPrevisto;
    if (body.aceitaInscricoes !== undefined) data.aceitaInscricoes = Boolean(body.aceitaInscricoes);
    if (body.limiteInscricoes !== undefined) data.limiteInscricoes = body.limiteInscricoes ?? null;
    if (body.taxaInscricao !== undefined) data.taxaInscricao = body.taxaInscricao ?? null;
    if (body.chavePix !== undefined) data.chavePix = body.chavePix || null;
    if (body.tipoChavePix !== undefined) data.tipoChavePix = body.tipoChavePix || null;
    if (body.nomeRecebedor !== undefined) data.nomeRecebedor = body.nomeRecebedor || null;
    if (body.cidadeRecebedor !== undefined) data.cidadeRecebedor = body.cidadeRecebedor || null;
    if (body.congregacaoId !== undefined || body.congregacao !== undefined) {
      data.congregacaoId = await resolveCongregacaoId(existing.organizacaoId, {
        congregacaoId: body.congregacaoId,
        congregacao: body.congregacao,
      });
    }

    const paraMs = (v: unknown): number | null => {
      if (!v) return null;
      const d = v instanceof Date ? v : new Date(String(v));
      return isNaN(d.getTime()) ? null : d.getTime();
    };
    const inicioFinalMs = paraMs(data.dataEvento ?? existing.dataEvento);
    const fimFinalMs =
      data.dataFim !== undefined ? paraMs(data.dataFim) : paraMs(existing.dataFim);
    if (inicioFinalMs !== null && fimFinalMs !== null && fimFinalMs <= inicioFinalMs) {
      return NextResponse.json({ error: 'O término deve ser posterior ao início do evento' }, { status: 400 });
    }

    const evento = await prisma.$transaction(async (tx) => {
      const updated = await tx.evento.update({
        where: { id },
        data,
        include: { categoria: true, congregacao: { select: { id: true, nome: true } } },
      });

      if (body.organizadores && Array.isArray(body.organizadores)) {
        await tx.eventoOrganizador.deleteMany({ where: { eventoId: id } });
        for (const org of body.organizadores) {
          await tx.eventoOrganizador.create({
            data: {
              eventoId: id,
              liderancaId: org.liderancaId || null,
              membroId: org.membroId || null,
              userId: org.userId || null,
              funcao: org.funcao || 'APOIO',
              principal: org.principal || false,
            },
          });
        }
      }

      return updated;
    });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'UPDATE',
      entidade: 'Evento',
      entidadeId: id,
      antes: existing,
      depois: evento,
      req: request,
    });

    return NextResponse.json(evento);
  } catch (error) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (msg === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao atualizar evento' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const podeExcluir = await hasPermission(user.id, 'eventos', 'excluir');
    if (!podeExcluir) return NextResponse.json({ error: 'Sem permissão para excluir eventos' }, { status: 403 });

    const { id } = await params;
    const existing = await prisma.evento.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });

    await assertOrgAccess(user.id, existing.organizacaoId, request, existing.congregacaoId);
    await prisma.evento.delete({ where: { id } });

    await writeAudit({
      userId: user.id,
      organizacaoId: existing.organizacaoId,
      acao: 'DELETE',
      entidade: 'Evento',
      entidadeId: id,
      antes: existing,
      req: request,
    });

    return NextResponse.json({ message: 'Evento excluído' });
  } catch (error) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (msg === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao excluir evento' }, { status: 500 });
  }
}
