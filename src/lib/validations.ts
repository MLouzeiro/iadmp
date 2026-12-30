import { z } from 'zod';
import { cpfValido, limparCpf } from '@/lib/cpf';
import { validarFaixas } from '@/lib/irrf';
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
    destaqueNoPortalGeral: z.boolean().optional(),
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
  cnpj: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v === '' || v.length === 14, 'CNPJ deve ter 14 dígitos')
    .nullish(),
  /** Despesas acima deste valor exigem aprovação. null/0 = sem alçada. */
  valorAlcadaAprovacao: z.number().min(0, 'Alçada não pode ser negativa').max(99999999).nullish(),
  /** Repasse à sede (Sprint 3): só o MASTER altera. */
  percentualRepasse: z.number().min(0, 'Percentual inválido').max(100, 'Percentual máximo é 100').nullish(),
  baseRepasse: z.enum(['DIZIMO', 'DIZIMO_OFERTA', 'TOTAL_ENTRADAS'], { error: 'Base de repasse inválida' }).optional(),
});

export const orcamentoCategoriaSchema = z.object({
  congregacaoId: z.string().optional(),
  categoriaFinanceiraId: z.string().min(1, 'Categoria é obrigatória'),
  anoMes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar em YYYY-MM'),
  valorPrevisto: z.number().min(0, 'Valor previsto não pode ser negativo'),
});

const comprovanteUrl = z
  .string()
  .trim()
  .max(1000, 'Comprovante muito longo')
  .refine((v) => /^(https?:\/\/|\/)/i.test(v), 'Comprovante deve ser o arquivo enviado (URL)');

export const aprovacaoDespesaSchema = z.object({
  decisao: z.enum(['APROVAR', 'REJEITAR'], { error: 'Decisão deve ser APROVAR ou REJEITAR' }),
  motivo: z.string().trim().max(500, 'Motivo muito longo (máx. 500 caracteres)').optional(),
});

export const pagamentoDespesaSchema = z.object({
  dataPagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD'),
  comprovante: comprovanteUrl.optional(),
});

export const gerarRepasseSchema = z.object({
  anoMes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar no formato AAAA-MM'),
  organizacaoId: z.string().optional(),
});

export const pagamentoRepasseSchema = z.object({
  dataPagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD'),
  comprovante: comprovanteUrl.optional(),
});

export const emissaoReciboSchema = z.object({
  eventoFinanceiroId: z.string().min(1, 'Informe o lançamento'),
  contribuinteNome: z.string().trim().min(2, 'Informe o nome do contribuinte').max(160, 'Nome muito longo'),
  contribuinteDocumento: z.string().trim().max(20).optional().or(z.literal('')),
  membroId: z.string().optional(),
  tipo: z.enum(['RECIBO', 'NFSE'], { error: 'Tipo deve ser RECIBO ou NFSE' }).optional(),
});

export const consultorFinanceiroSchema = z.object({
  pergunta: z.string().trim().max(500, 'Pergunta muito longa (máx. 500 caracteres)').optional().or(z.literal('')),
});

export const cancelamentoReciboSchema = z.object({
  motivo: z.string().trim().min(3, 'Informe o motivo do cancelamento').max(500, 'Motivo muito longo (máx. 500 caracteres)'),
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

// ---------------------------------------------------------------------------
// Schemas de escrita das rotas que gravavam sem validar (revisão 2026-12-23).
// Validam tipo e tamanho dos campos que cada rota lê; as regras de negócio
// (obrigatórios, enums, escopo) continuam nas rotas. `looseObject` preserva
// campos extras para não quebrar formulários existentes.
// ---------------------------------------------------------------------------

const txt = (max = 255) =>
  z.string({ error: 'deve ser um texto' }).max(max, `deve ter até ${max} caracteres`).nullish();
const txtLongo = txt(50000);
/** Texto de coluna obrigatória: pode faltar no PATCH, mas não vir null. */
const txtReq = (max = 255) =>
  z.string({ error: 'deve ser um texto' }).max(max, `deve ter até ${max} caracteres`).optional();
const idRef = txt(100);
const dataTxt = txt(40);
const hora = txt(10);
const bool = z.boolean({ error: 'deve ser verdadeiro ou falso' }).optional();
/** Campos convertidos com Boolean(...) na rota: aceita os formatos que já funcionavam. */
const boolFlex = z.union([z.boolean(), z.string().max(10), z.number()], { error: 'deve ser verdadeiro ou falso' }).nullish();
/** Número ou texto numérico; entrega number ("1,5" -> 1.5) e texto vazio vira null. */
const numero = z
  .union([z.number().finite(), z.string().regex(/^\s*(-?\d+([.,]\d+)?)?\s*$/)], { error: 'deve ser um número' })
  .transform((v) => (typeof v === 'number' ? v : v.trim() === '' ? null : Number(v.trim().replace(',', '.'))))
  .nullish();
/** Bloqueia esquemas executáveis (javascript:, vbscript:, data: que não seja imagem). */
const urlSegura = (max = 2000) =>
  z
    .string({ error: 'deve ser um texto' })
    .max(max, `deve ter até ${max} caracteres`)
    .refine((v) => {
      const s = v.trim().toLowerCase();
      if (s.startsWith('javascript:') || s.startsWith('vbscript:')) return false;
      return !s.startsWith('data:') || s.startsWith('data:image/');
    }, 'endereço não permitido')
    .nullish();
const listaDe = <T extends z.ZodType>(item: T, max = 200) =>
  z.array(item, { error: 'deve ser uma lista' }).max(max, `deve ter até ${max} itens`).nullish();

export const versiculoEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  referencia: txtReq(200),
  versiculo: txtReq(5000),
  reflexao: txtReq(10000),
  ativo: bool,
});

