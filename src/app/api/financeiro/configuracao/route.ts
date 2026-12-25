import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { getEscopo, organizacaoIdParaCriar } from '@/lib/escopo';
import { configuracaoFinanceiraSchema } from '@/lib/validations';
import { valorNumerico } from '@/lib/financeiro-calculo';

function serializar(config: {
  id: string;
  organizacaoId: string;
  fundoReservaMetaMeses: number;
  fundoReservaAtual: { toString(): string } | number;
  despesaFixaMensal: { toString(): string } | number;
  mesesHistorico: number;
  cnpj?: string | null;
  valorAlcadaAprovacao?: { toString(): string } | number | null;
  percentualRepasse?: { toString(): string } | number | null;
  baseRepasse?: string;
  updatedAt: Date;
} | null) {
  if (!config) {
    return {
      id: null,
      organizacaoId: null,
      fundoReservaMetaMeses: 6,
      fundoReservaAtual: 0,
      despesaFixaMensal: 0,
      mesesHistorico: 6,
      cnpj: null,
      valorAlcadaAprovacao: null,
      percentualRepasse: null,
      baseRepasse: 'DIZIMO',
      updatedAt: null,
    };
  }
  return {
    id: config.id,
    organizacaoId: config.organizacaoId,
    fundoReservaMetaMeses: config.fundoReservaMetaMeses,
    fundoReservaAtual: valorNumerico(config.fundoReservaAtual),
    despesaFixaMensal: valorNumerico(config.despesaFixaMensal),
    mesesHistorico: config.mesesHistorico,
    cnpj: config.cnpj ?? null,
    valorAlcadaAprovacao:
      config.valorAlcadaAprovacao === null || config.valorAlcadaAprovacao === undefined
        ? null
        : valorNumerico(config.valorAlcadaAprovacao),
    percentualRepasse:
      config.percentualRepasse === null || config.percentualRepasse === undefined
        ? null
        : valorNumerico(config.percentualRepasse),
    baseRepasse: config.baseRepasse ?? 'DIZIMO',
    updatedAt: config.updatedAt.toISOString(),
  };
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeVer = await hasPermission(user.id, 'financeiro', 'visualizar');
    if (!podeVer) return NextResponse.json({ error: 'Sem permissão para visualizar configuração financeira' }, { status: 403 });

    const escopo = await getEscopo(request);
    if (escopo.organizacaoId) {
      const config = await prisma.configuracaoFinanceira.findUnique({
        where: { organizacaoId: escopo.organizacaoId },
      });
      return NextResponse.json(serializar(config));
    }

    const organizacaoIds = Array.from(new Set(escopo.congregacoes.map((c) => c.organizacaoId)));
    const configs = await prisma.configuracaoFinanceira.findMany({
      where: organizacaoIds.length ? { organizacaoId: { in: organizacaoIds } } : undefined,
    });
    return NextResponse.json({
      consolidado: {
        fundoReservaMetaMeses: configs.length ? Math.max(6, ...configs.map((c) => c.fundoReservaMetaMeses)) : 6,
        fundoReservaAtual: configs.reduce((acc, c) => acc + valorNumerico(c.fundoReservaAtual), 0),
        despesaFixaMensal: configs.reduce((acc, c) => acc + valorNumerico(c.despesaFixaMensal), 0),
        mesesHistorico: configs.length ? Math.max(6, ...configs.map((c) => c.mesesHistorico)) : 6,
      },
      organizacoes: configs.map(serializar),
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    console.error('[financeiro/configuracao] erro:', error);
    return NextResponse.json({ error: 'Erro ao buscar configuração financeira' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth();
    const podeEditar = await hasPermission(user.id, 'financeiro', 'editar');
    if (!podeEditar) return NextResponse.json({ error: 'Sem permissão para editar configuração financeira' }, { status: 403 });

    const escopo = await getEscopo(request);
    const body = await request.json();
    const validado = configuracaoFinanceiraSchema.parse(body);

    let organizacaoId: string;
    try {
      organizacaoId = organizacaoIdParaCriar(escopo, body.organizacaoId);
    } catch (e) {
      if (e instanceof Error && e.message === 'ORG_REQUIRED') {
        return NextResponse.json({ error: 'Selecione a organização' }, { status: 400 });
      }
      throw e;
    }

    const data: Record<string, unknown> = {};
    if (validado.fundoReservaMetaMeses !== undefined) data.fundoReservaMetaMeses = validado.fundoReservaMetaMeses;
    if (validado.fundoReservaAtual !== undefined) data.fundoReservaAtual = validado.fundoReservaAtual;
    if (validado.despesaFixaMensal !== undefined) data.despesaFixaMensal = validado.despesaFixaMensal;
    if (validado.mesesHistorico !== undefined) data.mesesHistorico = validado.mesesHistorico;
    if (validado.cnpj !== undefined) data.cnpj = validado.cnpj || null;
    if (validado.valorAlcadaAprovacao !== undefined) {
      // Segregação: quem só edita o financeiro não pode afrouxar a própria alçada.
      if (!(await hasPermission(user.id, 'financeiro', 'aprovar'))) {
        return NextResponse.json({ error: 'Alterar a alçada de aprovação exige financeiro:aprovar' }, { status: 403 });
      }
      data.valorAlcadaAprovacao = validado.valorAlcadaAprovacao ? validado.valorAlcadaAprovacao : null;
    }
    if (validado.percentualRepasse !== undefined || validado.baseRepasse !== undefined) {
      // O repasse é definido pela sede: a própria igreja não reduz o que deve repassar.
      if (user.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'Somente o MASTER define o repasse à sede' }, { status: 403 });
      }
      if (validado.percentualRepasse !== undefined) data.percentualRepasse = validado.percentualRepasse || null;
      if (validado.baseRepasse !== undefined) data.baseRepasse = validado.baseRepasse;
    }

    const config = await prisma.configuracaoFinanceira.upsert({
      where: { organizacaoId },
      create: { organizacaoId, ...data },
      update: data,
    });

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'UPDATE',
      entidade: 'ConfiguracaoFinanceira',
      entidadeId: config.id,
      depois: config,
      req: request,
    });

    return NextResponse.json(serializar(config));
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (error instanceof Error && error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    if (error instanceof Error && error.name === 'ZodError') return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });
    console.error('[financeiro/configuracao] erro:', error);
    return NextResponse.json({ error: 'Erro ao salvar configuração financeira' }, { status: 500 });
  }
}
