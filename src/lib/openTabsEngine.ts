import type { MainTab } from '../types';

export const MAX_OPEN_TABS = 6;

const STORAGE_KEY_PREFIX = 'delivery_open_tabs_v1';

export type EquipeSubTab = 'COLABORADORES' | 'USUARIOS' | 'CARGOS';

export interface OpenTabsState {
  openTabs: MainTab[];
  activeTab: MainTab;
  equipeSubTab: EquipeSubTab;
}

export interface OpenOrFocusTabStateOptions {
  preserveEquipeSubTab?: boolean;
}

export interface OpenTabOutcome {
  state: OpenTabsState;
  limitReached: boolean;
}

function isValidEquipeSubTab(value: unknown): value is EquipeSubTab {
  return value === 'COLABORADORES' || value === 'USUARIOS' || value === 'CARGOS';
}

export function normalizeTabId(tab: MainTab): MainTab {
  if (tab === 'cad_colaboradores' || tab === 'cad_usuarios' || tab === 'cad_cargos') {
    return 'cad_colaboradores';
  }
  return tab;
}

export function resolveEquipeSubTab(
  tab: MainTab,
  current: EquipeSubTab = 'COLABORADORES'
): EquipeSubTab {
  if (tab === 'cad_usuarios') return 'USUARIOS';
  if (tab === 'cad_cargos') return 'CARGOS';
  if (tab === 'cad_colaboradores') return 'COLABORADORES';
  return current;
}

export function resolveDisplayTab(activeTab: MainTab, equipeSubTab: EquipeSubTab): MainTab {
  if (activeTab !== 'cad_colaboradores') return activeTab;
  if (equipeSubTab === 'USUARIOS') return 'cad_usuarios';
  if (equipeSubTab === 'CARGOS') return 'cad_cargos';
  return 'cad_colaboradores';
}

export function openOrFocusTabState(
  state: OpenTabsState,
  targetTab: MainTab,
  maxTabs = MAX_OPEN_TABS,
  options?: OpenOrFocusTabStateOptions
): OpenTabOutcome {
  const normalized = normalizeTabId(targetTab);
  const preserveSubTab =
    Boolean(options?.preserveEquipeSubTab) &&
    normalized === 'cad_colaboradores' &&
    state.openTabs.includes('cad_colaboradores');
  const nextEquipeSubTab = preserveSubTab
    ? state.equipeSubTab
    : resolveEquipeSubTab(targetTab, state.equipeSubTab);

  if (state.openTabs.includes(normalized)) {
    if (state.activeTab === normalized && state.equipeSubTab === nextEquipeSubTab) {
      return { state, limitReached: false };
    }
    return {
      state: {
        openTabs: state.openTabs,
        activeTab: normalized,
        equipeSubTab: nextEquipeSubTab,
      },
      limitReached: false,
    };
  }

  if (state.openTabs.length >= maxTabs) {
    return { state, limitReached: true };
  }

  return {
    state: {
      openTabs: [...state.openTabs, normalized],
      activeTab: normalized,
      equipeSubTab: nextEquipeSubTab,
    },
    limitReached: false,
  };
}

export function closeTabState(
  state: OpenTabsState,
  tabToClose: MainTab,
  fallbackTab: MainTab
): OpenTabsState {
  const normalized = normalizeTabId(tabToClose);
  const closedIndex = state.openTabs.indexOf(normalized);
  if (closedIndex === -1) {
    return state;
  }

  const remaining = state.openTabs.filter((tab) => tab !== normalized);
  if (remaining.length === 0) {
    const normalizedFallback = normalizeTabId(fallbackTab);
    return {
      openTabs: [normalizedFallback],
      activeTab: normalizedFallback,
      equipeSubTab: resolveEquipeSubTab(fallbackTab, 'COLABORADORES'),
    };
  }

  if (state.activeTab !== normalized) {
    return {
      ...state,
      openTabs: remaining,
    };
  }

  const nextIndex = Math.max(0, closedIndex - 1);
  return {
    ...state,
    openTabs: remaining,
    activeTab: remaining[nextIndex],
  };
}

