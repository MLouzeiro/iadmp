import { lerErro } from './financeiro-comum';

export const MSG_SEM_ACESSO = 'Seu perfil não tem acesso à prebenda (exige financeiro:aprovar)';

/** Como lerErro, mas com a mensagem específica de acesso à prebenda no 403. */
export async function lerErroPrebenda(res: Response, padrao: string): Promise<string> {
  if (res.status === 403) return MSG_SEM_ACESSO;
  return lerErro(res, padrao);
}

export interface Beneficiario {
  id: string;
  nome: string;
  cpf: string;
  tipo: 'PASTOR' | 'AUTONOMO';
  dependentes: number;
  reterInss: boolean;
  valorPadrao: number | null;
  ativo: boolean;
}

export interface Calculo {
  bruto: string;
  inss: string;
  deducaoDependentes: string;
  deducoesLegais: string;
  descontoSimplificado: boolean;
  deducaoAplicada: string;
  baseCalculo: string;
  aliquota: string;
  irrfTabela: string;
  redutor: string;
  irrf: string;
  liquido: string;
}

export interface Simulacao {
  calculo: Calculo;
  tabelaAno: number;
  tabelaConferida: boolean;
  aviso: string;
}

export interface PagamentoPrebenda {
  id: string;
  beneficiario: { id: string; nome: string; cpf: string };
  competencia: string;
  dataPagamento: string;
  valorBruto: number;
  inss: number;
  baseCalculo: number;
  irrf: number;
  liquido: number;
  status: 'PAGO' | 'RECOLHIDO' | 'CANCELADO';
  canceladoEm?: string | null;
  motivoCancelamento?: string | null;
  recolhidoEm: string | null;
}

export interface FaixaIrrf {
  ate: number | null;
  aliquota: number;
  deducao: number;
}

export interface Redutor {
  ate: number;
  reducaoMaxima: number;
  ateParcial: number;
  constante: number;
  fator: number;
}

export interface Prazos {
  darfDia: number;
  reinfDia: number;
  dctfwebDia: number;
  informeMes: number;
  informeDia: number;
  ecfMes: number;
  ecfDia: number;
}

export interface TabelaFiscal {
  ano: number;
  faixasIrrf: FaixaIrrf[];
  deducaoDependente: number;
  descontoSimplificado: number;
  redutor: Redutor | null;
  minimoRetencao: number;
  inssAliquota: number;
  inssTeto: number;
  prazos: Prazos;
  conferida: boolean;
  conferidaEm: string | null;
  observacoes: string | null;
}

export interface Obrigacao {
  tipo: string;
  titulo: string;
  referencia: string;
  vencimento: string;
  valor: number | null;
  situacao: 'RECOLHIDO' | 'PENDENTE' | 'ATRASADO' | 'A_VENCER' | 'CONFERIR' | 'DISPENSADO';
  observacao?: string;
}

/** Monta a query string com organizacaoId (usada apenas pelo SUPER_ADMIN). */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export function dataBR(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const dia = String(d.getUTCDate()).padStart(2, '0');
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dia}/${mes}/${d.getUTCFullYear()}`;
}

export const MESES_NOME = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export function rotuloMes(anoMes: string): string {
  const [a, m] = anoMes.split('-');
  return `${MESES_NOME[Number(m) - 1] ?? m}/${a}`;
}

export function anoMesDeIso(iso: string): string {
  return iso.slice(0, 7);
}
