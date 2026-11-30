-- ============================================================================
-- MIGRAÇÃO ETAPA 4: COMERCIALIZAÇÃO, SOLICITAÇÕES DE UPGRADE & BILLING WEBHOOK
-- Schema: delivery
-- Script idempotente para execução no SQL Editor do Supabase.
-- ============================================================================

SET search_path TO delivery, public;

-- 1. Fila de Solicitações de Upgrade / Contratação de Módulos
CREATE TABLE IF NOT EXISTS delivery.solicitacoes_upgrade (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    empresa_nome VARCHAR(150) NOT NULL,
    usuario_solicitante_id VARCHAR(36),
    usuario_solicitante_nome VARCHAR(150),
    plano_atual VARCHAR(20) NOT NULL DEFAULT 'PRO',
    plano_desejado VARCHAR(20),
    modulos_atuais JSONB NOT NULL DEFAULT '[]'::jsonb,
    modulos_desejados JSONB NOT NULL DEFAULT '[]'::jsonb,
    valor_atual NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    valor_estimado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    observacao TEXT,
    contato_whatsapp VARCHAR(40),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    motivo_decisao TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decidido_em TIMESTAMPTZ
);

ALTER TABLE delivery.solicitacoes_upgrade
  ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.solicitacoes_upgrade
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'PENDENTE';

CREATE INDEX IF NOT EXISTS idx_solicitacoes_upgrade_empresa ON delivery.solicitacoes_upgrade(empresa_id);
CREATE INDEX IF NOT EXISTS idx_solicitacoes_upgrade_status ON delivery.solicitacoes_upgrade(status);

-- 2. Auditoria de Eventos de Cobrança, Trials e Webhooks
CREATE TABLE IF NOT EXISTS delivery.billing_eventos (
    id VARCHAR(60) PRIMARY KEY,
    event_id VARCHAR(120) UNIQUE,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE SET NULL,
    empresa_nome VARCHAR(150),
    provedor VARCHAR(40) NOT NULL DEFAULT 'SISTEMA',
    tipo_evento VARCHAR(80) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PROCESSADO',
    resumo TEXT NOT NULL,
    payload JSONB,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE delivery.billing_eventos
  ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_billing_eventos_empresa ON delivery.billing_eventos(empresa_id);

-- 3. Grants e reload do schema PostgREST
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
