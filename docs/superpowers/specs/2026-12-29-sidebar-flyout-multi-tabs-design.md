# Design Spec — Barra Lateral com Flyout em Triângulo e Múltiplas Guias Abertas

**Data:** 2026-12-29  
**Status:** Aprovado para revisão do usuário  
**Arquivos principais impactados:**
- `src/App.tsx`
- `src/components/Sidebar.tsx`
- `src/components/TopBarPortal.tsx`
- `src/components/PdvModulo.tsx`
- `src/components/DataTable.tsx`
- `src/components/ExcelColumnFilter.tsx`
- `src/components/ModalProduto.tsx`
- `src/components/PixQrModal.tsx`
- `src/contexts/ActiveTabContext.tsx` *(novo)*
- `src/hooks/useOpenTabs.ts` *(novo)*
- `src/hooks/useMenuAim.ts` *(novo)*

---

## 1. Problema & Objetivo

1. **Menu lateral com expansão vertical ("despejo"):** hoje, em `src/components/Sidebar.tsx`, ao expandir qualquer um dos 8 grupos de `MODULE_GROUPS`, os itens abrem como um acordeão vertical dentro da própria coluna `w-64`, empurrando os grupos abaixo e gerando rolagem/deslocamento vertical.
2. **Navegação restrita a 1 tela montada por vez:** hoje, `src/App.tsx` mantém apenas um `activeTab: MainTab` renderizado por vez. Ao trocar de tela (ex.: sair do `PDV` para consultar `Clientes` ou `Estoque`), o módulo anterior é desmontado e perde rascunhos, filtros, modais e posição de rolagem — obrigando o operador a abrir novas guias do navegador.

O objetivo desta especificação é entregar:
- Um **painel lateral (flyout) à direita da barra** para exibir os itens de cada grupo sem empurrar o menu para baixo, com **seleção em triângulo (*menu-aim*)** para movimentos diagonais do cursor.
- Suporte nativo a **múltiplas telas abertas simultaneamente em memória (Keep-Alive)** com a seção **Guias Abertas** na barra lateral.

---

## 2. Comportamento e UX Definidos

### 2.1 Barra Lateral no Desktop (`lg+`)
- **Modo compacto (`w-16`):** exibe logo, atalho de Super Admin (se aplicável), os ícones dos 8 grupos (com badges somados e marcador do grupo da tela ativa) e rodapé compacto (avatar, troca de PIN e logout). **Não** exibe a seção "Guias Abertas".
- **Modo expandido (`w-64`, ao passar o cursor sobre a barra):** exibe:
  1. Cabeçalho (`empresaNome` + logo) e botão Super Admin (se aplicável);
  2. Lista dos **8 grupos de menu** (sem acordeão vertical — cada item mostra ícone, título, badge somado, contagem de telas e seta `>` à direita);
  3. Seção **Guias Abertas** abaixo dos grupos de menu e acima do rodapé;
  4. Rodapé do usuário.
- **Painel Flutuante Lateral (Flyout à direita):**
  - Abre automaticamente ao passar o mouse ou clicar em um grupo na barra expandida (`w-64`), acoplado à borda direita (`left-64`) sem espaço morto entre a coluna principal e o flyout para não perder o hover na travessia.
  - Alinhado verticalmente ao topo do botão do grupo ativo, com *clamp* automático na viewport (`top >= 8px` e `bottom <= window.innerHeight - 12px`) para nunca cortar itens fora da tela.
  - Exibe cabeçalho do grupo, lista dos itens permitidos (ícone, título, descrição/tooltip, badge numérico) e um indicador visual discreto (ex.: ponto/etiqueta `Aberta`) para telas que já estão em **Guias Abertas**.
  - **Clique em grupo:** seleciona/fixa imediatamente aquele grupo no flyout (`0ms`).
  - **Clique em item do flyout:** abre/foca a guia correspondente e **recolhe imediatamente** o flyout e a barra lateral de volta para `w-16`.
  - **Saída do cursor:** ao sair de toda a área (barra + flyout), recolhe para `w-16` após `300ms`. Ao mover da lista de grupos para baixo rumo à seção "Guias Abertas" fora do triângulo de proteção, o flyout fecha para não cobrir ou atrapalhar a lista de guias.