export function closeOtherTabsState(state: OpenTabsState): OpenTabsState {
  const normalizedActive = normalizeTabId(state.activeTab);
  if (
    state.openTabs.length === 1 &&
    state.openTabs[0] === normalizedActive &&
    state.activeTab === normalizedActive
  ) {
    return state;
  }
  return {
    ...state,
    openTabs: [normalizedActive],
    activeTab: normalizedActive,
  };
}

export function sanitizeOpenTabsState(
  raw: unknown,
  isEligible: (tab: MainTab) => boolean,
  fallbackTab: MainTab,
  preferredUrlTab?: MainTab | null,
  maxTabs = MAX_OPEN_TABS
): OpenTabsState {
  const safeMax = Math.max(1, maxTabs);
  const normalizedFallback = normalizeTabId(fallbackTab);
  const rawObj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;

  const rawOpenTabs = rawObj && Array.isArray(rawObj.openTabs) ? rawObj.openTabs : [];
  let equipeSubTab: EquipeSubTab =
    rawObj && isValidEquipeSubTab(rawObj.equipeSubTab) ? rawObj.equipeSubTab : 'COLABORADORES';

  const openTabs: MainTab[] = [];
  for (const candidate of rawOpenTabs) {
    if (typeof candidate !== 'string') continue;
    const typed = candidate as MainTab;
    if (!isEligible(typed)) continue;
    const normalized = normalizeTabId(typed);
    if (!openTabs.includes(normalized)) {
      openTabs.push(normalized);
      if (openTabs.length >= safeMax) break;
    }
  }

  let activeTab: MainTab | null = null;
  if (rawObj && typeof rawObj.activeTab === 'string') {
    const typedActive = rawObj.activeTab as MainTab;
    if (isEligible(typedActive)) {
      const normalizedActive = normalizeTabId(typedActive);
      if (openTabs.includes(normalizedActive)) {
        activeTab = normalizedActive;
        if (typedActive === 'cad_usuarios' || typedActive === 'cad_cargos') {
          equipeSubTab = resolveEquipeSubTab(typedActive, equipeSubTab);
        }
      }
    }
  }

  if (preferredUrlTab && isEligible(preferredUrlTab)) {
    const normalizedUrlTab = normalizeTabId(preferredUrlTab);
    if (openTabs.includes(normalizedUrlTab)) {
      activeTab = normalizedUrlTab;
      equipeSubTab = resolveEquipeSubTab(preferredUrlTab, equipeSubTab);
    } else if (openTabs.length < safeMax) {
      openTabs.push(normalizedUrlTab);
      activeTab = normalizedUrlTab;
      equipeSubTab = resolveEquipeSubTab(preferredUrlTab, equipeSubTab);
    }
  }

  if (openTabs.length === 0) {
    return {
      openTabs: [normalizedFallback],
      activeTab: normalizedFallback,
      equipeSubTab: resolveEquipeSubTab(fallbackTab, 'COLABORADORES'),
    };
  }

  const resolvedActive = activeTab && openTabs.includes(activeTab) ? activeTab : openTabs[0];
  if (
    equipeSubTab !== 'COLABORADORES' &&
    !isEligible(resolveDisplayTab('cad_colaboradores', equipeSubTab))
  ) {
    equipeSubTab = 'COLABORADORES';
  }

  return {
    openTabs,
    activeTab: resolvedActive,
    equipeSubTab,
  };
}

export function buildOpenTabsStorageKey(
  empresaId: string | null | undefined,
  usuarioId: string | null | undefined
): string {
  return `${STORAGE_KEY_PREFIX}:${empresaId || 'global'}:${usuarioId || 'anon'}`;
}

export function readPersistedTabsState(
  storage: Storage | null | undefined,
  key: string
): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writePersistedTabsState(
  storage: Storage | null | undefined,
  key: string,
  state: OpenTabsState
): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function clearPersistedTabsState(
  storage: Storage | null | undefined,
  key: string
): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}
