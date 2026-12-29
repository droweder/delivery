# Sidebar Lateral Flyout em Triângulo & Múltiplas Guias Abertas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o acordeão vertical da barra lateral por um flyout lateral à direita com algoritmo de seleção em triângulo (*menu-aim*) e permitir até 6 telas abertas simultaneamente com estado preservado (Keep-Alive) listadas na seção **Guias Abertas** da barra lateral.

**Architecture:** `App.tsx` gerencia a lista de guias abertas (`useOpenTabs` apoiado pelo motor puro `openTabsEngine`) e mantém cada guia aberta montada em um container CSS (`block`/`hidden`) envolvida em `ActiveTabProvider`, isolando portais de `TopBarPortal.tsx` e listeners globais de teclado (`PdvModulo`, `DataTable`, `ExcelColumnFilter`, `ModalProduto`, `PixQrModal`). Na `Sidebar.tsx`, um hook `useMenuAim` apoiado em geometria pura (`menuAimGeometry.ts`) protege movimentos diagonais em direção ao painel flyout acoplado à direita da barra `w-64`, enquanto mantém acordeão no mobile e exibe a seção `Guias Abertas (X/6)` abaixo dos grupos quando expandida.

**Tech Stack:** React 19, TypeScript (~5.8), Tailwind CSS v4, Lucide React, Node 24 + `tsx --test` (`node:test`, `node:assert/strict`) para testes unitários, `tsc --noEmit` e Vite build.

