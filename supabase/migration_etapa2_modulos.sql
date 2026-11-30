-- ============================================================================
-- MIGRAÇÃO ETAPA 2: FUNDAÇÃO MODULAR (CATÁLOGO DE MÓDULOS E ENTITLEMENTS)
-- Schema: delivery
-- Script idempotente para execução no SQL Editor do Supabase.
-- ============================================================================

SET search_path TO delivery, public;

-- 1. Coluna rápida de módulos ativos na tabela de empresas (NULL = legado com acesso completo)
ALTER TABLE delivery.empresas
  ADD COLUMN IF NOT EXISTS modulos_ativos JSONB;

-- 2. Tabela catálogo oficial de módulos vendáveis
CREATE TABLE IF NOT EXISTS delivery.modulos_catalogo (
    codigo VARCHAR(50) PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    nome_curto VARCHAR(60),
    descricao TEXT,
    categoria VARCHAR(30) NOT NULL DEFAULT 'OPERACAO',
    preco_mensal_padrao NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    dependencias JSONB NOT NULL DEFAULT '[]'::jsonb,
    obrigatorio BOOLEAN NOT NULL DEFAULT FALSE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ordem INT NOT NULL DEFAULT 0
);

INSERT INTO delivery.modulos_catalogo (codigo, nome, nome_curto, descricao, categoria, preco_mensal_padrao, dependencias, obrigatorio, ativo, ordem)
VALUES
  ('core_pdv', 'Core — PDV & Cadastros Base', 'Core PDV', 'Frente de caixa (balcão), catálogo de produtos, clientes, formas de pagamento, impressão térmica e usuários.', 'CORE', 0.00, '[]'::jsonb, TRUE, TRUE, 1),
  ('estoque', 'Estoque & Movimentações', 'Estoque', 'Saldos de mercadorias e matérias-primas, alertas de estoque mínimo e histórico de entradas/saídas.', 'OPERACAO', 49.00, '["core_pdv"]'::jsonb, FALSE, TRUE, 2),
  ('delivery_rotas', 'Delivery, Bairros & Expedição', 'Delivery', 'Taxas por bairro, agendamento de entregas, painel Kanban de despacho, entregadores e notificações WhatsApp.', 'OPERACAO', 59.00, '["core_pdv"]'::jsonb, FALSE, TRUE, 3),
  ('app_entregador_gps', 'App Entregador + Rastreamento GPS', 'App Entregador', 'Interface mobile offline-first para entregadores, Web Push em tempo real, mapa ao vivo e histórico de rotas.', 'OPERACAO', 69.00, '["delivery_rotas"]'::jsonb, FALSE, TRUE, 4),
  ('acerto_financeiro', 'Fechamento de Caixa, Fiado & DRE', 'Financeiro & DRE', 'Conferência de caixa por entregador, controle/quitação de fiado, indicadores gerenciais e DRE.', 'GESTAO', 59.00, '["core_pdv"]'::jsonb, FALSE, TRUE, 5),
  ('vasilhames', 'Gestão de Vasilhames & Cascos', 'Vasilhames', 'Controle de retornáveis (P13, P45, 20L), venda recarga vs. completo, recolhimento e vale-casco por cliente.', 'VERTICAL', 49.00, '["estoque"]'::jsonb, FALSE, TRUE, 6),
  ('producao', 'Produção & Fichas Técnicas (BOM)', 'Produção', 'Ordens de produção, receita de ingredientes por produto e baixa automática de insumos consumidos.', 'VERTICAL', 69.00, '["estoque"]'::jsonb, FALSE, TRUE, 7),
  ('frota_jornadas', 'Frota, RH, Turnos (KM/Troco) & OCR', 'Frota & Turnos', 'Gestão de veículos e colaboradores, abertura/fechamento de turnos com odômetro/troco e leitura OCR por IA.', 'GESTAO', 59.00, '["delivery_rotas"]'::jsonb, FALSE, TRUE, 8),
  ('importador_erp', 'Importador de Catálogo ERP', 'Importador ERP', 'Importação em lote de produtos via planilhas CSV/Excel com mapeamento automático de colunas.', 'INTEGRACAO', 39.00, '["core_pdv"]'::jsonb, FALSE, TRUE, 9)
ON CONFLICT (codigo) DO UPDATE SET
  nome = EXCLUDED.nome,
  nome_curto = EXCLUDED.nome_curto,
  descricao = EXCLUDED.descricao,
  categoria = EXCLUDED.categoria,
  preco_mensal_padrao = EXCLUDED.preco_mensal_padrao,
  dependencias = EXCLUDED.dependencias,
  obrigatorio = EXCLUDED.obrigatorio,
  ativo = EXCLUDED.ativo,
  ordem = EXCLUDED.ordem;

-- 3. Tabela relacional de módulos contratados por empresa (billing, origem e expiração de trial)
CREATE TABLE IF NOT EXISTS delivery.empresa_modulos (
    id VARCHAR(80) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    modulo_codigo VARCHAR(50) NOT NULL REFERENCES delivery.modulos_catalogo(codigo) ON DELETE CASCADE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    origem VARCHAR(20) NOT NULL DEFAULT 'PLANO',
    preco_negociado NUMERIC(10,2),
    valido_ate TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (empresa_id, modulo_codigo)
);

ALTER TABLE delivery.empresa_modulos ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_empresa_modulos_empresa ON delivery.empresa_modulos(empresa_id);

-- 4. Grants e reload do schema PostgREST
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
