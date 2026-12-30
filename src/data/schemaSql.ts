// ============================================================================
// SUPABASE POSTGRESQL PRODUCTION DDL SCHEMA (SCHEMA: delivery)
// Espelho fiel do schema real consolidado (schema.sql + etapas 1 a 9)
// ============================================================================

export const SQL_SCHEMA_POSTGRESQL = `-- ============================================================================
-- SUPABASE POSTGRESQL PRODUCTION DDL SCHEMA
-- Schema Dedicado: "delivery"
-- Sistema de Gestão de Disk Entrega & Conveniência (Água, Gás e Bebidas)
-- ============================================================================

-- 0. EXTENSÕES NECESSÁRIAS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. CRIAÇÃO DO SCHEMA
CREATE SCHEMA IF NOT EXISTS delivery;
SET search_path TO delivery, public;

-- 1.1 PERMISSÕES DE ACESSO DO POSTGREST
GRANT USAGE ON SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA delivery GRANT ALL ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery GRANT ALL ON SEQUENCES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery GRANT ALL ON ROUTINES TO authenticated, service_role;

-- 2. TABELAS PRINCIPAIS

-- 2.1 EMPRESAS / UNIDADES MULTI-TENANT
CREATE TABLE IF NOT EXISTS delivery.empresas (
    id VARCHAR(36) PRIMARY KEY,
    razao_social VARCHAR(200) NOT NULL,
    nome_fantasia VARCHAR(150) NOT NULL,
    cnpj VARCHAR(20),
    telefone VARCHAR(20),
    email VARCHAR(150),
    cep VARCHAR(10),
    cidade VARCHAR(100),
    estado VARCHAR(2),
    endereco TEXT,
    numero VARCHAR(20),
    bairro VARCHAR(100),
    complemento VARCHAR(100),
    plano VARCHAR(20) NOT NULL DEFAULT 'BASICO',
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
    limite_usuarios INT NOT NULL DEFAULT 5,
    limite_pedidos_mes INT NOT NULL DEFAULT 1000,
    valor_mensalidade NUMERIC(10,2) NOT NULL DEFAULT 99.00,
    total_pedidos_realizados INT NOT NULL DEFAULT 0,
    observacoes TEXT,
    modulos_ativos JSONB,
    configuracoes JSONB DEFAULT '{}'::jsonb,
    slug VARCHAR(120),
    chave_pix VARCHAR(150),
    nome_recebedor_pix VARCHAR(150),
    cidade_pix VARCHAR(100),
    webhook_whatsapp_url TEXT,
    webhook_whatsapp_token TEXT,
    assinatura_status VARCHAR(30) DEFAULT 'ATIVA',
    proximo_vencimento DATE,
    gateway_customer_id VARCHAR(120),
    gateway_subscription_id VARCHAR(120),
    permissoes_custom_perfil JSONB DEFAULT '{}'::jsonb,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_acesso TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_empresas_slug ON delivery.empresas(slug);

-- 2.2 USUÁRIOS E CONTROLE DE ACESSO RBAC
CREATE TABLE IF NOT EXISTS delivery.usuarios (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    login VARCHAR(80) NOT NULL UNIQUE,
    email VARCHAR(150),
    senha VARCHAR(255),
    telefone VARCHAR(20),
    perfil VARCHAR(30) NOT NULL DEFAULT 'ATENDENTE_PDV',
    cargo VARCHAR(100),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    pin_acesso VARCHAR(10),
    entregador_id_vinculado VARCHAR(36),
    permissoes JSONB NOT NULL DEFAULT '{}'::jsonb,
    token_version INT NOT NULL DEFAULT 1,
    reset_token_hash VARCHAR(128),
    reset_token_expira_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_acesso TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_usuarios_empresa ON delivery.usuarios(empresa_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_login ON delivery.usuarios(login);

-- 2.3 CARGOS (ROLES) & OCUPAÇÃO TEMPORAL
CREATE TABLE IF NOT EXISTS delivery.roles (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    department VARCHAR(80),
    quantidade_vagas INT NOT NULL DEFAULT 1 CHECK (quantidade_vagas >= 1),
    permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    realiza_entregas BOOLEAN NOT NULL DEFAULT FALSE,
    atua_na_producao BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (empresa_id, name)
);

CREATE INDEX IF NOT EXISTS idx_roles_empresa ON delivery.roles(empresa_id);
CREATE INDEX IF NOT EXISTS idx_roles_active ON delivery.roles(empresa_id, is_active);

CREATE TABLE IF NOT EXISTS delivery.user_role_assignments (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    role_id VARCHAR(36) NOT NULL REFERENCES delivery.roles(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES delivery.usuarios(id) ON DELETE CASCADE,
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NULL,
    assignment_type VARCHAR(20) NOT NULL DEFAULT 'titular' CHECK (assignment_type IN ('titular', 'interino', 'transicao')),
    notes TEXT,
    created_by_user_id VARCHAR(36) REFERENCES delivery.usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_user_role_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_ura_role_dates ON delivery.user_role_assignments(role_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_ura_user_active ON delivery.user_role_assignments(user_id, end_date);
CREATE INDEX IF NOT EXISTS idx_ura_empresa ON delivery.user_role_assignments(empresa_id);

-- 2.4 BAIRROS E TAXAS DE ENTREGA
CREATE TABLE IF NOT EXISTS delivery.bairros_taxas (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    nome VARCHAR(100) NOT NULL,
    taxa NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    taxa_entrega NUMERIC(10,2),
    prazo_estimado INT NOT NULL DEFAULT 25,
    tempo_medio_min INT,
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
    ativo BOOLEAN DEFAULT TRUE
);

-- 2.5 PRODUTOS E VASILHAMES
CREATE TABLE IF NOT EXISTS delivery.produtos (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(50) NOT NULL,
    codigo_barras VARCHAR(60),
    nome VARCHAR(150) NOT NULL,
    marca VARCHAR(100),
    tipo_item VARCHAR(30) DEFAULT 'REVENDA',
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'UN',
    categoria VARCHAR(50) NOT NULL DEFAULT 'GAS',
    tipo_vasilhame VARCHAR(30) NOT NULL DEFAULT 'P13',
    preco_recarga NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    preco_completo NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    preco_balcao NUMERIC(12,2),
    preco_atacado NUMERIC(12,2),
    qtd_minima_atacado INT,
    preco_custo NUMERIC(10,2),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    estoque_atual INT NOT NULL DEFAULT 0,
    estoque_cheio INT DEFAULT 0,
    estoque_vazio INT DEFAULT 0,
    estoque_minimo INT NOT NULL DEFAULT 5,
    imagem_url TEXT,
    permite_venda_casco BOOLEAN NOT NULL DEFAULT FALSE,
    mais_utilizado BOOLEAN NOT NULL DEFAULT FALSE,
    eh_combo BOOLEAN NOT NULL DEFAULT FALSE,
    itens_combo JSONB DEFAULT '[]'::jsonb,
    gera_op_automatica BOOLEAN NOT NULL DEFAULT FALSE,
    vendas_count INT NOT NULL DEFAULT 0,
    atualizado_em TIMESTAMPTZ
);

-- 2.6 CLIENTES
CREATE TABLE IF NOT EXISTS delivery.clientes (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    cpf_cnpj VARCHAR(20),
    nome VARCHAR(150) NOT NULL,
    telefone VARCHAR(20) NOT NULL,
    email VARCHAR(150),
    cep VARCHAR(10),
    endereco VARCHAR(255) NOT NULL,
    numero VARCHAR(20) NOT NULL,
    complemento VARCHAR(100),
    bairro_id VARCHAR(36),
    bairro_nome VARCHAR(100),
    cidade VARCHAR(100) NOT NULL,
    estado VARCHAR(2) NOT NULL,
    referencia TEXT,
    lat NUMERIC(10,7),
    lng NUMERIC(10,7),
    saldo_devedor NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    limite_credito NUMERIC(10,2),
    pedido_recorrente JSONB,
    total_pedidos INT NOT NULL DEFAULT 0,
    saldo_cashback NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    pontos_fidelidade INT NOT NULL DEFAULT 0,
    vasilhames_pendentes JSONB DEFAULT '{"P13": 0, "P20L": 0, "P45": 0}'::jsonb,
    vasilhames_com_cliente JSONB DEFAULT '{"P13": 0, "P20L": 0, "P45": 0}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO'
);

-- 2.7 ENTREGADORES
CREATE TABLE IF NOT EXISTS delivery.entregadores (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    telefone VARCHAR(20) NOT NULL,
    veiculo VARCHAR(50) NOT NULL,
    placa VARCHAR(20) NOT NULL,
    capacidade_p13 INT NOT NULL DEFAULT 10,
    capacidade_p20l INT NOT NULL DEFAULT 10,
    capacidade_p45 INT DEFAULT 4,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    lat NUMERIC(10,7),
    lng NUMERIC(10,7),
    ultima_localizacao TIMESTAMPTZ,
    bateria INT,
    status VARCHAR(20) NOT NULL DEFAULT 'DISPONIVEL',
    pedidos_ativos_count INT NOT NULL DEFAULT 0,
    total_entregas_hoje INT NOT NULL DEFAULT 0,
    cpf VARCHAR(20),
    rg VARCHAR(20),
    cnh VARCHAR(30),
    categoria_cnh VARCHAR(10),
    validade_cnh VARCHAR(20),
    colaborador_id VARCHAR(36),
    usuario_id_vinculado VARCHAR(36),
    veiculo_id_atual VARCHAR(36),
    troco_inicial_atual NUMERIC(10,2) DEFAULT 0.00,
    km_inicial_atual NUMERIC(10,2) DEFAULT 0,
    turno_ativo_id VARCHAR(36),
    lat_atual NUMERIC(10,7),
    lng_atual NUMERIC(10,7),
    ultima_atualizacao_gps TIMESTAMPTZ
);

-- 2.8 PEDIDOS & ITENS
CREATE TABLE IF NOT EXISTS delivery.pedidos (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(50),
    numero_pedido VARCHAR(50) NOT NULL,
    cliente_id VARCHAR(36) REFERENCES delivery.clientes(id) ON DELETE SET NULL,
    cliente JSONB,
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE SET NULL,
    entregador_nome VARCHAR(150),
    entregador JSONB,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDENTE',
    origem VARCHAR(30) NOT NULL DEFAULT 'PDV',
    origem_canal VARCHAR(30) DEFAULT 'PDV',
    rastreio_token VARCHAR(64),
    itens JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    cupom_codigo VARCHAR(60),
    desconto_cupom NUMERIC(12,2) DEFAULT 0.00,
    cashback_ganho NUMERIC(12,2) DEFAULT 0.00,
    total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    forma_pagamento VARCHAR(50) NOT NULL DEFAULT 'DINHEIRO',
    forma_pagamento_prevista VARCHAR(50),
    pagamentos_previstos JSONB DEFAULT '[]'::jsonb,
    forma_pagamento_realizada VARCHAR(50),
    pagamentos_realizados JSONB DEFAULT '[]'::jsonb,
    tipo_entrega VARCHAR(20) NOT NULL DEFAULT 'IMEDIATA',
    data_hora_entrega_agendada TIMESTAMPTZ,
    troco_para NUMERIC(10,2),
    valor_recebido NUMERIC(10,2),
    observacoes TEXT,
    tempo_estimado_min INT NOT NULL DEFAULT 30,
    etapa_rota VARCHAR(30),
    ordem_rota INT,
    aceito_entregador_em TIMESTAMPTZ,
    chegada_cliente_em TIMESTAMPTZ,
    comprovante_entrega JSONB,
    cascos_recolhidos JSONB DEFAULT '[]'::jsonb,
    total_cascos_recolhidos INT DEFAULT 0,
    total_cascos_pendentes INT DEFAULT 0,
    vale_casco_gerado BOOLEAN DEFAULT FALSE,
    valor_casco_cobrado NUMERIC(12,2) DEFAULT 0.00,
    pix_txid VARCHAR(100),
    pix_copia_cola TEXT,
    pix_status VARCHAR(20),
    emitido_por_id VARCHAR(36),
    emitido_por_nome VARCHAR(150),
    emitido_por_perfil VARCHAR(30),
    despachado_por VARCHAR(150),
    entregue_por VARCHAR(150),
    devolvido_para_correcao BOOLEAN NOT NULL DEFAULT FALSE,
    motivo_devolucao TEXT,
    observacao_devolucao TEXT,
    devolvido_em TIMESTAMPTZ,
    devolvido_por_id VARCHAR(36),
    devolvido_por_nome VARCHAR(150),
    cancelado_em TIMESTAMPTZ,
    motivo_cancelamento TEXT,
    data_vencimento_fiado DATE,
    caixa_balcao_id VARCHAR(36),
    owner_role_id VARCHAR(36) REFERENCES delivery.roles(id) ON DELETE SET NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    despachado_em TIMESTAMPTZ,
    entregue_em TIMESTAMPTZ,
    concluido_em TIMESTAMPTZ,
    origem_offline BOOLEAN NOT NULL DEFAULT FALSE,
    sincronizado BOOLEAN NOT NULL DEFAULT TRUE,
    versao INT NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_pedidos_rastreio_token ON delivery.pedidos(rastreio_token);
CREATE INDEX IF NOT EXISTS idx_pedidos_owner_role ON delivery.pedidos(owner_role_id);

CREATE TABLE IF NOT EXISTS delivery.itens_pedido (
    id VARCHAR(36) PRIMARY KEY,
    pedido_id VARCHAR(36) REFERENCES delivery.pedidos(id) ON DELETE CASCADE,
    produto_id VARCHAR(36) REFERENCES delivery.produtos(id) ON DELETE RESTRICT,
    nome_produto VARCHAR(150) NOT NULL,
    categoria VARCHAR(50) NOT NULL,
    tipo_vasilhame VARCHAR(30) NOT NULL,
    tipo_venda VARCHAR(30) NOT NULL,
    quantidade INT NOT NULL,
    preco_unitario NUMERIC(10,2) NOT NULL,
    subtotal NUMERIC(10,2) NOT NULL,
    vasilhames_recolhidos_esperados INT NOT NULL DEFAULT 0,
    vasilhames_recolhidos_reais INT DEFAULT 0,
    vasilhames_pendentes INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS delivery.pedidos_eventos (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    pedido_id VARCHAR(36) NOT NULL REFERENCES delivery.pedidos(id) ON DELETE CASCADE,
    tipo VARCHAR(60) NOT NULL,
    descricao TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    usuario_id VARCHAR(36),
    usuario_nome VARCHAR(150),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pedidos_eventos_pedido ON delivery.pedidos_eventos(pedido_id, criado_em ASC);

-- 2.9 ESTOQUE, COMPRAS & VASILHAMES
CREATE TABLE IF NOT EXISTS delivery.movimentacoes_estoque (
    id VARCHAR(50) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    produto_id VARCHAR(36) REFERENCES delivery.produtos(id) ON DELETE CASCADE,
    produto_nome VARCHAR(150),
    tipo_vasilhame VARCHAR(30),
    tipo_movimentacao VARCHAR(50) NOT NULL,
    quantidade NUMERIC(12,3) NOT NULL DEFAULT 0,
    quantidade_cheio NUMERIC(12,3) NOT NULL DEFAULT 0,
    quantidade_vazio INT NOT NULL DEFAULT 0,
    estoque_anterior NUMERIC(12,3) NOT NULL DEFAULT 0,
    estoque_atual NUMERIC(12,3) NOT NULL DEFAULT 0,
    estoque_cheio_anterior NUMERIC(12,3) NOT NULL DEFAULT 0,
    estoque_cheio_atual NUMERIC(12,3) NOT NULL DEFAULT 0,
    estoque_vazio_anterior INT NOT NULL DEFAULT 0,
    estoque_vazio_atual INT NOT NULL DEFAULT 0,
    pedido_id VARCHAR(36),
    pedido_codigo VARCHAR(50),
    entregador_id VARCHAR(36),
    entregador_nome VARCHAR(150),
    usuario_responsavel VARCHAR(150),
    executed_by_user_id VARCHAR(36),
    motivo TEXT,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.compras_estoque (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    fornecedor_nome VARCHAR(150) NOT NULL,
    numero_referencia VARCHAR(80),
    itens JSONB NOT NULL DEFAULT '[]'::jsonb,
    valor_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    forma_pagamento VARCHAR(40) DEFAULT 'PIX',
    gerar_conta_pagar BOOLEAN NOT NULL DEFAULT FALSE,
    data_vencimento DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'CONCLUIDA',
    observacoes TEXT,
    usuario_nome VARCHAR(150),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.comodatos_vasilhames (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    cliente_id VARCHAR(36) NOT NULL REFERENCES delivery.clientes(id) ON DELETE CASCADE,
    cliente_nome VARCHAR(150),
    tipo_registro VARCHAR(30) NOT NULL DEFAULT 'COMODATO',
    tipo_vasilhame VARCHAR(20) NOT NULL,
    produto_id VARCHAR(36),
    quantidade_contratada INT NOT NULL DEFAULT 0,
    quantidade_saldo INT NOT NULL DEFAULT 0,
    valor_caucao_ou_pago NUMERIC(12,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2.10 FINANCEIRO (CAIXA BALCÃO, ACERTO, FIADO, CONTAS A PAGAR, CUPONS, CASHBACK)
CREATE TABLE IF NOT EXISTS delivery.fechamentos_caixa (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    turno_id VARCHAR(36),
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE CASCADE,
    entregador_nome VARCHAR(150),
    pedidos_ids JSONB DEFAULT '[]'::jsonb,
    data_inicio TIMESTAMPTZ NOT NULL,
    data_fim TIMESTAMPTZ NOT NULL,
    total_entregas INT NOT NULL DEFAULT 0,
    total_dinheiro_esperado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_dinheiro_informado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_cartao NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_cartao_debito NUMERIC(12,2) DEFAULT 0.00,
    total_cartao_credito NUMERIC(12,2) DEFAULT 0.00,
    total_pix NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_fiado NUMERIC(12,2) DEFAULT 0.00,
    diferenca_dinheiro NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    cascos_p13_recolhidos INT NOT NULL DEFAULT 0,
    cascos_p20l_recolhidos INT NOT NULL DEFAULT 0,
    cascos_p45_recolhidos INT DEFAULT 0,
    cascos_p13_pendentes INT NOT NULL DEFAULT 0,
    cascos_p20l_pendentes INT NOT NULL DEFAULT 0,
    cascos_p45_pendentes INT DEFAULT 0,
    vasilhames_pendentes JSONB DEFAULT '{"P13": 0, "P20L": 0, "P45": 0}'::jsonb,
    justificativa_divergencia TEXT,
    romaneio_resumo JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'CONCLUIDO',
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.caixas_balcao (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    operador_id VARCHAR(36),
    operador_nome VARCHAR(150),
    status VARCHAR(20) NOT NULL DEFAULT 'ABERTO',
    saldo_inicial NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_suprimentos NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_sangrias NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_dinheiro_vendas NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_pix_vendas NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_cartao_vendas NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_fiado_recebido NUMERIC(12,2) NOT NULL DEFAULT 0,
    saldo_esperado_dinheiro NUMERIC(12,2) NOT NULL DEFAULT 0,
    saldo_informado_dinheiro NUMERIC(12,2),
    diferenca_dinheiro NUMERIC(12,2),
    justificativa_divergencia TEXT,
    movimentacoes JSONB DEFAULT '[]'::jsonb,
    aberto_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechado_em TIMESTAMPTZ,
    fechado_por_nome VARCHAR(150),
    observacoes TEXT
);

CREATE TABLE IF NOT EXISTS delivery.recebimentos_fiado (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    cliente_id VARCHAR(36) NOT NULL REFERENCES delivery.clientes(id) ON DELETE CASCADE,
    cliente_nome VARCHAR(150),
    pedido_id VARCHAR(36),
    valor NUMERIC(12,2) NOT NULL DEFAULT 0,
    forma_pagamento VARCHAR(40) NOT NULL DEFAULT 'DINHEIRO',
    observacao TEXT,
    usuario_id VARCHAR(36),
    usuario_nome VARCHAR(150),
    executed_by_user_id VARCHAR(36),
    caixa_balcao_id VARCHAR(60),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_empresa ON delivery.recebimentos_fiado(empresa_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS delivery.contas_pagar (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    descricao VARCHAR(200) NOT NULL,
    categoria VARCHAR(40) NOT NULL DEFAULT 'OUTROS',
    fornecedor_nome VARCHAR(150),
    valor NUMERIC(12,2) NOT NULL DEFAULT 0,
    data_vencimento DATE NOT NULL,
    data_pagamento DATE,
    forma_pagamento VARCHAR(40),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    compra_id VARCHAR(60),
    veiculo_id VARCHAR(36),
    recorrente BOOLEAN NOT NULL DEFAULT FALSE,
    observacoes TEXT,
    criado_por_nome VARCHAR(150),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contas_pagar_empresa ON delivery.contas_pagar(empresa_id, data_vencimento ASC);

CREATE TABLE IF NOT EXISTS delivery.cupons_desconto (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(60) NOT NULL,
    tipo VARCHAR(20) NOT NULL DEFAULT 'PERCENTUAL',
    valor NUMERIC(12,2) NOT NULL DEFAULT 0,
    pedido_minimo NUMERIC(12,2) NOT NULL DEFAULT 0,
    limite_usos INT,
    usos_atuais INT NOT NULL DEFAULT 0,
    valido_ate TIMESTAMPTZ,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cupons_desconto_empresa_cod ON delivery.cupons_desconto(empresa_id, codigo);

CREATE TABLE IF NOT EXISTS delivery.extratos_cashback (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    cliente_id VARCHAR(36) NOT NULL REFERENCES delivery.clientes(id) ON DELETE CASCADE,
    pedido_id VARCHAR(36),
    tipo VARCHAR(20) NOT NULL DEFAULT 'CREDITO',
    valor NUMERIC(12,2) NOT NULL DEFAULT 0,
    saldo_apos NUMERIC(12,2) NOT NULL DEFAULT 0,
    descricao TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2.11 TELEMETRIA GPS, PUSH & AUDITORIA DE SYNC OFFLINE
CREATE TABLE IF NOT EXISTS delivery.historico_localizacoes (
    id VARCHAR(50) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE CASCADE,
    entregador_nome VARCHAR(150),
    lat NUMERIC(10,7) NOT NULL,
    lng NUMERIC(10,7) NOT NULL,
    velocidade_kmh NUMERIC(5,2),
    bateria_nivel INT,
    precisao_metros NUMERIC(6,2),
    pedido_id_em_andamento VARCHAR(36),
    pedido_codigo_em_andamento VARCHAR(50),
    status_entregador VARCHAR(20) DEFAULT 'EM_ROTA',
    timestamp TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hist_loc_entregador_data ON delivery.historico_localizacoes(entregador_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS delivery.push_subscriptions (
    id VARCHAR(50) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT,
    auth_key TEXT,
    plataforma VARCHAR(20) NOT NULL DEFAULT 'WEB',
    user_agent TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.notificacoes_push (
    id VARCHAR(50) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE CASCADE,
    pedido_id VARCHAR(36),
    pedido_codigo VARCHAR(50),
    titulo VARCHAR(150) NOT NULL,
    corpo TEXT NOT NULL,
    tipo VARCHAR(30) NOT NULL DEFAULT 'NOVO_PEDIDO',
    prioridade VARCHAR(20) NOT NULL DEFAULT 'ALTA',
    canal VARCHAR(30) NOT NULL DEFAULT 'SUPABASE_REALTIME',
    valor_total NUMERIC(10,2),
    bairro_nome VARCHAR(100),
    endereco VARCHAR(250),
    itens_resumo TEXT,
    lida BOOLEAN NOT NULL DEFAULT FALSE,
    payload_json JSONB,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.sync_queue_audit (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    sync_key VARCHAR(120) NOT NULL UNIQUE,
    entregador_id VARCHAR(36),
    pedido_id VARCHAR(36),
    operacao VARCHAR(60) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PROCESSADO',
    payload JSONB DEFAULT '{}'::jsonb,
    processado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2.12 FROTA, RH & JORNADAS
CREATE TABLE IF NOT EXISTS delivery.veiculos (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    placa VARCHAR(20) NOT NULL,
    modelo VARCHAR(100) NOT NULL,
    tipo VARCHAR(30) NOT NULL DEFAULT 'MOTO',
    ano INT,
    cor VARCHAR(30),
    km_atual NUMERIC(10,2) NOT NULL DEFAULT 0,
    km_ultima_revisao NUMERIC(10,2),
    status VARCHAR(20) NOT NULL DEFAULT 'DISPONIVEL',
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.frota_abastecimentos (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    veiculo_id VARCHAR(36) NOT NULL REFERENCES delivery.veiculos(id) ON DELETE CASCADE,
    veiculo_placa VARCHAR(20),
    entregador_id VARCHAR(36),
    entregador_nome VARCHAR(150),
    litros NUMERIC(10,3) NOT NULL DEFAULT 0,
    valor_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    km_odometro NUMERIC(12,1) NOT NULL DEFAULT 0,
    consumo_kml NUMERIC(10,2),
    posto VARCHAR(120),
    conta_pagar_id VARCHAR(60),
    data_abastecimento TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.frota_manutencoes (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    veiculo_id VARCHAR(36) NOT NULL REFERENCES delivery.veiculos(id) ON DELETE CASCADE,
    veiculo_placa VARCHAR(20),
    tipo VARCHAR(30) NOT NULL DEFAULT 'PREVENTIVA',
    descricao TEXT NOT NULL,
    oficina VARCHAR(150),
    valor_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    km_odometro NUMERIC(12,1) NOT NULL DEFAULT 0,
    proximo_km_revisao NUMERIC(12,1),
    status VARCHAR(20) NOT NULL DEFAULT 'CONCLUIDA',
    conta_pagar_id VARCHAR(60),
    data_manutencao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.colaboradores (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    cpf VARCHAR(20),
    rg VARCHAR(20),
    cnh VARCHAR(30),
    categoria_cnh VARCHAR(10),
    validade_cnh VARCHAR(20),
    telefone VARCHAR(20),
    email VARCHAR(150),
    endereco TEXT,
    bairro VARCHAR(100),
    cidade VARCHAR(100),
    data_nascimento VARCHAR(20),
    data_admissao VARCHAR(20),
    data_demissao VARCHAR(20),
    cargo VARCHAR(100) NOT NULL DEFAULT 'Entregador de Rota',
    tipo_vinculo VARCHAR(20) NOT NULL DEFAULT 'CLT',
    atua_como_entregador BOOLEAN NOT NULL DEFAULT FALSE,
    usuario_id_vinculado VARCHAR(36),
    veiculo_id_atual VARCHAR(36),
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.turnos_entregador (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE CASCADE,
    entregador_nome VARCHAR(150) NOT NULL,
    colaborador_id VARCHAR(36),
    usuario_id VARCHAR(36),
    veiculo_id VARCHAR(36),
    veiculo_placa VARCHAR(20),
    veiculo_modelo VARCHAR(100),
    data_hora_abertura TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    troco_inicial NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    km_inicial NUMERIC(10,2) NOT NULL DEFAULT 0,
    data_hora_fechamento TIMESTAMPTZ,
    km_final NUMERIC(10,2),
    km_rodados NUMERIC(10,2),
    total_entregas_realizadas INT DEFAULT 0,
    total_dinheiro_vendas NUMERIC(10,2) DEFAULT 0.00,
    total_pix_vendas NUMERIC(10,2) DEFAULT 0.00,
    total_cartao_vendas NUMERIC(10,2) DEFAULT 0.00,
    total_prazo_vendas NUMERIC(10,2) DEFAULT 0.00,
    total_dinheiro_esperado_com_troco NUMERIC(10,2) DEFAULT 0.00,
    total_dinheiro_informado NUMERIC(10,2) DEFAULT 0.00,
    diferenca_dinheiro NUMERIC(10,2) DEFAULT 0.00,
    cascos_p13_recolhidos INT DEFAULT 0,
    cascos_p20l_recolhidos INT DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'EM_ANDAMENTO',
    observacoes TEXT,
    fechamento_caixa_id VARCHAR(36)
);

-- 2.13 PRODUÇÃO & FICHA TÉCNICA (BOM)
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

CREATE INDEX IF NOT EXISTS idx_prod_estruturas_empresa ON delivery.produtos_estruturas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_prod_estruturas_pai ON delivery.produtos_estruturas(produto_pai_id);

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
    role_id VARCHAR(36) REFERENCES delivery.roles(id) ON DELETE SET NULL,
    responsavel_id VARCHAR(36),
    responsavel_nome VARCHAR(150),
    created_by_user_id VARCHAR(36),
    executed_by_user_id VARCHAR(36),
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    iniciado_em TIMESTAMPTZ,
    concluido_em TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ordens_producao_empresa ON delivery.ordens_producao(empresa_id);
CREATE INDEX IF NOT EXISTS idx_ordens_producao_status ON delivery.ordens_producao(status);
CREATE INDEX IF NOT EXISTS idx_ordens_producao_role ON delivery.ordens_producao(role_id);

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

CREATE INDEX IF NOT EXISTS idx_op_insumos_op ON delivery.ordens_producao_insumos(ordem_producao_id);
CREATE INDEX IF NOT EXISTS idx_op_insumos_empresa ON delivery.ordens_producao_insumos(empresa_id);

-- 2.14 SAAS, BILLING, FATURAS & AUDITORIA GLOBAL
CREATE TABLE IF NOT EXISTS delivery.empresa_modulos (
    id VARCHAR(80) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    modulo_codigo VARCHAR(50) NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    origem VARCHAR(20) NOT NULL DEFAULT 'PLANO',
    preco_negociado NUMERIC(10,2),
    valido_ate TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (empresa_id, modulo_codigo)
);

CREATE INDEX IF NOT EXISTS idx_empresa_modulos_empresa ON delivery.empresa_modulos(empresa_id);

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

CREATE INDEX IF NOT EXISTS idx_solicitacoes_upgrade_empresa ON delivery.solicitacoes_upgrade(empresa_id);
CREATE INDEX IF NOT EXISTS idx_solicitacoes_upgrade_status ON delivery.solicitacoes_upgrade(status);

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

CREATE INDEX IF NOT EXISTS idx_billing_eventos_empresa ON delivery.billing_eventos(empresa_id);

CREATE TABLE IF NOT EXISTS delivery.faturas_saas (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    empresa_nome VARCHAR(150),
    competencia VARCHAR(20) NOT NULL,
    valor NUMERIC(12,2) NOT NULL DEFAULT 0,
    vencimento DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    metodo_pagamento VARCHAR(30) DEFAULT 'PIX',
    pix_copia_cola TEXT,
    external_id VARCHAR(120),
    pago_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery.audit_logs (
    id VARCHAR(60) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    usuario_id VARCHAR(36),
    usuario_nome VARCHAR(150),
    acao VARCHAR(80) NOT NULL,
    entidade VARCHAR(80) NOT NULL,
    entidade_id VARCHAR(60),
    detalhes JSONB DEFAULT '{}'::jsonb,
    ip VARCHAR(60),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_empresa ON delivery.audit_logs(empresa_id, criado_em DESC);

-- 3. REAPLICAÇÃO DE GRANTS
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO authenticated, service_role;
`;

