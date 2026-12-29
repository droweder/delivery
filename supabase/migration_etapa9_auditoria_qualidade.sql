-- Migração Etapa 9: Restauração de tabelas de auditoria/fiado e colunas operacionais
-- garante persistência integral entre reinicializações e Vercel Serverless

SET search_path TO delivery, public;

CREATE TABLE IF NOT EXISTS delivery.recebimentos_fiado (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  cliente_id TEXT NOT NULL,
  cliente_nome TEXT NOT NULL,
  valor_abatido NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  saldo_anterior NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  saldo_atual NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  forma_pagamento TEXT NOT NULL DEFAULT 'DINHEIRO',
  usuario_responsavel TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery.sync_queue_audit (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  entregador_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  timestamp_offline TIMESTAMPTZ,
  timestamp_servidor TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE delivery.pedidos
  ADD COLUMN IF NOT EXISTS observacao_devolucao TEXT,
  ADD COLUMN IF NOT EXISTS origem_offline BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cascos_recolhidos JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS total_cascos_recolhidos INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_cascos_pendentes INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vale_casco_gerado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cashback_ganho NUMERIC(10,2) DEFAULT 0.00;

ALTER TABLE delivery.entregadores
  ADD COLUMN IF NOT EXISTS capacidade_p45 INT;

ALTER TABLE delivery.turnos_entregador
  ADD COLUMN IF NOT EXISTS troco_inicial_prestado BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE delivery.recebimentos_fiado ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery.sync_queue_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recebimentos_fiado_tenant ON delivery.recebimentos_fiado;
CREATE POLICY recebimentos_fiado_tenant
ON delivery.recebimentos_fiado FOR ALL
TO authenticated
USING (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
)
WITH CHECK (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
);

DROP POLICY IF EXISTS sync_queue_audit_tenant ON delivery.sync_queue_audit;
CREATE POLICY sync_queue_audit_tenant
ON delivery.sync_queue_audit FOR ALL
TO authenticated
USING (
  delivery.is_current_user_super_admin()
  OR EXISTS (
    SELECT 1 FROM delivery.entregadores e
    WHERE e.id = entregador_id
      AND e.empresa_id = delivery.get_current_user_empresa_id()
  )
)
WITH CHECK (
  delivery.is_current_user_super_admin()
  OR EXISTS (
    SELECT 1 FROM delivery.entregadores e
    WHERE e.id = entregador_id
      AND e.empresa_id = delivery.get_current_user_empresa_id()
  )
);

NOTIFY pgrst, 'reload schema';
