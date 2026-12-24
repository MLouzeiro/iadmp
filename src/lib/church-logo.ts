const CHURCH_LOGOS: { match: string[]; src: string }[] = [
  { match: ['vilasarney', 'vila-sarney'], src: '/logo/logo.png' },
  { match: ['cidade-operaria', 'cidadeoperaria'], src: '/logo/cidade-operaria.png' },
  { match: ['novo-renascer', 'novorenascer'], src: '/logo/novo-renascer.png' },
  { match: ['res-tiradentes', 'tiradentes'], src: '/logo/res-tiradentes.png' },
];

export const DEFAULT_CHURCH_LOGO = '/logo/geral.png';

/**
 * Resolve o logo de uma congregação a partir do slug da organização.
 * Logos locais (public/logo) têm prioridade; caso contrário usa o logo
 * cadastrado no banco e, por fim, o logo geral sem nome de local.
 */
export function resolveChurchLogo(slug?: string | null, fallbackUrl?: string | null): string {
  const normalized = (slug || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');

  if (normalized) {
    for (const entry of CHURCH_LOGOS) {
      if (entry.match.some((match) => normalized.includes(match))) {
        return entry.src;
      }
    }
  }

  const fallback = fallbackUrl?.trim();
  return fallback || DEFAULT_CHURCH_LOGO;
}
