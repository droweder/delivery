-- ============================================================================
-- MIGRAÇÃO ETAPA 1: SINCRONIZAÇÃO DE SCHEMA & BLINDAGEM MULTI-TENANT
-- Schema: delivery
-- Script idempotente: seguro para execução no SQL Editor do Supabase em bases
-- novas ou já existentes.
-- ============================================================================

SET search_path TO delivery, public;

-- ============================================================================
-- 1. NOVAS TABELAS FALTANTES NO DDL ORIGINAL
-- ============================================================================

-- 1.1 Estrutura / Ficha Técnica de Produtos (BOM)
CREATE TABLE IF NOT EXISTS delivery.produtos_estruturas (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    produto_pai_id VARCHAR(36) NOT NULL,
    insumo_id VARCHAR(36) NOT NULL,
    quantidade_necessaria NUMERIC(12,4) NOT NULL DEFAULT 1,
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'UN',
    custo_estimado NUMERIC(10,2) DEFAULT 0.00,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS produto_pai_id VARCHAR(36);
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS insumo_id VARCHAR(36);
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS quantidade_necessaria NUMERIC(12,4) DEFAULT 1;
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS unidade_medida VARCHAR(20) DEFAULT 'UN';
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS custo_estimado NUMERIC(10,2) DEFAULT 0.00;
ALTER TABLE delivery.produtos_estruturas ADD COLUMN IF NOT EXISTS criado_em TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS idx_prod_estruturas_empresa ON delivery.produtos_estruturas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_prod_estruturas_pai ON delivery.produtos_estruturas(produto_pai_id);

-- 1.2 Ordens de Produção (OP)
CREATE TABLE IF NOT EXISTS delivery.ordens_producao (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    numero_op VARCHAR(50) NOT NULL,
    pedido_id VARCHAR(36),
    cliente_id VARCHAR(36),
    cliente_nome VARCHAR(150),
    produto_id VARCHAR(36) NOT NULL,
    produto_nome VARCHAR(150) NOT NULL,
    quantidade_planejada NUMERIC(12,3) NOT NULL DEFAULT 1,
    quantidade_produzida NUMERIC(12,3) NOT NULL DEFAULT 0,
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'UN',
    data_previsao_entrega TIMESTAMPTZ,
    status VARCHAR(30) NOT NULL DEFAULT 'PLANEJADA',
    tipo_origem VARCHAR(30) NOT NULL DEFAULT 'SOB_ENCOMENDA',
    responsavel_id VARCHAR(36),
    responsavel_nome VARCHAR(150),
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    iniciado_em TIMESTAMPTZ,
    concluido_em TIMESTAMPTZ
);
ALTER TABLE delivery.ordens_producao ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.ordens_producao ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'PLANEJADA';
CREATE INDEX IF NOT EXISTS idx_ordens_producao_empresa ON delivery.ordens_producao(empresa_id);
CREATE INDEX IF NOT EXISTS idx_ordens_producao_status ON delivery.ordens_producao(status);

-- 1.3 Insumos das Ordens de Produção
CREATE TABLE IF NOT EXISTS delivery.ordens_producao_insumos (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    ordem_producao_id VARCHAR(50) REFERENCES delivery.ordens_producao(id) ON DELETE CASCADE,
    insumo_id VARCHAR(36) NOT NULL,
    insumo_nome VARCHAR(150) NOT NULL,
    quantidade_necessaria NUMERIC(12,4) NOT NULL DEFAULT 0,
    quantidade_utilizada NUMERIC(12,4) NOT NULL DEFAULT 0,
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'UN',
    baixado BOOLEAN NOT NULL DEFAULT FALSE
);
ALTER TABLE delivery.ordens_producao_insumos ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.ordens_producao_insumos ADD COLUMN IF NOT EXISTS ordem_producao_id VARCHAR(50) REFERENCES delivery.ordens_producao(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_op_insumos_op ON delivery.ordens_producao_insumos(ordem_producao_id);
CREATE INDEX IF NOT EXISTS idx_op_insumos_empresa ON delivery.ordens_producao_insumos(empresa_id);

-- 1.4 Recebimentos / Quitações de Fiado
CREATE TABLE IF NOT EXISTS delivery.recebimentos_fiado (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    cliente_id VARCHAR(36) NOT NULL,
    cliente_nome VARCHAR(150) NOT NULL,
    valor_abatido NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    saldo_anterior NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    saldo_atual NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    forma_pagamento VARCHAR(50) NOT NULL DEFAULT 'DINHEIRO',
    usuario_responsavel VARCHAR(150),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE delivery.recebimentos_fiado ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.recebimentos_fiado ADD COLUMN IF NOT EXISTS cliente_id VARCHAR(36);
CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_empresa ON delivery.recebimentos_fiado(empresa_id);
CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_cliente ON delivery.recebimentos_fiado(cliente_id);

-- ============================================================================
-- 2. COLUNAS FALTANTES EM TABELAS EXISTENTES
-- ============================================================================

-- 2.1 PEDIDOS
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS codigo VARCHAR(50);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS entregador_nome VARCHAR(150);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS emitido_por_id VARCHAR(36);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS emitido_por_nome VARCHAR(150);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS emitido_por_perfil VARCHAR(30);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS despachado_por VARCHAR(150);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS entregue_por VARCHAR(150);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS devolvido_para_correcao BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS motivo_devolucao TEXT;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS observacao_devolucao TEXT;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS devolvido_em TIMESTAMPTZ;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS devolvido_por_id VARCHAR(36);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS devolvido_por_nome VARCHAR(150);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS concluido_em TIMESTAMPTZ;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS origem_offline BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS sincronizado BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS versao INT NOT NULL DEFAULT 1;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS cascos_recolhidos JSONB DEFAULT '[]'::jsonb;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS total_cascos_recolhidos INT DEFAULT 0;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS total_cascos_pendentes INT DEFAULT 0;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS vale_casco_gerado BOOLEAN NOT NULL DEFAULT FALSE;

-- 2.2 ITENS DO PEDIDO
ALTER TABLE delivery.itens_pedido ADD COLUMN IF NOT EXISTS vasilhames_pendentes INT DEFAULT 0;

-- 2.3 ENTREGADORES
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS pedidos_ativos_count INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS total_entregas_hoje INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS cpf VARCHAR(20);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS rg VARCHAR(20);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS cnh VARCHAR(30);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS categoria_cnh VARCHAR(10);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS validade_cnh VARCHAR(20);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS colaborador_id VARCHAR(36);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS usuario_id_vinculado VARCHAR(36);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS veiculo_id_atual VARCHAR(36);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS troco_inicial_atual NUMERIC(10,2) DEFAULT 0.00;
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS km_inicial_atual NUMERIC(10,2) DEFAULT 0;
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS turno_ativo_id VARCHAR(36);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS lat_atual NUMERIC(10,7);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS lng_atual NUMERIC(10,7);
ALTER TABLE delivery.entregadores ADD COLUMN IF NOT EXISTS ultima_atualizacao_gps TIMESTAMPTZ;

-- 2.4 CLIENTES
ALTER TABLE delivery.clientes ADD COLUMN IF NOT EXISTS saldo_devedor NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE delivery.clientes ADD COLUMN IF NOT EXISTS total_pedidos INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.clientes ADD COLUMN IF NOT EXISTS vasilhames_pendentes JSONB DEFAULT '{"P13": 0, "P20L": 0}'::jsonb;
ALTER TABLE delivery.clientes ADD COLUMN IF NOT EXISTS saldo_cashback NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE delivery.clientes ADD COLUMN IF NOT EXISTS pontos_fidelidade INT NOT NULL DEFAULT 0;

-- 2.5 PRODUTOS
ALTER TABLE delivery.produtos ADD COLUMN IF NOT EXISTS tipo_item VARCHAR(30) DEFAULT 'REVENDA';
ALTER TABLE delivery.produtos ADD COLUMN IF NOT EXISTS permite_venda_casco BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE delivery.produtos ADD COLUMN IF NOT EXISTS mais_utilizado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE delivery.produtos ADD COLUMN IF NOT EXISTS vendas_count INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.produtos ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMPTZ;

-- 2.6 MOVIMENTAÇÕES DE ESTOQUE
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS produto_nome VARCHAR(150);
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS tipo_vasilhame VARCHAR(30);
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS quantidade_cheio INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS quantidade_vazio INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS estoque_cheio_anterior INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS estoque_cheio_atual INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS estoque_vazio_anterior INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS estoque_vazio_atual INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS pedido_codigo VARCHAR(50);
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS entregador_id VARCHAR(36);
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS entregador_nome VARCHAR(150);
ALTER TABLE delivery.movimentacoes_estoque ADD COLUMN IF NOT EXISTS motivo TEXT;

-- 2.7 FECHAMENTOS DE CAIXA
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS entregador_nome VARCHAR(150);
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS pedidos_ids JSONB DEFAULT '[]'::jsonb;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS total_dinheiro_esperado NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS total_dinheiro_informado NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS total_cartao NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS diferenca_dinheiro NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS cascos_p13_recolhidos INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS cascos_p20l_recolhidos INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS cascos_p13_pendentes INT NOT NULL DEFAULT 0;
ALTER TABLE delivery.fechamentos_caixa ADD COLUMN IF NOT EXISTS cascos_p20l_pendentes INT NOT NULL DEFAULT 0;

-- ============================================================================
-- 3. REAPLICAÇÃO DE GRANTS E RECARREGAMENTO DO SCHEMA POSTGREST
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
