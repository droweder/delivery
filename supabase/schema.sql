-- ============================================================================
-- SUPABASE POSTGRESQL PRODUCTION DDL SCHEMA
-- Schema Dedicado: "delivery"
-- Sistema de Gestão de Disk Entrega & Conveniência
-- ============================================================================

-- 0. EXTENSÕES NECESSÁRIAS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. CRIAÇÃO DO SCHEMA
CREATE SCHEMA IF NOT EXISTS delivery;
SET search_path TO delivery, public;

-- ============================================================================
-- 1.1 PERMISSÕES DE ACESSO DO POSTGREST (OBRIGATÓRIO NO SUPABASE PARA SCHEMAS PERSONALIZADOS)
-- ============================================================================
GRANT USAGE ON SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA delivery GRANT ALL ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery GRANT ALL ON SEQUENCES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery GRANT ALL ON ROUTINES TO authenticated, service_role;

-- ============================================================================
-- 2. TABELAS PRINCIPAIS
-- ============================================================================

-- 2.1 EMPRESAS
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
    observacoes TEXT,
    modulos_ativos JSONB,
    configuracoes JSONB DEFAULT '{}'::jsonb,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_acesso TIMESTAMPTZ
);

ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS cep VARCHAR(10);
ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS numero VARCHAR(20);
ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS bairro VARCHAR(100);
ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS complemento VARCHAR(100);
ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS observacoes TEXT;
ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS modulos_ativos JSONB;
ALTER TABLE delivery.empresas ADD COLUMN IF NOT EXISTS configuracoes JSONB DEFAULT '{}'::jsonb;

-- 2.2 USUÁRIOS E CONTROLE DE ACESSO RBAC
CREATE TABLE IF NOT EXISTS delivery.usuarios (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    login VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(150),
    senha VARCHAR(255),
    telefone VARCHAR(20),
    perfil VARCHAR(30) NOT NULL DEFAULT 'ATENDENTE_PDV',
    cargo VARCHAR(100),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    pin_acesso VARCHAR(10),
    entregador_id_vinculado VARCHAR(36),
    permissoes JSONB NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_acesso TIMESTAMPTZ
);

ALTER TABLE delivery.usuarios ADD COLUMN IF NOT EXISTS entregador_id_vinculado VARCHAR(36);

-- 2.3 BAIRROS E TAXAS DE ENTREGA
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

-- 2.4 PRODUTOS E VASILHAMES
CREATE TABLE IF NOT EXISTS delivery.produtos (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(50) NOT NULL,
    nome VARCHAR(150) NOT NULL,
    marca VARCHAR(100),
    tipo_item VARCHAR(30) DEFAULT 'REVENDA',
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'UN',
    categoria VARCHAR(50) NOT NULL DEFAULT 'GAS',
    tipo_vasilhame VARCHAR(30) NOT NULL DEFAULT 'P13',
    preco_recarga NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    preco_completo NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    preco_custo NUMERIC(10,2),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    estoque_atual INT NOT NULL DEFAULT 0,
    estoque_cheio INT DEFAULT 0,
    estoque_vazio INT DEFAULT 0,
    estoque_minimo INT NOT NULL DEFAULT 5,
    imagem_url TEXT,
    permite_venda_casco BOOLEAN NOT NULL DEFAULT FALSE,
    mais_utilizado BOOLEAN NOT NULL DEFAULT FALSE,
    vendas_count INT NOT NULL DEFAULT 0,
    atualizado_em TIMESTAMPTZ
);

-- 2.5 CLIENTES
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
    vasilhames_pendentes JSONB DEFAULT '{"P13": 0, "P20L": 0}'::jsonb,
    vasilhames_com_cliente JSONB DEFAULT '{"P13": 0, "P20L": 0, "P45": 0}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO'
);

