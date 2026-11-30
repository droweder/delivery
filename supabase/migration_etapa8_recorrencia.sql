-- Pedido recorrente do cliente (dia da semana, horário e itens).
-- A coluna fica nula até o operador fixar o hábito no PDV.

SET search_path TO delivery, public;

ALTER TABLE delivery.clientes
  ADD COLUMN IF NOT EXISTS pedido_recorrente JSONB;

NOTIFY pgrst, 'reload schema';
