-- ============================================================================
-- Caixa do balcão: evolui delivery.caixas_balcao existente + reservas de carrinho
-- ============================================================================

SET search_path TO delivery, public;

-- 1. Ampliar caixas_balcao para conferência por forma de pagamento
ALTER TABLE delivery.caixas_balcao
  ADD COLUMN IF NOT EXISTS total_cartao_debito_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_cartao_credito_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_pix_informado NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS total_cartao_debito_informado NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS total_cartao_credito_informado NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS total_fiado_informado NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS diferenca_pix NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS diferenca_cartao_debito NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS diferenca_cartao_credito NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS diferenca_fiado NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS diferenca_total NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS autorizado_fechamento_por_id VARCHAR(36);

CREATE INDEX IF NOT EXISTS idx_caixas_balcao_empresa_status
  ON delivery.caixas_balcao(empresa_id, status);
CREATE INDEX IF NOT EXISTS idx_caixas_balcao_operador
  ON delivery.caixas_balcao(operador_id, status);

-- 2. Colunas auxiliares em recebimentos_fiado (já existe no projeto)
ALTER TABLE delivery.recebimentos_fiado
  ADD COLUMN IF NOT EXISTS saldo_anterior NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS saldo_atual NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS valor_abatido NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS usuario_responsavel VARCHAR(150);

-- Compat: preenche valor_abatido a partir de valor quando nulo
UPDATE delivery.recebimentos_fiado
SET valor_abatido = COALESCE(valor_abatido, valor)
WHERE valor_abatido IS NULL;

-- 3. Reservas temporárias de carrinho (TTL)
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

-- 4. Vínculo opcional pedido ↔ caixa do balcão
ALTER TABLE delivery.pedidos
  ADD COLUMN IF NOT EXISTS sessao_caixa_id VARCHAR(50);

CREATE INDEX IF NOT EXISTS idx_pedidos_sessao_caixa
  ON delivery.pedidos(sessao_caixa_id);

-- 5. RLS
ALTER TABLE delivery.caixas_balcao ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery.recebimentos_fiado ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery.reservas_carrinho ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Caixas balcao: tenant" ON delivery.caixas_balcao;
CREATE POLICY "Caixas balcao: tenant"
ON delivery.caixas_balcao FOR ALL
USING (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
)
WITH CHECK (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
);

DROP POLICY IF EXISTS "Recebimentos fiado: tenant" ON delivery.recebimentos_fiado;
CREATE POLICY "Recebimentos fiado: tenant"
ON delivery.recebimentos_fiado FOR ALL
USING (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
)
WITH CHECK (
  delivery.is_current_user_super_admin()
  OR empresa_id = delivery.get_current_user_empresa_id()
);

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