-- 2.6 ENTREGADORES
CREATE TABLE IF NOT EXISTS delivery.entregadores (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    telefone VARCHAR(20) NOT NULL,
    veiculo VARCHAR(50) NOT NULL,
    placa VARCHAR(20) NOT NULL,
    capacidade_p13 INT NOT NULL DEFAULT 10,
    capacidade_p20l INT NOT NULL DEFAULT 10,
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

-- 2.7 PEDIDOS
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
    status VARCHAR(30) NOT NULL DEFAULT 'RECEBIDO',
    origem VARCHAR(30) NOT NULL DEFAULT 'WHATSAPP',
    itens JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00,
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
    emitido_por_id VARCHAR(36),
    emitido_por_nome VARCHAR(150),
    emitido_por_perfil VARCHAR(30),
    despachado_por VARCHAR(150),
    entregue_por VARCHAR(150),
    devolvido_para_correcao BOOLEAN NOT NULL DEFAULT FALSE,
    motivo_devolucao TEXT,
    devolvido_em TIMESTAMPTZ,
    devolvido_por_id VARCHAR(36),
    devolvido_por_nome VARCHAR(150),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    despachado_em TIMESTAMPTZ,
    entregue_em TIMESTAMPTZ,
    concluido_em TIMESTAMPTZ,
    sincronizado BOOLEAN NOT NULL DEFAULT TRUE,
    versao INT NOT NULL DEFAULT 1
);

ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS pagamentos_previstos JSONB DEFAULT '[]'::jsonb;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS pagamentos_realizados JSONB DEFAULT '[]'::jsonb;
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS tipo_entrega VARCHAR(20) DEFAULT 'IMEDIATA';
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS data_hora_entrega_agendada TIMESTAMPTZ;

-- 2.8 ITENS DO PEDIDO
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
    vasilhames_recolhidos_reais INT,
    vasilhames_pendentes INT DEFAULT 0
);

