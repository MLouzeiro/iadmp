import { TOUR_LINK } from '@/lib/tour';

export type AssistantMode = 'public' | 'admin';

export interface AssistLink {
  label: string;
  href: string;
}

export interface AssistCard {
  title: string;
  subtitle?: string;
  meta?: string;
}

export interface AssistAnswer {
  text: string;
  cards?: AssistCard[];
  links?: AssistLink[];
  guide?: ModuleGuide;
  video?: AssistVideo;
}

export interface AssistVideo {
  title: string;
  src?: string;
}

export interface ModuleGuide {
  key: string;
  label: string;
  path: string;
  pathPrefixes: string[];
  keywords: string[];
  resumo: string;
  passos: string[];
  dicas: string[];
  videoUrl?: string;
}

export const DEVELOPER_NAME = 'M. Louzeiro';

export const MODULE_GUIDES: ModuleGuide[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    path: '/admin',
    pathPrefixes: [],
    keywords: ['dashboard', 'painel inicial', 'tela inicial'],
    resumo:
      'O Dashboard é a visão geral do painel. Ele reúne contadores de membros, eventos futuros e avisos ativos, além de atalhos para os módulos mais usados.',
    passos: [
      'Abra Dashboard no topo do menu.',
      'Confira os cartões de resumo e o que precisa de atenção.',
      'Use a busca global (Ctrl + K) para pular direto para qualquer tela.',
      'Alterne a congregação ativa no topo da barra lateral quando for SUPER_ADMIN.',
    ],
    dicas: [
      'Os números vêm do banco em tempo real, não de cache.',
      'O seletor de tema no topo alterna entre claro e escuro.',
    ],
  },
  {
    key: 'gestao',
    label: 'Centro de Gestão',
    path: '/admin/gestao',
    pathPrefixes: ['/admin/gestao'],
    keywords: ['centro de gestao', 'gestao', 'indicadores'],
    resumo:
      'O Centro de Gestão consolida indicadores da igreja e da liderança para apoiar decisões pastorais e administrativas.',
    passos: [
      'Abra Centro de Gestão no grupo Visão.',
      'Analise os indicadores exibidos e compare períodos quando disponível.',
      'Use os relatórios para aprofundar os números.',
    ],
    dicas: ['Os dados respeitam o escopo da congregação ativa.', 'SUPER_ADMIN vê o consolidado das organizações.'],
  },
  {
    key: 'auditoria',
    label: 'Auditoria',
    path: '/admin/gestao/auditoria',
    pathPrefixes: ['/admin/gestao/auditoria'],
    keywords: ['auditoria', 'log', 'historico de acoes'],
    resumo:
      'A Auditoria registra ações sensíveis realizadas no painel, como criação de publicações e alterações administrativas.',
    passos: [
      'Abra Auditoria dentro de Centro de Gestão.',
      'Filtre pelo período ou pela entidade desejada.',
      'Confira quem executou a ação e o que mudou.',
    ],
    dicas: ['Use a auditoria para investigar alterações inesperadas.', 'Ela não substitui backup do banco de dados.'],
  },
  {
    key: 'relatorios',
    label: 'Relatórios',
    path: '/admin/relatorios',
    pathPrefixes: ['/admin/relatorios'],
    keywords: ['relatorio', 'exportar', 'relatorios'],
    resumo: 'Relatórios reúne visões consolidadas para acompanhamento e prestação de contas.',
    passos: [
      'Abra Relatórios no grupo Visão.',
      'Escolha o tipo de relatório e o período.',
      'Analise os dados ou exporte conforme a opção disponível.',
    ],
    dicas: ['Confirme a congregação ativa antes de gerar o relatório.'],
  },
  {
    key: 'membros',
    label: 'Membros',
    path: '/admin/membros',
    pathPrefixes: ['/admin/membros'],
    keywords: ['membro', 'membros', 'cadastro de pessoa', 'visitante'],
    resumo:
      'Membros é o cadastro das pessoas da igreja: visitantes, membros e obreiros, com contato, situação e congregação.',
    passos: [
      'Abra Membros no grupo Pessoas.',
      'Clique em Novo membro.',
      'Preencha o nome (obrigatório), contato, data de nascimento e dados eclesiásticos.',
      'Escolha a congregação e a situação do cadastro.',
      'Salve e confira o registro na lista.',
    ],
    dicas: [
      'Prefira atualizar a situação em vez de excluir um cadastro com histórico.',
      'Datas de nascimento alimentam o módulo Aniversariantes.',
      'Membros e Usuários são coisas diferentes: usuário é a conta de acesso ao painel.',
    ],
  },
  {
    key: 'lideranca',
    label: 'Liderança',
    path: '/admin/lideranca',
    pathPrefixes: ['/admin/lideranca'],
    keywords: ['lideranca', 'lider', 'pastor', 'cargo', 'obreiro'],
    resumo: 'Liderança organiza pastores, líderes, cargos e responsáveis por ministérios e congregações.',
    passos: [
      'Abra Liderança no grupo Pessoas.',
      'Cadastre a pessoa com nome, cargo e congregação.',
      'Vincule o ministério ou a função exercida.',
      'Atualize sempre que houver mudança de função.',
    ],
    dicas: ['Os líderes cadastrados aqui podem aparecer na página pública de Liderança.'],
  },
  {
    key: 'batismos',
    label: 'Batismos',
    path: '/admin/batismos',
    pathPrefixes: ['/admin/batismos'],
    keywords: ['batismo', 'batismos', 'candidato', 'turma'],
    resumo: 'Batismos prepara turmas, organiza candidatos e registra a realização do batismo.',
    passos: [
      'Abra Batismos no grupo Pessoas.',
      'Crie a turma com data, local e responsáveis.',
      'Adicione os candidatos e os dados de contato.',
      'Acompanhe o status de cada candidato.',
      'Use Imprimir para gerar a ficha e Realizar para concluir o batismo.',
    ],
    dicas: ['Mantenha os contatos dos candidatos atualizados para avisos.'],
  },
  {
    key: 'aniversariantes',
    label: 'Aniversariantes',
    path: '/admin/aniversariantes',
    pathPrefixes: ['/admin/aniversariantes'],
    keywords: ['aniversariante', 'aniversariantes', 'aniversario'],
    resumo: 'Aniversariantes mostra quem faz aniversário no mês para ações de acolhimento e avisos.',
    passos: [
      'Abra Aniversariantes no grupo Pessoas.',
      'Selecione o mês desejado.',
      'Use a lista para parabenizar e programar homenagens.',
    ],
    dicas: ['Se a lista estiver vazia, revise as datas de nascimento em Membros.', 'O acesso pode ser liberado em Configurações.'],
  },
  {
    key: 'usuarios',
    label: 'Usuários',
    path: '/admin/usuarios',
    pathPrefixes: ['/admin/usuarios'],
    keywords: ['usuario', 'usuarios', 'acesso', 'senha', 'permissao', 'perfil', 'role'],
    resumo:
      'Usuários gerencia as contas de acesso ao painel, seus perfis (roles), permissões e vínculos com congregações.',
    passos: [
      'Abra Usuários no grupo Pessoas.',
      'Crie o usuário com nome, e-mail e senha.',
      'Escolha o perfil de acesso — só é possível atribuir perfis de nível inferior ao seu.',
      'Vincule as congregações em que ele pode atuar.',
      'Ative ou inative a conta quando necessário.',
    ],
    dicas: [
      'Nunca compartilhe senhas; cada pessoa deve ter sua própria conta.',
      'Usuário inativo não consegue entrar no painel.',
      'As permissões vêm da sessão, nunca do navegador.',
    ],
  },
  {
    key: 'liturgia',
    label: 'Liturgia — Programações',
    path: '/admin/liturgia',
    pathPrefixes: ['/admin/liturgia'],
    keywords: ['liturgia', 'programacao', 'programacoes', 'ordem do culto', 'culto'],
    resumo:
      'Liturgia monta a ordem dos cultos: data, horário, tipo de culto, tema, dirigente, pregador e a sequência de músicas e leituras.',
    passos: [
      'Abra Liturgia no grupo Operação.',
      'Clique em Nova programação.',
      'Defina data, horário, tipo de culto, tema, dirigente e pregador.',
      'Monte a ordem do culto com músicas, leituras e avisos.',
      'Salve com o status adequado.',
      'Use Modo culto na apresentação, Imprimir para a equipe e Duplicar para reaproveitar.',
    ],
    dicas: [
      'Rascunhos não aparecem no site público.',
      'Programações futuras, não canceladas, aparecem em Programações no portal.',
    ],
  },
  {
    key: 'liturgia-musicas',
    label: 'Liturgia — Músicas',
    path: '/admin/liturgia/musicas',
    pathPrefixes: ['/admin/liturgia/musicas'],
    keywords: ['musica', 'musicas', 'repertorio', 'hino', 'tom'],
    resumo: 'Músicas mantém o repertório da igreja para uso nas programações de culto.',
    passos: [
      'Abra Liturgia e depois Músicas.',
      'Cadastre título, tom, autor e link quando houver.',
      'Use o repertório ao montar uma programação.',
    ],
    dicas: ['Padronize o nome das músicas para facilitar a busca.'],
  },
  {
    key: 'liturgia-modelos',
    label: 'Liturgia — Modelos',
    path: '/admin/liturgia/modelos',
    pathPrefixes: ['/admin/liturgia/modelos'],
    keywords: ['modelo', 'modelos', 'template', 'padrao de culto'],
    resumo: 'Modelos guardam estruturas de culto reutilizáveis para criar programações mais rápido.',
    passos: [
      'Abra Liturgia e depois Modelos.',
      'Crie um modelo com a estrutura de itens desejada.',
      'Ao criar uma programação, use o modelo como base.',
    ],
    dicas: ['Bons modelos para cultos de doutrina, oração e adoração economizam tempo.'],
  },
  {
    key: 'eventos',
    label: 'Eventos',
    path: '/admin/eventos',
    pathPrefixes: ['/admin/eventos'],
    keywords: ['evento', 'eventos', 'inscricao', 'inscricoes', 'congresso', 'conferencia'],
    resumo: 'Eventos cadastra encontros, conferências e ações com datas, local, inscrições e publicação no site.',
    passos: [
      'Abra Eventos no grupo Operação.',
      'Crie um novo evento com nome, datas, local e descrição.',
      'Ative inscrições e defina o período de abertura e fechamento.',
      'Marque Publicar no site para exibir no portal.',
      'Acompanhe as inscrições dentro do evento.',
    ],
    dicas: [
      'Somente eventos publicados aparecem no site.',
      'A Curadoria (SUPER_ADMIN) escolhe os destaques do portal geral.',
      'Use imagens e descrições claras para aumentar a adesão.',
    ],
  },
  {
    key: 'curadoria',
    label: 'Curadoria',
    path: '/admin/curadoria',
    pathPrefixes: ['/admin/curadoria'],
    keywords: ['curadoria', 'destaque', 'portal geral'],
    resumo:
      'Curadoria é exclusiva do SUPER_ADMIN e decide quais eventos das congregações aparecem em destaque no portal geral.',
    passos: [
      'Abra Curadoria no grupo Operação.',
      'Localize o evento solicitado pela congregação.',
      'Aprove ou remova o destaque no portal geral.',
    ],
    dicas: ['Mantenha o portal geral com poucos destaques para dar força a cada um.'],
  },
  {
    key: 'financeiro',
    label: 'Financeiro',
    path: '/admin/financeiro',
    pathPrefixes: ['/admin/financeiro'],
    keywords: ['financeiro', 'financas', 'dizimo', 'oferta', 'despesa', 'receita', 'orcamento', 'campanha'],
    resumo:
      'Financeiro controla entradas, despesas, categorias, campanhas, orçamentos e relatórios, com visão de saúde financeira.',
    passos: [
      'Abra Financeiro no grupo Operação.',
      'Cadastre categorias para classificar os lançamentos.',
      'Registre entradas e despesas com valor, data e descrição.',
      'Vincule campanhas e orçamentos quando fizer sentido.',
      'Acompanhe a saúde financeira e gere relatórios.',
    ],
    dicas: [
      'Valores são decimais; confira a vírgula antes de salvar.',
      'Use despesas pendentes para controlar o que ainda será pago.',
      'Restrinja o acesso ao módulo com o perfil FINANCEIRO.',
    ],
  },
  {
    key: 'avisos',
    label: 'Avisos',
    path: '/admin/avisos',
    pathPrefixes: ['/admin/avisos'],
    keywords: ['aviso', 'avisos', 'comunicado', 'recado', 'urgencia'],
    resumo: 'Avisos publica comunicados com categoria, urgência e período de exibição para a igreja.',
    passos: [
      'Abra Avisos no grupo Operação.',
      'Crie o aviso com título, descrição e categoria.',
      'Defina urgência, destaque e o período em que deve aparecer.',
      'Salve e confira no site público.',
    ],
    dicas: ['Use urgência com critério para não perder o efeito.', 'Avisos ativos aparecem no painel e no portal.'],
  },
  {
    key: 'galeria',
    label: 'Galeria',
    path: '/admin/galeria',
    pathPrefixes: ['/admin/galeria'],
    keywords: ['galeria', 'foto', 'fotos', 'album', 'imagem'],
    resumo: 'Galeria organiza fotos e momentos da igreja para exibição no site.',
    passos: [
      'Abra Galeria no grupo Operação.',
      'Envie as imagens com título, descrição e momento.',
      'Defina a ordem de exibição.',
      'Confira o resultado na página pública de Galeria.',
    ],
    dicas: ['Prefira imagens leves e nítidas.', 'Remova conteúdos antigos ou fora de contexto.'],
  },
  {
    key: 'banners',
    label: 'Banners',
    path: '/admin/banners',
    pathPrefixes: ['/admin/banners'],
    keywords: ['banner', 'banners', 'destaque da home'],
    resumo: 'Banners gerencia as imagens de destaque exibidas na página inicial.',
    passos: [
      'Abra Banners no grupo Operação.',
      'Cadastre a imagem, o link e o período de exibição.',
      'Ative o banner que deve aparecer.',
    ],
    dicas: ['Mantenha o banner alinhado com a programação atual da igreja.'],
  },
  {
    key: 'oportunidades',
    label: 'Oportunidades',
    path: '/admin/oportunidades',
    pathPrefixes: ['/admin/oportunidades'],
    keywords: ['oportunidade', 'oportunidades', 'vaga', 'voluntario', 'servico'],
    resumo: 'Oportunidades divulga vagas, serviços e chances de voluntariado na igreja.',
    passos: [
      'Abra Oportunidades no grupo Operação.',
      'Cadastre a oportunidade com descrição e requisitos.',
      'Atualize o status quando a vaga for preenchida.',
    ],
    dicas: ['Descreva com clareza o que é esperado e como se candidatar.'],
  },
  {
    key: 'ministerios',
    label: 'Ministérios',
    path: '/admin/ministerios',
    pathPrefixes: ['/admin/ministerios'],
    keywords: ['ministerio', 'ministerios', 'louvor', 'diaconia', 'missao'],
    resumo: 'Ministérios cadastra os ministérios da igreja e seus responsáveis.',
    passos: [
      'Abra Ministérios no grupo Operação.',
      'Cadastre nome, descrição e líder responsável.',
      'Mantenha os contatos e as informações atualizados.',
    ],
    dicas: ['Ministérios ativos podem aparecer na página pública de A Igreja.'],
  },
  {
    key: 'organizacoes',
    label: 'Congregações',
    path: '/admin/organizacoes',
    pathPrefixes: ['/admin/organizacoes'],
    keywords: ['congregacao', 'congregacoes', 'organizacao', 'organizacoes', 'sede'],
    resumo:
      'Congregações gerencia as organizações da igreja. Cada uma tem escopo próprio de dados, site e usuários vinculados.',
    passos: [
      'Abra Congregações no grupo Operação.',
      'Cadastre a congregação com nome, slug e dados de contato.',
      'Defina os usuários que podem atuar nela.',
      'Como SUPER_ADMIN, troque a congregação ativa no topo da barra lateral.',
    ],
    dicas: [
      'Usuários comuns só enxergam as congregações às quais estão vinculados.',
      'O slug define o endereço do portal público da congregação.',
    ],
  },
  {
    key: 'armazenamento',
    label: 'Armazenamento',
    path: '/admin/armazenamento',
    pathPrefixes: ['/admin/armazenamento'],
    keywords: ['armazenamento', 'storage', 'upload', 'arquivo', 'limpeza'],
    resumo: 'Armazenamento monitora o uso de arquivos e imagens enviados ao sistema.',
    passos: [
      'Abra Armazenamento no grupo Operação.',
      'Confira o uso e os alertas.',
      'Execute a limpeza de arquivos quando indicado.',
    ],
    dicas: ['Antes de remover arquivos, confirme que não estão em uso no site.'],
  },
  {
    key: 'comunicacao',
    label: 'Comunicação',
    path: '/admin/comunicacao',
    pathPrefixes: ['/admin/comunicacao', '/admin/comunicacao/dashboard'],
    keywords: ['comunicacao', 'dashboard de comunicacao'],
    resumo: 'Comunicação reúne canais oficiais, pregações e versículos do site.',
    passos: [
      'Abra Comunicação no grupo Comunicação.',
      'Escolha Canais, Pregações ou Versículos.',
      'Gerencie os conteúdos que aparecem no portal.',
    ],
    dicas: ['Mantenha os canais oficiais atualizados para o público encontrar a igreja.'],
  },
  {
    key: 'canais',
    label: 'Canais oficiais',
    path: '/admin/comunicacao/canais',
    pathPrefixes: ['/admin/comunicacao/canais'],
    keywords: ['canal', 'canais', 'youtube', 'instagram', 'facebook', 'rede social'],
    resumo: 'Canais oficiais guarda os links das redes e plataformas da igreja.',
    passos: [
      'Abra Comunicação e depois Canais.',
      'Cadastre o nome, o link e o tipo de canal.',
      'Ative apenas os canais que devem aparecer no site.',
    ],
    dicas: ['Use links curtos e sempre teste se abrem corretamente.'],
  },
  {
    key: 'pregacoes',
    label: 'Pregações',
    path: '/admin/comunicacao/pregacoes',
    pathPrefixes: ['/admin/comunicacao/pregacoes'],
    keywords: ['pregacao', 'pregacoes', 'sermao', 'mensagem', 'video'],
    resumo: 'Pregações cadastra mensagens com pregador, referência bíblica, vídeo e capa para o site.',
    passos: [
      'Abra Comunicação e depois Pregações.',
      'Crie a pregação com título, pregador, data e referência bíblica.',
      'Adicione descrição, vídeo e capa.',
      'Marque como PUBLICADA para aparecer no site.',
    ],
    dicas: ['Somente pregações publicadas aparecem na página pública.', 'Uma boa capa aumenta o interesse pela mensagem.'],
  },
  {
    key: 'versiculos',
    label: 'Versículos',
    path: '/admin/comunicacao/versiculos',
    pathPrefixes: ['/admin/comunicacao/versiculos'],
    keywords: ['versiculo', 'versiculos', 'palavra do dia', 'reflexao'],
    resumo:
      'Versículos alimenta o versículo do dia exibido no site, com referência, texto e reflexão.',
    passos: [
      'Abra Comunicação e depois Versículos.',
      'Cadastre a referência, o texto e a reflexão.',
      'Mantenha o versículo ativo.',
      'O site alterna os versículos automaticamente todos os dias à meia-noite (horário de Fortaleza).',
    ],
    dicas: ['Tenha vários versículos ativos para a rotação não repetir.', 'A reflexão deve ser curta e acolhedora.'],
  },
  {
    key: 'publicacoes',
    label: 'Publicações',
    path: '/admin/publicacoes',
    pathPrefixes: ['/admin/publicacoes'],
    keywords: ['publicacao', 'publicacoes', 'publicar', 'comunicado centralizado'],
    resumo:
      'Publicações Centralizadas permite criar um conteúdo uma única vez e enviá-lo para várias organizações, controlando o status de cada destino.',
    passos: [
      'Abra Publicações no grupo Comunicação.',
      'Clique em Nova Publicação.',
      'Preencha título, conteúdo e escolha o tipo (Aviso, Evento, Comunicado ou Artigo).',
      'Selecione uma ou mais organizações de destino.',
      'Salve: cada destino fica com status PENDENTE.',
      'Abra os Detalhes e use Publicar, Despublicar, Arquivar ou Restaurar por organização.',
    ],
    dicas: [
      'O conteúdo só aparece onde o destino estiver PUBLICADO.',
      'Despublicar remove do site sem excluir o texto.',
      'Arquivar guarda o conteúdo para consulta futura.',
      'A criação de publicações centralizadas é feita pelo SUPER_ADMIN.',
    ],
  },
  {
    key: 'configuracoes',
    label: 'Configurações',
    path: '/admin/configuracoes',
    pathPrefixes: ['/admin/configuracoes'],
    keywords: ['configuracao', 'configuracoes', 'dados da igreja', 'contato'],
    resumo: 'Configurações define os dados gerais da igreja usados no site e no painel.',
    passos: [
      'Abra Configurações no grupo Comunicação.',
      'Atualize nome, contato, endereço e informações do rodapé.',
      'Salve e confira o resultado no site.',
    ],
    dicas: ['Mantenha telefone, WhatsApp e endereço sempre corretos.'],
  },
  {
    key: 'aparencia',
    label: 'Configurações — Aparência',
    path: '/admin/configuracoes/aparencia',
    pathPrefixes: ['/admin/configuracoes/aparencia'],
    keywords: ['aparencia', 'tema', 'cor', 'cores', 'paleta', 'identidade visual'],
    resumo: 'Aparência permite ajustar a identidade visual do site: cores, paleta e tema.',
    passos: [
      'Abra Configurações e depois Aparência.',
      'Escolha uma paleta pronta ou ajuste as cores.',
      'Pré-visualize e salve.',
      'Use o ícone de tema no topo para alternar claro e escuro na sua sessão.',
    ],
    dicas: ['Mantenha contraste suficiente para leitura.', 'As cores são aplicadas por variáveis CSS em todo o site.'],
  },
  {
    key: 'configuracoes-site',
    label: 'Configurações — Rodapé e Home',
    path: '/admin/configuracoes/site',
    pathPrefixes: ['/admin/configuracoes/site'],
    keywords: ['rodape', 'home', 'pagina inicial', 'secoes', 'horarios de culto'],
    resumo: 'Rodapé e Home controla as seções exibidas na página inicial e as informações do rodapé.',
    passos: [
      'Abra Configurações e depois Rodapé e Home.',
      'Ligue ou desligue as seções que devem aparecer.',
      'Ajuste os horários de culto e os textos do rodapé.',
      'Salve e confira a home pública.',
    ],
    dicas: ['Menos seções deixam a home mais leve; escolha o que é essencial.'],
  },
];

