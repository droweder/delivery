-- ============================================================================
-- ETAPA 12: INTEGRIDADE RH (COLABORADORES) x ENTREGADORES
-- Schema: delivery
-- ============================================================================

SET search_path TO delivery, public;

ALTER TABLE delivery.colaboradores
  ADD COLUMN IF NOT EXISTS data_demissao VARCHAR(20);

ALTER TABLE delivery.colaboradores
  ADD COLUMN IF NOT EXISTS atua_como_entregador BOOLEAN NOT NULL DEFAULT FALSE;

-- Marca automaticamente colaboradores que já possuem entregador vinculado ou cargo de entrega
UPDATE delivery.colaboradores c
SET atua_como_entregador = TRUE
WHERE atua_como_entregador IS DISTINCT FROM TRUE
  AND (
    EXISTS (
      SELECT 1
      FROM delivery.entregadores e
      WHERE e.colaborador_id = c.id
    )
    OR LOWER(COALESCE(c.cargo, '')) LIKE '%entregador%'
    OR LOWER(COALESCE(c.cargo, '')) LIKE '%motorista%'
    OR LOWER(COALESCE(c.cargo, '')) LIKE '%motoboy%'
  );
