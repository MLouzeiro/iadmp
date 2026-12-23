import { z } from 'zod';
import { combinarDataHora } from '@/lib/datas';

export const membroSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('E-mail inválido').optional().or(z.literal('')),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  dataNascimento: z.string().optional(),
  autorizaMensagens: z.boolean().optional().default(false),
  endereco: z.string().optional(),
  congregacao: z.string().optional(),
  status: z.enum(['ATIVO', 'INATIVO', 'TRANSFERIDO', 'FALECIDO']).optional(),
  ministerioId: z.string().optional(),
  departamentoId: z.string().optional(),
  observacoes: z.string().optional(),
});

export const aniversarioConfigSchema = z.object({
  congregacaoId: z.string().optional(),
  lembretesAtivos: z.boolean(),
  horarioLembrete: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  mensagemModelo: z.string().min(1).max(1000),
});

export const batismoCerimoniaSchema = z.object({
  data: z.string().min(1),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  local: z.string().min(1).max(200),
  ministrante: z.string().min(1).max(200),
  status: z.enum(['PLANEJADO', 'CONFIRMADO', 'REALIZADO', 'CANCELADO']).optional(),
  observacoes: z.string().max(5000).optional().nullable(),
  congregacaoId: z.string().optional(),
});

export const batismoCandidatoSchema = z.object({
  membroId: z.string().optional().nullable(),
  nome: z.string().optional().nullable(),
  telefone: z.string().optional().nullable(),
  dataNascimento: z.string().optional().nullable(),
  status: z.enum(['INSCRITO', 'EM_PREPARACAO', 'APROVADO', 'BATIZADO', 'DESISTIU']).optional(),
  dataPreparacao: z.string().optional().nullable(),
  observacoes: z.string().max(5000).optional().nullable(),
}).superRefine((value, ctx) => {
  if (!value.membroId && !value.nome?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['nome'], message: 'Informe membro ou nome do candidato' });
  }
});

export const batismoCandidatoStatusSchema = z.object({
  status: z.enum(['INSCRITO', 'EM_PREPARACAO', 'APROVADO', 'BATIZADO', 'DESISTIU']),
  dataPreparacao: z.string().optional(),
});

export const liderancaSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  cargo: z.string().min(1, 'Cargo é obrigatório'),
  biografia: z.string().optional(),
  ordemExibicao: z.number().optional(),
  publico: z.boolean().optional(),
  ativo: z.boolean().optional(),
  dataInicio: z.string().optional(),
  dataFim: z.string().optional(),
  membroId: z.string().optional(),
  ministerioId: z.string().optional(),
});

const HORA_PADRAO = /^([01]\d|2[0-3]):[0-5]\d$/;
const mensagemHora = 'Informe a hora no formato HH:mm';