const PUBLIC_PAGES: Record<string, { label: string; resumo: string }> = {
  '/': {
    label: 'Início',
    resumo:
      'A home reúne o próximo evento, o versículo do momento, avisos, programações, pregações, galeria e os dados da igreja.',
  },
  '/sobre': {
    label: 'A Igreja',
    resumo: 'A página A Igreja apresenta a história, os pilares, os ministérios e a identidade da igreja.',
  },
  '/eventos': {
    label: 'Programações',
    resumo:
      'Programações reúne os cultos e eventos futuros da igreja, com data, horário, tema e inscrições quando abertas.',
  },
  '/pregacoes': {
    label: 'Pregações',
    resumo: 'Pregações reúne as mensagens publicadas, com pregador, referência bíblica e vídeo.',
  },
  '/galeria': {
    label: 'Galeria',
    resumo: 'Galeria mostra fotos e momentos especiais da vida da igreja.',
  },
  '/lideranca': {
    label: 'Liderança',
    resumo: 'Liderança apresenta os pastores, líderes e responsáveis pelos ministérios.',
  },
  '/contato': {
    label: 'Contato',
    resumo: 'Contato reúne endereço, telefone, WhatsApp e o formulário para falar com a igreja.',
  },
};

const ROUTE_LABELS: Record<string, string> = {
  '/': 'Início',
  '/sobre': 'A Igreja',
  '/eventos': 'Programações',
  '/pregacoes': 'Pregações',
  '/galeria': 'Galeria',
  '/lideranca': 'Liderança',
  '/contato': 'Contato',
  '/admin': 'Dashboard',
};

