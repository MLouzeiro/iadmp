import { Send, Eye, Heart, Users, BookOpen, Sparkles } from 'lucide-react';

export const SOBRE_HISTORIA = {
  titulo: 'De uma pequena sala para toda a cidade',
  paragrafos: [
    'A IADMP nasceu do desejo de um grupo de irmãos de viver a promessa de Deus em comunidade. Com o passar dos anos, a igreja cresceu, abriu congregações e se tornou uma família que acolhe pessoas de todas as idades.',
    'Hoje somos uma família de congregações, com ministérios e uma só missão: levar o evangelho de Cristo a Imperatriz e região, formando discípulos que amam a Deus e ao próximo.',
  ],
  blocos: ['Adoração', 'Comunhão', 'Batismos', 'Jovens'],
};

export const SOBRE_PILARES = [
  { icon: Send, titulo: 'Missão', texto: 'Levar o evangelho de Cristo a todas as pessoas, formando discípulos que vivem a Palavra com amor e serviço.' },
  { icon: Eye, titulo: 'Visão', texto: 'Ser uma igreja relevante, acolhedora e madura, presente em cada comunidade da nossa cidade.' },
  { icon: Heart, titulo: 'Valores', texto: 'Fé em Deus, amor ao próximo, integridade, comunhão e compromisso com a verdade.' },
  { icon: Users, titulo: 'Comunhão', texto: 'Ninguém caminha sozinho. A igreja é família, cuidado e apoio em todas as estações.' },
  { icon: BookOpen, titulo: 'Palavra', texto: 'A Bíblia é a nossa base para a vida, o ensino e a condução da igreja.' },
  { icon: Sparkles, titulo: 'Serviço', texto: 'Cada membro é um ministro. Servir é a expressão natural do amor de Cristo.' },
];

// EDITE com os marcos reais. Deixe [] para esconder a seção.
export const SOBRE_MARCOS: { ano: string; titulo: string; texto: string }[] = [
  { ano: '1986', titulo: 'Fundação da igreja', texto: 'Um pequeno grupo de irmãos começou a se reunir em uma sala no centro da cidade.' },
  { ano: '2005', titulo: 'Primeira congregação', texto: 'Nasce a congregação do Cohabiano, ampliando o alcance da igreja.' },
  { ano: '2015', titulo: 'Novo templo sede', texto: 'Inauguração do templo que hoje acolhe a igreja sede.' },
  { ano: '2024', titulo: 'Expansão digital', texto: 'Lançamento do portal, transmissões online e ministério de comunicação.' },
];