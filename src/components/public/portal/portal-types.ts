export interface HorarioCulto {
  dia: string;
  horario: string;
  nome?: string;
  local?: string;
}

export interface ConfiguracoesPublicas {
  nomeIgreja?: string | null;
  logoUrl?: string | null;
  logoDarkUrl?: string | null;
  rodapeDescricao?: string | null;
  rodapeEndereco?: string | null;
  rodapeTelefone?: string | null;
  rodapeWhatsapp?: string | null;
  rodapeEmail?: string | null;
  rodapeYoutube?: string | null;
  rodapeInstagram?: string | null;
  rodapeFacebook?: string | null;
  anoFundacao?: number | null;
  tema?: string | null;
  paletaSite?: string | null;
  corPrincipal?: string | null;
}

export interface PaginaPublica {
  secaoRodapeInfo?: {
    exibir?: boolean;
    horariosCulto?: HorarioCulto[] | null;
  } | null;
  secaoPalavraDia?: { exibir?: boolean } | null;
  secaoPilares?: {
    exibir?: boolean;
    itens?: { titulo: string; descricao: string; detalhes?: string }[] | null;
  } | null;
}

export interface ChurchInfoResponse {
  organizacaoId?: string | null;
  organizacao?: {
    id: string;
    nome: string;
    slug: string | null;
    descricao: string | null;
    ativo?: boolean;
  } | null;
  configuracoes?: ConfiguracoesPublicas | null;
  paginaPublica?: PaginaPublica | null;
}

export interface VersiculoPublico {
  id: string;
  referencia: string;
  versiculo: string;
  reflexao?: string | null;
}

export interface EventoPublico {
  id: string;
  nome: string;
  tema: string | null;
  dataInicio: string | null;
  dataEvento: string | null;
  dataFim: string | null;
  inscricoesAbremEm: string | null;
  inscricoesFechamEm: string | null;
  aceitaInscricoes: boolean;
  exibirContagemRegressiva?: boolean;
  local: string | null;
  status: string;
  preletores: string | null;
  imagemUrl: string | null;
}

export interface PregacaoPublica {
  id: string;
  titulo: string;
  slug: string | null;
  descricao: string | null;
  tema: string | null;
  tipo: string | null;
  pregadorNome: string | null;
  data: string | null;
  referenciaLivro: string | null;
  referenciaCapitulo: number | null;
  referenciaVersIni: number | null;
  referenciaVersFim: number | null;
  videoUrl: string | null;
  capaUrl: string | null;
  destaque: boolean;
}

export interface AvisoPublico {
  id: string;
  titulo: string;
  descricao: string | null;
  imagem: string | null;
  categoria: string | null;
  urgencia: string | null;
  destaque: boolean;
  comecaEm: string | null;
  terminaEm: string | null;
}

export interface PublicacaoPublica {
  id: string;
  titulo: string;
  conteudo: string;
  tipo: string;
  dataInicio: string | null;
  dataFim: string | null;
  publicadoEm: string | null;
  createdAt: string;
}

export interface CongregacaoPublica {
  id: string;
  nome: string;
  slug: string | null;
  descricao: string | null;
  logoUrl: string | null;
  endereco: string | null;
  telefone: string | null;
}

export interface GaleriaItemPublico {
  id: string;
  titulo: string | null;
  descricao: string | null;
  url: string;
  ordem: number;
  momentoItem: string | null;
}

export interface ProgramacaoPublica {
  id: string;
  data: string;
  horarioInicio: string;
  horarioFimPrevisto?: string | null;
  exibirContagemRegressiva?: boolean;
  tipoCulto: string | null;
  tema: string | null;
  dirigente: string | null;
  pregador: string | null;
}

export interface ProximoEventoPublico {
  evento:
    | (Pick<
        EventoPublico,
        'id' | 'nome' | 'tema' | 'dataEvento' | 'dataInicio' | 'dataFim' | 'local' | 'imagemUrl' | 'exibirContagemRegressiva'
      > & {
        organizacao?: { nome: string; slug: string | null } | null;
        congregacao?: { nome: string } | null;
      })
    | null;
  agoraServidor: string;
}

export interface LiderPublico {
  id: string;
  nome: string;
  cargo: string | null;
  fotoUrl?: string | null;
  congregacao?: string | null;
  descricao?: string | null;
}

export interface HeroStats {
  membros?: number;
  congregacoes?: number;
  lideres?: number;
  anosHistoria?: number;
  ministerios?: number;
  exibir?: {
    membros?: boolean;
    congregacoes?: boolean;
    lideres?: boolean;
    anosHistoria?: boolean;
    ministerios?: boolean;
  };
}

export interface FooterInfo extends ConfiguracoesPublicas {
  nomeIgreja?: string | null;
}