export const FALLBACK_VERSES = [
  {
    referencia: 'Salmos 23:1',
    versiculo: 'O Senhor é o meu pastor; nada me faltará.',
    reflexao:
      'Quando o Senhor conduz, não falta o necessário. Descanse hoje na certeza de que você não caminha sozinho.',
  },
  {
    referencia: 'Filipenses 4:13',
    versiculo: 'Posso todas as coisas naquele que me fortalece.',
    reflexao:
      'A força não vem das suas próprias mãos, mas de Cristo. Entregue a Ele o que hoje parece pesado demais.',
  },
  {
    referencia: 'Isaías 41:10',
    versiculo: 'Não temas, porque eu sou contigo; não te assombres, porque eu sou o teu Deus.',
    reflexao:
      'O medo perde força quando lembramos quem está ao nosso lado. Deus sustenta, fortalece e levanta.',
  },
  {
    referencia: 'Jeremias 29:11',
    versiculo: 'Eu é que sei que pensamentos tenho a vosso respeito: pensamentos de paz e não de mal.',
    reflexao:
      'Mesmo em tempos incertos, os planos de Deus para você são de esperança. Continue confiando no processo.',
  },
  {
    referencia: 'Provérbios 3:5-6',
    versiculo: 'Confia no Senhor de todo o teu coração e não te estribes no teu próprio entendimento.',
    reflexao:
      'Confiar é soltar o controle. Reconheça Deus em cada decisão e Ele endireitará os seus caminhos.',
  },
];

