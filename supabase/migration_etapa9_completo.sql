-- Migration Etapa 9: Correções estruturais e novas funcionalidades não-fiscais do MoveDelivery
-- Idempotente. Aplicável via Supabase SQL Editor ou MCP apply_migration.

SET search_path TO delivery, public;

-- 1. Novas tabelas de persistência operacional, financeira e SaaS (sem escopo fiscal)

CREATE TABLE IF NOT EXISTS delivery.recebimentos_fiado (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  cliente_id character varying NOT NULL REFERENCES delivery.clientes(id) ON DELETE CASCADE,
  cliente_nome character varying,
  pedido_id character varying,
  valor numeric(12,2) NOT NULL DEFAULT 0,
  forma_pagamento character varying NOT NULL DEFAULT 'DINHEIRO',
  observacao text,
  usuario_id character varying,
  usuario_nome character varying,
  caixa_balcao_id character varying,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.sync_queue_audit (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  sync_key character varying NOT NULL UNIQUE,
  entregador_id character varying,
  pedido_id character varying,
  operacao character varying NOT NULL,
  status character varying NOT NULL DEFAULT 'PROCESSADO',
  payload jsonb DEFAULT '{}'::jsonb,
  processado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.pedidos_eventos (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  pedido_id character varying NOT NULL REFERENCES delivery.pedidos(id) ON DELETE CASCADE,
  tipo character varying NOT NULL,
  descricao text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  usuario_id character varying,
  usuario_nome character varying,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.audit_logs (
  id character varying PRIMARY KEY,
  empresa_id character varying REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  usuario_id character varying,
  usuario_nome character varying,
  acao character varying NOT NULL,
  entidade character varying NOT NULL,
  entidade_id character varying,
  detalhes jsonb DEFAULT '{}'::jsonb,
  ip character varying,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.caixas_balcao (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  operador_id character varying,
  operador_nome character varying,
  status character varying NOT NULL DEFAULT 'ABERTO',
  saldo_inicial numeric(12,2) NOT NULL DEFAULT 0,
  total_suprimentos numeric(12,2) NOT NULL DEFAULT 0,
  total_sangrias numeric(12,2) NOT NULL DEFAULT 0,
  total_dinheiro_vendas numeric(12,2) NOT NULL DEFAULT 0,
  total_pix_vendas numeric(12,2) NOT NULL DEFAULT 0,
  total_cartao_vendas numeric(12,2) NOT NULL DEFAULT 0,
  total_fiado_recebido numeric(12,2) NOT NULL DEFAULT 0,
  saldo_esperado_dinheiro numeric(12,2) NOT NULL DEFAULT 0,
  saldo_informado_dinheiro numeric(12,2),
  diferenca_dinheiro numeric(12,2),
  justificativa_divergencia text,
  movimentacoes jsonb DEFAULT '[]'::jsonb,
  aberto_em timestamp with time zone NOT NULL DEFAULT now(),
  fechado_em timestamp with time zone,
  fechado_por_nome character varying,
  observacoes text
);

CREATE TABLE IF NOT EXISTS delivery.compras_estoque (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  fornecedor_nome character varying NOT NULL,
  numero_referencia character varying,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  valor_total numeric(12,2) NOT NULL DEFAULT 0,
  forma_pagamento character varying DEFAULT 'PIX',
  gerar_conta_pagar boolean NOT NULL DEFAULT false,
  data_vencimento date,
  status character varying NOT NULL DEFAULT 'CONCLUIDA',
  observacoes text,
  usuario_nome character varying,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.contas_pagar (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  descricao character varying NOT NULL,
  categoria character varying NOT NULL DEFAULT 'OUTROS',
  fornecedor_nome character varying,
  valor numeric(12,2) NOT NULL DEFAULT 0,
  data_vencimento date NOT NULL,
  data_pagamento date,
  forma_pagamento character varying,
  status character varying NOT NULL DEFAULT 'PENDENTE',
  compra_id character varying,
  veiculo_id character varying,
  recorrente boolean NOT NULL DEFAULT false,
  observacoes text,
  criado_por_nome character varying,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.cupons_desconto (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  codigo character varying NOT NULL,
  tipo character varying NOT NULL DEFAULT 'PERCENTUAL',
  valor numeric(12,2) NOT NULL DEFAULT 0,
  pedido_minimo numeric(12,2) NOT NULL DEFAULT 0,
  limite_usos integer,
  usos_atuais integer NOT NULL DEFAULT 0,
  valido_ate timestamp with time zone,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.extratos_cashback (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  cliente_id character varying NOT NULL REFERENCES delivery.clientes(id) ON DELETE CASCADE,
  pedido_id character varying,
  tipo character varying NOT NULL DEFAULT 'CREDITO',
  valor numeric(12,2) NOT NULL DEFAULT 0,
  saldo_apos numeric(12,2) NOT NULL DEFAULT 0,
  descricao text,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.comodatos_vasilhames (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  cliente_id character varying NOT NULL REFERENCES delivery.clientes(id) ON DELETE CASCADE,
  cliente_nome character varying,
  tipo_registro character varying NOT NULL DEFAULT 'COMODATO',
  tipo_vasilhame character varying NOT NULL,
  produto_id character varying,
  quantidade_contratada integer NOT NULL DEFAULT 0,
  quantidade_saldo integer NOT NULL DEFAULT 0,
  valor_caucao_ou_pago numeric(12,2) NOT NULL DEFAULT 0,
  status character varying NOT NULL DEFAULT 'ATIVO',
  observacoes text,
  criado_em timestamp with time zone NOT NULL DEFAULT now(),
  atualizado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.frota_abastecimentos (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  veiculo_id character varying NOT NULL REFERENCES delivery.veiculos(id) ON DELETE CASCADE,
  veiculo_placa character varying,
  entregador_id character varying,
  entregador_nome character varying,
  litros numeric(10,3) NOT NULL DEFAULT 0,
  valor_total numeric(12,2) NOT NULL DEFAULT 0,
  km_odometro numeric(12,1) NOT NULL DEFAULT 0,
  consumo_kml numeric(10,2),
  posto character varying,
  conta_pagar_id character varying,
  data_abastecimento timestamp with time zone NOT NULL DEFAULT now(),
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.frota_manutencoes (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  veiculo_id character varying NOT NULL REFERENCES delivery.veiculos(id) ON DELETE CASCADE,
  veiculo_placa character varying,
  tipo character varying NOT NULL DEFAULT 'PREVENTIVA',
  descricao text NOT NULL,
  oficina character varying,
  valor_total numeric(12,2) NOT NULL DEFAULT 0,
  km_odometro numeric(12,1) NOT NULL DEFAULT 0,
  proximo_km_revisao numeric(12,1),
  status character varying NOT NULL DEFAULT 'CONCLUIDA',
  conta_pagar_id character varying,
  data_manutencao timestamp with time zone NOT NULL DEFAULT now(),
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery.faturas_saas (
  id character varying PRIMARY KEY,
  empresa_id character varying NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
  empresa_nome character varying,
  competencia character varying NOT NULL,
  valor numeric(12,2) NOT NULL DEFAULT 0,
  vencimento date NOT NULL,
  status character varying NOT NULL DEFAULT 'PENDENTE',
  metodo_pagamento character varying DEFAULT 'PIX',
  pix_copia_cola text,
  external_id character varying,
  pago_em timestamp with time zone,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

-- 2. Colunas aditivas em tabelas existentes

ALTER TABLE delivery.pedidos
  ADD COLUMN IF NOT EXISTS rastreio_token character varying,
  ADD COLUMN IF NOT EXISTS origem_canal character varying DEFAULT 'PDV',
  ADD COLUMN IF NOT EXISTS etapa_rota character varying,
  ADD COLUMN IF NOT EXISTS ordem_rota integer,
  ADD COLUMN IF NOT EXISTS aceito_entregador_em timestamp with time zone,
  ADD COLUMN IF NOT EXISTS chegada_cliente_em timestamp with time zone,
  ADD COLUMN IF NOT EXISTS comprovante_entrega jsonb,
  ADD COLUMN IF NOT EXISTS cascos_recolhidos jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS total_cascos_recolhidos integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_cascos_pendentes integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vale_casco_gerado boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS valor_casco_cobrado numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cupom_codigo character varying,
  ADD COLUMN IF NOT EXISTS desconto_cupom numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pix_txid character varying,
  ADD COLUMN IF NOT EXISTS pix_copia_cola text,
  ADD COLUMN IF NOT EXISTS pix_status character varying,
  ADD COLUMN IF NOT EXISTS cancelado_em timestamp with time zone,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text,
  ADD COLUMN IF NOT EXISTS data_vencimento_fiado date,
  ADD COLUMN IF NOT EXISTS caixa_balcao_id character varying;

ALTER TABLE delivery.empresas
  ADD COLUMN IF NOT EXISTS slug character varying,
  ADD COLUMN IF NOT EXISTS chave_pix character varying,
  ADD COLUMN IF NOT EXISTS nome_recebedor_pix character varying,
  ADD COLUMN IF NOT EXISTS cidade_pix character varying,
  ADD COLUMN IF NOT EXISTS webhook_whatsapp_url text,
  ADD COLUMN IF NOT EXISTS webhook_whatsapp_token text,
  ADD COLUMN IF NOT EXISTS assinatura_status character varying DEFAULT 'ATIVA',
  ADD COLUMN IF NOT EXISTS proximo_vencimento date,
  ADD COLUMN IF NOT EXISTS gateway_customer_id character varying,
  ADD COLUMN IF NOT EXISTS gateway_subscription_id character varying,
  ADD COLUMN IF NOT EXISTS permissoes_custom_perfil jsonb DEFAULT '{}'::jsonb;

ALTER TABLE delivery.usuarios
  ADD COLUMN IF NOT EXISTS token_version integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS reset_token_hash character varying,
  ADD COLUMN IF NOT EXISTS reset_token_expira_em timestamp with time zone;

ALTER TABLE delivery.fechamentos_caixa
  ADD COLUMN IF NOT EXISTS turno_id character varying,
  ADD COLUMN IF NOT EXISTS total_cartao_debito numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_cartao_credito numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_fiado numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cascos_p45_recolhidos integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cascos_p45_pendentes integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS justificativa_divergencia text,
  ADD COLUMN IF NOT EXISTS romaneio_resumo jsonb;

ALTER TABLE delivery.pedidos
  ADD COLUMN IF NOT EXISTS tempo_estimado_min integer DEFAULT 30;

ALTER TABLE delivery.entregadores
  ADD COLUMN IF NOT EXISTS capacidade_p45 integer DEFAULT 4;

ALTER TABLE delivery.produtos
  ADD COLUMN IF NOT EXISTS codigo_barras character varying,
  ADD COLUMN IF NOT EXISTS preco_balcao numeric(12,2),
  ADD COLUMN IF NOT EXISTS preco_atacado numeric(12,2),
  ADD COLUMN IF NOT EXISTS qtd_minima_atacado integer,
  ADD COLUMN IF NOT EXISTS eh_combo boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS itens_combo jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS gera_op_automatica boolean DEFAULT false;

-- Índices úteis
CREATE INDEX IF NOT EXISTS idx_pedidos_rastreio_token ON delivery.pedidos(rastreio_token);
CREATE INDEX IF NOT EXISTS idx_empresas_slug ON delivery.empresas(slug);
CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_empresa ON delivery.recebimentos_fiado(empresa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_pedidos_eventos_pedido ON delivery.pedidos_eventos(pedido_id, criado_em ASC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_empresa ON delivery.audit_logs(empresa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_contas_pagar_empresa ON delivery.contas_pagar(empresa_id, data_vencimento ASC);
CREATE INDEX IF NOT EXISTS idx_cupons_desconto_empresa_cod ON delivery.cupons_desconto(empresa_id, codigo);

-- 3. RLS + Policies multi-tenant nas novas tabelas

DO $$
DECLARE
  t text;
  pol text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'recebimentos_fiado',
    'sync_queue_audit',
    'pedidos_eventos',
    'audit_logs',
    'caixas_balcao',
    'compras_estoque',
    'contas_pagar',
    'cupons_desconto',
    'extratos_cashback',
    'comodatos_vasilhames',
    'frota_abastecimentos',
    'frota_manutencoes',
    'faturas_saas'
  ]
  LOOP
    EXECUTE format('ALTER TABLE delivery.%I ENABLE ROW LEVEL SECURITY', t);
    pol := t || '_tenant_isolation';
    EXECUTE format('DROP POLICY IF EXISTS %I ON delivery.%I', pol, t);
    EXECUTE format(
      'CREATE POLICY %I ON delivery.%I FOR ALL TO authenticated USING (delivery.is_current_user_super_admin() OR empresa_id = delivery.get_current_user_empresa_id())',
      pol,
      t
    );
  END LOOP;
END $$;

GRANT ALL ON ALL TABLES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