export const eventoSchema = z
  .object({
    nome: z.string().min(1, 'Nome é obrigatório'),
    categoriaId: z.string().optional(),
    dataInicio: z.string().min(1, 'Data de início é obrigatória'),
    dataEvento: z.string().min(1, 'Data do evento é obrigatória'),
    horaInicio: z.string().regex(HORA_PADRAO, mensagemHora).optional().or(z.literal('')),
    dataFim: z.string().optional(),
    horaFim: z.string().regex(HORA_PADRAO, mensagemHora).optional().or(z.literal('')),
    inscricoesAbremEm: z.string().optional(),
    inscricoesFechamEm: z.string().optional(),
    tema: z.string().optional(),
    preletores: z.array(z.string()).optional(),
    diasDuracao: z.number().int().min(1).optional(),
    status: z.enum(['PLANEJADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO']).optional(),
    observacoes: z.string().optional(),
    local: z.string().optional(),
    responsavelGeral: z.string().optional(),
    imagemUrl: z.string().optional(),
    publicarNoSite: z.boolean().optional(),
    exibirContagemRegressiva: z.boolean().optional(),
    orcamentoPrevisto: z.number().optional(),
    aceitaInscricoes: z.boolean().optional(),
    limiteInscricoes: z.number().int().min(0).optional(),
    taxaInscricao: z.number().min(0).optional(),
    chavePix: z.string().optional(),
    tipoChavePix: z.enum(['CPF', 'CNPJ', 'EMAIL', 'TELEFONE', 'ALEATORIA']).optional(),
    nomeRecebedor: z.string().optional(),
    cidadeRecebedor: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    // Evento.dataEvento = instante exato de INÍCIO (Fortaleza); sem hora = 00:00.
    const inicioInstante = val.dataEvento ? combinarDataHora(val.dataEvento, val.horaInicio) : null;
    // Sem horaFim, o término é tratado como fim do dia (23:59).
    const fimInstante = val.dataFim
      ? combinarDataHora(val.dataFim, val.horaFim || '23:59')
      : null;
    if (inicioInstante && fimInstante && fimInstante.getTime() <= inicioInstante.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dataFim'],
        message: 'O término deve ser posterior ao início do evento',
      });
    }
    if (
      val.inscricoesAbremEm &&
      val.inscricoesFechamEm &&
      new Date(val.inscricoesFechamEm) < new Date(val.inscricoesAbremEm)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['inscricoesFechamEm'],
        message: 'Fechamento das inscrições deve ser igual ou posterior à abertura',
      });
    }
  });

/** Criação: hora de início obrigatória e data+hora não podem estar no passado. */
export const eventoCreateSchema = eventoSchema.superRefine((val, ctx) => {
  if (!val.horaInicio) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['horaInicio'],
      message: 'Informe a hora de início do evento',
    });
    return;
  }
  const inicioInstante = combinarDataHora(val.dataEvento, val.horaInicio);
  if (inicioInstante.getTime() < Date.now()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['horaInicio'],
      message: 'A data e hora de início não podem estar no passado',
    });
  }
});

/** Pedido (toggle) de destaque no portal geral — admin da congregação. */
export const solicitarPortalSchema = z.object({
  solicitado: z.boolean(),
});

/** Ação do master na curadoria do portal geral. */
export const curadoriaAcaoSchema = z.object({
  acao: z.enum(['APROVAR', 'REJEITAR', 'REMOVER']),
  nota: z.string().trim().max(500, 'Nota muito longa (máx. 500)').optional(),
});

export const avisoSchema = z.object({
  titulo: z.string().min(1, 'Título é obrigatório'),
  descricao: z.string().min(1, 'Descrição é obrigatória'),
  imagem: z.string().nullish(),
  categoria: z.string().nullish(),
  dataInicio: z.string().nullish(),
  dataFim: z.string().nullish(),
  urgencia: z.enum(['BAIXA', 'NORMAL', 'ALTA', 'URGENTE']).nullish(),
  situacaoAviso: z.enum(['ATIVO', 'INATIVO', 'EXPIRADO']).nullish(),
  publicoAlvo: z.string().nullish(),
  publicarSite: z.boolean().nullish(),
  mostrarPainel: z.boolean().nullish(),
  destaque: z.boolean().nullish(),
});

export const liturgiaSchema = z.object({
  data: z.string().min(1, 'Data é obrigatória'),
  horario: z.string().optional(),
  dirigente: z.string().optional(),
  pregador: z.string().optional(),
  tema: z.string().optional(),
  observacoes: z.string().optional(),
  eventoId: z.string().optional(),
});

export const liturgiaItemSchema = z.object({
  ordem: z.number().min(1),
  titulo: z.string().min(1, 'Título é obrigatório'),
  responsavel: z.string().optional(),
  horarioPrevisto: z.string().optional(),
  duracao: z.string().optional(),
  observacao: z.string().optional(),
});

