import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Empresa, MainTab, Usuario } from '../types';
import {
  MODULE_TABS_BY_ID,
  getFirstAllowedTab,
  isPublicAppUrl,
  isTabAllowed,
} from '../config/moduleRegistry';
import {
  MAX_OPEN_TABS,
  buildOpenTabsStorageKey,
  clearPersistedTabsState,
  closeOtherTabsState,
  closeTabState,
  normalizeTabId,
  openOrFocusTabState,
  readPersistedTabsState,
  resolveDisplayTab,
  resolveEquipeSubTab,
  sanitizeOpenTabsState,
  writePersistedTabsState,
  type OpenTabsState,
} from '../lib/openTabsEngine';

export interface UseOpenTabsParams {
  usuarioLogado: Usuario | null;
  empresaAtual: Empresa | null;
  isSuperAdmin: boolean;
  modoSuperAdminHub: boolean;
  initialUrlTab: MainTab | null;
  isPublicRoute?: boolean;
  onLimitReached: () => void;
}

export interface OpenOrFocusTabOptions {
  replaceHistory?: boolean;
  preserveEquipeSubTab?: boolean;
}

function isKnownModuleTab(tab: string): tab is MainTab {
  return Object.prototype.hasOwnProperty.call(MODULE_TABS_BY_ID, tab);
}

function getLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function syncBrowserHistory(displayTab: MainTab, replaceHistory = false): void {
  if (typeof window === 'undefined') return;
  const { pathname } = window.location;
  if (
    isPublicAppUrl() ||
    pathname.startsWith('/rastreio/') ||
    pathname.startsWith('/loja/')
  ) {
    return;
  }
  const targetPath = `/${displayTab}`;
  if (pathname === targetPath) return;

  if (replaceHistory) {
    window.history.replaceState({ tab: displayTab }, '', targetPath);
  } else {
    window.history.pushState({ tab: displayTab }, '', targetPath);
  }
}

function hydrateTabsState(
  storageKey: string | null,
  isEligible: (tab: MainTab) => boolean,
  fallbackTab: MainTab,
  preferredUrlTab: MainTab | null
): OpenTabsState {
  const persisted = storageKey ? readPersistedTabsState(getLocalStorage(), storageKey) : null;
  return sanitizeOpenTabsState(persisted, isEligible, fallbackTab, preferredUrlTab, MAX_OPEN_TABS);
}

