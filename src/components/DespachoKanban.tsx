import React, { useState } from 'react';
import { Colaborador, Entregador, Pedido, TurnoEntregador, Usuario } from '../types';
import { avaliarAptidaoRhEntregador } from '../lib/vinculoRh';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';
import { TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS } from './DataTable';
import { nomeItemComCodigo } from '../lib/produto';
import { regrasOperacaoDaEmpresa } from '../lib/operacaoRegras';
import { abrirWhatsApp, gerarMensagemWhatsApp } from '../utils/whatsapp';
import {
  Truck,
  Printer,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  AlertTriangle,
  Flame,
  Droplet,
  Send,
  UserCheck,
  ChevronRight,
  Filter,
  BellRing,
  Radio,
  Zap,
  MessageCircle,
  Navigation,
  PlayCircle,
  Route,
  ClipboardList,
  X,
} from 'lucide-react';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions } from './TopBarPortal';
import { ModalRastreamentoEntregadores } from './ModalRastreamentoEntregadores';
import { ModalBaixaEntrega } from './ModalBaixaEntrega';
import { useFeedback } from './FeedbackSystem';
import { useModules } from '../contexts/TenantContext';
import {
  cargaDeItens,
  excessoDeCapacidade,
  minutosAntecedenciaAgenda,
  pedidoAtrasado,
  pedidoDentroDaJanela,
  somarCarga,
  sugerirEntregador,
} from '../lib/operacaoRegras';

