import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { batismoCerimoniaSchema } from '@/lib/validations';
import { resolveOrgScope, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'visualizar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const params = new URL(request.url).searchParams;
    const scope = await resolveOrgScope(user, params.get('organizacaoId'), params.get('congregacaoId'));
    const where: Record<string, unknown> = {};
    if (scope.requestedOrgId) where.organizacaoId = scope.requestedOrgId;
    else if (scope.mode !== 'ALL') where.organizacaoId = { in: scope.orgIds };
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;
    if (params.get('status')) where.status = params.get('status');
    const cerimonias = await prisma.batismoCerimonia.findMany({
      where,
      include: { congregacao: { select: { id: true, nome: true } }, candidatos: { select: { id: true, status: true } } },
      orderBy: { data: 'asc' },
    });
    const ano = new Date().getFullYear();
    const totalInscritos = cerimonias.reduce((total, item) => total + item.candidatos.filter((c) => c.status !== 'DESISTIU').length, 0);
    const totalBatizados = await prisma.batismoCandidato.count({ where: { ...where, status: 'BATIZADO', dataBatismo: { gte: new Date(ano, 0, 1), lt: new Date(ano + 1, 0, 1) } } });
    return NextResponse.json({ cerimonias, kpis: { proximas: cerimonias.filter((item) => item.data >= new Date() && item.status !== 'CANCELADO').length, inscritos: totalInscritos, batizadosNoAno: totalBatizados } });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao buscar cerimônias' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'criar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const parsed = batismoCerimoniaSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos', details: parsed.error.flatten() }, { status: 400 });
    const params = new URL(request.url).searchParams;
    const scope = await resolveOrgScope(user, null, user.role === 'SUPER_ADMIN' ? parsed.data.congregacaoId || params.get('congregacaoId') : null);
    const congregacaoId = scope.congregacaoId;
    if (!congregacaoId) return NextResponse.json({ error: 'Selecione uma congregação' }, { status: 400 });
    const congregation = await prisma.congregacao.findFirst({ where: { id: congregacaoId, ativo: true }, select: { id: true, organizacaoId: true } });
    if (!congregation) return NextResponse.json({ error: 'Congregação inválida' }, { status: 403 });
    const cerimonia = await prisma.batismoCerimonia.create({
      data: { organizacaoId: congregation.organizacaoId, congregacaoId, data: new Date(parsed.data.data), hora: parsed.data.hora, local: parsed.data.local, ministrante: parsed.data.ministrante, status: parsed.data.status, observacoes: parsed.data.observacoes },
    });
    await writeAudit({ userId: user.id, organizacaoId: congregation.organizacaoId, acao: 'CREATE', entidade: 'BatismoCerimonia', entidadeId: cerimonia.id, depois: cerimonia, req: request });
    return NextResponse.json(cerimonia, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao criar cerimônia' }, { status: 500 });
  }
}
