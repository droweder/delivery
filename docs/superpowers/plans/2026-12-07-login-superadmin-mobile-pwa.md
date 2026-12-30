# Login & SuperAdmin Mobile PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tornar as telas `LoginScreen` e `SuperAdminHub` totalmente responsivas, ergonômicas para toque e compatíveis com PWA standalone em celulares (Android e iOS).

**Architecture:** Ajustar o layout mobile-first diretamente em `src/components/LoginScreen.tsx` e `src/components/SuperAdminHub.tsx` reutilizando os utilitários de safe-area (`safe-pt`, `safe-pb`, `safe-px`) e `min-h-dvh` já definidos em `src/index.css`, além de padronizar modais com `max-h-[90dvh]` e barras de abas com rolagem horizontal no mobile. Não há alteração de contratos de API nem de regras de negócio.

**Tech Stack:** React 19, TypeScript, Tailwind CSS v4, Lucide React, Vite (`npm run lint` + `npm run build`).

## Global Constraints

- Preservar todos os fluxos existentes de autenticação (`/api/auth/login`, onboarding 14 dias, recuperação/redefinição de senha) e gestão SaaS no `SuperAdminHub` (`/api/empresas`, upgrades, faturas/dunning, billing/webhook, matriz de permissões).
- Utilizar `dvh` (`min-h-dvh`, `max-h-[90dvh]`) em vez de `vh`/`screen` para evitar cortes pela barra do navegador ou teclado virtual em PWA mobile.
- Respeitar áreas seguras (`safe-pt`, `safe-pb`, `safe-px`) para dispositivos com notch/ilha dinâmica e barra de gestos.
- Manter compatibilidade total com desktop (`sm:`, `md:`, `lg:`).
- Verificação obrigatória após cada alteração: `npm run lint` (`tsc --noEmit`) e `npm run build` sem erros.

## Review Focus

- **Teclado virtual no mobile (Login/Cadastro/Modais):** Ao focar inputs de e-mail, senha ou CNPJ em telas pequenas (`360x640`), o formulário/modal deve continuar rolável sem esconder o botão de envio (`max-h-[90dvh] overflow-y-auto`).
- **Larguras estreitas (`320px–375px`) no `LoginScreen`:** Botões de alternância (`Entrar na Conta` / `Criar Conta Grátis`) e links inferiores (`Já tenho um código/token...` / `Testar 14 dias grátis`) não podem colidir ou quebrar o layout horizontalmente.
- **KPIs financeiros no `SuperAdminHub`:** Valores monetários grandes (ex.: `R$ 12.345,67`) nos cards `grid-cols-2` no mobile não devem estourar a largura do card nem gerar scroll horizontal na página.
- **Abas e tabelas no `SuperAdminHub`:** A barra de visão (`Empresas`, `Solicitações de Upgrade`, `Faturas & Dunning`, `Billing & Webhook`, `Matriz de Permissões`) e tabelas de faturas/webhooks devem rolar internamente no eixo X sem quebrar o container principal.
- **Modais de edição de empresa/fatura no `SuperAdminHub`:** Cabeçalho e rodapé de ação (`Salvar` / `Cancelar`) devem permanecer acessíveis em telas baixas com `max-h-[92dvh] flex flex-col` e corpo rolável.

---

### Task 1: Responsividade e ergonomia PWA no `LoginScreen`

**Files:**
- Modify: `src/components/LoginScreen.tsx:264-838`

**Interfaces:**
- Consumes: classes utilitárias `.safe-pt`, `.safe-pb` de `src/index.css` e props `LoginScreenProps` (`onLoginSucesso`).
- Produces: `LoginScreen` adaptado para `320px+` e teclado virtual em PWA standalone.

- [ ] **Step 1: Ajustar espaçamentos, alternador de modo e links de rodapé no formulário de login**

Em `src/components/LoginScreen.tsx`:
- Reduzir margem inferior da marca no mobile (`mb-4 sm:mb-6`, logo `h-16 sm:h-24`).
- No seletor `Entrar na Conta` / `Criar Conta Grátis (14d)` (linha ~289), garantir texto conciso ou `text-[11px] sm:text-xs px-2 sm:px-3 py-2.5` para caber sem quebra dupla em `320px`.
- Nos links inferiores do form de login (linha ~452), trocar `flex items-center justify-between` por `flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]` para evitar colisão em telas estreitas.

- [ ] **Step 2: Ajustar formulário de cadastro (14 dias grátis) e modal "Esqueci minha senha" para teclado mobile**

Em `src/components/LoginScreen.tsx`:
- No modo `cadastro` e `redefinir`, garantir inputs com altura confortável ao toque (`py-2.5`) e botões de ação com `min-h-[44px]`.
- No modal "Esqueci minha senha" (procurar `modalEsqueciAberto`), aplicar `max-h-[90dvh] overflow-y-auto` no card do modal e `safe-pb` no container overlay.

- [ ] **Step 3: Verificar tipagem**

Run: `npm run lint`
Expected: `tsc --noEmit` finaliza com código `0`.

