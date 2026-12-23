import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { aniversarioConfigSchema } from '@/lib/validations';
import { resolveOrgScope, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'aniversariantes', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar aniversariantes' }, { status: 403 });
    }
    const scope = await resolveOrgScope(user, null, new URL(request.url).searchParams.get('congregacaoId'));
    const where = scope.congregacaoId
      ? { congregacaoId: scope.congregacaoId }
      : scope.mode === 'ALL' ? {} : { organizacaoId: { in: scope.orgIds } };
    return NextResponse.json(await prisma.configuracaoAniversariantes.findMany({ where }));
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar configuração' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'aniversariantes', 'editar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const parsed = aniversarioConfigSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: 'Configuração inválida' }, { status: 400 });
    const scope = await resolveOrgScope(user, null, user.role === 'SUPER_ADMIN' ? parsed.data.congregacaoId : null);
    const congregacaoId = scope.congregacaoId || (user.role === 'SUPER_ADMIN' ? parsed.data.congregacaoId : null);
    if (!congregacaoId) return NextResponse.json({ error: 'Selecione uma congregação' }, { status: 400 });
    const congregacao = await prisma.congregacao.findFirst({
      where: { id: congregacaoId, ativo: true },
      select: { id: true, organizacaoId: true },
    });
    if (!congregacao) return NextResponse.json({ error: 'Congregação inválida' }, { status: 403 });
    const anterior = await prisma.configuracaoAniversariantes.findUnique({ where: { congregacaoId } });
    const config = await prisma.configuracaoAniversariantes.upsert({
      where: { congregacaoId },
      create: { organizacaoId: congregacao.organizacaoId, congregacaoId, lembretesAtivos: parsed.data.lembretesAtivos, horarioLembrete: parsed.data.horarioLembrete, mensagemModelo: parsed.data.mensagemModelo },
      update: { lembretesAtivos: parsed.data.lembretesAtivos, horarioLembrete: parsed.data.horarioLembrete, mensagemModelo: parsed.data.mensagemModelo },
    });
    await writeAudit({ userId: user.id, organizacaoId: congregacao.organizacaoId, acao: 'UPDATE', entidade: 'ConfiguracaoAniversariantes', entidadeId: config.id, antes: anterior, depois: config, req: request });
    return NextResponse.json(config);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao salvar configuração' }, { status: 500 });
  }
}
