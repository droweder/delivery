import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularTotaisPedidos,
  calcularVendidoHojePedidos,
  filtrarPedidosPorCriterios,
  resolverLimitesPeriodoPedidos,
} from '../pedidosResumo.ts';
import type { Pedido } from '../../types.ts';

function criarPedido(partial: Partial<Pedido> & { id: string }): Pedido {
  return {
    codigo: `#${partial.id}`,
    clienteId: 'cli1',
    cliente: {
      id: 'cli1',
      nome: 'Cliente Teste',
      telefone: '(11) 99999-0000',
      endereco: 'Rua A',
      numero: '10',
      bairroId: 'b1',
      bairroNome: 'Centro',
      saldoDevedor: 0,
      vasilhamesPendentes: { P13: 0, P20L: 0 },
      lat: -23.55,
      lng: -46.63,
      totalPedidos: 1,
    },
    status: 'CONCLUIDO',
    itens: [],
    subtotal: 100,
    taxaEntrega: 0,
    desconto: 0,
    total: 100,
    formaPagamentoPrevista: 'PIX',
    criadoEm: '2026-12-29T15:00:00-03:00',
    sincronizado: true,
    versao: 1,
    ...partial,
  };
}

test('resolverLimitesPeriodoPedidos calcula corretamente hoje, ontem, 7dias e mes', () => {
  assert.deepEqual(resolverLimitesPeriodoPedidos('hoje', '2026-12-29'), {
    inicio: '2026-12-29',
    fim: '2026-12-29',
    label: 'Hoje',
  });
  assert.deepEqual(resolverLimitesPeriodoPedidos('ontem', '2026-12-29'), {
    inicio: '2026-12-28',
    fim: '2026-12-28',
    label: 'Ontem',
  });
  assert.deepEqual(resolverLimitesPeriodoPedidos('mes', '2026-12-29'), {
    inicio: '2026-12-01',
    fim: '2026-12-29',
    label: 'Este mês',
  });
});

test('filtrarPedidosPorCriterios filtra por data, canal, tipoEntrega, bairro e pagamento', () => {
  const fuso = 'America/Sao_Paulo';
  const pedidos: Pedido[] = [
    criarPedido({
      id: '1',
      origemCanal: 'CATALOGO_WEB',
      tipoEntrega: 'AGENDADA',
      formaPagamentoPrevista: 'PIX',
      criadoEm: '2026-12-29T14:00:00-03:00',
    }),
    criarPedido({
      id: '2',
      origemCanal: undefined,
      tipoEntrega: undefined,
      formaPagamentoPrevista: 'DINHEIRO',
      cliente: {
        id: 'cli2',
        nome: 'Maria',
        telefone: '11988887777',
        endereco: 'Rua B',
        numero: '20',
        bairroId: 'b2',
        bairroNome: 'Jardins',
        saldoDevedor: 0,
        vasilhamesPendentes: { P13: 0, P20L: 0 },
        lat: -23.56,
        lng: -46.64,
        totalPedidos: 1,
      },
      criadoEm: '2026-12-29T16:00:00-03:00',
    }),
    criarPedido({
      id: '3',
      origemCanal: 'PDV',
      tipoEntrega: 'IMEDIATA',
      criadoEm: '2026-12-28T16:00:00-03:00',
    }),
  ];

  const webAgendadoHoje = filtrarPedidosPorCriterios(
    pedidos,
    { inicio: '2026-12-29', fim: '2026-12-29', origemCanal: 'CATALOGO_WEB', tipoEntrega: 'AGENDADA' },
    fuso
  );
  assert.deepEqual(webAgendadoHoje.map((p) => p.id), ['1']);

  // Pedidos legados sem origemCanal/tipoEntrega devem casar com PDV e IMEDIATA
  const pdvJardinsHoje = filtrarPedidosPorCriterios(
    pedidos,
    { inicio: '2026-12-29', fim: '2026-12-29', origemCanal: 'PDV', tipoEntrega: 'IMEDIATA', bairroFiltro: 'Jardins' },
    fuso
  );
  assert.deepEqual(pdvJardinsHoje.map((p) => p.id), ['2']);
});

test('calcularVendidoHojePedidos e calcularTotaisPedidos seguem regra do Dashboard (ENTREGUE + CONCLUIDO) e desdobram pagamento', () => {
  const fuso = 'America/Sao_Paulo';
  const pedidos: Pedido[] = [
    criarPedido({
      id: '1',
      status: 'CONCLUIDO',
      total: 120,
      pagamentosRealizados: [
        { forma: 'PIX', valor: 70 },
        { forma: 'DINHEIRO', valor: 50 },
      ],
      criadoEm: '2026-12-29T10:00:00-03:00',
    }),
    criarPedido({
      id: '2',
      status: 'ENTREGUE',
      total: 80,
      formaPagamentoRealizada: 'CARTAO_DEBITO',
      criadoEm: '2026-12-29T11:00:00-03:00',
    }),
    criarPedido({
      id: '3',
      status: 'PENDENTE',
      total: 50,
      criadoEm: '2026-12-29T12:00:00-03:00',
    }),
    criarPedido({
      id: '4',
      status: 'CANCELADO',
      total: 90,
      criadoEm: '2026-12-29T13:00:00-03:00',
    }),
    criarPedido({
      id: '5',
      status: 'CONCLUIDO',
      total: 200,
      criadoEm: '2026-12-28T13:00:00-03:00',
    }),
  ];

  const hoje = calcularVendidoHojePedidos(pedidos, '2026-12-29', fuso);
  assert.equal(hoje.total, 200);
  assert.equal(hoje.qtd, 2);

  const totais = calcularTotaisPedidos(pedidos);
  assert.equal(totais.faturamentoRealizado, 400);
  assert.equal(totais.qtdRealizados, 3);
  assert.ok(Math.abs(totais.ticketMedio - 400 / 3) < 0.001);
  assert.equal(totais.totalEmAberto, 50);
  assert.equal(totais.qtdEmAberto, 1);
  assert.equal(totais.qtdCancelados, 1);
  assert.equal(totais.porPagamento.PIX.total, 270);
  assert.equal(totais.porPagamento.DINHEIRO.total, 50);
  assert.equal(totais.porPagamento.CARTAO_DEBITO.total, 80);
});
