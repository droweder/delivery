import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  X,
  LogOut,
  Crown,
  KeyRound,
  UserCheck,
  Loader2,
  ShoppingBag,
  Truck,
  Boxes,
  Wallet,
  Package,
  MapPinned,
  Users,
  SlidersHorizontal,
} from 'lucide-react';
import { MainTab, Usuario } from '../types';
import { MODULE_GROUPS, MODULE_TABS, MODULE_TABS_BY_ID, ModuleMenuGroup } from '../config/moduleRegistry';
import { useModules } from '../contexts/TenantContext';
import { useFeedback } from './FeedbackSystem';

interface SidebarProps {
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  pedidosPendentesCount: number;
  pedidosEmRotaCount: number;
  pedidosEntreguesCount: number;
  pedidosDevolvidosCount?: number;
  usuarioLogado?: Usuario;
  empresaNome?: string;
  isSuperAdmin?: boolean;
  onVoltarSuperAdmin?: () => void;
  onLogout?: () => void;
  onRefreshAll: () => void;
  offlineMode: boolean;
  toggleOfflineSimulation: () => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

interface MenuItem {
  id: MainTab;
  label: string;
  shortLabel: string;
  badge?: number;
  badgeClass?: string;
  icon: React.ComponentType<any>;
  group: ModuleMenuGroup;
  permitido: boolean;
  descricao?: string;
}

const GROUP_STYLE_MAP: Record<
  ModuleMenuGroup,
  { icon: React.ComponentType<{ className?: string }>; badgeClass: string }
> = {
  vendas: {
    icon: ShoppingBag,
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  logistica: {
    icon: Truck,
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  producao_estoque: {
    icon: Boxes,
    badgeClass: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  },
  financeiro: {
    icon: Wallet,
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  },
  catalogo: {
    icon: Package,
    badgeClass: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
  },
  clientes_bairros: {
    icon: MapPinned,
    badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  },
  equipe_frota: {
    icon: Users,
    badgeClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
  },
  gestao: {
    icon: SlidersHorizontal,
    badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  },
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  pedidosPendentesCount,
  pedidosEmRotaCount,
  pedidosEntreguesCount,
  usuarioLogado,
  empresaNome = 'Disk Entrega & Conveniência',
  isSuperAdmin = false,
  onVoltarSuperAdmin,
  onLogout,
  onRefreshAll,
  offlineMode,
  toggleOfflineSimulation,
  collapsed: collapsedProp,
  setCollapsed: setCollapsedProp,
  mobileOpen,
  setMobileOpen,
}) => {
  const { hasModule } = useModules();
  const { toast } = useFeedback();
  const [modalPinAberto, setModalPinAberto] = useState(false);
  const [pinOperador, setPinOperador] = useState('');
  const [autenticandoPin, setAutenticandoPin] = useState(false);
  const [erroPin, setErroPin] = useState<string | null>(null);

  const grupoDaAbaAtiva = (tab: MainTab): ModuleMenuGroup => {
    if (tab === 'cad_usuarios' || tab === 'cad_cargos') return 'equipe_frota';
    return MODULE_TABS_BY_ID[tab]?.group || 'vendas';
  };
  const [grupoAberto, setGrupoAberto] = useState<ModuleMenuGroup | null>(() => grupoDaAbaAtiva(activeTab));
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const collapseTimerRef = useRef<number | null>(null);

  const limparTimerRecolhimento = () => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => limparTimerRecolhimento();
  }, []);

  useEffect(() => {
    setGrupoAberto(grupoDaAbaAtiva(activeTab));
  }, [activeTab]);

  const handleMouseEnterSidebar = () => {
    limparTimerRecolhimento();
    setHoverExpanded(true);
    setCollapsedProp(false);
  };

  const handleMouseLeaveSidebar = () => {
    limparTimerRecolhimento();
    collapseTimerRef.current = window.setTimeout(() => {
      setHoverExpanded(false);
      setCollapsedProp(true);
    }, 300);
  };

