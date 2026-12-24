/** Erro de regra de negócio do financeiro com status HTTP (tratado por respostaErroFinanceiro). */
export class ErroFinanceiro extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ErroFinanceiro';
  }
}
