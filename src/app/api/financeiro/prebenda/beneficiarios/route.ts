import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { beneficiarioSchema } from '@/lib/validations';
import { lerCorpo } from '@/lib/validacao-http';
import { exigirPermissaoFinanceira, respostaErroFinanceiro } from '@/lib/financeiro-http';
import { serializarBeneficiario, PrebendaError } from '@/lib/prebenda';

const SEM_PERMISSAO = 'Sem permissão para a prebenda (exige financeiro:aprovar)';

export async function GET(request: NextRequest) {
  try {
    await exigirPermissaoFinanceira('aprovar', SEM_PERMISSAO);
    const escopo = await getEscopo(request);
    const ativo = new URL(request.url).searchParams.get('ativo');
    const beneficiarios = await prisma.beneficiario.findMany({
      where: {
        ...(escopo.organizacaoId ? { organizacaoId: escopo.organizacaoId } : {}),
        ...(ativo === 'true' || ativo === 'false' ? { ativo: ativo === 'true' } : {}),
      },
      orderBy: [{ ativo: 'desc' }, { nome: 'asc' }],
    });
    // CPF sempre mascarado na listagem (LGPD); completo só no informe.
    return NextResponse.json(beneficiarios.map((b) => serializarBeneficiario(b)));
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao listar beneficiários');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await exigirPermissaoFinanceira('aprovar', SEM_PERMISSAO);
    const body = await lerCorpo(request, beneficiarioSchema);
    const escopo = await getEscopo(request);
    const organizacaoId = organizacaoIdParaCriar(escopo, body.organizacaoId);
    const org = await prisma.organizacao.findFirst({ where: { id: organizacaoId, ativo: true }, select: { id: true } });
    if (!org) throw new PrebendaError(400, 'Organização inexistente ou inativa');

    try {
      const criado = await prisma.beneficiario.create({
        data: {
          organizacaoId,
          nome: body.nome,
          cpf: body.cpf,
          tipo: body.tipo,
          dependentes: body.dependentes,
          reterInss: body.reterInss,
          valorPadrao: body.valorPadrao ?? null,
        },
      });
      await writeAudit({
        userId: user.id,
        organizacaoId,
        acao: 'CREATE',
        entidade: 'Beneficiario',
        entidadeId: criado.id,
        depois: serializarBeneficiario(criado),
        req: request,
      });
      return NextResponse.json(serializarBeneficiario(criado), { status: 201 });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new PrebendaError(400, 'CPF já cadastrado nesta organização');
      }
      throw e;
    }
  } catch (error) {
    return respostaErroFinanceiro(error, 'Erro ao cadastrar beneficiário');
  }
}
