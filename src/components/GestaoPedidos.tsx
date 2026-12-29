import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  History,
  Layers,
  Link2,
  Loader2,
  Printer,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  BairroTaxa,
  Cliente,
  Entregador,
  FormaPagamento,
  Pedido,
  PedidoEvento,
  Produto,
  StatusPedido,
  Usuario,
} from '../types';
import { nomeItemComCodigo } from '../lib/produto';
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
  onPedidoAtualizado: () => void;
  onVisualizarComanda: (pedido: Pedido) => void;
}

type FiltroStatus = 'TODOS' | StatusPedido;

const STATUS_LABEL: Record<FiltroStatus, string> = {
  TODOS: 'Todos',
  PENDENTE: 'Pendentes',
  EM_ROTA: 'Em rota',
  ENTREGUE: 'Entregues',
  CONCLUIDO: 'Concluídos',
  CANCELADO: 'Cancelados',
  DEVOLVIDO_CORRECAO: 'Devolvidos',
};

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
  onPedidoAtualizado,
  onVisualizarComanda,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const [status, setStatus] = useState<FiltroStatus>('TODOS');
  const [busca, setBusca] = useState('');
  const [pagamento, setPagamento] = useState('TODOS');
  const [entregadorId, setEntregadorId] = useState('TODOS');
  const [pedidoEdicao, setPedidoEdicao] = useState<Pedido | null>(null);

  // Timeline de eventos
  const [pedidoTimeline, setPedidoTimeline] = useState<Pedido | null>(null);
  const [eventosTimeline, setEventosTimeline] = useState<PedidoEvento[]>([]);
  const [carregandoEventos, setCarregandoEventos] = useState(false);

  const usuarioAtivo = usuarioLogado || lerUsuarioLocal();
  const ehAdmin = usuarioAtivo?.perfil === 'SUPER_ADMIN' || usuarioAtivo?.perfil === 'ADMIN';
  const podeEditarPedidos = ehAdmin || Boolean(usuarioAtivo?.permissoes?.editarPedidos);
  const podeExcluirPedidos = ehAdmin || Boolean(usuarioAtivo?.permissoes?.cancelarPedidos);

  const contagem = useMemo(() => {
    const base: Record<string, number> = { TODOS: pedidos.length };
    for (const pedido of pedidos) base[pedido.status] = (base[pedido.status] || 0) + 1;
    return base;
  }, [pedidos]);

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
    const termo = busca.trim().toLowerCase();
    return [...pedidos]
      .filter((pedido) => {
        if (status !== 'TODOS' && pedido.status !== status) return false;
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
        return true;
      })
      .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  }, [pedidos, status, busca, pagamento, entregadorId]);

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

  const pedidoColumns: DataTableColumn<Pedido>[] = [
    {
      key: 'codigo',
      label: 'Pedido',
      getter: (p) => p.codigo,
      tdClassName: 'font-black text-slate-900 dark:text-slate-100',
      render: (pedido) => (
        <span title={pedido.origemCanal === 'CATALOGO_WEB' ? 'Catálogo Web' : pedido.origemCanal === 'RECORRENCIA' ? 'Recorrência' : 'PDV'}>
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
      render: (pedido) => `R$ ${pedido.total.toFixed(2)}`,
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
  ];

  return (
    <div className="space-y-3 animate-fade-in">
      <TopBarTabs>
        <SegmentedTabs tabs={tabs} activeTab={status} onChange={setStatus} variant="topbar" size="sm" />
      </TopBarTabs>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Código, cliente, telefone ou rua"
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900"
          />
        </div>
        <select
          value={pagamento}
          onChange={(e) => setPagamento(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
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
          value={entregadorId}
          onChange={(e) => setEntregadorId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold"
        >
          <option value="TODOS">Todos os entregadores</option>
          <option value="SEM_ENTREGADOR">Sem entregador</option>
          {entregadores.map((entregador) => (
            <option key={entregador.id} value={entregador.id}>
              {entregador.nome}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        rows={lista}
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
