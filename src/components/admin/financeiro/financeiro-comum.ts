export function formatarMoeda(v: string | number | null | undefined): string {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export async function lerErro(res: Response, padrao: string): Promise<string> {
  if (res.status === 403) return 'Você não tem permissão para esta ação.';
  const d = await res.json().catch(() => ({}));
  return (d && typeof d.error === 'string' && d.error) || padrao;
}
