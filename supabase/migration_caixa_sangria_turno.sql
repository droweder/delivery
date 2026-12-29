-- Ledger leve de sangrias no turno do entregador:
-- acumula o dinheiro já recolhido em acertos parciais para o fechamento
-- não recontabilizar valores já sangrados.

ALTER TABLE delivery.turnos_entregador
  ADD COLUMN IF NOT EXISTS total_dinheiro_sangrado NUMERIC(10,2) DEFAULT 0.00;

COMMENT ON COLUMN delivery.turnos_entregador.total_dinheiro_sangrado IS
  'Soma do dinheiro (DINHEIRO) já recolhido em sangrias/acertos parciais durante o turno.';
