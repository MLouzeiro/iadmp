export const FUSO_IGREJA = 'America/Fortaleza';

export interface AniversarianteInput {
  id: string;
  nome: string;
  dataNascimento: string | Date | null;
  telefone?: string | null;
  autorizaMensagens?: boolean;
  congregacao?: { id: string; nome: string } | null;
}

export interface AniversarianteCalculado extends AniversarianteInput {
  idade: number;
  dataAniversario: Date;
  diasAte: number;
}

function dataFortaleza(agora: Date) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO_IGREJA,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(agora);
  const get = (type: string) => Number(partes.find((p) => p.type === type)?.value);
  return { ano: get('year'), mes: get('month'), dia: get('day') };
}

function diasNoMes(ano: number, mes: number) {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function calcularAniversariantes<T extends AniversarianteInput>(
  pessoas: T[],
  agora = new Date(),
  diasJanela = 7,
  periodo: 'semana' | 'mes' = 'semana'
): (T & AniversarianteCalculado)[] {
  const hoje = dataFortaleza(agora);
  const inicio = Date.UTC(hoje.ano, hoje.mes - 1, hoje.dia);
  const limite = periodo === 'semana' ? diasJanela : diasNoMes(hoje.ano, hoje.mes) - hoje.dia;

  return pessoas.flatMap((pessoa) => {
    if (!pessoa.dataNascimento) return [];
    const nascimentoISO = pessoa.dataNascimento instanceof Date
      ? pessoa.dataNascimento.toISOString().slice(0, 10)
      : pessoa.dataNascimento.slice(0, 10);
    const mesNascimento = Number(nascimentoISO.slice(5, 7));
    const diaNascimentoOriginal = Number(nascimentoISO.slice(8, 10));
    let ano = hoje.ano;
    let dia = mesNascimento === 2 && diaNascimentoOriginal === 29 && diasNoMes(ano, 2) < 29 ? 28 : diaNascimentoOriginal;
    let timestamp = Date.UTC(ano, mesNascimento - 1, dia);
    if (timestamp < inicio) {
      ano += 1;
      dia = mesNascimento === 2 && diaNascimentoOriginal === 29 && diasNoMes(ano, 2) < 29 ? 28 : diaNascimentoOriginal;
      timestamp = Date.UTC(ano, mesNascimento - 1, dia);
    }
    const diasAte = Math.round((timestamp - inicio) / 86400000);
    const idade = ano - Number(nascimentoISO.slice(0, 4));
    if (diasAte > limite) return [];
    return [{ ...pessoa, idade, diasAte, dataAniversario: new Date(timestamp) }];
  });
}
