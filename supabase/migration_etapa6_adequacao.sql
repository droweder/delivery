-- Adequação operacional: limite de fiado, RLS nas tabelas que ficaram de fora
-- e fechamento do papel anon no schema delivery.
-- O app continua pelo backend com service_role.

SET search_path TO delivery, public;

ALTER TABLE delivery.clientes
  ADD COLUMN IF NOT EXISTS limite_credito NUMERIC(10,2);

-- Tabelas com empresa_id
DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'historico_localizacoes',
    'notificacoes_push',
    'veiculos',
    'colaboradores',
    'turnos_entregador',
    'produtos_estruturas',
    'ordens_producao',
    'ordens_producao_insumos',
    'recebimentos_fiado',
    'empresa_modulos',
    'solicitacoes_upgrade',
    'billing_eventos',
    'roles',
    'user_role_assignments'
  ]
  LOOP
    IF to_regclass('delivery.' || tabela) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE delivery.%I ENABLE ROW LEVEL SECURITY', tabela);
    END IF;
  END LOOP;
  IF to_regclass('delivery.push_subscriptions') IS NOT NULL THEN
    ALTER TABLE delivery.push_subscriptions ENABLE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('delivery.sync_queue_audit') IS NOT NULL THEN
    ALTER TABLE delivery.sync_queue_audit ENABLE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('delivery.modulos_catalogo') IS NOT NULL THEN
    ALTER TABLE delivery.modulos_catalogo ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

-- Políticas por empresa_id
DO $$
DECLARE
  tabela text;
  nome text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'historico_localizacoes',
    'notificacoes_push',
    'veiculos',
    'colaboradores',
    'turnos_entregador',
    'produtos_estruturas',
    'ordens_producao',
    'ordens_producao_insumos',
    'recebimentos_fiado',
    'empresa_modulos',
    'solicitacoes_upgrade',
    'billing_eventos',
    'roles',
    'user_role_assignments'
  ]
  LOOP
    IF to_regclass('delivery.' || tabela) IS NOT NULL THEN
      nome := tabela || '_tenant';
      EXECUTE format('DROP POLICY IF EXISTS %I ON delivery.%I', nome, tabela);
      EXECUTE format(
        'CREATE POLICY %I ON delivery.%I FOR ALL TO authenticated USING (delivery.is_current_user_super_admin() OR empresa_id = delivery.get_current_user_empresa_id()) WITH CHECK (delivery.is_current_user_super_admin() OR empresa_id = delivery.get_current_user_empresa_id())',
        nome,
        tabela
      );
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS push_subscriptions_tenant ON delivery.push_subscriptions;
CREATE POLICY push_subscriptions_tenant
ON delivery.push_subscriptions FOR ALL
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

DO $$
BEGIN
  IF to_regclass('delivery.sync_queue_audit') IS NOT NULL THEN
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
  END IF;

  IF to_regclass('delivery.modulos_catalogo') IS NOT NULL THEN
    DROP POLICY IF EXISTS modulos_catalogo_leitura ON delivery.modulos_catalogo;
    CREATE POLICY modulos_catalogo_leitura
    ON delivery.modulos_catalogo FOR SELECT
    TO authenticated
    USING (true);

    DROP POLICY IF EXISTS modulos_catalogo_escrita ON delivery.modulos_catalogo;
    CREATE POLICY modulos_catalogo_escrita
    ON delivery.modulos_catalogo FOR ALL
    TO authenticated
    USING (delivery.is_current_user_super_admin())
    WITH CHECK (delivery.is_current_user_super_admin());
  END IF;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA delivery FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA delivery FROM anon;
REVOKE ALL ON ALL ROUTINES IN SCHEMA delivery FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA delivery REVOKE ALL ON ROUTINES FROM anon;

NOTIFY pgrst, 'reload schema';