export const bannerAtualizarSchema = z.looseObject({
  titulo: txt(200),
  imagemUrl: urlSegura(),
  tipo: txt(50),
  link: urlSegura(),
  ordem: numero,
  ativo: bool,
  dataInicio: dataTxt,
  dataFim: dataTxt,
});

export const canalEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  tipo: txt(30),
  nome: txt(200),
  url: urlSegura(),
  descricao: txt(2000),
  ativo: bool,
  ordem: numero,
});

export const pregacaoEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  liturgiaId: idRef,
  titulo: txt(300),
  descricao: txtLongo,
  tema: txt(300),
  tipo: txt(100),
  pregadorId: idRef,
  pregadorNome: txt(200),
  data: dataTxt,
  referenciaLivro: txt(100),
  referenciaCapitulo: numero,
  referenciaVersIni: numero,
  referenciaVersFim: numero,
  videoUrl: urlSegura(),
  capaUrl: urlSegura(),
  observacoes: txtLongo,
  status: z.enum(['RASCUNHO', 'PUBLICADA', 'ARQUIVADA'], { error: 'status inválido' }).optional(),
  destaque: bool,
});

const imagemConfig = urlSegura(8_000_000);
export const configuracoesEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  nomeIgreja: txt(200),
  logoUrl: imagemConfig,
  logoDarkUrl: imagemConfig,
  faviconUrl: imagemConfig,
  corPrincipal: txt(50),
  corSecundaria: txt(50),
  corDestaque: txt(50),
  corFundo: txt(50),
  corFundoClaro: txt(50),
  corSuperficie: txt(50),
  corTexto: txt(50),
  corTextoSecundario: txt(50),
  corBorda: txt(50),
  tema: txt(50),
  anoFundacao: numero,
  rodapeDescricao: txt(2000),
  rodapeEndereco: txt(500),
  rodapeTelefone: txt(50),
  rodapeEmail: txt(200),
  rodapeWhatsapp: txt(50),
  rodapeYoutube: urlSegura(),
  rodapeInstagram: urlSegura(),
  rodapeFacebook: urlSegura(),
  statMembros: bool,
  statCongregacoes: bool,
  statLideres: bool,
  statAnosHistoria: bool,
  statMinisterios: bool,
  paletaSite: txt(50),
});

export const inscricaoAtualizarSchema = z.looseObject({
  status: txt(30),
  nome: txt(200),
  email: txt(200),
  telefone: txt(50),
  observacoes: txtLongo,
  valorPago: numero,
  checkIn: boolFlex,
  confirmarPagamento: boolFlex,
});

export const eventoAtualizarSchema = z.looseObject({
  nome: txt(300),
  categoriaId: idRef,
  dataEvento: dataTxt,
  horaInicio: hora,
  dataInicio: dataTxt,
  dataFim: dataTxt,
  horaFim: hora,
  inscricoesAbremEm: dataTxt,
  inscricoesFechamEm: dataTxt,
  tema: txt(300),
  preletores: listaDe(z.string({ error: 'deve ser um texto' }).max(200), 50),
  diasDuracao: numero,
  status: txt(30),
  observacoes: txtLongo,
  local: txt(500),
  responsavelGeral: txt(200),
  imagemUrl: urlSegura(),
  publicarNoSite: bool,
  destaqueNoPortalGeral: bool,
  exibirContagemRegressiva: bool,
  orcamentoPrevisto: numero,
  aceitaInscricoes: boolFlex,
  limiteInscricoes: numero,
  taxaInscricao: numero,
  chavePix: txt(200),
  tipoChavePix: txt(30),
  nomeRecebedor: txt(200),
  cidadeRecebedor: txt(100),
  congregacaoId: idRef,
  congregacao: txt(200),
  organizadores: listaDe(
    z.looseObject({ liderancaId: idRef, membroId: idRef, userId: idRef, funcao: txt(50), principal: bool }),
    100
  ),
});

