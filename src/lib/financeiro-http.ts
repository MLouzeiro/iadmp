import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { FechamentoError } from '@/lib/financeiro-fechamento';

/** Mapeia erros das rotas do financeiro v2 (fechamento, contas) para respostas padronizadas. */
export function respostaErroFinanceiro(error: unknown, padrao: string) {
  if (error instanceof FechamentoError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ error: error.issues[0]?.message || 'Dados inválidos' }, { status: 400 });
  }
  const msg = error instanceof Error ? error.message : '';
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
