import type { FormaPagamento, Pedido, Produto, StatusPedido } from '../types.js';
import type { ServerRouteContext } from './types.js';

export type BaseTemporalAnalise = 'criadoEm' | 'entregueEm' | 'concluidoEm';
export type StatusFiltroAnalise = 'validos' | 'TODOS' | StatusPedido;

export type AnaliseVendasFiltros = {
  inicio?: string;
  fim?: string;
  baseTemporal?: BaseTemporalAnalise;
  status?: StatusFiltroAnalise;
  categoria?: string;
  produtoId?: string;
  pagamento?: string;
  canal?: string;
  hora?: string;
  diaSemana?: string;
  incluirAnterior?: boolean;
};

export type AnaliseKpis = {
  receita: number;
  totalPedidos: number;
  ticketMedio: number;
  itensVendidos: number;
};

export type AnaliseVendasResposta = {
  periodoInicio: string | null;
  periodoFim: string | null;
  kpis: AnaliseKpis;
  kpisAnterior: AnaliseKpis | null;
  porHora: Array<{ hora: string; pedidos: number; receita: number }>;
  porDiaSemana: Array<{ dia: number; nome: string; pedidos: number; receita: number }>;
  porPagamento: Array<{
    forma: string;
    nome: string;
    receita: number;
    pedidos: number;
    color: string;
  }>;
  rankingProdutos: Array<{
    produtoId: string;
    nome: string;
    categoria: string;
    quantidade: number;
    receita: number;
    pedidos: number;
  }>;
};

const STATUS_PADRAO: StatusPedido[] = ['ENTREGUE', 'CONCLUIDO'];

const LABELS_CATEGORIAS: Record<string, string> = {
  GAS: 'Gás GLP',
  AGUA: 'Água Mineral',
  BEBIDAS: 'Bebidas',
  CONVENIENCIA: 'Conveniência',
  ALIMENTOS: 'Alimentos',
  SALGADOS: 'Salgados',
  INSUMOS: 'Insumos',
  OUTROS: 'Outros',
};

const LABELS_PAGAMENTO: Record<string, string> = {
  PIX: 'PIX',
  DINHEIRO: 'Dinheiro',
  CARTAO_DEBITO: 'Cartão débito',
  CARTAO_CREDITO: 'Cartão crédito',
  A_PRAZO_FIADO: 'Fiado',
  VALE_PRE_PAGO: 'Vale Pré-Pago',
};

const CORES_PAGAMENTO: Record<string, string> = {
  PIX: '#0ea5e9',
  DINHEIRO: '#10b981',
  CARTAO_DEBITO: '#f59e0b',
  CARTAO_CREDITO: '#8b5cf6',
  A_PRAZO_FIADO: '#ef4444',
  VALE_PRE_PAGO: '#14b8a6',
};

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

function parseBound(iso: string | undefined, endOfDay: boolean): number | null {
  if (!iso) return null;
  const raw =
    iso.length === 10 ? `${iso}T${endOfDay ? '23:59:59.999' : '00:00:00'}` : iso;
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? ts : null;
}

function dataBasePedido(pedido: Pedido, base: BaseTemporalAnalise): string | undefined {
  if (base === 'criadoEm') return pedido.criadoEm;
  if (base === 'entregueEm') return pedido.entregueEm || pedido.concluidoEm || pedido.criadoEm;
  return pedido.concluidoEm || pedido.entregueEm || pedido.criadoEm;
}

function dentroDoIntervalo(iso: string | undefined, inicioMs: number | null, fimMs: number | null): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return false;
  if (inicioMs !== null && ts < inicioMs) return false;
  if (fimMs !== null && ts > fimMs) return false;
  return true;
}

function formasDoPedido(pedido: Pedido): FormaPagamento[] {
  if (pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0) {
    return pedido.pagamentosRealizados.map((pg) => pg.forma);
  }
  if (pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0) {
    return pedido.pagamentosPrevistos.map((pg) => pg.forma);
  }
  const forma = pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista;
  return forma ? [forma] : [];
}

function itemPassaFiltro(
  item: Pedido['itens'][number],
  categoria?: string,
  produtoId?: string
): boolean {
  if (categoria && categoria !== 'TODOS' && item.categoria !== categoria) return false;
  if (produtoId && item.produtoId !== produtoId) return false;
  return true;
}

function rotuloProduto(
  item: Pedido['itens'][number],
  produtos: Produto[]
): string {
  const doCatalogo = item.produtoId
    ? produtos.find((p) => p.id === item.produtoId)?.codigo
    : undefined;
  const codigo = String(item.codigoProduto || doCatalogo || '').trim();
  const nome = String(item.nomeProduto || '').trim();
  if (!codigo) return nome || 'Produto';
  if (!nome) return codigo;
  if (nome.toUpperCase().startsWith(codigo.toUpperCase())) return nome;
  return `${codigo} — ${nome}`;
}