export const REFLECTIONS = [
  'A fé não significa ausência de dificuldades, mas a certeza de que Deus caminha conosco em cada uma delas. Hoje, escolha confiar.',
  'Pequenos passos de obediência constroem grandes testemunhos. Não subestime o bem que você pode fazer hoje.',
  'O descanso também é um ato de fé. Pare por um instante, respire e lembre-se de que o mundo não depende só de você.',
  'Gratidão muda o olhar. Antes de pedir o que falta, agradeça pelo que já foi sustentado até aqui.',
  'Deus usa pessoas comuns para realizar coisas extraordinárias. Permita-se ser instrumento na vida de alguém hoje.',
  'Quem permanece na Palavra encontra direção mesmo quando o caminho parece silencioso. Leia, medite e ore.',
];

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasAny(haystack: string, needles: string[]): boolean {
  return needles.some((needle) => {
    const normalized = normalizeText(needle);
    if (!normalized) return false;
    if (normalized.length <= 3) {
      return new RegExp(`(^|\\s)${escapeRegExp(normalized)}(\\s|$)`).test(haystack);
    }
    return haystack.includes(normalized);
  });
}

export function guideByKey(key: string): ModuleGuide | null {
  return MODULE_GUIDES.find((guide) => guide.key === key) || null;
}