### 2.2 Seleção em Triângulo (*Menu-Aim*)
- Hook dedicado `src/hooks/useMenuAim.ts` com função geométrica pura `isPointInTriangle(point, a, b, c)` exportada e testável.
- Enquanto o cursor se move na barra expandida, armazena um histórico curto das últimas posições `{ x, y, timestamp }`.
- Quando um painel flyout já está aberto para o grupo `A` e o cursor entra em outro grupo `B`:
  - **Fora do triângulo** (ex.: deslocamento vertical para cima/baixo na lista de grupos): troca imediatamente para o grupo `B` (`0ms`).
  - **Dentro do triângulo** formado entre a posição anterior recente do cursor `P` e os vértices esquerdo-superior `(flyout.left, flyout.top - 12)` e esquerdo-inferior `(flyout.left, flyout.bottom + 12)` do painel flutuante aberto (com deslocamento para a direita em direção ao flyout): mantém o grupo `A` travado e inicia/reinicia um timer de pausa de `280ms`. Se o cursor permanecer sobre `B` por `280ms` sem seguir rumo ao flyout, confirma a troca para `B`.
- Se o usuário entra diretamente no painel flyout, qualquer timer pendente de troca de grupo é cancelado imediatamente.

### 2.3 Comportamento no Mobile (`< lg`)
- Na gaveta lateral touch (`w-72 max-w-[80vw]`), não há hover nem triângulo: os 8 grupos mantêm o **acordeão vertical**.
- A seção **Guias Abertas** aparece logo abaixo dos grupos de menu e acima do rodapé (alinhada à posição no desktop).

### 2.4 Regras de Negócio das "Guias Abertas"
- **1 guia lógica por módulo (`MainTab`):** telas diferentes ficam abertas em paralelo (ex.: `PDV`, `Pedidos`, `Clientes`, `Estoque`, `Despacho`). Clicar em uma tela já aberta no menu ou em atalho interno apenas alterna o foco para ela.
- **Normalização do módulo `Equipe`:** `cad_colaboradores`, `cad_usuarios` e `cad_cargos` (que compartilham a aba `EQUIPE` no `CadastrosHub`) são representados por uma única guia lógica `cad_colaboradores` na lista de guias abertas, preservando o sub-estado `equipeSubTab` (`COLABORADORES` | `USUARIOS` | `CARGOS`).
- **Abertura automática:** toda tela aberta pelo menu ou navegação interna (`navigateTab`) entra automaticamente em `Guias Abertas` e permanece montada até ser fechada.
- **Limite máximo de 6 guias:** ao tentar abrir uma 7ª tela distinta, a abertura é bloqueada e exibe `toast.aviso('Limite de 6 guias abertas atingido. Feche uma guia antes de abrir outra.')`.
- **Controles na seção Guias Abertas:**
  - Cabeçalho `Guias Abertas (X/6)` e botão discreto `Fechar outras` (visível quando houver 2 ou mais guias abertas).
  - Cada item exibe ícone, rótulo da tela, destaque visual na guia ativa e botão `×` para fechamento direto em 1 clique (sem confirmação, usando `stopPropagation`).
  - Clicar em uma guia alterna para ela e recolhe a barra no desktop (ou fecha a gaveta no mobile).
  - Ao fechar a **guia ativa** havendo outras abertas, ativa a guia adjacente anterior (ou a seguinte).
  - Ao fechar a **última guia restante**, abre automaticamente a tela inicial permitida para o perfil/empresa (`getFirstAllowedTab`).
- **Persistência e Segurança (`localStorage`):**
  - Salva `{ openTabs, activeTab, equipeSubTab }` por empresa e usuário (`delivery_open_tabs_v1:${empresaId || 'global'}:${usuarioId}`).
  - Ao recarregar (F5), restaura apenas as guias permitidas pelo RBAC e módulos ativos da empresa, garantindo ao menos 1 guia válida aberta (respeitando tab da URL quando presente).
  - Limpa/reseta as guias no logout, na troca de operador por PIN e na troca de empresa pelo Super Admin.

---

## 3. Arquitetura Técnica e Isolamento

### 3.1 `ActiveTabContext` (`src/contexts/ActiveTabContext.tsx`)
- Fornece `ActiveTabProvider` com `isActive: boolean` e o hook `useIsTabActive(): boolean` (padrão `true` fora do provider, garantindo compatibilidade total com `SuperAdminHub`, `CatalogoPublicoLoja`, `RastreioPublicoPedido` e uso isolado).

### 3.2 Renderização Keep-Alive em `src/App.tsx`
- Em vez de renderizar apenas `{activeTab === '...' && <Modulo />}`, `App.tsx` percorre `openTabs` e renderiza cada guia montada dentro de:
  ```tsx
  <div key={tabKey} className={isActive ? 'block' : 'hidden'}>
    <ActiveTabProvider isActive={isActive}>
      {/* Módulo correspondente ao tabKey */}
    </ActiveTabProvider>
  </div>
  ```