function receitaDoPedido(
  pedido: Pedido,
  temFiltroItem: boolean,
  categoria?: string,
  produtoId?: string
): number {
  if (!temFiltroItem) return Number(pedido.total) || 0;
  return pedido.itens.reduce((acc, item) => {
    if (!itemPassaFiltro(item, categoria, produtoId)) return acc;
    return acc + (Number(item.subtotal) || 0);
  }, 0);
}

function itensDoPedido(
  pedido: Pedido,
  temFiltroItem: boolean,
  categoria?: string,
  produtoId?: string
): number {
  return pedido.itens.reduce((acc, item) => {
    if (temFiltroItem && !itemPassaFiltro(item, categoria, produtoId)) return acc;
    return acc + (Number(item.quantidade) || 0);
  }, 0);
}

function calcularKpis(
  lista: Pedido[],
  temFiltroItem: boolean,
  categoria?: string,
  produtoId?: string
): AnaliseKpis {
  let receita = 0;
  let itensVendidos = 0;
  for (const pedido of lista) {
    receita += receitaDoPedido(pedido, temFiltroItem, categoria, produtoId);
    itensVendidos += itensDoPedido(pedido, temFiltroItem, categoria, produtoId);
  }
  const totalPedidos = lista.length;
  return {
    receita: Number(receita.toFixed(2)),
    totalPedidos,
    ticketMedio: totalPedidos > 0 ? Number((receita / totalPedidos).toFixed(2)) : 0,
    itensVendidos,
  };
}

function filtrarPedidos(
  pedidos: Pedido[],
  empId: string,
  ctx: ServerRouteContext,
  inicioMs: number | null,
  fimMs: number | null,
  filtros: AnaliseVendasFiltros
): Pedido[] {
  const base = filtros.baseTemporal || 'criadoEm';
  const statusFiltro = filtros.status || 'validos';
  const temFiltroItem =
    Boolean(filtros.categoria && filtros.categoria !== 'TODOS') || Boolean(filtros.produtoId);
  const diaSemana =
    filtros.diaSemana !== undefined && filtros.diaSemana !== ''
      ? Number(filtros.diaSemana)
      : null;

  return pedidos.filter((pedido) => {
    if (!ctx.belongsToTenant(pedido.empresaId, empId)) return false;
    const iso = dataBasePedido(pedido, base);
    if (!dentroDoIntervalo(iso, inicioMs, fimMs)) return false;

    if (statusFiltro === 'validos') {
      if (!STATUS_PADRAO.includes(pedido.status)) return false;
    } else if (statusFiltro !== 'TODOS' && pedido.status !== statusFiltro) {
      return false;
    }

    if (filtros.pagamento && filtros.pagamento !== 'TODOS') {
      if (!formasDoPedido(pedido).includes(filtros.pagamento as FormaPagamento)) return false;
    }

    if (filtros.canal && filtros.canal !== 'TODOS') {
      if ((pedido.origemCanal || 'PDV') !== filtros.canal) return false;
    }

    if (filtros.hora) {
      if (!iso) return false;
      const h = `${String(new Date(iso).getHours()).padStart(2, '0')}:00`;
      if (h !== filtros.hora) return false;
    }

    if (diaSemana !== null && Number.isFinite(diaSemana)) {
      if (!iso) return false;
      if (new Date(iso).getDay() !== diaSemana) return false;
    }

    if (temFiltroItem) {
      const ok = pedido.itens.some((item) =>
        itemPassaFiltro(item, filtros.categoria, filtros.produtoId)
      );
      if (!ok) return false;
    }

    return true;
  });
}

