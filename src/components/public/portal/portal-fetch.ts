export async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function apenasDigitos(valor: string | null | undefined) {
  return (valor || '').replace(/\D/g, '');
}

export function formatarNumero(valor: number) {
  return new Intl.NumberFormat('pt-BR').format(valor);
}
