import React, { useState, useRef, useEffect, useMemo } from 'react';
import { LocationPickerMap } from './LocationPickerMap';
import { CaixaBalcaoModulo } from './CaixaBalcaoModulo';
import { useModules } from '../contexts/TenantContext';
import { useIsTabActive } from '../contexts/ActiveTabContext';
import {
  BairroTaxa,
  CategoriaProduto,
  Cliente,
  Entregador,
  FormaPagamento,
  PagamentoItem,
  Pedido,
  Produto,
  TipoEntrega,
  TipoVendaItem,
  TurnoEntregador,
  Usuario,
} from '../types';
import {
  formatarMoeda,
  formatarDataHora,
  imprimirComanda,
  imprimirReciboQuitacaoFiado,
} from '../lib/thermalPrinter';
import { PixQrModal } from './PixQrModal';
import { nomeItemComCodigo, rotuloProduto } from '../lib/produto';
import {
  Search,
  UserPlus,
  Phone,
  MapPin,
  Flame,
  Droplet,
  Beer,
  Package,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Printer,
  DollarSign,
  AlertCircle,
  AlertTriangle,
  Clock,
  ArrowRight,
  Star,
  Sparkles,
  Database,
  FileSpreadsheet,
  X,
  Tag,
  Zap,
  Building2,
  Loader2,
  Users,
  Calendar,
  CalendarClock,
  Split,
  Coins,
  CreditCard,
  Pencil,
  MessageCircle,
  ShoppingCart,
  Truck,
  Send,
  Timer,
  Eye,
  EyeOff,
  Store,
  RefreshCw,
  Ban,
  QrCode,
  Link2,
  Copy,
  Check,
  Gift,
  Ticket,
  Keyboard,
  Repeat,
  Layers,
} from 'lucide-react';
import { abrirWhatsApp, gerarMensagemWhatsApp, montarUrlRastreio } from '../utils/whatsapp';
import { MainTab } from './Navbar';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';
import {
  apenasDigitos,
  consultarCep,
  consultarCnpj,
  consultarDdd,
  formatarCep,
  formatarCpfCnpj,
  formatarTelefone,
  isCepValido, buscarEnderecosPorRua, ViaCepEndereco,
  isCnpj,
  isCpf,
  validarCpf,
  validarCnpj,
  tipoDocumento,
  consultarFeriados,
} from '../services/consultaApi';
import {
  avisoCascoNaVenda,
  cargaDeItens,
  aplicarPromocao,
  dataNoFuso,
  diaSemanaNoFuso,
  diasBloqueioFiado,
  diasDividaFiado,
  empresaExibeProdutosSemEstoque,
  empresaPodeVender,
  excessoDeCapacidade,
  faixaFiado,
  fusoDaEmpresa,
  horaNoFuso,
  regrasOperacaoDaEmpresa,
  isoNoFuso,
  quantidadeComprometidaProduto,
  quantidadeVendidaNoDia,
  quantidadesTotaisPorProduto,
  recorrenciaDisponivelHoje,
  rotuloPromocao,
  textoCascoDetalhado,
  textoPedidoRecorrente,
  minutosAntecedenciaAgenda,
  motivoLimiteVenda,
  pedidoAtrasado,
  pedidoDentroDaJanela,
  PERCENTUAL_AVISO_COTA,
  somarCarga,
  textoSaldoCasco,
  TTL_RESERVA_CARRINHO_MS,
  unificarSaldoCasco,
  valorFiadoDePagamentos,
} from '../lib/operacaoRegras';
import { gerarUrlQrCodePix } from '../lib/pixPayload';

const PDV_SESSION_KEY = 'movedelivery_pdv_session_id';

