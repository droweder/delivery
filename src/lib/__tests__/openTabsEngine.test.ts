import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_OPEN_TABS,
  buildOpenTabsStorageKey,
  closeOtherTabsState,
  closeTabState,
  normalizeTabId,
  openOrFocusTabState,
  readPersistedTabsState,
  resolveDisplayTab,
  sanitizeOpenTabsState,
  type OpenTabsState,
} from '../openTabsEngine.ts';
import type { MainTab } from '../../types.ts';

test('normaliza sub-abas de Equipe para cad_colaboradores e preserva equipeSubTab sem duplicar no limite de 6', () => {
  assert.equal(normalizeTabId('cad_usuarios'), 'cad_colaboradores');
  assert.equal(normalizeTabId('cad_cargos'), 'cad_colaboradores');
  assert.equal(normalizeTabId('cad_colaboradores'), 'cad_colaboradores');

  const fullState: OpenTabsState = {
    openTabs: ['pdv', 'pedidos', 'despacho', 'estoque', 'cad_clientes', 'cad_colaboradores'],
    activeTab: 'pdv',
    equipeSubTab: 'COLABORADORES',
  };
  const res = openOrFocusTabState(fullState, 'cad_usuarios');
  assert.equal(res.limitReached, false);
  assert.equal(res.state.openTabs.length, MAX_OPEN_TABS);
  assert.equal(res.state.activeTab, 'cad_colaboradores');
  assert.equal(res.state.equipeSubTab, 'USUARIOS');
  assert.equal(resolveDisplayTab(res.state.activeTab, res.state.equipeSubTab), 'cad_usuarios');
});

test('bloqueia abertura de 7a guia distinta retornando limitReached=true e mantendo estado intacto', () => {
  const fullState: OpenTabsState = {
    openTabs: ['pdv', 'pedidos', 'despacho', 'estoque', 'cad_clientes', 'cad_produtos'],
    activeTab: 'pdv',
    equipeSubTab: 'COLABORADORES',
  };
  const res = openOrFocusTabState(fullState, 'contas_pagar');
  assert.equal(res.limitReached, true);
  assert.deepEqual(res.state, fullState);
});

test('fechar guia ativa seleciona adjacente e fechar ultima guia cai no fallbackTab', () => {
  const state: OpenTabsState = {
    openTabs: ['pdv', 'pedidos', 'estoque'],
    activeTab: 'pedidos',
    equipeSubTab: 'COLABORADORES',
  };
  const afterCloseMiddle = closeTabState(state, 'pedidos', 'pdv');
  assert.deepEqual(afterCloseMiddle.openTabs, ['pdv', 'estoque']);
  assert.equal(afterCloseMiddle.activeTab, 'pdv');

  const single: OpenTabsState = {
    openTabs: ['estoque'],
    activeTab: 'estoque',
    equipeSubTab: 'COLABORADORES',
  };
  const afterCloseLast = closeTabState(single, 'estoque', 'pdv');
  assert.deepEqual(afterCloseLast.openTabs, ['pdv']);
  assert.equal(afterCloseLast.activeTab, 'pdv');
});

test('closeOtherTabsState preserva apenas activeTab', () => {
  const state: OpenTabsState = {
    openTabs: ['pdv', 'pedidos', 'estoque'],
    activeTab: 'pedidos',
    equipeSubTab: 'CARGOS',
  };
  const next = closeOtherTabsState(state);
  assert.deepEqual(next.openTabs, ['pedidos']);
  assert.equal(next.activeTab, 'pedidos');
});

test('sanitizeOpenTabsState lida com payload corrompido, duplicado e sem permissao de forma segura', () => {
  const allowed = new Set<MainTab>(['pdv', 'pedidos']);
  const isEligible = (t: MainTab) => allowed.has(t);

  assert.deepEqual(sanitizeOpenTabsState(null, isEligible, 'pdv'), {
    openTabs: ['pdv'],
    activeTab: 'pdv',
    equipeSubTab: 'COLABORADORES',
  });

  const dirty = {
    openTabs: ['estoque', 'pedidos', 'pedidos', 'invalida', 'pdv'],
    activeTab: 'estoque',
    equipeSubTab: 'INVALID',
  };
  assert.deepEqual(sanitizeOpenTabsState(dirty, isEligible, 'pdv'), {
    openTabs: ['pedidos', 'pdv'],
    activeTab: 'pedidos',
    equipeSubTab: 'COLABORADORES',
  });

  const mockStorage = {
    getItem: () => '{json_quebrado',
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  } as Storage;
  assert.equal(readPersistedTabsState(mockStorage, buildOpenTabsStorageKey('emp1', 'u1')), null);
});

