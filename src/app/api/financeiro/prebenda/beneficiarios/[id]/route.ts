import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, garantirOrganizacao } from '@/lib/escopo';
import { beneficiarioUpdateSchema } from '@/lib/validations';
import { lerCorpo } from '@/lib/validacao-http';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { serializarBeneficiario, PrebendaError } from '@/lib/prebenda';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', 'Sem permissão para a prebenda (exige financeiro:aprovar)');
    const { id } = await params;
    const body = await lerCorpo(request, beneficiarioUpdateSchema);
    const escopo = await getEscopo(request);

    const existente = await prisma.beneficiario.findUnique({ where: { id } });
    if (!existente) throw new PrebendaError(404, 'Beneficiário não encontrado');
    await garantirOrganizacao(escopo, existente.organizacaoId, { entidade: 'Beneficiario', entidadeId: id, req: request });

    // CPF não é editável: um CPF errado vira um novo cadastro (o histórico de pagamentos fica no antigo).
    const data: Record<string, unknown> = {};
    if (body.nome !== undefined) data.nome = body.nome;
    if (body.tipo !== undefined) data.tipo = body.tipo;
    if (body.dependentes !== undefined) data.dependentes = body.dependentes;
    if (body.reterInss !== undefined) data.reterInss = body.reterInss;
    if (body.valorPadrao !== undefined) data.valorPadrao = body.valorPadrao;
    if (body.ativo !== undefined) data.ativo = body.ativo;

    const atualizado = await prisma.beneficiario.update({ where: { id }, data });
    await writeAudit({
      userId: user.id,
      organizacaoId: existente.organizacaoId,
      acao: 'UPDATE',
      entidade: 'Beneficiario',
      entidadeId: id,
      antes: serializarBeneficiario(existente),
      depois: serializarBeneficiario(atualizado),
      req: request,
    });
    return NextResponse.json(serializarBeneficiario(atualizado));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao atualizar beneficiário');
  }
}
