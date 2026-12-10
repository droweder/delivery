import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  DollarSign,
  Download,
  FilterX,
  Package,
  Receipt,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

type RankingProduto = {
  produtoId: string;
  nome: string;
  categoria: string;
  quantidade: number;
  receita: number;
  pedidos: number;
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

const LABELS_CANAL: Record<OrigemCanalPedido, string> = {
  PDV: 'PDV',
  CATALOGO_WEB: 'Catálogo web',
  RECORRENCIA: 'Recorrência',
};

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

function dentroDoPeriodo(
  iso: string | undefined,
  periodo: PeriodoFiltro,
  customInicio: string,
  customFim: string
): boolean {
  if (!iso) return false;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;

  if (periodo === 'custom') {
    if (!customInicio && !customFim) return true;
    if (customInicio) {
      const ini = new Date(`${customInicio}T00:00:00`);
      if (dt < ini) return false;
    }
    if (customFim) {
      const fim = new Date(`${customFim}T23:59:59.999`);
      if (dt > fim) return false;
    }
    return true;
  }

  const agora = new Date();
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (periodo === 'hoje') return dt >= inicioHoje;
  if (periodo === 'ontem') {
    const inicioOntem = new Date(inicioHoje.getTime() - 24 * 60 * 60 * 1000);
    return dt >= inicioOntem && dt < inicioHoje;
  }
  if (periodo === '7dias') {
    const inicio7 = new Date(inicioHoje.getTime() - 7 * 24 * 60 * 60 * 1000);
    return dt >= inicio7;
  }
  if (periodo === 'mes') {
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    return dt >= inicioMes;
  }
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

function itemPassaFiltroProduto(
  item: Pedido['itens'][number],
  categoria: string,
  produtoId: string | null
): boolean {
  if (categoria !== 'TODOS' && item.categoria !== categoria) return false;
  if (produtoId && item.produtoId !== produtoId) return false;
  return true;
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
  const [metricaHora, setMetricaHora] = useState<MetricaHora>('receita');

  const produtosOrdenados = useMemo(
    () =>
      [...produtos].sort((a, b) =>
        nomeItemComCodigo({ nomeProduto: a.nome, produtoId: a.id }, produtos).localeCompare(
          nomeItemComCodigo({ nomeProduto: b.nome, produtoId: b.id }, produtos),
          'pt-BR'
        )
      ),
    [produtos]
  );

  const pedidosBase = useMemo(() => {
    return pedidos.filter((pedido) => {
      const iso = dataBasePedido(pedido, baseTemporal);
      if (!dentroDoPeriodo(iso, periodo, customInicio, customFim)) return false;

      if (statusFiltro === 'validos') {
        if (!STATUS_PADRAO.includes(pedido.status)) return false;
      } else if (statusFiltro !== 'TODOS' && pedido.status !== statusFiltro) {
        return false;
      }

      if (pagamento !== 'TODOS') {
        const formas = formasDoPedido(pedido);
        if (!formas.includes(pagamento as FormaPagamento)) return false;
      }

      if (canal !== 'TODOS' && (pedido.origemCanal || 'PDV') !== canal) return false;

      if (horaFiltro) {
        if (!iso) return false;
        const h = `${String(new Date(iso).getHours()).padStart(2, '0')}:00`;
        if (h !== horaFiltro) return false;
      }

      if (categoria !== 'TODOS' || produtoIdFiltro) {
        const temItem = pedido.itens.some((item) =>
          itemPassaFiltroProduto(item, categoria, produtoIdFiltro)
        );
        if (!temItem) return false;
      }

      return true;
    });
  }, [
    pedidos,
    baseTemporal,
    periodo,
    customInicio,
    customFim,
    statusFiltro,
    pagamento,
    canal,
    horaFiltro,
    categoria,
    produtoIdFiltro,
  ]);

  const temFiltroItem = categoria !== 'TODOS' || Boolean(produtoIdFiltro);

  const kpis = useMemo(() => {
    let receita = 0;
    let itensVendidos = 0;

    pedidosBase.forEach((pedido) => {
      if (temFiltroItem) {
        pedido.itens.forEach((item) => {
          if (!itemPassaFiltroProduto(item, categoria, produtoIdFiltro)) return;
          receita += Number(item.subtotal) || 0;
          itensVendidos += Number(item.quantidade) || 0;
        });
      } else {
        receita += Number(pedido.total) || 0;
        pedido.itens.forEach((item) => {
          itensVendidos += Number(item.quantidade) || 0;
        });
      }
    });

    const totalPedidos = pedidosBase.length;
    return {
      receita,
      totalPedidos,
      ticketMedio: totalPedidos > 0 ? receita / totalPedidos : 0,
      itensVendidos,
    };
  }, [pedidosBase, temFiltroItem, categoria, produtoIdFiltro]);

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
      if (temFiltroItem) {
        pedido.itens.forEach((item) => {
          if (!itemPassaFiltroProduto(item, categoria, produtoIdFiltro)) return;
          horasMap[chave].receita += Number(item.subtotal) || 0;
        });
      } else {
        horasMap[chave].receita += Number(pedido.total) || 0;
      }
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
  }, [horaFiltro, produtoIdFiltro, categoria, pagamento, canal, statusFiltro, produtos, rankingProdutos]);

  const limparFiltrosAnalise = () => {
    setStatusFiltro('validos');
    setBaseTemporal('criadoEm');
    setCategoria('TODOS');
    setProdutoIdFiltro(null);
    setPagamento('TODOS');
    setCanal('TODOS');
    setHoraFiltro(null);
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

  const toggleProduto = (id: string) => {
    setProdutoIdFiltro((atual) => (atual === id ? null : id));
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
            title="Exportar ranking e horários em CSV"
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
    </div>
  );
};
