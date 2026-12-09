-- Reservas temporárias de carrinho PDV (TTL) — persistência multi-instância
-- Extraído de migration_caixa_balcao (PR #2); caixas_balcao já coberto no main.

SET search_path TO delivery, public;

CREATE TABLE IF NOT EXISTS delivery.reservas_carrinho (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    usuario_id VARCHAR(36),
    usuario_nome VARCHAR(150),
    session_id VARCHAR(80) NOT NULL,
    itens JSONB NOT NULL DEFAULT '[]'::jsonb,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reservas_carrinho_empresa_session
  ON delivery.reservas_carrinho(empresa_id, session_id);
CREATE INDEX IF NOT EXISTS idx_reservas_carrinho_expires
  ON delivery.reservas_carrinho(expires_at);

ALTER TABLE delivery.reservas_carrinho ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reservas carrinho: tenant" ON delivery.reservas_carrinho;
CREATE POLICY "Reservas carrinho: tenant"
ON delivery.reservas_carrinho FOR ALL
USING (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
)
WITH CHECK (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
);