export function guideForPath(pathname: string): ModuleGuide | null {
  if (pathname === '/admin') return guideByKey('dashboard');
  let best: ModuleGuide | null = null;
  let bestLength = 0;
  for (const guide of MODULE_GUIDES) {
    for (const prefix of guide.pathPrefixes) {
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
        if (prefix.length > bestLength) {
          best = guide;
          bestLength = prefix.length;
        }
      }
    }
  }
  return best || guideByKey('dashboard');
}

export function publicPageForPath(pathname: string): { label: string; resumo: string } | null {
  if (pathname.startsWith('/igreja/')) {
    return {
      label: 'Portal da congregação',
      resumo:
        'Este é o portal público de uma congregação, com a agenda, as pregações, a galeria e o contato daquela igreja.',
    };
  }
  if (pathname.startsWith('/pregacoes/')) {
    return { label: 'Pregação', resumo: 'Esta é a página de uma pregação publicada, com a mensagem e o vídeo quando disponível.' };
  }
  if (pathname.startsWith('/eventos/')) {
    return { label: 'Evento', resumo: 'Esta é a página de um evento, com os detalhes, o local e as inscrições quando abertas.' };
  }
  const exact = PUBLIC_PAGES[pathname];
  if (exact) return exact;
  return PUBLIC_PAGES['/'];
}

