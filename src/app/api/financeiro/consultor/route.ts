import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { lerCorpo, erroValidacao } from '@/lib/validacao-http';
import { consultorFinanceiroSchema } from '@/lib/validations';
import { GET as calcularSaude } from '@/app/api/financeiro/saude/route';
import {
  ACAO_AUDITORIA_CONSULTOR,
  AVISO_CONSULTOR,
  LIMITE_DIARIO_CONSULTOR,
  consultarIA,
  dicasPorRegras,
  inicioDoDiaFortaleza,
  montarSnapshot,
} from '@/lib/consultor-financeiro';

/**
 * POST /api/financeiro/consultor — dicas de saúde financeira.
 * Os números vêm de GET /api/financeiro/saude (mesmo escopo e permissão do usuário).
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'financeiro', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para consultar o financeiro' }, { status: 403 });
    }
    const { pergunta } = await lerCorpo(request, consultorFinanceiroSchema, { opcional: true });

    const usadasHoje = await prisma.auditLog.count({
      where: { userId: user.id, acao: ACAO_AUDITORIA_CONSULTOR, createdAt: { gte: inicioDoDiaFortaleza() } },
    });
    if (usadasHoje >= LIMITE_DIARIO_CONSULTOR) {
      return NextResponse.json(
        { error: `Limite de ${LIMITE_DIARIO_CONSULTOR} consultas por dia atingido. Tente novamente amanhã.` },
        { status: 429 }
      );
    }

    const respostaSaude = await calcularSaude(request);
    if (respostaSaude.status !== 200) return respostaSaude;
    const snapshot = montarSnapshot(await respostaSaude.json());

    let fonte: 'ia' | 'regras' = 'regras';
    let modelo: string | null = null;
    let dicas = dicasPorRegras(snapshot);
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (apiKey) {
      try {
        const r = await consultarIA(snapshot, pergunta || undefined, {
          apiKey,
          modelo: process.env.FINANCEIRO_CONSULTOR_MODEL || undefined,
        });
        dicas = r.dicas;
        modelo = r.modelo;
        fonte = 'ia';
      } catch (erroIA) {
        // Falha, timeout ou recusa: segue com as dicas por regras (sem detalhes sensíveis no log).
        console.warn('[financeiro/consultor] IA indisponível, usando regras:', erroIA instanceof Error ? erroIA.message : 'erro');
      }
    }

    // A pergunta não é gravada: pode conter dados pessoais.
    await writeAudit({
      userId: user.id,
      acao: ACAO_AUDITORIA_CONSULTOR,
      entidade: 'ConsultorFinanceiro',
      detalhes: { fonte, modelo, comPergunta: Boolean(pergunta) },
      req: request,
    });

    return NextResponse.json({
      fonte,
      modelo,
      dicas,
      aviso: AVISO_CONSULTOR,
      mes: snapshot.mes,
      consultasRestantes: Math.max(0, LIMITE_DIARIO_CONSULTOR - usadasHoje - 1),
      geradoEm: new Date().toISOString(),
    });
  } catch (error) {
    const invalido = erroValidacao(error);
    if (invalido) return invalido;
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }
    console.error('[financeiro/consultor] erro:', error instanceof Error ? error.message : 'erro');
    return NextResponse.json({ error: 'Erro ao gerar as dicas financeiras' }, { status: 500 });
  }
}
