import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  FilterX,
  Package,
  Receipt,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CategoriaProduto,
  FormaPagamento,
  OrigemCanalPedido,
  Pedido,
  Produto,
  StatusPedido,
} from '../types';
import { nomeItemComCodigo } from '../lib/produto';
import { DataTable, DataTableColumn } from './DataTable';
import { TopBarActions } from './TopBarPortal';

interface Props {
  pedidos: Pedido[];
  produtos: Produto[];
}

type PeriodoFiltro = 'hoje' | 'ontem' | '7dias' | 'mes' | 'todos' | 'custom';
type BaseTemporal = 'criadoEm' | 'entregueEm' | 'concluidoEm';
type StatusFiltro = 'validos' | 'TODOS' | StatusPedido;
type MetricaHora = 'pedidos' | 'receita';

type LimitesPeriodo = { inicio: Date; fim: Date } | null;

type RankingProduto = {
  produtoId: string;
  nome: string;
  categoria: string;
  quantidade: number;
  receita: number;
  pedidos: number;
};

type KpisResumo = {
  receita: number;
  totalPedidos: number;
  ticketMedio: number;
  itensVendidos: number;
};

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

const LABELS_CANAL: Record<OrigemCanalPedido, string> = {
  PDV: 'PDV',
  CATALOGO_WEB: 'Catálogo web',
  RECORRENCIA: 'Recorrência',
};

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

const STATUS_PADRAO: StatusPedido[] = ['ENTREGUE', 'CONCLUIDO'];

const CATEGORIAS: CategoriaProduto[] = [
  'GAS',
  'AGUA',
  'BEBIDAS',
  'CONVENIENCIA',
  'ALIMENTOS',
  'SALGADOS',
  'INSUMOS',
  'OUTROS',
];

function dataBasePedido(pedido: Pedido, base: BaseTemporal): string | undefined {
  if (base === 'criadoEm') return pedido.criadoEm;
  if (base === 'entregueEm') return pedido.entregueEm || pedido.concluidoEm || pedido.criadoEm;
  return pedido.concluidoEm || pedido.entregueEm || pedido.criadoEm;
}

function calcularLimitesPeriodo(
  periodo: PeriodoFiltro,
  customInicio: string,
  customFim: string
): LimitesPeriodo {
  const agora = new Date();
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());

  if (periodo === 'todos') return null;

  if (periodo === 'custom') {
    if (!customInicio && !customFim) return null;
    const inicio = customInicio
      ? new Date(`${customInicio}T00:00:00`)
      : new Date(0);
    const fim = customFim ? new Date(`${customFim}T23:59:59.999`) : agora;
    return { inicio, fim };
  }

  if (periodo === 'hoje') {
    return { inicio: inicioHoje, fim: agora };
  }
  if (periodo === 'ontem') {
    const inicioOntem = new Date(inicioHoje.getTime() - 24 * 60 * 60 * 1000);
    return { inicio: inicioOntem, fim: new Date(inicioHoje.getTime() - 1) };
  }
  if (periodo === '7dias') {
    const inicio7 = new Date(inicioHoje.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { inicio: inicio7, fim: agora };
  }
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  return { inicio: inicioMes, fim: agora };
}

function calcularLimitesAnterior(atual: LimitesPeriodo): LimitesPeriodo {
  if (!atual) return null;
  const duracaoMs = Math.max(1, atual.fim.getTime() - atual.inicio.getTime());
  const fim = new Date(atual.inicio.getTime() - 1);
  const inicio = new Date(fim.getTime() - duracaoMs);
  return { inicio, fim };
}

