-- ============================================================================
-- ETAPA 10: SEGURANÇA RLS (REMOÇÃO allow_anon_*), SEARCH_PATH E ÍNDICES DE FLUXO
-- Schema: delivery
-- ============================================================================

SET search_path TO delivery, public;

-- 1. REMOVER POLÍTICAS LEGADAS allow_anon_* AGORA QUE O BACKEND USA service_role REAL
DROP POLICY IF EXISTS "allow_anon_bairros" ON delivery.bairros_taxas;
DROP POLICY IF EXISTS "allow_anon_clientes" ON delivery.clientes;
DROP POLICY IF EXISTS "allow_anon_colaboradores" ON delivery.colaboradores;
DROP POLICY IF EXISTS "allow_anon_empresas" ON delivery.empresas;
DROP POLICY IF EXISTS "allow_anon_entregadores" ON delivery.entregadores;
DROP POLICY IF EXISTS "allow_anon_fechamentos" ON delivery.fechamentos_caixa;
DROP POLICY IF EXISTS "allow_anon_hist_loc" ON delivery.historico_localizacoes;
DROP POLICY IF EXISTS "allow_anon_itens_pedido" ON delivery.itens_pedido;
DROP POLICY IF EXISTS "allow_anon_mov_estoque" ON delivery.movimentacoes_estoque;
DROP POLICY IF EXISTS "allow_anon_notif_push" ON delivery.notificacoes_push;
DROP POLICY IF EXISTS "allow_anon_ordens_producao" ON delivery.ordens_producao;
DROP POLICY IF EXISTS "allow_anon_ordens_producao_insumos" ON delivery.ordens_producao_insumos;
DROP POLICY IF EXISTS "allow_anon_pedidos" ON delivery.pedidos;
DROP POLICY IF EXISTS "allow_anon_produtos" ON delivery.produtos;
DROP POLICY IF EXISTS "allow_anon_produtos_estruturas" ON delivery.produtos_estruturas;
DROP POLICY IF EXISTS "allow_anon_push_sub" ON delivery.push_subscriptions;
DROP POLICY IF EXISTS "allow_anon_turnos" ON delivery.turnos_entregador;
DROP POLICY IF EXISTS "allow_anon_usuarios" ON delivery.usuarios;
DROP POLICY IF EXISTS "allow_anon_veiculos" ON delivery.veiculos;

-- Remover políticas permissivas sem isolamento de tenant criadas em scripts iniciais
DROP POLICY IF EXISTS "Permitir leitura de bairros" ON delivery.bairros_taxas;
DROP POLICY IF EXISTS "Permitir leitura de clientes" ON delivery.clientes;
DROP POLICY IF EXISTS "Permitir leitura de entregadores" ON delivery.entregadores;
DROP POLICY IF EXISTS "Permitir leitura de empresas para autenticados" ON delivery.empresas;
DROP POLICY IF EXISTS "Permitir leitura de pedidos" ON delivery.pedidos;
DROP POLICY IF EXISTS "Permitir leitura de itens do pedido" ON delivery.itens_pedido;
DROP POLICY IF EXISTS "Permitir leitura de produtos" ON delivery.produtos;

-- 2. FIXAR search_path NAS FUNÇÕES AUXILIARES DO SCHEMA delivery (segurança Supabase Advisor)
ALTER FUNCTION delivery.get_current_user_empresa_id() SET search_path = delivery, public;
ALTER FUNCTION delivery.is_current_user_super_admin() SET search_path = delivery, public;
ALTER FUNCTION delivery.get_role_holder_at_date(character varying, timestamp with time zone) SET search_path = delivery, public;

-- 3. GARANTIR COLUNAS E ÍNDICES DE RASTREIO PÚBLICO, ROTA, PIX E CAIXA BALCÃO
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS rastreio_token VARCHAR(64);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS ordem_rota INTEGER;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS etapa_rota VARCHAR(30);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS aceito_entregador_em TIMESTAMPTZ;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS chegada_cliente_em TIMESTAMPTZ;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS pix_txid VARCHAR(80);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS pix_copia_cola TEXT;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS pix_status VARCHAR(30);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS caixa_balcao_id VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_pedidos_rastreio_token ON delivery.pedidos(rastreio_token) WHERE rastreio_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pedidos_caixa_balcao_id ON delivery.pedidos(caixa_balcao_id) WHERE caixa_balcao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_caixas_balcao_empresa_status ON delivery.caixas_balcao(empresa_id, status);