export const SQL_TRIGGER_ESTOQUE = `-- ============================================================================
-- TRIGGERS DE ATUALIZAÇÃO E INTEGRAÇÃO SUPABASE REALTIME
-- ============================================================================

CREATE OR REPLACE FUNCTION delivery.fn_disparar_push_atribuicao_supabase()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente_nome VARCHAR(150);
    v_cliente_bairro VARCHAR(100);
    v_cliente_endereco VARCHAR(200);
    v_codigo VARCHAR(50);
BEGIN
    IF NEW.status = 'EM_ROTA' AND (OLD.status IS NULL OR OLD.status != 'EM_ROTA') AND NEW.entregador_id IS NOT NULL THEN
        v_codigo := COALESCE(NEW.codigo, NEW.numero_pedido, NEW.id);

        SELECT c.nome, c.endereco, COALESCE(b.nome, c.bairro_nome, 'Bairro')
        INTO v_cliente_nome, v_cliente_endereco, v_cliente_bairro
        FROM delivery.clientes c
        LEFT JOIN delivery.bairros_taxas b ON b.id = c.bairro_id
        WHERE c.id = NEW.cliente_id;

        INSERT INTO delivery.notificacoes_push (
            empresa_id,
            entregador_id,
            pedido_id,
            pedido_codigo,
            titulo,
            corpo,
            tipo,
            prioridade,
            canal,
            valor_total,
            bairro_nome,
            endereco,
            payload_json
        ) VALUES (
            NEW.empresa_id,
            NEW.entregador_id,
            NEW.id,
            v_codigo,
            '🔔 Novo Pedido ' || v_codigo || ' Atribuído!',
            COALESCE(v_cliente_nome, 'Cliente') || ' • ' || COALESCE(v_cliente_endereco, '') || ' • Total: R$ ' || TO_CHAR(NEW.total, 'FM999G990D00'),
            'NOVO_PEDIDO',
            'ALTA',
            'SUPABASE_REALTIME',
            NEW.total,
            v_cliente_bairro,
            v_cliente_endereco,
            json_build_object(
                'pedido_id', NEW.id,
                'codigo_pedido', v_codigo,
                'total', NEW.total,
                'bairro', v_cliente_bairro
            )
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_notificar_atribuicao_pedido ON delivery.pedidos;
CREATE TRIGGER trg_notificar_atribuicao_pedido
AFTER UPDATE OF status, entregador_id ON delivery.pedidos
FOR EACH ROW
EXECUTE FUNCTION delivery.fn_disparar_push_atribuicao_supabase();
`;