  const isExpanded = mobileOpen || hoverExpanded;
  const collapsed = !isExpanded;

  const menuItems: MenuItem[] = MODULE_TABS.map((def) => {
    const badge =
      def.badgeType === 'pendentes'
        ? pedidosPendentesCount
        : def.badgeType === 'emRota'
        ? pedidosEmRotaCount
        : def.badgeType === 'entregues'
        ? pedidosEntreguesCount
        : undefined;

    const permitido =
      Boolean(usuarioLogado) &&
      hasModule(def.requiredModule) &&
      def.canUserAccess(usuarioLogado!, isSuperAdmin);

    return {
      id: def.id,
      label: def.label,
      shortLabel: def.shortLabel,
      badge,
      badgeClass: def.badgeClass,
      icon: def.icon,
      group: def.group,
      descricao: def.descricao,
      permitido: permitido && !def.hiddenInMenu,
    };
  });

  const itensFiltrados = menuItems.filter((i) => i.permitido);

  const grupos = MODULE_GROUPS;

  const handleSelectTab = (tab: MainTab) => {
    setActiveTab(tab);
    setMobileOpen(false);
  };

  const menuAtivo = (id: MainTab) => {
    if (id === 'cad_colaboradores') {
      return activeTab === 'cad_colaboradores' || activeTab === 'cad_usuarios' || activeTab === 'cad_cargos';
    }
    return activeTab === id;
  };

  const abrirTrocaOperador = () => {
    setPinOperador('');
    setErroPin(null);
    setModalPinAberto(true);
    setMobileOpen(false);
  };

  const handleTrocarOperadorPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const pinLimpo = pinOperador.trim();
    if (!pinLimpo) {
      setErroPin('Informe o PIN do operador.');
      return;
    }

