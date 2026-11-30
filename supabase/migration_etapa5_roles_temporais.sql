-- ============================================================================
-- MIGRAÇÃO ETAPA 5: CARGOS (ROLES) & OCUPAÇÃO TEMPORAL (USER_ROLE_ASSIGNMENTS)
-- Schema: delivery (PostgreSQL / Supabase)
-- Objetivo: Desacoplar responsabilidades operacionais de pessoas para cargos,
--           permitindo continuidade operacional e rastreabilidade histórica.
-- ============================================================================

SET search_path TO delivery, public;

-- 1. TABELA DE CARGOS (ROLES / POSITIONS)
CREATE TABLE IF NOT EXISTS delivery.roles (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    department VARCHAR(80),
    quantidade_vagas INT NOT NULL DEFAULT 1 CHECK (quantidade_vagas >= 1),
    permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (empresa_id, name)
);

ALTER TABLE delivery.roles ADD COLUMN IF NOT EXISTS quantidade_vagas INT NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_roles_empresa ON delivery.roles(empresa_id);
CREATE INDEX IF NOT EXISTS idx_roles_active ON delivery.roles(empresa_id, is_active);

-- 2. TABELA DE LINHA DO TEMPO DE OCUPAÇÃO (USER ROLE ASSIGNMENTS)
CREATE TABLE IF NOT EXISTS delivery.user_role_assignments (
    id VARCHAR(36) PRIMARY KEY,
    empresa_id VARCHAR(36) NOT NULL REFERENCES delivery.empresas(id) ON DELETE CASCADE,
    role_id VARCHAR(36) NOT NULL REFERENCES delivery.roles(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES delivery.usuarios(id) ON DELETE CASCADE,
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NULL,
    assignment_type VARCHAR(20) NOT NULL DEFAULT 'titular'
        CHECK (assignment_type IN ('titular', 'interino', 'transicao')),
    notes TEXT,
    created_by_user_id VARCHAR(36) REFERENCES delivery.usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_user_role_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

-- Remove índice antigo de 1 titular único caso já tenha sido criado,
-- pois agora um cargo pode ter N vagas (quantidade_vagas >= 1).
DROP INDEX IF EXISTS delivery.uq_role_single_active_titular;

CREATE INDEX IF NOT EXISTS idx_ura_role_dates
    ON delivery.user_role_assignments(role_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_ura_user_active
    ON delivery.user_role_assignments(user_id, end_date);
CREATE INDEX IF NOT EXISTS idx_ura_empresa
    ON delivery.user_role_assignments(empresa_id);

-- 3. ADAPTAÇÃO DE TABELAS OPERACIONAIS EXISTENTES
-- 3.1 Ordens de Produção: responsabilidade vinculada ao cargo + auditoria de execução
ALTER TABLE delivery.ordens_producao
    ADD COLUMN IF NOT EXISTS role_id VARCHAR(36) REFERENCES delivery.roles(id) ON DELETE SET NULL;
ALTER TABLE delivery.ordens_producao
    ADD COLUMN IF NOT EXISTS created_by_user_id VARCHAR(36);
ALTER TABLE delivery.ordens_producao
    ADD COLUMN IF NOT EXISTS executed_by_user_id VARCHAR(36);
CREATE INDEX IF NOT EXISTS idx_ordens_producao_role ON delivery.ordens_producao(role_id);

-- 3.2 Pedidos: cargo dono opcional (para filas/pendências de correção)
ALTER TABLE delivery.pedidos
    ADD COLUMN IF NOT EXISTS owner_role_id VARCHAR(36) REFERENCES delivery.roles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_pedidos_owner_role ON delivery.pedidos(owner_role_id);

-- 3.3 Movimentações de Estoque & Recebimentos Fiado: auditoria por user_id
ALTER TABLE delivery.movimentacoes_estoque
    ADD COLUMN IF NOT EXISTS executed_by_user_id VARCHAR(36);
ALTER TABLE delivery.recebimentos_fiado
    ADD COLUMN IF NOT EXISTS executed_by_user_id VARCHAR(36);

-- 3.4 Colaboradores: data de demissão
ALTER TABLE delivery.colaboradores
    ADD COLUMN IF NOT EXISTS data_demissao VARCHAR(20);

-- 4. FUNÇÃO SQL DE RESOLUÇÃO TEMPORAL DE RESPONSABILIDADE
CREATE OR REPLACE FUNCTION delivery.get_role_holder_at_date(
    p_role_id VARCHAR(36),
    p_target_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
)
RETURNS TABLE (
    assignment_id VARCHAR(36),
    role_id VARCHAR(36),
    user_id VARCHAR(36),
    user_name VARCHAR(150),
    assignment_type VARCHAR(20),
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        ura.id AS assignment_id,
        ura.role_id,
        ura.user_id,
        u.nome AS user_name,
        ura.assignment_type,
        ura.start_date,
        ura.end_date
    FROM delivery.user_role_assignments ura
    JOIN delivery.usuarios u ON u.id = ura.user_id
    WHERE ura.role_id = p_role_id
      AND ura.start_date <= p_target_date
      AND (ura.end_date IS NULL OR ura.end_date >= p_target_date)
    ORDER BY
        CASE ura.assignment_type
            WHEN 'titular' THEN 1
            WHEN 'interino' THEN 2
            ELSE 3
        END,
        ura.start_date DESC
    LIMIT 1;
END;
$$ LANGUAGE plpgsql STABLE;

-- 5. RLS POLICIES PARA AS NOVAS TABELAS
-- Garante que as funções auxiliares multi-tenant existam mesmo se rls_policies.sql não tiver sido rodado antes
CREATE OR REPLACE FUNCTION delivery.get_current_user_empresa_id()
RETURNS VARCHAR(36) AS $$
  SELECT empresa_id FROM delivery.usuarios WHERE id = auth.uid()::text LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION delivery.is_current_user_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM delivery.usuarios WHERE id = auth.uid()::text AND perfil = 'SUPER_ADMIN'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

ALTER TABLE delivery.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery.user_role_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Roles: isolamento por empresa" ON delivery.roles;
CREATE POLICY "Roles: isolamento por empresa"
ON delivery.roles FOR ALL
TO authenticated
USING (
    delivery.is_current_user_super_admin() OR empresa_id = delivery.get_current_user_empresa_id()
);

DROP POLICY IF EXISTS "Assignments: isolamento por empresa" ON delivery.user_role_assignments;
CREATE POLICY "Assignments: isolamento por empresa"
ON delivery.user_role_assignments FOR ALL
TO authenticated
USING (
    delivery.is_current_user_super_admin() OR empresa_id = delivery.get_current_user_empresa_id()
);

-- 6. BACKFILL IDEMPOTENTE DOS USUÁRIOS ATUAIS PARA CARGOS INICIAIS
BEGIN;

-- 6.1 Cria cargos distintos por empresa a partir de usuarios.cargo (ou perfil) com quantidade_vagas proporcional
INSERT INTO delivery.roles (id, empresa_id, name, department, quantidade_vagas, permissions, is_active, created_at)
SELECT DISTINCT ON (u.empresa_id, COALESCE(NULLIF(TRIM(u.cargo), ''), u.perfil))
    'role_' || substr(md5(u.empresa_id || ':' || COALESCE(NULLIF(TRIM(u.cargo), ''), u.perfil)), 1, 20) AS id,
    u.empresa_id,
    COALESCE(NULLIF(TRIM(u.cargo), ''), u.perfil) AS name,
    CASE u.perfil
        WHEN 'ADMIN' THEN 'Diretoria'
        WHEN 'GERENTE' THEN 'Operações'
        WHEN 'ATENDENTE_PDV' THEN 'Comercial / PDV'
        WHEN 'ENTREGADOR' THEN 'Logística'
        ELSE 'Geral'
    END AS department,
    GREATEST(1, (
        SELECT COUNT(*)::int
        FROM delivery.usuarios u2
        WHERE u2.empresa_id = u.empresa_id
          AND u2.ativo = TRUE
          AND COALESCE(NULLIF(TRIM(u2.cargo), ''), u2.perfil) = COALESCE(NULLIF(TRIM(u.cargo), ''), u.perfil)
    )) AS quantidade_vagas,
    COALESCE(u.permissoes, '{}'::jsonb) AS permissions,
    TRUE AS is_active,
    CURRENT_TIMESTAMP AS created_at
FROM delivery.usuarios u
WHERE u.empresa_id IS NOT NULL
ORDER BY u.empresa_id, COALESCE(NULLIF(TRIM(u.cargo), ''), u.perfil), u.criado_em ASC
ON CONFLICT (empresa_id, name) DO UPDATE
SET quantidade_vagas = GREATEST(delivery.roles.quantidade_vagas, EXCLUDED.quantidade_vagas);

-- 6.1b Garante que qualquer cargo informado em delivery.colaboradores também exista em delivery.roles
INSERT INTO delivery.roles (id, empresa_id, name, department, quantidade_vagas, permissions, is_active, created_at)
SELECT DISTINCT ON (c.empresa_id, TRIM(c.cargo))
    'role_' || substr(md5(c.empresa_id || ':' || TRIM(c.cargo)), 1, 20) AS id,
    c.empresa_id,
    TRIM(c.cargo) AS name,
    'Operações' AS department,
    GREATEST(1, (
        SELECT COUNT(*)::int
        FROM delivery.colaboradores c2
        WHERE c2.empresa_id = c.empresa_id
          AND c2.status = 'ATIVO'
          AND TRIM(c2.cargo) = TRIM(c.cargo)
    )) AS quantidade_vagas,
    '{}'::jsonb AS permissions,
    TRUE AS is_active,
    CURRENT_TIMESTAMP AS created_at
FROM delivery.colaboradores c
WHERE c.empresa_id IS NOT NULL
  AND NULLIF(TRIM(c.cargo), '') IS NOT NULL
ORDER BY c.empresa_id, TRIM(c.cargo), c.criado_em ASC
ON CONFLICT (empresa_id, name) DO UPDATE
SET quantidade_vagas = GREATEST(delivery.roles.quantidade_vagas, EXCLUDED.quantidade_vagas);

-- 6.2 Vincula TODOS os usuários ativos aos seus respectivos cargos iniciais (respeitando múltiplas vagas)
INSERT INTO delivery.user_role_assignments (
    id, empresa_id, role_id, user_id, start_date, end_date, assignment_type, notes, created_by_user_id, created_at
)
SELECT
    'ura_' || substr(md5(r.id || ':' || u.id), 1, 20) AS id,
    u.empresa_id,
    r.id AS role_id,
    u.id AS user_id,
    COALESCE(u.criado_em, CURRENT_TIMESTAMP) AS start_date,
    NULL AS end_date,
    'titular' AS assignment_type,
    'Migração inicial automática de usuário para cargo' AS notes,
    NULL AS created_by_user_id,
    CURRENT_TIMESTAMP AS created_at
FROM delivery.usuarios u
JOIN delivery.roles r
  ON r.empresa_id = u.empresa_id
 AND r.name = COALESCE(NULLIF(TRIM(u.cargo), ''), u.perfil)
WHERE u.empresa_id IS NOT NULL
  AND u.ativo = TRUE
  AND NOT EXISTS (
      SELECT 1
      FROM delivery.user_role_assignments existing
      WHERE existing.user_id = u.id
        AND existing.end_date IS NULL
  )
ON CONFLICT DO NOTHING;

-- 6.3 Backfill em ordens_producao: preserva created_by_user_id e associa role_id do responsável atual
UPDATE delivery.ordens_producao op
SET
    created_by_user_id = COALESCE(op.created_by_user_id, op.responsavel_id),
    role_id = COALESCE(
        op.role_id,
        (
            SELECT ura.role_id
            FROM delivery.user_role_assignments ura
            WHERE ura.user_id = op.responsavel_id
              AND ura.end_date IS NULL
            ORDER BY ura.start_date DESC
            LIMIT 1
        )
    )
WHERE op.responsavel_id IS NOT NULL;

COMMIT;

-- 7. GRANTS
GRANT ALL ON ALL TABLES IN SCHEMA delivery TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA delivery TO anon, authenticated, service_role;