-- 2.9 MOVIMENTAÇÕES DE ESTOQUE
CREATE TABLE IF NOT EXISTS delivery.movimentacoes_estoque (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    produto_id VARCHAR(36) REFERENCES delivery.produtos(id) ON DELETE CASCADE,
    produto_nome VARCHAR(150),
    tipo_vasilhame VARCHAR(30),
    tipo_movimentacao VARCHAR(50) NOT NULL,
    quantidade INT NOT NULL,
    quantidade_cheio INT NOT NULL DEFAULT 0,
    quantidade_vazio INT NOT NULL DEFAULT 0,
    estoque_anterior INT NOT NULL DEFAULT 0,
    estoque_atual INT NOT NULL DEFAULT 0,
    estoque_cheio_anterior INT NOT NULL DEFAULT 0,
    estoque_cheio_atual INT NOT NULL DEFAULT 0,
    estoque_vazio_anterior INT NOT NULL DEFAULT 0,
    estoque_vazio_atual INT NOT NULL DEFAULT 0,
    pedido_id VARCHAR(36),
    pedido_codigo VARCHAR(50),
    entregador_id VARCHAR(36),
    entregador_nome VARCHAR(150),
    usuario_responsavel VARCHAR(150),
    motivo TEXT,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2.10 FECHAMENTOS DE CAIXA
CREATE TABLE IF NOT EXISTS delivery.fechamentos_caixa (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    entregador_id VARCHAR(36) REFERENCES delivery.entregadores(id) ON DELETE CASCADE,
    entregador_nome VARCHAR(150),
    pedidos_ids JSONB DEFAULT '[]'::jsonb,
    data_inicio TIMESTAMPTZ NOT NULL,
    data_fim TIMESTAMPTZ NOT NULL,
    total_entregas INT NOT NULL DEFAULT 0,
    total_dinheiro_esperado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_dinheiro_informado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_cartao NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_pix NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    diferenca_dinheiro NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    cascos_p13_recolhidos INT NOT NULL DEFAULT 0,
    cascos_p20l_recolhidos INT NOT NULL DEFAULT 0,
    cascos_p13_pendentes INT NOT NULL DEFAULT 0,
    cascos_p20l_pendentes INT NOT NULL DEFAULT 0,
    vasilhames_pendentes JSONB DEFAULT '{"P13": 0, "P20L": 0, "P45": 0}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'FECHADO',
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2.11 HISTÓRICO DE LOCALIZAÇÕES (RASTREAMENTO GPS / TELEMETRIA)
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

-- 2.12 WEB PUSH SUBSCRIPTIONS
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

-- 2.13 NOTIFICAÇÕES PUSH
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

-- 2.14 VEÍCULOS (FROTA)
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

-- 2.15 COLABORADORES (RH / EQUIPE)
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
    cargo VARCHAR(100) NOT NULL DEFAULT 'Entregador de Rota',
    usuario_id_vinculado VARCHAR(36),
    veiculo_id_atual VARCHAR(36),
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2.16 TURNOS DE ENTREGADOR (JORNADAS / TROCO INICIAL / KM)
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

-- 2.18 ESTRUTURA / FICHA TÉCNICA DE PRODUTOS (BOM)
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
CREATE INDEX IF NOT EXISTS idx_prod_estruturas_empresa ON delivery.produtos_estruturas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_prod_estruturas_pai ON delivery.produtos_estruturas(produto_pai_id);

-- 2.19 ORDENS DE PRODUÇÃO (OP)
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

-- 2.20 INSUMOS DAS ORDENS DE PRODUÇÃO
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

-- 2.22 MÓDULOS CONTRATADOS POR EMPRESA
-- O catálogo fica no código. modulo_codigo não aponta para uma tabela.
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
ALTER TABLE delivery.empresa_modulos ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_empresa_modulos_empresa ON delivery.empresa_modulos(empresa_id);

-- 2.23 COMERCIALIZAÇÃO: SOLICITAÇÕES DE UPGRADE & EVENTOS DE BILLING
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
ALTER TABLE delivery.solicitacoes_upgrade ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE;
ALTER TABLE delivery.solicitacoes_upgrade ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'PENDENTE';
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
ALTER TABLE delivery.billing_eventos ADD COLUMN IF NOT EXISTS empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_billing_eventos_empresa ON delivery.billing_eventos(empresa_id);

-- 2.20 CAIXA DO BALCÃO (sessão do operador no PDV)
CREATE TABLE IF NOT EXISTS delivery.caixas_balcao (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    operador_id VARCHAR(36),
    operador_nome VARCHAR(150),
    status VARCHAR(20) NOT NULL DEFAULT 'ABERTO',
    saldo_inicial NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_suprimentos NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_sangrias NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_dinheiro_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_pix_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_cartao_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_cartao_debito_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_cartao_credito_vendas NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    total_fiado_recebido NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    saldo_esperado_dinheiro NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    saldo_informado_dinheiro NUMERIC(10,2),
    total_pix_informado NUMERIC(10,2),
    total_cartao_debito_informado NUMERIC(10,2),
    total_cartao_credito_informado NUMERIC(10,2),
    total_fiado_informado NUMERIC(10,2),
    diferenca_dinheiro NUMERIC(10,2),
    diferenca_pix NUMERIC(10,2),
    diferenca_cartao_debito NUMERIC(10,2),
    diferenca_cartao_credito NUMERIC(10,2),
    diferenca_fiado NUMERIC(10,2),
    diferenca_total NUMERIC(10,2),
    justificativa_divergencia TEXT,
    movimentacoes JSONB DEFAULT '[]'::jsonb,
    aberto_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechado_em TIMESTAMPTZ,
    fechado_por_nome VARCHAR(150),
    autorizado_fechamento_por_id VARCHAR(36),
    observacoes TEXT
);
CREATE INDEX IF NOT EXISTS idx_caixas_balcao_empresa_status ON delivery.caixas_balcao(empresa_id, status);
CREATE INDEX IF NOT EXISTS idx_caixas_balcao_operador ON delivery.caixas_balcao(operador_id, status);

CREATE TABLE IF NOT EXISTS delivery.recebimentos_fiado (
    id VARCHAR(50) PRIMARY KEY,
    empresa_id VARCHAR(36) REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    cliente_id VARCHAR(36) NOT NULL,
    cliente_nome VARCHAR(150),
    pedido_id VARCHAR(36),
    valor NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    valor_abatido NUMERIC(10,2),
    saldo_anterior NUMERIC(10,2),
    saldo_atual NUMERIC(10,2),
    forma_pagamento VARCHAR(50) NOT NULL DEFAULT 'DINHEIRO',
    observacao TEXT,
    usuario_id VARCHAR(36),
    usuario_nome VARCHAR(150),
    usuario_responsavel VARCHAR(150),
    caixa_balcao_id VARCHAR(50),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_empresa ON delivery.recebimentos_fiado(empresa_id);
CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_cliente ON delivery.recebimentos_fiado(cliente_id);
CREATE INDEX IF NOT EXISTS idx_recebimentos_fiado_caixa ON delivery.recebimentos_fiado(caixa_balcao_id);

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
CREATE UNIQUE INDEX IF NOT EXISTS uq_reservas_carrinho_empresa_session ON delivery.reservas_carrinho(empresa_id, session_id);
CREATE INDEX IF NOT EXISTS idx_reservas_carrinho_expires ON delivery.reservas_carrinho(expires_at);

ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS caixa_balcao_id VARCHAR(50);
ALTER TABLE delivery.pedidos ADD COLUMN IF NOT EXISTS sessao_caixa_id VARCHAR(50);
CREATE INDEX IF NOT EXISTS idx_pedidos_caixa_balcao ON delivery.pedidos(caixa_balcao_id);

-- 3. REAPLICAÇÃO DE GRANTS APÓS CRIAÇÃO DAS TABELAS
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO anon, authenticated, service_role;

