import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { FechamentoError } from '@/lib/financeiro-fechamento';
import { PrebendaError } from '@/lib/prebenda';
import { ErroFinanceiro } from '@/lib/financeiro-erro';
import { PERIODO_FECHADO, MENSAGEM_PERIODO_FECHADO } from '@/lib/financeiro-periodo';
import { erroValidacao } from '@/lib/validacao-http';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';

/** Sessão + permissão do módulo financeiro; lança PrebendaError(403) se faltar. */
export async function exigirPermissaoFinanceira(acao: string, mensagem: string) {
  const user = await requireAuth();
  if (!(await hasPermission(user.id, 'financeiro', acao))) throw new PrebendaError(403, mensagem);
  return user;
}

/** Mapeia erros das rotas do financeiro v2 (fechamento, contas) para respostas padronizadas. */
export function respostaErroFinanceiro(error: unknown, padrao: string) {
  if (error instanceof FechamentoError || error instanceof PrebendaError || error instanceof ErroFinanceiro) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const invalido = erroValidacao(error);
  if (invalido && !(error instanceof ZodError)) return invalido;
  if (error instanceof ZodError) {
    return NextResponse.json({ error: error.issues[0]?.message || 'Dados inválidos' }, { status: 400 });
  }
  const msg = error instanceof Error ? error.message : '';
  if (msg === PERIODO_FECHADO) return NextResponse.json({ error: MENSAGEM_PERIODO_FECHADO }, { status: 400 });
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Registro fora do seu escopo' }, { status: 403 });
  if (msg === 'ORG_REQUIRED') return NextResponse.json({ error: 'Selecione a organização' }, { status: 400 });
  if (msg === 'CONGREGACAO_REQUIRED') return NextResponse.json({ error: 'Selecione a congregação' }, { status: 400 });
  console.error(padrao, msg);
  return NextResponse.json({ error: padrao }, { status: 500 });
}

export function serializarFechamento(f: Record<string, unknown>) {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v.toString()));
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null) ?? null);
  return {
    ...f,
    saldoInicial: num(f.saldoInicial),
    totalEntradas: num(f.totalEntradas),
    totalSaidas: num(f.totalSaidas),
    saldoFinal: num(f.saldoFinal),
    fechadoEm: iso(f.fechadoEm),
    reabertoEm: iso(f.reabertoEm),
    createdAt: iso(f.createdAt),
    updatedAt: iso(f.updatedAt),
  };
}
