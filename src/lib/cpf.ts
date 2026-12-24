/** Só os dígitos do CPF. */
export function limparCpf(valor: string): string {
  return (valor || '').replace(/\D/g, '');
}

/** Valida os dígitos verificadores. Rejeita sequências repetidas (111.111.111-11). */
export function cpfValido(valor: string): boolean {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digito = (ate: number) => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(cpf[i]) * (ate + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(9) === Number(cpf[9]) && digito(10) === Number(cpf[10]);
}

/** Máscara LGPD para listagens: ***.456.789-** */
export function mascararCpf(valor: string): string {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11) return '***';
  return `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;
}

/** Formato completo 123.456.789-09 (só no informe de rendimentos e no relatório do contador). */
export function formatarCpf(valor: string): string {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11) return valor;
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}
