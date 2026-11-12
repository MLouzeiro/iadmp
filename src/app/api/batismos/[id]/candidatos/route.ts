import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { batismoCandidatoSchema } from '@/lib/validations';
import { assertOrgAccess, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'batismos', 'criar'))) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    const { id } = await params;
    const cerimonia = await prisma.batismoCerimonia.findUnique({ where: { id } });
    if (!cerimonia) return NextResponse.json({ error: 'Cerimônia não encontrada' }, { status: 404 });
    await assertOrgAccess(user.id, cerimonia.organizacaoId, request, cerimonia.congregacaoId);
    const parsed = batismoCandidatoSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos', details: parsed.error.flatten() }, { status: 400 });
    if (parsed.data.membroId) {
      const membro = await prisma.membro.findFirst({ where: { id: parsed.data.membroId, organizacaoId: cerimonia.organizacaoId, congregacaoId: cerimonia.congregacaoId }, select: { id: true } });
      if (!membro) return NextResponse.json({ error: 'Membro não pertence a esta congregação' }, { status: 403 });
    }
    const candidato = await prisma.batismoCandidato.create({
      data: { ...parsed.data, dataNascimento: parsed.data.dataNascimento ? new Date(parsed.data.dataNascimento) : null, dataPreparacao: parsed.data.dataPreparacao ? new Date(parsed.data.dataPreparacao) : null, organizacaoId: cerimonia.organizacaoId, congregacaoId: cerimonia.congregacaoId, cerimoniaId: cerimonia.id },
    });
    await writeAudit({ userId: user.id, organizacaoId: cerimonia.organizacaoId, acao: 'CREATE', entidade: 'BatismoCandidato', entidadeId: candidato.id, depois: candidato, req: request });
    return NextResponse.json(candidato, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    return NextResponse.json({ error: 'Erro ao adicionar candidato' }, { status: 500 });
  }
}