test('openOrFocusTabState respeita preserveEquipeSubTab apenas quando cad_colaboradores ja esta aberta', () => {
  const stateUsuarios: OpenTabsState = {
    openTabs: ['pdv', 'cad_colaboradores'],
    activeTab: 'pdv',
    equipeSubTab: 'USUARIOS',
  };

  const preservedUsuarios = openOrFocusTabState(
    stateUsuarios,
    'cad_colaboradores',
    MAX_OPEN_TABS,
    { preserveEquipeSubTab: true }
  );
  assert.equal(preservedUsuarios.limitReached, false);
  assert.equal(preservedUsuarios.state.activeTab, 'cad_colaboradores');
  assert.equal(preservedUsuarios.state.equipeSubTab, 'USUARIOS');

  const resetUsuarios = openOrFocusTabState(stateUsuarios, 'cad_colaboradores');
  assert.equal(resetUsuarios.limitReached, false);
  assert.equal(resetUsuarios.state.activeTab, 'cad_colaboradores');
  assert.equal(resetUsuarios.state.equipeSubTab, 'COLABORADORES');

  const stateCargos: OpenTabsState = {
    openTabs: ['pdv', 'cad_colaboradores'],
    activeTab: 'pdv',
    equipeSubTab: 'CARGOS',
  };
  const preservedCargos = openOrFocusTabState(
    stateCargos,
    'cad_colaboradores',
    MAX_OPEN_TABS,
    { preserveEquipeSubTab: true }
  );
  assert.equal(preservedCargos.state.activeTab, 'cad_colaboradores');
  assert.equal(preservedCargos.state.equipeSubTab, 'CARGOS');

  const closedEquipe: OpenTabsState = {
    openTabs: ['pdv'],
    activeTab: 'pdv',
    equipeSubTab: 'USUARIOS',
  };
  const openedFresh = openOrFocusTabState(
    closedEquipe,
    'cad_colaboradores',
    MAX_OPEN_TABS,
    { preserveEquipeSubTab: true }
  );
  assert.deepEqual(openedFresh.state.openTabs, ['pdv', 'cad_colaboradores']);
  assert.equal(openedFresh.state.activeTab, 'cad_colaboradores');
  assert.equal(openedFresh.state.equipeSubTab, 'COLABORADORES');
});

test('sanitizeOpenTabsState aplica preferredUrlTab (foca existente, anexa nova, bloqueia 7a e hidrata cad_usuarios)', () => {
  const allowed = new Set<MainTab>([
    'pdv',
    'pedidos',
    'despacho',
    'estoque',
    'cad_clientes',
    'cad_produtos',
    'cad_colaboradores',
    'cad_usuarios',
    'contas_pagar',
  ]);
  const isEligible = (t: MainTab) => allowed.has(t);

  // Foca guia ja existente sem duplicar
  const focusExisting = sanitizeOpenTabsState(
    { openTabs: ['pdv', 'pedidos'], activeTab: 'pdv', equipeSubTab: 'COLABORADORES' },
    isEligible,
    'pdv',
    'pedidos'
  );
  assert.deepEqual(focusExisting.openTabs, ['pdv', 'pedidos']);
  assert.equal(focusExisting.activeTab, 'pedidos');

  // Anexa nova guia elegivel abaixo do limite
  const appendNew = sanitizeOpenTabsState(
    { openTabs: ['pdv', 'pedidos'], activeTab: 'pdv', equipeSubTab: 'COLABORADORES' },
    isEligible,
    'pdv',
    'estoque'
  );
  assert.deepEqual(appendNew.openTabs, ['pdv', 'pedidos', 'estoque']);
  assert.equal(appendNew.activeTab, 'estoque');

  // Recusa 7a guia quando ja atingiu MAX_OPEN_TABS = 6
  const fullPersisted = {
    openTabs: ['pdv', 'pedidos', 'despacho', 'estoque', 'cad_clientes', 'cad_produtos'],
    activeTab: 'pedidos',
    equipeSubTab: 'COLABORADORES',
  };
  const refusedSeventh = sanitizeOpenTabsState(
    fullPersisted,
    isEligible,
    'pdv',
    'contas_pagar',
    MAX_OPEN_TABS
  );
  assert.equal(refusedSeventh.openTabs.length, MAX_OPEN_TABS);
  assert.deepEqual(refusedSeventh.openTabs, fullPersisted.openTabs);
  assert.equal(refusedSeventh.activeTab, 'pedidos');

  // Hidrata cad_usuarios em cad_colaboradores + equipeSubTab: 'USUARIOS'
  const hydratedUsuarios = sanitizeOpenTabsState(
    { openTabs: ['pdv'], activeTab: 'pdv', equipeSubTab: 'COLABORADORES' },
    isEligible,
    'pdv',
    'cad_usuarios'
  );
  assert.deepEqual(hydratedUsuarios.openTabs, ['pdv', 'cad_colaboradores']);
  assert.equal(hydratedUsuarios.activeTab, 'cad_colaboradores');
  assert.equal(hydratedUsuarios.equipeSubTab, 'USUARIOS');

  const focusedUsuarios = sanitizeOpenTabsState(
    { openTabs: ['pdv', 'cad_colaboradores'], activeTab: 'pdv', equipeSubTab: 'COLABORADORES' },
    isEligible,
    'pdv',
    'cad_usuarios'
  );
  assert.deepEqual(focusedUsuarios.openTabs, ['pdv', 'cad_colaboradores']);
  assert.equal(focusedUsuarios.activeTab, 'cad_colaboradores');
  assert.equal(focusedUsuarios.equipeSubTab, 'USUARIOS');
});
