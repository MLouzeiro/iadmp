import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission, canManageOrganization } from '@/lib/auth-helpers';
import { getEscopoOrganizacao, filtroOrganizacao, garantirOrganizacao } from '@/lib/escopo';
import { canalEscritaSchema } from '@/lib/validations';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const escopo = await getEscopoOrganizacao(request);
    if (!(await hasPermission(escopo.user.id, 'comunicacao', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar canais' }, { status: 403 });
    }
    const { id } = await params;

    const canal = await prisma.canalOficial.findUnique({
      where: { id },
      include: { organizacao: { select: { id: true, nome: true } } },
    });

    if (!canal) return NextResponse.json({ error: 'Canal não encontrado' }, { status: 404 });

    await garantirOrganizacao(escopo, canal.organizacaoId, { entidade: 'CanalOficial', entidadeId: id, req: request });

    return NextResponse.json({ canal });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
    console.error('GET /api/comunicacao/canais/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar canais compartilhados' }, { status: 403 });
    const { id } = await params;
    const hasPerm = await hasPermission(user.id, 'comunicacao', 'gerenciar_canais');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para gerenciar canais' }, { status: 403 });

    const existing = await prisma.canalOficial.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Canal não encontrado' }, { status: 404 });

    const canManage = await canManageOrganization(user.id, existing.organizacaoId);
    if (!canManage) return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });

    const body = await lerCorpo(request, canalEscritaSchema);
    const { tipo, nome, url, descricao, ativo, ordem } = body;

    if (url) {
      try {
        new URL(url);
      } catch {
        return NextResponse.json({ error: 'URL inválida' }, { status: 400 });
      }
      if (url.startsWith('javascript:') || url.startsWith('data:')) {
        return NextResponse.json({ error: 'URL contém esquema não permitido' }, { status: 400 });
      }
    }

    if (tipo) {
      const tiposValidos = ['youtube', 'instagram', 'facebook', 'tiktok', 'whatsapp', 'site', 'telegram'];
      if (!tiposValidos.includes(tipo)) {
        return NextResponse.json({ error: 'Tipo de canal inválido' }, { status: 400 });
      }
    }

    const canal = await prisma.canalOficial.update({
      where: { id },
      data: {
        tipo: tipo || existing.tipo,
        nome: nome || existing.nome,
        url: url || existing.url,
        descricao: descricao !== undefined ? descricao : existing.descricao,
        ativo: ativo !== undefined ? ativo : existing.ativo,
        ordem: ordem ?? existing.ordem,
        updatedById: user.id,
      },
      include: { organizacao: { select: { id: true, nome: true } } },
    });

    return NextResponse.json({ canal });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('PUT /api/comunicacao/canais/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Somente o MASTER pode alterar canais compartilhados' }, { status: 403 });
    const { id } = await params;
    const hasPerm = await hasPermission(user.id, 'comunicacao', 'excluir');
    if (!hasPerm) return NextResponse.json({ error: 'Sem permissão para excluir canais' }, { status: 403 });

    const existing = await prisma.canalOficial.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Canal não encontrado' }, { status: 404 });

    const canManage = await canManageOrganization(user.id, existing.organizacaoId);
    if (!canManage) return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });

    await prisma.canalOficial.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    const err = error as { message?: string };
    if (err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (err.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('DELETE /api/comunicacao/canais/[id] error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
