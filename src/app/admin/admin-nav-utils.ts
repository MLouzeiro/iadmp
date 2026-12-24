import { grupos, roleLabels, screenTitles } from '@/app/admin/admin-nav';

export function normalizar(valor: string) {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'US';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

export function abreviarRole(role: string) {
  const label = roleLabels[role] || role || 'Membro';
  return label
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'MB';
}

export function formatarContagem(valor: number) {
  if (valor >= 1000) {
    const compacto = (valor / 1000).toFixed(1).replace('.', ',');
    return `${compacto.replace(',0', '')}k`;
  }
  return String(valor);
}

export function baseDoPath(path: string) {
  return path.split('?')[0];
}

export function persistirCongregacaoAtiva(id: string) {
  if (!id) {
    document.cookie = 'iadmp-current-congregacao=; path=/; max-age=0; samesite=lax';
    return;
  }
  document.cookie = `iadmp-current-congregacao=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
}

export function tituloDaPagina(pathname: string) {
  if (screenTitles[pathname]) return screenTitles[pathname];
  if (pathname.startsWith('/admin/liturgia/')) return 'Liturgia — Programação';
  if (pathname.startsWith('/admin/comunicacao/pregacoes/')) return 'Pregação';
  if (pathname.startsWith('/admin/usuarios/')) return 'Usuário';
  if (pathname.startsWith('/admin/organizacoes/')) return 'Congregação';
  return 'Painel';
}

export function grupoDaPagina(pathname: string) {
  const raiz = pathname.split('/')[2] || '';
  const grupo = grupos.find((g) =>
    g.itens.some((item) => {
      const base = baseDoPath(item.path);
      const raizItem = base.split('/')[2] || '';
      return raizItem === raiz;
    })
  );
  return grupo?.label || '';
}