export function currentContextLabel(mode: AssistantMode, pathname: string): string {
  if (mode === 'admin') return guideForPath(pathname)?.label || 'Painel';
  return publicPageForPath(pathname)?.label || 'Portal';
}

export function getGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function buildGreeting(mode: AssistantMode, pathname: string): AssistAnswer {
  const saudacao = getGreeting();
  if (mode === 'admin') {
    const guide = guideForPath(pathname);
    return {
      text:
        `${saudacao}! Eu sou o Levi, seu assistente de gestão do IADMP.\n\n` +
        `Você está em ${guide?.label || 'uma tela do painel'}. Posso te ensinar o passo a passo deste módulo, ` +
        `explicar qualquer outro módulo, tirar dúvidas de uso e também trazer um versículo com reflexão.\n\n` +
        `O que você quer aprender agora?`,
      links: guide ? [{ label: `Ver ${guide.label}`, href: guide.path }] : undefined,
    };
  }

  const page = publicPageForPath(pathname);
  return {
    text:
      `${saudacao}! Eu sou o Levi, o assistente do IADMP.\n\n` +
      `Agora você está em ${page?.label || 'nosso portal'}. ${page?.resumo || ''}\n\n` +
      `Posso mostrar as próximas programações, falar da liderança, do contato, da galeria e trazer um versículo com reflexão. ` +
      `Como posso te ajudar?`,
    links: [
      { label: 'Ver programações', href: '/eventos' },
      { label: 'Falar com a igreja', href: '/contato' },
    ],
  };
}

export function buildModuleAnswer(guide: ModuleGuide): AssistAnswer {
  const passos = guide.passos.map((passo, index) => `${index + 1}. ${passo}`).join('\n');
  const dicas = guide.dicas.length ? `\n\nDicas:\n${guide.dicas.map((dica) => `- ${dica}`).join('\n')}` : '';
  return {
    text: `${guide.label}\n\n${guide.resumo}\n\nPasso a passo:\n${passos}${dicas}`,
    links: [{ label: `Abrir ${guide.label}`, href: guide.path }],
    guide,
    video: { title: `Tutorial: ${guide.label}`, src: guide.videoUrl },
  };
}

