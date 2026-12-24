/**
 * Utilitários de data do projeto.
 *
 * Problema original (bug 11/10 -> 10/10): `new Date("2026-10-11")` é interpretado
 * como MEIA-NOITE UTC. No horário do Brasil (UTC-3) isso é 10/10 21:00, e
 * `toLocaleDateString('pt-BR')` passava a exibir 10/10.
 *
 * Convenção adotada:
 * - Campos SOMENTE DE DATA (input `type="date"`) são gravados como meia-noite UTC
 *   (`parseDataDateOnly`) — a data civil fica preservada na representação.
 * - A formatação desses campos usa os componentes **UTC** (`getUTC*`), portanto a
 *   data exibida é sempre a data civil correta, independente do fuso de quem vê.
 * - Campos com HORÁRIO real usam `formatarHora` (componentes UTC, coerentes com o
 *   valor digitado) e não são afetados pelo deslocamento de fuso.
 */

/** Interpreta `YYYY-MM-DD` como data LOCAL (fuso do servidor/usuário). Usado em janelas de período. */
export function parseDataLocal(valor: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!m) return new Date(valor);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Interpreta `YYYY-MM-DD` como data CIVIL, gravando em meia-noite UTC.
 * Evita o deslocamento de um dia na exibição (bug 11/10 -> 10/10).
 */
export function parseDataDateOnly(valor: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!m) return new Date(valor);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/**
 * Data CIVIL de movimentação financeira (`YYYY-MM-DD`), gravada ao MEIO-DIA de
 * Fortaleza (15:00 UTC). Mantém o mesmo dia tanto nos componentes UTC (exibição)
 * quanto no fuso da igreja — o que garante que um lançamento do dia 1 pertença ao
 * mês correto no fechamento mensal (meia-noite UTC cairia no mês anterior em UTC-3).
 */
export function parseDataFinanceira(valor: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!m) return new Date(valor);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 15));
}

