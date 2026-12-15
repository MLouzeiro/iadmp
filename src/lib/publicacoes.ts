import { z } from 'zod';
import { parseDataDateOnly } from '@/lib/datas';

const dataOpcionalSchema = z
  .union([
    z.literal(''),
    z.null(),
    z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
  ])
  .optional();

export const criarPublicacaoSchema = z
  .object({
    titulo: z.string().trim().min(1, 'Título é obrigatório'),
    conteudo: z.string().min(1, 'Conteúdo é obrigatório'),
    tipo: z.string().trim().min(1).default('AVISO'),
    publicarEmTodas: z.boolean().optional().default(false),
    organizacoesIds: z.array(z.string().min(1)).optional().default([]),
    dataInicio: dataOpcionalSchema,
    dataFim: dataOpcionalSchema,
  })
  .superRefine((data, ctx) => {
    if (!data.publicarEmTodas && data.organizacoesIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['organizacoesIds'],
        message: 'Selecione pelo menos uma organização',
      });
    }
    const erroPeriodo = validarPeriodoPublicacao(data.dataInicio, data.dataFim);
    if (erroPeriodo) {
      ctx.addIssue({ code: 'custom', path: ['dataFim'], message: erroPeriodo });
    }
  });

export const atualizarPublicacaoSchema = z
  .object({
    titulo: z.string().trim().min(1, 'Título é obrigatório').optional(),
    conteudo: z.string().min(1, 'Conteúdo é obrigatório').optional(),
    tipo: z.string().trim().min(1).optional(),
    status: z.enum(['RASCUNHO', 'PUBLICADA', 'ARQUIVADA']).optional(),
    publicarEmTodas: z.boolean().optional(),
    organizacoesIds: z.array(z.string().min(1)).optional(),
    dataInicio: dataOpcionalSchema,
    dataFim: dataOpcionalSchema,
  })
  .superRefine((data, ctx) => {
    const erroPeriodo = validarPeriodoPublicacao(data.dataInicio, data.dataFim);
    if (erroPeriodo) {
      ctx.addIssue({ code: 'custom', path: ['dataFim'], message: erroPeriodo });
    }
  });

export const acaoPublicacaoSchema = z.object({
  acao: z.enum(['publicar', 'despublicar', 'arquivar']),
  organizacaoId: z.string().min(1, 'organizacaoId é obrigatório'),
});

export function parseDataPublicacao(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const data = parseDataDateOnly(valor);
  return Number.isNaN(data.getTime()) ? null : data;
}

export function validarPeriodoPublicacao(
  dataInicio: string | null | undefined,
  dataFim: string | null | undefined
): string | null {
  const inicio = parseDataPublicacao(dataInicio);
  const fim = parseDataPublicacao(dataFim);
  if (inicio && fim && fim.getTime() < inicio.getTime()) {
    return 'A data final deve ser maior ou igual à data inicial';
  }
  return null;
}

export function inicioDiaCivilFortaleza(agora = new Date()): Date {
  const local = new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return parseDataDateOnly(local);
}

export function publicacaoVigenteWhere(agora = new Date()) {
  const corte = inicioDiaCivilFortaleza(agora);
  return {
    AND: [
      { OR: [{ dataInicio: null }, { dataInicio: { lte: corte } }] },
      { OR: [{ dataFim: null }, { dataFim: { gte: corte } }] },
    ],
  };
}