export const categoriaFinanceiraAtualizarSchema = z.looseObject({
  nome: txt(100),
  genero: txt(20),
  descricao: txt(1000),
  ativo: boolFlex,
  contaContabilId: idRef,
});

export const organizacaoAlvoSchema = z.looseObject({ organizacaoId: idRef });

export const galeriaAtualizarSchema = z.looseObject({
  titulo: txt(200),
  descricao: txt(2000),
  url: urlSegura(),
  classArquivo: txt(30),
  ordem: numero,
  albumId: idRef,
  eventoId: idRef,
});

export const estornoPagamentoSchema = z.looseObject({ motivo: txt(2000) });

export const liderancaAtualizarSchema = z.looseObject({
  nome: txt(200),
  cargo: txtReq(100),
  foto: urlSegura(8_000_000),
  biografia: txtLongo,
  ordemExibicao: numero,
  publico: bool,
  ativo: bool,
  dataInicio: dataTxt,
  dataFim: dataTxt,
  membroId: idRef,
  ministerioId: idRef,
  congregacaoId: idRef,
  congregacao: txt(200),
  motivoCargo: txt(500),
});

export const duplicarLiturgiaSchema = z.looseObject({ data: dataTxt, tema: txt(300) });

const liturgiaItemEscrita = z.looseObject({
  ordem: numero,
  tipo: txt(50),
  titulo: txt(300),
  horarioPrevisto: hora,
  duracaoPrevista: numero,
  responsavel: txt(200),
  descricao: txtLongo,
  observacoes: txtLongo,
  musicaId: idRef,
  referenciaBiblica: txt(200),
  livroBiblico: txt(100),
  capituloBiblico: numero,
  versiculoInicio: numero,
  versiculoFim: numero,
  textoBiblico: txtLongo,
  temaPregacao: txt(300),
  prioridade: txt(20),
});

export const liturgiaEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  congregacaoId: idRef,
  congregacao: txt(200),
  data: dataTxt,
  horarioInicio: hora,
  horarioFimPrevisto: hora,
  tipoCulto: txt(100),
  tema: txt(300),
  dirigente: txt(200),
  pregador: txt(200),
  responsavel: txt(200),
  observacoes: txtLongo,
  modeloId: idRef,
  exibirContagemRegressiva: bool,
  itens: listaDe(liturgiaItemEscrita),
});

export const liturgiaStatusSchema = z.looseObject({
  status: z.enum(['RASCUNHO', 'EM_PREPARACAO', 'PRONTA', 'EM_ANDAMENTO', 'REALIZADA', 'CANCELADA'], { error: 'Status inválido' }),
});

export const modeloLiturgiaEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  congregacaoId: idRef,
  nome: txtReq(200),
  descricao: txt(2000),
  tipoCulto: txt(100),
  momentos: listaDe(
    z.looseObject({
      ordem: numero,
      tipo: txt(50),
      titulo: txt(300),
      duracaoPrevista: numero,
      descricao: txtLongo,
      observacoes: txtLongo,
      musicaId: idRef,
      referenciaBiblica: txt(200),
    })
  ),
});

export const musicaEscritaSchema = z.looseObject({
  organizacaoId: idRef,
  congregacaoId: idRef,
  titulo: txtReq(300),
  compositor: txt(200),
  artista: txt(200),
  tom: txt(20),
  categoria: txtReq(100),
  letra: txtLongo,
  link: urlSegura(),
  observacoes: txtLongo,
});

export const membroAtualizarSchema = z.looseObject({
  nome: txt(200),
  email: txt(200),
  telefone: txt(50),
  autorizaMensagens: boolFlex,
  whatsapp: txt(50),
  dataNascimento: dataTxt,
  endereco: txt(500),
  status: txt(30),
  observacoes: txtLongo,
  ministerioId: idRef,
  departamentoId: idRef,
  congregacaoId: idRef,
  congregacao: txt(200),
});

export const ministerioAtualizarSchema = z.looseObject({
  nome: txt(200),
  descricao: txt(2000),
  responsavel: txt(200),
  ativo: bool,
});

export const oportunidadeAtualizarSchema = z.looseObject({
  titulo: txt(300),
  descricao: txtLongo,
  generoOportunidade: txt(50),
  responsavel: txt(200),
  prazo: dataTxt,
  vagas: numero,
  abrirOportunidade: bool,
  observacoes: txtLongo,
  congregacaoId: idRef,
  congregacao: txt(200),
});