/** Converte Date/ISO em `YYYY-MM-DD` (componentes UTC) — pronto para `<input type="date">`. */
export function paraInputDate(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** `11/10/2026` — componentes UTC, sempre fiel à data civil gravada. */
export function formatarDataBR(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return '';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${d.getUTCFullYear()}`;
}

/** `11 out 2026` — forma curta com mês abreviado (UTC). */
export function formatarDataCurta(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return '';
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${String(d.getUTCDate()).padStart(2, '0')} ${meses[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** `11 de outubro de 2026` — forma longa (UTC). */
export function formatarDataLonga(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return '';
  const meses = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  return `${d.getUTCDate()} de ${meses[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

/** `19:30` — componentes UTC (coerente com o horário digitado). */
export function formatarHora(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return '';
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** `11/10/2026 19:30` — data + hora (UTC). */
export function formatarDataHora(valor: string | Date | null | undefined): string {
  const data = formatarDataBR(valor);
  const hora = formatarHora(valor);
  if (!data) return '';
  return hora && hora !== '00:00' ? `${data} ${hora}` : data;
}

/** Dia do mês (UTC) — útil para badges em listas. */
export function diaDoMes(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return '';
  return String(d.getUTCDate()).padStart(2, '0');
}

/**
 * Dias at\u00e9 uma data (UTC).
 * - Positivo = futuro (ex.: 12 = "em 12 dias")
 * - 0 = hoje
 * - Negativo = passado (ex.: -3 = "h\u00e1 3 dias")
 * - 
ull = data inv\u00e1lida ou ausente
 */
export function diasAte(valor: string | Date | null | undefined): number | null {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return null;
  const agora = new Date();
  const alvoUTC = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const hojeUTC = Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate());
  return Math.round((alvoUTC - hojeUTC) / 86400000);
}

/** Formata a contagem regressiva: "em 12 dias", "hoje", "há 3 dias". */
export function formatarContagem(dias: number | null): string {
  if (dias === null) return '';
  if (dias > 1) return `em ${dias} dias`;
  if (dias === 1) return 'amanhã';
  if (dias === 0) return 'hoje';
  if (dias === -1) return 'ontem';
  return `há ${Math.abs(dias)} dias`;
}

/**
 * Fuso fixo do projeto: America/Fortaleza (UTC-3, sem horário de verão).
 * local = UTC - 3h, logo UTC = local + 3h.
 */
const OFFSET_FORTALEZA_MS = 3 * 60 * 60 * 1000;
const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const REGEX_DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Combina `YYYY-MM-DD` + `HH:mm` no fuso de Fortaleza em um instante (Date, UTC).
 * - `19:30` em Fortaleza => `22:30Z` (nunca desloca o dia civil).
 * - Hora vazia ou `00:00` => meia-noite UTC (convenção de data civil "sem hora definida").
 * - `23:30` em 31/12 vira `02:30Z` de 01/01 do ano seguinte (sem estourar mês/ano).
 */
export function combinarDataHora(dataISO: string, hora?: string | null): Date {
  const fonte = (dataISO ?? '').slice(0, 10);
  if (!REGEX_DIA.test(fonte)) return new Date(dataISO ?? '');
  const h = REGEX_HORA.test(hora ?? '') ? (hora as string) : '00:00';
  if (h === '00:00') return parseDataDateOnly(fonte);
  const [ano, mes, dia] = fonte.split('-').map(Number);
  const [horaNum, minNum] = h.split(':').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia, horaNum + 3, minNum, 0, 0));
}

/**
 * Separa um instante em `{ data: 'YYYY-MM-DD', hora: 'HH:mm' }` no fuso de Fortaleza.
 * Instantes gravados como meia-noite UTC (data civil "sem hora") são devolvidos
 * com a data UTC intacta e hora `00:00` — sem deslocar o dia.
 */
export function separarDataHora(valor: Date | string | null | undefined): { data: string; hora: string } {
  if (!valor) return { data: '', hora: '' };
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return { data: '', hora: '' };
  if (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  ) {
    return { data: d.toISOString().slice(0, 10), hora: '00:00' };
  }
  const local = new Date(d.getTime() - OFFSET_FORTALEZA_MS);
  return { data: local.toISOString().slice(0, 10), hora: local.toISOString().slice(11, 16) };
}

/**
 * `true` quando o instante tem horário real (não é meia-noite UTC / data civil).
 * Usado para tratar eventos antigos como "sem hora definida".
 */
export function temHorarioDefinido(valor: Date | string | null | undefined): boolean {
  if (!valor) return false;
  const iso = valor instanceof Date ? valor.toISOString() : String(valor);
  return iso.length > 10 && !/T00:00:00(?:\.000)?Z$/.test(iso);
}

/** `dd/mm/aaaa às HH:mm` em Fortaleza; sem horário definido devolve só `dd/mm/aaaa`. */
export function formatarDataHoraLista(valor: Date | string | null | undefined): string {
  const { data, hora } = separarDataHora(valor);
  if (!data) return '';
  return temHorarioDefinido(valor) ? `${formatarDataBR(data)} às ${hora}` : formatarDataBR(data);
}

const DIAS_SEMANA = [
  'domingo', 'segunda-feira', 'terça-feira', 'quarta-feira',
  'quinta-feira', 'sexta-feira', 'sábado',
];

/** `sábado, 21/11/2026 às 19:30` (Fortaleza); sem horário definido omite a hora. */
export function formatarDataHoraInicio(valor: Date | string | null | undefined): string {
  const { data, hora } = separarDataHora(valor);
  if (!data) return '';
  const semana = DIAS_SEMANA[new Date(`${data}T12:00:00.000Z`).getUTCDay()] || '';
  const texto = semana ? `${semana}, ${formatarDataBR(data)}` : formatarDataBR(data);
  return temHorarioDefinido(valor) ? `${texto} às ${hora}` : texto;
}