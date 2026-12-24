import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo } from '@/lib/escopo';
import { contaContabilUpdateSchema } from '@/lib/validations';
import { validarHierarquia } from '@/lib/plano-contas';
import { respostaErroFinanceiro } from '@/lib/financeiro-http';

/**
 * Edição parcial. Não há DELETE: contas são inativadas (`ativo: false`) para
 * preservar o histórico das categorias e relatórios vinculados.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'aprovar'))) {
      return NextResponse.json({ error: 'Sem permissão para alterar o plano de contas' }, { status: 403 });
    }
    const { id } = await params;
    const existente = await prisma.contaContabil.findUnique({ where: { id } });
    if (!existente) return NextResponse.json({ error: 'Conta não encontrada' }, { status: 404 });

    const escopo = await getEscopo(request);
    if (!escopo.isMaster && existente.organizacaoId !== escopo.organizacaoId) {
      return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
    }

    const validado = contaContabilUpdateSchema.parse(await request.json());
    const data: Record<string, unknown> = {};
    if (validado.nome !== undefined) data.nome = validado.nome;
    if (validado.ativo !== undefined) data.ativo = validado.ativo;
    if (validado.codigo !== undefined && validado.codigo !== existente.codigo) {
      const duplicada = await prisma.contaContabil.findFirst({
        where: { organizacaoId: existente.organizacaoId, codigo: validado.codigo, NOT: { id } },
        select: { id: true },
      });
      if (duplicada) return NextResponse.json({ error: `Já existe uma conta com o código ${validado.codigo}` }, { status: 400 });
      data.codigo = validado.codigo;
    }
    if (validado.tipo !== undefined) data.tipo = validado.tipo;
    if (validado.paiId !== undefined) data.paiId = validado.paiId || null;

    const paiId = (data.paiId as string | null | undefined) ?? (validado.paiId === undefined ? existente.paiId : null);
    if (paiId === id) return NextResponse.json({ error: 'A conta não pode ser pai dela mesma' }, { status: 400 });
    const pai = paiId
      ? await prisma.contaContabil.findFirst({ where: { id: paiId, organizacaoId: existente.organizacaoId }, select: { codigo: true, tipo: true } })
      : null;
    if (paiId && !pai) return NextResponse.json({ error: 'Conta pai não encontrada' }, { status: 400 });
    const erroHierarquia = validarHierarquia(
      { codigo: (data.codigo as string) ?? existente.codigo, tipo: (data.tipo as string) ?? existente.tipo },
      pai
    );
    if (erroHierarquia) return NextResponse.json({ error: erroHierarquia }, { status: 400 });

    const conta = await prisma.contaContabil.update({ where: { id }, data });
    await writeAudit({
      userId: user.id, organizacaoId: existente.organizacaoId, acao: 'UPDATE', entidade: 'ContaContabil',
      entidadeId: id, antes: existente, depois: conta, req: request,
    });
    return NextResponse.json(conta);
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao atualizar conta contábil');
  }
}