export function buildAdminOverview(): AssistAnswer {
  const grupos: { titulo: string; itens: string }[] = [
    { titulo: 'Visão', itens: 'Dashboard, Centro de Gestão, Auditoria e Relatórios' },
    { titulo: 'Pessoas', itens: 'Membros, Liderança, Batismos, Aniversariantes e Usuários' },
    {
      titulo: 'Operação',
      itens:
        'Liturgia (Programações, Músicas, Modelos), Eventos, Curadoria, Financeiro, Avisos, Galeria, Banners, Oportunidades, Ministérios, Congregações e Armazenamento',
    },
    {
      titulo: 'Comunicação',
      itens: 'Comunicação (Canais, Pregações, Versículos), Publicações e Configurações (Geral, Aparência, Rodapé e Home)',
    },
  ];
  return {
    text:
      'O painel do IADMP é organizado em quatro grandes grupos:\n\n' +
      grupos.map((grupo) => `${grupo.titulo}: ${grupo.itens}.`).join('\n\n') +
      '\n\nMe diga o módulo (por exemplo, "Membros", "Financeiro" ou "Publicações") e eu te ensino o passo a passo.',
    links: [
      { label: 'Abrir Dashboard', href: '/admin' },
      { label: 'Ver Publicações', href: '/admin/publicacoes' },
      { label: 'Fazer o tour do painel', href: TOUR_LINK },
    ],
  };
}

export function buildPublicHelp(): AssistAnswer {
  return {
    text:
      'Eu posso te ajudar a navegar pelo portal e conhecer a igreja. Experimente perguntar:\n\n' +
      '- "Quais são as próximas programações?"\n' +
      '- "Me dê um versículo e uma reflexão"\n' +
      '- "Como faço para chegar?" e "Quem é a liderança?"\n' +
      '- "Onde vejo as pregações e a galeria?"',
    links: [
      { label: 'Programações', href: '/eventos' },
      { label: 'Pregações', href: '/pregacoes' },
      { label: 'Contato', href: '/contato' },
    ],
  };
}

export type IntentKind =
  | 'greeting'
  | 'thanks'
  | 'bye'
  | 'verse'
  | 'reflection'
  | 'programacao'
  | 'eventos'
  | 'pregacoes'
  | 'galeria'
  | 'lideranca'
  | 'contato'
  | 'sobre'
  | 'dev'
  | 'help'
  | 'admin-overview'
  | 'admin-tour'
  | 'admin-module'
  | 'admin-current'
  | 'report'
  | 'banner'
  | 'fallback';

export interface DetectedIntent {
  kind: IntentKind;
  guideKey?: string;
  query?: string;
}

