export function normalizarTelefoneWhatsApp(telefone: string | null | undefined): string | null {
  if (!telefone) return null;
  const digitos = telefone.replace(/\D/g, '');
  if (!digitos) return null;
  return digitos.startsWith('55') ? digitos : `55${digitos}`;
}

export function criarLinkParabens(args: {
  telefone: string | null | undefined;
  nome: string;
  igreja: string;
  modelo: string;
}): string | null {
  const telefone = normalizarTelefoneWhatsApp(args.telefone);
  if (!telefone) return null;
  const texto = args.modelo.replaceAll('{nome}', args.nome).replaceAll('{igreja}', args.igreja);
  return `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`;
}