function obterOuCriarSessaoPdv(): string {
  if (typeof window === 'undefined') return `pdv_${Date.now()}`;
  const existente = localStorage.getItem(PDV_SESSION_KEY);
  if (existente) return existente;
  const nova = `pdv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  localStorage.setItem(PDV_SESSION_KEY, nova);
  return nova;
}

interface Props {
  clientes: Cliente[];
  produtos: Produto[];
  bairros: BairroTaxa[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onPedidoCriado: (novoPedido: Pedido, imprimirImediato?: boolean) => void;
  onNovoCliente: (cliente: Cliente) => void;
  onSalvarCliente?: (cliente: Cliente) => Promise<void> | void;
  onProdutosAtualizados?: () => void;
  pedidos?: Pedido[];
  entregadores?: Entregador[];
  turnos?: TurnoEntregador[];
  onDespacharPedidos?: (pedidosIds: string[], entregadorId: string, imprimir?: boolean) => Promise<void>;
  onVisualizarComanda?: (pedido: Pedido) => void;
  onPedidoAtualizado?: () => void;
  onAbrirTurnoModal?: () => void;
}

interface ItemCarrinho {
  produto: Produto;
  tipoVenda: TipoVendaItem;
  quantidade: number;
}

export const PdvModulo: React.FC<Props> = ({
  clientes,
  produtos,
  bairros,
  usuarioLogado,
  activeTab = 'pdv',
  setActiveTab = (_tab?: MainTab) => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onPedidoCriado,
  onNovoCliente,
  onSalvarCliente,
  onProdutosAtualizados,
  pedidos = [],
  entregadores = [],
  turnos = [],
  onDespacharPedidos,
  onVisualizarComanda,
  onPedidoAtualizado,
  onAbrirTurnoModal,
}) => {
  const { hasModule, empresa, quotas } = useModules();
  const isTabActive = useIsTabActive();
  const temDelivery = hasModule('delivery_rotas');
  const temVasilhames = hasModule('vasilhames');
  const temFrota = hasModule('frota_jornadas');
  const temProducao = hasModule('producao');
  const temImportadorErp = hasModule('importador_erp');
  const temFinanceiro = hasModule('acerto_financeiro');
  const regrasOp = useMemo(() => regrasOperacaoDaEmpresa(empresa), [empresa]);
  const exibirSemEstoque = empresaExibeProdutosSemEstoque(empresa);
  const [caixaBalcaoAberto, setCaixaBalcaoAberto] = useState<boolean | null>(null);
  const [modalCaixaBalcaoAberto, setModalCaixaBalcaoAberto] = useState(false);
  const podeOperarCaixaBalcao =
    temFinanceiro &&
    (isSuperAdmin ||
      usuarioLogado?.perfil === 'ADMIN' ||
      Boolean(usuarioLogado?.permissoes?.operarCaixaBalcao));

  const { toast, confirmDialog, promptDialog, priorityAlert } = useFeedback();
  // Search & Client State
  const [buscaCliente, setBuscaCliente] = useState('');
  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(null);
  const [modalNovoCliente, setModalNovoCliente] = useState(false);
  const [clienteEmEdicaoId, setClienteEmEdicaoId] = useState<string | null>(null);
  const [salvandoCliente, setSalvandoCliente] = useState(false);

  // New Client Form State
  const [novoNome, setNovoNome] = useState('');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [novoCpfCnpj, setNovoCpfCnpj] = useState('');
  const [novoCep, setNovoCep] = useState('');
  const [novoEndereco, setNovoEndereco] = useState('');
  const [bairrosExtras, setBairrosExtras] = useState<BairroTaxa[]>([]);
  const [sugestoesEndereco, setSugestoesEndereco] = useState<ViaCepEndereco[]>([]);
  const [buscandoSugestoes, setBuscandoSugestoes] = useState(false);
  const [mostrarSugestoes, setMostrarSugestoes] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [novoNumero, setNovoNumero] = useState('');
  const [novoComplemento, setNovoComplemento] = useState('');
  const [novoBairroId, setNovoBairroId] = useState(bairros[0]?.id || 'b1');
  const [novoCidade, setNovoCidade] = useState('São Paulo');
  const [novoEstado, setNovoEstado] = useState('SP');
  const [novoLat, setNovoLat] = useState<number>(-23.55052);
  const [novoLng, setNovoLng] = useState<number>(-46.633308);
  const [novaReferencia, setNovaReferencia] = useState('');
  const [consultandoCnpj, setConsultandoCnpj] = useState(false);
  const [consultandoCep, setConsultandoCep] = useState(false);
  const [statusCnpjInfo, setStatusCnpjInfo] = useState<string | null>(null);
  const [erroCnpjInfo, setErroCnpjInfo] = useState<string | null>(null);
  const [erroCepInfo, setErroCepInfo] = useState<string | null>(null);
  const [statusCepInfo, setStatusCepInfo] = useState<string | null>(null);
  const [infoDddPdv, setInfoDddPdv] = useState<string | null>(null);

  const handleConsultarDddClientePdv = async (ddd: string) => {
    if (ddd.length !== 2) return;
    try {
      const res = await consultarDdd(ddd);
      if (res && res.state) {
        setInfoDddPdv(
          empresa?.estado && res.state && res.state.toUpperCase() !== empresa.estado.toUpperCase()
            ? `DDD ${ddd} é de ${res.state}, diferente da UF da empresa (${empresa.estado}).`
            : `DDD ${ddd}: ${res.state}`
        );
        if (!novoEstado || novoEstado === 'SP') setNovoEstado(res.state);
        if (res.cities && res.cities.length === 1 && (!novoCidade || novoCidade === 'São Paulo')) {
          setNovoCidade(res.cities[0]);
        }
      }
    } catch {
      // Silencioso se DDD ainda incompleto
    }
  };

  // Catalog, Search & ERP Modal State
  const [buscaProduto, setBuscaProduto] = useState('');
  const [modalProdutosAberto, setModalProdutosAberto] = useState(false);
  const [produtoDestacadoId, setProdutoDestacadoId] = useState<string | null>(null);
  const [qtdInclusao, setQtdInclusao] = useState('1');
  const [tipoInclusao, setTipoInclusao] = useState<TipoVendaItem>('RECARGA');
  const [abaClientePdv, setAbaClientePdv] = useState<'cadastro' | 'endereco'>('cadastro');
  const [abaRecorrencia, setAbaRecorrencia] = useState<'hoje' | 'recompra'>('hoje');
  const [categoriaAtiva, setCategoriaAtiva] = useState<CategoriaProduto | 'TODOS' | 'MAIS_UTILIZADOS'>('TODOS');
  const [filtroEstoqueLoja, setFiltroEstoqueLoja] = useState<'TODOS' | 'COM_ESTOQUE' | 'SEM_ESTOQUE' | 'BAIXO'>('TODOS');
  const [filtroTipoLoja, setFiltroTipoLoja] = useState<'TODOS' | 'REVENDA' | 'PRODUTO_FINAL' | 'INSUMO'>('TODOS');
  const [ordenacaoLoja, setOrdenacaoLoja] = useState<'NOME' | 'PRECO_ASC' | 'PRECO_DESC' | 'ESTOQUE'>('NOME');
  const [modalImportarErp, setModalImportarErp] = useState(false);
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([]);
  const [pdvSessionId] = useState(() => obterOuCriarSessaoPdv());
  const [comprometidoExterno, setComprometidoExterno] = useState<
    Record<string, { comprometido: number; fisico: number; disponivel: number }>
  >({});
  const [reservasOutrasCaixas, setReservasOutrasCaixas] = useState(0);
  const [reservaExpiraEm, setReservaExpiraEm] = useState<string | null>(null);
  const reservaSyncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reservaHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Pagamentos (Único ou Múltiplo)
  const [modoMultiploPagamento, setModoMultiploPagamento] = useState(false);
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('DINHEIRO');
  const [pagamentosMultiplos, setPagamentosMultiplos] = useState<PagamentoItem[]>([
    { id: 'pg_1', forma: 'DINHEIRO', valor: 0, trocoPara: undefined },
  ]);
  const [taxaEntrega, setTaxaEntrega] = useState<string>('0');
  const [trocoPara, setTrocoPara] = useState<string>('');
  const [desconto, setDesconto] = useState<string>('0');
  const [observacoes, setObservacoes] = useState('');

  // PDV Turbo: Tabela de preço, Cupom, Cashback, PIX e Central de Recorrências
  const [tabelaPreco, setTabelaPreco] = useState<'DELIVERY' | 'BALCAO' | 'ATACADO'>('DELIVERY');
  const [usarCashback, setUsarCashback] = useState(false);
  const [cupomCodigoInput, setCupomCodigoInput] = useState('');
  const [validandoCupom, setValidandoCupom] = useState(false);
  const [cupomAplicado, setCupomAplicado] = useState<{
    codigo: string;
    desconto: number;
    tipo: string;
    valor: number;
  } | null>(null);

  const [modalPixAberto, setModalPixAberto] = useState(false);
  const [gerandoPix, setGerandoPix] = useState(false);
  const [confirmandoPix, setConfirmandoPix] = useState(false);
  const [copiadoPix, setCopiadoPix] = useState(false);
  const [pixGerado, setPixGerado] = useState<{
    pedidoId?: string;
    pedidoCodigo?: string;
    txid: string;
    copiaCola: string;
    valor: number;
    status: 'PENDENTE' | 'PAGO';
    nomeRecebedor?: string;
  } | null>(null);

  const [modalRecorrenciasAberto, setModalRecorrenciasAberto] = useState(false);
  const [carregandoRecorrencias, setCarregandoRecorrencias] = useState(false);
  const [recorrenciasHoje, setRecorrenciasHoje] = useState<any[]>([]);
  const [alertasRecompra, setAlertasRecompra] = useState<any[]>([]);
  const [gerandoLoteRec, setGerandoLoteRec] = useState(false);

  // Agendamento de Entrega (Imediata vs Agendada)
  const [tipoEntrega, setTipoEntrega] = useState<TipoEntrega>(() =>
    !temDelivery || regrasOp.modalidadePadraoPdv === 'BALCAO' ? 'RETIRADA_BALCAO' : 'IMEDIATA'
  );
  const [dataEntregaAgendada, setDataEntregaAgendada] = useState<string>(() => {
    const hoje = new Date();
    return hoje.toISOString().split('T')[0];
  });
  const [avisoFeriado, setAvisoFeriado] = useState<string | null>(null);
  const [horaEntregaAgendada, setHoraEntregaAgendada] = useState<string>(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() + 60);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(Math.ceil(d.getMinutes() / 15) * 15 % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  });

  const [salvando, setSalvando] = useState(false);
  const [sucessoFeedback, setSucessoFeedback] = useState<string | null>(null);
  const [ultimoPedidoCriado, setUltimoPedidoCriado] = useState<Pedido | null>(null);
  const [pedidoParaPix, setPedidoParaPix] = useState<Pedido | null>(null);
  const [modalCascoPdv, setModalCascoPdv] = useState(false);
  const [tipoCascoPdv, setTipoCascoPdv] = useState<'P13' | 'P20L' | 'P45'>('P13');
  const [qtdCascoPdv, setQtdCascoPdv] = useState<string>('1');
  const [baixandoCascoPdv, setBaixandoCascoPdv] = useState(false);
  const [imprimirAoGravar, setImprimirAoGravar] = useState(() => {
    try {
      const salvo = localStorage.getItem('pdv-imprimir');
      if (salvo !== null) return salvo === '1';
    } catch {}
    return regrasOp.impressaoAutomaticaPdv;
  });

  useEffect(() => {
    if (!temFinanceiro) {
      setCaixaBalcaoAberto(null);
      return;
    }
    let ativo = true;
    fetch('/api/caixa-balcao/atual')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (ativo && data) setCaixaBalcaoAberto(Boolean(data.caixa));
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [temFinanceiro]);

  const kanbanAtivo = temDelivery;
  const [pedidosSelecionadosKanban, setPedidosSelecionadosKanban] = useState<string[]>([]);
  const [entregadorDestinoKanban, setEntregadorDestinoKanban] = useState<string>(() => entregadores[0]?.id || '');
  const [despachandoKanban, setDespachandoKanban] = useState(false);

  // Garantir retirada no balcão se módulo delivery estiver desativado
  useEffect(() => {
    if (!temDelivery && tipoEntrega !== 'RETIRADA_BALCAO') {
      setTipoEntrega('RETIRADA_BALCAO');
      setTaxaEntrega('0');
    }
  }, [temDelivery, tipoEntrega]);

  useEffect(() => {
    if (tipoEntrega !== 'AGENDADA' || !dataEntregaAgendada) {
      setAvisoFeriado(null);
      return;
    }
    let ativo = true;
    const ano = dataEntregaAgendada.slice(0, 4);
    consultarFeriados(ano)
      .then((lista) => {
        if (!ativo) return;
        const feriado = lista.find((item) => item.date === dataEntregaAgendada);
        setAvisoFeriado(feriado ? `${feriado.name} é feriado nacional. A entrega segue, se a loja for abrir.` : null);
      })
      .catch(() => {
        if (ativo) setAvisoFeriado(null);
      });
    return () => {
      ativo = false;
    };
  }, [tipoEntrega, dataEntregaAgendada]);

  // Quando frota_jornadas está ativo, exige turno aberto; caso contrário permite escolher qualquer entregador.
  const entregadoresComTurnoAberto = useMemo(() => {
    if (!temFrota) return entregadores;
    return entregadores.filter((e) => {
      if (e.turnoAtivoId) return true;
      if (turnos && turnos.some((t) => t.entregadorId === e.id && t.status === 'EM_ANDAMENTO')) return true;
      return false;
    });
  }, [entregadores, turnos, temFrota]);

  // Sincronizar entregador destino padrão com entregadores de turno aberto
  useEffect(() => {
    if (
      (!entregadorDestinoKanban || !entregadoresComTurnoAberto.some((e) => e.id === entregadorDestinoKanban)) &&
      entregadoresComTurnoAberto.length > 0
    ) {
      setEntregadorDestinoKanban(entregadoresComTurnoAberto[0].id);
    } else if (entregadoresComTurnoAberto.length === 0) {
      setEntregadorDestinoKanban('');
    }
  }, [entregadoresComTurnoAberto, entregadorDestinoKanban]);

  // Pedidos por status para o Kanban integrado
  const pedidosPendentes = pedidos.filter((p) => p.status === 'PENDENTE');
  const pedidosEmRota = pedidos.filter((p) => p.status === 'EM_ROTA');
  const pedidosDevolvidos = pedidos.filter(
    (p) => p.status === 'DEVOLVIDO_CORRECAO' || p.devolvidoParaCorrecao
  );
  const entregadoresAtivos = entregadoresComTurnoAberto;

  // Últimos 3 pedidos válidos do cliente selecionado (para painel contextual / Repetir 1 clique)
  const ultimosPedidosCliente = useMemo(() => {
    if (!clienteSelecionado) return [];
    return pedidos
      .filter((p) => p.clienteId === clienteSelecionado.id && p.status !== 'CANCELADO')
      .slice(0, 3);
  }, [pedidos, clienteSelecionado]);
  const ultimoPedidoDoCliente = ultimosPedidosCliente[0];

  const carregarCentralRecorrencias = async (silencioso = false) => {
    if (!silencioso) setCarregandoRecorrencias(true);
    try {
      const res = await fetch('/api/recorrencias/hoje');
      if (res.ok) {
        const data = await res.json();
        setRecorrenciasHoje(Array.isArray(data.recorrencias) ? data.recorrencias : []);
        setAlertasRecompra(Array.isArray(data.alertasRecompra) ? data.alertasRecompra : []);
      }
    } catch {
      // Silencioso em modo offline
    } finally {
      if (!silencioso) setCarregandoRecorrencias(false);
    }
  };

  useEffect(() => {
    carregarCentralRecorrencias(true);
  }, [pedidos.length, clientes.length]);

  const handleGerarLoteRecorrencias = async (clienteIds?: string[]) => {
    setGerandoLoteRec(true);
    try {
      const res = await fetch('/api/recorrencias/gerar-lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          clienteIds && clienteIds.length > 0
            ? { clienteIds }
            : { gerarTodasDeHoje: true }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao gerar pedidos recorrentes.');
      toast.sucesso(`${data.geradosCount || 0} pedido(s) recorrente(s) gerado(s) com sucesso!`);
      if (Array.isArray(data.erros) && data.erros.length > 0) {
        toast.aviso(`${data.erros.length} recorrência(s) não gerada(s): ${data.erros[0].erro}`);
      }
      onPedidoAtualizado?.();
      await carregarCentralRecorrencias(false);
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao gerar recorrências.');
    } finally {
      setGerandoLoteRec(false);
    }
  };

  // Estados auxiliares Balcão / Fiado / Devolução
  const [modalReceberFiadoPdv, setModalReceberFiadoPdv] = useState(false);
  const [valorFiadoPdv, setValorFiadoPdv] = useState('');
  const [formaFiadoPdv, setFormaFiadoPdv] = useState<FormaPagamento>('DINHEIRO');
  const [imprimirReciboFiadoPdv, setImprimirReciboFiadoPdv] = useState(true);
  const [recebendoFiadoPdv, setRecebendoFiadoPdv] = useState(false);
  const [processandoDevolvidoId, setProcessandoDevolvidoId] = useState<string | null>(null);

  const handleSelecionarClienteBalcao = async () => {
    const existente = clientes.find((c) =>
      /consumidor\s+balc[aã]o|cliente\s+balc[aã]o/i.test(c.nome)
    );
    if (existente) {
      setClienteSelecionado(existente);
      setBuscaCliente(existente.nome);
      setTipoEntrega('RETIRADA_BALCAO');
      setTaxaEntrega('0');
      return;
    }

    const bairroPadrao = bairros[0];
    const novoBalcao: Cliente = {
      id: `c_balcao_${Date.now()}`,
      nome: 'Consumidor Balcão',
      telefone: '(00) 00000-0000',
      endereco: 'Retirada no Balcão',
      numero: 'S/N',
      bairroId: bairroPadrao?.id || 'b1',
      bairroNome: bairroPadrao?.nome || 'Balcão',
      lat: -23.55052,
      lng: -46.633308,
      saldoDevedor: 0,
      totalPedidos: 0,
      vasilhamesPendentes: { P13: 0, P20L: 0 },
    };

    try {
      if (onSalvarCliente) {
        await onSalvarCliente(novoBalcao);
      } else {
        onNovoCliente(novoBalcao);
      }
      setClienteSelecionado(novoBalcao);
      setBuscaCliente(novoBalcao.nome);
      setTipoEntrega('RETIRADA_BALCAO');
      setTaxaEntrega('0');
    } catch (err: any) {
      toast.erro('Não foi possível selecionar o cliente balcão: ' + (err?.message || 'Erro'));
    }
  };

  const handleRepetirUltimoPedido = (pedidoAlvo: Pedido | undefined = ultimoPedidoDoCliente) => {
    if (!pedidoAlvo) return;
    const novosItens: ItemCarrinho[] = [];
    pedidoAlvo.itens.forEach((it) => {
      const prod = produtos.find((p) => p.id === it.produtoId);
      if (prod) {
        novosItens.push({
          produto: prod,
          tipoVenda: it.tipoVenda || 'RECARGA',
          quantidade: it.quantidade,
        });
      }
    });
    if (novosItens.length === 0) {
      toast.aviso('Os produtos desse pedido não estão mais disponíveis no catálogo.');
      return;
    }
    setCarrinho(novosItens);
    if (pedidoAlvo.formaPagamentoPrevista) {
      setFormaPagamento(pedidoAlvo.formaPagamentoPrevista);
    }
    if (pedidoAlvo.trocoPara) {
      setTrocoPara(String(pedidoAlvo.trocoPara));
    }
    if (pedidoAlvo.tipoEntrega === 'AGENDADA' && pedidoAlvo.dataHoraEntregaAgendada) {
      const fuso = fusoDaEmpresa(empresa);
      const amanha = new Date();
      amanha.setDate(amanha.getDate() + 1);
      setTipoEntrega('AGENDADA');
      setDataEntregaAgendada(dataNoFuso(amanha, fuso));
      setHoraEntregaAgendada(horaNoFuso(pedidoAlvo.dataHoraEntregaAgendada, fuso));
    }
    setSucessoFeedback(
      `Itens do pedido ${pedidoAlvo.codigo} carregados no carrinho!`
    );
    setTimeout(() => setSucessoFeedback(null), 4000);
  };

  const aplicarItensNoCarrinho = (
    itens: Array<{ produtoId: string; tipoVenda?: string; quantidade: number }>,
    forma?: string,
    troco?: number
  ) => {
    const novosItens: ItemCarrinho[] = [];
    itens.forEach((it) => {
      const prod = produtos.find((p) => p.id === it.produtoId);
      if (prod) {
        novosItens.push({
          produto: prod,
          tipoVenda: (it.tipoVenda as TipoVendaItem) || 'RECARGA',
          quantidade: it.quantidade,
        });
      }
    });
    if (novosItens.length === 0) {
      toast.aviso('Os produtos desse pedido não estão mais no catálogo.');
      return false;
    }
    setCarrinho(novosItens);
    if (forma) setFormaPagamento(forma as FormaPagamento);
    if (troco) setTrocoPara(String(troco));
    return true;
  };

  const handleFixarRecorrencia = async () => {
    if (!clienteSelecionado || !ultimoPedidoDoCliente || !onSalvarCliente) return;
    const fuso = fusoDaEmpresa(empresa);
    const baseIso =
      ultimoPedidoDoCliente.tipoEntrega === 'AGENDADA' && ultimoPedidoDoCliente.dataHoraEntregaAgendada
        ? ultimoPedidoDoCliente.dataHoraEntregaAgendada
        : ultimoPedidoDoCliente.criadoEm;
    const recorrencia = {
      ativo: true,
      diaSemana: diaSemanaNoFuso(new Date(baseIso), fuso),
      hora: horaNoFuso(baseIso, fuso),
      itens: ultimoPedidoDoCliente.itens.map((it) => ({
        produtoId: it.produtoId,
        tipoVenda: it.tipoVenda,
        quantidade: it.quantidade,
      })),
      formaPagamento: ultimoPedidoDoCliente.formaPagamentoPrevista,
      trocoPara: ultimoPedidoDoCliente.trocoPara,
    };
    const atualizado = { ...clienteSelecionado, pedidoRecorrente: recorrencia };
    setClienteSelecionado(atualizado);
    try {
      await onSalvarCliente(atualizado);
      toast.sucesso(`Pedido fixado: ${textoPedidoRecorrente(recorrencia)}.`);
    } catch (err: any) {
      toast.erro(err?.message || 'Não foi possível fixar a recorrência.');
    }
  };

  const handleCarregarRecorrencia = () => {
    const rec = clienteSelecionado?.pedidoRecorrente;
    if (!clienteSelecionado || !rec?.ativo) return;
    const ok = aplicarItensNoCarrinho(rec.itens, rec.formaPagamento, rec.trocoPara);
    if (!ok) return;
    const fuso = fusoDaEmpresa(empresa);
    setTipoEntrega('AGENDADA');
    setDataEntregaAgendada(dataNoFuso(new Date(), fuso));
    setHoraEntregaAgendada(rec.hora);
    toast.sucesso(`${textoPedidoRecorrente(rec)} carregado no carrinho.`);
  };

  const handleCorrigirReenviarPedido = async (pedido: Pedido) => {
    const notaCorrecao = await promptDialog({
      titulo: `Corrigir e Reenviar Pedido ${pedido.codigo}`,
      mensagem: `Informe a observação de correção para reenviar o pedido ${pedido.codigo} à fila (PENDENTE):`,
      valorInicial: pedido.observacoes || '',
      placeholder: 'Ex: Endereço ajustado para nº 140...',
      textoConfirmar: 'Corrigir e Reenviar',
      obrigatorio: false,
    });
    if (notaCorrecao === null) return;
    setProcessandoDevolvidoId(pedido.id);
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/corrigir-reenviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          observacoes: notaCorrecao,
          corrigidoPorNome: usuarioLogado?.nome || 'Atendente PDV',
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao reenviar pedido corrigido');
      }
      setSucessoFeedback(`Pedido ${pedido.codigo} corrigido e devolvido à fila PENDENTE!`);
      onPedidoAtualizado?.();
      setTimeout(() => setSucessoFeedback(null), 5000);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Corrigir Pedido',
        mensagem: err?.message || 'Erro ao corrigir pedido',
        nivel: 'critico',
      });
    } finally {
      setProcessandoDevolvidoId(null);
    }
  };

  const handleCancelarPedidoDevolvido = async (pedido: Pedido) => {
    const confirmado = await confirmDialog({
      titulo: `Cancelar Pedido ${pedido.codigo}?`,
      mensagem: `Deseja cancelar definitivamente o pedido ${pedido.codigo} de ${pedido.cliente?.nome}?`,
      textoConfirmar: 'Sim, Cancelar Pedido',
      variante: 'perigo',
    });
    if (!confirmado) {
      return;
    }
    setProcessandoDevolvidoId(pedido.id);
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          motivo: 'Cancelado no PDV após devolução do entregador',
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao cancelar pedido');
      }
      setSucessoFeedback(`Pedido ${pedido.codigo} cancelado.`);
      onPedidoAtualizado?.();
      setTimeout(() => setSucessoFeedback(null), 5000);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Cancelar Pedido',
        mensagem: err?.message || 'Erro ao cancelar pedido',
        nivel: 'critico',
      });
    } finally {
      setProcessandoDevolvidoId(null);
    }
  };

  const handleConfirmarFiadoPdv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteSelecionado) return;
    const valorNum = Number(String(valorFiadoPdv).replace(',', '.'));
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      toast.aviso('Informe um valor válido maior que zero.');
      return;
    }
    setRecebendoFiadoPdv(true);
    try {
      const res = await fetch(`/api/clientes/${clienteSelecionado.id}/liquidar-fiado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valorPago: valorNum,
          formaPagamento: formaFiadoPdv,
          usuarioResponsavel: usuarioLogado?.nome || 'Atendente Balcão',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await priorityAlert({
          titulo: 'Erro ao Baixar Fiado',
          mensagem: data.error || 'Erro ao baixar fiado do cliente.',
          nivel: 'critico',
        });
        return;
      }
      const snapshotRecibo = {
        clienteNome: clienteSelecionado.nome,
        telefone: clienteSelecionado.telefone,
        valorPago: Number(data.valorAbatido),
        formaPagamento: formaFiadoPdv,
        saldoAnterior: Number(data.saldoAnterior),
        saldoAtual: Number(data.saldoAtual),
        operador: usuarioLogado?.nome || 'Atendente Balcão',
      };
      setClienteSelecionado((prev) => (prev ? { ...prev, saldoDevedor: data.saldoAtual } : null));
      setModalReceberFiadoPdv(false);
      setValorFiadoPdv('');
      setSucessoFeedback(
        `Recebido ${formatarMoeda(data.valorAbatido)} (${formaFiadoPdv.replace('_', ' ')}) de fiado! Saldo restante: ${formatarMoeda(data.saldoAtual)}.`
      );
      onPedidoAtualizado?.();
      if (imprimirReciboFiadoPdv) {
        imprimirReciboQuitacaoFiado(snapshotRecibo);
      }
      setTimeout(() => setSucessoFeedback(null), 5000);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro de Conexão ao Baixar Fiado',
        mensagem: err?.message || 'Erro de conexão ao baixar fiado.',
        nivel: 'critico',
      });
    } finally {
      setRecebendoFiadoPdv(false);
    }
  };

  const handleConfirmarCascoPdv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteSelecionado) return;
    const qtd = Math.max(1, parseInt(qtdCascoPdv, 10) || 0);
    setBaixandoCascoPdv(true);
    try {
      const res = await fetch('/api/vasilhames/liquidar-pendencia-cliente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: clienteSelecionado.id,
          tipoVasilhame: tipoCascoPdv,
          quantidadeDevolvida: qtd,
          observacao: 'Recebido no PDV',
          usuarioResponsavel: usuarioLogado?.nome || 'Atendente Balcão',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao baixar vale-casco.');
      if (data.cliente) {
        setClienteSelecionado(data.cliente);
      }
      setModalCascoPdv(false);
      toast.sucesso(`${qtd}x casco ${tipoCascoPdv} recebido na loja!`);
      onPedidoAtualizado?.();
      onProdutosAtualizados?.();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao baixar vale-casco.');
    } finally {
      setBaixandoCascoPdv(false);
    }
  };

  // Cálculo Dinâmico da Estimativa de Tempo de Entrega com base nas entregas pendentes
  const calcularPrevisaoEntrega = () => {
    const qtdPendentes = pedidosPendentes.length;
    if (qtdPendentes === 0) {
      return { min: 15, max: 25, status: 'LIVRE', label: 'Fila Livre • Despacho Imediato' };
    }
    if (qtdPendentes <= 3) {
      return { min: 25, max: 35, status: 'NORMAL', label: 'Fluxo Normal' };
    }
    if (qtdPendentes <= 6) {
      return { min: 35, max: 50, status: 'MODERADO', label: 'Fluxo Moderado' };
    }
    return { min: 50, max: 75, status: 'ALTO', label: 'Fila Alta (Sugerir Agendamento)' };
  };

  const previsao = calcularPrevisaoEntrega();

  const handleAplicarPrevisaoObservacao = () => {
    const textoPrevisao = `PREVISÃO ENTREGA: ~${previsao.min}-${previsao.max} MIN`;
    if (observacoes.includes(textoPrevisao)) return;
    setObservacoes((prev) => (prev ? `${prev} | ${textoPrevisao}` : textoPrevisao));
  };

  const toggleSelecionarPedidoKanban = (id: string) => {
    setPedidosSelecionadosKanban((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDespacharKanban = async (imprimir: boolean) => {
    if (!onDespacharPedidos || pedidosSelecionadosKanban.length === 0 || !entregadorDestinoKanban) return;
    const antecedencia = minutosAntecedenciaAgenda(empresa);
    const escolhidos = pedidos.filter((p) => pedidosSelecionadosKanban.includes(p.id));
    const fora = escolhidos.find((p) => !pedidoDentroDaJanela(p, Date.now(), antecedencia));
    if (fora) {
      toast.aviso(`Pedido ${fora.codigo} ainda está fora da janela de despacho (${antecedencia} min antes do horário).`);
      return;
    }
    const entregador = entregadores.find((e) => e.id === entregadorDestinoKanban);
    if (entregador) {
      const aberta = pedidos
        .filter((p) => p.entregadorId === entregador.id && p.status === 'EM_ROTA')
        .reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), { P13: 0, P20L: 0, P45: 0 });
      const aviso = excessoDeCapacidade(
        escolhidos.reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), aberta),
        entregador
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
        });
        if (!seguir) return;
      }
    }
    try {
      setDespachandoKanban(true);
      await onDespacharPedidos(pedidosSelecionadosKanban, entregadorDestinoKanban, imprimir);
      setPedidosSelecionadosKanban([]);
      if (onProdutosAtualizados) onProdutosAtualizados();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Despachar',
        mensagem: err.message,
        nivel: 'critico',
      });
    } finally {
      setDespachandoKanban(false);
    }
  };

  // Client Search Filter
  const clientesFiltrados = useMemo(() => {
    if (!buscaCliente.trim()) return [];
    const query = buscaCliente.toLowerCase().replace(/\D/g, '');
    const queryTexto = buscaCliente.toLowerCase();
    return clientes.filter((c) => {
      const telNumeros = c.telefone.replace(/\D/g, '');
      return (
        (query && telNumeros.includes(query)) ||
        c.nome.toLowerCase().includes(queryTexto) ||
        c.endereco.toLowerCase().includes(queryTexto) ||
        c.bairroNome.toLowerCase().includes(queryTexto)
      );
    });
  }, [clientes, buscaCliente]);

  // Toggle favorite / most used status
  const handleToggleFavorito = async (e: React.MouseEvent, prodId: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/produtos/${prodId}/toggle-favorito`, {
        method: 'PUT',
      });
      if (res.ok && onProdutosAtualizados) {
        onProdutosAtualizados();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const carregarComprometimentos = async () => {
    try {
      const res = await fetch(
        `/api/estoque/comprometimentos?sessionId=${encodeURIComponent(pdvSessionId)}`
      );
      if (!res.ok) return null;
      const data = await res.json();
      const mapa: Record<string, { comprometido: number; fisico: number; disponivel: number }> = {};
      for (const [id, info] of Object.entries(data.porProduto || {})) {
        const row = info as { comprometido: number; fisico: number; disponivel: number };
        mapa[id] = {
          comprometido: Number(row.comprometido) || 0,
          fisico: Number(row.fisico) || 0,
          disponivel: Number(row.disponivel) || 0,
        };
      }
      setComprometidoExterno(mapa);
      setReservasOutrasCaixas(Number(data.reservasAtivas) || 0);
      return mapa;
    } catch {
      // silencioso — cai no cálculo local por pedidos
      return null;
    }
  };

  const sincronizarReservaCarrinho = async (itensCarrinho: ItemCarrinho[]) => {
    try {
      const res = await fetch('/api/pdv/reservas-carrinho', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-pdv-session': pdvSessionId,
        },
        body: JSON.stringify({
          sessionId: pdvSessionId,
          itens: itensCarrinho.map((it) => ({
            produtoId: it.produto.id,
            quantidade: it.quantidade,
            nomeProduto: it.produto.nome,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.codigo === 'ESTOQUE_INSUFICIENTE') {
          toast.aviso(data.error || 'Não foi possível reservar o estoque do carrinho.');
          await carregarComprometimentos();
        }
        return;
      }
      setReservaExpiraEm(data.reserva?.expiresAt || null);
      await carregarComprometimentos();
    } catch {
      // rede — a validação final no POST ainda protege
    }
  };

  const liberarReservaCarrinho = async () => {
    try {
      await fetch(`/api/pdv/reservas-carrinho?sessionId=${encodeURIComponent(pdvSessionId)}`, {
        method: 'DELETE',
        headers: { 'x-pdv-session': pdvSessionId },
      });
      setReservaExpiraEm(null);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void carregarComprometimentos();
    const poll = window.setInterval(() => void carregarComprometimentos(), 20_000);
    return () => window.clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdvSessionId, empresa?.id]);

  useEffect(() => {
    if (reservaSyncTimer.current) clearTimeout(reservaSyncTimer.current);
    reservaSyncTimer.current = setTimeout(() => {
      void sincronizarReservaCarrinho(carrinho);
    }, 400);

    if (reservaHeartbeatRef.current) {
      clearInterval(reservaHeartbeatRef.current);
      reservaHeartbeatRef.current = null;
    }
    if (carrinho.length > 0) {
      reservaHeartbeatRef.current = setInterval(() => {
        void sincronizarReservaCarrinho(carrinho);
      }, Math.max(30_000, Math.floor(TTL_RESERVA_CARRINHO_MS / 2)));
    }

    return () => {
      if (reservaSyncTimer.current) clearTimeout(reservaSyncTimer.current);
      if (reservaHeartbeatRef.current) clearInterval(reservaHeartbeatRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrinho, pdvSessionId]);

  useEffect(() => {
    return () => {
      void liberarReservaCarrinho();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdvSessionId]);

  const estoqueDisponivelMap = useMemo(() => {
    const mapa = new Map<string, { disponivel: number; comprometido: number; fisico: number }>();
    for (const p of produtos) {
      const fisico = Math.max(0, Number(p.estoqueCheio) || 0);
      const externo = comprometidoExterno[p.id];
      const comprometido =
        externo?.comprometido ??
        quantidadeComprometidaProduto(p.id, {
          pedidos,
          empresaId: empresa?.id || p.empresaId || null,
        });
      mapa.set(p.id, {
        fisico: externo?.fisico ?? fisico,
        comprometido,
        disponivel: Math.max(0, (externo?.fisico ?? fisico) - comprometido),
      });
    }
    return mapa;
  }, [produtos, pedidos, empresa?.id, comprometidoExterno]);

  const obterDisponivel = (produtoId: string) =>
    estoqueDisponivelMap.get(produtoId)?.disponivel ?? 0;

  const produtosLojaBase = useMemo(() => {
    return produtos.filter((p) => {
      if (p.tipoItem === 'INSUMO_MATERIA_PRIMA') return false;
      if (!exibirSemEstoque && obterDisponivel(p.id) <= 0) return false;
      return true;
    });
  }, [produtos, exibirSemEstoque, estoqueDisponivelMap]);

  // List of top frequently used products for the quick-access bar
  const produtosMaisUtilizados = useMemo(
    () => produtosLojaBase.filter((p) => p.maisUtilizado),
    [produtosLojaBase]
  );

  // Products filtered by category, stock, type and search
  const produtosFiltrados = useMemo(() => {
    const q = buscaProduto.toLowerCase().trim();
    const filtrados = produtosLojaBase.filter((p) => {
      if (categoriaAtiva === 'MAIS_UTILIZADOS') {
        if (!p.maisUtilizado) return false;
      } else if (categoriaAtiva !== 'TODOS') {
        if (p.categoria !== categoriaAtiva) return false;
      }

      const saldo = obterDisponivel(p.id);
      const minimo = Number(p.estoqueMinimo || 5);
      if (filtroEstoqueLoja === 'COM_ESTOQUE' && saldo <= 0) return false;
      if (filtroEstoqueLoja === 'SEM_ESTOQUE' && saldo > 0) return false;
      if (filtroEstoqueLoja === 'BAIXO' && !(saldo > 0 && saldo <= minimo)) return false;

      if (filtroTipoLoja !== 'TODOS') {
        const tipo = p.tipoItem || 'REVENDA';
        if (filtroTipoLoja === 'REVENDA' && tipo !== 'REVENDA') return false;
        if (filtroTipoLoja === 'PRODUTO_FINAL' && tipo !== 'PRODUTO_FINAL') return false;
        if (filtroTipoLoja === 'INSUMO' && tipo !== 'INSUMO_MATERIA_PRIMA') return false;
      }

      if (q) {
        const matchNome = p.nome.toLowerCase().includes(q);
        const matchCodigo = p.codigo.toLowerCase().includes(q);
        const matchEan = (p.codigoBarras || '').toLowerCase().includes(q);
        const matchMarca = (p.marca || '').toLowerCase().includes(q);
        const matchUnidade = (p.unidadeMedida || '').toLowerCase().includes(q);
        const matchCategoria = p.categoria.toLowerCase().includes(q);
        return matchNome || matchCodigo || matchEan || matchMarca || matchUnidade || matchCategoria;
      }

      return true;
    });

    const ordenados = [...filtrados];
    ordenados.sort((a, b) => {
      if (ordenacaoLoja === 'PRECO_ASC') return a.precoRecarga - b.precoRecarga;
      if (ordenacaoLoja === 'PRECO_DESC') return b.precoRecarga - a.precoRecarga;
      if (ordenacaoLoja === 'ESTOQUE') return obterDisponivel(b.id) - obterDisponivel(a.id);
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
    return ordenados;
  }, [
    produtosLojaBase,
    categoriaAtiva,
    buscaProduto,
    filtroEstoqueLoja,
    filtroTipoLoja,
    ordenacaoLoja,
    estoqueDisponivelMap,
  ]);

  const hojeComercial = dataNoFuso(new Date(), fusoDaEmpresa(empresa));
  const promocoesEmpresa = empresa?.configuracoes?.promocoes;
  const limitesEmpresa = empresa?.configuracoes?.limitesVenda;
  const bloquearSemEstoque = empresa?.configuracoes?.bloquearVendaSemEstoque !== false;

  const qtdsNoCarrinho = useMemo(() => quantidadesTotaisPorProduto(carrinho), [carrinho]);

  const precoBaseLiquidoPorTabela = (produto: Produto, qtdTotalProduto: number) => {
    if (tabelaPreco === 'ATACADO' && produto.precoAtacado && produto.precoAtacado > 0) {
      const minAtacado = Math.max(1, Number(produto.qtdMinimaAtacado || 1));
      if (qtdTotalProduto >= minAtacado) {
        return produto.precoAtacado;
      }
    }
    if (tabelaPreco === 'BALCAO' && produto.precoBalcao && produto.precoBalcao > 0) {
      return produto.precoBalcao;
    }
    return produto.precoRecarga;
  };

  const precoDaLinha = (produto: Produto, tipoVenda: string, quantidade: number, qtdTotalOverride?: number) => {
    const qtdTotalProduto = qtdTotalOverride ?? Math.max(quantidade, qtdsNoCarrinho.get(produto.id) || 0);
    const liquidoBase = precoBaseLiquidoPorTabela(produto, qtdTotalProduto);
    const adicionalCasco =
      temVasilhames && tipoVenda === 'COMPLETO' && produto.permiteVendaCasco
        ? Math.max(0, produto.precoCompleto - produto.precoRecarga)
        : 0;
    const base = liquidoBase + adicionalCasco;
    return aplicarPromocao(base, produto.id, quantidade, promocoesEmpresa, hojeComercial, {
      precoLiquido: liquidoBase,
      quantidadeTotalProduto: qtdTotalProduto,
    });
  };

  const bloqueioDeLimite = (produto: Produto, quantidadePedido: number) => {
    const noDia = quantidadeVendidaNoDia(pedidos, clienteSelecionado?.id, produto.id, fusoDaEmpresa(empresa));
    return motivoLimiteVenda({
      limites: limitesEmpresa,
      produtoId: produto.id,
      quantidadePedido,
      quantidadeNoDia: noDia,
      clienteId: clienteSelecionado?.id,
    });
  };

  // Totais do Carrinho
  const subtotal = useMemo(() => {
    return Number(
      carrinho
        .reduce((acc, item) => {
          return acc + precoDaLinha(item.produto, item.tipoVenda, item.quantidade).preco * item.quantidade;
        }, 0)
        .toFixed(2)
    );
  }, [carrinho, temVasilhames, promocoesEmpresa, hojeComercial, tabelaPreco, qtdsNoCarrinho]);

  const valorTaxaEntrega =
    tipoEntrega === 'RETIRADA_BALCAO'
      ? 0
      : Math.max(0, parseFloat(String(taxaEntrega).replace(',', '.')) || 0);
  const valorDescontoManual = Math.max(0, parseFloat(String(desconto).replace(',', '.')) || 0);
  const valorDescontoCupom = useMemo(() => {
    if (!cupomAplicado) return 0;
    if (cupomAplicado.tipo === 'PERCENTUAL') {
      return Number(((subtotal * Math.min(100, cupomAplicado.valor)) / 100).toFixed(2));
    }
    return Math.min(subtotal, Math.max(0, Number(cupomAplicado.desconto || cupomAplicado.valor || 0)));
  }, [cupomAplicado, subtotal]);
  const baseAposDescontos = Math.max(0, subtotal + (clienteSelecionado ? valorTaxaEntrega : 0) - valorDescontoManual - valorDescontoCupom);
  const saldoCashbackCliente = Math.max(0, Number(clienteSelecionado?.saldoCashback || 0));
  const valorCashbackUsado =
    usarCashback && saldoCashbackCliente > 0
      ? Number(Math.min(saldoCashbackCliente, baseAposDescontos).toFixed(2))
      : 0;
  const valorDesconto = Number((valorDescontoManual + valorDescontoCupom + valorCashbackUsado).toFixed(2));
  const total = Math.max(0, Number((subtotal + (clienteSelecionado ? valorTaxaEntrega : 0) - valorDesconto).toFixed(2)));

  const handleAplicarCupom = async () => {
    const cod = cupomCodigoInput.trim().toUpperCase();
    if (!cod) {
      toast.aviso('Digite o código do cupom.');
      return;
    }
    setValidandoCupom(true);
    try {
      const res = await fetch('/api/cupons/validar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: cod, subtotal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valido) {
        toast.aviso(data.error || 'Cupom inválido.');
        return;
      }
      setCupomAplicado({
        codigo: data.cupom.codigo,
        desconto: Number(data.desconto || 0),
        tipo: data.cupom.tipo,
        valor: Number(data.cupom.valor || 0),
      });
      toast.sucesso(`Cupom ${data.cupom.codigo} aplicado (-${formatarMoeda(Number(data.desconto || 0))})!`);
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao validar cupom.');
    } finally {
      setValidandoCupom(false);
    }
  };

  const handleAbrirPixModal = async (pedidoAlvo: Pedido) => {
    setGerandoPix(true);
    try {
      const res = await fetch('/api/pix/gerar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedidoId: pedidoAlvo.id, valor: pedidoAlvo.total }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível gerar o PIX.');
      }
      setPixGerado({
        pedidoId: pedidoAlvo.id,
        pedidoCodigo: pedidoAlvo.codigo,
        txid: data.txid,
        copiaCola: data.copiaCola,
        valor: Number(data.valor || pedidoAlvo.total),
        status: data.status || 'PENDENTE',
        nomeRecebedor: data.nomeRecebedor,
      });
      setCopiadoPix(false);
      setModalPixAberto(true);
    } catch (err: any) {
      toast.aviso(err?.message || 'Chave PIX não configurada.');
    } finally {
      setGerandoPix(false);
    }
  };

  const handleConfirmarPixPago = async () => {
    if (!pixGerado?.pedidoId) return;
    setConfirmandoPix(true);
    try {
      const res = await fetch(`/api/pedidos/${pixGerado.pedidoId}/confirmar-pix`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao confirmar PIX.');
      setPixGerado((prev) => (prev ? { ...prev, status: 'PAGO' } : null));
      toast.sucesso(`PIX do pedido ${pixGerado.pedidoCodigo || ''} confirmado como PAGO!`);
      onPedidoAtualizado?.();
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao confirmar PIX.');
    } finally {
      setConfirmandoPix(false);
    }
  };

  // Multi-Payment Helpers
  const somaPagamentosMultiplos = pagamentosMultiplos.reduce(
    (acc, p) => acc + (Number(p.valor) || 0),
    0
  );
  const diferencaPagamento = total - somaPagamentosMultiplos;

  const handleAddFormaPagamento = (formaPadrao: FormaPagamento = 'PIX') => {
    const valorSugerido = Math.max(0, parseFloat(diferencaPagamento.toFixed(2)));
    setPagamentosMultiplos((prev) => [
      ...prev,
      {
        id: `pg_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        forma: formaPadrao,
        valor: valorSugerido,
        trocoPara: undefined,
      },
    ]);
  };

  const handleRemoverFormaPagamento = (index: number) => {
    if (pagamentosMultiplos.length <= 1) return;
    setPagamentosMultiplos((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAlterarPagamentoItem = (
    index: number,
    campo: keyof PagamentoItem,
    valor: any
  ) => {
    setPagamentosMultiplos((prev) => {
      const clone = [...prev];
      clone[index] = { ...clone[index], [campo]: valor };
      return clone;
    });
  };

  const handlePreencherRestante = (index: number) => {
    const outrosSoma = pagamentosMultiplos.reduce(
      (acc, p, i) => (i === index ? acc : acc + (Number(p.valor) || 0)),
      0
    );
    const restante = Math.max(0, total - outrosSoma);
    handleAlterarPagamentoItem(index, 'valor', parseFloat(restante.toFixed(2)));
  };

  // Cart operations
  const adicionarAoCarrinho = (
    produto: Produto,
    tipoVenda: TipoVendaItem = 'RECARGA',
    quantidade = 1
  ): boolean => {
    const qtdAdd = Number(quantidade);
    if (!Number.isFinite(qtdAdd) || qtdAdd <= 0) {
      toast.aviso('Informe uma quantidade maior que zero.');
      return false;
    }
    const avisoCasco = avisoCascoNaVenda(clienteSelecionado, produto.tipoVasilhame, tipoVenda);
    if (avisoCasco) toast.aviso(avisoCasco);
    const qtdAtual = carrinho
      .filter((it) => it.produto.id === produto.id)
      .reduce((acc, it) => acc + it.quantidade, 0);
    if (bloquearSemEstoque && !produto.geraOpAutomatica) {
      const disponivel = obterDisponivel(produto.id);
      if (disponivel < qtdAtual + qtdAdd) {
        const info = estoqueDisponivelMap.get(produto.id);
        toast.aviso(
          info && info.comprometido > 0
            ? `Estoque insuficiente para ${rotuloProduto(produto)} (disponível ${disponivel}; ${info.comprometido} em emissão/reserva/OP).`
            : `Estoque insuficiente para ${rotuloProduto(produto)} (disponível: ${disponivel}).`
        );
        return false;
      }
    }
    const motivo = bloqueioDeLimite(produto, qtdAtual + qtdAdd);
    if (motivo) {
      toast.aviso(`${rotuloProduto(produto)}: ${motivo}`);
      return false;
    }
    setCarrinho((prev) => {
      const idx = prev.findIndex(
        (it) => it.produto.id === produto.id && it.tipoVenda === tipoVenda
      );
      if (idx >= 0) {
        const novo = [...prev];
        novo[idx] = { ...novo[idx], quantidade: Number((novo[idx].quantidade + qtdAdd).toFixed(3)) };
        return novo;
      }
      return [...prev, { produto, tipoVenda, quantidade: Number(qtdAdd.toFixed(3)) }];
    });
    return true;
  };

  const alterarQuantidade = (index: number, delta: number) => {
    const itemAlvo = carrinho[index];
    if (!itemAlvo) return;
    const novaQtdAlvo = itemAlvo.quantidade + delta;
    if (delta > 0) {
      const produto = itemAlvo.produto;
      const qtdOutros = carrinho
        .filter((it, i) => i !== index && it.produto.id === produto.id)
        .reduce((acc, it) => acc + it.quantidade, 0);
      if (bloquearSemEstoque && !produto.geraOpAutomatica) {
        const disponivel = obterDisponivel(produto.id);
        if (disponivel < qtdOutros + novaQtdAlvo) {
          const info = estoqueDisponivelMap.get(produto.id);
          toast.aviso(
            info && info.comprometido > 0
              ? `Estoque insuficiente para ${rotuloProduto(produto)} (disponível ${disponivel}; ${info.comprometido} em emissão/reserva/OP).`
              : `Estoque insuficiente para ${rotuloProduto(produto)} (disponível: ${disponivel}).`
          );
          return;
        }
      }
      const motivo = bloqueioDeLimite(produto, qtdOutros + novaQtdAlvo);
      if (motivo) {
        toast.aviso(`${rotuloProduto(produto)}: ${motivo}`);
        return;
      }
    }
    setCarrinho((prev) => {
      const novo = [...prev];
      const novaQtd = novo[index].quantidade + delta;
      if (novaQtd <= 0) {
        novo.splice(index, 1);
        return novo;
      }
      novo[index] = { ...novo[index], quantidade: novaQtd };
      return novo;
    });
  };

  const removerDoCarrinho = (index: number) => {
    setCarrinho((prev) => prev.filter((_, i) => i !== index));
  };


  const autoCadastrarBairro = async (nomeBairro: string) => {
    if (!nomeBairro) return;
    const todosBairros = [...bairros, ...bairrosExtras];
    const found = todosBairros.find(
      (b) => b.nome.toLowerCase().includes(nomeBairro.toLowerCase()) || nomeBairro.toLowerCase().includes(b.nome.toLowerCase())
    );
    if (found) {
      setNovoBairroId(found.id);
    } else {
      const taxaPadrao = Number(empresa?.configuracoes?.cobrarTaxaEntregaPadrao ?? 5);
      try {
        const resp = await fetch('/api/bairros', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nome: nomeBairro, taxaEntrega: taxaPadrao, tempoMedioMin: 20 })
        });
        if (resp.ok) {
          const novo = await resp.json();
          setBairrosExtras((prev) => [...prev, novo]);
          setNovoBairroId(novo.id);
          if (onProdutosAtualizados) onProdutosAtualizados();
        } else if (resp.status === 403) {
          // Operador sem permissão de cadastros: mantém bairro padrão sem quebrar o atendimento
          const fallbackBairro = bairros[0];
          if (fallbackBairro) setNovoBairroId(fallbackBairro.id);
        }
      } catch (e) {
        console.warn('Erro ao cadastrar bairro:', e);
      }
    }
  };

  const handleConsultarCnpjClientePdv = async (docParam?: string) => {
    const raw = docParam || novoCpfCnpj;
    const clean = apenasDigitos(raw);
    if (clean.length !== 14) {
      return;
    }
    try {
      setConsultandoCnpj(true);
      setStatusCnpjInfo(null);
      setErroCnpjInfo(null);
      
      const res = await consultarCnpj(clean);

            setNovoCpfCnpj(res.cnpjFormatado);

      const nomeFinal = res.nomeFantasia || res.razaoSocial || '';
      if (nomeFinal) {
        setNovoNome(nomeFinal);
      }
      if (res.telefone) {
        setNovoTelefone(formatarTelefone(res.telefone));
      }
      if (res.cepFormatado || res.cep) {
        setNovoCep(res.cepFormatado || res.cep || '');
      }
      if (res.logradouro) {
        setNovoEndereco(res.logradouro);
      }
      if (res.numero) {
        setNovoNumero(res.numero);
      }
      if (res.complemento) {
        setNovoComplemento(res.complemento);
      }
      if (res.cidade) {
        setNovoCidade(res.cidade);
      }
      if (res.estado) {
        setNovoEstado(res.estado);
      }

      // Auto-match bairro if possible
      if (res.bairro) { await autoCadastrarBairro(res.bairro); }
      setStatusCnpjInfo(`${res.razaoSocial || res.nomeFantasia} • ${res.cidade}/${res.estado} (${res.situacao || 'ATIVA'})`);
      setErroCnpjInfo(null);

      // Foco automático no número ou complemento
      setTimeout(() => {
        const el = document.getElementById('input-novo-numero');
        if (el) el.focus();
      }, 150);
    } catch (err: any) {
      const msg = err.message || 'CNPJ não localizado na Receita Federal.';
      setErroCnpjInfo(msg);
      setStatusCnpjInfo(null);
          } finally {
      setConsultandoCnpj(false);
    }
  };

  const handleConsultarCepClientePdv = async (cepParam?: string) => {
    const raw = cepParam || novoCep;
    const clean = apenasDigitos(raw);
    if (clean.length !== 8) return;
    try {
      setConsultandoCep(true);
      setErroCepInfo(null);
      setStatusCepInfo(null);

      const res = await consultarCep(clean);
      setNovoCep(res.cepFormatado);
      if (res.lat && res.lng) {
        setNovoLat(res.lat);
        setNovoLng(res.lng);
      }

      if (res.localizado === false) {
        setErroCepInfo(res.mensagem || `CEP ${res.cepFormatado} não localizado automaticamente nos Correios. Preencha os campos abaixo manualmente.`);
        return;
      }

      if (res.logradouro) setNovoEndereco(res.logradouro);
      if (res.cidade) setNovoCidade(res.cidade);
      if (res.estado) setNovoEstado(res.estado);

      if (res.bairro) { await autoCadastrarBairro(res.bairro); }

      if (res.aviso) {
        setStatusCepInfo(res.aviso);
      }

      // Foco no número
      setTimeout(() => {
        const el = document.getElementById('input-novo-numero');
        if (el) el.focus();
      }, 100);
    } catch (err: any) {
      console.warn('[PDV CEP]', err);
      setErroCepInfo(err.message || 'Não foi possível consultar este CEP. Preencha o endereço manualmente.');
    } finally {
      setConsultandoCep(false);
    }
  };

  const handleRuaChange = (rua: string) => {
    setNovoEndereco(rua.toUpperCase());
    if (rua.length < 3) {
      setSugestoesEndereco([]);
      setMostrarSugestoes(false);
      return;
    }
    
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    
    timeoutRef.current = setTimeout(async () => {
      setBuscandoSugestoes(true);
      const res = await buscarEnderecosPorRua(novoEstado, novoCidade, rua);
      setSugestoesEndereco(res);
      setMostrarSugestoes(res.length > 0);
      setBuscandoSugestoes(false);
    }, 500);
  };

  const selecionarSugestaoEndereco = (end: ViaCepEndereco) => {
    setNovoEndereco(end.logradouro.toUpperCase());
    setNovoCep(formatarCep(end.cep));
    
    // Tenta encontrar o bairro pelo nome para selecionar no dropdown
    const bairroMatch = bairros.find(b => end.bairro && (b.nome.toLowerCase().includes(end.bairro.toLowerCase()) || end.bairro.toLowerCase().includes(b.nome.toLowerCase())));
    if (bairroMatch) setNovoBairroId(bairroMatch.id);
    
    setMostrarSugestoes(false);
  };

  const handleAbrirNovoCliente = () => {
    setClienteEmEdicaoId(null);
    setNovoNome('');
    setNovoTelefone(buscaCliente ? formatarTelefone(buscaCliente) : '');
    setNovoCpfCnpj('');
    setNovoCep('');
    setNovoEndereco('');
    setNovoNumero('');
    setNovoComplemento('');
    setNovoBairroId(bairros[0]?.id || 'b1');
    setNovoCidade(empresa?.cidade || 'São Paulo');
    setNovoEstado(empresa?.estado || 'SP');
    setNovoLat(-23.55052);
    setNovoLng(-46.633308);
    setNovaReferencia('');
    setStatusCnpjInfo(null);
    setErroCnpjInfo(null);
    setErroCepInfo(null);
    setStatusCepInfo(null);
    setAbaClientePdv('cadastro');
    setModalNovoCliente(true);
  };

  const handleAbrirEdicaoCliente = (cliente: Cliente) => {
    setClienteEmEdicaoId(cliente.id);
    setNovoNome(cliente.nome || '');
    setNovoTelefone(cliente.telefone || '');
    setNovoCpfCnpj(cliente.cpfCnpj || '');
    setNovoCep(cliente.cep || '');
    setNovoEndereco(cliente.endereco || '');
    setNovoNumero(cliente.numero || '');
    setNovoComplemento(cliente.complemento || '');
    setNovoBairroId(cliente.bairroId || bairros[0]?.id || 'b1');
    setNovoCidade(cliente.cidade || 'São Paulo');
    setNovoEstado(cliente.estado || 'SP');
    setNovoLat(Number.isFinite(Number(cliente.lat)) ? Number(cliente.lat) : -23.55052);
    setNovoLng(Number.isFinite(Number(cliente.lng)) ? Number(cliente.lng) : -46.633308);
    setNovaReferencia(cliente.referencia || '');
    setStatusCnpjInfo(null);
    setErroCnpjInfo(null);
    setErroCepInfo(null);
    setStatusCepInfo(null);
    setAbaClientePdv('cadastro');
    setModalNovoCliente(true);
  };

  const handleSalvarClienteForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoNome || (regrasOp.exigirTelefoneCliente && !novoTelefone)) {
      setAbaClientePdv('cadastro');
      toast.aviso(
        regrasOp.exigirTelefoneCliente
          ? 'Informe nome e telefone na guia Cadastro.'
          : 'Informe o nome do cliente na guia Cadastro.'
      );
      return;
    }
    if (!novoEndereco || !novoNumero) {
      setAbaClientePdv('endereco');
      toast.aviso('Informe rua e número na guia Endereço.');
      return;
    }
    const docDigitos = apenasDigitos(novoCpfCnpj);
    if (docDigitos.length > 0) {
      if (docDigitos.length === 11 && !validarCpf(docDigitos)) {
        toast.aviso('CPF inválido. Confira os dígitos verificadores ou deixe em branco.');
        return;
      }
      if (docDigitos.length === 14 && !validarCnpj(docDigitos)) {
        toast.aviso('CNPJ inválido. Confira os dígitos verificadores ou deixe em branco.');
        return;
      }
      if (docDigitos.length !== 11 && docDigitos.length !== 14) {
        toast.aviso('CPF/CNPJ incompleto. Informe 11 ou 14 dígitos, ou deixe em branco.');
        return;
      }
    }
    const bairro = bairros.find((b) => b.id === novoBairroId) || bairros[0];
    setSalvandoCliente(true);

    try {
      if (clienteEmEdicaoId) {
        // Modo Edição
        const clienteExistente = clientes.find((c) => c.id === clienteEmEdicaoId) || clienteSelecionado;
        const clienteAtualizado: Cliente = {
          ...(clienteExistente || {}),
          id: clienteEmEdicaoId,
          empresaId: clienteExistente?.empresaId,
          nome: novoNome.trim(),
          telefone: novoTelefone.trim(),
          cpfCnpj: novoCpfCnpj ? novoCpfCnpj.trim() : undefined,
          cep: novoCep ? novoCep.trim() : undefined,
          cidade: novoCidade || 'São Paulo',
          estado: novoEstado || 'SP',
          endereco: novoEndereco.trim(),
          numero: novoNumero.trim(),
          complemento: novoComplemento ? novoComplemento.trim() : undefined,
          bairroId: bairro?.id || 'bairro_padrao',
          bairroNome: bairro?.nome || 'Bairro Genérico',
          referencia: novaReferencia ? novaReferencia.trim() : undefined,
          lat: Number.isFinite(Number(novoLat)) ? Number(novoLat) : -23.55052,
          lng: Number.isFinite(Number(novoLng)) ? Number(novoLng) : -46.633308,
          saldoDevedor: clienteExistente?.saldoDevedor || 0,
          totalPedidos: clienteExistente?.totalPedidos || 0,
          vasilhamesPendentes: clienteExistente?.vasilhamesPendentes || { P13: 0, P20L: 0 },
          vasilhamesComCliente: clienteExistente?.vasilhamesComCliente,
          limiteCredito: clienteExistente?.limiteCredito,
          pedidoRecorrente: clienteExistente?.pedidoRecorrente,
        };

        if (onSalvarCliente) {
          await onSalvarCliente(clienteAtualizado);
        } else {
          onNovoCliente(clienteAtualizado);
        }

        setClienteSelecionado(clienteAtualizado);
        setBuscaCliente(clienteAtualizado.telefone);

        // Se o bairro mudou e tem taxa, atualiza taxa do PDV
        if (bairro && typeof bairro.taxaEntrega === 'number' && bairro.taxaEntrega >= 0) {
          setTaxaEntrega(String(bairro.taxaEntrega));
        }

        setModalNovoCliente(false);
      } else {
        // Modo Criação
        const novo: Cliente = {
          id: `c_${Date.now()}`,
          nome: novoNome.trim(),
          telefone: novoTelefone.trim(),
          cpfCnpj: novoCpfCnpj ? novoCpfCnpj.trim() : undefined,
          cep: novoCep ? novoCep.trim() : undefined,
          cidade: novoCidade || 'São Paulo',
          estado: novoEstado || 'SP',
          endereco: novoEndereco.trim(),
          numero: novoNumero.trim(),
          complemento: novoComplemento ? novoComplemento.trim() : undefined,
          bairroId: bairro?.id || 'bairro_padrao',
          bairroNome: bairro?.nome || 'Bairro Genérico',
          referencia: novaReferencia ? novaReferencia.trim() : undefined,
          lat: novoLat,
          lng: novoLng,
          saldoDevedor: 0,
          totalPedidos: 0,
          vasilhamesPendentes: { P13: 0, P20L: 0 },
        };

        if (onSalvarCliente) {
          await onSalvarCliente(novo);
        } else {
          onNovoCliente(novo);
        }

        setClienteSelecionado(novo);
        setBuscaCliente(novo.telefone);
        if (bairro && typeof bairro.taxaEntrega === 'number' && bairro.taxaEntrega >= 0) {
          setTaxaEntrega(String(bairro.taxaEntrega));
        }
        setModalNovoCliente(false);
      }

      // Limpar formulário
      setClienteEmEdicaoId(null);
      setNovoNome('');
      setNovoTelefone('');
      setNovoCpfCnpj('');
      setNovoCep('');
      setNovoEndereco('');
      setNovoNumero('');
      setNovoComplemento('');
      setNovaReferencia('');
      setStatusCnpjInfo(null);
      setErroCnpjInfo(null);
    } catch (err: any) {
      console.error('Erro ao salvar cliente:', err);
      await priorityAlert({
        titulo: 'Erro ao Salvar Cliente',
        mensagem: err.message || 'Ocorreu um erro ao salvar o cliente.',
        nivel: 'critico',
      });
    } finally {
      setSalvandoCliente(false);
    }
  };

  const handleFinalizarPedido = async (imprimirDireto = false) => {
    if (!clienteSelecionado) {
      toast.aviso('Por favor, selecione ou cadastre o cliente antes de gerar o pedido!');
      return;
    }
    if (carrinho.length === 0) {
      toast.aviso('Adicione ao menos um produto ao pedido!');
      return;
    }
    if (!empresaPodeVender(empresa?.status)) {
      toast.aviso(`Empresa ${empresa?.status}. Novos pedidos ficam suspensos até a situação voltar para ATIVO.`);
      return;
    }

    if (bloquearSemEstoque) {
      const mapaFresh = await carregarComprometimentos();
      for (const [prodId, qtdTotal] of qtdsNoCarrinho) {
        const prod = produtos.find((p) => p.id === prodId);
        if (!prod || prod.geraOpAutomatica) continue;
        const info = mapaFresh?.[prodId];
        const disponivel = info?.disponivel ?? obterDisponivel(prodId);
        if (disponivel < qtdTotal) {
          toast.aviso(
            `"${rotuloProduto(prod)}" não tem saldo disponível (emissão, reserva de outro caixa ou OP). Disponível: ${disponivel}.`
          );
          return;
        }
      }
    }

    // Se estiver em modo múltiplo pagamento, valida se tem pagamentos preenchidos
    let pagamentosPrevistosPayload: PagamentoItem[] | undefined = undefined;
    let formaPrincipal: FormaPagamento = formaPagamento;
    let trocoParaPayload: number | undefined = undefined;

    if (modoMultiploPagamento) {
      const pagamentosValidos = pagamentosMultiplos.filter(
        (p) => Number(p.valor) > 0
      );
      if (pagamentosValidos.length === 0) {
        toast.aviso('Informe ao menos uma forma de pagamento com valor maior que zero!');
        return;
      }
      const somaPagamentos = pagamentosValidos.reduce((acc, p) => acc + Number(p.valor), 0);
      if (Math.abs(somaPagamentos - total) > 0.05) {
        toast.aviso(
          `A soma dos pagamentos divididos (${formatarMoeda(somaPagamentos)}) deve ser igual ao total do pedido (${formatarMoeda(total)}).`
        );
        return;
      }
      pagamentosPrevistosPayload = pagamentosValidos.map((p) => ({
        forma: p.forma,
        valor: Number(p.valor),
        trocoPara: p.forma === 'DINHEIRO' && p.trocoPara ? Number(p.trocoPara) : undefined,
        observacao: p.observacao,
      }));
      formaPrincipal = pagamentosPrevistosPayload[0]?.forma || 'DINHEIRO';
      trocoParaPayload = pagamentosPrevistosPayload.find((p) => p.forma === 'DINHEIRO')?.trocoPara;
    } else {
      formaPrincipal = formaPagamento;
      trocoParaPayload = formaPagamento === 'DINHEIRO' && trocoPara ? Number(trocoPara) : undefined;
      pagamentosPrevistosPayload = [
        {
          forma: formaPagamento,
          valor: total,
          trocoPara: trocoParaPayload,
        },
      ];
    }

    // Agendamento de entrega
    let dataHoraEntregaAgendadaPayload: string | undefined = undefined;
    if (tipoEntrega === 'AGENDADA') {
      if (!dataEntregaAgendada || !horaEntregaAgendada) {
        toast.aviso('Selecione a data e a hora da entrega agendada!');
        return;
      }
      dataHoraEntregaAgendadaPayload = isoNoFuso(dataEntregaAgendada, horaEntregaAgendada, fusoDaEmpresa(empresa));
    }

    const bairroCliente = bairros.find((b) => b.id === clienteSelecionado.bairroId);
    const prazoBairro = tipoEntrega === 'RETIRADA_BALCAO' ? undefined : bairroCliente?.tempoMedioMin || 40;
    const valorFiado =
      pagamentosPrevistosPayload?.reduce(
        (acc, p) => acc + (p.forma === 'A_PRAZO_FIADO' ? Number(p.valor) || 0 : 0),
        0
      ) || 0;
    if (valorFiado > 0) {
      const dias = diasDividaFiado(pedidos, clienteSelecionado.id, clienteSelecionado.saldoDevedor || 0);
      const estouraLimite =
        typeof clienteSelecionado.limiteCredito === 'number' &&
        clienteSelecionado.limiteCredito > 0 &&
        (clienteSelecionado.saldoDevedor || 0) + valorFiado > clienteSelecionado.limiteCredito + 0.009;
      const bloqueioDias = diasBloqueioFiado(empresa);
      if (estouraLimite) {
        toast.aviso(
          `Fiado passa do limite de ${formatarMoeda(clienteSelecionado.limiteCredito || 0)}. Saldo atual: ${formatarMoeda(clienteSelecionado.saldoDevedor || 0)}.`
        );
        return;
      }
      if (bloqueioDias > 0 && (clienteSelecionado.saldoDevedor || 0) > 0 && dias > bloqueioDias) {
        toast.aviso(
          `Fiado bloqueado: dívida em aberto há ${dias} dias (prazo da empresa: ${bloqueioDias}). Quite o saldo antes de vender de novo a prazo.`
        );
        return;
      }
    }

    if (temFinanceiro && caixaBalcaoAberto === false) {
      if (regrasOp.aberturaCaixaBalcaoNoPdv === 'EXIGIR') {
        toast.aviso('Caixa Central de Balcão está fechado. Abra o Caixa de Balcão antes de emitir pedidos.');
        if (podeOperarCaixaBalcao) setModalCaixaBalcaoAberto(true);
        return;
      }
      if (regrasOp.aberturaCaixaBalcaoNoPdv === 'AVISAR') {
        const confirmarSemCaixa = await confirmDialog({
          titulo: 'Caixa de Balcão Fechado',
          mensagem: 'O Caixa Central de Balcão ainda não foi aberto hoje. Deseja emitir este pedido mesmo assim?',
          textoConfirmar: 'Emitir Mesmo Assim',
          variante: 'aviso',
        });
        if (!confirmarSemCaixa) return;
      }
    }

    if (
      temDelivery &&
      tipoEntrega !== 'RETIRADA_BALCAO' &&
      regrasOp.exigirEnderecoDelivery &&
      !String(clienteSelecionado.endereco || '').trim()
    ) {
      toast.aviso('O cliente selecionado não possui endereço cadastrado para Delivery. Complete o endereço antes de emitir.');
      return;
    }

    if (temDelivery && tipoEntrega !== 'RETIRADA_BALCAO' && entregadoresComTurnoAberto.length === 0) {
      if (regrasOp.turnoEntregadorNoPdvDelivery === 'BLOQUEAR') {
        toast.aviso('Nenhum entregador está com turno aberto. Abra o turno de um entregador antes de emitir pedidos Delivery.');
        return;
      }
      if (regrasOp.turnoEntregadorNoPdvDelivery === 'AVISAR_CONFIRMAR') {
        const confirmarSemTurno = await confirmDialog({
          titulo: 'Nenhum entregador com turno aberto',
          mensagem:
            'Nenhum entregador está com turno/caixa aberto no momento.\n\nDeseja emitir este pedido Delivery mesmo assim? Ele ficará pendente no Kanban até um turno de entregador ser aberto.',
          textoConfirmar: 'Emitir Mesmo Assim',
          variante: 'aviso',
        });
        if (!confirmarSemTurno) return;
      }
    }

    setSalvando(true);
    try {
      const payload = {
        clienteId: clienteSelecionado.id,
        itens: carrinho.map((it) => {
          const precoUnit = precoDaLinha(it.produto, it.tipoVenda, it.quantidade).preco;
          return {
            produtoId: it.produto.id,
            tipoVenda: it.tipoVenda,
            quantidade: it.quantidade,
            precoUnitario: precoUnit,
          };
        }),
        tabelaPreco,
        taxaEntrega: valorTaxaEntrega,
        formaPagamentoPrevista: formaPrincipal,
        pagamentosPrevistos: pagamentosPrevistosPayload,
        trocoPara: trocoParaPayload,
        tipoEntrega,
        dataHoraEntregaAgendada: dataHoraEntregaAgendadaPayload,
        previsaoMinutos: prazoBairro,
        desconto: valorDesconto,
        cupomCodigo: cupomAplicado?.codigo || undefined,
        descontoCupom: valorDescontoCupom > 0 ? valorDescontoCupom : undefined,
        descontoCashbackUsado: valorCashbackUsado > 0 ? valorCashbackUsado : undefined,
        observacoes,
        emitidoPorId: usuarioLogado?.id || 'u_pdv1',
        emitidoPorNome: usuarioLogado?.nome || 'Operador PDV',
        emitidoPorPerfil: usuarioLogado?.perfil || 'ATENDENTE_PDV',
        reservaSessionId: pdvSessionId,
      };

      const res = await fetch('/api/pdv/pedidos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-pdv-session': pdvSessionId,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || 'Erro ao registrar pedido na base');
      }
      const novoPedido = await res.json();

      setSucessoFeedback(
        novoPedido.status === 'CONCLUIDO'
          ? `Venda Balcão ${novoPedido.codigo} concluída! Estoque e financeiro atualizados.`
          : `Pedido ${novoPedido.codigo} criado com sucesso! Status: ${novoPedido.status}`
      );
      setUltimoPedidoCriado(novoPedido);
      onPedidoCriado(novoPedido, imprimirDireto);

      // Se pagamento incluir PIX e empresa tiver chave PIX, gera QR Code automaticamente
      const usaPix =
        formaPrincipal === 'PIX' ||
        Boolean(pagamentosPrevistosPayload?.some((p) => p.forma === 'PIX'));
      if (usaPix && empresa?.chavePix && novoPedido.total > 0) {
        void handleAbrirPixModal(novoPedido);
      }

      // Limpar formulário de pedido (reserva é liberada no backend ao gravar)
      setCarrinho([]);
      setReservaExpiraEm(null);
      setTrocoPara('');
      setDesconto('0');
      setCupomCodigoInput('');
      setCupomAplicado(null);
      setUsarCashback(false);
      setObservacoes('');
      setModoMultiploPagamento(false);
      void carregarComprometimentos();
      setPagamentosMultiplos([{ id: 'pg_1', forma: 'DINHEIRO', valor: 0 }]);
      setTipoEntrega(temDelivery ? 'IMEDIATA' : 'RETIRADA_BALCAO');
      setTimeout(() => {
        setSucessoFeedback(null);
        setUltimoPedidoCriado(null);
      }, 15000);
    } catch (err: any) {
      console.error(err);
      await priorityAlert({
        titulo: 'Falha ao Registrar Pedido',
        mensagem: err.message,
        nivel: 'critico',
      });
    } finally {
      setSalvando(false);
    }
  };

  useEffect(() => {
    const campo = document.getElementById('input-search-client') as HTMLInputElement | null;
    campo?.focus();
  }, []);

  useEffect(() => {
    if (!modalProdutosAberto) return;
    if (produtosFiltrados.some((p) => p.id === produtoDestacadoId)) return;
    setProdutoDestacadoId(produtosFiltrados[0]?.id || null);
  }, [modalProdutosAberto, produtosFiltrados, produtoDestacadoId]);

  const abrirCatalogoProdutos = () => {
    setModalProdutosAberto(true);
    window.setTimeout(() => {
      const el = document.getElementById('input-busca-produto') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    }, 40);
  };

  const produtoEmDestaque = produtosFiltrados.find((p) => p.id === produtoDestacadoId) || null;

  const confirmarInclusaoProduto = (produto?: Produto | null) => {
    const alvo = produto || produtoEmDestaque;
    if (!alvo) {
      toast.aviso('Selecione um produto.');
      return;
    }
    const qtd = Number(String(qtdInclusao).replace(',', '.'));
    const tipo = temVasilhames && alvo.permiteVendaCasco && alvo.tipoVasilhame !== 'NENHUM' ? tipoInclusao : 'RECARGA';
    if (!adicionarAoCarrinho(alvo, tipo, qtd)) return;
    setQtdInclusao('1');
    setBuscaProduto('');
    window.setTimeout(() => {
      const el = document.getElementById('input-busca-produto') as HTMLInputElement | null;
      el?.focus();
    }, 0);
  };

  const focarQuantidadeProduto = (produto: Produto) => {
    setProdutoDestacadoId(produto.id);
    if (!(temVasilhames && produto.permiteVendaCasco && produto.tipoVasilhame !== 'NENHUM')) {
      setTipoInclusao('RECARGA');
    }
    window.setTimeout(() => {
      const el = document.getElementById('input-qtd-produto') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    }, 0);
  };

  const finalizarRef = useRef(handleFinalizarPedido);
  finalizarRef.current = handleFinalizarPedido;

  useEffect(() => {
    if (!isTabActive) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (modalProdutosAberto) return;
      const hasVisibleModal = Array.from(document.querySelectorAll('.fixed.inset-0')).some(
        (el) => el.getClientRects().length > 0
      );
      if (hasVisibleModal) return;

      if (evento.key === 'Escape') return;

      if (evento.key === 'F2') {
        evento.preventDefault();
        (document.getElementById('input-search-client') as HTMLInputElement | null)?.focus();
        return;
      }
      if (evento.key === 'F4') {
        evento.preventDefault();
        abrirCatalogoProdutos();
        return;
      }
      if (evento.key === 'F8') {
        evento.preventDefault();
        const el = document.getElementById('pdv-secao-pagamento');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const firstBtn = el?.querySelector('button, input, select') as HTMLElement | null;
        firstBtn?.focus();
        return;
      }
      if (evento.key === 'F9') {
        evento.preventDefault();
        if (clienteSelecionado && carrinho.length > 0 && !salvando) {
          void finalizarRef.current(false);
        } else {
          toast.aviso('Selecione cliente e adicione itens antes de gravar (F9).');
        }
        return;
      }
      if (evento.key === 'F10') {
        evento.preventDefault();
        if (clienteSelecionado && carrinho.length > 0 && !salvando) {
          void finalizarRef.current(true);
        } else {
          toast.aviso('Selecione cliente e adicione itens antes de gravar e imprimir (F10).');
        }
        return;
      }

      if (evento.key !== 'Enter' || evento.shiftKey || evento.altKey || evento.ctrlKey || evento.metaKey) return;
      const alvo = evento.target as HTMLElement | null;
      const tag = alvo?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || alvo?.isContentEditable) return;
      if (!clienteSelecionado || carrinho.length === 0 || salvando) return;
      evento.preventDefault();
      void finalizarRef.current(imprimirAoGravar);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [clienteSelecionado, carrinho.length, salvando, imprimirAoGravar, modalProdutosAberto, isTabActive]);

  const tabsCategorias = useMemo<TabItem<CategoriaProduto | 'TODOS' | 'MAIS_UTILIZADOS'>[]>(() => {
    const catalogoCategorias: Record<CategoriaProduto, { label: string; icon: React.ComponentType<any> }> = {
      GAS: { label: 'Gás', icon: Flame },
      AGUA: { label: 'Água', icon: Droplet },
      BEBIDAS: { label: 'Bebidas', icon: Beer },
      CONVENIENCIA: { label: 'Conveniência', icon: Package },
      ALIMENTOS: { label: 'Alimentos', icon: Store },
      SALGADOS: { label: 'Salgados', icon: Sparkles },
      INSUMOS: { label: 'Insumos', icon: Database },
      OUTROS: { label: 'Outros', icon: Tag },
    };

    const tabs: TabItem<CategoriaProduto | 'TODOS' | 'MAIS_UTILIZADOS'>[] = [
      { id: 'TODOS', label: 'Todos', badge: produtos.length },
      { id: 'MAIS_UTILIZADOS', label: 'Mais Utilizados', icon: Star, badge: produtosMaisUtilizados.length },
    ];

    const categoriasEncontradas = Array.from(new Set(produtos.map((p) => p.categoria))) as CategoriaProduto[];
    const ordemBase: CategoriaProduto[] =
      categoriasEncontradas.length > 0
        ? categoriasEncontradas
        : temVasilhames
        ? ['GAS', 'AGUA', 'BEBIDAS', 'CONVENIENCIA']
        : ['BEBIDAS', 'CONVENIENCIA'];

    ordemBase.forEach((cat) => {
      const cfg = catalogoCategorias[cat] || { label: cat, icon: Tag };
      tabs.push({ id: cat, label: cfg.label, icon: cfg.icon });
    });

    return tabs;
  }, [produtos, produtosMaisUtilizados.length, temVasilhames]);

  useEffect(() => {
    if (!tabsCategorias.some((t) => t.id === categoriaAtiva)) {
      setCategoriaAtiva('TODOS');
    }
  }, [tabsCategorias, categoriaAtiva]);

  const totalAlertasRecorrencia = recorrenciasHoje.length + alertasRecompra.length;

  return (
    <div className="space-y-4">
      {/* Barra PDV Turbo: Atalhos + Tabela de Preço + Central de Recorrências */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-900 text-slate-200 text-[11px] shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-black text-amber-400 uppercase tracking-wider">
            <Keyboard className="w-3.5 h-3.5" /> PDV Turbo:
          </span>
          <span className="hidden md:inline text-slate-300 font-mono text-[10px]">
            [F2] Cliente · [Enter] escolhe · [F4] Produtos · [F8] Pagto · [F9] Gravar · [F10] Imprimir · [Esc] fecha
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {podeOperarCaixaBalcao && (
            <button
              type="button"
              onClick={() => setModalCaixaBalcaoAberto(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-black text-[11px] border transition-all cursor-pointer ${
                caixaBalcaoAberto
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/40'
              }`}
              title="Abrir, movimentar ou fechar o Caixa Central de Balcão"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Caixa Balcão</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${
                  caixaBalcaoAberto ? 'bg-emerald-400 text-slate-950' : 'bg-rose-400 text-slate-950'
                }`}
              >
                {caixaBalcaoAberto ? 'Aberto' : 'Fechado'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setModalRecorrenciasAberto(true);
              void carregarCentralRecorrencias(false);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer"
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>Recorrências & Recompra</span>
            {totalAlertasRecorrencia > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-slate-950 text-amber-300 text-[10px] font-black">
                {totalAlertasRecorrencia}
              </span>
            )}
          </button>
        </div>
      </div>

      {!empresaPodeVender(empresa?.status) && (
        <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
          Empresa {empresa?.status}. Novos pedidos ficam suspensos até a situação voltar para ATIVO.
        </div>
      )}
      {quotas && quotas.percentualPedidos >= PERCENTUAL_AVISO_COTA && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
          Uso mensal de pedidos em {quotas.percentualPedidos}% ({quotas.pedidosMesAtual}/{quotas.limitePedidosMes}).
        </div>
      )}
      {/* Banner de Pedidos Devolvidos pelo Entregador para Correção */}
      {pedidosDevolvidos.length > 0 && (
        <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 shadow-xs space-y-2 animate-fade-in">
          <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-extrabold text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              {pedidosDevolvidos.length} pedido(s) devolvido(s) pelo entregador aguardando correção no balcão
            </span>
          </div>
          <div className="space-y-1.5">
            {pedidosDevolvidos.map((pDev) => (
              <div
                key={pDev.id}
                className="flex flex-wrap items-center justify-between gap-2 bg-white/90 dark:bg-slate-900/90 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800/70 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-rose-700 dark:text-rose-400">{pDev.codigo}</span>
                    <span>— {pDev.cliente?.nome}</span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      ({formatarMoeda(pDev.total)})
                    </span>
                  </div>
                  {(pDev.motivoDevolucao || pDev.observacoes) && (
                    <div className="text-[11px] text-rose-700 dark:text-rose-300 truncate max-w-xl">
                      Motivo: {pDev.motivoDevolucao || pDev.observacoes}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={processandoDevolvidoId === pDev.id}
                    onClick={() => handleCorrigirReenviarPedido(pDev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Corrigir e Reenviar</span>
                  </button>
                  <button
                    type="button"
                    disabled={processandoDevolvidoId === pDev.id}
                    onClick={() => handleCancelarPedidoDevolvido(pDev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    <Ban className="w-3 h-3" />
                    <span>Cancelar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alerta de Sucesso / Feedback de Pedido */}
      {sucessoFeedback && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 p-3 rounded-xl text-xs font-bold animate-fade-in shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{sucessoFeedback}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {ultimoPedidoCriado && (
              <>
                <button
                  type="button"
                  onClick={() => imprimirComanda(ultimoPedidoCriado, empresa?.nomeFantasia)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white text-slate-800 border border-emerald-300 font-bold text-[11px] cursor-pointer"
                  title="Imprimir comanda térmica"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPedidoParaPix(ultimoPedidoCriado)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px] cursor-pointer"
                  title="Abrir QR Code PIX / Copia e Cola"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>PIX QR</span>
                </button>
                {ultimoPedidoCriado.rastreioToken && (
                  <button
                    type="button"
                    onClick={async () => {
                      const url = montarUrlRastreio(ultimoPedidoCriado.rastreioToken);
                      try {
                        await navigator.clipboard.writeText(url);
                        toast.sucesso('Link de rastreio copiado!');
                      } catch {
                        toast.info(url);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white text-blue-700 border border-blue-200 font-bold text-[11px] cursor-pointer"
                    title="Copiar link público de rastreio para o cliente"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Rastreio</span>
                  </button>
                )}
                {temDelivery && onDespacharPedidos && ultimoPedidoCriado.status === 'PENDENTE' && entregadorDestinoKanban && (
                  <button
                    type="button"
                    disabled={despachandoKanban}
                    onClick={async () => {
                      try {
                        setDespachandoKanban(true);
                        await onDespacharPedidos([ultimoPedidoCriado.id], entregadorDestinoKanban, false);
                        setUltimoPedidoCriado((prev) => (prev ? { ...prev, status: 'EM_ROTA' } : null));
                        onProdutosAtualizados?.();
                      } catch (err: any) {
                        toast.erro(err?.message || 'Erro ao despachar pedido.');
                      } finally {
                        setDespachandoKanban(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                    title="Despachar imediatamente para o entregador selecionado no Kanban"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Despachar agora</span>
                  </button>
                )}
              </>
            )}
            {ultimoPedidoCriado && ultimoPedidoCriado.cliente?.telefone && (
              <button
                type="button"
                onClick={() =>
                  abrirWhatsApp(
                    ultimoPedidoCriado.cliente.telefone,
                    gerarMensagemWhatsApp(ultimoPedidoCriado, 'CONFIRMACAO', empresa?.nomeFantasia)
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                title="Enviar confirmação no WhatsApp"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Banner de Prontidão da Operação / Onboarding Guiado */}
      {(clientes.length === 0 || produtos.length === 0 || bairros.length === 0 || entregadores.length === 0) && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/5 border border-amber-300/80 shadow-xs space-y-2.5 animate-fade-in">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-xl bg-amber-500 text-slate-950 font-black shadow-xs">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Configuração Inicial & Cadastros Pendentes para Operação
                </h4>
                <p className="text-[11px] text-slate-600">
                  Para emitir pedidos com agilidade, configure os cadastros essenciais abaixo:
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveTab('cad_produtos')}
              className="text-xs font-extrabold text-amber-900 hover:text-amber-950 underline px-2 py-1 shrink-0"
            >
              Abrir Central de Cadastros ➔
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {/* Clientes */}
            <div className={`p-2 rounded-xl border flex flex-col justify-between gap-1.5 ${
              clientes.length === 0 ? 'bg-amber-50/90 border-amber-300' : 'bg-white/80 border-slate-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">1. Clientes</span>
                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded ${
                  clientes.length === 0 ? 'bg-amber-200 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {clientes.length} cad.
                </span>
              </div>
              {clientes.length === 0 ? (
                <button
                  onClick={handleAbrirNovoCliente}
                  className="w-full py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-[10px] transition-colors"
                >
                  + Cadastrar Cliente
                </button>
              ) : (
                <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3" /> Pronto
                </span>
              )}
            </div>

            {/* Produtos */}
            <div className={`p-2 rounded-xl border flex flex-col justify-between gap-1.5 ${
              produtos.length === 0 ? 'bg-amber-50/90 border-amber-300' : 'bg-white/80 border-slate-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">2. Produtos / OP</span>
                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded ${
                  produtos.length === 0 ? 'bg-amber-200 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {produtos.length} cad.
                </span>
              </div>
              {produtos.length === 0 ? (
                <button
                  onClick={() => setActiveTab('cad_produtos')}
                  className="w-full py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-[10px] transition-colors"
                >
                  + Cadastrar Produtos
                </button>
              ) : (
                <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3" /> Pronto
                </span>
              )}
            </div>

            {/* Bairros */}
            <div className={`p-2 rounded-xl border flex flex-col justify-between gap-1.5 ${
              bairros.length === 0 ? 'bg-amber-50/90 border-amber-300' : 'bg-white/80 border-slate-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">3. Bairros & Taxas</span>
                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded ${
                  bairros.length === 0 ? 'bg-amber-200 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {bairros.length} cad.
                </span>
              </div>
              {bairros.length === 0 ? (
                <button
                  onClick={() => setActiveTab('cad_bairros')}
                  className="w-full py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-[10px] transition-colors"
                >
                  + Cadastrar Bairros
                </button>
              ) : (
                <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3" /> Pronto
                </span>
              )}
            </div>

            {/* Entregadores */}
            <div className={`p-2 rounded-xl border flex flex-col justify-between gap-1.5 ${
              entregadores.length === 0 ? 'bg-amber-50/90 border-amber-300' : 'bg-white/80 border-slate-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">4. Entregadores</span>
                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded ${
                  entregadores.length === 0 ? 'bg-amber-200 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {entregadores.length} cad.
                </span>
              </div>
              {entregadores.length === 0 ? (
                <button
                  onClick={() => setActiveTab('cad_colaboradores')}
                  className="w-full py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-[10px] transition-colors"
                >
                  + Cadastrar Equipe
                </button>
              ) : (
                <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3" /> Pronto
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={`grid grid-cols-1 ${kanbanAtivo ? 'lg:grid-cols-12 gap-3.5' : 'gap-4'}`}>
        
        {/* COLUNA 1: ATENDIMENTO / IDENTIFICAÇÃO DO CLIENTE & RESUMO DO PEDIDO */}
        <div className={`${kanbanAtivo ? 'lg:col-span-8' : ''} space-y-3.5`}>
          {/* 1. SEÇÃO DO CLIENTE */}
          <div className="bg-[#eaecf0] p-3.5 rounded-2xl border border-slate-300/80 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded-lg bg-amber-100 text-amber-800">
                  <Phone className="w-3.5 h-3.5" />
                </div>
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm">1. Identificação do Cliente</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSelecionarClienteBalcao}
                  title="Selecionar Consumidor Balcão para retirada presencial sem taxa"
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold text-emerald-800 bg-emerald-100/90 hover:bg-emerald-200 transition-colors border border-emerald-300 cursor-pointer shadow-2xs"
                >
                  <Store className="w-3 h-3" />
                  Balcão
                </button>
                <button
                  id="btn-open-new-client-modal"
                  onClick={handleAbrirNovoCliente}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold text-blue-700 bg-blue-100/80 hover:bg-blue-200 transition-colors border border-blue-300 cursor-pointer shadow-2xs"
                >
                  <UserPlus className="w-3 h-3" />
                  Novo
                </button>
              </div>
            </div>

            {/* Aviso quando não há clientes cadastrados */}
            {clientes.length === 0 ? (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-300 text-xs space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold text-amber-950 block">Nenhum cliente cadastrado ainda!</span>
                    <span className="text-[11px] text-amber-800">
                      Para emitir um pedido, cadastre o primeiro cliente da sua empresa pelo formulário rápido.
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    onClick={handleAbrirNovoCliente}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg text-xs shadow-xs transition-all flex items-center gap-1 active:scale-95"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Cadastrar Primeiro Cliente</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('cad_clientes')}
                    className="text-[11px] font-bold text-amber-900 hover:text-amber-950 underline"
                  >
                    Ir para Cadastros ➔
                  </button>
                </div>
              </div>
            ) : (
              /* Phone search input */
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  id="input-search-client"
                  type="text"
                  value={buscaCliente}
                  onChange={(e) => {
                    setBuscaCliente(e.target.value);
                    if (!e.target.value) setClienteSelecionado(null);
                  }}
                  onBlur={async (e) => {
                    const nextTarget = e.relatedTarget as HTMLElement | null;
                    if (nextTarget && nextTarget.closest('button')) return;
                    if (buscaCliente.trim() && !clienteSelecionado && clientesFiltrados.length === 0) {
                      const ok = await confirmDialog({
                        titulo: 'Cliente Não Encontrado',
                        mensagem: 'Cliente não encontrado na base. Deseja cadastrá-lo como novo cliente?',
                        textoConfirmar: 'Cadastrar Novo Cliente',
                      });
                      if (ok) {
                        setNovoTelefone(buscaCliente.replace(/\D/g, ''));
                        handleAbrirNovoCliente();
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const primeiro = clientesFiltrados[0];
                    if (primeiro) {
                      setClienteSelecionado(primeiro);
                      setBuscaCliente(primeiro.telefone);
                      const b = [...bairros, ...bairrosExtras].find(
                        (bx) => bx.id === primeiro.bairroId || bx.nome.toLowerCase() === primeiro.bairroNome?.toLowerCase()
                      );
                      if (b && typeof b.taxaEntrega === 'number' && b.taxaEntrega >= 0) {
                        setTaxaEntrega(String(b.taxaEntrega));
                      }
                      return;
                    }
                    if (buscaCliente.trim()) {
                      setNovoTelefone(buscaCliente.replace(/\D/g, ''));
                      setAbaClientePdv('cadastro');
                      handleAbrirNovoCliente();
                    }
                  }}
                  placeholder="Telefone ou nome do cliente... (Enter confirma)"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium"
                />
              </div>
            )}

            {/* Quick autocomplete dropdown results */}
            {buscaCliente && !clienteSelecionado && clientesFiltrados.length > 0 && (
              <div className="border border-slate-300 rounded-xl overflow-hidden shadow-lg divide-y divide-slate-200 bg-[#eaecf0] max-h-40 overflow-y-auto">
                {clientesFiltrados.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => {
                      setClienteSelecionado(c);
                      setBuscaCliente(c.telefone);
                      const b = [...bairros, ...bairrosExtras].find(
                        (bx) => bx.id === c.bairroId || bx.nome.toLowerCase() === c.bairroNome?.toLowerCase()
                      );
                      if (b && typeof b.taxaEntrega === 'number' && b.taxaEntrega >= 0) {
                        setTaxaEntrega(String(b.taxaEntrega));
                      }
                    }}
                    className="p-2 hover:bg-slate-200/80 cursor-pointer transition-colors flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 text-xs">{c.nome}</div>
                      <div className="text-[10px] text-slate-600">
                        {c.telefone} • {c.bairroNome}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-black text-[9px]">
                        {c.totalPedidos} ped.
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Selected Client Card */}
            {clienteSelecionado ? (
              <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 shadow-xs space-y-1.5 text-xs">
                <div className="flex items-start justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 text-xs truncate">{clienteSelecionado.nome}</span>
                      <span className="px-1.5 py-0.2 rounded bg-blue-600 text-white font-bold text-[9px] shrink-0">
                        Identificado
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 flex items-center gap-1 mt-0.5">
                      <Phone className="w-3 h-3 text-blue-600" />
                      <span>{clienteSelecionado.telefone}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      id="btn-edit-client-pdv"
                      type="button"
                      onClick={() => handleAbrirEdicaoCliente(clienteSelecionado)}
                      className="flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold text-blue-700 bg-blue-100 hover:bg-blue-200 transition-colors border border-blue-300 shadow-2xs cursor-pointer"
                      title="Editar dados cadastrais deste cliente"
                    >
                      <Pencil className="w-2.5 h-2.5 text-blue-600" />
                      <span>Editar</span>
                    </button>
                    <button
                      id="btn-change-client-pdv"
                      type="button"
                      onClick={() => {
                        setClienteSelecionado(null);
                        setBuscaCliente('');
                        window.setTimeout(() => document.getElementById('input-search-client')?.focus(), 0);
                      }}
                      className="text-[10px] text-slate-500 hover:text-rose-600 font-semibold px-1 py-0.5 transition-colors cursor-pointer"
                      title="Desmarcar cliente"
                    >
                      Trocar
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-slate-700 pt-1 border-t border-blue-200/60 flex items-start gap-1">
                  <MapPin className="w-3 h-3 text-blue-600 shrink-0 mt-0.5" />
                  <div className="leading-tight">
                    <span>
                      {clienteSelecionado.endereco}, {clienteSelecionado.numero}
                      {clienteSelecionado.complemento ? ` (${clienteSelecionado.complemento})` : ''} -{' '}
                      <strong>{clienteSelecionado.bairroNome}</strong>
                    </span>
                    {clienteSelecionado.referencia && (
                      <div className="text-[10px] text-amber-800 font-medium mt-0.5">
                        Ref: {clienteSelecionado.referencia}
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-[11px] text-slate-700 pt-1 border-t border-slate-200 space-y-1 leading-snug">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-semibold">{textoCascoDetalhado(clienteSelecionado)}</span>
                    {(() => {
                      const saldoCasco = unificarSaldoCasco(clienteSelecionado.vasilhamesComCliente, clienteSelecionado.vasilhamesPendentes);
                      const temCascoPendente = (saldoCasco.P13 || 0) + (saldoCasco.P20L || 0) + (saldoCasco.P45 || 0) > 0;
                      if (!temCascoPendente) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            const tipoPadrao: 'P13' | 'P20L' | 'P45' =
                              (saldoCasco.P13 || 0) > 0 ? 'P13' : (saldoCasco.P20L || 0) > 0 ? 'P20L' : 'P45';
                            setTipoCascoPdv(tipoPadrao);
                            setQtdCascoPdv(String(saldoCasco[tipoPadrao] || 1));
                            setModalCascoPdv(true);
                          }}
                          className="underline text-amber-800 hover:text-amber-950 font-semibold cursor-pointer"
                        >
                          receber casco
                        </button>
                      );
                    })()}
                    {saldoCashbackCliente > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-900 font-black text-[10px] inline-flex items-center gap-1">
                        <Gift className="w-3 h-3" /> Cashback {formatarMoeda(saldoCashbackCliente)}
                      </span>
                    )}
                  </div>
                  {(clienteSelecionado.saldoDevedor || 0) > 0 && (
                    <div>
                      <span className="text-rose-800 font-semibold">
                        Fiado {formatarMoeda(clienteSelecionado.saldoDevedor || 0)}{' '}
                        {faixaFiado(
                          diasDividaFiado(pedidos, clienteSelecionado.id, clienteSelecionado.saldoDevedor || 0),
                          clienteSelecionado.saldoDevedor || 0
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setValorFiadoPdv(Number(clienteSelecionado.saldoDevedor || 0).toFixed(2));
                          setModalReceberFiadoPdv(true);
                        }}
                        className="ml-1.5 underline text-slate-700 hover:text-slate-950 cursor-pointer font-bold"
                      >
                        receber
                      </button>
                    </div>
                  )}
                  {clienteSelecionado.pedidoRecorrente?.ativo && (
                    <div>
                      {recorrenciaDisponivelHoje(
                        clienteSelecionado.pedidoRecorrente,
                        pedidos,
                        clienteSelecionado.id,
                        fusoDaEmpresa(empresa)
                      ) ? (
                        <button
                          type="button"
                          onClick={handleCarregarRecorrencia}
                          className="underline text-amber-900 font-semibold cursor-pointer"
                        >
                          {textoPedidoRecorrente(clienteSelecionado.pedidoRecorrente)} · carregar
                        </button>
                      ) : (
                        <span className="text-slate-600">{textoPedidoRecorrente(clienteSelecionado.pedidoRecorrente)}</span>
                      )}
                    </div>
                  )}
                </div>

                {ultimosPedidosCliente.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">Últimos pedidos ({ultimosPedidosCliente.length}):</span>
                      <button
                        type="button"
                        onClick={handleFixarRecorrencia}
                        className="text-slate-600 hover:text-slate-950 underline cursor-pointer text-[10px]"
                        title="Guardar o último pedido para recorrência semanal"
                      >
                        Fixar semana
                      </button>
                    </div>
                    {ultimosPedidosCliente.map((pedHist) => (
                      <div key={pedHist.id} className="flex items-center justify-between gap-2 bg-white/70 px-2 py-1 rounded-lg border border-blue-200/70">
                        <span className="text-slate-700 truncate">
                          <strong className="font-mono">{pedHist.codigo}</strong>:{' '}
                          {pedHist.itens.map((i) => `${i.quantidade}x ${nomeItemComCodigo(i, produtos)}`).join(', ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRepetirUltimoPedido(pedHist)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] cursor-pointer shrink-0"
                          title="Repetir este pedido em 1 clique"
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                          <span>Repetir</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2 bg-amber-50/80 border border-amber-200/90 rounded-xl text-[11px] text-amber-900 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                <span>Busque o cliente pelo telefone para iniciar o pedido.</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          {/* ITENS E ENTREGA */}
          <div className="bg-[#eaecf0] p-3.5 rounded-2xl border border-slate-300/80 shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-300/60">
              <div className="flex items-center gap-1.5">
                <ShoppingCart className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm">2. Itens e entrega</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={abrirCatalogoProdutos}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-black text-[11px]"
                >
                  <Package className="w-3 h-3" />
                  Produtos
                  <span className="font-mono text-[10px] opacity-80">F4</span>
                </button>
                <span className="px-2 py-0.2 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                  {carrinho.reduce((acc, it) => acc + it.quantidade, 0)} itens
                </span>
                {carrinho.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmDialog({
                        titulo: 'Limpar Carrinho?',
                        mensagem: 'Deseja limpar todos os itens do carrinho atual?',
                        textoConfirmar: 'Limpar Carrinho',
                        variante: 'aviso',
                      });
                      if (ok) {
                        setCarrinho([]);
                      }
                    }}
                    className="text-[10px] text-slate-500 hover:text-rose-600 font-semibold transition-colors px-1 cursor-pointer"
                    title="Limpar carrinho"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Cart Items List */}
            {carrinho.length === 0 ? (
              <div className="py-5 text-center text-slate-400 space-y-1 border border-dashed border-slate-300 rounded-xl bg-slate-100/60">
                <Package className="w-5 h-5 mx-auto stroke-1" />
                <p className="text-xs font-medium text-slate-600">Carrinho vazio.</p>
                <button
                  type="button"
                  onClick={abrirCatalogoProdutos}
                  className="text-[11px] font-black text-blue-700 hover:text-blue-900 underline"
                >
                  Abrir produtos (F4)
                </button>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[min(560px,calc(100vh-320px))] overflow-y-auto pr-1">
                {carrinho.map((item, idx) => {
                  const temCascoItem = temVasilhames && item.produto.tipoVasilhame !== 'NENHUM';
                  const linha = precoDaLinha(item.produto, item.tipoVenda, item.quantidade);
                  const precoUnit = linha.preco;
                  const itemSubtotal = precoUnit * item.quantidade;

                  return (
                    <div
                      key={idx}
                      className="p-2 rounded-xl bg-slate-100 border border-slate-300/80 flex items-center justify-between gap-1 text-xs shadow-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900 truncate text-[11px]">{rotuloProduto(item.produto)}</div>
                        <div className="text-[10px] text-slate-500">
                          {temCascoItem && (
                            <>
                              <span
                                className={`font-bold ${
                                  item.tipoVenda === 'COMPLETO' ? 'text-amber-700' : 'text-blue-700'
                                }`}
                              >
                                {item.tipoVenda === 'COMPLETO' ? 'COMPLETO' : 'RECARGA'}
                              </span>{' '}
                              •{' '}
                            </>
                          )}
                          {formatarMoeda(precoUnit)}
                          {linha.promocao ? ` · ${linha.promocao.nome}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <div className="flex items-center border border-slate-300 rounded-lg bg-[#eaecf0] overflow-hidden">
                          <button
                            onClick={() => alterarQuantidade(idx, -1)}
                            className="px-1.5 py-0.5 text-slate-600 hover:bg-slate-200 transition-colors"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="px-1.5 font-bold text-slate-900 text-xs">{item.quantidade}</span>
                          <button
                            onClick={() => alterarQuantidade(idx, 1)}
                            className="px-1.5 py-0.5 text-slate-600 hover:bg-slate-200 transition-colors"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <span className="font-bold font-mono text-slate-900 w-12 text-right text-[11px]">
                          {formatarMoeda(itemSubtotal)}
                        </span>
                        <button
                          onClick={() => removerDoCarrinho(idx)}
                          className="text-slate-400 hover:text-rose-600 p-0.5 transition-colors cursor-pointer"
                          title="Remover item"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Agendamento de Entrega */}
            {temDelivery ? (
              <div className="space-y-1.5 pt-1.5 border-t border-slate-300/60 text-xs">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 text-[11px] flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Entrega:</span>
                  </label>
                  <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg border border-slate-300/70">
                    <button
                      type="button"
                      onClick={() => {
                        setTipoEntrega('IMEDIATA');
                        if (clienteSelecionado && (Number(taxaEntrega) || 0) === 0) {
                          const b = bairros.find((x) => x.id === clienteSelecionado.bairroId);
                          if (b) setTaxaEntrega(String(b.taxaEntrega ?? 0));
                        }
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                        tipoEntrega === 'IMEDIATA'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      ⚡ Imediata
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTipoEntrega('AGENDADA');
                        if (clienteSelecionado && (Number(taxaEntrega) || 0) === 0) {
                          const b = bairros.find((x) => x.id === clienteSelecionado.bairroId);
                          if (b) setTaxaEntrega(String(b.taxaEntrega ?? 0));
                        }
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                        tipoEntrega === 'AGENDADA'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      ⏰ Agendada
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTipoEntrega('RETIRADA_BALCAO');
                        setTaxaEntrega('0');
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                        tipoEntrega === 'RETIRADA_BALCAO'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      🏪 Balcão
                    </button>
                  </div>
                </div>

                {tipoEntrega === 'RETIRADA_BALCAO' ? (
                  <div className="p-2 rounded-xl bg-emerald-50/90 border border-emerald-200 flex items-center justify-between text-[11px] text-emerald-900 shadow-2xs">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Store className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Retirada no balcão (sem motoboy)</span>
                    </div>
                    <span className="font-bold text-[10px] bg-emerald-100 border border-emerald-300 px-2 py-0.2 rounded text-emerald-800">
                      Baixa Direta
                    </span>
                  </div>
                ) : tipoEntrega === 'IMEDIATA' ? (
                  <div className="p-2 rounded-xl bg-blue-50/80 border border-blue-200 flex items-center justify-between text-[11px] text-blue-900 shadow-2xs">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Clock className="w-3 h-3 text-blue-600 shrink-0" />
                      <span>Despacho imediato</span>
                    </div>
                    <span className="font-bold text-[10px] bg-blue-100 border border-blue-200 px-2 py-0.2 rounded text-blue-800 font-mono">
                      ~{previsao.min}-{previsao.max} min
                    </span>
                  </div>
                ) : (
                  <div className="p-2 rounded-xl bg-amber-50/80 border border-amber-200/90 space-y-1.5 text-xs shadow-2xs">
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-bold text-amber-900 mb-0.5">Data:</label>
                        <input
                          id="input-data-entrega-agendada"
                          type="date"
                          value={dataEntregaAgendada}
                          onChange={(e) => setDataEntregaAgendada(e.target.value)}
                          className="w-full px-2 py-1 rounded-lg border border-amber-300 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 bg-slate-50 focus:bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-900 mb-0.5">Horário:</label>
                        <input
                          id="input-hora-entrega-agendada"
                          type="time"
                          value={horaEntregaAgendada}
                          onChange={(e) => setHoraEntregaAgendada(e.target.value)}
                          className="w-full px-2 py-1 rounded-lg border border-amber-300 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 bg-slate-50 focus:bg-white text-slate-900"
                        />
                      </div>
                    </div>
                    {avisoFeriado && <p className="text-[10px] font-bold text-amber-900">{avisoFeriado}</p>}
                  </div>
                )}
                {tipoEntrega !== 'RETIRADA_BALCAO' &&
                  regrasOp.turnoEntregadorNoPdvDelivery !== 'LIVRE' &&
                  entregadoresComTurnoAberto.length === 0 && (
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-300 flex items-center gap-1.5 text-[11px] text-amber-900 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      {regrasOp.turnoEntregadorNoPdvDelivery === 'BLOQUEAR'
                        ? 'Nenhum entregador com turno aberto. Abra um turno para emitir pedidos Delivery.'
                        : 'Nenhum entregador com turno aberto. Ao emitir, você confirmará o envio para aguardar no Kanban.'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="pt-1.5 border-t border-slate-300/60">
                <div className="p-2 rounded-xl bg-emerald-50/90 border border-emerald-200 flex items-center justify-between text-[11px] text-emerald-900 shadow-2xs">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Store className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Venda Direta no Balcão (Retirada Imediata)</span>
                  </div>
                  <span className="font-bold text-[10px] bg-emerald-100 border border-emerald-300 px-2 py-0.2 rounded text-emerald-800">
                    Baixa Direta
                  </span>
                </div>
              </div>
            )}

            {temDelivery && (
              <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-300/60">
                <span className="font-bold text-slate-700">Taxa de entrega:</span>
                <input
                  id="input-taxa-entrega"
                  type="number"
                  step="0.5"
                  min="0"
                  value={taxaEntrega}
                  onChange={(e) => setTaxaEntrega(e.target.value)}
                  className="w-20 px-1.5 py-1 rounded-lg border border-slate-300 text-xs font-mono font-bold bg-slate-50 text-slate-900"
                />
              </div>
            )}
            <div>
              <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Obs. da entrega:</label>
              <input
                id="input-observacoes-pedido"
                type="text"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value.toUpperCase())}
                placeholder="Ex: interfone, portão azul..."
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] bg-slate-50 text-slate-900"
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-600 pt-1 border-t border-slate-300/60">
              <span>Itens {formatarMoeda(subtotal)}</span>
              {temDelivery && (
                <span>{valorTaxaEntrega === 0 ? 'Taxa grátis' : `Taxa ${formatarMoeda(valorTaxaEntrega)}`}</span>
              )}
            </div>
          </div>

          {/* PAGAMENTO */}
          <div className="bg-[#eaecf0] p-3.5 rounded-2xl border border-slate-300/80 shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-300/60">
              <div className="flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm">3. Pagamento</h3>
              </div>
              <span className="text-[10px] font-mono text-slate-500">F8</span>
            </div>

            <div id="pdv-secao-pagamento" className="space-y-1.5 text-xs">
              <div className="flex items-center justify-end mb-1">
                <button
                  type="button"
                  onClick={() => {
                    const novoModo = !modoMultiploPagamento;
                    setModoMultiploPagamento(novoModo);
                    if (novoModo) {
                      if (
                        pagamentosMultiplos.length === 0 ||
                        (pagamentosMultiplos.length === 1 && Number(pagamentosMultiplos[0].valor || 0) <= 0)
                      ) {
                        setPagamentosMultiplos([
                          { id: 'pg_1', forma: formaPagamento, valor: total, trocoPara: trocoPara ? Number(trocoPara) : undefined },
                        ]);
                      }
                    }
                  }}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    modoMultiploPagamento
                      ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                      : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  <Split className="w-2.5 h-2.5" />
                  <span>{modoMultiploPagamento ? '✓ Dividido' : '+ Dividir'}</span>
                </button>
              </div>

              {!modoMultiploPagamento ? (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['DINHEIRO', 'Dinheiro'],
                        ['PIX', 'Pix'],
                        ['CARTAO_DEBITO', 'Débito'],
                        ['CARTAO_CREDITO', 'Crédito'],
                        ['A_PRAZO_FIADO', 'Fiado'],
                        ['VALE_PRE_PAGO', 'Vale Pré-Pago'],
                      ] as const
                    ).map(([tipo, label]) => (
                      <button
                        key={tipo}
                        type="button"
                        onClick={() => setFormaPagamento(tipo)}
                        className={`px-1 py-1 rounded-lg text-[10px] font-bold transition-all border cursor-pointer ${
                          formaPagamento === tipo
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {formaPagamento === 'DINHEIRO' && (
                    <div className="p-2 rounded-xl bg-emerald-50/90 border border-emerald-200 flex items-center justify-between gap-1 shadow-2xs">
                      <span className="text-emerald-900 font-bold text-[11px]">Troco p/:</span>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-emerald-800">R$</span>
                        <input
                          id="input-troco-para"
                          type="number"
                          value={trocoPara}
                          onChange={(e) => setTrocoPara(e.target.value)}
                          placeholder={total > 0 ? String(Math.ceil(total / 10) * 10) : '0'}
                          className="w-16 px-1.5 py-0.5 rounded-lg border border-emerald-300 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 bg-slate-50 focus:bg-white text-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5 p-2 rounded-xl bg-purple-50/70 border border-purple-200 shadow-2xs">
                  <div className="flex items-center justify-between text-[10px] font-bold text-purple-900">
                    <span>Valores:</span>
                    <span className="font-mono">{formatarMoeda(total)}</span>
                  </div>
                  {pagamentosMultiplos.map((item, idx) => (
                    <div key={item.id || idx} className="p-1.5 rounded-lg bg-[#eaecf0] border border-purple-200 space-y-1">
                      <div className="flex items-center gap-1">
                        <select
                          value={item.forma}
                          onChange={(e) => handleAlterarPagamentoItem(idx, 'forma', e.target.value as FormaPagamento)}
                          className="px-1 py-0.5 rounded border border-slate-300 text-[10px] font-bold bg-slate-50 text-slate-900"
                        >
                          <option value="DINHEIRO">Dinheiro</option>
                          <option value="PIX">Pix</option>
                          <option value="CARTAO_DEBITO">Débito</option>
                          <option value="CARTAO_CREDITO">Crédito</option>
                          <option value="A_PRAZO_FIADO">Fiado</option>
                          <option value="VALE_PRE_PAGO">Vale Pré-Pago</option>
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          value={item.valor || ''}
                          onChange={(e) => handleAlterarPagamentoItem(idx, 'valor', parseFloat(e.target.value) || 0)}
                          placeholder="0,00"
                          className="flex-1 px-1 py-0.5 rounded border border-slate-300 bg-slate-50 text-slate-900 text-[10px] font-mono font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => handlePreencherRestante(idx)}
                          className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 text-[9px] font-bold border border-purple-300 cursor-pointer"
                        >
                          Resto
                        </button>
                        {pagamentosMultiplos.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoverFormaPagamento(idx)}
                            className="p-0.5 text-rose-600 hover:text-rose-800 cursor-pointer"
                            title="Remover linha"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {item.forma === 'DINHEIRO' && (
                        <div className="flex items-center justify-between text-[10px] text-emerald-900 pt-0.5 border-t border-purple-200/60">
                          <span className="font-semibold">Troco p/ (R$):</span>
                          <input
                            type="number"
                            step="1"
                            value={item.trocoPara || ''}
                            onChange={(e) =>
                              handleAlterarPagamentoItem(
                                idx,
                                'trocoPara',
                                e.target.value ? Number(e.target.value) : undefined
                              )
                            }
                            placeholder="Opcional"
                            className="w-20 px-1.5 py-0.5 rounded border border-emerald-300 bg-white text-slate-900 text-[10px] font-mono font-bold"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleAddFormaPagamento('PIX')}
                    className="text-[10px] font-bold text-purple-700 hover:text-purple-900 cursor-pointer"
                  >
                    + Adicionar forma
                  </button>
                </div>
              )}
            </div>

            {/* Cupom & Resgate Cashback */}
            <div className="space-y-1.5 pt-1.5 border-t border-slate-300/60 text-xs">
              <div className="flex items-center gap-1">
                <div className="relative flex-1">
                  <Ticket className="w-3 h-3 text-indigo-600 absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cupomCodigoInput}
                    onChange={(e) => setCupomCodigoInput(e.target.value.toUpperCase())}
                    placeholder="Cupom de desconto..."
                    disabled={Boolean(cupomAplicado)}
                    className="w-full pl-6 pr-2 py-1 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-[10px] font-bold uppercase"
                  />
                </div>
                {cupomAplicado ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCupomAplicado(null);
                      setCupomCodigoInput('');
                    }}
                    className="px-2 py-1 rounded-lg bg-rose-100 text-rose-700 font-bold text-[10px] cursor-pointer"
                  >
                    Remover
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={validandoCupom || !cupomCodigoInput.trim()}
                    onClick={handleAplicarCupom}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] disabled:opacity-50 cursor-pointer"
                  >
                    {validandoCupom ? '...' : 'Aplicar'}
                  </button>
                )}
              </div>

              {saldoCashbackCliente > 0 && (
                <label className="flex items-center justify-between p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 cursor-pointer text-[10px]">
                  <span className="flex items-center gap-1.5 font-bold text-emerald-900">
                    <input
                      type="checkbox"
                      checked={usarCashback}
                      onChange={(e) => setUsarCashback(e.target.checked)}
                    />
                    <Gift className="w-3 h-3 text-emerald-600" />
                    Usar saldo Cashback ({formatarMoeda(saldoCashbackCliente)})
                  </span>
                  {usarCashback && valorCashbackUsado > 0 && (
                    <span className="font-mono font-black text-emerald-700">
                      -{formatarMoeda(valorCashbackUsado)}
                    </span>
                  )}
                </label>
              )}
            </div>

            <div className="space-y-1.5 pt-1.5 border-t border-slate-300/60">
              <div>
                <label className="block font-bold text-slate-700 mb-0.5 text-[10px]">Desconto (R$):</label>
                <input
                  id="input-desconto-pedido"
                  type="number"
                  min="0"
                  value={desconto}
                  onChange={(e) => setDesconto(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-1.5 py-1 rounded-lg border border-slate-300 text-xs font-mono font-bold bg-slate-50 text-slate-900"
                />
              </div>

              {/* Totais Breakdown */}
              <div className="p-2.5 rounded-xl bg-slate-100/90 border border-slate-300/80 space-y-1 font-mono text-xs shadow-2xs">
                <div className="flex justify-between text-slate-600 text-[10px]">
                  <span>Subtotal:</span>
                  <span className="font-bold text-slate-800">{formatarMoeda(subtotal)}</span>
                </div>
                {temDelivery && (
                  <div className="flex justify-between text-slate-600 text-[10px]">
                    <span>Taxa:</span>
                    <span className={valorTaxaEntrega === 0 ? 'text-emerald-700 font-bold' : 'text-slate-900 font-bold'}>
                      {valorTaxaEntrega === 0 ? 'Grátis' : `+ ${formatarMoeda(valorTaxaEntrega)}`}
                    </span>
                  </div>
                )}
                {valorDesconto > 0 && (
                  <div className="flex justify-between text-rose-600 text-[10px] font-bold">
                    <span>Desconto:</span>
                    <span>- {formatarMoeda(valorDesconto)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center font-bold text-slate-900 pt-1.5 border-t border-slate-300">
                  <span className="text-sm">TOTAL</span>
                  <span className="text-2xl text-slate-950 font-black tracking-tight">{formatarMoeda(total)}</span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 text-[12px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={imprimirAoGravar}
                  onChange={(e) => {
                    setImprimirAoGravar(e.target.checked);
                    try {
                      localStorage.setItem('pdv-imprimir', e.target.checked ? '1' : '0');
                    } catch {
                      /* preferência local */
                    }
                  }}
                />
                Imprimir comanda
              </label>
              <button
                id="btn-finalizar-pedido"
                disabled={salvando || !clienteSelecionado || carrinho.length === 0}
                onClick={() => handleFinalizarPedido(imprimirAoGravar)}
                className="w-full flex items-center justify-center gap-1.5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-sm transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{salvando ? 'Gravando...' : 'Gravar'}</span>
                <span className="text-[11px] font-semibold opacity-80">Enter</span>
              </button>
            </div>
          </div>
          </div>
        </div>

        {modalProdutosAberto && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs"
          onClick={() => setModalProdutosAberto(false)}
        >
          <div
            className="bg-[#eaecf0] border border-slate-300 text-slate-900 w-full max-w-5xl max-h-[90vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setModalProdutosAberto(false);
                return;
              }
              if (e.key === 'F4') {
                e.preventDefault();
                (document.getElementById('input-busca-produto') as HTMLInputElement | null)?.focus();
                return;
              }
              const alvo = e.target as HTMLElement | null;
              const naBusca = alvo?.id === 'input-busca-produto';
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (naBusca || (alvo?.tagName !== 'INPUT' && alvo?.tagName !== 'TEXTAREA' && alvo?.tagName !== 'SELECT'))) {
                e.preventDefault();
                const ids = produtosFiltrados.map((p) => p.id);
                if (ids.length === 0) return;
                const atual = Math.max(0, ids.indexOf(produtoDestacadoId || ''));
                const proximo = e.key === 'ArrowDown' ? Math.min(ids.length - 1, atual + 1) : Math.max(0, atual - 1);
                const id = ids[proximo];
                setProdutoDestacadoId(id);
                document.getElementById(`pdv-prod-${id}`)?.scrollIntoView({ block: 'nearest' });
              }
            }}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="font-black text-sm">Produtos do pedido</h3>
                <p className="text-[11px] text-slate-300">↑↓ escolhe · Tab quantidade · Enter inclui · Esc fecha</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {!exibirSemEstoque && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                    Ocultando sem estoque
                  </span>
                )}
                {reservasOutrasCaixas > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-200 border border-violet-400/30">
                    {reservasOutrasCaixas} reserva(s) em outros caixas
                  </span>
                )}
                {reservaExpiraEm && carrinho.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/30">
                    Carrinho reservado
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500/20 text-blue-200 border border-blue-400/30">
                  {produtosFiltrados.length} disp.
                </span>
                <button type="button" onClick={() => setModalProdutosAberto(false)} className="text-slate-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-5 min-h-0 flex-1">
            <div className="lg:col-span-3 p-3 space-y-3 overflow-hidden flex flex-col min-h-0">

            {/* Tabela de Preço + Busca de Produto */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 px-2.5 py-1.5 rounded-xl border border-slate-200">
              <span className="text-[11px] font-black text-slate-600">Tabela de Preço:</span>
              <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200">
                {(['DELIVERY', 'BALCAO', 'ATACADO'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTabelaPreco(tab)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-all cursor-pointer ${
                      tabelaPreco === tab
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab === 'DELIVERY' ? 'Delivery' : tab === 'BALCAO' ? 'Balcão' : 'Atacado'}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Search Input Bar (suporta Enter para código de barras/SKU exato) */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                id="input-busca-produto"
                type="text"
                value={buscaProduto}
                onChange={(e) => setBuscaProduto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  e.stopPropagation();
                  const q = buscaProduto.trim().toLowerCase();
                  const exato = q
                    ? produtos.find(
                        (p) =>
                          p.codigo.toLowerCase() === q ||
                          (p.codigoBarras && p.codigoBarras.toLowerCase() === q)
                      )
                    : null;
                  const alvo = exato || produtoEmDestaque || produtosFiltrados[0];
                  if (alvo) confirmarInclusaoProduto(alvo);
                }}
                placeholder="Buscar produto, código ou EAN..."
                className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
              />
              {buscaProduto && (
                <button
                  type="button"
                  onClick={() => setBuscaProduto('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600"
                  title="Limpar pesquisa"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Category Filter Tabs */}
            <div className="overflow-x-auto pb-1">
              <SegmentedTabs
                tabs={tabsCategorias}
                activeTab={categoriaAtiva}
                onChange={(tab) => setCategoriaAtiva(tab)}
                size="sm"
              />
            </div>

            {/* Filtros adicionais da loja */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'TODOS', label: 'Estoque: todos' },
                  { id: 'COM_ESTOQUE', label: 'Com estoque' },
                  { id: 'SEM_ESTOQUE', label: 'Sem estoque' },
                  { id: 'BAIXO', label: 'Estoque baixo' },
                ] as const
              )
                .filter((opt) => exibirSemEstoque || opt.id !== 'SEM_ESTOQUE')
                .map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFiltroEstoqueLoja(opt.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                      filtroEstoqueLoja === opt.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}

              {temProducao && (
                <select
                  value={filtroTipoLoja}
                  onChange={(e) => setFiltroTipoLoja(e.target.value as typeof filtroTipoLoja)}
                  className="px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-300 bg-white text-slate-700"
                  title="Filtrar por tipo de item"
                >
                  <option value="TODOS">Tipo: todos</option>
                  <option value="REVENDA">Revenda</option>
                  <option value="PRODUTO_FINAL">Produto final</option>
                </select>
              )}

              <select
                value={ordenacaoLoja}
                onChange={(e) => setOrdenacaoLoja(e.target.value as typeof ordenacaoLoja)}
                className="px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-300 bg-white text-slate-700"
                title="Ordenar catálogo"
              >
                <option value="NOME">Ordenar: nome</option>
                <option value="PRECO_ASC">Preço ↑</option>
                <option value="PRECO_DESC">Preço ↓</option>
                <option value="ESTOQUE">Estoque disponível</option>
              </select>
            </div>

            {/* Products Vertical List */}
            {produtosFiltrados.length === 0 ? (
              produtos.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-3 border-2 border-dashed border-amber-300 rounded-2xl bg-amber-50/50">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                    <Package className="w-5 h-5 stroke-[2]" />
                  </div>
                  <div>
                    <h5 className="text-xs font-black text-slate-900">Nenhum produto cadastrado</h5>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Cadastre produtos (salgadinhos, bebidas, gás, água) ou insumos na Central de Cadastros para iniciar suas vendas.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTab('cad_produtos')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs transition-all shadow-xs active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>+ Cadastrar Produtos Agora</span>
                  </button>
                </div>
              ) : (
                <div className="py-8 text-center text-slate-400 space-y-1.5 border border-dashed border-slate-300 rounded-2xl bg-slate-100/60">
                  <Package className="w-6 h-6 mx-auto stroke-1 text-slate-400" />
                  <p className="text-xs font-semibold text-slate-600">Nenhum produto encontrado nesta categoria/filtro.</p>
                </div>
              )
            ) : (
              <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1">
                {produtosFiltrados.map((prod) => {
                  const temCasco = temVasilhames && prod.tipoVasilhame !== 'NENHUM';
                  const precoLista = precoDaLinha(prod, 'RECARGA', 1).preco;
                  const destacado = produtoDestacadoId === prod.id;
                  const infoEstoque = estoqueDisponivelMap.get(prod.id);
                  const disponivel = infoEstoque?.disponivel ?? (Number(prod.estoqueCheio) || 0);
                  const comprometido = infoEstoque?.comprometido ?? 0;
                  const semEstoque = disponivel <= 0;
                  const estoqueBaixo = !semEstoque && disponivel <= Number(prod.estoqueMinimo || 5);

                  return (
                    <div
                      key={prod.id}
                      id={`pdv-prod-${prod.id}`}
                      role="option"
                      aria-selected={destacado}
                      onClick={() => focarQuantidadeProduto(prod)}
                      className={`p-2.5 rounded-xl border transition-all flex flex-col justify-between gap-1.5 shadow-2xs cursor-pointer ${
                        destacado
                          ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-400/50'
                          : semEstoque
                          ? 'border-rose-200 bg-rose-50/50 opacity-80'
                          : prod.maisUtilizado
                          ? 'border-amber-300 bg-amber-50/40 hover:border-amber-400 hover:bg-amber-50/60'
                          : 'border-slate-300/80 bg-slate-100/90 hover:border-blue-400 hover:bg-slate-200/60'
                      }`}
                    >
                      <div>
                        {/* Header: Title, Favorite Star, Code */}
                        <div className="flex items-start justify-between gap-1">
                          <div className="min-w-0 flex-1">
                            <div className="font-black text-slate-900 text-xs leading-tight truncate">
                              {prod.nome}
                            </div>
                            {rotuloPromocao(promocoesEmpresa, prod.id, hojeComercial) && (
                              <p className="text-[10px] font-bold text-emerald-700 truncate">
                                {rotuloPromocao(promocoesEmpresa, prod.id, hojeComercial)}
                              </p>
                            )}
                            <div className="flex items-center flex-wrap gap-1 mt-0.5 text-[9px]">
                              {prod.marca && (
                                <span className="px-1 py-0.2 rounded bg-slate-200 text-slate-700 font-bold border border-slate-300/60">
                                  {prod.marca}
                                </span>
                              )}
                              {prod.unidadeMedida && (
                                <span className="px-1 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                                  {prod.unidadeMedida}
                                </span>
                              )}
                              {prod.ehCombo && (
                                <span className="px-1 py-0.2 rounded bg-purple-100 text-purple-800 border border-purple-200 font-black inline-flex items-center gap-0.5">
                                  <Layers className="w-2.5 h-2.5" /> COMBO
                                </span>
                              )}
                              {semEstoque && (
                                <span className="px-1 py-0.2 rounded bg-rose-100 text-rose-700 border border-rose-200 font-bold">
                                  Sem disponível
                                </span>
                              )}
                              {estoqueBaixo && (
                                <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                                  Estoque baixo
                                </span>
                              )}
                              {comprometido > 0 && (
                                <span className="px-1 py-0.2 rounded bg-violet-100 text-violet-800 border border-violet-200 font-bold">
                                  {comprometido} comprometido
                                </span>
                              )}
                            </div>
                            {prod.ehCombo && prod.itensCombo && prod.itensCombo.length > 0 && (
                              <p className="text-[9px] text-purple-700 truncate mt-0.5">
                                Kit: {prod.itensCombo.map((c) => `${c.quantidade}x ${c.produtoNome || c.produtoId}`).join(' + ')}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleFavorito(e, prod.id);
                              }}
                              className={`p-0.5 rounded transition-colors ${
                                prod.maisUtilizado
                                  ? 'text-amber-500 bg-amber-100/80'
                                  : 'text-slate-400 hover:text-amber-500'
                              }`}
                              title={prod.maisUtilizado ? 'Favorito' : 'Marcar favorito'}
                            >
                              <Star className={`w-3 h-3 ${prod.maisUtilizado ? 'fill-amber-400' : ''}`} />
                            </button>
                            <span className="px-1 py-0.2 rounded text-[9px] font-mono font-bold bg-slate-200 text-slate-700">
                              {prod.codigo}
                            </span>
                          </div>
                        </div>

                        {/* Stock details */}
                        <div className="text-[10px] text-slate-600 mt-1 flex items-center justify-between gap-1">
                          <span className="flex items-center gap-1 flex-wrap">
                            <span>
                              Disponível:{' '}
                              <strong className={`font-bold ${estoqueBaixo || semEstoque ? 'text-rose-600' : 'text-emerald-700'}`}>
                                {disponivel}
                              </strong>
                              <span className="text-slate-400 font-medium"> / físico {prod.estoqueCheio}</span>
                            </span>
                            {disponivel <= 0 ? (
                              <span className="px-1 py-0.2 rounded bg-rose-100 text-rose-700 font-black text-[9px]">Zerado</span>
                            ) : estoqueBaixo ? (
                              <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[9px]">Baixo</span>
                            ) : null}
                          </span>
                          {temCasco && (
                            <span>
                              Vazios: <strong className="text-amber-700 font-bold">{prod.estoqueVazio}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-1.5 border-t border-slate-300/60 flex items-center justify-between text-[11px]">
                        <span className="font-mono font-black text-slate-900">{formatarMoeda(precoLista)}</span>
                        {temCasco && prod.permiteVendaCasco && (
                          <span className="text-[10px] font-bold text-amber-800">
                            +casco {formatarMoeda(precoDaLinha(prod, 'COMPLETO', 1).preco)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
            <aside className="lg:col-span-2 border-t lg:border-t-0 lg:border-l border-slate-300 bg-white p-4 flex flex-col gap-3 overflow-y-auto">
              {produtoEmDestaque ? (
                (() => {
                  const comCasco = temVasilhames && produtoEmDestaque.permiteVendaCasco && produtoEmDestaque.tipoVasilhame !== 'NENHUM';
                  const tipo = comCasco ? tipoInclusao : 'RECARGA';
                  const qtdNum = Number(String(qtdInclusao).replace(',', '.'));
                  const qtdValida = Number.isFinite(qtdNum) && qtdNum > 0 ? qtdNum : 0;
                  const linha = precoDaLinha(produtoEmDestaque, tipo, qtdValida || 1);
                  return (
                    <>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Incluir no pedido</p>
                        <h4 className="font-black text-slate-900 text-sm leading-tight">{rotuloProduto(produtoEmDestaque)}</h4>
                        <p className="text-[11px] text-slate-600 mt-1">
                          Disponível {obterDisponivel(produtoEmDestaque.id)} (físico {produtoEmDestaque.estoqueCheio}) ·{' '}
                          {produtoEmDestaque.unidadeMedida || 'UN'}
                        </p>
                      </div>
                      {comCasco && (
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => setTipoInclusao('RECARGA')}
                            className={`rounded-lg px-2 py-1.5 text-[11px] font-black ${tipoInclusao === 'RECARGA' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}
                          >
                            Recarga {formatarMoeda(precoDaLinha(produtoEmDestaque, 'RECARGA', qtdValida || 1).preco)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setTipoInclusao('COMPLETO')}
                            className={`rounded-lg px-2 py-1.5 text-[11px] font-black ${tipoInclusao === 'COMPLETO' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'}`}
                          >
                            + Casco {formatarMoeda(precoDaLinha(produtoEmDestaque, 'COMPLETO', qtdValida || 1).preco)}
                          </button>
                        </div>
                      )}
                      <label className="block">
                        <span className="block text-[11px] font-bold text-slate-700 mb-1">Quantidade</span>
                        <input
                          id="input-qtd-produto"
                          type="number"
                          min="0.001"
                          step="any"
                          value={qtdInclusao}
                          onChange={(e) => setQtdInclusao(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            e.preventDefault();
                            e.stopPropagation();
                            confirmarInclusaoProduto(produtoEmDestaque);
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-lg font-black font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </label>
                      <div className="rounded-xl bg-slate-100 border border-slate-200 p-3 space-y-1 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span>Valor unitário</span>
                          <span className="font-mono font-black text-slate-900">{formatarMoeda(linha.preco)}</span>
                        </div>
                        <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                          <span className="font-bold text-slate-800">Total da linha</span>
                          <span className="font-mono font-black text-xl text-slate-950">{formatarMoeda(linha.preco * qtdValida)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => confirmarInclusaoProduto(produtoEmDestaque)}
                        className="mt-auto w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-sm"
                      >
                        Adicionar ao pedido
                      </button>
                    </>
                  );
                })()
              ) : (
                <p className="text-xs text-slate-500">Nenhum produto nesta busca. Ajuste o filtro ou cadastre o item.</p>
              )}
            </aside>
            </div>
          </div>
        </div>
        )}

        {/* COLUNA 3: KANBAN EM TEMPO REAL & ESTIMATIVA DE TEMPO DE ENTREGA */}
        {kanbanAtivo && (
          <div className="lg:col-span-4 space-y-3.5">
            {/* WIDGET ESTIMATIVA DE TEMPO DE ENTREGA */}
            <div className="p-3.5 rounded-2xl border border-amber-300 bg-amber-50/90 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="p-1 rounded-lg bg-amber-200 text-amber-900 animate-pulse">
                    <Timer className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-amber-950 text-xs sm:text-sm">
                      Previsão de Entrega (Tempo Real)
                    </h4>
                    <span className="text-[10px] text-amber-800 font-medium">
                      Estimativa automática calculada pela fila da base
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-sm sm:text-base font-black text-amber-950 font-mono">
                    ~{previsao.min} a {previsao.max} min
                  </div>
                  <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-md ${
                    previsao.status === 'LIVRE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : previsao.status === 'NORMAL'
                      ? 'bg-blue-100 text-blue-800'
                      : previsao.status === 'MODERADO'
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {previsao.label}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-amber-200/80 text-[10px] text-amber-900 flex-wrap gap-1.5">
                <div className="flex items-center gap-2">
                  <span><strong>{pedidosPendentes.length}</strong> pendentes na base</span>
                  <span>•</span>
                  <span><strong>{pedidosEmRota.length}</strong> em rota</span>
                  <span>•</span>
                  <span><strong>{entregadoresAtivos.length}</strong> entregadores</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {temFrota && onAbrirTurnoModal && entregadores.length > 0 && !entregadores.some((e) => Boolean(e.turnoAtivoId)) && (
                    <button
                      type="button"
                      onClick={onAbrirTurnoModal}
                      className="px-2 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] transition-colors cursor-pointer"
                      title="Abrir caixa/turno inicial de um entregador"
                    >
                      🔑 Abrir Turno de Entregador
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAplicarPrevisaoObservacao}
                    className="px-2 py-0.5 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold text-[10px] border border-amber-400 transition-colors cursor-pointer"
                    title="Inserir previsão calculada nas observações do pedido"
                  >
                    + Inserir na Obs
                  </button>
                </div>
              </div>
            </div>

            {/* QUADROS KANBAN INTEGRADOS (Pendentes e Em Rota) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Quadro 1: Pendentes na Base */}
              <div className="bg-slate-100/90 p-3 rounded-2xl border border-slate-300/80 space-y-2">
                <div className="flex items-center justify-between pb-1 border-b border-slate-300/60">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                    <h4 className="font-extrabold text-slate-900 text-xs">1. Pendentes</h4>
                  </div>
                  <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 text-[10px] font-black">
                    {pedidosPendentes.length}
                  </span>
                </div>

                {/* Barra de despacho rápido se houver pedidos selecionados */}
                {onDespacharPedidos && pedidosSelecionadosKanban.length > 0 && (
                  <div className="p-2 rounded-xl bg-blue-100/80 border border-blue-300 space-y-1.5 text-xs animate-fade-in">
                    <div className="text-[10px] font-bold text-blue-900 flex justify-between">
                      <span>{pedidosSelecionadosKanban.length} selecionado(s)</span>
                      <button
                        type="button"
                        onClick={() => setPedidosSelecionadosKanban([])}
                        className="text-slate-500 hover:text-slate-700"
                      >
                        Limpar
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      {entregadoresComTurnoAberto.length > 0 ? (
                        <select
                          value={entregadorDestinoKanban}
                          onChange={(e) => setEntregadorDestinoKanban(e.target.value)}
                          className="flex-1 px-1.5 py-1 rounded border border-blue-300 text-[10px] font-bold bg-[#eaecf0] text-slate-800"
                        >
                          {entregadoresComTurnoAberto.map((ent) => (
                            <option key={ent.id} value={ent.id}>
                              🛵 {ent.nome}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="flex-1 text-[9px] text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded font-semibold flex items-center justify-between gap-1">
                          <span>{temFrota ? 'Nenhum entregador c/ turno aberto' : 'Nenhum entregador cadastrado'}</span>
                          {temFrota && onAbrirTurnoModal && (
                            <button
                              type="button"
                              onClick={onAbrirTurnoModal}
                              className="text-[9px] bg-blue-600 text-white font-bold px-1.5 py-0.5 rounded cursor-pointer hover:bg-blue-700 shrink-0"
                            >
                              Abrir
                            </button>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={despachandoKanban || !entregadorDestinoKanban || entregadoresComTurnoAberto.length === 0}
                        onClick={() => handleDespacharKanban(false)}
                        className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] disabled:opacity-50"
                      >
                        {despachandoKanban ? '...' : 'Despachar'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Lista de pedidos pendentes */}
                <div className="space-y-1.5 max-h-[calc(100vh-340px)] overflow-y-auto pr-0.5">
                  {pedidosPendentes.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 text-xs">
                      <Clock className="w-5 h-5 mx-auto mb-1 opacity-40" />
                      Nenhum pedido pendente.
                    </div>
                  ) : (
                    pedidosPendentes.map((pedido) => {
                      const isSelected = pedidosSelecionadosKanban.includes(pedido.id);
                      const naJanela = pedidoDentroDaJanela(pedido, Date.now(), minutosAntecedenciaAgenda(empresa));
                      const atrasado = pedidoAtrasado(pedido);

                      return (
                        <div
                          key={pedido.id}
                          className={`p-2 rounded-xl bg-[#eaecf0] border transition-all shadow-2xs space-y-1 text-xs ${
                            isSelected
                              ? 'border-blue-500 ring-1 ring-blue-500/20'
                              : 'border-slate-300/80 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-1">
                              {onDespacharPedidos && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  disabled={!naJanela}
                                  onChange={() => naJanela && toggleSelecionarPedidoKanban(pedido.id)}
                                  className="w-3 h-3 rounded text-blue-600 cursor-pointer disabled:opacity-40"
                                />
                              )}
                              <span className="font-black text-slate-900 text-[11px]">{pedido.codigo}</span>
                              {!naJanela && <span className="text-[9px] font-bold text-amber-700">aguardando horário</span>}
                              {atrasado && <span className="text-[9px] font-bold text-rose-700">atrasado</span>}
                            </div>
                            <span className="text-[9px] text-slate-500 font-mono text-right">
                              {pedido.dataHoraEntregaAgendada
                                ? formatarDataHora(pedido.dataHoraEntregaAgendada)
                                : formatarDataHora(pedido.criadoEm)}
                            </span>
                          </div>

                          <div>
                            <div className="font-bold text-slate-900 text-[11px] truncate">{pedido.cliente?.nome}</div>
                            <div className="text-[10px] text-slate-600 truncate flex items-center gap-0.5">
                              <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              <span>{pedido.cliente?.bairroNome}</span>
                            </div>
                          </div>

                          <div className="pt-1 border-t border-slate-200/80 flex items-center justify-between text-[10px]">
                            <span className="font-mono font-bold text-blue-700">{formatarMoeda(pedido.total)}</span>
                            <div className="flex items-center gap-1">
                              {pedido.cliente?.telefone && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    abrirWhatsApp(
                                      pedido.cliente.telefone,
                                      gerarMensagemWhatsApp(pedido, 'CONFIRMACAO', empresa?.nomeFantasia)
                                    )
                                  }
                                  className="text-emerald-700 hover:text-emerald-900 font-bold"
                                  title="WhatsApp"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                </button>
                              )}
                              {onVisualizarComanda && (
                                <button
                                  type="button"
                                  onClick={() => onVisualizarComanda(pedido)}
                                  className="text-slate-600 hover:text-slate-900"
                                  title="Comanda"
                                >
                                  <Printer className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Quadro 2: Em Rota (Na Rua) */}
              <div className="bg-blue-50/50 p-3 rounded-2xl border border-blue-200 space-y-2">
                <div className="flex items-center justify-between pb-1 border-b border-blue-200">
                  <div className="flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-blue-600" />
                    <h4 className="font-extrabold text-slate-900 text-xs">2. Em Rota</h4>
                  </div>
                  <span className="px-1.5 py-0.2 rounded bg-blue-200 text-blue-900 text-[10px] font-black">
                    {pedidosEmRota.length}
                  </span>
                </div>

                {/* Lista de pedidos em rota */}
                <div className="space-y-1.5 max-h-[calc(100vh-340px)] overflow-y-auto pr-0.5">
                  {pedidosEmRota.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 text-xs">
                      <Truck className="w-5 h-5 mx-auto mb-1 opacity-40" />
                      Nenhum pedido em rota.
                    </div>
                  ) : (
                    pedidosEmRota.map((pedido) => (
                      <div
                        key={pedido.id}
                        className="p-2 rounded-xl bg-[#eaecf0] border border-blue-200 transition-all shadow-2xs space-y-1 text-xs"
                      >
                        <div className="flex items-start justify-between">
                          <span className="font-black text-slate-900 text-[11px]">{pedido.codigo}</span>
                          <span className="px-1 py-0.2 rounded bg-blue-100 text-blue-800 font-bold text-[9px]">
                            {pedido.entregadorNome?.split(' ')[0] || 'Entregador'}
                          </span>
                        </div>

                        <div>
                          <div className="font-bold text-slate-900 text-[11px] truncate">{pedido.cliente?.nome}</div>
                          <div className="text-[10px] text-slate-600 truncate flex items-center gap-0.5">
                            <MapPin className="w-2.5 h-2.5 text-blue-500 shrink-0" />
                            <span>{pedido.cliente?.bairroNome}</span>
                          </div>
                        </div>

                        <div className="pt-1 border-t border-slate-200/80 flex items-center justify-between text-[10px]">
                          <span className="font-mono font-bold text-blue-700">{formatarMoeda(pedido.total)}</span>
                          <div className="flex items-center gap-1">
                            {pedido.cliente?.telefone && (
                              <button
                                type="button"
                                onClick={() => abrirWhatsApp(pedido.cliente.telefone, gerarMensagemWhatsApp(pedido, 'ROTA', empresa?.nomeFantasia))}
                                className="text-emerald-700 hover:text-emerald-900 font-bold"
                                title="Avisar cliente no WhatsApp"
                              >
                                <MessageCircle className="w-3 h-3" />
                              </button>
                            )}
                            {onVisualizarComanda && (
                              <button
                                type="button"
                                onClick={() => onVisualizarComanda(pedido)}
                                className="text-slate-600 hover:text-slate-900"
                                title="Comanda"
                              >
                                <Printer className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

{/* Modal: Cadastro Rápido / Edição de Cliente */}
      {modalNovoCliente && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs"
          onClick={() => setModalNovoCliente(false)}
        >
          <div
            className="bg-[#eaecf0] border border-slate-300 text-slate-900 w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                {clienteEmEdicaoId ? (
                  <Pencil className="w-4 h-4 text-blue-400" />
                ) : (
                  <UserPlus className="w-4 h-4 text-blue-400" />
                )}
                <h3 className="font-bold text-sm">
                  {clienteEmEdicaoId ? 'Editar Dados do Cliente' : 'Cadastro Rápido de Cliente'}
                </h3>
              </div>
              <button
                onClick={() => setModalNovoCliente(false)}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSalvarClienteForm} className="p-5 flex flex-col gap-4 text-xs overflow-y-auto">
              <div className="flex gap-1 p-1 rounded-xl bg-slate-200/80">
                {([
                  ['cadastro', 'Cadastro'],
                  ['endereco', 'Endereço'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAbaClientePdv(id)}
                    className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-black ${
                      abaClientePdv === id ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col md:flex-row gap-5">
                
                {/* ESQUERDA: DADOS E ENDEREÇO (2/3) */}
                <div className={`w-full space-y-4 ${abaClientePdv === 'endereco' ? 'md:w-[60%]' : ''}`}>
                  
                  {/* Bloco 1: Identificação */}
                  <div className={`p-3.5 rounded-xl bg-blue-50/90 border border-blue-200 shadow-xs ${abaClientePdv === 'cadastro' ? '' : 'hidden'}`}>
                    <label className="font-bold text-blue-950 text-xs flex items-center gap-1.5 mb-2.5">
                      <Building2 className="w-4 h-4 text-blue-700" />
                      <span>Identificação do Cliente</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="relative">
                        <label className="block font-bold text-blue-900 mb-1">CPF / CNPJ</label>
                        <input
                          type="text"
                          value={novoCpfCnpj}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const formatted = formatarCpfCnpj(raw);
                            setNovoCpfCnpj(formatted);
                            const clean = apenasDigitos(raw);
                            if (erroCnpjInfo) setErroCnpjInfo(null);
                            if (clean.length === 14 && !consultandoCnpj) {
                              handleConsultarCnpjClientePdv(clean);
                            }
                          }}
                          placeholder="CPF ou CNPJ"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-mono font-bold text-xs shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                        {consultandoCnpj && (
                          <div className="absolute right-2 top-6 flex items-center gap-1 text-blue-700 font-bold bg-[#eaecf0] px-1 py-0.5 rounded">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block font-bold text-blue-900">Telefone *</label>
                          {infoDddPdv && (
                            <span className="text-[10px] text-emerald-600 font-bold">{infoDddPdv}</span>
                          )}
                        </div>
                        <input
                          type="text"
                          required
                          value={novoTelefone}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const formatted = formatarTelefone(raw);
                            setNovoTelefone(formatted);
                            const digitos = apenasDigitos(raw);
                            if (digitos.length >= 2) {
                              const ddd = digitos.substring(0, 2);
                              handleConsultarDddClientePdv(ddd);
                            }
                          }}
                          placeholder="(11) 99999-9999"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold text-xs shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-blue-900 mb-1">Nome / Razão Social *</label>
                        <input
                          type="text"
                          required
                          value={novoNome}
                          onChange={(e) => setNovoNome(e.target.value.toUpperCase())}
                          placeholder="Nome do cliente ou empresa"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold text-xs shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bloco 2: Endereço */}
                  <div className={`space-y-3 ${abaClientePdv === 'endereco' ? '' : 'hidden'}`}>
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-12 sm:col-span-4">
                        <label className="block font-bold text-slate-900 mb-1 flex items-center justify-between">
                          <span>CEP</span>
                          <span className="text-[9px] text-blue-700 font-bold">Auto</span>
                        </label>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={novoCep}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const formatted = formatarCep(raw);
                              setNovoCep(formatted);
                              if (erroCepInfo) setErroCepInfo(null);
                              if (statusCepInfo) setStatusCepInfo(null);
                              const clean = apenasDigitos(raw);
                              if (clean.length === 8 && !consultandoCep) {
                                handleConsultarCepClientePdv(clean);
                              }
                            }}
                            onBlur={() => {
                              if (novoCep && isCepValido(novoCep)) handleConsultarCepClientePdv();
                            }}
                            placeholder="01001-000"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-mono font-bold shadow-xs focus:ring-2 focus:ring-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => handleConsultarCepClientePdv()}
                            disabled={consultandoCep}
                            className="px-2 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 shrink-0 transition-colors cursor-pointer"
                          >
                            {consultandoCep ? <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> : <Search className="w-4 h-4 text-slate-700" />}
                          </button>
                        </div>
                      </div>
                      <div className="col-span-12 sm:col-span-8 relative">
                        <label className="block font-bold text-slate-900 mb-1">Rua / Avenida *</label>
                        <input
                          type="text"
                          required
                          value={novoEndereco}
                          onChange={(e) => handleRuaChange(e.target.value)}
                          onFocus={() => { if (sugestoesEndereco.length > 0) setMostrarSugestoes(true); }}
                          onBlur={() => setTimeout(() => setMostrarSugestoes(false), 200)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                        {buscandoSugestoes && (
                          <div className="absolute right-3 top-9">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                          </div>
                        )}
                        {mostrarSugestoes && (
                          <ul className="absolute z-50 mt-1 w-full bg-[#eaecf0] border border-slate-300 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-200 text-xs">
                            {sugestoesEndereco.map((sug, i) => (
                              <li 
                                key={i}
                                onClick={() => selecionarSugestaoEndereco(sug)}
                                className="px-3 py-2 hover:bg-slate-200/80 cursor-pointer flex flex-col"
                              >
                                <span className="font-bold text-slate-800">{sug.logradouro}</span>
                                <span className="text-slate-500">{sug.bairro} - {sug.cep}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4 sm:col-span-3">
                        <label className="block font-bold text-slate-900 mb-1">Número *</label>
                        <input
                          type="text"
                          required
                          value={novoNumero}
                          onChange={(e) => setNovoNumero(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="col-span-8 sm:col-span-5">
                        <label className="block font-bold text-slate-900 mb-1">Bairro *</label>
                        <select
                          value={novoBairroId}
                          onChange={(e) => setNovoBairroId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs focus:ring-2 focus:ring-blue-600"
                        >
                          {[...bairros, ...bairrosExtras].map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
                        </select>
                      </div>
                      <div className="col-span-8 sm:col-span-4">
                        <label className="block font-bold text-slate-900 mb-1">Cidade / UF</label>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={novoCidade}
                            onChange={(e) => setNovoCidade(e.target.value.toUpperCase())}
                            className="w-full px-2 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs min-w-0"
                          />
                          <input
                            type="text"
                            maxLength={2}
                            value={novoEstado}
                            onChange={(e) => setNovoEstado(e.target.value.toUpperCase())}
                            className="w-10 px-1 py-2 text-center rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs shrink-0"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block font-bold text-slate-900 mb-1">Complemento</label>
                        <input
                          type="text"
                          value={novoComplemento}
                          onChange={(e) => setNovoComplemento(e.target.value.toUpperCase())}
                          placeholder="Apto, Bloco..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-7">
                        <label className="block font-bold text-slate-900 mb-1">Referência</label>
                        <input
                          type="text"
                          value={novaReferencia}
                          onChange={(e) => setNovaReferencia(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-slate-900 font-bold shadow-xs focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                  </div>

                </div>
                
                {/* DIREITA: MAPA E AVISOS (1/3) */}
                <div className={`w-full md:w-[40%] flex flex-col gap-3 ${abaClientePdv === 'endereco' ? '' : 'hidden'}`}>
                  
                  {/* Alertas */}
                  {novoCpfCnpj && isCnpj(novoCpfCnpj) && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 shadow-xs flex gap-2 items-start">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                      <span><strong>CNPJ:</strong> Preenchimento da Receita.</span>
                    </div>
                  )}
                  {novoCpfCnpj && isCpf(novoCpfCnpj) && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 shadow-xs flex gap-2 items-start">
                      <Users className="w-3.5 h-3.5 text-sky-600 mt-0.5 shrink-0" />
                      <span><strong>CPF:</strong> Nome/Tel manuais. Preencha o CEP para o endereço.</span>
                    </div>
                  )}
                  {erroCnpjInfo && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 shadow-xs flex gap-2 items-start">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                      <span>CNPJ não localizado. Preencha manualmente.</span>
                    </div>
                  )}
                  {erroCepInfo && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 shadow-xs flex gap-2 items-start">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                      <span>CEP não localizado. Preencha manualmente.</span>
                    </div>
                  )}
                  {statusCepInfo && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 shadow-xs flex gap-2 items-start">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 mt-0.5 shrink-0" />
                      <span>{statusCepInfo}</span>
                    </div>
                  )}

                  {/* Mapa */}
                  <div className="flex-1 min-h-[220px] flex flex-col">
                    <label className="block font-bold text-slate-900 mb-1.5">Localização Exata</label>
                    <div className="flex-1 w-full relative">
                      <LocationPickerMap
                        lat={novoLat}
                        lng={novoLng}
                        enderecoCompleto={`${novoEndereco}, ${novoNumero}, ${[...bairros, ...bairrosExtras].find(b => b.id === novoBairroId)?.nome || ''}, ${novoCidade} - ${novoEstado}`}
                        onChangeLocation={(lat, lng) => {
                          setNovoLat(lat);
                          setNovoLng(lng);
                        }}
                      />
                    </div>
                  </div>

                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-2.5 border-t border-slate-300 mt-1">
                <button
                  type="button"
                  onClick={() => setModalNovoCliente(false)}
                  className="px-4 py-2 rounded-xl text-slate-700 hover:bg-slate-200 font-bold transition-colors cursor-pointer"
                  disabled={salvandoCliente}
                >
                  Cancelar
                </button>
                <button
                  id="btn-save-new-client"
                  type="submit"
                  disabled={salvandoCliente}
                  className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {salvandoCliente ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : clienteEmEdicaoId ? (
                    <Pencil className="w-4 h-4" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  {salvandoCliente ? 'Salvando...' : clienteEmEdicaoId ? 'Salvar Alterações' : 'Cadastrar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Receber Fiado do Cliente no PDV */}
      {modalReceberFiadoPdv && clienteSelecionado && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-emerald-50">
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-xs text-slate-900">
                  Receber Fiado — {clienteSelecionado.nome}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalReceberFiadoPdv(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmarFiadoPdv} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
                <span className="font-bold text-rose-800">Saldo Devedor</span>
                <span className="text-sm font-black text-rose-600">
                  {formatarMoeda(clienteSelecionado.saldoDevedor || 0)}
                </span>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">Valor Recebido (R$) *</label>
                  <button
                    type="button"
                    onClick={() => setValorFiadoPdv(Number(clienteSelecionado.saldoDevedor || 0).toFixed(2))}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Quitar Total
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={clienteSelecionado.saldoDevedor || undefined}
                  required
                  value={valorFiadoPdv}
                  onChange={(e) => setValorFiadoPdv(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-black text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Forma de Pagamento Recebida:</label>
                <select
                  value={formaFiadoPdv}
                  onChange={(e) => setFormaFiadoPdv(e.target.value as FormaPagamento)}
                  className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-bold text-xs"
                >
                  <option value="DINHEIRO">Dinheiro (Gaveta / Balcão)</option>
                  <option value="PIX">PIX Instantâneo</option>
                  <option value="CARTAO_DEBITO">Cartão de Débito</option>
                  <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={imprimirReciboFiadoPdv}
                  onChange={(e) => setImprimirReciboFiadoPdv(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>🖨️ Imprimir comprovante térmico de quitação</span>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalReceberFiadoPdv(false)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={recebendoFiadoPdv}
                  className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer disabled:opacity-50"
                >
                  {recebendoFiadoPdv ? 'Baixando...' : 'Confirmar Baixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalCascoPdv && clienteSelecionado && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-4 shadow-2xl space-y-3 text-slate-900">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-sm">Receber Vale-Casco no PDV</h4>
              <button type="button" onClick={() => setModalCascoPdv(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Cliente: <strong>{clienteSelecionado.nome}</strong>
            </p>
            <form onSubmit={handleConfirmarCascoPdv} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="font-bold text-slate-700">
                  Tipo de Vasilhame
                  <select
                    value={tipoCascoPdv}
                    onChange={(e) => setTipoCascoPdv(e.target.value as 'P13' | 'P20L' | 'P45')}
                    className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-bold"
                  >
                    <option value="P13">Gás P13</option>
                    <option value="P20L">Galão 20L</option>
                    <option value="P45">Cilindro P45</option>
                  </select>
                </label>
                <label className="font-bold text-slate-700">
                  Qtd. Devolvida
                  <input
                    type="number"
                    min="1"
                    required
                    value={qtdCascoPdv}
                    onChange={(e) => setQtdCascoPdv(e.target.value)}
                    className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-black"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalCascoPdv(false)} className="px-3 py-1.5 rounded-xl bg-slate-100 font-bold">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={baixandoCascoPdv}
                  className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black cursor-pointer disabled:opacity-50"
                >
                  {baixandoCascoPdv ? 'Baixando...' : 'Confirmar Devolução'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: QR Code PIX & Copia e Cola */}
      {modalPixAberto && pixGerado && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalPixAberto(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-teal-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5" />
                <div>
                  <h3 className="font-black text-sm">
                    Pagamento PIX {pixGerado.pedidoCodigo ? `• ${pixGerado.pedidoCodigo}` : ''}
                  </h3>
                  <p className="text-[11px] text-teal-100">{pixGerado.nomeRecebedor || empresa?.nomeFantasia}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalPixAberto(false)}
                className="p-1 rounded-lg text-teal-100 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-center text-xs">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                <span className="font-bold text-slate-600">Valor a pagar</span>
                <span className="text-lg font-black text-teal-700 font-mono">{formatarMoeda(pixGerado.valor)}</span>
              </div>

              <div className="flex justify-center">
                <img
                  src={gerarUrlQrCodePix(pixGerado.copiaCola, 220)}
                  alt="QR Code PIX"
                  className="w-52 h-52 rounded-xl border border-slate-200 p-2 bg-white shadow-xs"
                />
              </div>

              <div className="text-left space-y-1">
                <label className="font-bold text-slate-700 text-[11px]">PIX Copia e Cola (txid: {pixGerado.txid})</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={pixGerado.copiaCola}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-mono text-[10px] text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(pixGerado.copiaCola);
                        setCopiadoPix(true);
                        toast.sucesso('Código PIX Copia e Cola copiado!');
                        setTimeout(() => setCopiadoPix(false), 2000);
                      } catch {
                        toast.info('Copie o código no campo ao lado.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold cursor-pointer"
                  >
                    {copiadoPix ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiadoPix ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <span
                  className={`px-2.5 py-1 rounded-full font-black text-[11px] ${
                    pixGerado.status === 'PAGO'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  Status: {pixGerado.status}
                </span>
                {pixGerado.pedidoId && pixGerado.status !== 'PAGO' && (
                  <button
                    type="button"
                    disabled={confirmandoPix}
                    onClick={handleConfirmarPixPago}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{confirmandoPix ? 'Confirmando...' : 'Confirmar PIX Recebido'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PixQrModal
        pedido={pedidoParaPix}
        nomeEmpresa={empresa?.nomeFantasia}
        onClose={() => setPedidoParaPix(null)}
        onPedidoAtualizado={(pedAtualizado) => {
          setUltimoPedidoCriado(pedAtualizado);
          onPedidoAtualizado?.();
        }}
      />

      {/* Modal: Central de Recorrências & Previsão de Recompra */}
      {modalRecorrenciasAberto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => setModalRecorrenciasAberto(false)}
        >
          <div
            className="bg-[#eaecf0] rounded-2xl shadow-2xl border border-slate-300 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Repeat className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="font-black text-sm">Central de Recorrências & Previsão de Recompra</h3>
                  <p className="text-[11px] text-slate-300">
                    Pedidos recorrentes programados para hoje e clientes próximos do ciclo médio de recompra
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalRecorrenciasAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 pt-3 flex gap-1">
              {([
                ['hoje', `Hoje (${recorrenciasHoje.length})`],
                ['recompra', `Recompra (${alertasRecompra.length})`],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAbaRecorrencia(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black ${
                    abaRecorrencia === id ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="p-4 overflow-y-auto space-y-5 text-xs">
              {carregandoRecorrencias ? (
                <div className="py-10 flex items-center justify-center gap-2 text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>Calculando recorrências e ciclos de recompra...</span>
                </div>
              ) : (
                <>
                  {/* Seção 1: Recorrências Programadas */}
                  <div className={`space-y-2 ${abaRecorrencia === 'hoje' ? '' : 'hidden'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-black text-slate-900 text-sm flex items-center gap-1.5">
                        <CalendarClock className="w-4 h-4 text-blue-600" />
                        Recorrências de Hoje / Vencidas ({recorrenciasHoje.length})
                      </h4>
                      {recorrenciasHoje.length > 0 && (
                        <button
                          type="button"
                          disabled={gerandoLoteRec}
                          onClick={() => handleGerarLoteRecorrencias()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black disabled:opacity-50 cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>{gerandoLoteRec ? 'Gerando...' : `Gerar Todos em Lote (${recorrenciasHoje.length})`}</span>
                        </button>
                      )}
                    </div>

                    {recorrenciasHoje.length === 0 ? (
                      <div className="p-4 rounded-xl bg-white/70 border border-slate-200 text-slate-500 text-center">
                        Nenhuma recorrência programada pendente para hoje.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {recorrenciasHoje.map((rec: any) => (
                          <div
                            key={rec.clienteId}
                            className="p-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="space-y-0.5">
                              <div className="font-black text-slate-900">
                                {rec.clienteNome}{' '}
                                <span className="text-[10px] font-semibold text-slate-500">
                                  ({rec.telefone} · {rec.bairroNome})
                                </span>
                              </div>
                              <div className="text-[11px] text-blue-700 font-bold">{rec.textoRecorrencia}</div>
                              <div className="text-[11px] text-slate-600">
                                {(rec.itens || []).map((i: any) => `${i.quantidade}x ${nomeItemComCodigo(i, produtos)}`).join(', ')} ·{' '}
                                <strong className="text-slate-900">{formatarMoeda(rec.totalEstimado || 0)}</strong>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={gerandoLoteRec}
                              onClick={() => handleGerarLoteRecorrencias([rec.clienteId])}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              Gerar em 1 Clique
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Seção 2: Previsão de Recompra */}
                  <div className={`space-y-2 ${abaRecorrencia === 'recompra' ? '' : 'hidden'}`}>
                    <h4 className="font-black text-slate-900 text-sm flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      Alertas de Recompra Preditiva ({alertasRecompra.length})
                    </h4>

                    {alertasRecompra.length === 0 ? (
                      <div className="p-4 rounded-xl bg-white/70 border border-slate-200 text-slate-500 text-center">
                        Nenhum cliente próximo do vencimento do ciclo médio de recompra.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {alertasRecompra.map((al: any) => (
                          <div
                            key={al.clienteId}
                            className="p-3 rounded-xl bg-amber-50/90 border border-amber-200 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="space-y-0.5">
                              <div className="font-black text-slate-900">
                                {al.clienteNome}{' '}
                                <span className="text-[10px] font-bold text-amber-900">
                                  · Última compra há {al.diasDesdeUltimo}d (ciclo ~{al.cicloMedioDias}d)
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600">
                                Sugestão ({al.ultimoPedidoCodigo}):{' '}
                                {(al.itensSugeridos || []).map((i: any) => `${i.quantidade}x ${nomeItemComCodigo(i, produtos)}`).join(', ')}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {al.telefone && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    abrirWhatsApp(
                                      al.telefone,
                                      `Olá, ${al.clienteNome}! Tudo bem? Faz ${al.diasDesdeUltimo} dias desde o seu último pedido (${al.ultimoPedidoCodigo}). Precisa de reposição hoje? Estamos com entrega rápida!`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const cli = clientes.find((c) => c.id === al.clienteId);
                                  if (cli) {
                                    setClienteSelecionado(cli);
                                    setBuscaCliente(cli.telefone);
                                    const b = bairros.find((bx) => bx.id === cli.bairroId);
                                    if (b) setTaxaEntrega(String(b.taxaEntrega ?? 0));
                                  }
                                  aplicarItensNoCarrinho(al.itensSugeridos || []);
                                  setModalRecorrenciasAberto(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                              >
                                Carregar no PDV
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Modal Caixa Central de Balcão */}
      {modalCaixaBalcaoAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-slate-50 rounded-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-emerald-400" />
                <h3 className="font-black text-sm">Caixa Central de Balcão</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalCaixaBalcaoAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              <CaixaBalcaoModulo
                empresa={empresa}
                turnos={turnos}
                isModal={true}
                onCaixaAlterado={(aberto) => setCaixaBalcaoAberto(aberto)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