export function detectIntent(text: string, mode: AssistantMode, pathname: string): DetectedIntent {
  const value = normalizeText(text);

  if (!value) return { kind: 'fallback' };

  if (hasAny(value, ['quem te criou', 'quem criou', 'desenvolvedor', 'desenvolvido por', 'louzeiro', 'seu criador', 'quem fez voce', 'quem fez o sistema'])) {
    return { kind: 'dev' };
  }
  if (hasAny(value, ['versiculo', 'palavra do dia', 'palavra de deus', 'texto biblico', 'me da um versiculo', 'versiculo do momento'])) {
    return { kind: 'verse' };
  }
  if (hasAny(value, ['reflexao', 'refletir', 'mensagem do dia', 'conselho', 'fe', 'animo', 'esperanca', 'consolo'])) {
    return { kind: 'reflection' };
  }
  if (hasAny(value, ['bom dia', 'boa tarde', 'boa noite', 'oi', 'ola', 'opa', 'eae', 'e ai', 'tudo bem', 'paz do senhor', 'paz', 'saudacoes'])) {
    return { kind: 'greeting' };
  }
  if (hasAny(value, ['obrigado', 'obrigada', 'valeu', 'agradeco', 'muito bom', 'ajudou'])) {
    return { kind: 'thanks' };
  }
  if (hasAny(value, ['tchau', 'adeus', 'ate logo', 'ate mais', 'falou', 'boa noite tchau'])) {
    return { kind: 'bye' };
  }

  if (mode === 'admin') {
    if (
      hasAny(value, [
        'bug', 'deu erro', 'erro ao', 'erro no', 'esta com erro', 'nao funciona', 'nao esta funcionando',
        'nao salvou', 'nao salva', 'nao carrega', 'nao abre', 'quebrou', 'falhou', 'travou',
        'sugestao', 'sugerir', 'melhoria', 'melhorar', 'ideia', 'implementar', 'nova funcionalidade',
        'adicionar funcionalidade', 'reportar', 'relatar problema', 'avisar o desenvolvedor',
        'avise o desenvolvedor', 'corrigir',
      ])
    ) {
      return { kind: 'report', query: text };
    }
    if (
      !value.startsWith('como ') &&
      hasAny(value, [
        'criar banner', 'novo banner', 'fazer banner', 'gerar banner', 'montar banner',
        'banner de', 'banner para', 'criar um banner', 'banner novo',
      ])
    ) {
      return { kind: 'banner', query: text };
    }
    if (hasAny(value, ['tour', 'tutorial do painel', 'primeiros passos', 'onboarding', 'me guia', 'guia do painel', 'como comecar'])) {
      return { kind: 'admin-tour' };
    }
    let bestGuide: ModuleGuide | null = null;
    let bestScore = 0;
    for (const guide of MODULE_GUIDES) {
      let score = 0;
      for (const keyword of guide.keywords) {
        const normalizedKeyword = normalizeText(keyword);
        if (normalizedKeyword && value.includes(normalizedKeyword)) {
          score = Math.max(score, normalizedKeyword.length);
        }
      }
      if (skipGuideLabelMatch(guide)) {
        score = 0;
      }
      if (score > bestScore) {
        bestGuide = guide;
        bestScore = score;
      }
    }
    if (bestGuide) {
      return { kind: 'admin-module', guideKey: bestGuide.key };
    }
    if (hasAny(value, ['aqui', 'este modulo', 'esta tela', 'essa tela', 'este lugar', 'esta pagina', 'nessa tela', 'neste modulo'])) {
      const current = guideForPath(pathname);
      return { kind: 'admin-current', guideKey: current?.key };
    }
    if (hasAny(value, ['visao geral', 'todos os modulos', 'tudo', 'quais modulos', 'o que tem no painel', 'mapa do sistema'])) {
      return { kind: 'admin-overview' };
    }
    if (hasAny(value, ['como funciona', 'como faco', 'como usar', 'me ensina', 'ajuda', 'ajudar', 'duvida', 'cadastrar', 'criar', 'editar', 'excluir'])) {
      return { kind: 'help' };
    }
  }

  if (hasAny(value, ['programacao', 'programacoes', 'agenda', 'culto', 'cultos', 'horario', 'horarios', 'proximo culto', 'proximas programacoes'])) {
    return { kind: 'programacao' };
  }
  if (hasAny(value, ['evento', 'eventos', 'inscricao', 'inscricoes', 'inscrever', 'como se inscrever'])) {
    return { kind: 'eventos' };
  }
  if (hasAny(value, ['pregacao', 'pregacoes', 'sermao', 'sermoes', 'mensagem pregada'])) {
    return { kind: 'pregacoes' };
  }
  if (hasAny(value, ['galeria', 'foto', 'fotos', 'album', 'imagens da igreja'])) {
    return { kind: 'galeria' };
  }
  if (hasAny(value, ['lideranca', 'pastor', 'pastores', 'lider', 'lideres', 'quem dirige', 'obreiro', 'diacono'])) {
    return { kind: 'lideranca' };
  }
  if (hasAny(value, ['contato', 'endereco', 'telefone', 'whatsapp', 'chegar', 'como chegar', 'localizacao', 'onde fica', 'falar com'])) {
    return { kind: 'contato' };
  }
  if (hasAny(value, ['sobre', 'quem somos', 'historia', 'a igreja', 'pilares', 'ministerios'])) {
    return { kind: 'sobre' };
  }
  if (hasAny(value, ['como funciona', 'como usar', 'o que voce faz', 'ajuda', 'ajudar', 'me ensina', 'duvida'])) {
    return { kind: 'help' };
  }

  if (mode === 'admin') {
    if (hasAny(value, ['visao geral', 'todos os modulos', 'tudo', 'quais modulos', 'o que tem no painel', 'mapa do sistema'])) {
      return { kind: 'admin-overview' };
    }
  }

  return { kind: 'fallback' };
}

function skipGuideLabelMatch(guide: ModuleGuide): boolean {
  return guide.key === 'dashboard' || guide.key === 'comunicacao';
}

export function quickPrompts(mode: AssistantMode, pathname: string): string[] {
  if (mode === 'admin') {
    return ['Ensine este módulo', 'Criar banner', 'Reportar um problema', 'Tour do painel', 'Visão geral do painel'];
  }
  if (pathname.startsWith('/eventos')) {
    return ['Próximos cultos', 'Como se inscrever', 'Versículo e reflexão'];
  }
  if (pathname.startsWith('/pregacoes')) {
    return ['Últimas pregações', 'Versículo e reflexão', 'Como chegar'];
  }
  if (pathname.startsWith('/contato')) {
    return ['Como chegar', 'Liderança', 'Versículo e reflexão'];
  }
  if (pathname.startsWith('/lideranca')) {
    return ['Quem é a liderança', 'Próximas programações', 'Versículo e reflexão'];
  }
  if (pathname.startsWith('/galeria')) {
    return ['Sobre a igreja', 'Próximas programações', 'Versículo e reflexão'];
  }
  return ['Próximas programações', 'Versículo e reflexão', 'Como chegar', 'Quem somos'];
}

export function routeLabel(pathname: string): string {
  if (pathname.startsWith('/admin/gestao/auditoria')) return 'Painel';
  const raiz = `/${pathname.split('/')[1] || ''}`;
  return ROUTE_LABELS[pathname] || ROUTE_LABELS[raiz] || 'Portal';
}
