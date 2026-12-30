import { FormaPagamento, OrigemCanalPedido, Pedido, StatusPedido, TipoEntrega } from '../types';
import { dataNoFuso } from './operacaoRegras';

export type PeriodoFiltroPedidos = 'hoje' | 'ontem' | '7dias' | 'mes' | 'todos' | 'custom';

export const STATUS_EM_ABERTO_PEDIDOS = new Set<StatusPedido>([
  'PENDENTE',
  'EM_ROTA',
  'DEVOLVIDO_CORRECAO',
]);

export interface CriteriosFiltroPedidos {
  inicio?: string;
  fim?: string;
  busca?: string;
  pagamento?: string;
  entregadorId?: string;
  origemCanal?: string;
  tipoEntrega?: string;
  bairroFiltro?: string;
}

export interface TotaisPedidosResumo {
  faturamentoRealizado: number;
  qtdRealizados: number;
  ticketMedio: number;
  totalEmAberto: number;
  qtdEmAberto: number;
  qtdDevolvidos: number;
  qtdCancelados: number;
  qtdTotal: number;
  porPagamento: Record<string, { total: number; count: number }>;
  pagamentosAtivos: Array<[string, { total: number; count: number }]>;
}

export function somarDiasIso(isoYmd: string, deltaDias: number): string {
  const [y, m, d] = isoYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDias);
  return dt.toISOString().slice(0, 10);
}