    setAutenticandoPin(true);
    setErroPin(null);
    try {
      const res = await fetch('/api/usuarios/login-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinLimpo }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'PIN inválido ou operador inativo.');
      }

      if (data.token) localStorage.setItem('delivery_auth_token', data.token);
      if (data.usuario) localStorage.setItem('delivery_auth_user', JSON.stringify(data.usuario));

      setModalPinAberto(false);
      setPinOperador('');
      toast.sucesso(`Operador alternado para ${data.usuario?.nome || 'novo usuário'}!`);
      window.setTimeout(() => window.location.reload(), 350);
    } catch (err: any) {
      setErroPin(err?.message || 'Não foi possível validar o PIN.');
    } finally {
      setAutenticandoPin(false);
    }
  };

  const navContent = (
    <div className="flex flex-col h-full glass-sidebar text-slate-100 select-none relative overflow-hidden">
      {/* Brilho sutil superior de vidro */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/[0.06] to-transparent" />

      {/* Sidebar Header / Logo */}
      <div
        className={`relative h-14 border-b border-white/10 shrink-0 bg-white/[0.03] backdrop-blur-md flex items-center transition-all ${
          collapsed ? 'justify-center px-2' : 'justify-between px-3 sm:px-3.5 gap-2'
        }`}
      >
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-2.5 min-w-0 flex-1'}`}>
          <div className="relative h-10 w-10 rounded-xl bg-slate-800/90 border border-white/15 flex items-center justify-center overflow-hidden p-1 shrink-0">
            <img
              src="https://phofwpyxbeulodrzfdjq.supabase.co/storage/v1/object/public/imagens_app/movedelivery_logo.png"
              alt="MoveDelivery"
              className="w-full h-full object-contain"
            />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold text-white truncate leading-tight" title={empresaNome}>
                {empresaNome}
              </p>
            </div>
          )}
        </div>

        {/* Close Mobile Overlay Button */}
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Super Admin Switcher (If Super Admin) */}
      {isSuperAdmin && onVoltarSuperAdmin && (
        <div className={collapsed ? 'px-2 pt-3' : 'px-3 pt-3'}>
          <button
            type="button"
            onClick={onVoltarSuperAdmin}
            title="Voltar ao painel do super admin"
            className="w-full flex items-center justify-between p-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Painel Super Admin</span>}
            </div>
            {!collapsed && <ChevronRight className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      )}

      {/* Navigation Links Grouped (Acordeão com Ícones por Grupo) */}
      <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        {grupos.map((grupo) => {
          const itensDoGrupo = itensFiltrados.filter((i) => i.group === grupo.key);
          if (itensDoGrupo.length === 0) return null;

          const temItemAtivo = itensDoGrupo.some((i) => menuAtivo(i.id));
          const aberto = !collapsed && grupoAberto === grupo.key;
          const badgeGrupo = itensDoGrupo.reduce((acc, i) => acc + (i.badge || 0), 0);
          const groupStyle = GROUP_STYLE_MAP[grupo.key];
          const GroupIcon = groupStyle.icon;

          if (collapsed) {
            return (
              <button
                key={grupo.key}
                type="button"
                onClick={() => {
                  setGrupoAberto(grupo.key);
                  handleMouseEnterSidebar();
                }}
                title={`${grupo.title} (${itensDoGrupo.length})`}
                className={`relative w-full h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer group ${
                  temItemAtivo
                    ? 'glass-pill-active text-white'
                    : 'bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-slate-300 hover:text-white'
                }`}
              >
                {temItemAtivo && (
                  <div className="absolute left-0 top-2 bottom-2 w-1 bg-amber-400 rounded-r-full shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
                )}
                <div
                  className={`p-1.5 rounded-lg border transition-transform group-hover:scale-110 ${
                    temItemAtivo ? 'bg-white/15 text-white border-white/20' : groupStyle.badgeClass
                  }`}
                >
                  <GroupIcon className="w-4 h-4" />
                </div>
                {badgeGrupo > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center leading-none shadow-xs">
                    {badgeGrupo > 99 ? '99+' : badgeGrupo}
                  </span>
                )}
              </button>
            );
          }

          return (
            <div key={grupo.key} className="space-y-0.5">
              <button
                type="button"
                onClick={() => setGrupoAberto((prev) => (prev === grupo.key ? null : grupo.key))}
                aria-expanded={aberto}
                className={`w-full px-2 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wider flex items-center justify-between transition-all cursor-pointer ${
                  aberto
                    ? 'bg-white/[0.08] text-white border border-white/10'
                    : temItemAtivo
                    ? 'bg-amber-400/15 text-amber-300 border border-amber-400/25'
                    : 'text-slate-300 hover:bg-white/[0.06] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className={`p-1 rounded-lg border shrink-0 ${groupStyle.badgeClass}`}>
                    <GroupIcon className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">{grupo.title}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {!aberto && badgeGrupo > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-400 text-slate-950">
                      {badgeGrupo}
                    </span>
                  )}
                  <span className="text-[10px] font-bold text-slate-400">{itensDoGrupo.length}</span>
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      aberto ? 'rotate-90 text-amber-400' : 'text-slate-400'
                    }`}
                  />
                </span>
              </button>

              {aberto && (
                <div className="pl-2 pt-0.5 pb-1 space-y-0.5">
                  {itensDoGrupo.map((item) => {
                    const isActive = menuAtivo(item.id);
                    const Icon = item.icon;

                    return (
                      <button
                        key={item.id}
                        onClick={() => handleSelectTab(item.id)}
                        title={item.descricao}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all relative group cursor-pointer ${
                          isActive
                            ? 'glass-pill-active text-white font-bold'
                            : 'text-slate-300 hover:bg-white/[0.08] hover:text-white border border-transparent hover:border-white/10'
                        }`}
                      >
                        {/* Active indicator bar */}
                        {isActive && (
                          <div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-amber-400 rounded-r-full shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
                        )}

                        <div className="relative shrink-0 flex items-center justify-center">
                          <Icon
                            className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                              isActive ? 'text-white' : 'text-slate-400 group-hover:text-blue-300'
                            }`}
                          />
                        </div>

                        <div className="flex-1 flex items-center justify-between min-w-0 text-left">
                          <span className="truncate">{item.label}</span>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span
                              className={`ml-2 px-1.5 py-0.2 rounded-full text-[10px] font-black shrink-0 ${
                                item.badgeClass || 'bg-slate-800 text-slate-200'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Controls & User Profile */}
      <div className={`${collapsed ? 'p-2' : 'p-3'} border-t border-white/10 bg-black/25 backdrop-blur-md shrink-0`}>
        {/* User Badge */}
        {usuarioLogado && (
          <div className={`flex ${collapsed ? 'flex-col items-center gap-2' : 'items-center justify-between gap-2'}`}>
            <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-2 min-w-0'}`}>
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black text-white shrink-0 shadow-sm ring-1 ring-white/15 ${
                  usuarioLogado.perfil === 'SUPER_ADMIN'
                    ? 'bg-amber-500 text-slate-950'
                    : usuarioLogado.perfil === 'ADMIN'
                    ? 'bg-purple-600'
                    : usuarioLogado.perfil === 'GERENTE'
                    ? 'bg-blue-600'
                    : usuarioLogado.perfil === 'ENTREGADOR'
                    ? 'bg-amber-600'
                    : 'bg-emerald-600'
                }`}
              >
                {usuarioLogado.perfil === 'SUPER_ADMIN' ? '👑' : usuarioLogado.nome[0]}
              </div>

              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate leading-tight">
                    {usuarioLogado.nome}
                  </p>
                  <span className="text-[9px] text-slate-400 font-semibold uppercase">
                    {usuarioLogado.perfil === 'SUPER_ADMIN'
                      ? 'Super Admin'
                      : usuarioLogado.perfil === 'ATENDENTE_PDV'
                      ? 'PDV'
                      : usuarioLogado.perfil}
                  </span>
                </div>
              )}
            </div>

            <div className={`flex ${collapsed ? 'flex-col items-center gap-1' : 'items-center gap-1'} shrink-0`}>
              <button
                type="button"
                onClick={abrirTrocaOperador}
                title="Trocar operador"
                className="p-1.5 rounded-xl text-slate-300 hover:text-amber-300 hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
              </button>
              {onLogout && (
                <button
                  onClick={onLogout}
                  title="Sair do sistema"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition-colors shrink-0 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {modalPinAberto && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xs w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Troca rápida por PIN</h3>
                  <p className="text-[11px] text-slate-400">Alternar o operador deste terminal</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalPinAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {erroPin && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs font-semibold">
                {erroPin}
              </div>
            )}

            <form onSubmit={handleTrocarOperadorPin} className="space-y-3">
              <label className="block text-xs font-bold text-slate-300">PIN de acesso do operador</label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                maxLength={10}
                value={pinOperador}
                onChange={(e) => setPinOperador(e.target.value.replace(/\D/g, ''))}
                placeholder="Digite o PIN"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-center font-mono text-base font-black tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalPinAberto(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={autenticandoPin}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {autenticandoPin ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  <span>{autenticandoPin ? 'Validando...' : 'Alternar'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Desktop Sidebar (Reserva w-16 fixa no fluxo e expande em overlay no hover para evitar layout shift) */}
      <aside className="hidden lg:block sticky top-0 h-screen w-16 shrink-0 z-40">
        <div
          onMouseEnter={handleMouseEnterSidebar}
          onMouseLeave={handleMouseLeaveSidebar}
          className={`h-full transition-[width] duration-200 ${
            hoverExpanded
              ? 'absolute left-0 top-0 bottom-0 w-64 shadow-[12px_0_32px_rgba(0,0,0,0.45)]'
              : 'w-16'
          }`}
        >
          {navContent}
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileOpen(false)}
          />

          {/* Drawer content */}
          <div className="relative w-72 max-w-[80vw] h-full z-10 animate-in slide-in-from-left duration-200">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};
