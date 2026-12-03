import React, { useState, useEffect, useMemo } from 'react';
import {
  CaixaBalcao,
  CategoriaContaPagar,
  Cliente,
  Colaborador,
  ContaPagar,
  Entregador,
  FechamentoCaixaEntregador,
  FormaPagamento,
  Pedido,
  RecebimentoFiado,
  TurnoEntregador,
  Usuario,
  Veiculo,
} from '../types';
import { formatarMoeda, formatarDataHora, imprimirReciboQuitacaoFiado } from '../lib/thermalPrinter';
import { diasDividaFiado, faixaFiado } from '../lib/operacaoRegras';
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
  Store,
  FileSpreadsheet,
  Users,
  Plus,
  Minus,
  Eye,
  EyeOff,
  Trash2,
  MessageCircle,
  X,
  RefreshCw,
} from 'lucide-react';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { AberturaTurnoModal } from './AberturaTurnoModal';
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

type AbaAcerto = 'fechamento' | 'caixa_balcao' | 'contas_pagar' | 'contas_receber' | 'historico' | 'jornadas';

export const AcertoCaixa: React.FC<Props> = ({
  pedidos,
  entregadores,
  veiculos = [],
  turnos = [],
  colaboradores = [],
  usuarios = [],
  usuarioLogado,
  onAcertoConcluido,
  onTurnoIniciado = (_turno?: TurnoEntregador) => {},
  onTurnoFechado = (_turno?: TurnoEntregador) => {},
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const { hasModule, empresa } = useModules();
  const temFrota = hasModule('frota_jornadas');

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

  // Conferência Cega Entregadores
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

  // Caixa Central de Balcão
  const [caixaBalcaoAtual, setCaixaBalcaoAtual] = useState<CaixaBalcao | null>(null);
  const [historicoCaixaBalcao, setHistoricoCaixaBalcao] = useState<CaixaBalcao[]>([]);
  const [saldoInicialBalcao, setSaldoInicialBalcao] = useState<string>('100');
  const [obsAberturaBalcao, setObsAberturaBalcao] = useState('');
  const [movTipoBalcao, setMovTipoBalcao] = useState<'SUPRIMENTO' | 'SANGRIA'>('SANGRIA');
  const [movValorBalcao, setMovValorBalcao] = useState('');
  const [movDescBalcao, setMovDescBalcao] = useState('');
  const [saldoContadoBalcao, setSaldoContadoBalcao] = useState('');
  const [justificativaBalcao, setJustificativaBalcao] = useState('');
  const [revelarBalcao, setRevelarBalcao] = useState(false);
  const [salvandoBalcao, setSalvandoBalcao] = useState(false);

  // Contas a Pagar
  const [contasPagar, setContasPagar] = useState<ContaPagar[]>([]);
  const [filtroStatusCp, setFiltroStatusCp] = useState<string>('TODAS');
  const [modalNovaCpAberto, setModalNovaCpAberto] = useState(false);
  const [cpDescricao, setCpDescricao] = useState('');
  const [cpCategoria, setCpCategoria] = useState<CategoriaContaPagar>('OUTROS');
  const [cpFornecedor, setCpFornecedor] = useState('');
  const [cpValor, setCpValor] = useState('');
  const [cpVencimento, setCpVencimento] = useState(() => new Date().toISOString().slice(0, 10));
  const [cpObs, setCpObs] = useState('');
  const [salvandoCp, setSalvandoCp] = useState(false);

  // Contas a Receber / Régua de Fiado
  const [clientesFiado, setClientesFiado] = useState<Cliente[]>([]);
  const [recebimentosFiado, setRecebimentosFiado] = useState<RecebimentoFiado[]>([]);
  const [filtroAgingFiado, setFiltroAgingFiado] = useState<'TODOS' | '0-7' | '8-30' | '30+'>('TODOS');
  const [clienteBaixaFiado, setClienteBaixaFiado] = useState<Cliente | null>(null);
  const [valorBaixaFiado, setValorBaixaFiado] = useState('');
  const [formaBaixaFiado, setFormaBaixaFiado] = useState<FormaPagamento>('DINHEIRO');
  const [baixandoFiado, setBaixandoFiado] = useState(false);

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

  const carregarCaixaBalcao = async () => {
    try {
      const [resAtual, resHist] = await Promise.all([
        fetch('/api/caixa-balcao/atual'),
        fetch('/api/caixa-balcao/historico'),
      ]);
      if (resAtual.ok) {
        const d = await resAtual.json();
        setCaixaBalcaoAtual(d.caixa || null);
      }
      if (resHist.ok) {
        const h = await resHist.json();
        setHistoricoCaixaBalcao(Array.isArray(h) ? h : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const carregarContasPagar = async () => {
    try {
      const res = await fetch('/api/financeiro/contas-pagar');
      if (res.ok) {
        const data = await res.json();
        setContasPagar(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const carregarFiadoReceber = async () => {
    try {
      const [resCli, resRec] = await Promise.all([
        fetch('/api/clientes'),
        fetch('/api/financeiro/recebimentos-fiado'),
      ]);
      if (resCli.ok) {
        const data = await resCli.json();
        setClientesFiado(Array.isArray(data) ? data : []);
      }
      if (resRec.ok) {
        const rec = await resRec.json();
        setRecebimentosFiado(Array.isArray(rec) ? rec : []);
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

  useEffect(() => {
    if (abaAcerto === 'caixa_balcao') carregarCaixaBalcao();
    if (abaAcerto === 'contas_pagar') carregarContasPagar();
    if (abaAcerto === 'contas_receber') carregarFiadoReceber();
  }, [abaAcerto]);

  useEffect(() => {
    carregarCaixaBalcao();
    carregarContasPagar();
    carregarFiadoReceber();
  }, []);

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

  // Totais calculados pelo sistema (ocultos na conferência cega até digitação!)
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
      const valor = p.total;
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
      mensagem: `O pedido ${pedidoCodigo} retornará ao status EM ROTA e qualquer fiado ou vasilhames associados serão revertidos.`,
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

    if (!dinheiroDigitadoValido) {
      toast.aviso('Conferência cega: digite o valor físico contado em dinheiro antes de concluir.');
      return;
    }

    if (totalCascosP13Calculados > 0 && cascosP13Contados.trim() === '') {
      toast.aviso('Conferência cega: informe a contagem física de cascos P13 descarregados.');
      return;
    }
    if (totalCascosP20LCalculados > 0 && cascosP20LContados.trim() === '') {
      toast.aviso('Conferência cega: informe a contagem física de galões 20L descarregados.');
      return;
    }
    if (totalCascosP45Calculados > 0 && cascosP45Contados.trim() === '') {
      toast.aviso('Conferência cega: informe a contagem física de cilindros P45 descarregados.');
      return;
    }

    if (!conferenciaRevelada) {
      setConferenciaRevelada(true);
      if (existeDivergenciaAcerto && !justificativaDivergencia.trim()) {
        toast.aviso(
          `Divergência detectada (${formatarMoeda(diferencaDinheiro)}). Preencha a justificativa obrigatória e confirme.`
        );
        return;
      }
    }

    if (existeDivergenciaAcerto && !justificativaDivergencia.trim()) {
      toast.aviso('Justificativa obrigatória quando houver divergência de dinheiro ou cascos.');
      return;
    }

    if (turnoAtivo && encerrarTurnoNoAcerto && pedidosEmRotaEntregador.length > 0) {
      const confirmado = await confirmDialog({
        titulo: 'Pedidos Ainda em Rota na Rua',
        mensagem: `Este entregador ainda possui ${pedidosEmRotaEntregador.length} pedido(s) EM ROTA.\n\nDeseja encerrar o turno mesmo assim?`,
        textoConfirmar: 'Encerrar Turno Mesmo Assim',
        variante: 'aviso',
      });
      if (!confirmado) return;
    }

    setFechando(true);
    try {
      const p13Final = cascosP13Contados.trim() !== '' ? Number(cascosP13Contados) : 0;
      const p20Final = cascosP20LContados.trim() !== '' ? Number(cascosP20LContados) : 0;
      const p45Final = cascosP45Contados.trim() !== '' ? Number(cascosP45Contados) : 0;

      if (pedidosSelecionados.length > 0) {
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
            acertoParcial: Boolean(turnoAtivo && !encerrarTurnoNoAcerto),
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || data.erro || 'Falha ao processar fechamento do caixa');
        setUltimoFechamento(data.fechamento);
      }

      if (turnoAtivo && encerrarTurnoNoAcerto) {
        const kmFinalNum = kmFinalInput ? Number(kmFinalInput) : turnoAtivo.kmInicial;
        const resTurno = await fetch('/api/turnos/fechar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turnoId: turnoAtivo.id,
            kmFinal: kmFinalNum,
            totalDinheiroInformado: valorInformadoNum,
            cascosP13Recolhidos: p13Final,
            cascosP20LRecolhidos: p20Final,
            observacoes: observacoesFechamento,
          }),
        });

        const dataTurno = await resTurno.json().catch(() => ({}));
        if (!resTurno.ok) {
          throw new Error(dataTurno.error || dataTurno.erro || 'Acerto registrado, mas falhou ao encerrar turno.');
        }
        onTurnoFechado?.(dataTurno.turno);
      }

      setDinheiroContado('');
      setKmFinalInput('');
      setCascosP13Contados('');
      setCascosP20LContados('');
      setCascosP45Contados('');
      setJustificativaDivergencia('');
      setObservacoesFechamento('');
      setConferenciaRevelada(false);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao transferir caixa/rota');
      setModalTransferenciaAberto(false);
      setMotivoTransferencia('');
      setEntregadorId(entregadorDestinoTransferencia);
      onAcertoConcluido();
      await carregarHistorico();
      toast.sucesso('Transferência realizada com sucesso!');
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

  // Handlers Caixa Balcão
  const handleAbrirCaixaBalcao = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoBalcao(true);
    try {
      const res = await fetch('/api/caixa-balcao/abrir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          saldoInicial: Number(saldoInicialBalcao) || 0,
          observacoes: obsAberturaBalcao.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao abrir caixa de balcão.');
      setObsAberturaBalcao('');
      toast.sucesso('Caixa Central de Balcão aberto!');
      await carregarCaixaBalcao();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoBalcao(false);
    }
  };

  const handleMovimentarCaixaBalcao = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(movValorBalcao);
    if (!Number.isFinite(val) || val <= 0 || !movDescBalcao.trim()) {
      toast.aviso('Informe valor positivo e descrição para a movimentação.');
      return;
    }
    setSalvandoBalcao(true);
    try {
      const res = await fetch('/api/caixa-balcao/movimentar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: movTipoBalcao,
          valor: val,
          descricao: movDescBalcao.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao movimentar caixa.');
      setMovValorBalcao('');
      setMovDescBalcao('');
      toast.sucesso(`${movTipoBalcao} de ${formatarMoeda(val)} registrado!`);
      await carregarCaixaBalcao();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoBalcao(false);
    }
  };

  const handleFecharCaixaBalcao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caixaBalcaoAtual) return;
    if (saldoContadoBalcao.trim() === '' || !Number.isFinite(Number(saldoContadoBalcao))) {
      toast.aviso('Conferência cega: digite o valor contado em dinheiro na gaveta.');
      return;
    }
    const contado = Number(saldoContadoBalcao);
    const diff = Number((contado - caixaBalcaoAtual.saldoEsperadoDinheiro).toFixed(2));
    if (!revelarBalcao) {
      setRevelarBalcao(true);
      if (Math.abs(diff) > 0.009 && !justificativaBalcao.trim()) {
        toast.aviso(`Divergência de ${formatarMoeda(diff)} detectada. Informe a justificativa obrigatória.`);
        return;
      }
    }
    if (Math.abs(diff) > 0.009 && !justificativaBalcao.trim()) {
      toast.aviso('Informe a justificativa da divergência antes de fechar.');
      return;
    }

    setSalvandoBalcao(true);
    try {
      const res = await fetch('/api/caixa-balcao/fechar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caixaId: caixaBalcaoAtual.id,
          saldoInformadoDinheiro: contado,
          justificativaDivergencia: justificativaBalcao.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao fechar caixa de balcão.');
      setSaldoContadoBalcao('');
      setJustificativaBalcao('');
      setRevelarBalcao(false);
      toast.sucesso('Caixa Central de Balcão fechado e salvo!');
      await carregarCaixaBalcao();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoBalcao(false);
    }
  };

  // Handlers Contas a Pagar
  const handleCriarContaPagar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoCp(true);
    try {
      const res = await fetch('/api/financeiro/contas-pagar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          descricao: cpDescricao.trim(),
          categoria: cpCategoria,
          fornecedorNome: cpFornecedor.trim() || undefined,
          valor: Number(cpValor) || 0,
          dataVencimento: cpVencimento,
          observacoes: cpObs.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao cadastrar conta a pagar.');
      setModalNovaCpAberto(false);
      setCpDescricao('');
      setCpFornecedor('');
      setCpValor('');
      setCpObs('');
      toast.sucesso('Conta a pagar registrada!');
      await carregarContasPagar();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoCp(false);
    }
  };

  const handlePagarConta = async (conta: ContaPagar) => {
    try {
      const res = await fetch(`/api/financeiro/contas-pagar/${conta.id}/pagar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formaPagamento: 'PIX' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao dar baixa na conta.');
      toast.sucesso(`Conta "${conta.descricao}" marcada como PAGA!`);
      await carregarContasPagar();
    } catch (err: any) {
      toast.erro(err.message);
    }
  };

  const handleExcluirConta = async (id: string) => {
    const ok = await confirmDialog({
      titulo: 'Excluir Título a Pagar?',
      mensagem: 'Deseja excluir esta conta a pagar?',
      textoConfirmar: 'Excluir',
      variante: 'perigo',
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/financeiro/contas-pagar/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Falha ao excluir conta.');
      toast.sucesso('Conta excluída.');
      await carregarContasPagar();
    } catch (err: any) {
      toast.erro(err.message);
    }
  };

  // Handler Contas a Receber / Fiado
  const handleBaixarFiadoRegua = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteBaixaFiado) return;
    const val = Number(String(valorBaixaFiado).replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) {
      toast.aviso('Informe um valor válido.');
      return;
    }
    setBaixandoFiado(true);
    try {
      const res = await fetch(`/api/clientes/${clienteBaixaFiado.id}/liquidar-fiado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valorPago: val,
          formaPagamento: formaBaixaFiado,
          usuarioResponsavel: usuarioLogado?.nome || 'Financeiro',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao registrar recebimento.');
      const snapshot = {
        clienteNome: clienteBaixaFiado.nome,
        telefone: clienteBaixaFiado.telefone,
        valorPago: Number(data.valorAbatido),
        formaPagamento: formaBaixaFiado,
        saldoAnterior: Number(data.saldoAnterior),
        saldoAtual: Number(data.saldoAtual),
        operador: usuarioLogado?.nome || 'Financeiro',
      };
      setClienteBaixaFiado(null);
      setValorBaixaFiado('');
      toast.sucesso(`Recebido ${formatarMoeda(snapshot.valorPago)} de ${snapshot.clienteNome}!`);
      imprimirReciboQuitacaoFiado(snapshot, empresa);
      await carregarFiadoReceber();
      onAcertoConcluido();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setBaixandoFiado(false);
    }
  };

  const devedoresComAging = useMemo(() => {
    return clientesFiado
      .filter((c) => Number(c.saldoDevedor || 0) > 0.009)
      .map((c) => {
        const dias = diasDividaFiado(pedidos, c.id, Number(c.saldoDevedor || 0));
        const faixa = faixaFiado(dias, Number(c.saldoDevedor || 0));
        return { cliente: c, dias, faixa };
      })
      .filter((item) => filtroAgingFiado === 'TODOS' || item.faixa === filtroAgingFiado)
      .sort((a, b) => b.dias - a.dias);
  }, [clientesFiado, pedidos, filtroAgingFiado]);

  const contasPagarFiltradas = useMemo(() => {
    return contasPagar.filter((c) => filtroStatusCp === 'TODAS' || c.status === filtroStatusCp);
  }, [contasPagar, filtroStatusCp]);

  const totalPendenteCp = contasPagar
    .filter((c) => c.status === 'PENDENTE' || c.status === 'ATRASADA')
    .reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
  const totalAtrasadoCp = contasPagar
    .filter((c) => c.status === 'ATRASADA')
    .reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
  const totalFiadoReceber = devedoresComAging.reduce((acc, d) => acc + Number(d.cliente.saldoDevedor || 0), 0);

  const tabsAcerto: TabItem<AbaAcerto>[] = [
    { id: 'fechamento', label: 'Acerto Entregadores', badge: pedidosParaAcerto.length, icon: DollarSign },
    { id: 'caixa_balcao', label: 'Caixa Central Balcão', icon: Store },
    { id: 'contas_pagar', label: 'Contas a Pagar', badge: contasPagar.filter((c) => c.status === 'ATRASADA').length, icon: FileSpreadsheet },
    { id: 'contas_receber', label: 'Receber / Fiado', badge: devedoresComAging.length, icon: Users },
    { id: 'historico', label: 'Histórico Fechamentos', badge: historicoFechamentos.length, icon: History },
    ...(temFrota ? [{ id: 'jornadas' as const, label: 'Jornadas', badge: turnos.length, icon: Gauge }] : []),
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      {abaAcerto !== 'jornadas' && (
        <TopBarActions>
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
                      🛵 {ent.nome} {temAberto ? '(Turno Aberto)' : `(Turno Fechado • ${pendCount} ped.)`}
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
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Transferir Caixa</span>
              </button>
            )}

          <button
            onClick={() => setModalAberturaTurno(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-xs active:scale-95 shrink-0"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Iniciar Turno</span>
          </button>
        </TopBarActions>
      )}

      <TopBarTabs>
        <SegmentedTabs tabs={tabsAcerto} activeTab={abaAcerto} onChange={setAbaAcerto} variant="topbar" size="sm" />
      </TopBarTabs>

      {/* SUB-ABA: JORNADAS */}
      {abaAcerto === 'jornadas' && (
        <AbaHistoricoJornadas
          turnos={turnos}
          onAbrirTurno={() => setModalAberturaTurno(true)}
          onIrParaAcerto={() => setAbaAcerto('fechamento')}
        />
      )}

      {/* SUB-ABA: CAIXA CENTRAL DE BALCÃO */}
      {abaAcerto === 'caixa_balcao' && (
        <div className="space-y-4">
          {!caixaBalcaoAtual ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-lg mx-auto space-y-4 shadow-xs">
              <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                <Store className="w-5 h-5 text-emerald-600" />
                <span>Abrir Caixa Central de Balcão</span>
              </div>
              <p className="text-xs text-slate-500">
                Controle fundo de troco da loja, vendas de retirada no balcão, recebimentos de fiado, suprimentos, sangrias e fechamento cego.
              </p>
              <form onSubmit={handleAbrirCaixaBalcao} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fundo de Troco Inicial (R$) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={saldoInicialBalcao}
                    onChange={(e) => setSaldoInicialBalcao(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-black text-base"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Observações de Abertura</label>
                  <input
                    type="text"
                    value={obsAberturaBalcao}
                    onChange={(e) => setObsAberturaBalcao(e.target.value)}
                    placeholder="Ex: Caixa manhã / operador PDV 01"
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <button
                  type="submit"
                  disabled={salvandoBalcao}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-sm"
                >
                  {salvandoBalcao ? 'Abrindo...' : 'Abrir Caixa do Balcão'}
                </button>
              </form>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-[#eaecf0] rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div>
                    <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                      <Store className="w-4 h-4 text-emerald-600" />
                      <span>Caixa Central Aberto — {caixaBalcaoAtual.operadorNome}</span>
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Aberto em {formatarDataHora(caixaBalcaoAtual.abertoEm)} • Troco Inicial: {formatarMoeda(caixaBalcaoAtual.saldoInicial)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={carregarCaixaBalcao}
                    className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-slate-900"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Suprimento / Sangria */}
                <form onSubmit={handleMovimentarCaixaBalcao} className="p-3 bg-white rounded-xl border border-slate-200 space-y-2.5 text-xs">
                  <div className="font-bold text-slate-800">Lançar Suprimento ou Sangria</div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={movTipoBalcao}
                      onChange={(e) => setMovTipoBalcao(e.target.value as 'SUPRIMENTO' | 'SANGRIA')}
                      className="p-2 rounded-lg border border-slate-300 font-bold"
                    >
                      <option value="SANGRIA">➖ Sangria (Retirada)</option>
                      <option value="SUPRIMENTO">➕ Suprimento (Reforço)</option>
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="Valor R$"
                      value={movValorBalcao}
                      onChange={(e) => setMovValorBalcao(e.target.value)}
                      className="p-2 rounded-lg border border-slate-300 font-mono font-bold"
                    />
                    <input
                      type="text"
                      placeholder="Motivo (ex: depósito, troco)"
                      value={movDescBalcao}
                      onChange={(e) => setMovDescBalcao(e.target.value)}
                      className="sm:col-span-2 p-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={salvandoBalcao}
                      className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold"
                    >
                      Registrar Movimento
                    </button>
                  </div>
                </form>

                {/* Movimentações do Caixa */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="p-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                    Movimentações da Gaveta ({caixaBalcaoAtual.movimentacoes?.length || 0})
                  </div>
                  {!caixaBalcaoAtual.movimentacoes || caixaBalcaoAtual.movimentacoes.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">Nenhum suprimento ou sangria registrado neste turno.</div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                      {caixaBalcaoAtual.movimentacoes.map((m) => (
                        <div key={m.id} className="p-2.5 flex items-center justify-between">
                          <div>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold text-[10px] mr-2 ${
                                m.tipo === 'SUPRIMENTO' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {m.tipo}
                            </span>
                            <span className="font-semibold text-slate-800">{m.descricao}</span>
                            <span className="block text-[10px] text-slate-400">
                              {formatarDataHora(m.criadoEm)} • {m.usuarioNome}
                            </span>
                          </div>
                          <span className={`font-mono font-black ${m.tipo === 'SUPRIMENTO' ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {m.tipo === 'SUPRIMENTO' ? '+' : '-'}{formatarMoeda(m.valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Fechamento Cego do Caixa Central */}
              <div className="lg:col-span-5 bg-[#eaecf0] rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-slate-700" />
                  <span>Fechamento Cego do Caixa Central</span>
                </h4>

                <form onSubmit={handleFecharCaixaBalcao} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      Dinheiro Físico Contado na Gaveta (R$) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Digite exatamente o valor contado..."
                      value={saldoContadoBalcao}
                      onChange={(e) => setSaldoContadoBalcao(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-mono font-black text-base"
                    />
                  </div>

                  {!revelarBalcao ? (
                    <div className="p-3 rounded-xl bg-slate-900 text-slate-200 text-[11px] flex items-center justify-between gap-2">
                      <span>🔒 Valores esperados ocultos (Conferência Cega).</span>
                      <button
                        type="button"
                        disabled={saldoContadoBalcao.trim() === ''}
                        onClick={() => setRevelarBalcao(true)}
                        className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black disabled:opacity-40"
                      >
                        Conferir
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-900 text-white font-mono text-[11px] space-y-1">
                      <div className="flex justify-between"><span>Saldo Inicial:</span><span>{formatarMoeda(caixaBalcaoAtual.saldoInicial)}</span></div>
                      <div className="flex justify-between text-emerald-300"><span>Vendas Balcão (Dinheiro):</span><span>+{formatarMoeda(caixaBalcaoAtual.totalDinheiroVendas)}</span></div>
                      <div className="flex justify-between text-sky-300"><span>Vendas Balcão (PIX/Cartão):</span><span>{formatarMoeda(caixaBalcaoAtual.totalPixVendas + caixaBalcaoAtual.totalCartaoVendas)}</span></div>
                      <div className="flex justify-between text-amber-300"><span>Fiado Recebido Total:</span><span>{formatarMoeda(caixaBalcaoAtual.totalFiadoRecebido)}</span></div>
                      <div className="flex justify-between"><span>Suprimentos / Sangrias:</span><span>+{formatarMoeda(caixaBalcaoAtual.totalSuprimentos)} / -{formatarMoeda(caixaBalcaoAtual.totalSangrias)}</span></div>
                      <div className="flex justify-between pt-1.5 border-t border-slate-700 font-black text-xs text-emerald-400">
                        <span>Esperado em Dinheiro:</span>
                        <span>{formatarMoeda(caixaBalcaoAtual.saldoEsperadoDinheiro)}</span>
                      </div>
                      {saldoContadoBalcao.trim() !== '' && (
                        <div className="flex justify-between font-black text-xs pt-1">
                          <span>Diferença:</span>
                          <span className={Number(saldoContadoBalcao) - caixaBalcaoAtual.saldoEsperadoDinheiro === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {formatarMoeda(Number(saldoContadoBalcao) - caixaBalcaoAtual.saldoEsperadoDinheiro)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {revelarBalcao &&
                    saldoContadoBalcao.trim() !== '' &&
                    Math.abs(Number(saldoContadoBalcao) - caixaBalcaoAtual.saldoEsperadoDinheiro) > 0.009 && (
                      <div>
                        <label className="block font-bold text-rose-700 mb-1">
                          Justificativa da Divergência (Obrigatória) *
                        </label>
                        <input
                          type="text"
                          required
                          value={justificativaBalcao}
                          onChange={(e) => setJustificativaBalcao(e.target.value)}
                          placeholder="Explique a sobra ou falta na gaveta..."
                          className="w-full p-2 rounded-xl border border-rose-300 bg-rose-50"
                        />
                      </div>
                    )}

                  <button
                    type="submit"
                    disabled={salvandoBalcao || saldoContadoBalcao.trim() === ''}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black disabled:opacity-40"
                  >
                    {salvandoBalcao ? 'Fechando...' : revelarBalcao ? 'Confirmar Fechamento do Balcão' : 'Conferir & Fechar Caixa'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Histórico de Caixas Balcão Fechados */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-3 border-b border-slate-100 font-black text-xs text-slate-800">
              Histórico de Caixas de Balcão ({historicoCaixaBalcao.length})
            </div>
            {historicoCaixaBalcao.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Nenhum caixa de balcão registrado ainda.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                      <th className="p-2.5">Abertura</th>
                      <th className="p-2.5">Operador</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Esperado Din.</th>
                      <th className="p-2.5 text-right">Contado</th>
                      <th className="p-2.5 text-right">Diferença</th>
                      <th className="p-2.5">Justificativa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historicoCaixaBalcao.map((cx) => (
                      <tr key={cx.id}>
                        <td className="p-2.5 font-mono text-slate-600">{formatarDataHora(cx.abertoEm)}</td>
                        <td className="p-2.5 font-bold">{cx.operadorNome}</td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cx.status === 'ABERTO' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                            {cx.status}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-mono">{formatarMoeda(cx.saldoEsperadoDinheiro)}</td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          {cx.saldoInformadoDinheiro != null ? formatarMoeda(cx.saldoInformadoDinheiro) : '--'}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          {cx.diferencaDinheiro != null ? formatarMoeda(cx.diferencaDinheiro) : '--'}
                        </td>
                        <td className="p-2.5 text-slate-500 italic">{cx.justificativaDivergencia || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-ABA: CONTAS A PAGAR */}
      {abaAcerto === 'contas_pagar' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Total em Aberto</span>
              <div className="text-xl font-black text-slate-900">{formatarMoeda(totalPendenteCp)}</div>
            </div>
            <div className="bg-rose-50 p-3.5 rounded-xl border border-rose-200">
              <span className="text-[11px] font-bold text-rose-700 uppercase">Vencidas / Atrasadas</span>
              <div className="text-xl font-black text-rose-700">{formatarMoeda(totalAtrasadoCp)}</div>
            </div>
            <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-emerald-700 uppercase">Pagas</span>
                <div className="text-xl font-black text-emerald-700">
                  {formatarMoeda(contasPagar.filter((c) => c.status === 'PAGA').reduce((a, c) => a + Number(c.valor || 0), 0))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalNovaCpAberto(true)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Conta</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-sm text-slate-900">Títulos & Despesas a Pagar</h3>
              <div className="flex gap-1 text-xs">
                {['TODAS', 'PENDENTE', 'ATRASADA', 'PAGA'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setFiltroStatusCp(st)}
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      filtroStatusCp === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {contasPagarFiltradas.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">Nenhuma conta a pagar encontrada.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                      <th className="p-2.5">Vencimento</th>
                      <th className="p-2.5">Descrição / Fornecedor</th>
                      <th className="p-2.5">Categoria</th>
                      <th className="p-2.5 text-right">Valor</th>
                      <th className="p-2.5 text-center">Status</th>
                      <th className="p-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {contasPagarFiltradas.map((cp) => (
                      <tr key={cp.id} className="hover:bg-slate-50/60">
                        <td className="p-2.5 font-mono text-slate-700">{cp.dataVencimento}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{cp.descricao}</div>
                          {cp.fornecedorNome && <div className="text-[10px] text-slate-500">{cp.fornecedorNome}</div>}
                        </td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">{cp.categoria}</span>
                        </td>
                        <td className="p-2.5 text-right font-mono font-black text-slate-900">{formatarMoeda(cp.valor)}</td>
                        <td className="p-2.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              cp.status === 'PAGA'
                                ? 'bg-emerald-100 text-emerald-800'
                                : cp.status === 'ATRASADA'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {cp.status}
                          </span>
                        </td>
                        <td className="p-2.5 text-right">
                          <div className="inline-flex gap-1">
                            {cp.status !== 'PAGA' && (
                              <button
                                onClick={() => handlePagarConta(cp)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px]"
                              >
                                Dar Baixa
                              </button>
                            )}
                            <button
                              onClick={() => handleExcluirConta(cp.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-ABA: CONTAS A RECEBER / RÉGUA DE FIADO */}
      {abaAcerto === 'contas_receber' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-black text-sm text-slate-900">Contas a Receber & Régua de Cobrança de Fiado</h3>
              <p className="text-xs text-slate-500">
                Acompanhe aging de vencimento, faça recebimentos parciais e envie cobrança rápida via WhatsApp.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-black text-xs">
                Total a Receber: {formatarMoeda(totalFiadoReceber)}
              </span>
              <div className="flex gap-1 text-xs">
                {(['TODOS', '0-7', '8-30', '30+'] as const).map((fx) => (
                  <button
                    key={fx}
                    onClick={() => setFiltroAgingFiado(fx)}
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      filtroAgingFiado === fx ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {fx === 'TODOS' ? 'Todos' : `${fx} dias`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {devedoresComAging.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">Nenhum saldo devedor de fiado nesta faixa.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                      <th className="p-2.5">Cliente</th>
                      <th className="p-2.5">Aging / Faixa</th>
                      <th className="p-2.5 text-right">Saldo Devedor</th>
                      <th className="p-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {devedoresComAging.map(({ cliente, dias, faixa }) => {
                      const telLimpo = (cliente.telefone || '').replace(/\D/g, '');
                      const msgZap = encodeURIComponent(
                        `Olá ${cliente.nome}! Passando para lembrar do seu saldo em aberto de ${formatarMoeda(cliente.saldoDevedor || 0)} (${dias} dia(s)) com a ${empresa?.nomeFantasia || 'nossa distribuidora'}. Podemos enviar nossa chave PIX para quitação?`
                      );
                      return (
                        <tr key={cliente.id} className="hover:bg-slate-50/70">
                          <td className="p-2.5">
                            <div className="font-bold text-slate-900">{cliente.nome}</div>
                            <div className="text-[10px] text-slate-500">{cliente.telefone} • {cliente.bairroNome}</div>
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                faixa === '30+'
                                  ? 'bg-rose-100 text-rose-800'
                                  : faixa === '8-30'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {dias} dia(s) • {faixa}
                            </span>
                          </td>
                          <td className="p-2.5 text-right font-mono font-black text-rose-700">
                            {formatarMoeda(cliente.saldoDevedor || 0)}
                          </td>
                          <td className="p-2.5 text-right">
                            <div className="inline-flex gap-1.5">
                              {telLimpo && (
                                <a
                                  href={`https://wa.me/55${telLimpo}?text=${msgZap}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[10px] inline-flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>Cobrar WhatsApp</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setClienteBaixaFiado(cliente);
                                  setValorBaixaFiado(Number(cliente.saldoDevedor || 0).toFixed(2));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px]"
                              >
                                Receber / Baixar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {recebimentosFiado.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
              <div className="font-black text-xs text-slate-800">Últimos Recebimentos de Fiado</div>
              <div className="space-y-1 max-h-44 overflow-y-auto text-xs">
                {recebimentosFiado.slice(0, 15).map((rf) => (
                  <div key={rf.id} className="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span>
                      <strong>{rf.clienteNome}</strong> • {String(rf.formaPagamento).replace(/_/g, ' ')} •{' '}
                      <span className="text-slate-500">{formatarDataHora(rf.criadoEm)}</span>
                    </span>
                    <strong className="text-emerald-700 font-mono">+{formatarMoeda(rf.valorAbatido)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA: HISTÓRICO DE FECHAMENTOS */}
      {abaAcerto === 'historico' && (
        <div className="bg-[#eaecf0] p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-sm">Histórico de Fechamentos de Caixa</h3>
              <p className="text-xs text-slate-500">
                Conferências encerradas {entregadorSelecionado ? `para ${entregadorSelecionado.nome}` : 'da equipe'}.
              </p>
            </div>
            <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
              {historicoFechamentos.length} fechamentos
            </span>
          </div>

          {historicoFechamentos.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              <History className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              <p className="font-bold text-slate-600">Nenhum fechamento registrado.</p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold text-[11px]">
                    <th className="py-2 px-3">Data / Hora</th>
                    <th className="py-2 px-3">Entregador</th>
                    <th className="py-2 px-3 text-center">Pedidos</th>
                    <th className="py-2 px-3 text-right">Esperado</th>
                    <th className="py-2 px-3 text-right">Informado</th>
                    <th className="py-2 px-3 text-right">Diferença</th>
                    <th className="py-2 px-3 text-center">Cascos</th>
                    <th className="py-2 px-3">Justificativa / Obs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-[#eaecf0]">
                  {historicoFechamentos.map((f) => (
                    <tr key={f.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-1.5 px-3 font-mono text-[11px] text-slate-700">{formatarDataHora(f.data)}</td>
                      <td className="py-1.5 px-3 font-bold text-slate-900">{f.entregadorNome}</td>
                      <td className="py-1.5 px-3 text-center font-mono font-bold text-slate-700">{f.pedidosIds?.length || 0}</td>
                      <td className="py-1.5 px-3 text-right font-mono text-slate-700">{formatarMoeda(f.totalDinheiroEsperado)}</td>
                      <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">{formatarMoeda(f.totalDinheiroInformado)}</td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        <span className={`font-bold ${f.diferenca === 0 ? 'text-emerald-700' : f.diferenca > 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                          {f.diferenca === 0 ? 'Exato' : formatarMoeda(f.diferenca)}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-center font-mono text-xs">
                        <span className="text-amber-700 font-bold">{f.cascosP13Recolhidos}x P13</span>
                        {f.cascosP20LRecolhidos > 0 && <span className="text-blue-700 font-bold ml-1">{f.cascosP20LRecolhidos}x 20L</span>}
                        {(f.cascosP45Recolhidos || 0) > 0 && <span className="text-orange-700 font-bold ml-1">{f.cascosP45Recolhidos}x P45</span>}
                      </td>
                      <td className="py-1.5 px-3 text-slate-500 text-[11px] italic">
                        {f.justificativaDivergencia || f.observacoes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA: FECHAMENTO ENTREGADORES (CONFERÊNCIA CEGA REAL) */}
      {abaAcerto === 'fechamento' &&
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
                      Entregas Realizadas • {entregadorSelecionado.nome}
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
                                ↩ Estornar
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
                    <span>Conferência Cega & Vasilhames</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-bold">{pedidosSelecionados.length} pedido(s)</span>
                </h3>

                {/* PAINEL CEGO: Oculto até digitação do operador */}
                {!conferenciaRevelada ? (
                  <div className="p-3.5 rounded-lg bg-slate-900 text-slate-200 space-y-2 text-xs">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <EyeOff className="w-4 h-4" />
                      <span>Modo Conferência Cega Ativo</span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Os valores esperados em dinheiro e vasilhames permanecem ocultos até que o operador informe a contagem física abaixo.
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
                      <span className="text-[11px] font-bold text-emerald-300">💵 Dinheiro das Vendas:</span>
                      <span className="font-black text-white text-xs">{formatarMoeda(totalDinheiroEsperado)}</span>
                    </div>
                    {trocoInicialTurno > 0 && incluirTrocoInicialNoAcerto && (
                      <div className="flex justify-between text-amber-200 text-[11px]">
                        <span>🪙 Troco Inicial do Turno:</span>
                        <span className="font-bold">+ {formatarMoeda(trocoInicialTurno)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-emerald-200 border-b border-slate-800 pb-1.5 text-[11px] font-black">
                      <span>💰 Dinheiro Total Esperado:</span>
                      <span>{formatarMoeda(totalDinheiroComTrocoEsperado)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300 text-[11px]">
                      <span className="text-purple-300">⚡ PIX:</span>
                      <span>{formatarMoeda(totalPixEsperado)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300 text-[11px]">
                      <span className="text-blue-300">💳 Débito / Crédito:</span>
                      <span>{formatarMoeda(totalCartaoEsperado)}</span>
                    </div>
                    {totalFiadoEsperado > 0 && (
                      <div className="flex justify-between text-amber-300 text-[11px]">
                        <span>📋 Fiado:</span>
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
                        Turno Ativo • {turnoAtivo.veiculoModelo} ({turnoAtivo.veiculoPlaca})
                      </span>
                    </div>
                    <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={encerrarTurnoNoAcerto}
                        onChange={(e) => setEncerrarTurnoNoAcerto(e.target.checked)}
                        className="mt-0.5 rounded border-blue-300 text-blue-600"
                      />
                      <span className="font-bold text-slate-800 text-[11px]">
                        Encerrar turno e devolver veículo ao concluir este acerto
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
                          placeholder={`Mínimo ${turnoAtivo.kmInicial}`}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white font-mono font-bold text-xs"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-semibold">
                    Turno já encerrado. Você ainda pode acertar os pedidos ENTREGUE pendentes deste entregador.
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  <div>
                    <label className="block font-bold text-slate-800 mb-0.5 text-[11px]">
                      💵 Dinheiro Físico Contado (R$) *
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
                          ? '✓ Dinheiro Bateu 100%'
                          : diferencaDinheiro > 0
                          ? `▲ Sobra: +${formatarMoeda(diferencaDinheiro)}`
                          : `▼ Falta: ${formatarMoeda(diferencaDinheiro)}`}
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
                      <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Galões 20L:</label>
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
                        Justificativa Obrigatória da Divergência *
                      </label>
                      <input
                        type="text"
                        required
                        value={justificativaDivergencia}
                        onChange={(e) => setJustificativaDivergencia(e.target.value)}
                        placeholder="Explique o motivo da quebra/sobra ou divergência de cascos..."
                        className="w-full px-2 py-1.5 rounded-lg border border-rose-300 bg-rose-50 text-xs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Observações:</label>
                    <input
                      type="text"
                      value={observacoesFechamento}
                      onChange={(e) => setObservacoesFechamento(e.target.value)}
                      placeholder="Ex: Turno da manhã..."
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
                    <span>Último Fechamento Realizado</span>
                  </div>
                  <div className="text-slate-700 text-[11px]">
                    <strong>{ultimoFechamento.entregadorNome}</strong> • Esperado:{' '}
                    {formatarMoeda(ultimoFechamento.totalDinheiroEsperado)} | Recebido:{' '}
                    {formatarMoeda(ultimoFechamento.totalDinheiroInformado)}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

      {/* Modal Nova Conta a Pagar */}
      {modalNovaCpAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <h3 className="font-bold text-sm">Nova Conta a Pagar</h3>
              <button onClick={() => setModalNovaCpAberto(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCriarContaPagar} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  value={cpDescricao}
                  onChange={(e) => setCpDescricao(e.target.value)}
                  placeholder="Ex: Aluguel depósito / Conta de energia"
                  className="w-full p-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={cpCategoria}
                    onChange={(e) => setCpCategoria(e.target.value as CategoriaContaPagar)}
                    className="w-full p-2 rounded-xl border border-slate-300 font-bold"
                  >
                    <option value="FORNECEDOR">Fornecedor</option>
                    <option value="FROTA">Frota / Combustível</option>
                    <option value="ALUGUEL">Aluguel</option>
                    <option value="ENERGIA_AGUA">Energia / Água</option>
                    <option value="FOLHA">Folha / Equipe</option>
                    <option value="MARKETING">Marketing</option>
                    <option value="OUTROS">Outros</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fornecedor / Beneficiário</label>
                  <input
                    type="text"
                    value={cpFornecedor}
                    onChange={(e) => setCpFornecedor(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={cpValor}
                    onChange={(e) => setCpValor(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vencimento *</label>
                  <input
                    type="date"
                    required
                    value={cpVencimento}
                    onChange={(e) => setCpVencimento(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Observações</label>
                <input
                  type="text"
                  value={cpObs}
                  onChange={(e) => setCpObs(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalNovaCpAberto(false)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold">
                  Cancelar
                </button>
                <button type="submit" disabled={salvandoCp} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">
                  {salvandoCp ? 'Salvando...' : 'Salvar Título'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Baixa de Fiado (Régua de Cobrança) */}
      {clienteBaixaFiado && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-emerald-700 text-white">
              <h3 className="font-bold text-sm">Receber Fiado — {clienteBaixaFiado.nome}</h3>
              <button onClick={() => setClienteBaixaFiado(null)} className="text-emerald-100 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleBaixarFiadoRegua} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex justify-between font-bold text-rose-800">
                <span>Saldo Atual:</span>
                <span>{formatarMoeda(clienteBaixaFiado.saldoDevedor || 0)}</span>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Valor Recebido (R$) *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={clienteBaixaFiado.saldoDevedor}
                  required
                  value={valorBaixaFiado}
                  onChange={(e) => setValorBaixaFiado(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300 font-mono font-black text-base"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Forma de Recebimento</label>
                <select
                  value={formaBaixaFiado}
                  onChange={(e) => setFormaBaixaFiado(e.target.value as FormaPagamento)}
                  className="w-full p-2 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="DINHEIRO">Dinheiro</option>
                  <option value="PIX">PIX</option>
                  <option value="CARTAO_DEBITO">Cartão Débito</option>
                  <option value="CARTAO_CREDITO">Cartão Crédito</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setClienteBaixaFiado(null)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold">
                  Cancelar
                </button>
                <button type="submit" disabled={baixandoFiado} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">
                  {baixandoFiado ? 'Registrando...' : 'Confirmar & Imprimir Recibo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Transferência Rápida de Caixa Sem Conferência */}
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
                ✕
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
                        🛵 {ent.nome} ({ent.veiculo})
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
                  {transferindoCaixa ? 'Transferindo...' : 'Confirmar Transferência'}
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
