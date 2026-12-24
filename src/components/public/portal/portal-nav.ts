export const PORTAL_NAV = [
  { label: 'Início', href: '/' },
  { label: 'A Igreja', href: '/sobre' },
  { label: 'Programações', href: '/eventos' },
  { label: 'Pregações', href: '/pregacoes' },
  { label: 'Galeria', href: '/galeria' },
  { label: 'Liderança', href: '/lideranca' },
  { label: 'Contato', href: '/contato' },
] as const;

export function isPortalNavActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
