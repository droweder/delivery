import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  Edit3,
  ExternalLink,
  FilterX,
  History,
  Link2,
  Loader2,
  Printer,
  Receipt,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  BairroTaxa,
  Cliente,
  Empresa,
  Entregador,
  OrigemCanalPedido,
  Pedido,
  PedidoEvento,
  Produto,
  StatusPedido,
  TipoEntrega,
  Usuario,
} from '../types';
import { nomeItemComCodigo } from '../lib/produto';
import { dataNoFuso, fusoDaEmpresa } from '../lib/operacaoRegras';
import {
  calcularTotaisPedidos,
  calcularVendidoHojePedidos,
  filtrarPedidosPorCriterios,
  pedidoDentroDoIntervaloData,
  PeriodoFiltroPedidos,
  resolverLimitesPeriodoPedidos,
  somarDiasIso,
  STATUS_EM_ABERTO_PEDIDOS,
} from '../lib/pedidosResumo';
import { ExcelColumnInput, useExcelGrid } from '../lib/excelGrid';
import { useModules } from '../contexts/TenantContext';
import { ModalEditarPedido } from './ModalEditarPedido';
import { TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';
import { DataTable, DataTableColumn, RowActionItem, RowActionMenu } from './DataTable';

interface Props {
  pedidos: Pedido[];
  produtos: Produto[];
  bairros: BairroTaxa[];
  entregadores: Entregador[];
  clientes: Cliente[];
  usuarioLogado?: Usuario | null;
  empresa?: Empresa | null;
  onPedidoAtualizado: () => void;
  onVisualizarComanda: (pedido: Pedido) => void;
}

type FiltroStatus = 'TODOS' | StatusPedido;
type PeriodoFiltro = PeriodoFiltroPedidos;

const STATUS_LABEL: Record<FiltroStatus, string> = {
  TODOS: 'Todos',
  PENDENTE: 'Pendentes',
  EM_ROTA: 'Em rota',
  ENTREGUE: 'Entregues',
  CONCLUIDO: 'Concluídos',
  CANCELADO: 'Cancelados',
  DEVOLVIDO_CORRECAO: 'Devolvidos',
};

const PAGAMENTO_LABELS: Record<string, { label: string; cls: string }> = {
  PIX: { label: 'PIX', cls: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800' },
  DINHEIRO: { label: 'Dinheiro', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' },
  CARTAO_DEBITO: { label: 'Débito', cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' },
  CARTAO_CREDITO: { label: 'Crédito', cls: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800' },
  A_PRAZO_FIADO: { label: 'Fiado', cls: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800' },
  VALE_PRE_PAGO: { label: 'Vale Pré', cls: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800' },
};

const CANAL_LABEL: Record<OrigemCanalPedido, string> = {
  PDV: 'PDV / Balcão',
  CATALOGO_WEB: 'Catálogo Web',
  RECORRENCIA: 'Recorrência',
};

const ENTREGA_LABEL: Record<TipoEntrega, string> = {
  IMEDIATA: 'Entrega Imediata',
  AGENDADA: 'Agendada',
  RETIRADA_BALCAO: 'Retirada Balcão',
};

function formatarMoedaBr(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function lerUsuarioLocal(): Usuario | null {
  if (typeof window === 'undefined') return null;
  try {
    const bruto = localStorage.getItem('delivery_auth_user');
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

export const GestaoPedidos: React.FC<Props> = ({
  pedidos,
  produtos,
  bairros,
  entregadores,
  clientes,
  usuarioLogado,
  empresa,
  onPedidoAtualizado,
  onVisualizarComanda,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const { empresa: empresaCtx } = useModules();
  const empresaRef = empresa ?? empresaCtx;
  const fuso = useMemo(() => fusoDaEmpresa(empresaRef), [empresaRef]);
  const hojeStr = dataNoFuso(new Date(), fuso);

  const [status, setStatus] = useState<FiltroStatus>('TODOS');
  const [periodo, setPeriodo] = useState<PeriodoFiltro>('hoje');
  const [customInicio, setCustomInicio] = useState<string>(hojeStr);
  const [customFim, setCustomFim] = useState<string>(hojeStr);
  const [somenteEmAberto, setSomenteEmAberto] = useState(false);

  const [busca, setBusca] = useState('');
  const [pagamento, setPagamento] = useState('TODOS');
  const [entregadorId, setEntregadorId] = useState('TODOS');
  const [origemCanal, setOrigemCanal] = useState<string>('TODOS');
  const [tipoEntrega, setTipoEntrega] = useState<string>('TODOS');
  const [bairroFiltro, setBairroFiltro] = useState<string>('TODOS');
  const [pedidoEdicao, setPedidoEdicao] = useState<Pedido | null>(null);

  // Timeline de eventos
  const [pedidoTimeline, setPedidoTimeline] = useState<Pedido | null>(null);
  const [eventosTimeline, setEventosTimeline] = useState<PedidoEvento[]>([]);
  const [carregandoEventos, setCarregandoEventos] = useState(false);

  const usuarioAtivo = usuarioLogado || lerUsuarioLocal();
  const ehAdmin = usuarioAtivo?.perfil === 'SUPER_ADMIN' || usuarioAtivo?.perfil === 'ADMIN';
  const podeEditarPedidos = ehAdmin || Boolean(usuarioAtivo?.permissoes?.editarPedidos);
  const podeExcluirPedidos = ehAdmin || Boolean(usuarioAtivo?.permissoes?.cancelarPedidos);

  const limitesData = useMemo(
    () => resolverLimitesPeriodoPedidos(periodo, hojeStr, customInicio, customFim),
    [periodo, hojeStr, customInicio, customFim]
  );

  const bairrosOpcoes = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const b of bairros) {
      const nome = (b.nome || '').trim();
      if (nome) mapa.set(nome.toLowerCase(), nome);
    }
    for (const p of pedidos) {
      const nome = (p.cliente?.bairroNome || '').trim();
      if (nome && !mapa.has(nome.toLowerCase())) {
        mapa.set(nome.toLowerCase(), nome);
      }
    }
    return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [bairros, pedidos]);

  const selecionarPeriodo = (novo: PeriodoFiltro) => {
    setPeriodo(novo);
    setSomenteEmAberto(false);
    if (novo === 'hoje') {
      setCustomInicio(hojeStr);
      setCustomFim(hojeStr);
    } else if (novo === 'ontem') {
      const ontem = somarDiasIso(hojeStr, -1);
      setCustomInicio(ontem);
      setCustomFim(ontem);
    } else if (novo === '7dias') {
      setCustomInicio(somarDiasIso(hojeStr, -7));
      setCustomFim(hojeStr);
    } else if (novo === 'mes') {
      setCustomInicio(`${hojeStr.slice(0, 7)}-01`);
      setCustomFim(hojeStr);
    } else if (novo === 'todos') {
      setCustomInicio('');
      setCustomFim('');
    }
  };

  const pendentesForaDoPeriodo = useMemo(() => {
    if (!limitesData.inicio && !limitesData.fim) return [];
    return pedidos.filter(
      (p) =>
        STATUS_EM_ABERTO_PEDIDOS.has(p.status) &&
        !pedidoDentroDoIntervaloData(p.criadoEm, fuso, limitesData.inicio, limitesData.fim)
    );
  }, [pedidos, limitesData, fuso]);

  const pedidosBaseFiltrados = useMemo(
    () =>
      filtrarPedidosPorCriterios(
        pedidos,
        {
          inicio: limitesData.inicio,
          fim: limitesData.fim,
          busca,
          pagamento,
          entregadorId,
          origemCanal,
          tipoEntrega,
          bairroFiltro,
        },
        fuso
      ),
    [pedidos, limitesData, fuso, busca, pagamento, entregadorId, origemCanal, tipoEntrega, bairroFiltro]
  );

  const contagem = useMemo(() => {
    const base: Record<string, number> = { TODOS: pedidosBaseFiltrados.length };
    for (const pedido of pedidosBaseFiltrados) base[pedido.status] = (base[pedido.status] || 0) + 1;
    return base;
  }, [pedidosBaseFiltrados]);

  const tabs = useMemo<TabItem<FiltroStatus>[]>(
    () =>
      (Object.keys(STATUS_LABEL) as FiltroStatus[]).map((id) => ({
        id,
        label: STATUS_LABEL[id],
        badge: contagem[id] || 0,
        icon: id === 'TODOS' ? ClipboardList : undefined,
      })),
    [contagem]
  );

  const lista = useMemo(() => {
    return pedidosBaseFiltrados
      .filter((pedido) => {
        if (somenteEmAberto && !STATUS_EM_ABERTO_PEDIDOS.has(pedido.status)) return false;
        if (status !== 'TODOS' && pedido.status !== status) return false;
        return true;
      })
      .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  }, [pedidosBaseFiltrados, status, somenteEmAberto]);

  const abrirTimeline = async (pedido: Pedido) => {
    setPedidoTimeline(pedido);
    setEventosTimeline([]);
    setCarregandoEventos(true);
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/eventos`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar timeline de eventos.');
      }
      setEventosTimeline(Array.isArray(data) ? data : data.eventos || []);
    } catch (err: any) {
      toast.erro(err?.message || 'Não foi possível carregar eventos.');
    } finally {
      setCarregandoEventos(false);
    }
  };

  const copiarLinkRastreio = async (pedido: Pedido) => {
    if (!pedido.rastreioToken) return;
    const url = `${window.location.origin}/rastreio/${pedido.rastreioToken}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.sucesso(`Link de rastreio do pedido ${pedido.codigo} copiado!`);
    } catch {
      toast.info(`Link de rastreio: ${url}`);
    }
  };

  const salvarEdicao = async (pedidoAtualizado: Partial<Pedido> & { id: string; motivoAjuste?: string }) => {
    const res = await fetch(`/api/pedidos/${pedidoAtualizado.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pedidoAtualizado),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Erro ao atualizar pedido');
    }
    onPedidoAtualizado();
  };

  const cancelarPedido = async (pedidoId: string, motivo: string) => {
    const res = await fetch(`/api/pedidos/${pedidoId}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Erro ao cancelar pedido');
    }
    onPedidoAtualizado();
  };

  const reabrirPedido = async (pedidoId: string) => {
    const res = await fetch(`/api/pedidos/${pedidoId}/reabrir`, { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Erro ao reabrir pedido');
    }
    onPedidoAtualizado();
  };

  const excluirPedido = async (pedido: Pedido) => {
    if (!podeExcluirPedidos) {
      toast.aviso('Você não possui permissão para excluir pedidos.');
      return;
    }
    const confirmado = await confirmDialog({
      titulo: `Excluir pedido ${pedido.codigo}?`,
      mensagem: `O pedido ${pedido.codigo} de ${pedido.cliente?.nome || 'cliente'} será removido e seus efeitos revertidos.`,
      textoConfirmar: 'Excluir pedido',
      variante: 'perigo',
    });
    if (!confirmado) return;
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao excluir pedido');
      }
      toast.sucesso(`Pedido ${pedido.codigo} excluído.`);
      onPedidoAtualizado();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao excluir pedido',
        mensagem: err.message || 'Não foi possível excluir.',
        nivel: 'critico',
      });
    }
  };

  const pedidoColumns = useMemo<DataTableColumn<Pedido>[]>(
    () => [
      {
        key: 'codigo',
        label: 'Pedido',
        getter: (p) => p.codigo,
        tdClassName: 'font-black text-slate-900 dark:text-slate-100',
        render: (pedido) => (
          <span
            title={
              pedido.origemCanal === 'CATALOGO_WEB'
                ? 'Catálogo Web'
                : pedido.origemCanal === 'RECORRENCIA'
                ? 'Recorrência'
                : 'PDV'
            }
          >
            {pedido.codigo}
          </span>
        ),
      },
      {
        key: 'data',
        label: 'Data',
        type: 'date',
        getter: (p) => p.criadoEm,
        tdClassName: 'font-semibold text-slate-800 dark:text-slate-200',
        render: (pedido) =>
          new Date(pedido.criadoEm).toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
      },
      {
        key: 'cliente',
        label: 'Cliente',
        getter: (p) => p.cliente?.nome || '',
        tdClassName: 'font-bold text-slate-900 dark:text-slate-100 max-w-[160px] truncate',
        render: (pedido) => <span title={pedido.cliente?.nome}>{pedido.cliente?.nome}</span>,
      },
      {
        key: 'bairro',
        label: 'Bairro',
        getter: (p) => p.cliente?.bairroNome || '',
        tdClassName: 'text-slate-700 dark:text-slate-300 max-w-[120px] truncate',
        render: (pedido) => pedido.cliente?.bairroNome || '—',
      },
      {
        key: 'itens',
        label: 'Itens',
        getter: (p) =>
          p.itens.map((item) => `${item.quantidade}x ${nomeItemComCodigo(item, produtos)}`).join(', '),
        tdClassName: 'max-w-[200px]',
        render: (pedido) => {
          const texto = pedido.itens.map((item) => `${item.quantidade}x ${nomeItemComCodigo(item, produtos)}`).join(', ');
          return (
            <div className="truncate max-w-[200px]" title={texto}>
              {texto}
            </div>
          );
        },
      },
      {
        key: 'status',
        label: 'Status',
        getter: (p) => p.status.replace(/_/g, ' '),
        tdClassName: 'font-black text-[10px] uppercase',
        render: (pedido) => pedido.status.replace(/_/g, ' '),
      },
      {
        key: 'entregador',
        label: 'Entregador',
        getter: (p) => p.entregadorNome || 'Sem entregador',
        render: (pedido) =>
          pedido.entregadorNome ? (
            <span className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200">
              <Truck className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              {pedido.entregadorNome.split('(')[0]}
            </span>
          ) : (
            <span className="text-slate-400">Não atribuído</span>
          ),
      },
      {
        key: 'total',
        label: 'Total',
        type: 'currency',
        align: 'right',
        getter: (p) => Number(p.total ?? (p as any).valorTotal) || 0,
        tdClassName: 'font-black',
        render: (pedido) => `R$ ${(Number(pedido.total) || 0).toFixed(2)}`,
      },
      {
        key: 'acoes',
        label: 'Ações',
        align: 'right',
        filterable: false,
        exportable: false,
        render: (pedido) => {
          const items: RowActionItem[] = [
            {
              label: 'Timeline de Eventos',
              icon: <History className="w-3.5 h-3.5" />,
              onClick: () => abrirTimeline(pedido),
            },
          ];
          if (pedido.rastreioToken) {
            items.push({
              label: 'Copiar Link Rastreio',
              icon: <Link2 className="w-3.5 h-3.5" />,
              variant: 'success',
              onClick: () => copiarLinkRastreio(pedido),
            });
          }
          if (podeEditarPedidos) {
            items.push({
              label: 'Editar Pedido',
              icon: <Edit3 className="w-3.5 h-3.5" />,
              onClick: () => setPedidoEdicao(pedido),
            });
          }
          if (podeExcluirPedidos) {
            items.push({
              label: 'Excluir Pedido',
              icon: <Trash2 className="w-3.5 h-3.5" />,
              variant: 'danger',
              onClick: () => excluirPedido(pedido),
            });
          }
          return (
            <RowActionMenu
              primary={{
                label: 'Comanda',
                icon: <Printer className="w-3 h-3" />,
                onClick: () => onVisualizarComanda(pedido),
                className:
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer transition-colors',
              }}
              items={items}
            />
          );
        },
      },
    ],
    [produtos, podeEditarPedidos, podeExcluirPedidos]
  );

  const columnMap = useMemo(() => {
    const map: Record<string, ExcelColumnInput<Pedido>> = {};
    for (const col of pedidoColumns) {
      if (col.getter) {
        map[col.key] = { getter: col.getter, type: col.type };
      }
    }
    return map;
  }, [pedidoColumns]);

  const grid = useExcelGrid(lista, columnMap, { defaultPageSize: 25 });

  // Indicador fixo "Vendido Hoje" (independente do filtro de data atual, mesmo cálculo do Dashboard: ENTREGUE + CONCLUIDO)
  const vendidoHoje = useMemo(
    () => calcularVendidoHojePedidos(pedidos, hojeStr, fuso),
    [pedidos, hojeStr, fuso]
  );

  // Barra de totais baseada nas linhas filtradas (inclui filtros do topo + filtros da tabela)
  const totaisFiltro = useMemo(
    () => calcularTotaisPedidos(grid.processedRows),
    [grid.processedRows]
  );

  const temFiltroAlterado =
    periodo !== 'hoje' ||
    status !== 'TODOS' ||
    somenteEmAberto ||
    busca.trim() !== '' ||
    pagamento !== 'TODOS' ||
    entregadorId !== 'TODOS' ||
    origemCanal !== 'TODOS' ||
    tipoEntrega !== 'TODOS' ||
    bairroFiltro !== 'TODOS' ||
    grid.hasActiveFilters;

  const limparTodosFiltros = () => {
    setStatus('TODOS');
    selecionarPeriodo('hoje');
    setBusca('');
    setPagamento('TODOS');
    setEntregadorId('TODOS');
    setOrigemCanal('TODOS');
    setTipoEntrega('TODOS');
    setBairroFiltro('TODOS');
    grid.clearAllFilters();
  };

  const verPendentesAnteriores = () => {
    setStatus('TODOS');
    setPeriodo('todos');
    setCustomInicio('');
    setCustomFim('');
    setBusca('');
    setPagamento('TODOS');
    setEntregadorId('TODOS');
    setOrigemCanal('TODOS');
    setTipoEntrega('TODOS');
    setBairroFiltro('TODOS');
    grid.clearAllFilters();
    setSomenteEmAberto(true);
  };

  return (
    <div className="space-y-3 animate-fade-in">
      <TopBarTabs>
        <SegmentedTabs
          tabs={tabs}
          activeTab={status}
          onChange={(novoStatus) => {
            setStatus(novoStatus);
            if (novoStatus !== 'TODOS') setSomenteEmAberto(false);
          }}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {/* Barra de Filtros: Data + Caixas de Seleção */}
      <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-2xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-slate-200/80 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-300 dark:border-slate-700">
              {(
                [
                  ['hoje', 'Hoje'],
                  ['ontem', 'Ontem'],
                  ['7dias', '7D'],
                  ['mes', 'Mês'],
                  ['todos', 'Todos'],
                ] as Array<[PeriodoFiltro, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selecionarPeriodo(id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    periodo === id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-[10px] font-bold text-slate-400 uppercase">De</span>
                <input
                  type="date"
                  aria-label="Data inicial"
                  value={customInicio}
                  onChange={(e) => {
                    setCustomInicio(e.target.value);
                    setPeriodo('custom');
                    setSomenteEmAberto(false);
                  }}
                  className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer"
                />
              </div>
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Até</span>
                <input
                  type="date"
                  aria-label="Data final"
                  value={customFim}
                  onChange={(e) => {
                    setCustomFim(e.target.value);
                    setPeriodo('custom');
                    setSomenteEmAberto(false);
                  }}
                  className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {somenteEmAberto && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                Somente em aberto
                <button
                  type="button"
                  onClick={() => setSomenteEmAberto(false)}
                  className="hover:text-amber-950 cursor-pointer"
                  aria-label="Remover filtro de pedidos em aberto"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {temFiltroAlterado && (
              <button
                type="button"
                onClick={limparTodosFiltros}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] cursor-pointer transition-colors"
              >
                <FilterX className="w-3.5 h-3.5 text-slate-500" />
                <span>Restaurar Hoje</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative lg:col-span-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Código, cliente, tel. ou rua"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filtrar por forma de pagamento"
            value={pagamento}
            onChange={(e) => setPagamento(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
          >
            <option value="TODOS">Todas as formas</option>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="CARTAO_DEBITO">Cartão débito</option>
            <option value="CARTAO_CREDITO">Cartão crédito</option>
            <option value="A_PRAZO_FIADO">Fiado</option>
            <option value="VALE_PRE_PAGO">Vale Pré-Pago</option>
          </select>

          <select
            aria-label="Filtrar por entregador"
            value={entregadorId}
            onChange={(e) => setEntregadorId(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
          >
            <option value="TODOS">Todos os entregadores</option>
            <option value="SEM_ENTREGADOR">Sem entregador</option>
            {entregadores.map((entregador) => (
              <option key={entregador.id} value={entregador.id}>
                {entregador.nome}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por canal de origem"
            value={origemCanal}
            onChange={(e) => setOrigemCanal(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
          >
            <option value="TODOS">Todos os canais</option>
            <option value="PDV">{CANAL_LABEL.PDV}</option>
            <option value="CATALOGO_WEB">{CANAL_LABEL.CATALOGO_WEB}</option>
            <option value="RECORRENCIA">{CANAL_LABEL.RECORRENCIA}</option>
          </select>

          <select
            aria-label="Filtrar por tipo de entrega"
            value={tipoEntrega}
            onChange={(e) => setTipoEntrega(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
          >
            <option value="TODOS">Todos tipos de entrega</option>
            <option value="IMEDIATA">{ENTREGA_LABEL.IMEDIATA}</option>
            <option value="AGENDADA">{ENTREGA_LABEL.AGENDADA}</option>
            <option value="RETIRADA_BALCAO">{ENTREGA_LABEL.RETIRADA_BALCAO}</option>
          </select>

          <select
            aria-label="Filtrar por bairro"
            value={bairroFiltro}
            onChange={(e) => setBairroFiltro(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
          >
            <option value="TODOS">Todos os bairros</option>
            <option value="SEM_BAIRRO">Sem bairro informado</option>
            {bairrosOpcoes.map((nomeBairro) => (
              <option key={nomeBairro} value={nomeBairro}>
                {nomeBairro}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Faixa discreta de pendências de dias anteriores */}
      {pendentesForaDoPeriodo.length > 0 && !somenteEmAberto && (
        <div className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Há <strong>{pendentesForaDoPeriodo.length}</strong>{' '}
              {pendentesForaDoPeriodo.length === 1 ? 'pedido em aberto' : 'pedidos em aberto'} (Pendente / Em rota / Devolvido) fora de{' '}
              <strong>{limitesData.label}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={verPendentesAnteriores}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer transition-colors"
          >
            Ver pendentes anteriores
          </button>
        </div>
      )}

      {/* Barra de Totais */}
      <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-2xs">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-2.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <span>Vendido Hoje</span>
              <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-base sm:text-lg font-black text-emerald-900 dark:text-emerald-200 mt-0.5 tabular-nums">
              R$ {formatarMoedaBr(vendidoHoje.total)}
            </p>
            <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              {vendidoHoje.qtd} {vendidoHoje.qtd === 1 ? 'pedido realizado hoje' : 'pedidos realizados hoje'}
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Realizado no Filtro</span>
              <Receipt className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
              R$ {formatarMoedaBr(totaisFiltro.faturamentoRealizado)}
            </p>
            <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {totaisFiltro.qtdRealizados} {totaisFiltro.qtdRealizados === 1 ? 'entregue/conc.' : 'entregues/conc.'} • Ticket R$ {formatarMoedaBr(totaisFiltro.ticketMedio)}
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Em Aberto (Filtro)</span>
              <Clock className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <p className="text-base sm:text-lg font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">
              R$ {formatarMoedaBr(totaisFiltro.totalEmAberto)}
            </p>
            <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {totaisFiltro.qtdEmAberto} {totaisFiltro.qtdEmAberto === 1 ? 'pendente / em rota' : 'pendentes / em rota'}
              {totaisFiltro.qtdDevolvidos > 0 && ` • ${totaisFiltro.qtdDevolvidos} dev.`}
              {totaisFiltro.qtdCancelados > 0 && ` • ${totaisFiltro.qtdCancelados} canc.`}
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Qtd. no Filtro</span>
              <ClipboardList className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {totaisFiltro.qtdTotal} {totaisFiltro.qtdTotal === 1 ? 'pedido' : 'pedidos'}
            </p>
            <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate" title={limitesData.label}>
              Período: {limitesData.label}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-[11px]">
          <span className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-slate-400 mr-1">
            <CreditCard className="w-3.5 h-3.5" />
            Realizado por pagamento:
          </span>
          {totaisFiltro.pagamentosAtivos.length === 0 ? (
            <span className="text-slate-400 font-medium">Nenhum pagamento realizado neste filtro</span>
          ) : (
            totaisFiltro.pagamentosAtivos.map(([forma, info]) => {
              const cfg = PAGAMENTO_LABELS[forma] || {
                label: forma,
                cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
              };
              return (
                <span
                  key={forma}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-bold tabular-nums ${cfg.cls}`}
                >
                  <span>{cfg.label}:</span>
                  <span>R$ {formatarMoedaBr(info.total)}</span>
                  <span className="opacity-70 font-semibold">({info.count})</span>
                </span>
              );
            })
          )}
        </div>
      </div>

      <DataTable
        rows={lista}
        externalGrid={grid}
        columns={pedidoColumns}
        rowKey={(p) => p.id}
        exportFilename="pedidos"
        emptyMessage="Nenhum pedido neste filtro."
      />

      {/* Modal de Timeline de Eventos & Rastreio */}
      {pedidoTimeline && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => setPedidoTimeline(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#eaecf0] border border-slate-300 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-blue-400" />
                <div>
                  <h3 className="font-bold text-sm">Timeline do Pedido {pedidoTimeline.codigo}</h3>
                  <p className="text-[10px] text-slate-400">{pedidoTimeline.cliente?.nome}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPedidoTimeline(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto text-xs">
              {pedidoTimeline.rastreioToken && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-black text-emerald-900 uppercase block">
                      Link Público de Rastreio
                    </span>
                    <span className="text-[11px] font-mono text-emerald-800 truncate block">
                      /rastreio/{pedidoTimeline.rastreioToken}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copiarLinkRastreio(pedidoTimeline)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copiar
                    </button>
                    <a
                      href={`/rastreio/${pedidoTimeline.rastreioToken}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-bold text-[11px]"
                    >
                      <ExternalLink className="w-3 h-3" /> Abrir
                    </a>
                  </div>
                </div>
              )}

              {carregandoEventos ? (
                <div className="py-8 flex items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Carregando eventos...</span>
                </div>
              ) : eventosTimeline.length === 0 ? (
                <div className="py-6 text-center text-slate-500">Nenhum evento registrado para este pedido.</div>
              ) : (
                <ol className="relative border-l-2 border-blue-300 ml-2.5 space-y-3">
                  {eventosTimeline.map((ev) => (
                    <li key={ev.id} className="ml-4">
                      <span className="absolute -left-[9px] flex items-center justify-center w-4 h-4 rounded-full bg-blue-600 text-white ring-4 ring-[#eaecf0]">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                      </span>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 font-black text-[10px] uppercase">
                            {ev.tipo.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {new Date(ev.criadoEm).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-800">{ev.descricao}</p>
                        {ev.usuarioNome && (
                          <p className="text-[10px] text-slate-500">Por: {ev.usuarioNome}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      {pedidoEdicao && (
        <ModalEditarPedido
          pedido={pedidoEdicao}
          produtos={produtos}
          bairros={bairros}
          entregadores={entregadores}
          clientes={clientes}
          isOpen
          onClose={() => setPedidoEdicao(null)}
          onSalvar={salvarEdicao}
          onCancelarPedido={cancelarPedido}
          onReabrirPedido={reabrirPedido}
          onImprimirComanda={onVisualizarComanda}
        />
      )}
    </div>
  );
};
