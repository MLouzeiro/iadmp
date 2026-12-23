import {
  LayoutDashboard, Users, UserCheck, Calendar, DollarSign, BookOpen, Bell, Images, Lightbulb, Settings, Palette, Shield, Music, LayoutTemplate, Radio, Mic, BarChart3, ClipboardList, Image as ImageIcon, Building2, Send, FileText, HardDrive, HeartHandshake, UserPlus, Cake, Waves, Star,
} from 'lucide-react';

export interface NavItem {
  name: string;
  path: string;
  icon: React.ElementType;
  countKey?: 'membros' | 'eventos' | 'tarefas';
  somenteMaster?: boolean;
  sub?: { name: string; path: string; icon: React.ElementType }[];
}

export const grupos: { label: string; itens: NavItem[] }[] = [
  {
    label: 'Visão',
    itens: [
      { name: 'Dashboard', path: '/admin', icon: LayoutDashboard },
      { name: 'Centro de Gestão', path: '/admin/gestao', icon: BarChart3 },
      { name: 'Auditoria', path: '/admin/gestao/auditoria', icon: ClipboardList },
      { name: 'Tarefas', path: '/admin/tarefas', icon: ClipboardList, countKey: 'tarefas', somenteMaster: true },
      { name: 'Relatórios', path: '/admin/relatorios', icon: FileText },
    ],
  },
  {
    label: 'Pessoas',
    itens: [
      { name: 'Membros', path: '/admin/membros', icon: Users, countKey: 'membros' },
      { name: 'Liderança', path: '/admin/lideranca', icon: UserCheck },
      { name: 'Batismos', path: '/admin/batismos', icon: Waves },
      { name: 'Aniversariantes', path: '/admin/aniversariantes', icon: Cake },
      { name: 'Usuários', path: '/admin/usuarios', icon: Shield },
    ],
  },
  {
    label: 'Operação',
    itens: [
      {
        name: 'Liturgia',
        path: '/admin/liturgia',
        icon: BookOpen,
        sub: [
          { name: 'Programações', path: '/admin/liturgia', icon: BookOpen },
          { name: 'Músicas', path: '/admin/liturgia/musicas', icon: Music },
          { name: 'Modelos', path: '/admin/liturgia/modelos', icon: LayoutTemplate },
        ],
      },
      { name: 'Eventos', path: '/admin/eventos', icon: Calendar, countKey: 'eventos' },
      { name: 'Curadoria', path: '/admin/curadoria', icon: Star, somenteMaster: true },
      { name: 'Financeiro', path: '/admin/financeiro', icon: DollarSign },
      { name: 'Avisos', path: '/admin/avisos', icon: Bell },
      { name: 'Galeria', path: '/admin/galeria', icon: Images },
      { name: 'Banners', path: '/admin/banners', icon: ImageIcon },
      { name: 'Oportunidades', path: '/admin/oportunidades', icon: Lightbulb },
      { name: 'Ministérios', path: '/admin/ministerios', icon: HeartHandshake },
      { name: 'Congregações', path: '/admin/organizacoes', icon: Building2 },
      { name: 'Armazenamento', path: '/admin/armazenamento', icon: HardDrive },
    ],
  },
  {
    label: 'Comunicação',
    itens: [
      {
        name: 'Comunicação',
        path: '/admin/comunicacao',
        icon: Radio,
        sub: [
          { name: 'Dashboard', path: '/admin/comunicacao', icon: LayoutDashboard },
          { name: 'Canais', path: '/admin/comunicacao/canais', icon: Radio },
          { name: 'Pregações', path: '/admin/comunicacao/pregacoes', icon: Mic },
          { name: 'Versículos', path: '/admin/comunicacao/versiculos', icon: BookOpen },
        ],
      },
      { name: 'Publicações', path: '/admin/publicacoes', icon: Send },
      {
        name: 'Configurações',
        path: '/admin/configuracoes',
        icon: Settings,
        sub: [
          { name: 'Geral', path: '/admin/configuracoes', icon: Settings },
          { name: 'Aparência', path: '/admin/configuracoes/aparencia', icon: Palette },
          { name: 'Rodapé e Home', path: '/admin/configuracoes/site', icon: LayoutTemplate },
        ],
      },
    ],
  },
];

export const screenTitles: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/gestao': 'Centro de Gestão',
  '/admin/gestao/auditoria': 'Auditoria',
  '/admin/tarefas': 'Tarefas Internas',
  '/admin/relatorios': 'Relatórios',
  '/admin/membros': 'Membros',
  '/admin/lideranca': 'Liderança',
  '/admin/batismos': 'Batismos',
  '/admin/aniversariantes': 'Aniversariantes',
  '/admin/usuarios': 'Usuários',
  '/admin/liturgia': 'Liturgia — Programações',
  '/admin/liturgia/musicas': 'Liturgia — Músicas',
  '/admin/liturgia/modelos': 'Liturgia — Modelos',
  '/admin/liturgia/nova': 'Nova programação',
  '/admin/eventos': 'Eventos',
  '/admin/curadoria': 'Curadoria do portal geral',
  '/admin/financeiro': 'Financeiro',
  '/admin/avisos': 'Avisos',
  '/admin/galeria': 'Galeria',
  '/admin/banners': 'Banners',
  '/admin/oportunidades': 'Oportunidades',
  '/admin/ministerios': 'Ministérios',
  '/admin/organizacoes': 'Congregações',
  '/admin/armazenamento': 'Armazenamento',
  '/admin/comunicacao': 'Comunicação',
  '/admin/comunicacao/canais': 'Canais oficiais',
  '/admin/comunicacao/pregacoes': 'Pregações',
  '/admin/comunicacao/versiculos': 'Versículos',
  '/admin/publicacoes': 'Publicações',
  '/admin/configuracoes': 'Configurações',
  '/admin/configuracoes/aparencia': 'Configurações — Aparência',
  '/admin/configuracoes/site': 'Configurações — Rodapé e Home',
};

export const roleLabels: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN_IGREJA: 'Admin da Igreja',
  PASTOR: 'Pastor',
  LIDER: 'Líder',
  COORDENADOR: 'Coordenador',
  SECRETARIA: 'Secretaria',
  FINANCEIRO: 'Financeiro',
  EDITOR_SITE: 'Editor do Site',
  MUSICO: 'Músico',
  MEMBER: 'Membro',
};

export const searchEntries = grupos.flatMap((grupo) =>
  grupo.itens.flatMap((item) => [
    { name: item.name, path: item.path, group: grupo.label, icon: item.icon, somenteMaster: item.somenteMaster ?? false },
    ...(item.sub || []).map((sub) => ({
      name: sub.name,
      path: sub.path,
      group: `${grupo.label} · ${item.name}`,
      icon: sub.icon,
      somenteMaster: item.somenteMaster ?? false,
    })),
  ])
);

export const quickEntries = [
  { name: 'Novo membro', path: '/admin/membros', group: 'Ações rápidas', icon: UserPlus, somenteMaster: false },
  { name: 'Novo evento', path: '/admin/eventos', group: 'Ações rápidas', icon: Calendar, somenteMaster: false },
  { name: 'Novo aviso', path: '/admin/avisos', group: 'Ações rápidas', icon: Bell, somenteMaster: false },
  { name: 'Novo lançamento', path: '/admin/financeiro', group: 'Ações rápidas', icon: DollarSign, somenteMaster: false },
];
