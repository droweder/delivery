-- Remove tabelas e colunas do schema delivery que o aplicativo não lê nem grava.
-- Idempotente. Rode no SQL Editor do projeto do MoveDelivery.
--
-- empresa_modulos permanece. Só cai a chave estrangeira para modulos_catalogo,
-- porque o catálogo de módulos vive no código.
-- Itens de pedido (vasilhames_recolhidos_esperados / reais) não entram aqui.

SET search_path TO delivery, public;

DO $$
DECLARE
  dependencia record;
BEGIN
  FOR dependencia IN
    SELECT origem.relname AS tabela, restricao.conname AS nome
    FROM pg_constraint restricao
    JOIN pg_class origem ON origem.oid = restricao.conrelid
    JOIN pg_namespace esquema ON esquema.oid = origem.relnamespace
    JOIN pg_class destino ON destino.oid = restricao.confrelid
    WHERE esquema.nspname = 'delivery'
      AND restricao.contype = 'f'
      AND destino.relname IN ('modulos_catalogo', 'recebimentos_fiado', 'sync_queue_audit')
  LOOP
    EXECUTE format(
      'ALTER TABLE delivery.%I DROP CONSTRAINT IF EXISTS %I',
      dependencia.tabela,
      dependencia.nome
    );
  END LOOP;
END $$;

DROP TABLE IF EXISTS delivery.recebimentos_fiado CASCADE;
DROP TABLE IF EXISTS delivery.sync_queue_audit CASCADE;
DROP TABLE IF EXISTS delivery.modulos_catalogo CASCADE;

ALTER TABLE delivery.pedidos
  DROP COLUMN IF EXISTS cancelado_em,
  DROP COLUMN IF EXISTS motivo_cancelamento,
  DROP COLUMN IF EXISTS precisa_troco,
  DROP COLUMN IF EXISTS origem_offline,
  DROP COLUMN IF EXISTS owner_role_id,
  DROP COLUMN IF EXISTS observacao_devolucao,
  DROP COLUMN IF EXISTS cascos_recolhidos,
  DROP COLUMN IF EXISTS total_cascos_recolhidos,
  DROP COLUMN IF EXISTS total_cascos_pendentes,
  DROP COLUMN IF EXISTS vale_casco_gerado;

ALTER TABLE delivery.entregadores
  DROP COLUMN IF EXISTS chave_pix,
  DROP COLUMN IF EXISTS tipo_chave_pix,
  DROP COLUMN IF EXISTS comissao_fixa_entrega,
  DROP COLUMN IF EXISTS disponivel;

ALTER TABLE delivery.fechamentos_caixa
  DROP COLUMN IF EXISTS total_dinheiro,
  DROP COLUMN IF EXISTS total_cartao_credito,
  DROP COLUMN IF EXISTS total_cartao_debito,
  DROP COLUMN IF EXISTS total_fiado,
  DROP COLUMN IF EXISTS total_geral,
  DROP COLUMN IF EXISTS vasilhames_recolhidos;

ALTER TABLE delivery.notificacoes_push
  DROP COLUMN IF EXISTS lida_em;

NOTIFY pgrst, 'reload schema';