- [ ] **Step 4: Commit**

```bash
git add src/components/LoginScreen.tsx
git commit -m "fix(ui): improve LoginScreen responsiveness and mobile PWA ergonomics"
```

---

### Task 2: Header, KPIs e barra de abas responsivas no `SuperAdminHub`

**Files:**
- Modify: `src/components/SuperAdminHub.tsx:980-1215`

**Interfaces:**
- Consumes: classes `.safe-pt`, `.safe-px`, `.no-scrollbar` de `src/index.css`.
- Produces: Header sticky, grid de KPIs sem overflow e barra de navegação por abas rolável no mobile.

- [ ] **Step 1: Compactar ações do Header e container principal no mobile**

Em `src/components/SuperAdminHub.tsx`:
- No `<header>` (linha ~983), ajustar alinhamento mobile (`items-start sm:items-center`), botão `Nova Empresa / Cliente` exibindo rótulo curto no mobile (`<span className="sm:hidden">Nova Empresa</span><span className="hidden sm:inline">Nova Empresa / Cliente</span>`) e `min-h-[40px]` nos botões.
- No `<main>` (linha ~1041), ajustar padding para `p-3 sm:p-6 lg:p-8` e adicionar `overflow-x-hidden`.

- [ ] **Step 2: Evitar overflow de valores monetários nos cards de KPI**

Em `src/components/SuperAdminHub.tsx` (linhas ~1065-1116):
- Usar `grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4`.
- Nos valores numéricos/monetários (`text-xl sm:text-2xl lg:text-3xl font-black break-words`), garantir que `MRR Líquido Real` não estoure a largura do card em telas estreitas.

- [ ] **Step 3: Tornar o seletor de visão SaaS rolável horizontalmente no mobile**

Em `src/components/SuperAdminHub.tsx` (linha ~1119):
- Substituir `w-fit` por `w-full sm:w-fit flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar` e adicionar `shrink-0 whitespace-nowrap` nos botões das 5 abas (`Empresas`, `Solicitações de Upgrade`, `Faturas & Dunning`, `Billing & Webhook`, `Matriz de Permissões`).

- [ ] **Step 4: Verificar tipagem**

Run: `npm run lint`
Expected: `tsc --noEmit` finaliza com código `0`.

- [ ] **Step 5: Commit**

```bash
git add src/components/SuperAdminHub.tsx
git commit -m "fix(ui): make SuperAdminHub header, KPIs and tabs mobile-friendly"
```

---

### Task 3: Tabelas, cards de empresas e modais PWA no `SuperAdminHub`

**Files:**
- Modify: `src/components/SuperAdminHub.tsx:1211-2981`

**Interfaces:**
- Consumes: layout atualizado na Task 2 dentro de `SuperAdminHub.tsx`.
- Produces: Seções de Faturas, Upgrades, Billing, listagem de Empresas e modais (`modalAberto` e modal de fatura/detalhe) totalmente utilizáveis em viewport `360x640`.

- [ ] **Step 1: Garantir `overflow-x-auto` em todas as tabelas e filtros responsivos nas visões SaaS**

Em `src/components/SuperAdminHub.tsx` (visões `upgrades`, `faturas`, `billing` e filtros de `empresas`):
- Envolver tabelas (`<table>`) que ainda não possuam scroll horizontal em `<div className="overflow-x-auto -mx-1 px-1">`.
- Garantir que barras de filtro/busca acima dos cards de empresas empilhem limpas no mobile (`flex-col sm:flex-row`).

- [ ] **Step 2: Ajustar modais do `SuperAdminHub` para `max-h-[92dvh]` com header/footer fixos**

Em `src/components/SuperAdminHub.tsx` (modais nas linhas ~1894 e ~2849):
- Aplicar `p-2 sm:p-4` no backdrop e `max-h-[92dvh] flex flex-col overflow-hidden` no card do modal, mantendo a área de campos com `flex-1 overflow-y-auto` e o rodapé de botões com `shrink-0 safe-pb`.
- Na barra de abas internas do modal de empresa (linha ~1929), garantir `overflow-x-auto` ou `grid-cols-2 sm:grid-cols-5` sem truncar textos críticos.

- [ ] **Step 3: Executar verificação completa (lint + build de produção)**

Run: `npm run lint && npm run build`
Expected: `tsc --noEmit` e `vite build && esbuild server.ts ...` concluem com código `0`.

- [ ] **Step 4: Validar visualmente no servidor local em viewport mobile (`375x667` e `360x740`)**

Abrir `http://localhost:3000` (ou reiniciar `npm run start` com `NODE_ENV=production` após o build) e verificar:
1. `LoginScreen` (Login, Cadastro 14d, Esqueci minha senha) sem scroll horizontal.
2. `SuperAdminHub` (Header, KPIs, 5 abas e modal de empresa) sem overflow horizontal e com botões de ação visíveis.

- [ ] **Step 5: Commit**

```bash
git add src/components/SuperAdminHub.tsx
git commit -m "fix(ui): adapt SuperAdminHub tables and modals for mobile PWA"
```
