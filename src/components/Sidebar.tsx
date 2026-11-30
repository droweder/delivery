import React from 'react';
import {
  ChevronRight,
  X,
  LogOut,
  Crown,
  PinOff,
} from 'lucide-react';
import { MainTab, Usuario } from '../types';
import { MODULE_GROUPS, MODULE_TABS, ModuleMenuGroup } from '../config/moduleRegistry';
import { useModules } from '../contexts/TenantContext';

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

  const isPinned = !collapsedProp;
  const isExpanded = mobileOpen || isPinned;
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
      permitido,
    };
  });

  const itensFiltrados = menuItems.filter((i) => i.permitido);

  const grupos = MODULE_GROUPS;

  const handleSelectTab = (tab: MainTab) => {
    setActiveTab(tab);
    setMobileOpen(false);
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
          <button
            type="button"
            onClick={() => collapsed && setCollapsedProp(false)}
            title={collapsed ? 'Abrir menu' : 'MoveDelivery'}
            className="h-10 w-10 rounded-xl bg-slate-800/90 border border-white/15 flex items-center justify-center overflow-hidden p-1 shrink-0 cursor-pointer"
          >
            <img
              src="https://phofwpyxbeulodrzfdjq.supabase.co/storage/v1/object/public/imagens_app/movedelivery_logo.png"
              alt="MoveDelivery"
              className="w-full h-full object-contain"
            />
          </button>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] font-extrabold text-white truncate leading-tight" title={empresaNome}>
                  {empresaNome}
                </p>
              </div>
              <span className="inline-block text-[11px] font-medium text-slate-300 leading-tight">
                {usuarioLogado?.nome || 'Caixa'}
              </span>
            </div>
          )}
        </div>

        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsedProp(true)}
            title="Recolher menu"
            className="hidden lg:flex p-1.5 rounded-lg border border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/10 transition-all cursor-pointer shrink-0"
          >
            <PinOff className="w-3.5 h-3.5" />
          </button>
        )}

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

      {/* Navigation Links Grouped */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        {grupos.map((grupo) => {
          const itensDoGrupo = itensFiltrados.filter((i) => i.group === grupo.key);
          if (itensDoGrupo.length === 0) return null;

          return (
            <div key={grupo.key} className="space-y-1">
              {!collapsed && (
                <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400/80 flex items-center justify-between">
                  <span>{grupo.title}</span>
                </div>
              )}

              <div className="space-y-1">
                {itensDoGrupo.map((item) => {
                  const isActive = activeTab === item.id;
                  const Icon = item.icon;

                  return (
                    <button
                      key={item.id}
                      onClick={() => handleSelectTab(item.id)}
                      title={collapsed ? `${item.label}${item.badge ? ` (${item.badge})` : ''}` : item.descricao}
                      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all relative group cursor-pointer ${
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
                        {/* Badge dot if collapsed */}
                        {collapsed && item.badge !== undefined && item.badge > 0 && (
                          <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                        )}
                      </div>

                      {!collapsed && (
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
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Controls & User Profile */}
      <div className="p-3 border-t border-white/10 bg-black/25 backdrop-blur-md shrink-0 space-y-2">
        {/* User Badge */}
        {usuarioLogado && (
          <div className={`${!collapsed ? 'pt-2 border-t border-white/10' : ''} flex items-center justify-between gap-2`}>
            <div className="flex items-center gap-2 min-w-0">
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
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (Sticky quando fixada, Overlay quando desafixada para evitar layout shift) */}
      <aside
        className={`hidden lg:block top-0 h-screen shrink-0 z-40 ${
          isPinned ? 'sticky w-64' : 'sticky w-16'
        }`}
      >
        {navContent}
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