**Spec:** [2026-12-29-sidebar-flyout-multi-tabs-design.md](file:///c:/Antigravity/delivery/delivery/docs/superpowers/specs/2026-12-29-sidebar-flyout-multi-tabs-design.md)

## Global Constraints

- Manter compatibilidade com React 19, TypeScript (`tsc --noEmit` sem erros) e Tailwind CSS v4 sem adicionar novas dependências externas ao `package.json`.
- Limite máximo rígido de **6 guias abertas** simultaneamente (`MAX_OPEN_TABS = 6`); tentar abrir uma 7ª exibe `toast.aviso('Limite de 6 guias abertas atingido. Feche uma guia antes de abrir outra.')`.
- Normalização de `Equipe`: `cad_colaboradores`, `cad_usuarios` e `cad_cargos` compartilham uma única guia lógica `cad_colaboradores` preservando `equipeSubTab` (`COLABORADORES` | `USUARIOS` | `CARGOS`).
- Persistência em `localStorage` com chave por tenant e usuário (`delivery_open_tabs_v1:${empresaId || 'global'}:${usuarioId}`), validando RBAC e módulos ativos na restauração e limpando ao fazer logout.
- Barra lateral desktop (`lg+`): `w-16` compacta **sem** seção "Guias Abertas"; expandida (`w-64`) exibe os 8 grupos sem acordeão vertical, flyout à direita alinhado ao grupo (clamped na viewport), proteção diagonal por triângulo com timer de desempate de `280ms`, recolhimento imediato ao clicar em item do flyout ou guia aberta, e seção "Guias Abertas" abaixo dos grupos e acima do rodapé.
- Mobile (`< lg`): gaveta mantém acordeão vertical para os grupos e seção "Guias Abertas" abaixo dos grupos e acima do rodapé.

## Review Focus

1. Payload corrompido, legado ou com permissões/módulos revogados no `localStorage` ao recarregar (F5) -> deve sanitizar sem lançar exceção, remover guias não autorizadas e garantir ao menos 1 guia válida (`getFirstAllowedTab`). *(Testado na Task 2)*
2. Alternância entre `cad_colaboradores`, `cad_usuarios` e `cad_cargos` com 6 guias já abertas -> não pode duplicar guia nem disparar bloqueio de limite 6; deve focar `cad_colaboradores` e atualizar `equipeSubTab`. *(Testado na Task 2)*
3. Movimento estacionário, para a esquerda (recuo) ou pausa longa (`>= 280ms`) dentro do triângulo no `useMenuAim` -> não pode travar o submenu indefinidamente em um grupo antigo. *(Testado na Task 3)*
4. Flyout de grupo próximo ao rodapé em viewport baixa (ex.: 720px) -> `computeClampedFlyoutTop` deve limitar `top` para manter `[8, viewportHeight - 12]` sem cortar itens fora da tela. *(Testado na Task 3)*
5. Portais `TopBarActions`/`TopBarTabs` e atalhos globais (`PdvModulo` `F2`/`F4`/`F9`/`F10`/`Enter` e `Escape` em modais/filtros) em guias ocultas -> não podem renderizar nem interceptar teclas quando `useIsTabActive()` for `false`. *(Testado na Task 1 + Task 4)*

---

### Task 1: Criar `ActiveTabContext`

**Files:**
- Create: `src/contexts/ActiveTabContext.tsx`
- Test: `src/contexts/__tests__/ActiveTabContext.test.tsx`

**Interfaces:**
- Consumes: `React` (`createContext`, `useContext`)
- Produces:
  - `ActiveTabProvider: React.FC<{ isActive: boolean; children: React.ReactNode }>`
  - `useIsTabActive(): boolean` (retorna `true` por padrão quando fora de um `ActiveTabProvider`)

- [ ] **Step 1: Write the failing test**

```tsx
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActiveTabProvider, useIsTabActive } from '../ActiveTabContext.tsx';

function Probe() {
  return <span>{String(useIsTabActive())}</span>;
}

test('useIsTabActive retorna true fora do provider e reflete isActive dentro dele', () => {
  assert.equal(renderToStaticMarkup(<Probe />), '<span>true</span>');
  assert.equal(
    renderToStaticMarkup(
      <ActiveTabProvider isActive={false}>
        <Probe />
      </ActiveTabProvider>
    ),
    '<span>false</span>'
  );
  assert.equal(
    renderToStaticMarkup(
      <ActiveTabProvider isActive={true}>
        <Probe />
      </ActiveTabProvider>
    ),
    '<span>true</span>'
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/contexts/__tests__/ActiveTabContext.test.tsx`
Expected: FAIL (`Cannot find module '../ActiveTabContext.tsx'`)

- [ ] **Step 3: Implement `ActiveTabProvider` and `useIsTabActive` in `src/contexts/ActiveTabContext.tsx`**

Criar `ActiveTabContext = createContext<boolean>(true)`, exportar `ActiveTabProvider` memoizado/simples com `<ActiveTabContext.Provider value={isActive}>{children}</ActiveTabContext.Provider>` e `useIsTabActive = () => useContext(ActiveTabContext)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test src/contexts/__tests__/ActiveTabContext.test.tsx`
Expected: PASS (1 passing)

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ActiveTabContext.tsx src/contexts/__tests__/ActiveTabContext.test.tsx
git commit -m "feat(tabs): adiciona ActiveTabContext para isolamento de telas montadas"
```

---

### Task 2: Criar motor puro `openTabsEngine` e hook `useOpenTabs`

**Files:**
- Create: `src/lib/openTabsEngine.ts`
- Create: `src/hooks/useOpenTabs.ts`
- Test: `src/lib/__tests__/openTabsEngine.test.ts`

**Interfaces:**
- Consumes: `MainTab` (`src/types.ts`), `isTabAllowed`, `getFirstAllowedTab`, `MODULE_TABS_BY_ID` (`src/config/moduleRegistry.ts`), `empresaPossuiModulo` (`src/config/modulesCatalog.ts`)
- Produces (`src/lib/openTabsEngine.ts`):
  - `MAX_OPEN_TABS = 6`
  - `EquipeSubTab = 'COLABORADORES' | 'USUARIOS' | 'CARGOS'`
  - `OpenTabsState = { openTabs: MainTab[]; activeTab: MainTab; equipeSubTab: EquipeSubTab }`
  - `OpenTabOutcome = { state: OpenTabsState; limitReached: boolean }`
  - `normalizeTabId(tab: MainTab): MainTab`
  - `resolveEquipeSubTab(tab: MainTab, current?: EquipeSubTab): EquipeSubTab`
  - `resolveDisplayTab(activeTab: MainTab, equipeSubTab: EquipeSubTab): MainTab`
  - `openOrFocusTabState(state: OpenTabsState, targetTab: MainTab, maxTabs?: number): OpenTabOutcome`
  - `closeTabState(state: OpenTabsState, tabToClose: MainTab, fallbackTab: MainTab): OpenTabsState`
  - `closeOtherTabsState(state: OpenTabsState): OpenTabsState`
  - `sanitizeOpenTabsState(raw: unknown, isEligible: (tab: MainTab) => boolean, fallbackTab: MainTab, preferredUrlTab?: MainTab | null, maxTabs?: number): OpenTabsState`
  - `buildOpenTabsStorageKey(empresaId: string | null | undefined, usuarioId: string | null | undefined): string`
  - `readPersistedTabsState(storage: Storage | null | undefined, key: string): unknown`
  - `writePersistedTabsState(storage: Storage | null | undefined, key: string, state: OpenTabsState): void`
  - `clearPersistedTabsState(storage: Storage | null | undefined, key: string): void`
- Produces (`src/hooks/useOpenTabs.ts`):
  - `useOpenTabs(params: { usuarioLogado: Usuario | null; empresaAtual: Empresa | null; isSuperAdmin: boolean; modoSuperAdminHub: boolean; initialUrlTab: MainTab | null; onLimitReached: () => void })` retornando `{ openTabs, activeTab, displayTab, equipeSubTab, openOrFocusTab, closeTab, closeOtherTabs, syncFromUrlTab, resetPersistedTabs }`

- [ ] **Step 1: Write the failing tests in `src/lib/__tests__/openTabsEngine.test.ts`**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/lib/__tests__/openTabsEngine.test.ts`
Expected: FAIL (`Cannot find module '../openTabsEngine.ts'`)

- [ ] **Step 3: Implement `src/lib/openTabsEngine.ts`**

Implementar as funções puras e helpers de `localStorage`:
- `normalizeTabId`: retorna `'cad_colaboradores'` para `'cad_colaboradores' | 'cad_usuarios' | 'cad_cargos'`, senão o próprio `tab`.
- `resolveEquipeSubTab`: `'USUARIOS'` para `'cad_usuarios'`, `'CARGOS'` para `'cad_cargos'`, `'COLABORADORES'` para `'cad_colaboradores'`, mantendo `current` para demais tabs.
- `openOrFocusTabState`: se `normalized` já estiver em `openTabs`, apenas foca (`activeTab = normalized`, atualizando `equipeSubTab`); se `openTabs.length >= maxTabs`, retorna `{ state, limitReached: true }`; senão adiciona ao final e ativa.
- `closeTabState`: remove `normalized`, se era a ativa escolhe `openTabs[Math.max(0, closedIndex - 1)]`; se a lista ficar vazia, inicializa `[normalizeTabId(fallbackTab)]` com `activeTab = normalizeTabId(fallbackTab)`.
- `sanitizeOpenTabsState`: normaliza, remove duplicadas mantendo ordem, filtra por `isEligible` (verificando chaves válidas), limita a `maxTabs`, aplica `preferredUrlTab` (se fornecida e permitida e se couber no limite ou já aberta), valida `activeTab` dentro de `openTabs` e valida `equipeSubTab`.
- Chave de storage `delivery_open_tabs_v1:${empresaId || 'global'}:${usuarioId || 'anon'}` com `try/catch` em `readPersistedTabsState`, `writePersistedTabsState` e `clearPersistedTabsState`.

- [ ] **Step 4: Run tests to verify `openTabsEngine` passes**

Run: `npx tsx --test src/lib/__tests__/openTabsEngine.test.ts`
Expected: PASS (5 passing)

- [ ] **Step 5: Implement `src/hooks/useOpenTabs.ts`**

Hook React que:
- Calcula `fallbackTab = getFirstAllowedTab(usuarioLogado, empresaAtual, isSuperAdmin)` e `storageKey = buildOpenTabsStorageKey(empresaAtual?.id, usuarioLogado?.id)`.
- Define `isEligible(tab)` como: usuário logado, tab presente em `MODULE_TABS_BY_ID`, e (`isTabAllowed(tab, usuarioLogado, empresaAtual, isSuperAdmin)` OU se `!empresaPossuiModulo(...)` apenas quando explicitamente aberta via URL/menu — na restauração automática do `localStorage`, exige `isTabAllowed` para remover módulos desativados ou permissões revogadas!).
- Inicializa e reidrata quando `usuarioLogado?.id` ou `empresaAtual?.id` mudar (usando `readPersistedTabsState` + `sanitizeOpenTabsState`).
- Sincroniza `window.history.pushState({ tab: displayTab }, '', '/' + displayTab)` quando `openOrFocusTab`, `closeTab` ou `closeOtherTabs` altera `displayTab` (sem sobrescrever rota pública `/rastreio/`).
- Expõe `openOrFocusTab(tab, opts?: { replaceHistory?: boolean })`, `closeTab(tab)`, `closeOtherTabs()`, `syncFromUrlTab(tab)` e `resetPersistedTabs()`.

- [ ] **Step 6: Verify TypeScript compilation**

Run: `npm run lint`
Expected: Exit code 0 (`tsc --noEmit` without errors)

- [ ] **Step 7: Commit**

```bash
git add src/lib/openTabsEngine.ts src/hooks/useOpenTabs.ts src/lib/__tests__/openTabsEngine.test.ts
git commit -m "feat(tabs): implementa motor openTabsEngine e hook useOpenTabs com persistencia"
```

---

### Task 3: Criar geometria do triângulo `menuAimGeometry` e hook `useMenuAim`

**Files:**
- Create: `src/lib/menuAimGeometry.ts`
- Create: `src/hooks/useMenuAim.ts`
- Test: `src/lib/__tests__/menuAimGeometry.test.ts`

**Interfaces:**
- Consumes: nenhum módulo externo (puro TypeScript)
- Produces (`src/lib/menuAimGeometry.ts`):
  - `Point = { x: number; y: number }`
  - `Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number }`
  - `MENU_AIM_DWELL_MS = 280`
  - `MENU_AIM_TOLERANCE_PX = 12`
  - `isPointInTriangle(p: Point, a: Point, b: Point, c: Point): boolean`
  - `shouldDelayGroupSwitch(params: { anchorPoint: Point | null; currentPoint: Point; flyoutRect: Rect | null; tolerancePx?: number }): boolean`
  - `computeClampedFlyoutTop(params: { triggerTop: number; flyoutHeight: number; viewportHeight: number; minTop?: number; bottomPadding?: number }): number`
- Produces (`src/hooks/useMenuAim.ts`):
  - `useMenuAim<T extends string>(params: { activeGroup: T | null; onChangeGroup: (group: T | null) => void; flyoutRef: React.RefObject<HTMLElement | null>; dwellMs?: number })` retornando `{ onContainerMouseMove, onGroupMouseEnter, onGroupClick, onFlyoutMouseEnter, onGroupsAreaMouseLeave, cancelPendingSwitch }`

- [ ] **Step 1: Write the failing tests in `src/lib/__tests__/menuAimGeometry.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClampedFlyoutTop,
  isPointInTriangle,
  shouldDelayGroupSwitch,
  type Rect,
} from '../menuAimGeometry.ts';

const flyoutRect: Rect = {
  left: 256,
  top: 120,
  right: 512,
  bottom: 360,
  width: 256,
  height: 240,
};

test('isPointInTriangle identifica pontos dentro e fora do triangulo', () => {
  const a = { x: 100, y: 140 };
  const b = { x: 256, y: 108 };
  const c = { x: 256, y: 372 };
  assert.equal(isPointInTriangle({ x: 180, y: 200 }, a, b, c), true);
  assert.equal(isPointInTriangle({ x: 100, y: 260 }, a, b, c), false);
});

test('shouldDelayGroupSwitch protege diagonal para direita e libera movimento reto vertical ou recuo', () => {
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 185, y: 210 },
      flyoutRect,
    }),
    true
  );

  // Movimento reto para baixo (x nao avanca e sai do cone)
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 118, y: 210 },
      flyoutRect,
    }),
    false
  );

  // Ponto estacionario igual ao ancora nao deve travar
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 120, y: 140 },
      flyoutRect,
    }),
    false
  );

  // Sem ancora ou sem flyout aberto, troca imediata
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: null,
      currentPoint: { x: 150, y: 200 },
      flyoutRect,
    }),
    false
  );
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 150, y: 200 },
      flyoutRect: null,
    }),
    false
  );
});

test('computeClampedFlyoutTop impede flyout de vazar no rodape ou no topo', () => {
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 150, flyoutHeight: 240, viewportHeight: 900 }),
    150
  );
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 620, flyoutHeight: 260, viewportHeight: 720 }),
    448 // 720 - 260 - 12
  );
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 2, flyoutHeight: 200, viewportHeight: 720 }),
    8
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/lib/__tests__/menuAimGeometry.test.ts`
Expected: FAIL (`Cannot find module '../menuAimGeometry.ts'`)

- [ ] **Step 3: Implement `src/lib/menuAimGeometry.ts`**

Implementar:
- `isPointInTriangle`: cálculo de área/produto vetorial com sinais consistentes (incluindo bordas com tolerância numérica).
- `shouldDelayGroupSwitch`: retorna `false` se `!anchorPoint || !flyoutRect`, se `currentPoint.x <= anchorPoint.x` (não está avançando para a direita em direção ao flyout) ou se `anchorPoint` já estiver `>= flyoutRect.left`. Caso contrário testa `isPointInTriangle(currentPoint, anchorPoint, { x: flyoutRect.left, y: flyoutRect.top - tolerancePx }, { x: flyoutRect.left, y: flyoutRect.bottom + tolerancePx })`.
- `computeClampedFlyoutTop`: retorna `Math.max(minTop, Math.min(triggerTop, viewportHeight - flyoutHeight - bottomPadding))` (padrões `minTop = 8`, `bottomPadding = 12`).

- [ ] **Step 4: Run test to verify `menuAimGeometry` passes**

Run: `npx tsx --test src/lib/__tests__/menuAimGeometry.test.ts`
Expected: PASS (3 passing)

- [ ] **Step 5: Implement `src/hooks/useMenuAim.ts`**

Hook React gerenciando:
- `historyRef`: buffer circular de até 4 pontos `{ x, y }` recentes (mantém o ponto mais antigo da janela curta, ~3–4 amostras atrás, como `anchorPoint`, evitando micro-jitter de 1px!).
- `dwellTimerRef`: timer de `280ms` (`MENU_AIM_DWELL_MS`).
- `onGroupMouseEnter(group, event)`:
  - Se `activeGroup === null` ou `activeGroup === group`, chama `onChangeGroup(group)` imediatamente.
  - Lê `flyoutRef.current?.getBoundingClientRect()` e checa `shouldDelayGroupSwitch({ anchorPoint, currentPoint, flyoutRect })`.
  - Se `false`: cancela timer e chama `onChangeGroup(group)` imediatamente (`0ms`).
  - Se `true`: agenda/reinicia `dwellTimerRef` para trocar para `group` após `dwellMs` se o cursor continuar ali sem entrar no flyout.
- `onContainerMouseMove(event)`: atualiza `historyRef`; se houver grupo candidato pendente e o cursor já avançou na diagonal dentro do triângulo ou parou, mantém comportamento consistente (reinicia o timer de `dwellMs` apenas enquanto estiver avançando `x` em direção ao flyout dentro do triângulo).
- `onFlyoutMouseEnter()`: cancela imediatamente qualquer `dwellTimerRef` pendente.
- `onGroupClick(group)`: cancela timer e chama `onChangeGroup(group)` imediatamente.
- `onGroupsAreaMouseLeave(event)`: se mover para fora da lista de grupos (ex.: descendo para "Guias Abertas") e `shouldDelayGroupSwitch` for `false`, fecha o flyout (`onChangeGroup(null)`), senão agenda `dwellMs` antes de fechar caso não entre no flyout.

- [ ] **Step 6: Verify TypeScript compilation**

Run: `npm run lint`
Expected: Exit code 0

- [ ] **Step 7: Commit**

```bash
git add src/lib/menuAimGeometry.ts src/hooks/useMenuAim.ts src/lib/__tests__/menuAimGeometry.test.ts
git commit -m "feat(sidebar): adiciona algoritmo geometrico de selecao em triangulo useMenuAim"
```

---

### Task 4: Isolar Portais da TopBar e Listeners Globais de Teclado

**Files:**
- Modify: `src/components/TopBarPortal.tsx:1-46`
- Modify: `src/components/PdvModulo.tsx:2078-2140`
- Modify: `src/components/DataTable.tsx:65-95`
- Modify: `src/components/ExcelColumnFilter.tsx:95-120`
- Modify: `src/components/ModalProduto.tsx:155-170`
- Modify: `src/components/PixQrModal.tsx:50-65`
- Test: `src/components/__tests__/TopBarPortal.test.tsx`

**Interfaces:**
- Consumes: `useIsTabActive()` (`src/contexts/ActiveTabContext.tsx`)
- Produces: Portais `TopBarActions`/`TopBarTabs` e handlers globais (`keydown`) inativos quando `useIsTabActive() === false`.

- [ ] **Step 1: Write the failing test in `src/components/__tests__/TopBarPortal.test.tsx`**

```tsx
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActiveTabProvider } from '../../contexts/ActiveTabContext.tsx';
import { TopBarActions, TopBarTabs } from '../TopBarPortal.tsx';

test('TopBarActions e TopBarTabs retornam vazio quando guia esta inativa no SSR/primeiro render', () => {
  const htmlInactive = renderToStaticMarkup(
    <ActiveTabProvider isActive={false}>
      <TopBarActions>
        <button>Acao</button>
      </TopBarActions>
      <TopBarTabs>
        <div>Aba</div>
      </TopBarTabs>
    </ActiveTabProvider>
  );
  assert.equal(htmlInactive, '');
});
```

- [ ] **Step 2: Run test to verify it fails / inspect current behavior**

Run: `npx tsx --test src/components/__tests__/TopBarPortal.test.tsx`
Expected: PASS ou valida o estado inicial (`mounted === false`), então adicionaremos também uma verificação via helper puro exportado `shouldRenderTopBarPortal(mounted: boolean, isTabActive: boolean): boolean` testando `(true, false) === false` e `(true, true) === true`.

- [ ] **Step 3: Export `shouldRenderTopBarPortal` e atualizar `src/components/TopBarPortal.tsx`**

Em `TopBarPortal.tsx`:
- Exportar `shouldRenderTopBarPortal = (mounted: boolean, isTabActive: boolean) => mounted && isTabActive`.
- Em `TopBarActions` e `TopBarTabs`: chamar `const isTabActive = useIsTabActive();` e `if (!shouldRenderTopBarPortal(mounted, isTabActive)) return null;` antes de buscar `#topbar-actions-slot` / `#topbar-tabs-slot`.

- [ ] **Step 4: Atualizar o test para assertar `shouldRenderTopBarPortal(true, false) === false` e `shouldRenderTopBarPortal(true, true) === true`, e rodar**

Run: `npx tsx --test src/components/__tests__/TopBarPortal.test.tsx`
Expected: PASS

- [ ] **Step 5: Proteger listeners globais em `PdvModulo.tsx`, `DataTable.tsx`, `ExcelColumnFilter.tsx`, `ModalProduto.tsx` e `PixQrModal.tsx`**

- `PdvModulo.tsx`: ler `const isTabActive = useIsTabActive();` no topo de `PdvModulo`; no `useEffect` de `window.addEventListener('keydown', aoTeclar)`, retornar cedo `if (!isTabActive) return;` e incluir `isTabActive` no array de dependências.
- `DataTable.tsx`: no componente que abre menu (`RowActionsMenu`), ler `const isTabActive = useIsTabActive();` e se `!isTabActive` fechar `setOpen(false)` / não anexar listeners.
- `ExcelColumnFilter.tsx`: ler `const isTabActive = useIsTabActive();`, não anexar `keydown`/`mousedown` quando `!isTabActive` (e fechar popover se `!isTabActive`).
- `ModalProduto.tsx` e `PixQrModal.tsx`: ler `const isTabActive = useIsTabActive();` e no listener `Escape` exigir `if (!isTabActive) return;` (com `isTabActive` nas dependências).

- [ ] **Step 6: Verify TypeScript compilation**

Run: `npm run lint`
Expected: Exit code 0

- [ ] **Step 7: Commit**

```bash
git add src/components/TopBarPortal.tsx src/components/__tests__/TopBarPortal.test.tsx src/components/PdvModulo.tsx src/components/DataTable.tsx src/components/ExcelColumnFilter.tsx src/components/ModalProduto.tsx src/components/PixQrModal.tsx
git commit -m "fix(tabs): isola portais da TopBar e atalhos globais para guia ativa"
```

---

### Task 5: Atualizar `Sidebar.tsx` com Flyout Lateral, Triângulo de Seleção e Seção "Guias Abertas"

**Files:**
- Modify: `src/components/Sidebar.tsx:1-595`

**Interfaces:**
- Consumes: `useMenuAim`, `computeClampedFlyoutTop` (`src/hooks/useMenuAim.ts`, `src/lib/menuAimGeometry.ts`), `MAX_OPEN_TABS` (`src/lib/openTabsEngine.ts`), `MODULE_GROUPS`, `MODULE_TABS`, `MODULE_TABS_BY_ID` (`src/config/moduleRegistry.ts`)
- Produces (`SidebarProps` estendido em `src/components/Sidebar.tsx`):
  - Mantém props atuais (`activeTab`, `setActiveTab`, contadores, `usuarioLogado`, `empresaNome`, `isSuperAdmin`, `onVoltarSuperAdmin`, `onLogout`, `collapsed`, `setCollapsed`, `mobileOpen`, `setMobileOpen`)
  - Adiciona props opcionais com fallback seguro (para compatibilidade se houver outro caller):
    - `openTabs?: MainTab[]` (default `[activeTab]`)
    - `onCloseTab?: (tab: MainTab) => void`
    - `onCloseOtherTabs?: () => void`
    - `maxOpenTabs?: number` (default `MAX_OPEN_TABS`)

- [ ] **Step 1: Atualizar `SidebarProps` e estado do flyout em `src/components/Sidebar.tsx`**

- Substituir o estado `grupoAberto` do desktop por:
  - `flyoutGrupo: ModuleMenuGroup | null` (controlado pelo hover/clique via `useMenuAim`)
  - `mobileGrupoAberto: ModuleMenuGroup | null` (acordeão usado apenas dentro do drawer mobile `< lg`)
  - `flyoutTop: number` + `flyoutRef = useRef<HTMLDivElement>(null)` + `triggerRefs = useRef<Partial<Record<ModuleMenuGroup, HTMLButtonElement | null>>>({})`
  - Sempre que `flyoutGrupo` mudar, medir o `getBoundingClientRect()` do botão do grupo e do `flyoutRef.current`, calculando `computeClampedFlyoutTop` com `useLayoutEffect` (recalculando também no `resize` se aberto).

- [ ] **Step 2: Construir lista de grupos desktop (sem acordeão vertical) + seção "Guias Abertas" abaixo dos grupos**

- No desktop expandido (`!collapsed && !mobileOpen`):
  - Os 8 grupos renderizam apenas o botão do grupo (sem renderizar subitens embaixo); grupo ativo da guia atual ou do flyout aberto recebe destaque visual.
  - Eventos `onMouseEnter={(e) => onGroupMouseEnter(grupo.key, e)}` e `onClick={() => onGroupClick(grupo.key)}` conectados ao `useMenuAim`.
  - Abaixo dos grupos de menu e acima do rodapé do usuário, renderizar o bloco **Guias Abertas**:
    - Header: `Guias Abertas ({openTabs.length}/{maxOpenTabs})` + botão discreto `Fechar outras` (quando `openTabs.length >= 2` e `onCloseOtherTabs` presente).
    - Lista de guias em `openTabs`: ícone, `shortLabel`/`label`, badge numérico se houver, destaque na guia ativa (`menuAtivo(tab)`), clique chama `handleSelectTab(tab)` (recolhendo flyout e `w-16` imediatamente), e botão `×` (`onClick={(e) => { e.stopPropagation(); onCloseTab?.(tab); }}`) para fechar em 1 clique.
- No desktop compacto (`collapsed`): **não** renderiza a seção "Guias Abertas"; mantém apenas logo, Super Admin, os 8 ícones de grupos e rodapé compacto. Clicar em um ícone no modo `w-16` expande a barra (`handleMouseEnterSidebar`) e já abre o flyout daquele grupo.

- [ ] **Step 3: Construir o painel Flyout lateral acoplado à direita (`left-64`)**

- Dentro do wrapper desktop `<div onMouseEnter={handleMouseEnterSidebar} onMouseLeave={handleMouseLeaveSidebar} className="...">` e fora do container `overflow-hidden` da coluna principal:
  - Quando `hoverExpanded && flyoutGrupo` e `itensDoFlyout.length > 0`, renderizar `<div ref={flyoutRef} onMouseEnter={onFlyoutMouseEnter} style={{ top: flyoutTop }} className="fixed left-64 z-50 w-64 ... glass-sidebar rounded-r-2xl ...">` (usando `left-64` alinhado à barra fixa esquerda `left-0` sem gap morto, com `max-h-[calc(100vh-20px)] overflow-y-auto`).
  - Exibir título do grupo, lista dos itens permitidos com ícone, label, descrição, badge numérico e etiqueta discreta `Aberta` nos itens presentes em `openTabs`.
  - Ao clicar em qualquer item do flyout: chama `handleSelectTab(item.id)`, cancela timers pendentes, define `flyoutGrupo = null`, `setHoverExpanded(false)` e `setCollapsedProp(true)` imediatamente.

- [ ] **Step 4: Manter acordeão vertical no Mobile Drawer (`mobileOpen`) + "Guias Abertas"**

- No mobile drawer (`lg:hidden`), renderizar os 8 grupos com acordeão vertical controlado por `mobileGrupoAberto` e a mesma seção **Guias Abertas (`X/6`)** abaixo dos grupos e acima do rodapé (ao selecionar guia ou item, fecha `setMobileOpen(false)`).

- [ ] **Step 5: Verify TypeScript compilation**

Run: `npm run lint`
Expected: Exit code 0

- [ ] **Step 6: Commit**

```bash
git add src/components/Sidebar.tsx
git commit -m "feat(sidebar): adiciona flyout lateral com triangulo de selecao e secao Guias Abertas"
```

---

### Task 6: Integrar Multi-Tab Keep-Alive em `src/App.tsx`

**Files:**
- Modify: `src/App.tsx:100-400, 620-730, 1080-1495`

**Interfaces:**
- Consumes: `useOpenTabs` (`src/hooks/useOpenTabs.ts`), `ActiveTabProvider` (`src/contexts/ActiveTabContext.tsx`), `Sidebar` (`src/components/Sidebar.tsx`)
- Produces: Renderização simultânea de `openTabs` preservando estado, URL sincronizada, RBAC/plan gating por guia e limpeza no logout.

- [ ] **Step 1: Substituir `activeTab` único por `useOpenTabs` em `src/App.tsx`**

- Remover `useState<MainTab>` solto e o `navigateTab` antigo.
- Instanciar `useOpenTabs` passando `{ usuarioLogado, empresaAtual, isSuperAdmin: usuarioLogado?.perfil === 'SUPER_ADMIN', modoSuperAdminHub, initialUrlTab: parseTabFromUrl(), onLimitReached: () => toast.aviso('Limite de 6 guias abertas atingido. Feche uma guia antes de abrir outra.') }`.
- Atualizar `popstate` e Service Worker `NAVIGATE_TO_PEDIDO` para chamar `syncFromUrlTab` / `openOrFocusTab`.
- Atualizar `handleLoginSucesso`, `handleSelecionarEmpresaSuperAdmin` e `handleLogout` (`resetPersistedTabs()` no logout) para sincronizar o contexto sem vazar guias entre empresas/usuários.

- [ ] **Step 2: Passar props de guias para `Sidebar` e `displayTab` para `TopBar`**

- `<Sidebar activeTab={displayTab} setActiveTab={openOrFocusTab} openTabs={openTabs} onCloseTab={closeTab} onCloseOtherTabs={closeOtherTabs} ... />`
- `<TopBar activeTab={displayTab} ... />` (assim se a guia `Equipe` estiver na sub-aba `Usuários`, a `TopBar` exibe `Usuários` corretamente).

- [ ] **Step 3: Renderizar cada guia em `openTabs` dentro de `ActiveTabProvider` e wrapper CSS `block`/`hidden`**

- Extrair função helper `renderTabModule(tabKey: MainTab)` em `src/App.tsx` que renderiza:
  - Verificação de `empresaPossuiModulo(empresaAtual, tabDef.requiredModule)` -> `<ModuleLockedCard />` se bloqueado.
  - Módulo correspondente ao `tabKey` (passando `activeTab={tabKey === 'cad_colaboradores' ? displayTab : tabKey}`, `setActiveTab={openOrFocusTab}` e `subSecao={tabKey === 'cad_colaboradores' ? equipeSubTab : undefined}`).
- No `<main>`, quando `!carregando`: mapear `openTabs.map((tabKey) => { const isActive = tabKey === activeTab; return (<div key={tabKey} className={isActive ? 'block' : 'hidden'}><ActiveTabProvider isActive={isActive}><Suspense fallback={<ModuleLoadingFallback />}>{renderTabModule(tabKey)}</Suspense></ActiveTabProvider></div>); })`.
- Garantir que o banner `alertaQuotaOuTrial` continue respeitando `displayTab !== 'plano'`.

- [ ] **Step 4: Verify TypeScript compilation and production build**

Run: `npm run lint; if ($LASTEXITCODE -eq 0) { npm run build }`
Expected: Exit code 0 em ambos (`tsc --noEmit`, `vite build` e `esbuild server.ts`).

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat(app): habilita multiplas guias abertas em paralelo com keep-alive"
```

---

### Task 7: Verificação Completa (Testes, Build e Browser E2E Real)

**Files:**
- Modify: nenhum (a menos que um bug seja descoberto na verificação)

- [ ] **Step 1: Rodar toda a suíte de testes unitários e validação estática**

Run: `npx tsx --test src/contexts/__tests__/ActiveTabContext.test.tsx src/lib/__tests__/openTabsEngine.test.ts src/lib/__tests__/menuAimGeometry.test.ts src/components/__tests__/TopBarPortal.test.tsx; npm run lint; npm run build`
Expected: Todos os testes passando (0 falhas), `tsc --noEmit` limpo e `npm run build` concluído com sucesso.

- [ ] **Step 2: Iniciar servidor local e verificar fluxo real no navegador**

Iniciar `npm run dev` em daemon/background e validar na UI real (via subagente `browser`):
1. Login e visualização da barra lateral recolhida (`w-16`) sem mostrar "Guias Abertas".
2. Hover na barra lateral expandindo para `w-64`, abertura do painel lateral à direita alinhado ao grupo (sem acordeão descendo para baixo), movimento diagonal do cursor protegendo o menu aberto em triângulo vs movimento reto vertical trocando imediatamente.
3. Clique em item recolhendo imediatamente para `w-16` e adicionando a tela em **Guias Abertas** na base da barra expandida.
4. Abrir `PDV`, preencher busca/itens, abrir `Clientes` e `Pedidos`, alternar entre elas em **Guias Abertas** confirmando preservação do rascunho no `PDV`, atualização correta de `TopBarActions` / `TopBarTabs` sem sobreposição e atalhos `F2`/`F4` isolados.
5. Testar limite de **6 guias abertas** (toast de aviso na 7ª), botão `×` fechando guia, `Fechar outras`, fechar última guia voltando à tela inicial e recarregar (`F5`) confirmando restauração das guias abertas.

- [ ] **Step 3: Verificar `git status` e estado final limpo**

Run: `git status --short`
Expected: Working tree limpa das alterações da feature.
