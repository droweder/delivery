import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIsTabActive } from '../contexts/ActiveTabContext.tsx';

interface TopBarActionsProps {
  children: React.ReactNode;
}

/**
 * Determina se o portal da TopBar deve ser renderizado no DOM.
 * Exige montagem no cliente e que a guia esteja ativa para evitar
 * sobreposicao de botoes/abas entre telas montadas simultaneamente.
 */
export function shouldRenderTopBarPortal(mounted: boolean, isTabActive: boolean): boolean {
  return mounted && isTabActive;
}

/**
 * TopBarActions monta elementos (botões de ação, filtros e busca)
 * diretamente no slot reservado da TopBar fixa superior.
 */
export const TopBarActions: React.FC<TopBarActionsProps> = ({ children }) => {
  const [mounted, setMounted] = useState(false);
  const isTabActive = useIsTabActive();

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  if (!shouldRenderTopBarPortal(mounted, isTabActive)) return null;

  const target = document.getElementById('topbar-actions-slot');
  if (!target) return <div className="acoes-da-tela">{children}</div>;

  return createPortal(<div className="acoes-da-tela">{children}</div>, target);
};

/**
 * TopBarTabs monta a barra de seleção de guias da tela ativa
 * na mesma faixa da TopBar, ao lado do título, na altura do PDV.
 */
export const TopBarTabs: React.FC<TopBarActionsProps> = ({ children }) => {
  const [mounted, setMounted] = useState(false);
  const isTabActive = useIsTabActive();

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  if (!shouldRenderTopBarPortal(mounted, isTabActive)) return null;

  const target = document.getElementById('topbar-tabs-slot');
  if (!target) return null;

  return createPortal(children, target);
};
