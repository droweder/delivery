import React, { useState, useEffect, useMemo } from 'react';
import {
  Colaborador,
  Entregador,
  FechamentoCaixaEntregador,
  Pedido,
  TurnoEntregador,
  Usuario,
  Veiculo,
} from '../types';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';
import { DataTable, DataTableColumn } from './DataTable';
import { regrasOperacaoDaEmpresa } from '../lib/operacaoRegras';
import {
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Receipt,
  Lock,
  History,
  PlayCircle,
  Gauge,
  Bike,
  ArrowLeftRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { AberturaTurnoModal } from './AberturaTurnoModal';
import { CaixaBalcaoPanel } from './CaixaBalcaoPanel';
import { AbaHistoricoJornadas } from './AbaHistoricoJornadas';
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

type AbaAcerto = 'fechamento' | 'balcao' | 'jornadas' | 'historico';

export const AcertoCaixa: React.FC<Props> = ({
  pedidos,
  entregadores,
  veiculos = [],
  turnos = [],
  colaboradores = [],
  usuarios = [],
  usuarioLogado,
  isSuperAdmin = false,
  onAcertoConcluido,
  onTurnoIniciado = (_turno?: TurnoEntregador) => {},
  onTurnoFechado = (_turno?: TurnoEntregador) => {},
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const { hasModule, empresa } = useModules();
  const temFrota = hasModule('frota_jornadas');
  const podeVerJornadas =
    temFrota &&
    (isSuperAdmin ||
      usuarioLogado?.perfil === 'ADMIN' ||
      usuarioLogado?.perfil === 'SUPER_ADMIN' ||
      Boolean(usuarioLogado?.permissoes?.gerenciarJornadas || usuarioLogado?.permissoes?.realizarAcertoCaixa));
  const podeVerAcerto =
    isSuperAdmin ||
    usuarioLogado?.perfil === 'ADMIN' ||
    usuarioLogado?.perfil === 'SUPER_ADMIN' ||
    Boolean(usuarioLogado?.permissoes?.realizarAcertoCaixa);
  const regrasOp = useMemo(() => regrasOperacaoDaEmpresa(empresa), [empresa]);

  // Lista todos entregadores com turno aberto OU com pedidos ENTREGUE pendentes de acerto (mesmo com turno já fechado)
  const entregadoresParaAcerto = useMemo(() => {
    return entregadores.filter((ent) => {
      const temTurnoAberto =
        Boolean(ent.turnoAtivoId) ||
        turnos.some((t) => t.entregadorId === ent.id && t.status === 'EM_ANDAMENTO');
      const temPedidosEntregues = pedidos.some(
        (p) => p.entregadorId === ent.id && p.status === 'ENTREGUE'
      );
      return temTurnoAberto || temPedidosEntregues;
    });
  }, [entregadores, turnos, pedidos]);

  const entregadoresAbertos = useMemo(
    () =>
      entregadores.filter(
        (ent) =>
          Boolean(ent.turnoAtivoId) ||
          turnos.some((t) => t.entregadorId === ent.id && t.status === 'EM_ANDAMENTO')
      ),
    [entregadores, turnos]
  );

  const [entregadorId, setEntregadorId] = useState<string>(entregadoresParaAcerto[0]?.id || '');

  useEffect(() => {
    if (!entregadoresParaAcerto.some((ent) => ent.id === entregadorId)) {
      setEntregadorId(entregadoresParaAcerto[0]?.id || '');
    }
  }, [entregadoresParaAcerto, entregadorId]);

  // ConferÃªncia Cega Entregadores
  const [dinheiroContado, setDinheiroContado] = useState<string>('');
  const [kmFinalInput, setKmFinalInput] = useState<string>('');
  const [cascosP13Contados, setCascosP13Contados] = useState<string>('');
  const [cascosP20LContados, setCascosP20LContados] = useState<string>('');
  const [cascosP45Contados, setCascosP45Contados] = useState<string>('');
  const [conferenciaRevelada, setConferenciaRevelada] = useState(false);
  const [justificativaDivergencia, setJustificativaDivergencia] = useState('');
  const [observacoesFechamento, setObservacoesFechamento] = useState('');
  const [encerrarTurnoNoAcerto, setEncerrarTurnoNoAcerto] = useState(true);
  const [fechando, setFechando] = useState(false);
  const [estornandoId, setEstornandoId] = useState<string | null>(null);
  const [pedidosSelecionadosIds, setPedidosSelecionadosIds] = useState<string[]>([]);
  const [ultimoFechamento, setUltimoFechamento] = useState<FechamentoCaixaEntregador | null>(null);
  const [historicoFechamentos, setHistoricoFechamentos] = useState<FechamentoCaixaEntregador[]>([]);
  const [abaAcerto, setAbaAcerto] = useState<AbaAcerto>('fechamento');
  const [modalAberturaTurno, setModalAberturaTurno] = useState(false);
  const [modalTransferenciaAberto, setModalTransferenciaAberto] = useState(false);
  const [entregadorDestinoTransferencia, setEntregadorDestinoTransferencia] = useState('');
  const [motivoTransferencia, setMotivoTransferencia] = useState('');
  const [transferindoCaixa, setTransferindoCaixa] = useState(false);

  const entregadorSelecionado = entregadoresParaAcerto.find((e) => e.id === entregadorId);

  const carregarHistorico = async () => {
    try {
      const url = entregadorId
        ? `/api/acerto/fechamentos?entregadorId=${entregadorId}`
        : '/api/acerto/fechamentos';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setHistoricoFechamentos(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarHistorico();
    setConferenciaRevelada(false);
    setDinheiroContado('');
    setCascosP13Contados('');
    setCascosP20LContados('');
    setCascosP45Contados('');
    setJustificativaDivergencia('');
  }, [entregadorId]);

  // Pedidos entregues aguardando fechamento para esse entregador
  const pedidosParaAcerto = pedidos.filter(
    (p) => p.entregadorId === entregadorId && p.status === 'ENTREGUE'
  );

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

  const pedidosSelecionados = pedidosParaAcerto.filter((p) =>
    pedidosSelecionadosIds.includes(p.id)
  );

  // Totais calculados pelo sistema (ocultos na conferÃªncia cega atÃ© digitaÃ§Ã£o!)
  let totalDinheiroEsperado = 0;
  let totalPixEsperado = 0;
  let totalDebitoEsperado = 0;
  let totalCreditoEsperado = 0;
  let totalFiadoEsperado = 0;
  let totalCascosP13Calculados = 0;
  let totalCascosP20LCalculados = 0;
  let totalCascosP45Calculados = 0;

  pedidosSelecionados.forEach((p) => {
    if (p.pagamentosRealizados && p.pagamentosRealizados.length > 0) {
      p.pagamentosRealizados.forEach((pg) => {
        if (pg.forma === 'DINHEIRO') totalDinheiroEsperado += pg.valor;
        else if (pg.forma === 'PIX') totalPixEsperado += pg.valor;
        else if (pg.forma === 'CARTAO_DEBITO') totalDebitoEsperado += pg.valor;
        else if (pg.forma === 'CARTAO_CREDITO') totalCreditoEsperado += pg.valor;
        else if (pg.forma === 'A_PRAZO_FIADO') totalFiadoEsperado += pg.valor;
      });
    } else {
      const forma = p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO';
      // Usa o total do pedido (não valorRecebido/nota do cliente, que pode incluir troco)
      const valor = Number(p.total) || 0;
      if (forma === 'DINHEIRO') totalDinheiroEsperado += valor;
      else if (forma === 'PIX') totalPixEsperado += valor;
      else if (forma === 'CARTAO_DEBITO') totalDebitoEsperado += valor;
      else if (forma === 'CARTAO_CREDITO') totalCreditoEsperado += valor;
      else if (forma === 'A_PRAZO_FIADO') totalFiadoEsperado += valor;
    }

    p.itens.forEach((it) => {
      const qtd = it.vasilhamesRecolhidosReais ?? it.vasilhamesRecolhidosEsperados ?? 0;
      if (it.tipoVasilhame === 'P13') totalCascosP13Calculados += qtd;
      else if (it.tipoVasilhame === 'P20L') totalCascosP20LCalculados += qtd;
      else if (it.tipoVasilhame === 'P45') totalCascosP45Calculados += qtd;
    });
  });

  const turnoAtivo = turnos.find(
    (t) => t.entregadorId === entregadorId && t.status === 'EM_ANDAMENTO'
  );
  const pedidosEmRotaEntregador = pedidos.filter(
    (p) => p.entregadorId === entregadorId && p.status === 'EM_ROTA'
  );

  const totalCartaoEsperado = totalDebitoEsperado + totalCreditoEsperado;
  const trocoInicialTurno = turnoAtivo ? Number(turnoAtivo.trocoInicial || 0) : 0;
  const incluirTrocoInicialNoAcerto = Boolean(turnoAtivo && encerrarTurnoNoAcerto);
  const totalDinheiroComTrocoEsperado = Number(
    (totalDinheiroEsperado + (incluirTrocoInicialNoAcerto ? trocoInicialTurno : 0)).toFixed(2)
  );
  const totalGeralRotas = Number(
    (totalDinheiroEsperado + totalPixEsperado + totalCartaoEsperado + totalFiadoEsperado).toFixed(2)
  );

  const dinheiroDigitadoValido = dinheiroContado.trim() !== '' && Number.isFinite(Number(dinheiroContado));
  const valorInformadoNum = dinheiroDigitadoValido ? Number(dinheiroContado) : 0;
  const diferencaDinheiro = Number((valorInformadoNum - totalDinheiroComTrocoEsperado).toFixed(2));
  const diffP13 = (cascosP13Contados !== '' ? Number(cascosP13Contados) : 0) - totalCascosP13Calculados;
  const diffP20L = (cascosP20LContados !== '' ? Number(cascosP20LContados) : 0) - totalCascosP20LCalculados;
  const diffP45 = (cascosP45Contados !== '' ? Number(cascosP45Contados) : 0) - totalCascosP45Calculados;
  const existeDivergenciaAcerto =
    dinheiroDigitadoValido &&
    (Math.abs(diferencaDinheiro) > 0.009 ||
      (cascosP13Contados !== '' && diffP13 !== 0) ||
      (cascosP20LContados !== '' && diffP20L !== 0) ||
      (cascosP45Contados !== '' && diffP45 !== 0));

  const handleEstornarBaixa = async (pedidoId: string, pedidoCodigo: string) => {
    const confirmado = await confirmDialog({
      titulo: `Estornar Entrega ${pedidoCodigo}?`,
      mensagem: `O pedido ${pedidoCodigo} retornarÃ¡ ao status EM ROTA e qualquer fiado ou vasilhames associados serÃ£o revertidos.`,
      textoConfirmar: 'Sim, Estornar Baixa',
      variante: 'aviso',
    });
    if (!confirmado) return;

    setEstornandoId(pedidoId);
    try {
      const res = await fetch(`/api/pedidos/${pedidoId}/estornar-baixa`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.erro || 'Falha ao estornar baixa do pedido');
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

    if (regrasOp.conferenciaCegaNoFechamento && !dinheiroDigitadoValido) {
      toast.aviso('ConferÃªncia cega: digite o valor fÃ­sico contado em dinheiro antes de concluir.');
      return;
    }

    if (regrasOp.conferenciaCegaNoFechamento && totalCascosP13Calculados > 0 && cascosP13Contados.trim() === '') {
      toast.aviso('ConferÃªncia cega: informe a contagem fÃ­sica de cascos P13 descarregados.');
      return;
    }
    if (regrasOp.conferenciaCegaNoFechamento && totalCascosP20LCalculados > 0 && cascosP20LContados.trim() === '') {
      toast.aviso('ConferÃªncia cega: informe a contagem fÃ­sica de galÃµes 20L descarregados.');
      return;
    }
    if (regrasOp.conferenciaCegaNoFechamento && totalCascosP45Calculados > 0 && cascosP45Contados.trim() === '') {
      toast.aviso('ConferÃªncia cega: informe a contagem fÃ­sica de cilindros P45 descarregados.');
      return;
    }

    if (regrasOp.conferenciaCegaNoFechamento && !conferenciaRevelada) {
      setConferenciaRevelada(true);
      if (regrasOp.exigirJustificativaDivergencia && existeDivergenciaAcerto && !justificativaDivergencia.trim()) {
        toast.aviso(
          `DivergÃªncia detectada (${formatarMoeda(diferencaDinheiro)}). Preencha a justificativa obrigatÃ³ria e confirme.`
        );
        return;
      }
    }

    if (regrasOp.exigirJustificativaDivergencia && existeDivergenciaAcerto && !justificativaDivergencia.trim()) {
      toast.aviso('Justificativa obrigatÃ³ria quando houver divergÃªncia de dinheiro ou cascos.');
      return;
    }

    let forcarFechamentoComEmRota = false;
    if (turnoAtivo && encerrarTurnoNoAcerto && pedidosEmRotaEntregador.length > 0) {
      if (regrasOp.fechamentoTurnoComEmRota === 'PERMITIR_COM_CONFIRMACAO') {
        const confirmado = await confirmDialog({
          titulo: 'Pedidos Ainda em Rota na Rua',
          mensagem: `Este entregador ainda possui ${pedidosEmRotaEntregador.length} pedido(s) EM ROTA.\n\nDeseja encerrar o turno mesmo assim?`,
          textoConfirmar: 'Encerrar Turno Mesmo Assim',
          variante: 'aviso',
        });
        if (!confirmado) return;
        forcarFechamentoComEmRota = true;
      } else {
        await priorityAlert({
          titulo: 'Fechamento de Turno Bloqueado',
          mensagem: `Este entregador ainda possui ${pedidosEmRotaEntregador.length} pedido(s) EM ROTA.\n\nDÃª baixa nas entregas concluÃ­das ou devolva os pedidos pendentes ao Kanban antes de encerrar o turno.`,
          nivel: 'critico',
        });
        return;
      }
    }

    setFechando(true);
    try {
      const p13Final = cascosP13Contados.trim() !== '' ? Number(cascosP13Contados) : 0;
      const p20Final = cascosP20LContados.trim() !== '' ? Number(cascosP20LContados) : 0;
      const p45Final = cascosP45Contados.trim() !== '' ? Number(cascosP45Contados) : 0;
      const acertoParcial = Boolean(turnoAtivo && !encerrarTurnoNoAcerto);
      const encerrarTurno = Boolean(turnoAtivo && encerrarTurnoNoAcerto);
      const kmFinalNum = kmFinalInput ? Number(kmFinalInput) : turnoAtivo?.kmInicial;

      // Acerto/sangria e (opcionalmente) fechamento do turno na mesma chamada — evita recontabilizar sangrias
      const res = await fetch('/api/acerto/fechamento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entregadorId,
          pedidosIds: pedidosSelecionados.map((p) => p.id),
          totalDinheiroInformado: valorInformadoNum,
          cascosP13Recolhidos: p13Final,
          cascosP20LRecolhidos: p20Final,
          cascosP45Recolhidos: p45Final,
          justificativaDivergencia: justificativaDivergencia.trim() || undefined,
          observacoes: observacoesFechamento,
          acertoParcial,
          encerrarTurno,
          kmFinal: encerrarTurno ? kmFinalNum : undefined,
          forcarFechamentoComEmRota: encerrarTurno ? forcarFechamentoComEmRota : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.erro || 'Falha ao processar fechamento do caixa');
      }

      if (data.fechamento) setUltimoFechamento(data.fechamento);
      if (data.turno) onTurnoFechado?.(data.turno);

      setDinheiroContado('');
      setKmFinalInput('');
      setCascosP13Contados('');
      setCascosP20LContados('');
      setCascosP45Contados('');
      setJustificativaDivergencia('');
      setObservacoesFechamento('');
      setConferenciaRevelada(false);
      toast.sucesso(
        acertoParcial
          ? 'Sangria registrada. Turno permanece aberto.'
          : 'Fechamento de caixa registrado com sucesso!'
      );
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
          motivo: motivoTransferencia.trim() || 'Troca emergencial sem conferÃªncia prÃ©via',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao transferir caixa/rota');
      setModalTransferenciaAberto(false);
      setMotivoTransferencia('');
      setEntregadorId(entregadorDestinoTransferencia);
      onAcertoConcluido();
      await carregarHistorico();
      toast.sucesso('TransferÃªncia realizada com sucesso!');
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Falha na TransferÃªncia de Caixa',
        mensagem: err?.message || String(err),
        nivel: 'critico',
      });
    } finally {
      setTransferindoCaixa(false);
    }
  };

  const tabsAcerto: TabItem<AbaAcerto>[] = [
    ...(podeVerAcerto
      ? [
          { id: 'fechamento' as const, label: 'Acerto Atual', badge: pedidosParaAcerto.length, icon: DollarSign },
          { id: 'balcao' as const, label: 'Caixa do Balcão', icon: Layers },
        ]
      : []),
    ...(podeVerJornadas
      ? [{ id: 'jornadas' as const, label: 'Jornadas', badge: turnos.length, icon: Gauge }]
      : []),
    ...(podeVerAcerto
      ? [{ id: 'historico' as const, label: 'Histórico', badge: historicoFechamentos.length, icon: History }]
      : []),
  ];

  const abaEfetiva: AbaAcerto = tabsAcerto.some((t) => t.id === abaAcerto)
    ? abaAcerto
    : tabsAcerto[0]?.id || 'fechamento';

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
          {abaEfetiva !== 'jornadas' && (
            <>
              <div className="flex items-center gap-1 shrink-0">
            {entregadoresParaAcerto.length === 0 ? (
              <span className="px-2.5 py-1.5 text-xs font-bold text-slate-300">Nenhum acerto pendente</span>
            ) : (
              <select
                id="select-entregador-acerto"
                value={entregadorId}
                onChange={(e) => setEntregadorId(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-700 font-bold text-white bg-slate-800 text-xs shadow-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                {entregadoresParaAcerto.map((ent) => {
                  const temAberto = entregadoresAbertos.some((a) => a.id === ent.id);
                  const pendCount = pedidos.filter((p) => p.entregadorId === ent.id && p.status === 'ENTREGUE').length;
                  return (
                    <option key={ent.id} value={ent.id}>
                      ðŸ›µ {ent.nome} {temAberto ? '(Turno Aberto)' : `(Turno Fechado â€¢ ${pendCount} ped.)`}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {(turnoAtivo || pedidosParaAcerto.length > 0 || pedidosEmRotaEntregador.length > 0) &&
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
            </>
          )}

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

      <TopBarTabs>
        <SegmentedTabs tabs={tabsAcerto} activeTab={abaEfetiva} onChange={setAbaAcerto} variant="topbar" size="sm" />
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
            {abaEfetiva !== 'fechamento' && (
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

      {/* SUB-ABA: CAIXA DO BALCÃO */}
      {abaEfetiva === 'balcao' && <CaixaBalcaoPanel onAtualizado={onAcertoConcluido} />}

      {/* SUB-ABA: JORNADAS DE FROTA */}
      {abaEfetiva === 'jornadas' && (
        <AbaHistoricoJornadas
          turnos={turnos}
          onAbrirTurno={() => setModalAberturaTurno(true)}
          onIrParaAcerto={() => setAbaAcerto('fechamento')}
        />
      )}

      {/* SUB-ABA: HISTÓRICO DE FECHAMENTOS */}
      {abaEfetiva === 'historico' && (
        <div className="bg-[#eaecf0] p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-sm">HistÃ³rico de Fechamentos de Caixa</h3>
              <p className="text-xs text-slate-500">
                ConferÃªncias encerradas {entregadorSelecionado ? `para ${entregadorSelecionado.nome}` : 'da equipe'}.
              </p>
            </div>
            <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
              {historicoFechamentos.length} fechamentos
            </span>
          </div>

          <DataTable
            rows={historicoFechamentos}
            rowKey={(f) => f.id}
            exportFilename="historico-fechamentos-caixa"
            emptyMessage="Nenhum fechamento registrado."
            columns={[
              {
                key: 'data',
                label: 'Data / Hora',
                type: 'date',
                getter: (f) => f.data,
                tdClassName: 'font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap',
                render: (f) => formatarDataHora(f.data),
              },
              {
                key: 'entregador',
                label: 'Entregador',
                getter: (f) => f.entregadorNome,
                tdClassName: 'font-bold text-slate-900 dark:text-slate-100',
                render: (f) => f.entregadorNome,
              },
              {
                key: 'pedidos',
                label: 'Pedidos',
                type: 'number',
                align: 'center',
                getter: (f) => f.pedidosIds?.length || 0,
                tdClassName: 'font-mono font-bold text-slate-700 dark:text-slate-200',
                render: (f) => f.pedidosIds?.length || 0,
              },
              {
                key: 'esperado',
                label: 'Esperado',
                type: 'currency',
                align: 'right',
                getter: (f) => Number(f.totalDinheiroEsperado) || 0,
                tdClassName: 'font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap',
                render: (f) => formatarMoeda(f.totalDinheiroEsperado),
              },
              {
                key: 'informado',
                label: 'Informado',
                type: 'currency',
                align: 'right',
                getter: (f) => Number(f.totalDinheiroInformado) || 0,
                tdClassName: 'font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap',
                render: (f) => formatarMoeda(f.totalDinheiroInformado),
              },
              {
                key: 'diferenca',
                label: 'Diferença',
                type: 'currency',
                align: 'right',
                getter: (f) => Number(f.diferenca) || 0,
                tdClassName: 'font-mono whitespace-nowrap',
                render: (f) => (
                  <span className={`font-bold ${f.diferenca === 0 ? 'text-emerald-700 dark:text-emerald-400' : f.diferenca > 0 ? 'text-blue-700 dark:text-blue-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {f.diferenca === 0 ? 'Exato' : formatarMoeda(f.diferenca)}
                  </span>
                ),
              },
              {
                key: 'cascos',
                label: 'Cascos',
                align: 'center',
                getter: (f) => `${f.cascosP13Recolhidos}x P13`,
                tdClassName: 'font-mono text-xs whitespace-nowrap',
                render: (f) => (
                  <>
                    <span className="text-amber-700 dark:text-amber-400 font-bold">{f.cascosP13Recolhidos}x P13</span>
                    {f.cascosP20LRecolhidos > 0 && <span className="text-blue-700 dark:text-blue-400 font-bold ml-1">{f.cascosP20LRecolhidos}x 20L</span>}
                    {(f.cascosP45Recolhidos || 0) > 0 && <span className="text-orange-700 dark:text-orange-400 font-bold ml-1">{f.cascosP45Recolhidos}x P45</span>}
                  </>
                ),
              },
              {
                key: 'justificativa',
                label: 'Justificativa / Obs',
                getter: (f) => f.justificativaDivergencia || f.observacoes || '',
                tdClassName: 'text-slate-500 dark:text-slate-400 text-[11px] italic',
                render: (f) => f.justificativaDivergencia || f.observacoes || '-',
              },
            ] as DataTableColumn<FechamentoCaixaEntregador>[]}
          />
        </div>
      )}

      {/* SUB-ABA: FECHAMENTO ENTREGADORES (CONFERÃŠNCIA CEGA REAL) */}
      {abaEfetiva === 'fechamento' &&
        (!entregadorSelecionado ? (
          <div className="py-16 text-center text-sm text-slate-600 bg-[#eaecf0] rounded-xl border border-slate-200">
            Nenhum entregador com turno aberto ou entregas pendentes de acerto.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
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
                      className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
                    />
                    <label htmlFor="select-all-pedidos-acerto" className="font-black text-slate-900 text-xs sm:text-sm cursor-pointer select-none">
                      Entregas Realizadas â€¢ {entregadorSelecionado.nome}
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
                            isChecked ? 'bg-white border-emerald-300 shadow-xs' : 'bg-slate-100/70 border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => togglePedidoSelecionado(pedido.id)}
                                className="mt-0.5 w-4 h-4 rounded text-emerald-600 cursor-pointer"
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
                              {conferenciaRevelada && (
                                <span className="font-black font-mono text-blue-700 text-xs">{formatarMoeda(pedido.total)}</span>
                              )}
                              <button
                                type="button"
                                disabled={isEstornando}
                                onClick={() => handleEstornarBaixa(pedido.id, pedido.codigo)}
                                className="p-1 rounded bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 text-[10px] font-bold"
                              >
                                â†© Estornar
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                <h3 className="font-black text-slate-900 text-xs sm:text-sm flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>ConferÃªncia Cega & Vasilhames</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-bold">{pedidosSelecionados.length} pedido(s)</span>
                </h3>

                {/* PAINEL CEGO: Oculto atÃ© digitaÃ§Ã£o do operador */}
                {!conferenciaRevelada ? (
                  <div className="p-3.5 rounded-lg bg-slate-900 text-slate-200 space-y-2 text-xs">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <EyeOff className="w-4 h-4" />
                      <span>Modo ConferÃªncia Cega Ativo</span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Os valores esperados em dinheiro e vasilhames permanecem ocultos atÃ© que o operador informe a contagem fÃ­sica abaixo.
                    </p>
                    {dinheiroDigitadoValido && (
                      <button
                        type="button"
                        onClick={() => setConferenciaRevelada(true)}
                        className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Conferir & Revelar Comparativo</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-slate-900 text-white space-y-1.5 text-xs font-mono">
                    <div className="flex justify-between text-slate-300">
                      <span className="text-[11px] font-bold text-emerald-300">ðŸ’µ Dinheiro das Vendas:</span>
                      <span className="font-black text-white text-xs">{formatarMoeda(totalDinheiroEsperado)}</span>
                    </div>
                    {trocoInicialTurno > 0 && incluirTrocoInicialNoAcerto && (
                      <div className="flex justify-between text-amber-200 text-[11px]">
                        <span>ðŸª™ Troco Inicial do Turno:</span>
                        <span className="font-bold">+ {formatarMoeda(trocoInicialTurno)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-emerald-200 border-b border-slate-800 pb-1.5 text-[11px] font-black">
                      <span>ðŸ’° Dinheiro Total Esperado:</span>
                      <span>{formatarMoeda(totalDinheiroComTrocoEsperado)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300 text-[11px]">
                      <span className="text-purple-300">âš¡ PIX:</span>
                      <span>{formatarMoeda(totalPixEsperado)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300 text-[11px]">
                      <span className="text-blue-300">ðŸ’³ DÃ©bito / CrÃ©dito:</span>
                      <span>{formatarMoeda(totalCartaoEsperado)}</span>
                    </div>
                    {totalFiadoEsperado > 0 && (
                      <div className="flex justify-between text-amber-300 text-[11px]">
                        <span>ðŸ“‹ Fiado:</span>
                        <span>{formatarMoeda(totalFiadoEsperado)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-amber-300 pt-1.5 border-t border-slate-800 text-[11px]">
                      <span>Cascos Esperados (P13 / 20L / P45):</span>
                      <span className="font-bold">
                        {totalCascosP13Calculados} / {totalCascosP20LCalculados} / {totalCascosP45Calculados}
                      </span>
                    </div>
                    <div className="flex justify-between font-black text-xs text-emerald-400 pt-1.5 border-t border-slate-800">
                      <span>TOTAL DO LOTE:</span>
                      <span>{formatarMoeda(totalGeralRotas)}</span>
                    </div>
                  </div>
                )}

                {turnoAtivo ? (
                  <div className="p-3 rounded-xl bg-blue-50/90 border border-blue-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-blue-900 flex items-center gap-1.5">
                        <Bike className="w-4 h-4 text-blue-600" />
                        Turno Ativo â€¢ {turnoAtivo.veiculoModelo} ({turnoAtivo.veiculoPlaca})
                      </span>
                    </div>
                    {Number(turnoAtivo.totalDinheiroSangrado || 0) > 0 && (
                      <div className="text-[11px] text-slate-700">
                        <span className="text-slate-500">Já sangrado neste turno:</span>{' '}
                        <strong className="text-sky-700">
                          {formatarMoeda(Number(turnoAtivo.totalDinheiroSangrado || 0))}
                        </strong>
                      </div>
                    )}
                    <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={encerrarTurnoNoAcerto}
                        onChange={(e) => setEncerrarTurnoNoAcerto(e.target.checked)}
                        className="mt-0.5 rounded border-blue-300 text-blue-600"
                      />
                      <span className="font-bold text-slate-800 text-[11px]">
                        Encerrar turno e devolver veÃ­culo ao concluir este acerto
                      </span>
                    </label>
                    {encerrarTurnoNoAcerto && (
                      <div>
                        <label className="block font-bold text-slate-800 mb-1 flex items-center gap-1">
                          <Gauge className="w-3.5 h-3.5 text-blue-600" />
                          KM Final (Inicial: {turnoAtivo.kmInicial} km):
                        </label>
                        <input
                          type="number"
                          min={turnoAtivo.kmInicial}
                          value={kmFinalInput}
                          onChange={(e) => setKmFinalInput(e.target.value)}
                          placeholder={`MÃ­nimo ${turnoAtivo.kmInicial}`}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white font-mono font-bold text-xs"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-semibold">
                    Turno jÃ¡ encerrado. VocÃª ainda pode acertar os pedidos ENTREGUE pendentes deste entregador.
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  <div>
                    <label className="block font-bold text-slate-800 mb-0.5 text-[11px]">
                      ðŸ’µ Dinheiro FÃ­sico Contado (R$) *
                    </label>
                    <input
                      id="input-dinheiro-contado"
                      type="number"
                      min="0"
                      step="0.01"
                      value={dinheiroContado}
                      onChange={(e) => setDinheiroContado(e.target.value)}
                      placeholder="Digite o valor contado na pochete..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-black text-xs text-slate-900"
                    />
                  </div>

                  {conferenciaRevelada && dinheiroDigitadoValido && (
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
                          ? 'âœ“ Dinheiro Bateu 100%'
                          : diferencaDinheiro > 0
                          ? `â–² Sobra: +${formatarMoeda(diferencaDinheiro)}`
                          : `â–¼ Falta: ${formatarMoeda(diferencaDinheiro)}`}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-0.5">
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Cascos P13:</label>
                      <input
                        type="number"
                        min="0"
                        value={cascosP13Contados}
                        onChange={(e) => setCascosP13Contados(e.target.value)}
                        placeholder="Qtd contada"
                        className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">GalÃµes 20L:</label>
                      <input
                        type="number"
                        min="0"
                        value={cascosP20LContados}
                        onChange={(e) => setCascosP20LContados(e.target.value)}
                        placeholder="Qtd contada"
                        className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Cilindros P45:</label>
                      <input
                        type="number"
                        min="0"
                        value={cascosP45Contados}
                        onChange={(e) => setCascosP45Contados(e.target.value)}
                        placeholder="Qtd contada"
                        className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-xs"
                      />
                    </div>
                  </div>

                  {conferenciaRevelada && existeDivergenciaAcerto && (
                    <div>
                      <label className="block font-bold text-rose-700 mb-0.5 text-[10px]">
                        Justificativa ObrigatÃ³ria da DivergÃªncia *
                      </label>
                      <input
                        type="text"
                        required
                        value={justificativaDivergencia}
                        onChange={(e) => setJustificativaDivergencia(e.target.value)}
                        placeholder="Explique o motivo da quebra/sobra ou divergÃªncia de cascos..."
                        className="w-full px-2 py-1.5 rounded-lg border border-rose-300 bg-rose-50 text-xs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">ObservaÃ§Ãµes:</label>
                    <input
                      type="text"
                      value={observacoesFechamento}
                      onChange={(e) => setObservacoesFechamento(e.target.value)}
                      placeholder="Ex: Turno da manhÃ£..."
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </div>

                <button
                  id="btn-finalizar-acerto-turno"
                  disabled={fechando || (pedidosSelecionados.length === 0 && !(turnoAtivo && encerrarTurnoNoAcerto))}
                  onClick={handleFecharCaixa}
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {fechando
                      ? 'Processando Fechamento...'
                      : !conferenciaRevelada
                      ? 'Conferir Valores & Revelar Comparativo'
                      : turnoAtivo && !encerrarTurnoNoAcerto
                      ? 'Concluir Sangria (Manter Turno)'
                      : 'Concluir Acerto & Fechar Turno'}
                  </span>
                </button>
              </div>

              {ultimoFechamento && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 text-emerald-900 font-black text-xs">
                    <Receipt className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Ãšltimo Fechamento Realizado</span>
                  </div>
                  <div className="text-slate-700 text-[11px]">
                    <strong>{ultimoFechamento.entregadorNome}</strong> â€¢ Esperado:{' '}
                    {formatarMoeda(ultimoFechamento.totalDinheiroEsperado)} | Recebido:{' '}
                    {formatarMoeda(ultimoFechamento.totalDinheiroInformado)}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

      {/* Modal TransferÃªncia RÃ¡pida de Caixa Sem ConferÃªncia */}
      {modalTransferenciaAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-amber-200 flex items-center justify-between bg-amber-50">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-5 h-5 text-amber-600" />
                <div>
                  <h3 className="font-black text-sm text-slate-900">Transferir Caixa & Rota</h3>
                  <p className="text-[11px] text-amber-800">De {entregadorSelecionado?.nome} para outro entregador</p>
                </div>
              </div>
              <button type="button" onClick={() => setModalTransferenciaAberto(false)} className="text-slate-400 hover:text-slate-700 font-bold">
                âœ•
              </button>
            </div>
            <form onSubmit={handleTransferirCaixaSemConferencia} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Entregador Destino *</label>
                <select
                  required
                  value={entregadorDestinoTransferencia}
                  onChange={(e) => setEntregadorDestinoTransferencia(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 font-bold"
                >
                  <option value="">Selecione quem vai assumir...</option>
                  {entregadoresAbertos
                    .filter((e) => e.id !== entregadorId)
                    .map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        ðŸ›µ {ent.nome} ({ent.veiculo})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo</label>
                <input
                  type="text"
                  value={motivoTransferencia}
                  onChange={(e) => setMotivoTransferencia(e.target.value)}
                  placeholder="Ex: Troca de turno..."
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50"
                />
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button type="button" onClick={() => setModalTransferenciaAberto(false)} className="px-4 py-2 rounded-xl bg-slate-100 font-bold">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={transferindoCaixa || !entregadorDestinoTransferencia}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black"
                >
                  {transferindoCaixa ? 'Transferindo...' : 'Confirmar TransferÃªncia'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