export const financeiroSchema = z.object({
  descricao: z.string().min(1, 'Descrição é obrigatória'),
  valor: z.number().min(0, 'Valor deve ser positivo'),
  data: z.string().optional(),
  tipo: z.enum(['ENTRADA', 'SAIDA']),
  categoria: z.enum(['DIZIMO', 'OFERTA', 'DOACAO', 'INSCRICAO', 'DESPESA', 'OUTRO']).optional(),
  fornecedor: z.string().optional(),
  responsavel: z.string().optional(),
  observacoes: z.string().optional(),
  categoriaFinanceiraId: z.string().optional(),
  eventoId: z.string().optional(),
  campanhaId: z.string().optional(),
});

export const campanhaSchema = z
  .object({
    organizacaoId: z.string().optional(),
    eventoId: z.string().min(1, 'Evento é obrigatório'),
    nome: z.string().trim().min(1, 'Nome é obrigatório').max(120).optional(),
    meta: z.number().min(0.01, 'Meta deve ser maior que zero'),
    dataInicio: z.string().min(1, 'Data de início é obrigatória'),
    dataFim: z.string().min(1, 'Data de fim é obrigatória'),
    descricao: z.string().max(500).optional().or(z.literal('')),
    principal: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    const inicio = new Date(`${val.dataInicio}T00:00:00`);
    const fim = new Date(`${val.dataFim}T00:00:00`);
    if (!Number.isNaN(inicio.getTime()) && !Number.isNaN(fim.getTime()) && fim < inicio) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dataFim'],
        message: 'Data de fim não pode ser anterior à data de início',
      });
    }
  });

export const campanhaUpdateSchema = z.object({
  nome: z.string().trim().min(1, 'Nome é obrigatório').max(120).optional(),
  meta: z.number().min(0.01, 'Meta deve ser maior que zero').optional(),
  dataInicio: z.string().min(1, 'Data de início é obrigatória').optional(),
  dataFim: z.string().min(1, 'Data de fim é obrigatória').optional(),
  descricao: z.string().max(500).optional().or(z.literal('')),
  principal: z.boolean().optional(),
});

export const configuracaoFinanceiraSchema = z.object({
  fundoReservaMetaMeses: z.number().int().min(0, 'Meta inválida').max(60).optional(),
  fundoReservaAtual: z.number().min(0, 'Reserva não pode ser negativa').optional(),
  despesaFixaMensal: z.number().min(0, 'Despesa fixa não pode ser negativa').optional(),
  mesesHistorico: z.number().int().min(3, 'Use ao menos 3 meses').max(24).optional(),
});

export const orcamentoCategoriaSchema = z.object({
  congregacaoId: z.string().optional(),
  categoriaFinanceiraId: z.string().min(1, 'Categoria é obrigatória'),
  anoMes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar em YYYY-MM'),
  valorPrevisto: z.number().min(0, 'Valor previsto não pode ser negativo'),
});

export const despesaPendenteSchema = z.object({
  congregacaoId: z.string().optional(),
  descricao: z.string().min(1, 'Descrição é obrigatória').max(200),
  valor: z.number().min(0.01, 'Valor deve ser maior que zero'),
  vencimento: z.string().min(1, 'Vencimento é obrigatório'),
  status: z.enum(['PENDENTE', 'PAGA', 'CANCELADA']).optional(),
  categoriaFinanceiraId: z.string().optional(),
  fornecedor: z.string().max(120).optional().or(z.literal('')),
  observacoes: z.string().max(500).optional().or(z.literal('')),
});

export const inscricaoPublicaSchema = z.object({
  nome: z.string().min(2, 'Nome muito curto').max(120),
  email: z.string().email('E-mail inválido').optional().or(z.literal('')),
  telefone: z.string().max(30).optional().or(z.literal('')),
  observacoes: z.string().max(500).optional().or(z.literal('')),
});

export const pagamentoInscricaoSchema = z.object({
  valor: z.number().min(0.01, 'Valor deve ser maior que zero'),
  forma: z.enum(['DINHEIRO', 'PIX', 'CARTAO', 'TRANSFERENCIA', 'BOLETO', 'OUTRO']).optional(),
  data: z.string().optional(),
  observacoes: z.string().max(500).optional().or(z.literal('')),
});

