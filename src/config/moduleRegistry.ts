import React from 'react';
import {
  BadgePercent,
  Boxes,
  Briefcase,
  Car,
  ClipboardList,
  DollarSign,
  Factory,
  FileSpreadsheet,
  Layers,
  MapPin,
  Package,
  ShieldCheck,
  Tags,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { Empresa, MainTab, ModuloSistema, Usuario } from '../types';
import { empresaPossuiModulo } from './modulesCatalog';

export type ModuleMenuGroup =
  | 'vendas'
  | 'logistica'
  | 'producao_estoque'
  | 'financeiro'
  | 'catalogo'
  | 'clientes_bairros'
  | 'equipe_frota'
  | 'gestao';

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
  hiddenInMenu?: boolean;
  canUserAccess: (usuario: Usuario, isSuperAdmin: boolean) => boolean;
}

function acessoCadastro(u: Usuario, isSuper: boolean) {
  return (
    isSuper ||
    u.perfil === 'ADMIN' ||
    Boolean(u.permissoes?.acessarCadastros) ||
    Boolean(u.permissoes?.gerenciarUsuarios)
  );
}

function acessoUsuarios(u: Usuario, isSuper: boolean) {
  return isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.gerenciarUsuarios);
}

export const MODULE_TABS: ModuleTabDefinition[] = [
  {
    id: 'pdv',
    requiredModule: 'core_pdv',
    label: 'PDV / Atendimento',
    shortLabel: 'PDV',
    subtitle: 'Emissão rápida de vendas e atendimento ao cliente',
    descricao: 'Emissão rápida de vendas e atendimento ao cliente',
    group: 'vendas',
    icon: ShoppingBag,
    color: 'text-amber-400',
    badgeType: 'pendentes',
    badgeClass: 'bg-amber-400 text-slate-950 font-black',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.emitirPedidos),
  },
  {
    id: 'pedidos',
    requiredModule: 'core_pdv',
    label: 'Pedidos',
    shortLabel: 'Pedidos',
    subtitle: 'Consulta, correção e cancelamento dos pedidos',
    descricao: 'Lista completa de pedidos, com edição e cancelamento',
    group: 'vendas',
    icon: ClipboardList,
    color: 'text-blue-400',
    canUserAccess: (u, isSuper) =>
      isSuper ||
      u.perfil === 'ADMIN' ||
      u.perfil === 'GERENTE' ||
      Boolean(u.permissoes?.emitirPedidos || u.permissoes?.editarPedidos || u.permissoes?.cancelarPedidos),
  },
  {
    id: 'analise_vendas',
    requiredModule: 'acerto_financeiro',
    label: 'Análise de Vendas',
    shortLabel: 'Análise',
    subtitle: 'Produtos, horários de pico e rendimento do período',
    descricao: 'Análise de produtos vendidos, horários e receita',
    group: 'vendas',
    icon: FileSpreadsheet,
    color: 'text-emerald-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.verDashboardGerencial),
  },
  {
    id: 'producao',
    requiredModule: 'producao',
    label: 'Ordens de Produção',
    shortLabel: 'Produção',
    subtitle: 'Ordens de produção, preparo e consumo de insumos',
    descricao: 'Ordens de produção, receitas e fichas técnicas',
    group: 'producao_estoque',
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
    label: 'Despacho & Rotas',
    shortLabel: 'Despacho',
    subtitle: 'Controle de entregadores e despacho em tempo real',
    descricao: 'Despacho Kanban e rastreamento de entregas',
    group: 'logistica',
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
    label: 'Acerto & Jornadas',
    shortLabel: 'Acerto',
    subtitle: 'Acerto de entregadores, jornadas de frota e histórico',
    descricao: 'Conferência de caixa dos entregadores e jornadas de frota',
    group: 'logistica',
    icon: DollarSign,
    color: 'text-emerald-400',
    badgeType: 'entregues',
    badgeClass: 'bg-emerald-400 text-slate-950 font-black',
    canUserAccess: (u, isSuper) =>
      isSuper ||
      u.perfil === 'ADMIN' ||
      Boolean(u.permissoes?.realizarAcertoCaixa || u.permissoes?.gerenciarJornadas),
  },
  {
    id: 'contas_pagar',
    requiredModule: 'acerto_financeiro',
    label: 'Contas a Pagar',
    shortLabel: 'A Pagar',
    subtitle: 'Lançamentos, vencimentos e baixa de despesas e fornecedores',
    descricao: 'Gestão de títulos e despesas a pagar',
    group: 'financeiro',
    icon: FileSpreadsheet,
    color: 'text-rose-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.gerenciarContasPagar),
  },
  {
    id: 'contas_receber',
    requiredModule: 'acerto_financeiro',
    label: 'Contas a Receber / Fiado',
    shortLabel: 'A Receber',
    subtitle: 'Régua de cobrança, aging de dívidas e baixa de fiado',
    descricao: 'Cobrança e recebimento de clientes no fiado',
    group: 'financeiro',
    icon: Users,
    color: 'text-amber-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.gerenciarContasReceber),
  },
  {
    id: 'ger_dre',
    requiredModule: 'acerto_financeiro',
    label: 'DRE & Fechamento',
    shortLabel: 'DRE',
    subtitle: 'Demonstrativo de resultados e conciliação do período',
    descricao: 'DRE e conciliação financeira',
    group: 'financeiro',
    icon: DollarSign,
    color: 'text-emerald-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.verDreFinanceiro),
  },
  {
    id: 'estoque',
    requiredModule: 'estoque',
    label: 'Estoque',
    shortLabel: 'Estoque',
    subtitle: 'Saldos físicos, matérias-primas e histórico de movimentações',
    descricao: 'Saldos de produtos, matérias-primas e movimentos',
    group: 'producao_estoque',
    icon: Boxes,
    color: 'text-amber-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.ajustarEstoque),
  },
  {
    id: 'vasilhames',
    requiredModule: 'vasilhames',
    label: 'Vasilhames & Cascos',
    shortLabel: 'Vasilhames',
    subtitle: 'Gestão de retornáveis, botijões P13, galões 20L e comodatos',
    descricao: 'Balanço de botijões P13, P45, galões 20L e cascos',
    group: 'producao_estoque',
    icon: Layers,
    color: 'text-indigo-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.ajustarEstoque),
  },
  {
    id: 'gerencia',
    requiredModule: 'acerto_financeiro',
    label: 'Indicadores',
    shortLabel: 'Indicadores',
    subtitle: 'Faturamento, volume e meios de pagamento do período',
    descricao: 'Indicadores de vendas e operação',
    group: 'gestao',
    icon: TrendingUp,
    color: 'text-purple-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.verDashboardGerencial),
  },
  {
    id: 'ger_produtividade',
    requiredModule: 'delivery_rotas',
    label: 'Produtividade',
    shortLabel: 'Produtividade',
    subtitle: 'Entregas, dinheiro e cascos por entregador',
    descricao: 'Produtividade da equipe de rua',
    group: 'gestao',
    icon: Truck,
    color: 'text-sky-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.verDashboardGerencial),
  },
  {
    id: 'cad_produtos',
    requiredModule: 'core_pdv',
    label: 'Produtos',
    shortLabel: 'Produtos',
    subtitle: 'Catálogo, preços, saldo e ficha técnica',
    descricao: 'Cadastro de produtos e insumos',
    group: 'catalogo',
    icon: Package,
    color: 'text-amber-400',
    canUserAccess: acessoCadastro,
  },
  {
    id: 'cad_tabelas',
    requiredModule: 'core_pdv',
    label: 'Tabelas de Preço',
    shortLabel: 'Tabelas',
    subtitle: 'Delivery, balcão e atacado',
    descricao: 'Preços por tabela comercial',
    group: 'catalogo',
    icon: Tags,
    color: 'text-amber-300',
    canUserAccess: (u, isSuper) => isSuper || u.perfil === 'ADMIN',
  },
  {
    id: 'cad_clientes',
    requiredModule: 'core_pdv',
    label: 'Clientes',
    shortLabel: 'Clientes',
    subtitle: 'Cadastro, endereço, cashback e último pedido',
    descricao: 'Cadastro de clientes',
    group: 'clientes_bairros',
    icon: Users,
    color: 'text-blue-400',
    canUserAccess: acessoCadastro,
  },
  {
    id: 'cad_colaboradores',
    requiredModule: 'core_pdv',
    label: 'Equipe',
    shortLabel: 'Equipe',
    subtitle: 'Colaboradores, usuários e cargos',
    descricao: 'Colaboradores, usuários e cargos',
    group: 'equipe_frota',
    icon: UserCheck,
    color: 'text-cyan-400',
    canUserAccess: acessoCadastro,
  },
  {
    id: 'cad_usuarios',
    requiredModule: 'core_pdv',
    label: 'Usuários',
    shortLabel: 'Usuários',
    subtitle: 'Acessos, senha e permissões',
    descricao: 'Usuários e permissões',
    group: 'equipe_frota',
    hiddenInMenu: true,
    icon: ShieldCheck,
    color: 'text-indigo-400',
    canUserAccess: acessoUsuarios,
  },
  {
    id: 'cad_cargos',
    requiredModule: 'core_pdv',
    label: 'Cargos',
    shortLabel: 'Cargos',
    subtitle: 'Funções, setor e ocupação',
    descricao: 'Cargos e ocupação',
    group: 'equipe_frota',
    hiddenInMenu: true,
    icon: Briefcase,
    color: 'text-slate-300',
    canUserAccess: acessoUsuarios,
  },
  {
    id: 'cad_veiculos',
    requiredModule: 'frota_jornadas',
    label: 'Veículos',
    shortLabel: 'Veículos',
    subtitle: 'Frota, placa, odômetro e revisão',
    descricao: 'Cadastro da frota',
    group: 'equipe_frota',
    icon: Car,
    color: 'text-orange-400',
    canUserAccess: acessoCadastro,
  },
  {
    id: 'cad_bairros',
    requiredModule: 'delivery_rotas',
    label: 'Bairros & Taxas',
    shortLabel: 'Bairros',
    subtitle: 'Regiões atendidas, prazo e taxa de entrega',
    descricao: 'Bairros e taxas de entrega',
    group: 'clientes_bairros',
    icon: MapPin,
    color: 'text-rose-400',
    canUserAccess: acessoCadastro,
  },
  {
    id: 'config_regras',
    requiredModule: 'core_pdv',
    label: 'Regras de Negócio',
    shortLabel: 'Regras',
    subtitle: 'Operação, canais de venda, promoções, cupons e limites',
    descricao: 'Regras operacionais e comerciais da empresa',
    group: 'gestao',
    icon: BadgePercent,
    color: 'text-rose-400',
    canUserAccess: (u, isSuper) =>
      isSuper || u.perfil === 'ADMIN' || Boolean(u.permissoes?.configurarRegrasNegocio),
  },
  {
    id: 'plano',
    requiredModule: 'core_pdv',
    label: 'Meu Plano & Módulos',
    shortLabel: 'Meu Plano',
    subtitle: 'Assinatura, quotas de uso, testes grátis e contratação de módulos',
    descricao: 'Consumo do plano, módulos contratados e upgrades',
    group: 'gestao',
    icon: Sparkles,
    color: 'text-amber-400',
    canUserAccess: (u, isSuper) => isSuper || u.perfil === 'ADMIN',
  },
  {
    id: 'entregador',
    requiredModule: 'app_entregador_gps',
    label: 'Modo Entregador',
    shortLabel: 'Entregador',
    subtitle: 'Interface mobile otimizada para campo e entregas offline',
    descricao: 'Aplicativo móvel de entregas offline-first',
    group: 'logistica',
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
  { key: 'vendas', title: 'Vendas' },
  { key: 'logistica', title: 'Logística' },
  { key: 'producao_estoque', title: 'Produção & Estoque' },
  { key: 'financeiro', title: 'Financeiro' },
  { key: 'catalogo', title: 'Catálogo' },
  { key: 'clientes_bairros', title: 'Clientes & Bairros' },
  { key: 'equipe_frota', title: 'Equipe & Frota' },
  { key: 'gestao', title: 'Gestão & Sistema' },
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
    'pedidos',
    'analise_vendas',
    'despacho',
    'acerto',
    'contas_pagar',
    'contas_receber',
    'ger_dre',
    'gerencia',
    'ger_produtividade',
    'estoque',
    'vasilhames',
    'producao',
    'cad_produtos',
    'cad_tabelas',
    'cad_clientes',
    'cad_colaboradores',
    'cad_usuarios',
    'cad_cargos',
    'cad_veiculos',
    'cad_bairros',
    'config_regras',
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

export const RESERVED_APP_SEGMENTS = new Set([
  'api',
  'rastreio',
  'loja',
  'login',
  'assets',
  'sw.js',
  'manifest.json',
  'favicon.ico',
]);

const TAB_URL_ALIASES: Record<string, MainTab> = {
  usuarios: 'cad_usuarios',
  cadastros: 'cad_produtos',
  cad_regras: 'config_regras',
  jornadas: 'acerto',
  caixa_balcao: 'pdv',
};

function resolveTabFromSegmentOrQuery(value: string | null): MainTab | null {
  if (!value) return null;
  if (Object.prototype.hasOwnProperty.call(TAB_URL_ALIASES, value)) {
    return TAB_URL_ALIASES[value];
  }
  if (Object.prototype.hasOwnProperty.call(MODULE_TABS_BY_ID, value)) {
    return value as MainTab;
  }
  return null;
}

export function isPublicAppUrl(pathname?: string, search?: string): boolean {
  const effectivePathname =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  const effectiveSearch =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');

  const params = new URLSearchParams(effectiveSearch);
  if (params.get('loja') || params.get('rastreio')) return true;

  const parts = effectivePathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts[0] === 'loja' && parts[1]) return true;
  if (parts[0] === 'rastreio' && parts[1]) return true;
  if (parts.length === 1) {
    const seg = parts[0];
    const hasKnownTabQuery = Boolean(resolveTabFromSegmentOrQuery(params.get('tab')));
    const hasKnownTabPath = Boolean(resolveTabFromSegmentOrQuery(seg));
    if (!RESERVED_APP_SEGMENTS.has(seg.toLowerCase()) && !hasKnownTabPath && !hasKnownTabQuery) {
      return true;
    }
  }
  return false;
}

export function parseTabFromUrl(): MainTab | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const fromQuery = resolveTabFromSegmentOrQuery(params.get('tab'));
  if (fromQuery) return fromQuery;
  const segment = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  return resolveTabFromSegmentOrQuery(segment || null);
}