function dentroDosLimites(iso: string | undefined, limites: LimitesPeriodo): boolean {
  if (!iso) return false;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;
  if (!limites) return true;
  return dt >= limites.inicio && dt <= limites.fim;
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

function itemPassaFiltroProduto(
  item: Pedido['itens'][number],
  categoria: string,
  produtoId: string | null
): boolean {
  if (categoria !== 'TODOS' && item.categoria !== categoria) return false;
  if (produtoId && item.produtoId !== produtoId) return false;
  return true;
}

function receitaDoPedido(
  pedido: Pedido,
  temFiltroItem: boolean,
  categoria: string,
  produtoId: string | null
): number {
  if (!temFiltroItem) return Number(pedido.total) || 0;
  return pedido.itens.reduce((acc, item) => {
    if (!itemPassaFiltroProduto(item, categoria, produtoId)) return acc;
    return acc + (Number(item.subtotal) || 0);
  }, 0);
}

function itensDoPedido(
  pedido: Pedido,
  temFiltroItem: boolean,
  categoria: string,
  produtoId: string | null
): number {
  return pedido.itens.reduce((acc, item) => {
    if (temFiltroItem && !itemPassaFiltroProduto(item, categoria, produtoId)) return acc;
    return acc + (Number(item.quantidade) || 0);
  }, 0);
}

function calcularKpis(
  lista: Pedido[],
  temFiltroItem: boolean,
  categoria: string,
  produtoId: string | null
): KpisResumo {
  let receita = 0;
  let itensVendidos = 0;
  lista.forEach((pedido) => {
    receita += receitaDoPedido(pedido, temFiltroItem, categoria, produtoId);
    itensVendidos += itensDoPedido(pedido, temFiltroItem, categoria, produtoId);
  });
  const totalPedidos = lista.length;
  return {
    receita,
    totalPedidos,
    ticketMedio: totalPedidos > 0 ? receita / totalPedidos : 0,
    itensVendidos,
  };
}

function variacaoPct(atual: number, anterior: number): number | null {
  if (anterior === 0) return atual === 0 ? 0 : null;
  return ((atual - anterior) / anterior) * 100;
}

function filtrarPedidosAnalise(
  lista: Pedido[],
  opts: {
    limites: LimitesPeriodo;
    baseTemporal: BaseTemporal;
    statusFiltro: StatusFiltro;
    pagamento: string;
    canal: string;
    horaFiltro: string | null;
    diaSemanaFiltro: number | null;
    categoria: string;
    produtoIdFiltro: string | null;
  }
) {
  return lista.filter((pedido) => {
    const iso = dataBasePedido(pedido, opts.baseTemporal);
    if (!dentroDosLimites(iso, opts.limites)) return false;

    if (opts.statusFiltro === 'validos') {
      if (!STATUS_PADRAO.includes(pedido.status)) return false;
    } else if (opts.statusFiltro !== 'TODOS' && pedido.status !== opts.statusFiltro) {
      return false;
    }

    if (opts.pagamento !== 'TODOS') {
      const formas = formasDoPedido(pedido);
      if (!formas.includes(opts.pagamento as FormaPagamento)) return false;
    }

    if (opts.canal !== 'TODOS' && (pedido.origemCanal || 'PDV') !== opts.canal) return false;

    if (opts.horaFiltro) {
      if (!iso) return false;
      const h = `${String(new Date(iso).getHours()).padStart(2, '0')}:00`;
      if (h !== opts.horaFiltro) return false;
    }

    if (opts.diaSemanaFiltro !== null) {
      if (!iso) return false;
      if (new Date(iso).getDay() !== opts.diaSemanaFiltro) return false;
    }

    if (opts.categoria !== 'TODOS' || opts.produtoIdFiltro) {
      const temItem = pedido.itens.some((item) =>
        itemPassaFiltroProduto(item, opts.categoria, opts.produtoIdFiltro)
      );
      if (!temItem) return false;
    }

    return true;
  });
}

function baixarCsv(nomeArquivo: string, cabecalho: string[], linhas: string[][]) {
  const conteudo =
    '\uFEFF' +
    [cabecalho.join(';'), ...linhas.map((linha) => linha.join(';'))].join('\n');
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', nomeArquivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function DeltaBadge({ atual, anterior, podeComparar }: { atual: number; anterior: number; podeComparar: boolean }) {
  if (!podeComparar) return null;
  const pct = variacaoPct(atual, anterior);
  if (pct === null) {
    return <span className="text-[10px] font-bold text-emerald-700">novo</span>;
  }
  if (pct === 0) {
    return <span className="text-[10px] font-bold text-slate-500">0% vs ant.</span>;
  }
  const positivo = pct > 0;
  const Icon = positivo ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${
        positivo ? 'text-emerald-700' : 'text-rose-600'
      }`}
      title={`Anterior: ${anterior.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`}
    >
      <Icon className="w-3 h-3" />
      {positivo ? '+' : ''}
      {pct.toFixed(1)}% vs ant.
    </span>
  );
}

export const AnaliseVendas: React.FC<Props> = ({ pedidos, produtos }) => {
  const [periodo, setPeriodo] = useState<PeriodoFiltro>('hoje');
  const [customInicio, setCustomInicio] = useState('');
  const [customFim, setCustomFim] = useState('');
  const [baseTemporal, setBaseTemporal] = useState<BaseTemporal>('criadoEm');
  const [statusFiltro, setStatusFiltro] = useState<StatusFiltro>('validos');
  const [categoria, setCategoria] = useState<string>('TODOS');
  const [produtoIdFiltro, setProdutoIdFiltro] = useState<string | null>(null);
  const [pagamento, setPagamento] = useState<string>('TODOS');
  const [canal, setCanal] = useState<string>('TODOS');
  const [horaFiltro, setHoraFiltro] = useState<string | null>(null);
  const [diaSemanaFiltro, setDiaSemanaFiltro] = useState<number | null>(null);
  const [metricaHora, setMetricaHora] = useState<MetricaHora>('receita');

  const limitesAtual = useMemo(
    () => calcularLimitesPeriodo(periodo, customInicio, customFim),
    [periodo, customInicio, customFim]
  );
  const limitesAnterior = useMemo(() => calcularLimitesAnterior(limitesAtual), [limitesAtual]);
  const podeComparar = Boolean(limitesAtual && limitesAnterior && periodo !== 'todos');

  const produtosOrdenados = useMemo(() => {
    const base =
      categoria === 'TODOS' ? produtos : produtos.filter((p) => p.categoria === categoria);
    return [...base].sort((a, b) =>
      nomeItemComCodigo({ nomeProduto: a.nome, produtoId: a.id }, produtos).localeCompare(
        nomeItemComCodigo({ nomeProduto: b.nome, produtoId: b.id }, produtos),
        'pt-BR'
      )
    );
  }, [produtos, categoria]);

  const pedidosBase = useMemo(
    () =>
      filtrarPedidosAnalise(pedidos, {
        limites: limitesAtual,
        baseTemporal,
        statusFiltro,
        pagamento,
        canal,
        horaFiltro,
        diaSemanaFiltro,
        categoria,
        produtoIdFiltro,
      }),
    [
      pedidos,
      limitesAtual,
      baseTemporal,
      statusFiltro,
      pagamento,
      canal,
      horaFiltro,
      diaSemanaFiltro,
      categoria,
      produtoIdFiltro,
    ]
  );

  const pedidosAnterior = useMemo(
    () =>
      podeComparar
        ? filtrarPedidosAnalise(pedidos, {
            limites: limitesAnterior,
            baseTemporal,
            statusFiltro,
            pagamento,
            canal,
            horaFiltro,
            diaSemanaFiltro,
            categoria,
            produtoIdFiltro,
          })
        : [],
    [
      podeComparar,
      pedidos,
      limitesAnterior,
      baseTemporal,
      statusFiltro,
      pagamento,
      canal,
      horaFiltro,
      diaSemanaFiltro,
      categoria,
      produtoIdFiltro,
    ]
  );

  const temFiltroItem = categoria !== 'TODOS' || Boolean(produtoIdFiltro);

  const kpis = useMemo(
    () => calcularKpis(pedidosBase, temFiltroItem, categoria, produtoIdFiltro),
    [pedidosBase, temFiltroItem, categoria, produtoIdFiltro]
  );

  const kpisAnterior = useMemo(
    () => calcularKpis(pedidosAnterior, temFiltroItem, categoria, produtoIdFiltro),
    [pedidosAnterior, temFiltroItem, categoria, produtoIdFiltro]
  );

  const dadosPorHora = useMemo(() => {
    const horasMap: Record<string, { hora: string; pedidos: number; receita: number }> = {};
    for (let h = 0; h < 24; h++) {
      const chave = `${String(h).padStart(2, '0')}:00`;
      horasMap[chave] = { hora: chave, pedidos: 0, receita: 0 };
    }

    pedidosBase.forEach((pedido) => {
      const iso = dataBasePedido(pedido, baseTemporal);
      if (!iso) return;
      const chave = `${String(new Date(iso).getHours()).padStart(2, '0')}:00`;
      if (!horasMap[chave]) horasMap[chave] = { hora: chave, pedidos: 0, receita: 0 };
      horasMap[chave].pedidos += 1;
      horasMap[chave].receita += receitaDoPedido(pedido, temFiltroItem, categoria, produtoIdFiltro);
    });

    return Object.values(horasMap).sort((a, b) => a.hora.localeCompare(b.hora));
  }, [pedidosBase, baseTemporal, temFiltroItem, categoria, produtoIdFiltro]);

  const picoHora = useMemo(() => {
    let melhor = dadosPorHora[0];
    for (const ponto of dadosPorHora) {
      const atual = metricaHora === 'receita' ? ponto.receita : ponto.pedidos;
      const ref = metricaHora === 'receita' ? melhor.receita : melhor.pedidos;
      if (atual > ref) melhor = ponto;
    }
    const valor = metricaHora === 'receita' ? melhor?.receita || 0 : melhor?.pedidos || 0;
    return valor > 0 ? melhor.hora : null;
  }, [dadosPorHora, metricaHora]);

  const dadosPorDiaSemana = useMemo(() => {
    const dias = DIAS_SEMANA.map((nome, dia) => ({
      dia,
      nome,
      pedidos: 0,
      receita: 0,
    }));
    pedidosBase.forEach((pedido) => {
      const iso = dataBasePedido(pedido, baseTemporal);
      if (!iso) return;
      const idx = new Date(iso).getDay();
      dias[idx].pedidos += 1;
      dias[idx].receita += receitaDoPedido(pedido, temFiltroItem, categoria, produtoIdFiltro);
    });
    return dias;
  }, [pedidosBase, baseTemporal, temFiltroItem, categoria, produtoIdFiltro]);

  const picoDia = useMemo(() => {
    let melhor = dadosPorDiaSemana[0];
    for (const ponto of dadosPorDiaSemana) {
      if (ponto.receita > melhor.receita) melhor = ponto;
    }
    return melhor.receita > 0 ? melhor.dia : null;
  }, [dadosPorDiaSemana]);

  const dadosPorPagamento = useMemo(() => {
    const map: Record<string, { forma: string; nome: string; receita: number; pedidos: number; color: string }> =
      {};
    Object.keys(LABELS_PAGAMENTO).forEach((forma) => {
      map[forma] = {
        forma,
        nome: LABELS_PAGAMENTO[forma],
        receita: 0,
        pedidos: 0,
        color: CORES_PAGAMENTO[forma] || '#64748b',
      };
    });

    pedidosBase.forEach((pedido) => {
      const valorPedido = receitaDoPedido(pedido, temFiltroItem, categoria, produtoIdFiltro);
      const lista =
        pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
          ? pedido.pagamentosRealizados
          : pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0
            ? pedido.pagamentosPrevistos
            : [
                {
                  forma: (pedido.formaPagamentoRealizada ||
                    pedido.formaPagamentoPrevista ||
                    'DINHEIRO') as FormaPagamento,
                  valor: valorPedido,
                },
              ];

      const somaFormas = lista.reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0);
      lista.forEach((pg) => {
        const forma = pg.forma || 'DINHEIRO';
        if (!map[forma]) {
          map[forma] = {
            forma,
            nome: LABELS_PAGAMENTO[forma] || forma,
            receita: 0,
            pedidos: 0,
            color: CORES_PAGAMENTO[forma] || '#64748b',
          };
        }
        const peso = somaFormas > 0 ? (Number(pg.valor) || 0) / somaFormas : 1 / lista.length;
        map[forma].receita += valorPedido * peso;
        map[forma].pedidos += 1;
      });
    });

    return Object.values(map).filter((item) => item.receita > 0 || item.pedidos > 0);
  }, [pedidosBase, temFiltroItem, categoria, produtoIdFiltro]);

  const rankingProdutos = useMemo(() => {
    const map = new Map<string, RankingProduto & { pedidoIds: Set<string> }>();

    pedidosBase.forEach((pedido) => {
      pedido.itens.forEach((item) => {
        if (!itemPassaFiltroProduto(item, categoria, produtoIdFiltro)) return;
        const key = item.produtoId || item.nomeProduto;
        const atual = map.get(key);
        if (!atual) {
          map.set(key, {
            produtoId: item.produtoId || key,
            nome: nomeItemComCodigo(item, produtos),
            categoria: LABELS_CATEGORIAS[item.categoria] || item.categoria || 'Outros',
            quantidade: Number(item.quantidade) || 0,
            receita: Number(item.subtotal) || 0,
            pedidos: 1,
            pedidoIds: new Set([pedido.id]),
          });
        } else {
          atual.quantidade += Number(item.quantidade) || 0;
          atual.receita += Number(item.subtotal) || 0;
          atual.pedidoIds.add(pedido.id);
          atual.pedidos = atual.pedidoIds.size;
        }
      });
    });

    return Array.from(map.values())
      .map(({ pedidoIds: _ids, ...rest }) => rest)
      .sort((a, b) => b.receita - a.receita || b.quantidade - a.quantidade);
  }, [pedidosBase, categoria, produtoIdFiltro, produtos]);

  const chipsAtivos = useMemo(() => {
    const chips: Array<{ id: string; label: string; onClear: () => void }> = [];
    if (horaFiltro) {
      chips.push({
        id: 'hora',
        label: `Horário ${horaFiltro}`,
        onClear: () => setHoraFiltro(null),
      });
    }
    if (diaSemanaFiltro !== null) {
      chips.push({
        id: 'dia',
        label: `Dia: ${DIAS_SEMANA[diaSemanaFiltro]}`,
        onClear: () => setDiaSemanaFiltro(null),
      });
    }
    if (produtoIdFiltro) {
      const prod = produtos.find((p) => p.id === produtoIdFiltro);
      const nome = prod
        ? nomeItemComCodigo({ nomeProduto: prod.nome, produtoId: prod.id }, produtos)
        : rankingProdutos.find((r) => r.produtoId === produtoIdFiltro)?.nome || 'Produto';
      chips.push({
        id: 'produto',
        label: `Produto: ${nome}`,
        onClear: () => setProdutoIdFiltro(null),
      });
    }
    if (categoria !== 'TODOS') {
      chips.push({
        id: 'categoria',
        label: `Categoria: ${LABELS_CATEGORIAS[categoria] || categoria}`,
        onClear: () => setCategoria('TODOS'),
      });
    }
    if (pagamento !== 'TODOS') {
      chips.push({
        id: 'pagamento',
        label: `Pagamento: ${LABELS_PAGAMENTO[pagamento] || pagamento}`,
        onClear: () => setPagamento('TODOS'),
      });
    }
    if (canal !== 'TODOS') {
      chips.push({
        id: 'canal',
        label: `Canal: ${LABELS_CANAL[canal as OrigemCanalPedido] || canal}`,
        onClear: () => setCanal('TODOS'),
      });
    }
    if (statusFiltro !== 'validos') {
      chips.push({
        id: 'status',
        label: `Status: ${statusFiltro === 'TODOS' ? 'Todos' : statusFiltro}`,
        onClear: () => setStatusFiltro('validos'),
      });
    }
    return chips;
  }, [
    horaFiltro,
    diaSemanaFiltro,
    produtoIdFiltro,
    categoria,
    pagamento,
    canal,
    statusFiltro,
    produtos,
    rankingProdutos,
  ]);

  const limparFiltrosAnalise = () => {
    setStatusFiltro('validos');
    setBaseTemporal('criadoEm');
    setCategoria('TODOS');
    setProdutoIdFiltro(null);
    setPagamento('TODOS');
    setCanal('TODOS');
    setHoraFiltro(null);
    setDiaSemanaFiltro(null);
  };

  const selecionarPeriodoChip = (p: Exclude<PeriodoFiltro, 'custom'>) => {
    setPeriodo(p);
    setCustomInicio('');
    setCustomFim('');
  };

  const onChangeCustomInicio = (valor: string) => {
    setCustomInicio(valor);
    setPeriodo('custom');
  };

  const onChangeCustomFim = (valor: string) => {
    setCustomFim(valor);
    setPeriodo('custom');
  };

  const toggleHora = (hora: string) => {
    setHoraFiltro((atual) => (atual === hora ? null : hora));
  };

  const toggleDia = (dia: number) => {
    setDiaSemanaFiltro((atual) => (atual === dia ? null : dia));
  };

  const toggleProduto = (id: string) => {
    setProdutoIdFiltro((atual) => (atual === id ? null : id));
  };

  const togglePagamento = (forma: string) => {
    setPagamento((atual) => (atual === forma ? 'TODOS' : forma));
  };

  const exportarCsv = () => {
    const sufixo = new Date().toISOString().slice(0, 10);
    baixarCsv(
      `analise_produtos_${periodo}_${sufixo}.csv`,
      ['Produto', 'Categoria', 'Quantidade', 'Receita', 'Pedidos'],
      rankingProdutos.map((row) => [
        `"${row.nome.replace(/"/g, '""')}"`,
        `"${row.categoria}"`,
        String(row.quantidade),
        row.receita.toFixed(2),
        String(row.pedidos),
      ])
    );
    baixarCsv(
      `analise_horarios_${periodo}_${sufixo}.csv`,
      ['Hora', 'Pedidos', 'Receita'],
      dadosPorHora.map((row) => [row.hora, String(row.pedidos), row.receita.toFixed(2)])
    );
    baixarCsv(
      `analise_dias_${periodo}_${sufixo}.csv`,
      ['Dia', 'Pedidos', 'Receita'],
      dadosPorDiaSemana.map((row) => [row.nome, String(row.pedidos), row.receita.toFixed(2)])
    );
    baixarCsv(
      `analise_pagamentos_${periodo}_${sufixo}.csv`,
      ['Forma', 'Pedidos', 'Receita'],
      dadosPorPagamento.map((row) => [row.nome, String(row.pedidos), row.receita.toFixed(2)])
    );
  };

  const rankingColumns: DataTableColumn<RankingProduto>[] = [
    {
      key: 'nome',
      label: 'Produto',
      type: 'text',
      getter: (row) => row.nome,
      render: (row) => (
        <button
          type="button"
          onClick={() => toggleProduto(row.produtoId)}
          className={`text-left font-semibold hover:underline cursor-pointer ${
            produtoIdFiltro === row.produtoId ? 'text-blue-700' : 'text-slate-900'
          }`}
          title="Filtrar por este produto"
        >
          {row.nome}
        </button>
      ),
    },
    {
      key: 'categoria',
      label: 'Categoria',
      type: 'text',
      getter: (row) => row.categoria,
      render: (row) => <span className="text-slate-600">{row.categoria}</span>,
    },
    {
      key: 'quantidade',
      label: 'Qtd',
      type: 'number',
      getter: (row) => row.quantidade,
      align: 'right',
      render: (row) => <span className="font-bold text-slate-900">{row.quantidade}</span>,
    },
    {
      key: 'receita',
      label: 'Receita',
      type: 'currency',
      getter: (row) => row.receita,
      align: 'right',
      render: (row) => (
        <span className="font-bold text-emerald-700">
          R$ {row.receita.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      key: 'pedidos',
      label: 'Pedidos',
      type: 'number',
      getter: (row) => row.pedidos,
      align: 'right',
      render: (row) => <span className="text-slate-700">{row.pedidos}</span>,
    },
  ];

  const dataKey = metricaHora === 'receita' ? 'receita' : 'pedidos';

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <div className="inline-flex bg-slate-800 p-0.5 rounded-xl border border-slate-700 text-xs font-bold text-slate-300 shrink-0">
            {(['hoje', 'ontem', '7dias', 'mes', 'todos'] as const).map((p) => {
              const labels: Record<string, string> = {
                hoje: 'Hoje',
                ontem: 'Ontem',
                '7dias': '7D',
                mes: 'Mês',
                todos: 'Todos',
              };
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => selecionarPeriodoChip(p)}
                  className={`px-2 py-1 rounded-lg text-xs transition-all ${
                    periodo === p
                      ? 'bg-blue-600 text-white shadow-xs font-black'
                      : 'text-slate-400 hover:text-white hover:bg-slate-700/60'
                  }`}
                >
                  {labels[p]}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={exportarCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-xs active:scale-95 shrink-0 cursor-pointer"
            title="Exportar ranking, horários, dias e pagamentos em CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>
        </div>
      </TopBarActions>

      <div className="bg-[#eaecf0] rounded-xl p-3 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-slate-700">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-black text-slate-900">Filtros da análise</h2>
          </div>
          <button
            type="button"
            onClick={limparFiltrosAnalise}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FilterX className="w-3.5 h-3.5" />
            Limpar filtros
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">De</span>
            <input
              type="date"
              value={customInicio}
              onChange={(e) => onChangeCustomInicio(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Até</span>
            <input
              type="date"
              value={customFim}
              onChange={(e) => onChangeCustomFim(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Base temporal</span>
            <select
              value={baseTemporal}
              onChange={(e) => setBaseTemporal(e.target.value as BaseTemporal)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            >
              <option value="criadoEm">Data do pedido</option>
              <option value="entregueEm">Data da entrega</option>
              <option value="concluidoEm">Data da conclusão</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Status</span>
            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as StatusFiltro)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            >
              <option value="validos">Entregues / Concluídos</option>
              <option value="TODOS">Todos os status</option>
              <option value="PENDENTE">Pendentes</option>
              <option value="EM_ROTA">Em rota</option>
              <option value="ENTREGUE">Entregues</option>
              <option value="CONCLUIDO">Concluídos</option>
              <option value="CANCELADO">Cancelados</option>
              <option value="DEVOLVIDO_CORRECAO">Devolvidos</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Categoria</span>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            >
              <option value="TODOS">Todas</option>
              {CATEGORIAS.map((cat) => (
                <option key={cat} value={cat}>
                  {LABELS_CATEGORIAS[cat]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Produto</span>
            <select
              value={produtoIdFiltro || 'TODOS'}
              onChange={(e) => setProdutoIdFiltro(e.target.value === 'TODOS' ? null : e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            >
              <option value="TODOS">Todos</option>
              {produtosOrdenados.map((produto) => (
                <option key={produto.id} value={produto.id}>
                  {nomeItemComCodigo({ nomeProduto: produto.nome, produtoId: produto.id }, produtos)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Pagamento</span>
            <select
              value={pagamento}
              onChange={(e) => setPagamento(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            >
              <option value="TODOS">Todas as formas</option>
              {Object.entries(LABELS_PAGAMENTO).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Canal</span>
            <select
              value={canal}
              onChange={(e) => setCanal(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
            >
              <option value="TODOS">Todos os canais</option>
              {(Object.keys(LABELS_CANAL) as OrigemCanalPedido[]).map((value) => (
                <option key={value} value={value}>
                  {LABELS_CANAL[value]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {chipsAtivos.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {chipsAtivos.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onClear}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold cursor-pointer hover:bg-blue-100"
              >
                {chip.label}
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Receita</span>
            <div className="h-7 w-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900">
              R$ {kpis.receita.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
            <div className="mt-1">
              <DeltaBadge atual={kpis.receita} anterior={kpisAnterior.receita} podeComparar={podeComparar} />
            </div>
          </div>
        </div>

        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pedidos</span>
            <div className="h-7 w-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900">{kpis.totalPedidos}</span>
            <div className="mt-1">
              <DeltaBadge
                atual={kpis.totalPedidos}
                anterior={kpisAnterior.totalPedidos}
                podeComparar={podeComparar}
              />
            </div>
          </div>
        </div>

        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Ticket médio</span>
            <div className="h-7 w-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900">
              R$ {kpis.ticketMedio.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
            <div className="mt-1">
              <DeltaBadge
                atual={kpis.ticketMedio}
                anterior={kpisAnterior.ticketMedio}
                podeComparar={podeComparar}
              />
            </div>
          </div>
        </div>

        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Itens vendidos</span>
            <div className="h-7 w-7 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900">{kpis.itensVendidos}</span>
            <div className="mt-1">
              <DeltaBadge
                atual={kpis.itensVendidos}
                anterior={kpisAnterior.itensVendidos}
                podeComparar={podeComparar}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="xl:col-span-3 bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-blue-600" />
                Vendas por horário
              </h3>
              <p className="text-[11px] text-slate-500">
                Clique numa barra para filtrar aquele horário
                {picoHora ? ` · Pico: ${picoHora}` : ''}
              </p>
            </div>
            <div className="inline-flex bg-white p-0.5 rounded-xl border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMetricaHora('receita')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  metricaHora === 'receita' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                R$
              </button>
              <button
                type="button"
                onClick={() => setMetricaHora('pedidos')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  metricaHora === 'pedidos' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                Pedidos
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dadosPorHora}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                onClick={(state) => {
                  const label = state?.activeLabel;
                  if (typeof label === 'string' && label) {
                    toggleHora(label);
                    return;
                  }
                  const payload = (
                    state as { activePayload?: Array<{ payload?: { hora?: string } }> } | null
                  )?.activePayload?.[0]?.payload;
                  if (payload?.hora) toggleHora(payload.hora);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="hora" stroke="#94a3b8" fontSize={9} tickLine={false} interval={1} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={10}
                  tickLine={false}
                  tickFormatter={(v) => (metricaHora === 'receita' ? `R$${v}` : String(v))}
                />
                <Tooltip
                  formatter={(val: number | string) =>
                    metricaHora === 'receita'
                      ? [`R$ ${Number(val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, 'Receita']
                      : [Number(val), 'Pedidos']
                  }
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '11px',
                    border: 'none',
                  }}
                />
                <Bar dataKey={dataKey} radius={[4, 4, 0, 0]} cursor="pointer">
                  {dadosPorHora.map((entry) => {
                    const ativo = horaFiltro === entry.hora;
                    const pico = picoHora === entry.hora;
                    let fill = '#3b82f6';
                    if (pico) fill = '#f59e0b';
                    if (ativo) fill = '#1d4ed8';
                    return <Cell key={entry.hora} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-2 bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs space-y-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900">Ranking de produtos</h3>
            <p className="text-[11px] text-slate-500">
              Clique no produto para filtrar · {rankingProdutos.length} item(ns)
            </p>
          </div>
          <DataTable
            rows={rankingProdutos}
            columns={rankingColumns}
            rowKey={(row) => row.produtoId}
            emptyMessage="Nenhum produto vendido no filtro atual."
            defaultPageSize={10}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs">
          <div className="mb-3">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4 text-blue-600" />
              Vendas por dia da semana
            </h3>
            <p className="text-[11px] text-slate-500">
              Clique num dia para filtrar
              {picoDia !== null ? ` · Pico: ${DIAS_SEMANA[picoDia]}` : ''}
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dadosPorDiaSemana}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                onClick={(state) => {
                  const payload = (
                    state as { activePayload?: Array<{ payload?: { dia?: number } }> } | null
                  )?.activePayload?.[0]?.payload;
                  if (typeof payload?.dia === 'number') toggleDia(payload.dia);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="nome" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} tickFormatter={(v) => `R$${v}`} />
                <Tooltip
                  formatter={(val: number | string) => [
                    `R$ ${Number(val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
                    'Receita',
                  ]}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '11px',
                    border: 'none',
                  }}
                />
                <Bar dataKey="receita" radius={[4, 4, 0, 0]} cursor="pointer">
                  {dadosPorDiaSemana.map((entry) => {
                    const ativo = diaSemanaFiltro === entry.dia;
                    const pico = picoDia === entry.dia;
                    let fill = '#0ea5e9';
                    if (pico) fill = '#f59e0b';
                    if (ativo) fill = '#0369a1';
                    return <Cell key={entry.nome} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs">
          <div className="mb-3">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-blue-600" />
              Receita por forma de pagamento
            </h3>
            <p className="text-[11px] text-slate-500">Clique numa fatia para filtrar a forma</p>
          </div>
          {dadosPorPagamento.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500 font-semibold">
              Sem pagamentos no filtro atual.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dadosPorPagamento}
                      dataKey="receita"
                      nameKey="nome"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                      cursor="pointer"
                      onClick={(_, index) => {
                        const item = dadosPorPagamento[index];
                        if (item) togglePagamento(item.forma);
                      }}
                    >
                      {dadosPorPagamento.map((entry) => (
                        <Cell
                          key={entry.forma}
                          fill={entry.color}
                          stroke={pagamento === entry.forma ? '#0f172a' : 'transparent'}
                          strokeWidth={pagamento === entry.forma ? 2 : 0}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number | string) => [
                        `R$ ${Number(val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
                        'Receita',
                      ]}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '8px',
                        color: '#fff',
                        fontSize: '11px',
                        border: 'none',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5">
                {dadosPorPagamento.map((item) => (
                  <button
                    key={item.forma}
                    type="button"
                    onClick={() => togglePagamento(item.forma)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left text-xs cursor-pointer ${
                      pagamento === item.forma
                        ? 'bg-blue-50 border-blue-200'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="font-bold text-slate-700 truncate">{item.nome}</span>
                    <strong className="text-slate-900 ml-auto whitespace-nowrap">
                      R$ {item.receita.toFixed(0)}
                    </strong>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