export const inscricaoAdminSchema = z.object({
  nome: z.string().min(2, 'Nome muito curto').max(120),
  email: z.string().email('E-mail inválido').optional().or(z.literal('')),
  telefone: z.string().max(30).optional().or(z.literal('')),
  membroId: z.string().optional(),
  status: z.enum(['PENDENTE', 'CONFIRMADA', 'CANCELADA', 'REALIZADA']).optional(),
  valorPrevisto: z.number().min(0).optional(),
  observacoes: z.string().max(500).optional().or(z.literal('')),
});

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
});

export const ministerioSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  descricao: z.string().optional(),
  responsavel: z.string().optional(),
  ativo: z.boolean().optional(),
});

export const TIPOS_TAREFA = ['BUG', 'MELHORIA', 'SUGESTAO', 'TAREFA'] as const;
export const STATUS_TAREFA = ['BACKLOG', 'A_FAZER', 'EM_ANDAMENTO', 'REVISAO', 'CONCLUIDO'] as const;
export const PRIORIDADES_TAREFA = ['BAIXA', 'MEDIA', 'ALTA', 'URGENTE'] as const;
export const ORIGENS_TAREFA = ['USUARIO', 'LEVI', 'SISTEMA'] as const;

export const tarefaInternaSchema = z.object({
  titulo: z.string().trim().min(3, 'Título deve ter ao menos 3 caracteres').max(160),
  descricao: z.string().trim().max(4000).optional().or(z.literal('')),
  tipo: z.enum(TIPOS_TAREFA).optional().default('BUG'),
  status: z.enum(STATUS_TAREFA).optional().default('BACKLOG'),
  prioridade: z.enum(PRIORIDADES_TAREFA).optional().default('MEDIA'),
  origem: z.enum(ORIGENS_TAREFA).optional().default('USUARIO'),
  rota: z.string().trim().max(300).optional().or(z.literal('')),
  contexto: z.record(z.string(), z.unknown()).optional(),
  notificar: z.boolean().optional().default(true),
  atribuidoAId: z.string().optional().or(z.literal('')),
});

export const tarefaInternaUpdateSchema = z.object({
  titulo: z.string().trim().min(3, 'Título deve ter ao menos 3 caracteres').max(160).optional(),
  descricao: z.string().trim().max(4000).optional().or(z.literal('')),
  tipo: z.enum(TIPOS_TAREFA).optional(),
  status: z.enum(STATUS_TAREFA).optional(),
  prioridade: z.enum(PRIORIDADES_TAREFA).optional(),
  rota: z.string().trim().max(300).optional().or(z.literal('')),
  resolucao: z.string().trim().max(4000).optional().or(z.literal('')),
  notificar: z.boolean().optional(),
  atribuidoAId: z.string().nullable().optional(),
});

// ── Financeiro v2: fechamento mensal e plano de contas ──────────────────────
export const fechamentoMensalSchema = z.object({
  anoMes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar em YYYY-MM'),
  organizacaoId: z.string().optional(),
});

export const reaberturaFechamentoSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(10, 'Informe o motivo da reabertura (mínimo 10 caracteres)')
    .max(500, 'Motivo muito longo'),
});

export const contaContabilSchema = z.object({
  codigo: z.string().trim().regex(/^\d+(\.\d+)*$/, 'Código deve ter o formato 3, 3.1, 3.1.01...'),
  nome: z.string().trim().min(1, 'Nome é obrigatório').max(120),
  tipo: z.enum(['RECEITA', 'DESPESA', 'ATIVO', 'PASSIVO'], { message: 'Tipo inválido' }),
  paiId: z.string().optional().nullable(),
});

export const contaContabilUpdateSchema = contaContabilSchema.partial().extend({
  ativo: z.boolean().optional(),
});
