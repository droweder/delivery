import React, { useEffect, useState } from 'react';
import { Crown, Menu, ShoppingBag } from 'lucide-react';
import { MainTab } from '../types';
import { MODULE_TABS_BY_ID } from '../config/moduleRegistry';

interface TopBarProps {
  activeTab: MainTab;
  empresaNome?: string;
  operadorNome?: string;
  turnosNaRua?: number;
  onVoltarPainel?: () => void;
  setMobileSidebarOpen: (open: boolean) => void;
  pedidosPendentesCount: number;
  pedidosEmRotaCount: number;
  pedidosEntreguesCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  empresaNome = 'Disk Entrega & Conveniência',
  operadorNome,
  turnosNaRua = 0,
  onVoltarPainel,
  setMobileSidebarOpen,
  pedidosPendentesCount,
  pedidosEmRotaCount,
  pedidosEntreguesCount,
}) => {
  const getTabDetails = (tab: MainTab) => {
    const def = MODULE_TABS_BY_ID[tab];
    if (!def) {
      return {
        title: 'Sistema de Delivery',
        subtitle: empresaNome,
        icon: ShoppingBag,
        color: 'text-white',
        badge: null,
        badgeColor: '',
      };
    }

    let badge: string | null = null;
    let badgeColor = '';
    if (def.badgeType === 'pendentes' && pedidosPendentesCount > 0) {
      badge = `${pedidosPendentesCount} Pendentes`;
      badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    } else if (def.badgeType === 'emRota' && pedidosEmRotaCount > 0) {
      badge = `${pedidosEmRotaCount} Em Rota`;
      badgeColor = 'bg-sky-500/20 text-sky-300 border-sky-500/30';
    } else if (def.badgeType === 'entregues' && pedidosEntreguesCount > 0) {
      badge = `${pedidosEntreguesCount} Para Acerto`;
      badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
    } else if (def.badgeType === 'campo') {
      badge = 'Modo Campo';
      badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    }

    return {
      title: def.label,
      subtitle: def.subtitle,
      icon: def.icon,
      color: def.color,
      badge,
      badgeColor,
    };
  };

  const tabInfo = getTabDetails(activeTab);
  const TabIcon = tabInfo.icon;
  const [agora, setAgora] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setAgora(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const linhaCaixa = [
    operadorNome || 'Caixa',
    turnosNaRua > 0 ? `${turnosNaRua} turno${turnosNaRua > 1 ? 's' : ''} na rua` : 'sem turno na rua',
    hora,
  ].join(' · ');

  return (
    <header className="sticky top-0 z-30 glass-topbar text-white shadow-lg">
      <div className="w-full px-3 sm:px-4 lg:px-5 h-14 flex items-center justify-between gap-3">
        {/* Left Side: Mobile Menu Button + Current Active Module Title */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0 max-w-[260px]">
          {/* Toggle Mobile Menu Button */}
          <button
            onClick={() => setMobileSidebarOpen(true)}
            title="Abrir Menu Lateral"
            className="lg:hidden p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Active Module Header Badge */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-xl bg-slate-800 border border-slate-700/80 shadow-xs shrink-0">
              <TabIcon className={`w-4 h-4 ${tabInfo.color}`} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs sm:text-sm font-black tracking-tight text-white truncate">
                  {tabInfo.title}
                </h2>
                {tabInfo.badge && (
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${tabInfo.badgeColor}`}
                  >
                    {tabInfo.badge}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-slate-300 truncate">
                {linhaCaixa}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 justify-end min-w-0">
          {onVoltarPainel && (
            <button
              type="button"
              onClick={onVoltarPainel}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shrink-0 cursor-pointer"
              title="Voltar ao painel do super admin"
            >
              <Crown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Painel</span>
            </button>
          )}
          <div
            id="topbar-actions-slot"
            className="flex items-center gap-2 justify-end shrink-0 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          />
        </div>
      </div>
      <div
        id="topbar-tabs-slot"
        className="empty:hidden flex items-center gap-2 px-3 sm:px-4 lg:px-5 pb-2 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      />
    </header>
  );
};
