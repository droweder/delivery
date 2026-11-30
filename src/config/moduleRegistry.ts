import React from 'react';
import {
  Boxes,
  DollarSign,
  Factory,
  FolderKanban,
  History,
  Layers,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { Empresa, MainTab, ModuloSistema, Usuario } from '../types';
import { empresaPossuiModulo } from './modulesCatalog';

export type ModuleMenuGroup = 'operacional' | 'estoque' | 'gestao' | 'config' | 'campo';

export interface ModuleTabDefinition {
  id: MainTab;
  requiredModule: ModuloSistema;
  label: string;
  shortLabel: string;
  subtitle: string;
  descricao: string;
  group: ModuleMenuGroup;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  badgeType?: 'pendentes' | 'emRota' | 'entregues' | 'campo';
  badgeClass?: string;
  canUserAccess: (usuario: Usuario, isSuperAdmin: boolean) => boolean;
}

export const MODULE_TABS: ModuleTabDefinition[] = [
  {
    id: 'pdv',
    requiredModule: 'core_pdv',
    label: 'Frente de Caixa (PDV)',
    shortLabel: 'PDV',
    subtitle: 'Emissão rápida de vendas e atendimento ao cliente',
    descricao: 'Emissão rápida de vendas e atendimento ao cliente',
    group: 'operacional',
    icon: ShoppingBag,
    color: 'text-amber-400',
    badgeType: 'pendentes',
    badgeClass: 'bg-amber-400 text-slate-950 font-black',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.emitirPedidos),
  },
  {
    id: 'producao',
    requiredModule: 'producao',
    label: 'Produção & Receitas',
    shortLabel: 'Produção',
    subtitle: 'Ordens de produção, preparo e consumo de insumos',
    descricao: 'Ordens de produção, receitas e fichas técnicas',
    group: 'operacional',
    icon: Factory,
    color: 'text-orange-400',
    canUserAccess: (u, isSuper) =>
      isSuper ||
      u.perfil === 'ADMIN' ||
      u.perfil === 'GERENTE' ||
      Boolean(u.permissoes?.emitirPedidos || u.permissoes?.ajustarEstoque),
  },
  {
    id: 'despacho',
    requiredModule: 'delivery_rotas',
    label: 'Expedição & Rotas',
    shortLabel: 'Expedição',
    subtitle: 'Controle de entregadores e despacho em tempo real',
    descricao: 'Despacho Kanban e rastreamento de entregas',
    group: 'operacional',
    icon: Truck,
    color: 'text-sky-400',
    badgeType: 'emRota',
    badgeClass: 'bg-sky-400 text-slate-950 font-black',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.despacharPedidos),
  },
  {
    id: 'acerto',
    requiredModule: 'acerto_financeiro',
    label: 'Fechamento de Caixa',
    shortLabel: 'Fechamento',
    subtitle: 'Conferência de valores, trocos e prestação de contas',
    descricao: 'Conferência de valores, trocos e entregadores',
    group: 'operacional',
    icon: DollarSign,
    color: 'text-emerald-400',
    badgeType: 'entregues',
    badgeClass: 'bg-emerald-400 text-slate-950 font-black',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.realizarAcertoCaixa),
  },
  {
    id: 'estoque',
    requiredModule: 'estoque',
    label: 'Estoque & Insumos',
    shortLabel: 'Estoque',
    subtitle: 'Saldos físicos, matérias-primas e histórico de movimentações',
    descricao: 'Saldos de produtos, matérias-primas e movimentos',
    group: 'estoque',
    icon: Boxes,
    color: 'text-amber-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.ajustarEstoque),
  },
  {
    id: 'vasilhames',
    requiredModule: 'vasilhames',
    label: 'Controle de Vasilhames',
    shortLabel: 'Vasilhames',
    subtitle: 'Gestão de retornáveis, botijões P13, galões 20L e comodatos',
    descricao: 'Balanço de botijões P13, P45, galões 20L e cascos',
    group: 'estoque',
    icon: Layers,
    color: 'text-indigo-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.ajustarEstoque),
  },
  {
    id: 'gerencia',
    requiredModule: 'acerto_financeiro',
    label: 'Painel Financeiro & DRE',
    shortLabel: 'Financeiro',
    subtitle: 'Demonstrativo de resultados e indicadores de desempenho',
    descricao: 'Indicadores gerenciais, faturamento e DRE',
    group: 'gestao',
    icon: TrendingUp,
    color: 'text-purple-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.verDashboardGerencial),
  },
  {
    id: 'jornadas',
    requiredModule: 'frota_jornadas',
    label: 'Turnos & Frota',
    shortLabel: 'Turnos',
    subtitle: 'Abertura de turnos, controle de KM e auditoria de veículos',
    descricao: 'Abertura de jornadas, odômetro (KM) e histórico',
    group: 'gestao',
    icon: History,
    color: 'text-cyan-400',
    canUserAccess: (u, isSuper) =>
      isSuper ||
      u.perfil === 'ADMIN' ||
      u.perfil === 'GERENTE' ||
      Boolean(u.permissoes?.verDashboardGerencial) ||
      Boolean(u.permissoes?.acessarCadastros),
  },
  {
    id: 'cadastros',
    requiredModule: 'core_pdv',
    label: 'Cadastros & Acessos',
    shortLabel: 'Cadastros',
    subtitle: 'Produtos, clientes, equipe, usuários e configurações operacionais',
    descricao: 'Produtos, clientes, usuários e cadastros da empresa',
    group: 'config',
    icon: FolderKanban,
    color: 'text-blue-400',
    canUserAccess: (u, isSuper) =>
      isSuper ||
      u.perfil === 'ADMIN' ||
      Boolean(u.permissoes?.acessarCadastros) ||
      Boolean(u.permissoes?.gerenciarUsuarios),
  },
  {
    id: 'plano',
    requiredModule: 'core_pdv',
    label: 'Meu Plano & Módulos',
    shortLabel: 'Meu Plano',
    subtitle: 'Assinatura, quotas de uso, testes grátis e contratação de módulos',
    descricao: 'Consumo do plano, módulos contratados e upgrades',
    group: 'config',
    icon: Sparkles,
    color: 'text-amber-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || u.perfil === 'GERENTE',
  },
  {
    id: 'entregador',
    requiredModule: 'app_entregador_gps',
    label: 'Modo Entregador',
    shortLabel: 'Entregador',
    subtitle: 'Interface mobile otimizada para campo e entregas offline',
    descricao: 'Aplicativo móvel de entregas offline-first',
    group: 'campo',
    icon: Smartphone,
    color: 'text-amber-400',
    badgeType: 'campo',
    canUserAccess: (u, isSuper) =>
      isSuper ||
      u.perfil === 'ADMIN' ||
      u.perfil === 'ENTREGADOR' ||
      Boolean(u.entregadorIdVinculado),
  },
];

