/**
 * Formatação de valores para exibição (pt-BR). Use só no frontend/relatórios:
 * a API devolve números crus (convenção do projeto).
 */
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** `R$ 1.234,56`. Aceita number, string numérica, Decimal do Prisma ou vazio (→ R$ 0,00). */
export function formatarMoeda(valor: number | string | { toString(): string } | null | undefined): string {
  const n = typeof valor === 'number' ? valor : parseFloat(String(valor ?? 0));
  return BRL.format(Number.isFinite(n) ? n : 0);
}
