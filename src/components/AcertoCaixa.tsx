import React, { useState, useEffect, useMemo } from 'react';
import { Colaborador, Entregador, FechamentoCaixaEntregador, Pedido, TurnoEntregador, Usuario, Veiculo } from '../types';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';
import {
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Receipt,
  UserCheck,
  TrendingUp,
  FileText,
  Calendar,
  Lock,
  History,
  Clock,
  ChevronRight,
  PlayCircle,
  Gauge,
  Bike,
  ArrowLeftRight,
} from 'lucide-react';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { AberturaTurnoModal } from './AberturaTurnoModal';
import { CaixaBalcaoPanel } from './CaixaBalcaoPanel';
import { useFeedback } from './FeedbackSystem';
import { useModules } from '../contexts/TenantContext';

interface Props {
  pedidos: Pedido[];
  entregadores: Entregador[];
  veiculos?: Veiculo[];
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
  onAcertoConcluido: () => void;
  onTurnoIniciado?: (turno?: TurnoEntregador) => void;
  onTurnoFechado?: (turno?: TurnoEntregador) => void;
}

export const AcertoCaixa: React.FC<Props> = ({
  pedidos,
  entregadores,
  veiculos = [],
  turnos = [],
  colaboradores = [],
  usuarios = [],
  usuarioLogado,
  activeTab = 'acerto',
  setActiveTab = () => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onAcertoConcluido,
  onTurnoIniciado = (_turno?: TurnoEntregador) => {},
  onTurnoFechado = (_turno?: TurnoEntregador) => {},
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const { hasModule } = useModules();
  const temFrota = hasModule('frota_jornadas');
  const entregadoresAbertos = useMemo(
    () =>
      entregadores.filter((entregador) => {
        if (!temFrota) return true;
        if (entregador.turnoAtivoId) return true;
        if (turnos.some((turno) => turno.entregadorId === entregador.id && turno.status === 'EM_ANDAMENTO')) return true;
        return pedidos.some((p) => p.entregadorId === entregador.id && p.status === 'ENTREGUE');
      }),
    [entregadores, turnos, pedidos, temFrota]
  );
  const [entregadorId, setEntregadorId] = useState<string>(entregadoresAbertos[0]?.id || '');

  useEffect(() => {
    if (!entregadoresAbertos.some((entregador) => entregador.id === entregadorId)) {
      setEntregadorId(entregadoresAbertos[0]?.id || '');
    }
  }, [entregadoresAbertos, entregadorId]);
  const [dinheiroContado, setDinheiroContado] = useState<string>('');
  const [kmFinalInput, setKmFinalInput] = useState<string>('');
  const [cascosP13Contados, setCascosP13Contados] = useState<string>('');
  const [cascosP20LContados, setCascosP20LContados] = useState<string>('');
  const [observacoesFechamento, setObservacoesFechamento] = useState('');
  const [encerrarTurnoNoAcerto, setEncerrarTurnoNoAcerto] = useState(true);
  const [fechando, setFechando] = useState(false);
  const [estornandoId, setEstornandoId] = useState<string | null>(null);
  const [pedidosSelecionadosIds, setPedidosSelecionadosIds] = useState<string[]>([]);
  const [ultimoFechamento, setUltimoFechamento] = useState<FechamentoCaixaEntregador | null>(null);
  const [historicoFechamentos, setHistoricoFechamentos] = useState<FechamentoCaixaEntregador[]>([]);
  const [abaAcerto, setAbaAcerto] = useState<'fechamento' | 'balcao' | 'historico'>('fechamento');
  const [modalAberturaTurno, setModalAberturaTurno] = useState(false);
  const [modalTransferenciaAberto, setModalTransferenciaAberto] = useState(false);
  const [entregadorDestinoTransferencia, setEntregadorDestinoTransferencia] = useState('');
  const [motivoTransferencia, setMotivoTransferencia] = useState('');
  const [transferindoCaixa, setTransferindoCaixa] = useState(false);

  const entregadorSelecionado = entregadoresAbertos.find((e) => e.id === entregadorId);

  const carregarHistorico = async () => {
    if (!entregadorId) return;
    try {
      const res = await fetch(`/api/acerto/fechamentos?entregadorId=${entregadorId}`);
      if (res.ok) {
        const data = await res.json();
        setHistoricoFechamentos(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarHistorico();
  }, [entregadorId]);

  // Pedidos entregues aguardando fechamento para esse entregador
  const pedidosParaAcerto = pedidos.filter(
    (p) => p.entregadorId === entregadorId && p.status === 'ENTREGUE'
  );

  // Sincroniza seleção de pedidos ao mudar entregador ou lista de pedidos
  useEffect(() => {
    setPedidosSelecionadosIds(pedidosParaAcerto.map((p) => p.id));
  }, [entregadorId, pedidosParaAcerto.length]);

  const toggleSelecionarTodos = () => {
    if (pedidosSelecionadosIds.length === pedidosParaAcerto.length) {
      setPedidosSelecionadosIds([]);
    } else {
      setPedidosSelecionadosIds(pedidosParaAcerto.map((p) => p.id));
    }
  };

  const togglePedidoSelecionado = (id: string) => {
    setPedidosSelecionadosIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Pedidos efetivamente selecionados para o lote de fechamento
  const pedidosSelecionados = pedidosParaAcerto.filter((p) =>
    pedidosSelecionadosIds.includes(p.id)
  );

  // Totais calculados do sistema com segregação precisa de pagamentos múltiplos
  let totalDinheiroEsperado = 0;
  let totalPixEsperado = 0;
  let totalDebitoEsperado = 0;
  let totalCreditoEsperado = 0;
  let totalFiadoEsperado = 0;
  let totalCascosP13Calculados = 0;
  let totalCascosP20LCalculados = 0;

  pedidosSelecionados.forEach((p) => {
    if (p.pagamentosRealizados && p.pagamentosRealizados.length > 0) {
      p.pagamentosRealizados.forEach((pg) => {
        if (pg.forma === 'DINHEIRO') totalDinheiroEsperado += pg.valor;
        else if (pg.forma === 'PIX') totalPixEsperado += pg.valor;
        else if (pg.forma === 'CARTAO_DEBITO') totalDebitoEsperado += pg.valor;
        else if (pg.forma === 'CARTAO_CREDITO') totalCreditoEsperado += pg.valor;
        else if (pg.forma === 'A_PRAZO_FIADO') totalFiadoEsperado += pg.valor;
        else totalDinheiroEsperado += pg.valor;
      });
    } else {
      const forma = p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO';
      const valor = p.valorRecebido ?? p.total;
      if (forma === 'DINHEIRO') totalDinheiroEsperado += valor;
      else if (forma === 'PIX') totalPixEsperado += valor;
      else if (forma === 'CARTAO_DEBITO') totalDebitoEsperado += valor;
      else if (forma === 'CARTAO_CREDITO') totalCreditoEsperado += valor;
      else if (forma === 'A_PRAZO_FIADO') totalFiadoEsperado += valor;
      else totalDinheiroEsperado += valor;
    }

    p.itens.forEach((it) => {
      if (it.tipoVasilhame === 'P13') {
        totalCascosP13Calculados += it.vasilhamesRecolhidosReais ?? it.vasilhamesRecolhidosEsperados ?? 0;
      } else if (it.tipoVasilhame === 'P20L') {
        totalCascosP20LCalculados += it.vasilhamesRecolhidosReais ?? it.vasilhamesRecolhidosEsperados ?? 0;
      }
    });
  });

  // Turno ativo do entregador selecionado e pedidos ainda em rota
  const turnoAtivo = turnos.find(
    (t) => t.entregadorId === entregadorId && t.status === 'EM_ANDAMENTO'
  );
  const pedidosEmRotaEntregador = pedidos.filter(
    (p) => p.entregadorId === entregadorId && p.status === 'EM_ROTA'
  );

  const totalCartaoEsperado = totalDebitoEsperado + totalCreditoEsperado;
  const trocoInicialTurno = turnoAtivo ? Number(turnoAtivo.trocoInicial || 0) : 0;
  const incluirTrocoInicialNoAcerto = Boolean(turnoAtivo && encerrarTurnoNoAcerto);
  const totalDinheiroComTrocoEsperado =
    totalDinheiroEsperado + (incluirTrocoInicialNoAcerto ? trocoInicialTurno : 0);
  const totalGeralRotas =
    totalDinheiroEsperado + totalPixEsperado + totalCartaoEsperado + totalFiadoEsperado;

  // Diferença de caixa (em cima do dinheiro físico das vendas + troco inicial concedido no turno)
  const valorInformadoNum = Number(dinheiroContado) || 0;
  const diferencaDinheiro = valorInformadoNum - totalDinheiroComTrocoEsperado;

  const handleEstornarBaixa = async (pedidoId: string, pedidoCodigo: string) => {
    const confirmado = await confirmDialog({
      titulo: `Estornar Entrega ${pedidoCodigo}?`,
      mensagem: `O pedido ${pedidoCodigo} retornará ao status EM ROTA e qualquer fiado ou vasilhames associados serão revertidos.`,
      textoConfirmar: 'Sim, Estornar Baixa',
      variante: 'aviso',
    });
    if (!confirmado) return;

    setEstornandoId(pedidoId);
    try {
      const res = await fetch(`/api/pedidos/${pedidoId}/estornar-baixa`, {
        method: 'POST',
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.erro || 'Falha ao estornar baixa do pedido');
      }
      toast.sucesso(`Entrega do pedido ${pedidoCodigo} estornada com sucesso.`);
      onAcertoConcluido();
      await carregarHistorico();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Estornar Baixa',
        mensagem: err.message,
        nivel: 'critico',
      });
    } finally {
      setEstornandoId(null);
    }
  };

  const handleFecharCaixa = async () => {
    if (pedidosSelecionados.length === 0 && !(turnoAtivo && encerrarTurnoNoAcerto)) {
      toast.aviso('Selecione pelo menos um pedido entregue ou marque para encerrar o turno ativo.');
      return;
    }

    if (turnoAtivo && encerrarTurnoNoAcerto && pedidosEmRotaEntregador.length > 0) {
      const confirmado = await confirmDialog({
        titulo: 'Pedidos Ainda em Rota na Rua',
        mensagem: `Este entregador ainda possui ${pedidosEmRotaEntregador.length} pedido(s) EM ROTA na rua.\n\nDeseja realmente encerrar o turno agora? (Dica: desmarque "Encerrar turno" para fazer apenas uma Sangria / Acerto Parcial).`,
        textoConfirmar: 'Encerrar Turno Mesmo Assim',
        variante: 'aviso',
      });
      if (!confirmado) return;
    }

    setFechando(true);
    try {
      // 1. Processa acerto de caixa (ou sangria parcial) dos pedidos selecionados
      if (pedidosSelecionados.length > 0) {
        const res = await fetch('/api/acerto/fechamento', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entregadorId,
            pedidosIds: pedidosSelecionados.map((p) => p.id),
            totalDinheiroInformado: valorInformadoNum,
            cascosP13Recolhidos: cascosP13Contados ? Number(cascosP13Contados) : totalCascosP13Calculados,
            cascosP20LRecolhidos: cascosP20LContados ? Number(cascosP20LContados) : totalCascosP20LCalculados,
            observacoes: observacoesFechamento,
            acertoParcial: Boolean(turnoAtivo && !encerrarTurnoNoAcerto),
          }),
        });

        if (!res.ok) throw new Error('Falha ao processar fechamento do caixa');
        const data = await res.json();
        setUltimoFechamento(data.fechamento);
      }

      // 2. Se houver turno ativo e usuário optou por encerrar, fecha turno e devolve veículo com kmFinal
      if (temFrota && turnoAtivo && encerrarTurnoNoAcerto) {
        const kmFinalNum = kmFinalInput ? Number(kmFinalInput) : turnoAtivo.kmInicial;
        const resTurno = await fetch('/api/turnos/fechar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turnoId: turnoAtivo.id,
            kmFinal: kmFinalNum,
            totalDinheiroInformado: valorInformadoNum,
            cascosP13Recolhidos: cascosP13Contados ? Number(cascosP13Contados) : totalCascosP13Calculados,
            cascosP20LRecolhidos: cascosP20LContados ? Number(cascosP20LContados) : totalCascosP20LCalculados,
            observacoes: observacoesFechamento,
          }),
        });

        if (resTurno.ok) {
          const dataTurno = await resTurno.json();
          onTurnoFechado?.(dataTurno.turno);
        }
      }

      setDinheiroContado('');
      setKmFinalInput('');
      setCascosP13Contados('');
      setCascosP20LContados('');
      setObservacoesFechamento('');
      toast.sucesso('Fechamento de caixa registrado com sucesso!');
      onAcertoConcluido();
      await carregarHistorico();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro no Fechamento de Caixa',
        mensagem: err.message,
        nivel: 'critico',
      });
    } finally {
      setFechando(false);
    }
  };

  const handleTransferirCaixaSemConferencia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entregadorDestinoTransferencia) {
      toast.aviso('Selecione o entregador que vai assumir este caixa e rota.');
      return;
    }
    setTransferindoCaixa(true);
    try {
      const res = await fetch('/api/turnos/transferir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entregadorOrigemId: entregadorId,
          entregadorDestinoId: entregadorDestinoTransferencia,
          motivo: motivoTransferencia.trim() || 'Troca emergencial sem conferência prévia',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao transferir caixa/rota');
      }
      setModalTransferenciaAberto(false);
      setMotivoTransferencia('');
      setEntregadorId(entregadorDestinoTransferencia);
      onAcertoConcluido();
      await carregarHistorico();
      toast.sucesso(
        `${data.resumo?.pedidosEntreguesTransferidos || 0} pedido(s) entregue(s), ${data.resumo?.pedidosEmRotaTransferidos || 0} em rota e R$ ${Number(data.resumo?.trocoRepassado || 0).toFixed(2)} de troco repassados sem conferência.`,
        'Transferência Realizada'
      );
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Falha na Transferência de Caixa',
        mensagem: err?.message || String(err),
        nivel: 'critico',
      });
    } finally {
      setTransferindoCaixa(false);
    }
  };

  const tabsAcerto: TabItem<'fechamento' | 'balcao' | 'historico'>[] = [
    { id: 'fechamento', label: 'Entregadores', badge: pedidosParaAcerto.length, icon: DollarSign },
    { id: 'balcao', label: 'Caixa do Balcão', icon: Layers },
    { id: 'historico', label: 'Histórico de Turnos', badge: turnos.length, icon: History },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Controles do Acerto de Caixa Montados na Barra Superior */}
      <TopBarActions>
        {/* Seletor de Entregador Contextual */}
        <div className="flex items-center gap-1 shrink-0">
          {entregadoresAbertos.length === 0 ? (
            <span className="px-2.5 py-1.5 text-xs font-bold text-slate-300">Nenhum turno aberto</span>
          ) : (
            <select
              id="select-entregador-acerto"
              value={entregadorId}
              onChange={(e) => setEntregadorId(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-700 font-bold text-white bg-slate-800 text-xs shadow-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              {entregadoresAbertos.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  🛵 {ent.nome} ({ent.veiculo?.split(' ')[0]})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Botão Transferir Caixa sem Conferência */}
        {temFrota && (turnoAtivo || pedidosParaAcerto.length > 0 || pedidosEmRotaEntregador.length > 0) &&
          entregadoresAbertos.filter((e) => e.id !== entregadorId).length > 0 && (
            <button
              type="button"
              onClick={() => {
                const primeiroDestino = entregadoresAbertos.find((e) => e.id !== entregadorId);
                setEntregadorDestinoTransferencia(primeiroDestino?.id || '');
                setModalTransferenciaAberto(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition-all shadow-xs active:scale-95 shrink-0 cursor-pointer"
              title="Repassar pochete, troco e entregas para outro entregador sem conferir agora"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Transferir Caixa</span>
            </button>
          )}

        {/* Botão Iniciar Turno */}
        {temFrota && (
          <button
            onClick={() => setModalAberturaTurno(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-xs active:scale-95 shrink-0"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Iniciar Turno</span>
          </button>
        )}
      </TopBarActions>

      {/* Sub-Navegação Oficial em Pílulas na Barra Superior */}
      <TopBarTabs>
        <SegmentedTabs
          tabs={tabsAcerto}
          activeTab={abaAcerto}
          onChange={(tab) => setAbaAcerto(tab)}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {/* Alerta de Turno Antigo Aberto (> 12h ou de dia anterior) */}
      {temFrota && turnoAtivo && (() => {
        const horasAberto = (Date.now() - new Date(turnoAtivo.dataHoraAbertura).getTime()) / 3600000;
        const dataAberturaLocal = new Date(turnoAtivo.dataHoraAbertura).toLocaleDateString('pt-BR');
        const hojeLocal = new Date().toLocaleDateString('pt-BR');
        if (horasAberto < 12 && dataAberturaLocal === hojeLocal) return null;
        return (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Turno aberto há {Math.floor(horasAberto)}h</strong> (desde {formatarDataHora(turnoAtivo.dataHoraAbertura)}) para{' '}
                <strong>{turnoAtivo.entregadorNome}</strong>. Encerre este turno antes do próximo expediente para não misturar entregas entre dias.
              </span>
            </div>
            {abaAcerto !== 'fechamento' && (
              <button
                type="button"
                onClick={() => setAbaAcerto('fechamento')}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-black text-[11px] cursor-pointer"
              >
                Ir para Fechamento
              </button>
            )}
          </div>
        );
      })()}

      {/* Sub-aba Caixa do Balcão */}
      {abaAcerto === 'balcao' ? (
        <CaixaBalcaoPanel onAtualizado={onAcertoConcluido} />
      ) : abaAcerto === 'historico' ? (
        <div className="bg-[#eaecf0] p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-sm">
                Histórico de Turnos & Fechamentos de Caixa
              </h3>
              <p className="text-xs text-slate-500">
                Turnos encerrados com conferência de dinheiro e vasilhames para {entregadorSelecionado?.nome}.
              </p>
            </div>
            <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
              {historicoFechamentos.length} fechamentos
            </span>
          </div>

          {historicoFechamentos.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              <History className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              <p className="font-bold text-slate-600">Nenhum fechamento registrado para este entregador.</p>
              <p className="text-slate-400 text-[11px]">Os acertos concluídos ficarão arquivados nesta lista.</p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold text-[11px]">
                    <th className="py-2 px-3">Data / Hora</th>
                    <th className="py-2 px-3">Entregador</th>
                    <th className="py-2 px-3 text-center">Pedidos Concluídos</th>
                    <th className="py-2 px-3 text-right">Dinheiro Esperado</th>
                    <th className="py-2 px-3 text-right">Dinheiro Informado</th>
                    <th className="py-2 px-3 text-right">Diferença</th>
                    <th className="py-2 px-3 text-center">Cascos Recolhidos</th>
                    <th className="py-2 px-3">Observação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-[#eaecf0]">
                  {historicoFechamentos.map((f) => (
                    <tr key={f.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-1.5 px-3 font-mono text-[11px] text-slate-700">
                        {formatarDataHora(f.data)}
                      </td>
                      <td className="py-1.5 px-3 font-bold text-slate-900">{f.entregadorNome}</td>
                      <td className="py-1.5 px-3 text-center font-mono font-bold text-slate-700">
                        {f.pedidosIds?.length || 0}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-slate-700">
                        {formatarMoeda(f.totalDinheiroEsperado)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatarMoeda(f.totalDinheiroInformado)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        <span
                          className={`font-bold ${
                            f.diferenca === 0
                              ? 'text-emerald-700'
                              : f.diferenca > 0
                              ? 'text-blue-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {f.diferenca === 0 ? 'Exato' : formatarMoeda(f.diferenca)}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-center font-mono text-xs">
                        <span className="text-amber-700 font-bold">{f.cascosP13Recolhidos}x P13</span>
                        {f.cascosP20LRecolhidos > 0 && (
                          <span className="text-blue-700 font-bold ml-1.5">{f.cascosP20LRecolhidos}x 20L</span>
                        )}
                      </td>
                      <td className="py-1.5 px-3 text-slate-500 text-[11px] italic">
                        {f.observacoes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : !entregadorSelecionado ? (
        <div className="py-16 text-center text-sm text-slate-600 bg-[#eaecf0] rounded-xl border border-slate-200">
          {temFrota
            ? 'Nenhum entregador com turno aberto ou entregas pendentes de acerto.'
            : 'Nenhum entregador cadastrado para acerto de caixa.'}
        </div>
      ) : (

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Delivered Orders to Reconcile (7 cols) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="select-all-pedidos-acerto"
                  checked={pedidosParaAcerto.length > 0 && pedidosSelecionadosIds.length === pedidosParaAcerto.length}
                  onChange={toggleSelecionarTodos}
                  disabled={pedidosParaAcerto.length === 0}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="select-all-pedidos-acerto" className="font-black text-slate-900 text-xs sm:text-sm cursor-pointer select-none">
                  Entregas Realizadas • {entregadorSelecionado?.nome}
                </label>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">
                {pedidosSelecionadosIds.length} de {pedidosParaAcerto.length} selecionados
              </span>
            </div>

            {pedidosParaAcerto.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-lg space-y-1.5">
                <CheckCircle2 className="w-6 h-6 mx-auto text-slate-300" />
                <p className="font-bold text-slate-600">Nenhuma entrega pendente de fechamento.</p>
                <p className="text-[10px] text-slate-400">
                  Quando o entregador der baixa no app da rua, os pedidos aparecerão aqui para conferência.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {pedidosParaAcerto.map((pedido) => {
                  const isChecked = pedidosSelecionadosIds.includes(pedido.id);
                  const isEstornando = estornandoId === pedido.id;

                  return (
                    <div
                      key={pedido.id}
                      className={`p-2.5 rounded-lg border transition-all text-xs space-y-2 ${
                        isChecked
                          ? 'bg-white border-emerald-300 shadow-xs ring-1 ring-emerald-500/10'
                          : 'bg-slate-100/70 border-slate-200 opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => togglePedidoSelecionado(pedido.id)}
                            className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-black text-slate-900 text-xs">{pedido.codigo}</span>
                              <span className="font-bold text-slate-700 text-[11px]">{pedido.cliente.nome}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              Entregue: {formatarDataHora(pedido.entregueEm)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-black font-mono text-blue-700 text-xs">{formatarMoeda(pedido.total)}</span>
                          <button
                            type="button"
                            title="Estornar entrega e devolver para Em Rota"
                            disabled={isEstornando}
                            onClick={() => handleEstornarBaixa(pedido.id, pedido.codigo)}
                            className="p-1 rounded bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 hover:border-rose-300 transition-colors text-[10px] font-bold flex items-center gap-0.5"
                          >
                            <span>↩ Estornar</span>
                          </button>
                        </div>
                      </div>

                      {/* Discriminação de Pagamentos (Múltiplos ou Único) */}
                      <div className="pt-1 border-t border-slate-100 flex flex-wrap gap-1.5 text-[10px]">
                        {pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0 ? (
                          pedido.pagamentosRealizados.map((pg, i) => (
                            <span
                              key={i}
                              className={`px-1.5 py-0.5 rounded font-bold border ${
                                pg.forma === 'DINHEIRO'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : pg.forma === 'PIX'
                                  ? 'bg-purple-50 text-purple-800 border-purple-200'
                                  : pg.forma === 'A_PRAZO_FIADO'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                              }`}
                            >
                              {pg.forma === 'DINHEIRO'
                                ? '💵 Dinheiro'
                                : pg.forma === 'PIX'
                                ? '⚡ Pix'
                                : pg.forma === 'CARTAO_DEBITO'
                                ? '💳 Débito'
                                : pg.forma === 'CARTAO_CREDITO'
                                ? '💳 Crédito'
                                : '📋 Fiado'}{' '}
                              {formatarMoeda(pg.valor)}
                            </span>
                          ))
                        ) : (
                          <span className="px-1.5 py-0.5 rounded font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            Forma: {pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista}
                          </span>
                        )}
                      </div>

                      {/* Cascos */}
                      {pedido.itens.some((it) => (it.vasilhamesRecolhidosReais || 0) > 0) && (
                        <div className="text-[9px] bg-amber-50 text-amber-900 px-1.5 py-0.5 rounded font-bold border border-amber-200 flex items-center gap-1">
                          <Layers className="w-3 h-3 text-amber-700" />
                          <span>
                            Cascos recolhidos:{' '}
                            {pedido.itens
                              .filter((it) => (it.vasilhamesRecolhidosReais || 0) > 0)
                              .map((it) => `${it.vasilhamesRecolhidosReais}x ${it.tipoVasilhame}`)
                              .join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Physical Money & Empty Container Reconciliation (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <h3 className="font-black text-slate-900 text-xs sm:text-sm flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                <span>Conferência de Valores & Vasilhames</span>
              </span>
              <span className="text-[10px] text-slate-500 font-bold">
                {pedidosSelecionados.length} pedido(s) no lote
              </span>
            </h3>

            {/* Expected Summary Box */}
            <div className="p-3 rounded-lg bg-slate-900 text-white space-y-1.5 text-xs font-mono">
              <div className="flex justify-between text-slate-300">
                <span className="text-[11px] font-bold text-emerald-300">💵 Dinheiro das Vendas:</span>
                <span className="font-black text-white text-xs">{formatarMoeda(totalDinheiroEsperado)}</span>
              </div>
              {trocoInicialTurno > 0 && incluirTrocoInicialNoAcerto && (
                <div className="flex justify-between text-amber-200 text-[11px]">
                  <span>🪙 Troco Inicial do Turno:</span>
                  <span className="font-bold">+ {formatarMoeda(trocoInicialTurno)}</span>
                </div>
              )}
              {trocoInicialTurno > 0 && !incluirTrocoInicialNoAcerto && (
                <div className="flex justify-between text-sky-300 text-[10px]">
                  <span>🪙 Troco Inicial (Sangria Parcial):</span>
                  <span>Permanece c/ entregador</span>
                </div>
              )}
              <div className="flex justify-between text-emerald-200 border-b border-slate-800 pb-1.5 text-[11px] font-black">
                <span>💰 Dinheiro Total Esperado (Base):</span>
                <span>{formatarMoeda(totalDinheiroComTrocoEsperado)}</span>
              </div>
              <div className="flex justify-between text-slate-300 text-[11px]">
                <span className="text-purple-300">⚡ Chave PIX:</span>
                <span>{formatarMoeda(totalPixEsperado)}</span>
              </div>
              <div className="flex justify-between text-slate-300 text-[11px]">
                <span className="text-blue-300">💳 Débito:</span>
                <span>{formatarMoeda(totalDebitoEsperado)}</span>
              </div>
              <div className="flex justify-between text-slate-300 text-[11px]">
                <span className="text-blue-300">💳 Crédito:</span>
                <span>{formatarMoeda(totalCreditoEsperado)}</span>
              </div>
              {totalFiadoEsperado > 0 && (
                <div className="flex justify-between text-amber-300 text-[11px]">
                  <span>📋 Fiado / A Prazo (Saldo Devedor):</span>
                  <span>{formatarMoeda(totalFiadoEsperado)}</span>
                </div>
              )}
              <div className="flex justify-between text-amber-300 pt-1.5 border-t border-slate-800 text-[11px]">
                <span>Cascos P13 (Gás) Esperados:</span>
                <span className="font-bold">{totalCascosP13Calculados} botijões</span>
              </div>
              <div className="flex justify-between text-blue-300 text-[11px]">
                <span>Cascos Água 20L Esperados:</span>
                <span className="font-bold">{totalCascosP20LCalculados} galões</span>
              </div>
              <div className="flex justify-between font-black text-xs text-emerald-400 pt-1.5 border-t border-slate-800">
                <span>TOTAL DO LOTE:</span>
                <span>{formatarMoeda(totalGeralRotas)}</span>
              </div>
            </div>

            {/* Active Shift Info & Vehicle Return Box */}
            {turnoAtivo ? (
              <div className="p-3 rounded-xl bg-blue-50/90 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <Bike className="w-4 h-4 text-blue-600" />
                    Turno Ativo • {turnoAtivo.veiculoModelo} ({turnoAtivo.veiculoPlaca})
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                    Em Uso
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                  <div>
                    <span className="text-slate-500">Troco Inicial:</span>{' '}
                    <strong className="text-emerald-600">{formatarMoeda(turnoAtivo.trocoInicial)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">KM Inicial:</span>{' '}
                    <strong className="font-mono">{turnoAtivo.kmInicial} km</strong>
                  </div>
                </div>

                {pedidosEmRotaEntregador.length > 0 && (
                  <div className="p-2 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Atenção: {pedidosEmRotaEntregador.length} pedido(s) ainda estão EM ROTA com este entregador.
                    </span>
                  </div>
                )}

                <label className="flex items-start gap-2 pt-2 border-t border-blue-200 dark:border-blue-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={encerrarTurnoNoAcerto}
                    onChange={(e) => setEncerrarTurnoNoAcerto(e.target.checked)}
                    className="mt-0.5 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="block font-bold text-slate-800 dark:text-slate-100 text-[11px]">
                      Encerrar turno/jornada e devolver veículo ao concluir este acerto
                    </span>
                    <span className="block text-[10px] text-slate-600 dark:text-slate-400">
                      Desmarque para fazer apenas uma <strong>Sangria / Acerto Parcial</strong> mantendo o turno e o troco em aberto na rua.
                    </span>
                  </div>
                </label>

                {encerrarTurnoNoAcerto && (
                  <div className="pt-2 border-t border-blue-200 dark:border-blue-800">
                    <label className="block font-bold text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-blue-600" />
                      Odômetro na Devolução (KM Final):
                    </label>
                    <input
                      type="number"
                      min={turnoAtivo.kmInicial}
                      value={kmFinalInput}
                      onChange={(e) => setKmFinalInput(e.target.value)}
                      placeholder={`Ex: ${turnoAtivo.kmInicial + 15}`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 font-mono font-bold text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400 font-medium">Nenhum turno aberto para este entregador.</span>
                <button
                  type="button"
                  onClick={() => setModalAberturaTurno(true)}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px]"
                >
                  Abrir Turno
                </button>
              </div>
            )}

            {/* Operator physical counting inputs */}
            <div className="space-y-2 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-0.5 text-[11px]">
                  💵 Dinheiro Físico Contado na Base (R$):
                </label>
                <input
                  id="input-dinheiro-contado"
                  type="number"
                  step="0.01"
                  value={dinheiroContado}
                  onChange={(e) => setDinheiroContado(e.target.value)}
                  placeholder={totalDinheiroComTrocoEsperado > 0 ? String(totalDinheiroComTrocoEsperado) : '0.00'}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-black text-xs text-slate-900 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              {/* Difference feedback banner */}
              {dinheiroContado !== '' && (
                <div
                  className={`p-2 rounded-lg font-bold flex items-center justify-between text-[11px] ${
                    diferencaDinheiro === 0
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                      : diferencaDinheiro > 0
                      ? 'bg-blue-50 text-blue-800 border border-blue-300'
                      : 'bg-rose-50 text-rose-800 border border-rose-300'
                  }`}
                >
                  <span>
                    {diferencaDinheiro === 0
                      ? '✓ Caixa Bateu 100% (Sem diferença)'
                      : diferencaDinheiro > 0
                      ? `▲ Sobra no Caixa: +${formatarMoeda(diferencaDinheiro)}`
                      : `▼ Falta no Caixa: ${formatarMoeda(diferencaDinheiro)}`}
                  </span>
                </div>
              )}

              {/* Physical Empty Containers Checked */}
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Cascos P13 Descarregados:</label>
                  <input
                    type="number"
                    value={cascosP13Contados}
                    onChange={(e) => setCascosP13Contados(e.target.value)}
                    placeholder={String(totalCascosP13Calculados)}
                    className="w-full px-2 py-1 rounded-lg border border-slate-200 font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Galões 20L Descarregados:</label>
                  <input
                    type="number"
                    value={cascosP20LContados}
                    onChange={(e) => setCascosP20LContados(e.target.value)}
                    placeholder={String(totalCascosP20LCalculados)}
                    className="w-full px-2 py-1 rounded-lg border border-slate-200 font-bold text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Observações:</label>
                <input
                  type="text"
                  value={observacoesFechamento}
                  onChange={(e) => setObservacoesFechamento(e.target.value)}
                  placeholder="Ex: Turno da manhã sem pendências..."
                  className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            {/* Action Button: Finalizar Acerto */}
            <button
              id="btn-finalizar-acerto-turno"
              disabled={fechando || (pedidosSelecionados.length === 0 && !(turnoAtivo && encerrarTurnoNoAcerto))}
              onClick={handleFecharCaixa}
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-black text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs active:scale-98 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {fechando
                  ? 'Processando Fechamento...'
                  : turnoAtivo && !encerrarTurnoNoAcerto
                  ? 'Concluir Sangria (Manter Turno Aberto)'
                  : 'Concluir Acerto & Fechar Turno'}
              </span>
            </button>

            {(turnoAtivo || pedidosParaAcerto.length > 0 || pedidosEmRotaEntregador.length > 0) &&
              entregadoresAbertos.filter((e) => e.id !== entregadorId).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const primeiroDestino = entregadoresAbertos.find((e) => e.id !== entregadorId);
                    setEntregadorDestinoTransferencia(primeiroDestino?.id || '');
                    setModalTransferenciaAberto(true);
                  }}
                  className="w-full py-2 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-amber-700" />
                  <span>Transferir Caixa / Rota p/ Outro Entregador (Sem Conferência)</span>
                </button>
              )}
          </div>

          {/* Last Settlement Card Receipt */}
          {ultimoFechamento && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1.5 text-xs animate-fade-in">
              <div className="flex items-center gap-1.5 text-emerald-900 font-black text-xs">
                <Receipt className="w-3.5 h-3.5 text-emerald-700" />
                <span>Último Fechamento Realizado</span>
              </div>
              <div className="text-slate-700 space-y-0.5 text-[11px]">
                <div>
                  <strong>Entregador:</strong> {ultimoFechamento.entregadorNome}
                </div>
                <div>
                  <strong>Horário:</strong> {formatarDataHora(ultimoFechamento.data)}
                </div>
                <div className="font-mono">
                  <strong>Esperado:</strong> {formatarMoeda(ultimoFechamento.totalDinheiroEsperado)} |{' '}
                  <strong>Recebido:</strong> {formatarMoeda(ultimoFechamento.totalDinheiroInformado)}
                </div>
                <div>
                  <strong>Cascos:</strong> {ultimoFechamento.cascosP13Recolhidos}x P13,{' '}
                  {ultimoFechamento.cascosP20LRecolhidos}x Água 20L
                </div>
                <div className="text-emerald-700 font-bold pt-0.5">
                  ✓ Estoque de vazios atualizado e pedidos concluídos.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
      {/* Modal Transferência Rápida de Caixa Sem Conferência */}
      {modalTransferenciaAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-amber-200 dark:border-amber-800/60 flex items-center justify-between bg-amber-50 dark:bg-amber-950/40">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-5 h-5 text-amber-600" />
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">
                    Transferir Caixa & Rota (Sem Conferência)
                  </h3>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    De {entregadorSelecionado?.nome} para outro entregador assumir
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalTransferenciaAberto(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleTransferirCaixaSemConferencia} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] leading-relaxed">
                Use quando o entregador precisar parar com urgência e repassar a pochete (troco + dinheiro das entregas já feitas) e as rotas em aberto sem parar para conferir e fechar agora.
              </div>

              <div className="p-3 rounded-xl bg-slate-900 text-white space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-300">Entregas já feitas (aguardando acerto):</span>
                  <strong className="text-emerald-400">
                    {pedidosParaAcerto.length} pedido(s) • {formatarMoeda(totalDinheiroEsperado)} esp.
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-300">Troco inicial do turno repassado:</span>
                  <strong className="text-amber-300">{formatarMoeda(trocoInicialTurno)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-300">Entregas ainda EM ROTA na rua:</span>
                  <strong className="text-sky-300">{pedidosEmRotaEntregador.length} pedido(s)</strong>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-700 font-black text-xs text-emerald-300">
                  <span>Espécie Estimada Repassada:</span>
                  <span>{formatarMoeda(totalDinheiroEsperado + trocoInicialTurno)}</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Entregador que vai assumir o Caixa e Rota *
                </label>
                <select
                  required
                  value={entregadorDestinoTransferencia}
                  onChange={(e) => setEntregadorDestinoTransferencia(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                >
                  <option value="">Selecione quem vai assumir...</option>
                  {entregadoresAbertos
                    .filter((e) => e.id !== entregadorId)
                    .map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        🛵 {ent.nome} ({ent.veiculo})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Motivo / Observação do Repasse
                </label>
                <input
                  type="text"
                  value={motivoTransferencia}
                  onChange={(e) => setMotivoTransferencia(e.target.value)}
                  placeholder="Ex: Troca de turno na corrida / imprevisto pessoal..."
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalTransferenciaAberto(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={transferindoCaixa || !entregadorDestinoTransferencia}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  <span>{transferindoCaixa ? 'Transferindo...' : 'Confirmar Transferência'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Abertura de Turno */}
      <AberturaTurnoModal
        isOpen={modalAberturaTurno}
        onClose={() => setModalAberturaTurno(false)}
        entregadores={entregadores}
        veiculos={veiculos}
        turnos={turnos}
        colaboradores={colaboradores}
        usuarios={usuarios}
        onTurnoIniciado={(t) => {
          onTurnoIniciado?.(t);
          setModalAberturaTurno(false);
          onAcertoConcluido();
        }}
      />
    </div>
  );
};
