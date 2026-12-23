import { NextResponse } from 'next/server';
import { ZodError, type ZodType } from 'zod';

/** Corpo da requisição ausente, malformado ou fora do schema: vira 400. */
export class CorpoInvalidoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorpoInvalidoError';
  }
}

/** Primeira falha do Zod em português: `Campo "titulo": deve ter até 300 caracteres`. */
export function mensagemZod(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Dados inválidos';
  const campo = issue.path.map(String).join('.');
  return campo ? `Campo "${campo}": ${issue.message}` : issue.message;
}

/**
 * Lê o JSON do corpo e valida com o schema, antes de qualquer acesso ao Prisma.
 * `opcional`: corpo vazio ou malformado conta como `{}` (rotas em que o corpo é facultativo).
 */
export async function lerCorpo<T>(
  request: Request,
  schema: ZodType<T>,
  opts?: { opcional?: boolean }
): Promise<T> {
  let bruto: unknown;
  try {
    bruto = await request.json();
  } catch {
    if (!opts?.opcional) throw new CorpoInvalidoError('Corpo da requisição inválido: envie um JSON');
    bruto = {};
  }
  const resultado = schema.safeParse(bruto ?? {});
  if (!resultado.success) throw new CorpoInvalidoError(mensagemZod(resultado.error));
  return resultado.data;
}

/** Use no início do `catch`: devolve 400 para erro de validação, ou null para seguir o fluxo. */
export function erroValidacao(error: unknown): NextResponse | null {
  if (error instanceof CorpoInvalidoError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ error: mensagemZod(error) }, { status: 400 });
  }
  return null;
}