export function useOpenTabs({
  usuarioLogado,
  empresaAtual,
  isSuperAdmin,
  modoSuperAdminHub,
  initialUrlTab,
  isPublicRoute = false,
  onLimitReached,
}: UseOpenTabsParams) {
  const effectiveSuperAdmin = Boolean(usuarioLogado && (isSuperAdmin || usuarioLogado.perfil === 'SUPER_ADMIN'));
  const canPersist = Boolean(usuarioLogado && !modoSuperAdminHub);
  const storageKey = useMemo(
    () => buildOpenTabsStorageKey(empresaAtual?.id, usuarioLogado?.id),
    [empresaAtual?.id, usuarioLogado?.id]
  );
  const scopeKey = `${storageKey}:${modoSuperAdminHub ? 'hub' : 'app'}`;

  const fallbackTab = useMemo(
    () => getFirstAllowedTab(usuarioLogado, empresaAtual, isSuperAdmin),
    [usuarioLogado, empresaAtual, isSuperAdmin]
  );

  const isStrictAllowed = useCallback(
    (tab: MainTab) =>
      Boolean(usuarioLogado) &&
      isKnownModuleTab(tab) &&
      isTabAllowed(tab, usuarioLogado, empresaAtual, isSuperAdmin),
    [usuarioLogado, empresaAtual, isSuperAdmin]
  );

  const canUserAccessTab = useCallback(
    (tab: MainTab) => {
      if (!usuarioLogado) return false;
      if (!isKnownModuleTab(tab)) return false;
      const def = MODULE_TABS_BY_ID[tab];
      return def.canUserAccess(usuarioLogado, effectiveSuperAdmin);
    },
    [usuarioLogado, effectiveSuperAdmin]
  );

  const [state, setState] = useState<OpenTabsState>(() =>
    hydrateTabsState(
      canPersist ? storageKey : null,
      isStrictAllowed,
      fallbackTab,
      canPersist ? initialUrlTab : null
    )
  );

  const stateRef = useRef<OpenTabsState>(state);
  const hydratedScopeRef = useRef<string>(scopeKey);
  const hasConsumedInitialUrlRef = useRef<boolean>(canPersist);
  const hasNormalizedInitialUrlRef = useRef<boolean>(false);
  const onLimitReachedRef = useRef(onLimitReached);
  const storageKeyRef = useRef(storageKey);
  const canPersistRef = useRef(canPersist);
  const fallbackTabRef = useRef(fallbackTab);
  const isPublicRouteRef = useRef(isPublicRoute);

  onLimitReachedRef.current = onLimitReached;
  storageKeyRef.current = storageKey;
  canPersistRef.current = canPersist;
  fallbackTabRef.current = fallbackTab;
  isPublicRouteRef.current = isPublicRoute;

  const applyState = useCallback(
    (
      nextState: OpenTabsState,
      options?: { syncHistory?: boolean; replaceHistory?: boolean; persist?: boolean }
    ) => {
      const prev = stateRef.current;
      stateRef.current = nextState;
      setState(nextState);

      if (options?.persist !== false && canPersistRef.current) {
        writePersistedTabsState(getLocalStorage(), storageKeyRef.current, nextState);
      }

      if (options?.syncHistory && !isPublicRouteRef.current) {
        const prevDisplayTab = resolveDisplayTab(prev.activeTab, prev.equipeSubTab);
        const nextDisplayTab = resolveDisplayTab(nextState.activeTab, nextState.equipeSubTab);
        if (prevDisplayTab !== nextDisplayTab || options.replaceHistory) {
          syncBrowserHistory(nextDisplayTab, Boolean(options.replaceHistory));
        }
      }
    },
    []
  );

  // Reidrata ao trocar usuario, empresa ou modoSuperAdminHub (exigindo isTabAllowed estrito)
  useEffect(() => {
    if (hydratedScopeRef.current === scopeKey) {
      if (!hasNormalizedInitialUrlRef.current && canPersist && !isPublicRoute) {
        hasNormalizedInitialUrlRef.current = true;
        syncBrowserHistory(
          resolveDisplayTab(stateRef.current.activeTab, stateRef.current.equipeSubTab),
          true
        );
      }
      return;
    }

    const preferredUrlTab = !hasConsumedInitialUrlRef.current && canPersist ? initialUrlTab : null;
    if (canPersist) {
      hasConsumedInitialUrlRef.current = true;
      if (!isPublicRoute) {
        hasNormalizedInitialUrlRef.current = true;
      }
    }
    hydratedScopeRef.current = scopeKey;

    const nextState = hydrateTabsState(
      canPersist ? storageKey : null,
      isStrictAllowed,
      fallbackTab,
      preferredUrlTab
    );
    applyState(nextState, {
      persist: canPersist,
      syncHistory: canPersist && !isPublicRoute,
      replaceHistory: canPersist && !isPublicRoute,
    });
  }, [
    scopeKey,
    canPersist,
    isPublicRoute,
    storageKey,
    isStrictAllowed,
    fallbackTab,
    initialUrlTab,
    applyState,
  ]);

  // Se permissoes RBAC do usuario ativo mudarem, remove guias sem acesso
  // (mantendo modulos bloqueados quando o usuario ainda tem RBAC, para exibir ModuleLockedCard)
  useEffect(() => {
    if (!usuarioLogado || modoSuperAdminHub) return;
    if (hydratedScopeRef.current !== scopeKey) return;

    const current = stateRef.current;
    const sanitized = sanitizeOpenTabsState(
      current,
      canUserAccessTab,
      fallbackTab,
      null,
      MAX_OPEN_TABS
    );
    const changed =
      sanitized.activeTab !== current.activeTab ||
      sanitized.equipeSubTab !== current.equipeSubTab ||
      sanitized.openTabs.length !== current.openTabs.length ||
      sanitized.openTabs.some((tab, index) => tab !== current.openTabs[index]);

    if (changed) {
      const displayChanged =
        resolveDisplayTab(sanitized.activeTab, sanitized.equipeSubTab) !==
        resolveDisplayTab(current.activeTab, current.equipeSubTab);
      applyState(sanitized, { syncHistory: displayChanged, replaceHistory: displayChanged });
    }
  }, [usuarioLogado, modoSuperAdminHub, scopeKey, canUserAccessTab, fallbackTab, applyState]);

  const openOrFocusTab = useCallback(
    (tab: MainTab, opts?: OpenOrFocusTabOptions): boolean => {
      if (!usuarioLogado) return false;
      if (!isKnownModuleTab(tab)) return false;

      const targetTab = canUserAccessTab(tab) ? tab : fallbackTabRef.current;
      const outcome = openOrFocusTabState(stateRef.current, targetTab, MAX_OPEN_TABS, {
        preserveEquipeSubTab: opts?.preserveEquipeSubTab,
      });

      if (outcome.limitReached) {
        onLimitReachedRef.current();
        return false;
      }

      if (outcome.state === stateRef.current) {
        if (opts?.replaceHistory && !isPublicRouteRef.current) {
          syncBrowserHistory(
            resolveDisplayTab(outcome.state.activeTab, outcome.state.equipeSubTab),
            true
          );
        }
        return true;
      }

      applyState(outcome.state, {
        syncHistory: true,
        replaceHistory: opts?.replaceHistory,
      });
      return true;
    },
    [usuarioLogado, canUserAccessTab, applyState]
  );

  const closeTab = useCallback(
    (tab: MainTab) => {
      const nextState = closeTabState(stateRef.current, tab, fallbackTabRef.current);
      if (nextState === stateRef.current) return;
      applyState(nextState, { syncHistory: true });
    },
    [applyState]
  );

  const closeOtherTabs = useCallback(() => {
    const nextState = closeOtherTabsState(stateRef.current);
    if (nextState === stateRef.current) return;
    applyState(nextState, { syncHistory: true });
  }, [applyState]);

  const syncFromUrlTab = useCallback(
    (tab: MainTab | null) => {
      if (!tab) return;
      const opened = openOrFocusTab(tab, { replaceHistory: true });
      if (!opened && !isPublicRouteRef.current) {
        syncBrowserHistory(
          resolveDisplayTab(stateRef.current.activeTab, stateRef.current.equipeSubTab),
          true
        );
      }
    },
    [openOrFocusTab]
  );

  const resetPersistedTabs = useCallback(() => {
    clearPersistedTabsState(getLocalStorage(), storageKeyRef.current);
    const normalizedFallback = normalizeTabId(fallbackTabRef.current);
    const resetState: OpenTabsState = {
      openTabs: [normalizedFallback],
      activeTab: normalizedFallback,
      equipeSubTab: resolveEquipeSubTab(fallbackTabRef.current, 'COLABORADORES'),
    };
    applyState(resetState, { persist: false, syncHistory: false });
  }, [applyState]);

  const displayTab = useMemo(
    () => resolveDisplayTab(state.activeTab, state.equipeSubTab),
    [state.activeTab, state.equipeSubTab]
  );

  return {
    openTabs: state.openTabs,
    activeTab: state.activeTab,
    displayTab,
    equipeSubTab: state.equipeSubTab,
    openOrFocusTab,
    closeTab,
    closeOtherTabs,
    syncFromUrlTab,
    resetPersistedTabs,
  };
}