- **URL e Histórico (`popstate` / SW):**
  - Alternar para uma guia ou abrir uma nova sincroniza a URL via `window.history.pushState` (para `cad_colaboradores`, usa a URL correspondente ao `equipeSubTab` ativo).
  - Eventos `popstate` e mensagem `NAVIGATE_TO_PEDIDO` do Service Worker chamam `openOrFocusTab(...)` (se atingir o limite de 6 num `popstate` sem espaço, o aviso orienta o usuário ou reverte ao estado válido; no clique de notificação de entregador prioriza abrir/focar).
- **Módulo bloqueado por plano (`ModuleLockedCard`):**
  - Se uma guia aberta tiver seu módulo desativado/expirado ou for aberta sem módulo contratado, seu slot renderiza `<ModuleLockedCard />` sem derrubar as demais guias.

### 3.3 Isolamento de Portais e Listeners Globais
1. **`src/components/TopBarPortal.tsx`:** `TopBarActions` e `TopBarTabs` leem `useIsTabActive()`. Quando `!isTabActive`, retornam `null` — apenas a tela visível projeta botões de ação e sub-abas na `TopBar`.
2. **`src/components/PdvModulo.tsx`:** o `useEffect` que registra `window.addEventListener('keydown', aoTeclar)` (`F2`, `F4`, `F8`, `F9`, `F10`, `Enter`) só anexa/executa o handler quando `isTabActive` é `true`.
3. **`src/components/DataTable.tsx`, `ExcelColumnFilter.tsx`, `ModalProduto.tsx`, `PixQrModal.tsx`:** os listeners globais de `keydown` (`Escape`) só processam quando `useIsTabActive()` é `true`, impedindo que pressionar `Esc` na tela ativa feche filtros/modais abertos em outra guia em segundo plano.

### 3.4 Módulos Compartilhados por Múltiplas `MainTab`
- `CadastrosHub`: cada uma das tabs (`cad_produtos`, `cad_tabelas`, `cad_clientes`, `cad_colaboradores`, `cad_veiculos`, `cad_bairros`) é montada com sua própria `key={tabKey}` e prop `secao` fixa correspondente, mantendo buscas, paginação e modais independentes entre si.
- `DashboardGerente`: `gerencia`, `ger_produtividade` e `ger_dre` são montados com suas próprias `key={tabKey}` e `secao`.

---

## 4. Estratégia de Verificação e Testes

1. **Testes unitários (executados com Node/TSX sem dependências extras):**
   - `useMenuAim` / geometria do triângulo: testar `isPointInTriangle` em movimento diagonal ascendente/descendente para o flyout (deve bloquear troca), movimento vertical reto fora do triângulo (deve trocar imediatamente em `0ms`) e fallback após pausa de `280ms`.
   - `openTabs` engine (`useOpenTabs` helpers puros): testar abertura inicial, foco em guia já aberta sem duplicar, limite de 6 guias retornando erro/aviso, normalização de `cad_colaboradores`/`cad_usuarios`/`cad_cargos` com `equipeSubTab`, fechamento da ativa selecionando adjacente, fechamento da última recorrendo a `getFirstAllowedTab`, `closeOtherTabs`, restauração do `localStorage` filtrando permissões/módulos e isolamento por chave `empresaId:usuarioId`.
2. **Validação estática e build:**
   - `npm run lint` (`tsc --noEmit`) sem erros.
   - `npm run build` (`vite build` + `esbuild server.ts`) passando.
3. **Verificação em navegador real (E2E manual/automatizado na app rodando):**
   - Abrir a aplicação, verificar barra compacta `w-16` sem Guias Abertas, expandir no hover para `w-64`, testar abertura do flyout à direita alinhado ao grupo sem deslocar grupos inferiores, testar movimento diagonal sobre grupos vizinhos sem perder o submenu, clicar em item verificando recolhimento imediato, abrir múltiplas telas (ex.: `PDV`, `Clientes`, `Pedidos`), preencher dados no `PDV`, alternar via `Guias Abertas` para `Clientes` e voltar ao `PDV` confirmando preservação total do estado e funcionamento exclusivo da `TopBar` e atalhos `F2`/`F4`, testar fechamento individual, `Fechar outras`, limite de 6 guias e persistência após F5.