export const MODULE_TABS_BY_ID: Record<MainTab, ModuleTabDefinition> = MODULE_TABS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<MainTab, ModuleTabDefinition>
);

export const MODULE_GROUPS: Array<{ key: ModuleMenuGroup; title: string }> = [
  { key: 'operacional', title: 'Operação' },
  { key: 'estoque', title: 'Estoque' },
  { key: 'gestao', title: 'Gestão' },
  { key: 'config', title: 'Configurações' },
  { key: 'campo', title: 'Campo' },
];

export function isTabAllowed(
  tab: MainTab,
  usuario: Usuario | null,
  empresa: Empresa | null,
  isSuperAdmin: boolean
): boolean {
  if (!usuario) return false;
  const def = MODULE_TABS_BY_ID[tab];
  if (!def) return false;
  if (!empresaPossuiModulo(empresa, def.requiredModule)) {
    return false;
  }
  return def.canUserAccess(usuario, isSuperAdmin || usuario.perfil === 'SUPER_ADMIN');
}

export function getFirstAllowedTab(
  usuario: Usuario | null,
  empresa: Empresa | null,
  isSuperAdmin: boolean
): MainTab {
  if (!usuario) return 'pdv';

  // Entregador puro vai direto para o modo entregador se habilitado
  if (
    (usuario.perfil === 'ENTREGADOR' || Boolean(usuario.entregadorIdVinculado)) &&
    isTabAllowed('entregador', usuario, empresa, isSuperAdmin)
  ) {
    return 'entregador';
  }

  const ordemPreferencia: MainTab[] = [
    'pdv',
    'despacho',
    'gerencia',
    'acerto',
    'estoque',
    'vasilhames',
    'producao',
    'jornadas',
    'cadastros',
    'plano',
    'entregador',
  ];

  for (const tab of ordemPreferencia) {
    if (isTabAllowed(tab, usuario, empresa, isSuperAdmin)) {
      return tab;
    }
  }

  return 'pdv';
}

export function parseTabFromUrl(): MainTab | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const queryTab = params.get('tab');
  if (queryTab === 'usuarios') return 'cadastros';
  if (queryTab && queryTab in MODULE_TABS_BY_ID) {
    return queryTab as MainTab;
  }
  const segment = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  if (segment === 'usuarios') return 'cadastros';
  if (segment && segment in MODULE_TABS_BY_ID) {
    return segment as MainTab;
  }
  return null;
}