export function formatarDataBrCurta(isoYmd: string): string {
  const m = isoYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}` : isoYmd;
}

export function extrairDataPedidoNoFuso(criadoEm: string | undefined, fuso: string): string {
  if (!criadoEm) return '';
  const dt = new Date(criadoEm);
  if (!Number.isNaN(dt.getTime())) return dataNoFuso(dt, fuso);
  return String(criadoEm).slice(0, 10);
}

export function resolverLimitesPeriodoPedidos(
  periodo: PeriodoFiltroPedidos,
  hojeStr: string,
  customInicio?: string,
  customFim?: string
): { inicio?: string; fim?: string; label: string } {
  if (periodo === 'hoje') return { inicio: hojeStr, fim: hojeStr, label: 'Hoje' };
  if (periodo === 'ontem') {
    const ontem = somarDiasIso(hojeStr, -1);
    return { inicio: ontem, fim: ontem, label: 'Ontem' };
  }
  if (periodo === '7dias') {
    return { inicio: somarDiasIso(hojeStr, -7), fim: hojeStr, label: 'Últimos 7 dias' };
  }
  if (periodo === 'mes') {
    return { inicio: `${hojeStr.slice(0, 7)}-01`, fim: hojeStr, label: 'Este mês' };
  }
  if (periodo === 'custom') {
    const ini = customInicio || undefined;
    const fim = customFim || undefined;
    if (ini && fim) return { inicio: ini, fim, label: `${formatarDataBrCurta(ini)} a ${formatarDataBrCurta(fim)}` };
    if (ini) return { inicio: ini, label: `A partir de ${formatarDataBrCurta(ini)}` };
    if (fim) return { fim, label: `Até ${formatarDataBrCurta(fim)}` };
    return { label: 'Todos os períodos' };
  }
  return { label: 'Todos os períodos' };
}

export function pedidoDentroDoIntervaloData(
  criadoEm: string | undefined,
  fuso: string,
  inicio?: string,
  fim?: string
): boolean {
  if (!inicio && !fim) return true;
  const d = extrairDataPedidoNoFuso(criadoEm, fuso);
  if (!d) return false;
  if (inicio && d < inicio) return false;
  if (fim && d > fim) return false;
  return true;
}

export function filtrarPedidosPorCriterios(
  pedidos: Pedido[],
  criterios: CriteriosFiltroPedidos,
  fuso: string
): Pedido[] {
  const termo = (criterios.busca || '').trim().toLowerCase();
  const pagamento = criterios.pagamento || 'TODOS';
  const entregadorId = criterios.entregadorId || 'TODOS';
  const origemCanal = criterios.origemCanal || 'TODOS';
  const tipoEntrega = criterios.tipoEntrega || 'TODOS';
  const bairroFiltro = criterios.bairroFiltro || 'TODOS';

  return pedidos.filter((pedido) => {
    if (!pedidoDentroDoIntervaloData(pedido.criadoEm, fuso, criterios.inicio, criterios.fim)) {
      return false;
    }
    if (termo) {
      const texto = [
        pedido.codigo,
        pedido.cliente?.nome,
        pedido.cliente?.telefone,
        pedido.cliente?.endereco,
        pedido.cliente?.bairroNome,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!texto.includes(termo)) return false;
    }
    if (pagamento !== 'TODOS') {
      const formas =
        pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
          ? pedido.pagamentosRealizados.map((item) => item.forma)
          : pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0
          ? pedido.pagamentosPrevistos.map((item) => item.forma)
          : [pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista];
      if (!formas.includes(pagamento as FormaPagamento)) return false;
    }
    if (entregadorId === 'SEM_ENTREGADOR' && pedido.entregadorId) return false;
    if (entregadorId !== 'TODOS' && entregadorId !== 'SEM_ENTREGADOR' && pedido.entregadorId !== entregadorId) {
      return false;
    }
    if (origemCanal !== 'TODOS') {
      const canalEfetivo: OrigemCanalPedido = pedido.origemCanal || 'PDV';
      if (canalEfetivo !== origemCanal) return false;
    }
    if (tipoEntrega !== 'TODOS') {
      const tipoEfetivo: TipoEntrega = pedido.tipoEntrega || 'IMEDIATA';
      if (tipoEfetivo !== tipoEntrega) return false;
    }
    if (bairroFiltro !== 'TODOS') {
      const bNome = (pedido.cliente?.bairroNome || '').trim();
      if (bairroFiltro === 'SEM_BAIRRO') {
        if (bNome) return false;
      } else if (bNome.toLowerCase() !== bairroFiltro.toLowerCase()) {
        return false;
      }
    }
    return true;
  });
}

export function calcularVendidoHojePedidos(
  pedidos: Pedido[],
  hojeStr: string,
  fuso: string
): { total: number; qtd: number } {
  let total = 0;
  let qtd = 0;
  for (const p of pedidos) {
    if (p.status !== 'ENTREGUE' && p.status !== 'CONCLUIDO') continue;
    if (extrairDataPedidoNoFuso(p.criadoEm, fuso) !== hojeStr) continue;
    total += Number(p.total) || 0;
    qtd += 1;
  }
  return { total, qtd };
}

export function calcularTotaisPedidos(pedidosVisiveis: Pedido[]): TotaisPedidosResumo {
  let faturamentoRealizado = 0;
  let qtdRealizados = 0;
  let totalEmAberto = 0;
  let qtdEmAberto = 0;
  let qtdDevolvidos = 0;
  let qtdCancelados = 0;

  const porPagamento: Record<string, { total: number; count: number }> = {
    PIX: { total: 0, count: 0 },
    DINHEIRO: { total: 0, count: 0 },
    CARTAO_DEBITO: { total: 0, count: 0 },
    CARTAO_CREDITO: { total: 0, count: 0 },
    A_PRAZO_FIADO: { total: 0, count: 0 },
    VALE_PRE_PAGO: { total: 0, count: 0 },
  };

  for (const p of pedidosVisiveis) {
    const val = Number(p.total) || 0;
    if (p.status === 'ENTREGUE' || p.status === 'CONCLUIDO') {
      faturamentoRealizado += val;
      qtdRealizados += 1;

      const listaPagamentos =
        p.pagamentosRealizados && p.pagamentosRealizados.length > 0
          ? p.pagamentosRealizados
          : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
          ? p.pagamentosPrevistos
          : [{ forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO', valor: val }];

      for (const pg of listaPagamentos) {
        const forma = pg.forma || 'DINHEIRO';
        const pgVal = Number(pg.valor) || 0;
        if (!porPagamento[forma]) porPagamento[forma] = { total: 0, count: 0 };
        porPagamento[forma].total += pgVal;
        porPagamento[forma].count += 1;
      }
    } else if (p.status === 'PENDENTE' || p.status === 'EM_ROTA') {
      totalEmAberto += val;
      qtdEmAberto += 1;
    } else if (p.status === 'DEVOLVIDO_CORRECAO') {
      qtdDevolvidos += 1;
    } else if (p.status === 'CANCELADO') {
      qtdCancelados += 1;
    }
  }

  const ticketMedio = qtdRealizados > 0 ? faturamentoRealizado / qtdRealizados : 0;
  const pagamentosAtivos = Object.entries(porPagamento).filter(([, info]) => info.total > 0 || info.count > 0);

  return {
    faturamentoRealizado,
    qtdRealizados,
    ticketMedio,
    totalEmAberto,
    qtdEmAberto,
    qtdDevolvidos,
    qtdCancelados,
    qtdTotal: pedidosVisiveis.length,
    porPagamento,
    pagamentosAtivos,
  };
}
