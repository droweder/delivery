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