export const storageAlertaAcaoSchema = z.looseObject({ acao: txt(20) });

export const storageLimitesSchema = z.looseObject({
  organizacaoId: idRef,
  limiteBytes: numero,
  alertaAtencao: numero,
  alertaCritico: numero,
  alertaUrgente: numero,
});

export const usuarioStatusSchema = z.looseObject({ ativo: bool });

// ---------------------------------------------------------------------------
// Sprint 4B — prebenda pastoral
// ---------------------------------------------------------------------------

const valorMonetario = (msg: string) => z.number({ error: msg }).finite().min(0, msg).max(10_000_000, 'Valor muito alto');
const competencia = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Competência deve estar no formato AAAA-MM');
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD');

export const beneficiarioSchema = z.object({
  organizacaoId: z.string().optional(),
  nome: z.string().trim().min(3, 'Informe o nome completo').max(200),
  cpf: z.string().transform(limparCpf).refine(cpfValido, 'CPF inválido'),
  tipo: z.enum(['PASTOR', 'AUTONOMO'], { error: 'Tipo deve ser PASTOR ou AUTONOMO' }).default('PASTOR'),
  dependentes: z.number().int().min(0).max(30).default(0),
  reterInss: z.boolean().default(false),
  valorPadrao: valorMonetario('Valor padrão inválido').nullish(),
});

export const beneficiarioUpdateSchema = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo').max(200).optional(),
  tipo: z.enum(['PASTOR', 'AUTONOMO'], { error: 'Tipo deve ser PASTOR ou AUTONOMO' }).optional(),
  dependentes: z.number().int().min(0).max(30).optional(),
  reterInss: z.boolean().optional(),
  valorPadrao: valorMonetario('Valor padrão inválido').nullish(),
  ativo: z.boolean().optional(),
});

const faixaIrrfSchema = z.object({
  ate: z.number().positive().nullable(),
  aliquota: z.number().min(0).max(100),
  deducao: z.number().min(0),
});

export const tabelaFiscalSchema = z.object({
  ano: z.number().int().min(2020).max(2100),
  faixasIrrf: z.array(faixaIrrfSchema).min(1).max(10).superRefine((faixas, ctx) => {
    const erro = validarFaixas(faixas);
    if (erro) ctx.addIssue({ code: 'custom', message: erro });
  }),
  deducaoDependente: z.number().min(0),
  descontoSimplificado: z.number().min(0),
  redutor: z
    .object({
      ate: z.number().positive(),
      reducaoMaxima: z.number().min(0),
      ateParcial: z.number().positive(),
      constante: z.number().min(0),
      fator: z.number().min(0),
    })
    .refine((r) => r.ateParcial >= r.ate, 'Limite parcial do redutor deve ser maior que o limite de isenção')
    .nullish(),
  minimoRetencao: z.number().min(0).default(10),
  inssAliquota: z.number().min(0).max(100),
  inssTeto: z.number().positive(),
  prazos: z.object({
    darfDia: z.number().int().min(1).max(31),
    reinfDia: z.number().int().min(1).max(31),
    dctfwebDia: z.number().int().min(1).max(31),
    informeMes: z.number().int().min(1).max(12),
    informeDia: z.number().int().min(1).max(31),
    ecfMes: z.number().int().min(1).max(12),
    ecfDia: z.number().int().min(1).max(31),
  }),
  conferida: z.boolean().default(false),
  observacoes: z.string().max(2000).nullish(),
});

export const simulacaoPrebendaSchema = z.object({
  valorBruto: valorMonetario('Valor bruto inválido'),
  dependentes: z.number().int().min(0).max(30).default(0),
  reterInss: z.boolean().default(false),
  dataPagamento: dataIso,
});

export const pagamentoPrebendaSchema = z.object({
  beneficiarioId: z.string().min(1, 'Selecione o beneficiário'),
  competencia,
  dataPagamento: dataIso,
  valorBruto: valorMonetario('Valor bruto inválido').refine((v) => v > 0, 'Valor bruto deve ser maior que zero'),
  dependentes: z.number().int().min(0).max(30).optional(),
  observacoes: z.string().max(1000).nullish(),
});

export const cancelamentoPrebendaSchema = z.object({
  motivo: z.string().trim().max(500, { error: 'Motivo muito longo (máx. 500 caracteres)' }).optional(),
});

export const recolhimentoPrebendaSchema = z.object({
  organizacaoId: z.string().optional(),
  mesPagamento: competencia,
  dataRecolhimento: dataIso,
});