function agregarSeries(
  lista: Pedido[],
  base: BaseTemporalAnalise,
  temFiltroItem: boolean,
  categoria: string | undefined,
  produtoId: string | undefined,
  produtos: Produto[]
) {
  const horasMap: Record<string, { hora: string; pedidos: number; receita: number }> = {};
  for (let h = 0; h < 24; h++) {
    const chave = `${String(h).padStart(2, '0')}:00`;
    horasMap[chave] = { hora: chave, pedidos: 0, receita: 0 };
  }

  const dias = DIAS_SEMANA.map((nome, dia) => ({
    dia,
    nome,
    pedidos: 0,
    receita: 0,
  }));

  const pagMap: Record<
    string,
    { forma: string; nome: string; receita: number; pedidos: number; color: string }
  > = {};
  for (const forma of Object.keys(LABELS_PAGAMENTO)) {
    pagMap[forma] = {
      forma,
      nome: LABELS_PAGAMENTO[forma],
      receita: 0,
      pedidos: 0,
      color: CORES_PAGAMENTO[forma] || '#64748b',
    };
  }

  const ranking = new Map<
    string,
    {
      produtoId: string;
      nome: string;
      categoria: string;
      quantidade: number;
      receita: number;
      pedidoIds: Set<string>;
    }
  >();

  for (const pedido of lista) {
    const iso = dataBasePedido(pedido, base);
    const receitaPedido = receitaDoPedido(pedido, temFiltroItem, categoria, produtoId);

    if (iso) {
      const dt = new Date(iso);
      const chaveHora = `${String(dt.getHours()).padStart(2, '0')}:00`;
      if (!horasMap[chaveHora]) horasMap[chaveHora] = { hora: chaveHora, pedidos: 0, receita: 0 };
      horasMap[chaveHora].pedidos += 1;
      horasMap[chaveHora].receita += receitaPedido;

      const dia = dt.getDay();
      dias[dia].pedidos += 1;
      dias[dia].receita += receitaPedido;
    }

    const listaPag =
      pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
        ? pedido.pagamentosRealizados
        : pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0
          ? pedido.pagamentosPrevistos
          : [
              {
                forma: (pedido.formaPagamentoRealizada ||
                  pedido.formaPagamentoPrevista ||
                  'DINHEIRO') as FormaPagamento,
                valor: receitaPedido,
              },
            ];
    const somaFormas = listaPag.reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0);
    for (const pg of listaPag) {
      const forma = pg.forma || 'DINHEIRO';
      if (!pagMap[forma]) {
        pagMap[forma] = {
          forma,
          nome: LABELS_PAGAMENTO[forma] || forma,
          receita: 0,
          pedidos: 0,
          color: CORES_PAGAMENTO[forma] || '#64748b',
        };
      }
      const peso = somaFormas > 0 ? (Number(pg.valor) || 0) / somaFormas : 1 / listaPag.length;
      pagMap[forma].receita += receitaPedido * peso;
      pagMap[forma].pedidos += 1;
    }

    for (const item of pedido.itens) {
      if (!itemPassaFiltro(item, categoria, produtoId)) continue;
      const key = item.produtoId || item.nomeProduto;
      const atual = ranking.get(key);
      if (!atual) {
        ranking.set(key, {
          produtoId: item.produtoId || key,
          nome: rotuloProduto(item, produtos),
          categoria: LABELS_CATEGORIAS[item.categoria] || item.categoria || 'Outros',
          quantidade: Number(item.quantidade) || 0,
          receita: Number(item.subtotal) || 0,
          pedidoIds: new Set([pedido.id]),
        });
      } else {
        atual.quantidade += Number(item.quantidade) || 0;
        atual.receita += Number(item.subtotal) || 0;
        atual.pedidoIds.add(pedido.id);
      }
    }
  }

  return {
    porHora: Object.values(horasMap)
      .sort((a, b) => a.hora.localeCompare(b.hora))
      .map((row) => ({
        ...row,
        receita: Number(row.receita.toFixed(2)),
      })),
    porDiaSemana: dias.map((row) => ({
      ...row,
      receita: Number(row.receita.toFixed(2)),
    })),
    porPagamento: Object.values(pagMap)
      .filter((item) => item.receita > 0 || item.pedidos > 0)
      .map((item) => ({
        ...item,
        receita: Number(item.receita.toFixed(2)),
      })),
    rankingProdutos: Array.from(ranking.values())
      .map(({ pedidoIds, ...rest }) => ({
        ...rest,
        receita: Number(rest.receita.toFixed(2)),
        pedidos: pedidoIds.size,
      }))
      .sort((a, b) => b.receita - a.receita || b.quantidade - a.quantidade),
  };
}

export function calcularAnaliseVendas(
  ctx: ServerRouteContext,
  empId: string,
  filtros: AnaliseVendasFiltros
): AnaliseVendasResposta {
  const state = ctx.getState();
  const base = filtros.baseTemporal || 'criadoEm';
  const inicioMs = parseBound(filtros.inicio, false);
  const fimMs = parseBound(filtros.fim, true);
  const temFiltroItem =
    Boolean(filtros.categoria && filtros.categoria !== 'TODOS') || Boolean(filtros.produtoId);

  const produtosEmpresa = state.produtos.filter((p) => ctx.belongsToTenant(p.empresaId, empId));
  const pedidosFiltrados = filtrarPedidos(state.pedidos, empId, ctx, inicioMs, fimMs, filtros);
  const series = agregarSeries(
    pedidosFiltrados,
    base,
    temFiltroItem,
    filtros.categoria,
    filtros.produtoId,
    produtosEmpresa
  );

  let kpisAnterior: AnaliseKpis | null = null;
  if (filtros.incluirAnterior && inicioMs !== null && fimMs !== null) {
    const duracao = Math.max(1, fimMs - inicioMs);
    const fimAnt = inicioMs - 1;
    const inicioAnt = fimAnt - duracao;
    const pedidosAnt = filtrarPedidos(state.pedidos, empId, ctx, inicioAnt, fimAnt, filtros);
    kpisAnterior = calcularKpis(pedidosAnt, temFiltroItem, filtros.categoria, filtros.produtoId);
  }

  return {
    periodoInicio: filtros.inicio || null,
    periodoFim: filtros.fim || null,
    kpis: calcularKpis(pedidosFiltrados, temFiltroItem, filtros.categoria, filtros.produtoId),
    kpisAnterior,
    ...series,
  };
}