interface Props {
  pedidos: Pedido[];
  entregadores: Entregador[];
  turnos?: TurnoEntregador[];
  colaboradores?: Colaborador[];
  usuarios?: Usuario[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onDespacharPedidos: (pedidosIds: string[], entregadorId: string, imprimir?: boolean) => Promise<void>;
  onVisualizarComanda: (pedido: Pedido) => void;
  onPedidoAtualizado?: () => void;
  onAbrirTurnoModal?: () => void;
}

export const DespachoKanban: React.FC<Props> = ({
  pedidos,
  entregadores,
  turnos = [],
  colaboradores = [],
  usuarios = [],
  usuarioLogado,
  activeTab = 'despacho',
  setActiveTab = (_tab?: MainTab) => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onDespacharPedidos,
  onVisualizarComanda,
  onPedidoAtualizado = () => {},
  onAbrirTurnoModal,
}) => {
  const { toast, confirmDialog, promptDialog, priorityAlert } = useFeedback();
  const { empresa, hasModule } = useModules();
  const temFrota = hasModule('frota_jornadas');
  const temGps = hasModule('app_entregador_gps');
  const regrasOp = React.useMemo(() => regrasOperacaoDaEmpresa(empresa), [empresa]);
  const [selecionados, setSelecionados] = useState<string[]>([]);

  // Quando frota_jornadas está ativo, restringe a entregadores com turno aberto e vínculo RH ativo; caso contrário libera todos os entregadores da loja.
  const entregadoresComTurnoAberto = React.useMemo(() => {
    if (!temFrota) return entregadores;
    return entregadores.filter((e) => {
      const temTurno =
        Boolean(e.turnoAtivoId) ||
        Boolean(turnos && turnos.some((t) => t.entregadorId === e.id && t.status === 'EM_ANDAMENTO'));
      if (!temTurno) return false;
      return avaliarAptidaoRhEntregador({
        ent: e,
        colaboradores,
        usuarios,
        exigirCnh: false,
      }).apto;
    });
  }, [entregadores, turnos, temFrota, colaboradores, usuarios]);

  const [entregadorDestino, setEntregadorDestino] = useState<string>(entregadoresComTurnoAberto[0]?.id || '');
  const [imprimirComanda, setImprimirComanda] = useState(() => {
    try {
      return localStorage.getItem('despacho-imprimir') === '1';
    } catch {
      return false;
    }
  });

  const chaveEntregadores = entregadoresComTurnoAberto.map((e) => e.id).join('|');
  const chaveSelecao = selecionados.join('|');
  React.useEffect(() => {
    if (entregadoresComTurnoAberto.length === 0) {
      setEntregadorDestino('');
      return;
    }
    const pedidosSelComCoords = pedidos.filter(
      (p) =>
        selecionados.includes(p.id) &&
        typeof p.cliente?.lat === 'number' &&
        typeof p.cliente?.lng === 'number' &&
        Number.isFinite(p.cliente.lat) &&
        Number.isFinite(p.cliente.lng) &&
        (p.cliente.lat !== 0 || p.cliente.lng !== 0)
    );
    const destino =
      pedidosSelComCoords.length > 0
        ? {
            lat:
              pedidosSelComCoords.reduce((acc, p) => acc + p.cliente.lat, 0) /
              pedidosSelComCoords.length,
            lng:
              pedidosSelComCoords.reduce((acc, p) => acc + p.cliente.lng, 0) /
              pedidosSelComCoords.length,
          }
        : null;
    const sugerido = sugerirEntregador(
      entregadoresComTurnoAberto,
      pedidos.filter((p) => p.status === 'EM_ROTA'),
      destino
    );
    setEntregadorDestino((sugerido || entregadoresComTurnoAberto[0]).id);
  }, [chaveEntregadores, chaveSelecao]);
  const [despachando, setDespachando] = useState(false);
  const [otimizandoRota, setOtimizandoRota] = useState(false);
  const [filtroEntregador, setFiltroEntregador] = useState<string>('TODOS');
  const [alertaPushEnviado, setAlertaPushEnviado] = useState<string | null>(null);
  const [modalRastreamentoAberto, setModalRastreamentoAberto] = useState(false);
  const [entregadorRastrearId, setEntregadorRastrearId] = useState<string | undefined>(undefined);
  const [pedidoParaBaixaHub, setPedidoParaBaixaHub] = useState<Pedido | null>(null);
  const [processandoAcaoId, setProcessandoAcaoId] = useState<string | null>(null);
  const [romaneioAberto, setRomaneioAberto] = useState(false);
  const [entregadorRomaneioId, setEntregadorRomaneioId] = useState<string>('');
  const [romaneioDados, setRomaneioDados] = useState<any>(null);
  const [carregandoRomaneio, setCarregandoRomaneio] = useState(false);

  const handleDevolverPedido = async (pedido: Pedido) => {
    const motivo = await promptDialog({
      titulo: `Devolver Pedido ${pedido.codigo}`,
      mensagem: `Informe o motivo da devolução do pedido ${pedido.codigo}:`,
      placeholder: 'Ex: Cliente ausente, endereço não localizado...',
      textoConfirmar: 'Registrar Devolução',
      obrigatorio: true,
    });
    if (!motivo) return;

    setProcessandoAcaoId(pedido.id);
    try {
      const res = await fetch('/api/entregador/devolver-pedido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pedidoId: pedido.id,
          entregadorId: pedido.entregadorId,
          motivoDevolucao: motivo,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao registrar devolução do pedido');
      }
      toast.sucesso(`Pedido ${pedido.codigo} devolvido para correção.`);
      onPedidoAtualizado();
    } catch (e: any) {
      await priorityAlert({
        titulo: 'Erro ao Devolver Pedido',
        mensagem: e.message,
        nivel: 'critico',
      });
    } finally {
      setProcessandoAcaoId(null);
    }
  };

  const handleCancelarPedido = async (pedido: Pedido) => {
    const motivo = await promptDialog({
      titulo: `Cancelar Pedido ${pedido.codigo}?`,
      mensagem: `Informe o motivo do cancelamento do pedido ${pedido.codigo}:`,
      placeholder: 'Ex: Cliente desistiu da compra, pedido duplicado...',
      textoConfirmar: 'Confirmar Cancelamento',
      obrigatorio: true,
    });
    if (!motivo) return;

    setProcessandoAcaoId(pedido.id);
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao cancelar pedido');
      }
      toast.sucesso(`Pedido ${pedido.codigo} cancelado.`);
      onPedidoAtualizado();
    } catch (e: any) {
      await priorityAlert({
        titulo: 'Erro ao Cancelar Pedido',
        mensagem: e.message,
        nivel: 'critico',
      });
    } finally {
      setProcessandoAcaoId(null);
    }
  };

  const handleEstornarBaixa = async (pedido: Pedido) => {
    const confirmado = await confirmDialog({
      titulo: `Estornar Entrega ${pedido.codigo}?`,
      mensagem: `O pedido ${pedido.codigo} retornará ao status EM ROTA e qualquer fiado ou vasilhames associados serão revertidos.`,
      textoConfirmar: 'Sim, Estornar Baixa',
      variante: 'aviso',
    });
    if (!confirmado) return;

    setProcessandoAcaoId(pedido.id);
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/estornar-baixa`, {
        method: 'POST',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.erro || 'Falha ao estornar baixa do pedido');
      }
      toast.sucesso(`Entrega do pedido ${pedido.codigo} estornada.`);
      onPedidoAtualizado();
    } catch (e: any) {
      await priorityAlert({
        titulo: 'Erro ao Estornar Baixa',
        mensagem: e.message,
        nivel: 'critico',
      });
    } finally {
      setProcessandoAcaoId(null);
    }
  };

  const antecedenciaAgenda = minutosAntecedenciaAgenda(empresa);
  const pedidosPendentes = pedidos
    .filter((p) => p.status === 'PENDENTE')
    .slice()
    .sort((a, b) => {
      if (a.ordemRota && b.ordemRota) return a.ordemRota - b.ordemRota;
      if (a.ordemRota) return -1;
      if (b.ordemRota) return 1;
      return (a.cliente?.bairroNome || '').localeCompare(b.cliente?.bairroNome || '');
    });
  const pedidosProntos = pedidosPendentes.filter((p) => pedidoDentroDaJanela(p, Date.now(), antecedenciaAgenda));
  const pedidosEmRota = pedidos
    .filter((p) => {
      if (p.status !== 'EM_ROTA') return false;
      if (filtroEntregador !== 'TODOS' && p.entregadorId !== filtroEntregador) return false;
      return true;
    })
    .slice()
    .sort((a, b) => (a.ordemRota ?? 9999) - (b.ordemRota ?? 9999));
  const pedidosEntregues = pedidos.filter((p) => {
    if (p.status !== 'ENTREGUE') return false;
    if (filtroEntregador !== 'TODOS' && p.entregadorId !== filtroEntregador) return false;
    return true;
  });

  const toggleSelecionar = (id: string) => {
    setSelecionados((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selecionarTodosPendentes = () => {
    if (selecionados.length === pedidosProntos.length) {
      setSelecionados([]);
    } else {
      setSelecionados(pedidosProntos.map((p) => p.id));
    }
  };

  const handleDespacho = async (imprimir = false) => {
    if (selecionados.length === 0) {
      toast.aviso('Selecione pelo menos um pedido pendente para despachar!');
      return;
    }
    if (!entregadorDestino || entregadoresComTurnoAberto.length === 0) {
      toast.aviso(
        temFrota
          ? 'O operador só pode escolher e despachar pedidos para entregadores com turno aberto no momento.'
          : 'Cadastre pelo menos um entregador para despachar pedidos.'
      );
      return;
    }
    const escolhidos = pedidos.filter((p) => selecionados.includes(p.id));
    const fora = escolhidos.find((p) => !pedidoDentroDaJanela(p, Date.now(), antecedenciaAgenda));
    if (fora) {
      toast.aviso(`Pedido ${fora.codigo} ainda está fora da janela de despacho (${antecedenciaAgenda} min antes do horário).`);
      return;
    }
    const entregadorEscolhidoPre = entregadores.find((e) => e.id === entregadorDestino);
    if (entregadorEscolhidoPre) {
      const aberta = pedidos
        .filter((p) => p.entregadorId === entregadorEscolhidoPre.id && p.status === 'EM_ROTA')
        .reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), { P13: 0, P20L: 0, P45: 0 });
      const aviso = excessoDeCapacidade(
        escolhidos.reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), aberta),
        entregadorEscolhidoPre
      );
      if (aviso) {
        if (empresa?.configuracoes?.bloquearDespachoAcimaCapacidade) {
          toast.aviso(aviso);
          return;
        }
        const seguir = await confirmDialog({
          titulo: 'Carga acima da capacidade',
          mensagem: `${aviso} Despachar mesmo assim?`,
          textoConfirmar: 'Despachar',
          variante: 'aviso',
        });
        if (!seguir) return;
      }
    }
    setDespachando(true);
    const entregadorEscolhido = entregadores.find((e) => e.id === entregadorDestino);
    const qtdPedidos = selecionados.length;

    try {
      await onDespacharPedidos(selecionados, entregadorDestino, imprimir);
      setSelecionados([]);
      setAlertaPushEnviado(
        `🔔 Notificação Push enviada via Supabase Realtime para o celular de ${entregadorEscolhido?.nome || 'Entregador'} (${qtdPedidos} pedido(s) despachado(s))!`
      );
      setTimeout(() => setAlertaPushEnviado(null), 6000);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro no Despacho',
        mensagem: err.message,
        nivel: 'critico',
      });
    } finally {
      setDespachando(false);
    }
  };

  const handleOtimizarRota = async () => {
    const idsAlvo =
      selecionados.length > 0
        ? selecionados
        : filtroEntregador !== 'TODOS'
        ? pedidosEmRota.map((p) => p.id)
        : pedidosProntos.map((p) => p.id);

    if (idsAlvo.length === 0) {
      toast.aviso('Não há pedidos selecionados ou na rota para otimizar.');
      return;
    }

    setOtimizandoRota(true);
    try {
      const res = await fetch('/api/despacho/roteirizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pedidosIds: idsAlvo,
          entregadorId: filtroEntregador !== 'TODOS' ? filtroEntregador : entregadorDestino || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao otimizar rota');
      }
      toast.sucesso(
        `Rota otimizada (${data.pedidosOrdenados?.length || idsAlvo.length} parada(s) • ~${data.distanciaTotalKm ?? 0} km • ${data.tempoTotalEstimadoMin ?? 0} min).`
      );
      onPedidoAtualizado();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao otimizar rota');
    } finally {
      setOtimizandoRota(false);
    }
  };

  const carregarRomaneio = async (entId: string) => {
    if (!entId) return;
    setCarregandoRomaneio(true);
    try {
      const res = await fetch(`/api/despacho/romaneio/${entId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao gerar romaneio');
      }
      setRomaneioDados(data);
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao carregar romaneio de carga');
    } finally {
      setCarregandoRomaneio(false);
    }
  };

  const entregadoresRomaneio = React.useMemo(() => {
    if (!temFrota) return entregadores;
    return entregadores.filter((e) => {
      const temTurnoAberto =
        Boolean(e.turnoAtivoId) ||
        turnos.some((t) => t.entregadorId === e.id && t.status === 'EM_ANDAMENTO');
      if (temTurnoAberto) return true;
      return pedidos.some(
        (p) => p.entregadorId === e.id && (p.status === 'EM_ROTA' || p.status === 'ENTREGUE')
      );
    });
  }, [temFrota, entregadores, turnos, pedidos]);

  const handleAbrirRomaneio = () => {
    const alvo =
      (filtroEntregador !== 'TODOS' && entregadoresRomaneio.some((e) => e.id === filtroEntregador)
        ? filtroEntregador
        : '') ||
      (entregadorDestino && entregadoresRomaneio.some((e) => e.id === entregadorDestino)
        ? entregadorDestino
        : '') ||
      entregadoresRomaneio[0]?.id ||
      '';
    setEntregadorRomaneioId(alvo);
    setRomaneioDados(null);
    setRomaneioAberto(true);
    if (alvo) {
      void carregarRomaneio(alvo);
    }
  };

  const handleImprimirRomaneio = () => {
    if (!romaneioDados) return;
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      toast.aviso('Permita pop-ups para imprimir o romaneio.');
      return;
    }
    const prodRows = (romaneioDados.saidaPorProduto || [])
      .map(
        (p: any) =>
          `<tr><td>${p.nomeProduto} (${p.tipoVasilhame})</td><td style="text-align:right">${p.quantidadeSaidaTotal}</td><td style="text-align:right">${p.quantidadeEmRota}</td><td style="text-align:right">${p.quantidadeEntregue}</td></tr>`
      )
      .join('');
    const pedRows = [...(romaneioDados.pedidosEmRota || []), ...(romaneioDados.pedidosEntregues || [])]
      .map(
        (p: any, i: number) =>
          `<tr><td>#${p.ordemRota || i + 1} ${p.codigo}</td><td>${p.cliente?.nome || ''}</td><td>${p.cliente?.endereco || ''}, ${p.cliente?.numero || ''} (${p.cliente?.bairroNome || ''})</td><td>${p.status}</td><td style="text-align:right">R$ ${Number(p.total || 0).toFixed(2)}</td></tr>`
      )
      .join('');
    win.document.write(`<!doctype html><html><head><title>Romaneio de Carga</title><style>body{font-family:Arial,sans-serif;padding:20px;font-size:12px;color:#111}h1{font-size:18px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#f1f5f9}.grid{display:flex;gap:16px;margin:10px 0}.box{flex:1;border:1px solid #cbd5e1;padding:10px;border-radius:6px}@media print{button{display:none}}</style></head><body>
      <button onclick="window.print()" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:6px;cursor:pointer;float:right">Imprimir</button>
      <h1>Romaneio Físico de Carga</h1>
      <div><strong>Empresa:</strong> ${romaneioDados.empresa?.nomeFantasia || 'MoveDelivery'} | <strong>Gerado em:</strong> ${new Date(romaneioDados.geradoEm).toLocaleString('pt-BR')}</div>
      <div><strong>Entregador:</strong> ${romaneioDados.entregador?.nome || ''} | <strong>Veículo:</strong> ${romaneioDados.entregador?.veiculo || ''} (${romaneioDados.entregador?.placa || ''})</div>
      <div class="grid">
        <div class="box"><strong>Troco Inicial:</strong> R$ ${Number(romaneioDados.retornoPrevistoValores?.trocoInicial || 0).toFixed(2)}<br/><strong>Dinheiro Esperado (c/ Troco):</strong> R$ ${Number(romaneioDados.retornoPrevistoValores?.totalDinheiroEsperadoComTroco || 0).toFixed(2)}</div>
        <div class="box"><strong>Retorno Previsto de Vazios:</strong> P13: ${romaneioDados.retornoPrevistoVazios?.P13 || 0} | P20L: ${romaneioDados.retornoPrevistoVazios?.P20L || 0} | P45: ${romaneioDados.retornoPrevistoVazios?.P45 || 0}</div>
      </div>
      <h3>Consolidação de Saída de Carga</h3>
      <table><thead><tr><th>Produto</th><th style="text-align:right">Total Saída</th><th style="text-align:right">Em Rota</th><th style="text-align:right">Entregue</th></tr></thead><tbody>${prodRows || '<tr><td colspan="4">Sem itens</td></tr>'}</tbody></table>
      <h3>Pedidos da Rota</h3>
      <table><thead><tr><th>Pedido</th><th>Cliente</th><th>Endereço</th><th>Status</th><th style="text-align:right">Valor</th></tr></thead><tbody>${pedRows || '<tr><td colspan="5">Sem pedidos</td></tr>'}</tbody></table>
      <p style="margin-top:30px">Assinatura Conferente Base: ___________________________ &nbsp;&nbsp; Assinatura Entregador: ___________________________</p>
    </body></html>`);
    win.document.close();
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Ações e Filtros de Despacho Montados na Barra Superior */}
      <TopBarActions>
        {/* Status Push Supabase */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-950/60 text-emerald-300 border border-emerald-800 text-[10px] font-bold shadow-2xs shrink-0">
          <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
          <span>Push Ativo</span>
        </div>

        {/* Botão Abertura e Assunção de Turnos */}
        {temFrota && onAbrirTurnoModal && (
          <button
            type="button"
            onClick={onAbrirTurnoModal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0 active:scale-95"
            title="Abrir novo turno ou assumir turno de outro entregador"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Turnos ({entregadoresComTurnoAberto.length} Ativos)</span>
          </button>
        )}

        {/* Botão Otimizar Rota */}
        <button
          type="button"
          disabled={otimizandoRota}
          onClick={handleOtimizarRota}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
          title="Ordenar paradas por menor distância (Nearest-Neighbor)"
        >
          <Route className="w-3.5 h-3.5" />
          <span>{otimizandoRota ? 'Otimizando...' : 'Otimizar Rota'}</span>
        </button>

        {/* Botão Romaneio de Carga */}
        <button
          type="button"
          onClick={handleAbrirRomaneio}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
          title="Visualizar / imprimir romaneio físico de carga"
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>Romaneio de Carga</span>
        </button>

        {/* Botão Rastreamento GPS */}
        {temGps && (
          <button
            id="btn-rastreamento-gps"
            onClick={() => {
              setEntregadorRastrearId(undefined);
              setModalRastreamentoAberto(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
          >
            <Navigation className="w-3.5 h-3.5 animate-pulse" />
            <span>Rastreamento GPS</span>
          </button>
        )}

        {/* Filtro de Entregador */}
        <div className="flex items-center gap-1 shrink-0">
          <select
            value={filtroEntregador}
            onChange={(e) => setFiltroEntregador(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-700 text-xs font-bold bg-slate-800 text-white focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-xs"
          >
            <option value="TODOS">Todos os Entregadores</option>
            {entregadores.map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.nome} ({ent.veiculo?.split(' ')[0]})
              </option>
            ))}
          </select>
        </div>
      </TopBarActions>

        {/* Push Alert Toast */}
        {alertaPushEnviado && (
          <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold flex items-center justify-between animate-fade-in shadow-xs">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-blue-600 animate-bounce shrink-0" />
              <span>{alertaPushEnviado}</span>
            </div>
            <button onClick={() => setAlertaPushEnviado(null)} className="text-slate-400 hover:text-slate-700 ml-2">
              ✕
            </button>
          </div>
        )}

        {/* Dispatch Action Panel (when pending orders exist) */}
        {pedidosPendentes.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <input
                type="checkbox"
                id="select-all-pending"
                checked={selecionados.length === pedidosProntos.length && pedidosProntos.length > 0}
                onChange={selecionarTodosPendentes}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <div>
                <span className="font-bold text-slate-900">
                  {selecionados.length} de {pedidosProntos.length} prontos para sair
                </span>
                <p className="text-[10px] text-slate-600">Escolha o entregador para assumir:</p>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-2">
              {entregadoresComTurnoAberto.length > 0 ? (
                <>
                <select
                  id="select-entregador-destino"
                  value={entregadorDestino}
                  onChange={(e) => setEntregadorDestino(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-800 bg-[#eaecf0] text-xs shadow-xs"
                >
                  {entregadoresComTurnoAberto.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      🛵 {ent.nome} ({ent.pedidosAtivosCount} em rota)
                    </option>
                  ))}
                </select>
                </>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold">
                  <span>{temFrota ? '⚠️ Nenhum entregador com turno aberto' : '⚠️ Nenhum entregador cadastrado'}</span>
                  {temFrota && onAbrirTurnoModal && (
                    <button
                      type="button"
                      onClick={onAbrirTurnoModal}
                      className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] cursor-pointer"
                    >
                      Abrir Turno
                    </button>
                  )}
                </div>
              )}

              <label className="flex items-center gap-1.5 text-[12px] text-slate-800 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={imprimirComanda}
                  onChange={(e) => {
                    setImprimirComanda(e.target.checked);
                    try {
                      localStorage.setItem('despacho-imprimir', e.target.checked ? '1' : '0');
                    } catch {
                      /* preferência local */
                    }
                  }}
                />
                Imprimir comanda
              </label>

              <button
                id="btn-despachar-apenas"
                disabled={despachando || selecionados.length === 0 || entregadoresComTurnoAberto.length === 0}
                onClick={() => handleDespacho(imprimirComanda)}
                className="flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm transition-all"
              >
                <Send className="w-4 h-4" />
                <span>{despachando ? 'Despachando...' : 'Despachar'}</span>
              </button>
            </div>
          </div>
        )}

      {/* Kanban Board Columns (3 Columns) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* COLUMN 1: PENDENTES (Na Base) */}
        <div className="bg-slate-100/90 p-3 rounded-xl border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
              <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm">1. Pendentes na Base</h3>
            </div>
            <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 text-[10px] font-black">
              {pedidosPendentes.length}
            </span>
          </div>

          <div className="space-y-2 min-h-[380px]">
            {pedidosPendentes.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <Clock className="w-5 h-5 mx-auto mb-1.5 opacity-40" />
                Nenhum pedido pendente.
              </div>
            ) : (
              pedidosPendentes.map((pedido) => {
                const isSelected = selecionados.includes(pedido.id);
                const naJanela = pedidoDentroDaJanela(pedido, Date.now(), antecedenciaAgenda);
                const atrasado = pedidoAtrasado(pedido);

                const handleOtimizarRota = async () => {
    const idsAlvo =
      selecionados.length > 0
        ? selecionados
        : filtroEntregador !== 'TODOS'
        ? pedidosEmRota.map((p) => p.id)
        : pedidosProntos.map((p) => p.id);

    if (idsAlvo.length === 0) {
      toast.aviso('Não há pedidos selecionados ou na rota para otimizar.');
      return;
    }

    setOtimizandoRota(true);
    try {
      const res = await fetch('/api/despacho/roteirizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pedidosIds: idsAlvo,
          entregadorId: filtroEntregador !== 'TODOS' ? filtroEntregador : entregadorDestino || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao otimizar rota');
      }
      toast.sucesso(
        `Rota otimizada (${data.pedidosOrdenados?.length || idsAlvo.length} parada(s) • ~${data.distanciaTotalKm ?? 0} km • ${data.tempoTotalEstimadoMin ?? 0} min).`
      );
      onPedidoAtualizado();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao otimizar rota');
    } finally {
      setOtimizandoRota(false);
    }
  };

  const carregarRomaneio = async (entId: string) => {
    if (!entId) return;
    setCarregandoRomaneio(true);
    try {
      const res = await fetch(`/api/despacho/romaneio/${entId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao gerar romaneio');
      }
      setRomaneioDados(data);
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao carregar romaneio de carga');
    } finally {
      setCarregandoRomaneio(false);
    }
  };

  const entregadoresRomaneio = React.useMemo(() => {
    if (!temFrota) return entregadores;
    return entregadores.filter((e) => {
      const temTurnoAberto =
        Boolean(e.turnoAtivoId) ||
        turnos.some((t) => t.entregadorId === e.id && t.status === 'EM_ANDAMENTO');
      if (temTurnoAberto) return true;
      return pedidos.some(
        (p) => p.entregadorId === e.id && (p.status === 'EM_ROTA' || p.status === 'ENTREGUE')
      );
    });
  }, [temFrota, entregadores, turnos, pedidos]);

  const handleAbrirRomaneio = () => {
    const alvo =
      (filtroEntregador !== 'TODOS' && entregadoresRomaneio.some((e) => e.id === filtroEntregador)
        ? filtroEntregador
        : '') ||
      (entregadorDestino && entregadoresRomaneio.some((e) => e.id === entregadorDestino)
        ? entregadorDestino
        : '') ||
      entregadoresRomaneio[0]?.id ||
      '';
    setEntregadorRomaneioId(alvo);
    setRomaneioDados(null);
    setRomaneioAberto(true);
    if (alvo) {
      void carregarRomaneio(alvo);
    }
  };

  const handleImprimirRomaneio = () => {
    if (!romaneioDados) return;
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      toast.aviso('Permita pop-ups para imprimir o romaneio.');
      return;
    }
    const prodRows = (romaneioDados.saidaPorProduto || [])
      .map(
        (p: any) =>
          `<tr><td>${p.nomeProduto} (${p.tipoVasilhame})</td><td style="text-align:right">${p.quantidadeSaidaTotal}</td><td style="text-align:right">${p.quantidadeEmRota}</td><td style="text-align:right">${p.quantidadeEntregue}</td></tr>`
      )
      .join('');
    const pedRows = [...(romaneioDados.pedidosEmRota || []), ...(romaneioDados.pedidosEntregues || [])]
      .map(
        (p: any, i: number) =>
          `<tr><td>#${p.ordemRota || i + 1} ${p.codigo}</td><td>${p.cliente?.nome || ''}</td><td>${p.cliente?.endereco || ''}, ${p.cliente?.numero || ''} (${p.cliente?.bairroNome || ''})</td><td>${p.status}</td><td style="text-align:right">R$ ${Number(p.total || 0).toFixed(2)}</td></tr>`
      )
      .join('');
    win.document.write(`<!doctype html><html><head><title>Romaneio de Carga</title><style>body{font-family:Arial,sans-serif;padding:20px;font-size:12px;color:#111}h1{font-size:18px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#f1f5f9}.grid{display:flex;gap:16px;margin:10px 0}.box{flex:1;border:1px solid #cbd5e1;padding:10px;border-radius:6px}@media print{button{display:none}}</style></head><body>
      <button onclick="window.print()" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:6px;cursor:pointer;float:right">Imprimir</button>
      <h1>Romaneio Físico de Carga</h1>
      <div><strong>Empresa:</strong> ${romaneioDados.empresa?.nomeFantasia || 'MoveDelivery'} | <strong>Gerado em:</strong> ${new Date(romaneioDados.geradoEm).toLocaleString('pt-BR')}</div>
      <div><strong>Entregador:</strong> ${romaneioDados.entregador?.nome || ''} | <strong>Veículo:</strong> ${romaneioDados.entregador?.veiculo || ''} (${romaneioDados.entregador?.placa || ''})</div>
      <div class="grid">
        <div class="box"><strong>Troco Inicial:</strong> R$ ${Number(romaneioDados.retornoPrevistoValores?.trocoInicial || 0).toFixed(2)}<br/><strong>Dinheiro Esperado (c/ Troco):</strong> R$ ${Number(romaneioDados.retornoPrevistoValores?.totalDinheiroEsperadoComTroco || 0).toFixed(2)}</div>
        <div class="box"><strong>Retorno Previsto de Vazios:</strong> P13: ${romaneioDados.retornoPrevistoVazios?.P13 || 0} | P20L: ${romaneioDados.retornoPrevistoVazios?.P20L || 0} | P45: ${romaneioDados.retornoPrevistoVazios?.P45 || 0}</div>
      </div>
      <h3>Consolidação de Saída de Carga</h3>
      <table><thead><tr><th>Produto</th><th style="text-align:right">Total Saída</th><th style="text-align:right">Em Rota</th><th style="text-align:right">Entregue</th></tr></thead><tbody>${prodRows || '<tr><td colspan="4">Sem itens</td></tr>'}</tbody></table>
      <h3>Pedidos da Rota</h3>
      <table><thead><tr><th>Pedido</th><th>Cliente</th><th>Endereço</th><th>Status</th><th style="text-align:right">Valor</th></tr></thead><tbody>${pedRows || '<tr><td colspan="5">Sem pedidos</td></tr>'}</tbody></table>
      <p style="margin-top:30px">Assinatura Conferente Base: ___________________________ &nbsp;&nbsp; Assinatura Entregador: ___________________________</p>
    </body></html>`);
    win.document.close();
  };

  return (
                  <div
                    key={pedido.id}
                    className={`p-3 rounded-lg bg-[#eaecf0] border transition-all shadow-xs space-y-2 text-xs ${
                      isSelected
                        ? 'border-blue-500 ring-2 ring-blue-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={!naJanela}
                          onChange={() => naJanela && toggleSelecionar(pedido.id)}
                          className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                        />
                        <span className="font-black text-slate-900 text-xs">{pedido.codigo}</span>
                        {pedido.ordemRota && (
                          <span className="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 font-black text-[9px]">
                            #{pedido.ordemRota}
                          </span>
                        )}
                        {!naJanela && <span className="text-[9px] font-bold text-amber-700">aguardando horário</span>}
                        {atrasado && <span className="text-[9px] font-bold text-rose-700">atrasado</span>}
                        <span className="text-[10px] text-slate-500 font-mono">
                          {formatarDataHora(pedido.criadoEm)}
                        </span>
                      </div>
                      <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[9px]">
                        Pendente
                      </span>
                    </div>

                    {/* Customer details */}
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900 text-xs">{pedido.cliente.nome}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {pedido.cliente.endereco}, {pedido.cliente.numero} •{' '}
                          <strong>{pedido.cliente.bairroNome}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Agendamento Badge */}
                    {pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada && (
                      <div className="flex items-center gap-1 text-[10px] bg-amber-50 text-amber-900 border border-amber-300 px-2 py-0.5 rounded font-bold">
                        <Clock className="w-3 h-3 text-amber-600" />
                        <span>Agendado: {formatarDataHora(pedido.dataHoraEntregaAgendada)}</span>
                      </div>
                    )}

                    {/* Items chips */}
                    <div className="pt-1.5 border-t border-slate-100 space-y-0.5">
                      {pedido.itens.map((it, idx) => (
                        <div key={idx} className="flex justify-between text-[11px]">
                          <span className="text-slate-700 truncate pr-2">
                            <strong>{it.quantidade}x</strong> {nomeItemComCodigo(it)}{' '}
                            <span className="text-[10px] text-slate-500">
                              ({it.tipoVenda === 'RECARGA' ? 'Troca' : 'Completo'})
                            </span>
                          </span>
                          <span className="font-semibold font-mono">{formatarMoeda(it.subtotal)}</span>
                        </div>
                      ))}
                    </div>

                    {/* Total & Action */}
                    <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1">
                      <div>
                        <span className="text-[9px] text-slate-500">Total:</span>
                        <div className="font-black font-mono text-blue-700 text-xs">{formatarMoeda(pedido.total)}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => abrirWhatsApp(pedido.cliente.telefone, gerarMensagemWhatsApp(pedido, 'CONFIRMACAO'))}
                          className="inline-flex items-center justify-center w-7 h-7 rounded text-emerald-800 hover:bg-emerald-100"
                          title="WhatsApp do pedido"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onVisualizarComanda(pedido)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] transition-colors"
                        >
                          <Printer className="w-3 h-3" />
                          Comanda
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* COLUMN 2: EM ROTA (Com os Entregadores na Rua) */}
        <div className="bg-blue-50/40 p-3 rounded-xl border border-blue-200 space-y-2.5">
          <div className="flex items-center justify-between pb-1.5 border-b border-blue-200">
            <div className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-blue-600" />
              <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm">2. Em Rota (Na Rua)</h3>
            </div>
            <span className="px-1.5 py-0.2 rounded bg-blue-200 text-blue-900 text-[10px] font-black">
              {pedidosEmRota.length}
            </span>
          </div>

          <div className="space-y-2 min-h-[380px]">
            {pedidosEmRota.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <Truck className="w-5 h-5 mx-auto mb-1.5 opacity-40 text-blue-400" />
                Nenhum pedido em trânsito.
              </div>
            ) : (
              pedidosEmRota.map((pedido) => (
                <div
                  key={pedido.id}
                  className="p-3 rounded-lg bg-[#eaecf0] border border-blue-200 shadow-xs space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        {pedido.ordemRota && (
                          <span className="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 font-black text-[9px]">
                            Parada #{pedido.ordemRota}
                          </span>
                        )}
                        <span className="font-black text-slate-900 text-xs">{pedido.codigo}</span>
                      </div>
                      <div className="text-[10px] text-blue-600 font-bold mt-0.5">
                        🛵 {pedido.entregadorNome || 'Entregador atribuído'}
                      </div>
                    </div>
                    <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 font-bold text-[9px]">
                      Em Rota
                    </span>
                  </div>

                  {/* Customer details */}
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 text-xs">{pedido.cliente.nome}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {pedido.cliente.endereco}, {pedido.cliente.numero} ({pedido.cliente.bairroNome})
                    </div>
                  </div>

                  {/* Agendamento Badge */}
                  {pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada && (
                    <div className="flex items-center gap-1 text-[10px] bg-amber-50 text-amber-900 border border-amber-300 px-2 py-0.5 rounded font-bold">
                      <Clock className="w-3 h-3 text-amber-600" />
                      <span>Agendado: {formatarDataHora(pedido.dataHoraEntregaAgendada)}</span>
                    </div>
                  )}

                  {/* Pagamento Previsto */}
                  <div className="p-1.5 rounded bg-slate-50 border border-slate-100 flex items-center justify-between text-[11px]">
                    <div className="text-slate-600">
                      {pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 1 ? (
                        <span className="font-semibold text-purple-700">
                          Múltiplos ({pedido.pagamentosPrevistos.map((p) => p.forma).join('+')})
                        </span>
                      ) : (
                        <span>Forma: {pedido.formaPagamentoPrevista}</span>
                      )}
                    </div>
                    <span className="font-black font-mono text-slate-900">{formatarMoeda(pedido.total)}</span>
                  </div>

                    {/* Comanda and WhatsApp Button & Dar Baixa */}
                    <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] flex-wrap gap-1">
                      <span className="text-[10px] text-slate-500 font-mono">
                        {formatarDataHora(pedido.despachadoEm)}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {temGps && pedido.entregadorId && (
                          <button
                            onClick={() => {
                              setEntregadorRastrearId(pedido.entregadorId);
                              setModalRastreamentoAberto(true);
                            }}
                            className="flex items-center gap-1 text-sky-600 hover:text-sky-800 font-bold text-[11px]"
                            title="Rastrear entregador no mapa"
                          >
                            <Navigation className="w-3 h-3" /> GPS
                          </button>
                        )}
                        <button
                          onClick={() => abrirWhatsApp(pedido.cliente.telefone, gerarMensagemWhatsApp(pedido, 'ROTA'))}
                          className="inline-flex items-center justify-center w-7 h-7 rounded text-emerald-800 hover:bg-emerald-100"
                          title="WhatsApp: pedido saiu para entrega"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onVisualizarComanda(pedido)}
                          className="flex items-center gap-1 text-blue-600 hover:text-blue-800 font-bold text-[11px]"
                        >
                          <Printer className="w-3 h-3" /> Comanda
                        </button>
                        {regrasOp.permitirBaixaEntregaNoHub ? (
                          <button
                            onClick={() => setPedidoParaBaixaHub(pedido)}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] shadow-xs transition-all active:scale-95 cursor-pointer"
                            title="Dar baixa no pedido e registrar recolhimento de cascos"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Dar Baixa</span>
                          </button>
                        ) : (
                          <span
                            className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 font-bold text-[10px]"
                            title="Baixa configurada para ser feita exclusivamente pelo App do Entregador"
                          >
                            Baixa via App
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Ações de Devolução e Cancelamento em Rota */}
                    <div className="pt-1 border-t border-slate-100 flex items-center justify-end gap-1.5 text-[10px]">
                      <button
                        type="button"
                        disabled={processandoAcaoId === pedido.id}
                        onClick={() => handleDevolverPedido(pedido)}
                        className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold transition-colors cursor-pointer"
                        title="Devolver pedido à base para reentrega ou ajuste"
                      >
                        ↩ Devolver à Base
                      </button>
                      <button
                        type="button"
                        disabled={processandoAcaoId === pedido.id}
                        onClick={() => handleCancelarPedido(pedido)}
                        className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold transition-colors cursor-pointer"
                        title="Cancelar pedido e estornar estoque"
                      >
                        ✕ Cancelar Pedido
                      </button>
                    </div>
                  </div>
                )
              )
            )}
          </div>
        </div>

        {/* COLUMN 3: ENTREGUES (Aguardando Acerto no Final do Turno) */}
        <div className="bg-emerald-50/40 p-3 rounded-xl border border-emerald-200 space-y-2.5">
          <div className="flex items-center justify-between pb-1.5 border-b border-emerald-200">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm">3. Entregues (Aguardando Acerto)</h3>
            </div>
            <span className="px-1.5 py-0.2 rounded bg-emerald-200 text-emerald-900 text-[10px] font-black">
              {pedidosEntregues.length}
            </span>
          </div>

          <div className="space-y-2 min-h-[380px]">
            {pedidosEntregues.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <CheckCircle2 className="w-5 h-5 mx-auto mb-1.5 opacity-40 text-emerald-400" />
                Nenhuma entrega concluída aguardando acerto.
              </div>
            ) : (
              pedidosEntregues.map((pedido) => (
                <div
                  key={pedido.id}
                  className="p-3 rounded-lg bg-[#eaecf0] border border-emerald-200 shadow-xs space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-black text-slate-900 text-xs">{pedido.codigo}</span>
                      <div className="text-[10px] text-emerald-700 font-bold">
                        ✓ {pedido.entregadorNome}
                      </div>
                    </div>
                    <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-bold text-[9px]">
                      Entregue
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 space-y-0.5">
                    <div className="font-bold text-slate-900">{pedido.cliente.nome}</div>
                    <div className="text-[11px] text-slate-800 font-mono">
                      {pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 1 ? (
                        <span className="text-purple-700 font-semibold">
                          Pago Dividido: {pedido.pagamentosRealizados.map((p) => `${p.forma} (${formatarMoeda(p.valor)})`).join(', ')}
                        </span>
                      ) : (
                        <span>
                          Pago: {pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista} (
                          {formatarMoeda(pedido.valorRecebido || pedido.total)})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Resumo de Cascos Recolhidos e Vales-Casco */}
                  {pedido.cascosRecolhidos && pedido.cascosRecolhidos.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap pt-1 border-t border-emerald-100">
                      {pedido.cascosRecolhidos.map((c, cIdx) => (
                        <span
                          key={cIdx}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 ${
                            c.quantidadeRecolhida > 0
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}
                        >
                          📦 {c.quantidadeRecolhida}x {c.nomeCasco} {c.quantidadePendente > 0 ? `(⚠️ ${c.quantidadePendente} Vale-Casco)` : '✓'}
                        </span>
                      ))}
                    </div>
                  )}

                  {pedido.origemOffline && (
                    <div className="text-[9px] bg-purple-50 text-purple-700 font-bold px-1.5 py-0.5 rounded border border-purple-200">
                      ⚡ Registrado Offline
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 flex-wrap gap-1">
                    <span className="text-[10px] text-slate-500 font-mono">
                      Entregue: {formatarDataHora(pedido.entregueEm)}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        onClick={() => abrirWhatsApp(pedido.cliente.telefone, gerarMensagemWhatsApp(pedido, 'CONCLUIDO'))}
                        className="inline-flex items-center justify-center w-7 h-7 rounded text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        title="WhatsApp: pedido entregue"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={processandoAcaoId === pedido.id}
                        onClick={() => handleEstornarBaixa(pedido)}
                        className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-300 font-bold text-[10px] transition-colors cursor-pointer"
                        title="Estornar baixa e reabrir pedido em rota"
                      >
                        ↩ Estornar Baixa
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('acerto')}
                        className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] transition-colors cursor-pointer shadow-2xs"
                        title="Ir para o Acerto de Caixa para este entregador"
                      >
                        <span>💵 Acertar Caixa ➔</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal de Baixa de Pedido no Hub (Desktop/Web) */}
      <ModalBaixaEntrega
        pedido={pedidoParaBaixaHub}
        isOpen={Boolean(pedidoParaBaixaHub)}
        onClose={() => setPedidoParaBaixaHub(null)}
        nomeOperadorOuEntregador={usuarioLogado?.nome || 'Operador de Despacho'}
        onConfirmarBaixa={async (dados) => {
          if (!pedidoParaBaixaHub) return;
          const res = await fetch(`/api/pedidos/${pedidoParaBaixaHub.id}/baixa`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dados),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Erro ao registrar baixa');
          }
          setPedidoParaBaixaHub(null);
          onPedidoAtualizado();
        }}
      />

      {/* Modal de Rastreamento de Frota & Histórico de Trajeto */}
      <ModalRastreamentoEntregadores
        aberto={modalRastreamentoAberto}
        onFechar={() => setModalRastreamentoAberto(false)}
        entregadores={entregadores}
        pedidos={pedidos}
        entregadorInicialId={entregadorRastrearId}
      />

      {/* Modal Romaneio Físico de Carga */}
      {romaneioAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-black">Romaneio Físico de Carga</h3>
                  <p className="text-[11px] text-slate-400">
                    Conferência de saída de cheios, troco inicial e retorno previsto
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {entregadoresRomaneio.length > 0 && (
                  <select
                    value={entregadorRomaneioId}
                    onChange={(e) => {
                      setEntregadorRomaneioId(e.target.value);
                      void carregarRomaneio(e.target.value);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-white"
                  >
                    {entregadoresRomaneio.map((ent) => {
                      const emTurno =
                        !temFrota ||
                        Boolean(ent.turnoAtivoId) ||
                        turnos.some((t) => t.entregadorId === ent.id && t.status === 'EM_ANDAMENTO');
                      return (
                        <option key={ent.id} value={ent.id}>
                          {ent.nome}
                          {!emTurno ? ' (Sem turno • pendente acerto)' : ''}
                        </option>
                      );
                    })}
                  </select>
                )}
                {romaneioDados && entregadoresRomaneio.length > 0 && (
                  <button
                    type="button"
                    onClick={handleImprimirRomaneio}
                    className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRomaneioAberto(false)}
                  className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              {entregadoresRomaneio.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 mx-auto flex items-center justify-center">
                    <PlayCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-black text-sm text-slate-900 dark:text-white">
                      Nenhum entregador com turno iniciado
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Inicie um turno de entregador (com veículo e troco inicial) para gerar e imprimir o Romaneio Físico de Carga.
                    </p>
                  </div>
                  {temFrota && onAbrirTurnoModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setRomaneioAberto(false);
                        onAbrirTurnoModal();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>Iniciar Turno</span>
                    </button>
                  )}
                </div>
              ) : carregandoRomaneio ? (
                <div className="py-12 text-center text-slate-500">Carregando romaneio...</div>
              ) : !romaneioDados ? (
                <div className="py-12 text-center text-slate-500">
                  Selecione um entregador para visualizar o romaneio.
                </div>
              ) : (
                <>
                  {romaneioDados.semTurnoAtivo && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        Este entregador está <strong>sem turno ativo no momento</strong>; exibindo apenas pedidos em rota ou entregues pendentes de acerto.
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Entregador / Veículo</span>
                      <p className="font-black text-slate-900 dark:text-white mt-0.5">
                        {romaneioDados.entregador?.nome}
                      </p>
                      <p className="text-[11px] text-slate-500">{romaneioDados.entregador?.veiculo}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase">Troco & Dinheiro Esperado</span>
                      <p className="font-black text-emerald-800 dark:text-emerald-300 mt-0.5 font-mono">
                        Troco: {formatarMoeda(romaneioDados.retornoPrevistoValores?.trocoInicial || 0)}
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono">
                        Espécie c/ Troco: {formatarMoeda(romaneioDados.retornoPrevistoValores?.totalDinheiroEsperadoComTroco || 0)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                      <span className="text-[10px] font-bold text-amber-700 uppercase">Retorno Previsto Vazios</span>
                      <p className="font-black text-amber-900 dark:text-amber-300 mt-0.5">
                        P13: {romaneioDados.retornoPrevistoVazios?.P13 || 0} • P20L: {romaneioDados.retornoPrevistoVazios?.P20L || 0} • P45: {romaneioDados.retornoPrevistoVazios?.P45 || 0}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-black text-slate-900 dark:text-white mb-2">
                      Saída de Carga Consolidada por Produto
                    </h4>
                    <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className={TABLE_THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TABLE_TH_CLASS}>Produto</th>
                            <th scope="col" className={TABLE_TH_CLASS}>Vasilhame</th>
                            <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Saída Total</th>
                            <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Em Rota</th>
                            <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Entregues</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                          {(romaneioDados.saidaPorProduto || []).length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-4 text-center text-slate-400">
                                Nenhum item carregado no turno atual.
                              </td>
                            </tr>
                          ) : (
                            (romaneioDados.saidaPorProduto || []).map((item: any) => (
                              <tr key={item.produtoId} className={TABLE_TR_CLASS}>
                                <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                                  {item.nomeProduto}
                                </td>
                                <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{item.tipoVasilhame}</td>
                                <td className="py-2 px-3 text-right font-black font-mono tabular-nums">
                                  {item.quantidadeSaidaTotal}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                                  {item.quantidadeEmRota}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                                  {item.quantidadeEntregue}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-black text-slate-900 dark:text-white mb-2">
                      Pedidos em Rota ({(romaneioDados.pedidosEmRota || []).length}) & Entregues ({(romaneioDados.pedidosEntregues || []).length})
                    </h4>
                    <div className="space-y-1.5">
                      {[...(romaneioDados.pedidosEmRota || []), ...(romaneioDados.pedidosEntregues || [])].map(
                        (p: Pedido, idx: number) => (
                          <div
                            key={p.id}
                            className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-black text-slate-900 dark:text-white">
                                #{p.ordemRota || idx + 1} {p.codigo}
                              </span>{' '}
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                — {p.cliente?.nome}
                              </span>
                              <div className="text-[10px] text-slate-500 truncate">
                                {p.cliente?.endereco}, {p.cliente?.numero} ({p.cliente?.bairroNome})
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-black font-mono text-slate-900 dark:text-white block">
                                {formatarMoeda(p.total)}
                              </span>
                              <span className="text-[10px] font-bold text-slate-500">{p.status}</span>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
