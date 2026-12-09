export type CategoriaProduto = 'GAS' | 'AGUA' | 'BEBIDAS' | 'CONVENIENCIA' | 'ALIMENTOS' | 'SALGADOS' | 'INSUMOS' | 'OUTROS';

export type TipoItemProduto = 'PRODUTO_FINAL' | 'INSUMO_MATERIA_PRIMA' | 'REVENDA';

export type TipoVasilhame = 'P13' | 'P45' | 'P20L' | 'NENHUM';

export type TipoVendaItem = 'RECARGA' | 'COMPLETO'; // Recarga = só o líquido/gás (devolve casco); Completo = compra o casco + líquido

export type StatusPedido = 'PENDENTE' | 'EM_ROTA' | 'ENTREGUE' | 'CONCLUIDO' | 'CANCELADO' | 'DEVOLVIDO_CORRECAO';

export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'CARTAO_DEBITO' | 'CARTAO_CREDITO' | 'A_PRAZO_FIADO';

export type TipoEntrega = 'IMEDIATA' | 'AGENDADA' | 'RETIRADA_BALCAO';

export type StatusOrdemProducao = 'PLANEJADA' | 'EM_PREPARO' | 'FRITURA' | 'CONCLUIDA' | 'CANCELADA';

export type TipoOrigemOP = 'SOB_ENCOMENDA' | 'PARA_ESTOQUE';

/** Reserva temporária de itens do carrinho PDV entre caixas (TTL no servidor). */
export interface ReservaCarrinhoItem {
  produtoId: string;
  quantidade: number;
  nomeProduto?: string;
}

export interface ReservaCarrinho {
  id: string;
  empresaId: string;
  usuarioId?: string;
  usuarioNome?: string;
  sessionId: string;
  itens: ReservaCarrinhoItem[];
  criadoEm: string;
  atualizadoEm: string;
  expiresAt: string;
}

export interface ItemEstruturaProduto {
  id: string;
  empresaId?: string;
  produtoPaiId: string;
  insumoId: string;
  insumoNome?: string;
  quantidadeNecessaria: number;
  unidadeMedida: string; // KG, G, UN, L, ML
  custoEstimado?: number;
  criadoEm?: string;
}

export interface InsumoOrdemProducao {
  id: string;
  ordemProducaoId: string;
  insumoId: string;
  insumoNome: string;
  quantidadeNecessaria: number;
  quantidadeUtilizada: number;
  unidadeMedida: string;
  baixado: boolean;
}

export interface OrdemProducao {
  id: string;
  empresaId: string;
  numeroOp: string;
  pedidoId?: string;
  clienteId?: string;
  clienteNome?: string;
  produtoId: string;
  produtoNome: string;
  quantidadePlanejada: number;
  quantidadeProduzida: number;
  unidadeMedida: string;
  dataPrevisaoEntrega?: string;
  status: StatusOrdemProducao;
  tipoOrigem: TipoOrigemOP;
  roleId?: string;
  roleName?: string;
  responsibleUserId?: string;
  responsibleUserName?: string;
  responsibleAssignmentType?: AssignmentType;
  responsavelId?: string;
  responsavelNome?: string;
  createdByUserId?: string;
  executedByUserId?: string;
  executedByUserName?: string;
  observacoes?: string;
  criadoEm: string;
  iniciadoEm?: string;
  concluidoEm?: string;
  insumos?: InsumoOrdemProducao[];
}

export interface PagamentoItem {
  id?: string;
  forma: FormaPagamento;
  valor: number;
  trocoPara?: number;
  observacao?: string;
}

export type StatusEntregador = 'DISPONIVEL' | 'EM_ROTA' | 'FOLGA';

export type PerfilUsuario = 'SUPER_ADMIN' | 'ADMIN' | 'GERENTE' | 'ATENDENTE_PDV' | 'ENTREGADOR';

export type PlanoEmpresa = 'BASICO' | 'PRO' | 'ENTERPRISE';

export type StatusEmpresa = 'ATIVO' | 'BLOQUEADO' | 'PENDENTE';

export type MainTab =
  | 'pdv'
  | 'producao'
  | 'despacho'
  | 'acerto'
  | 'estoque'
  | 'vasilhames'
  | 'gerencia'
  | 'jornadas'
  | 'cadastros'
  | 'usuarios'
  | 'plano'
  | 'entregador';

export type ModuloSistema =
  | 'core_pdv'
  | 'estoque'
  | 'delivery_rotas'
  | 'app_entregador_gps'
  | 'acerto_financeiro'
  | 'vasilhames'
  | 'producao'
  | 'frota_jornadas'
  | 'importador_erp';

export interface EmpresaModuloConfig {
  moduloCodigo: ModuloSistema;
  ativo: boolean;
  origem?: 'PLANO' | 'ADDON' | 'TRIAL';
  precoNegociado?: number;
  validoAte?: string | null;
}

export interface ModuloTrialRegistro {
  iniciadoEm: string;
  validoAte: string;
  convertidoEm?: string;
}

export interface TrialModuloResumo {
  moduloCodigo: ModuloSistema;
  iniciadoEm: string;
  validoAte: string;
  diasRestantes: number;
}

export interface QuotasEmpresa {
  usuariosAtivos: number;
  limiteUsuarios: number;
  percentualUsuarios: number;
  pedidosMesAtual: number;
  limitePedidosMes: number;
  percentualPedidos: number;
}

export type StatusSolicitacaoUpgrade = 'PENDENTE' | 'APROVADA' | 'RECUSADA';

export interface SolicitacaoUpgrade {
  id: string;
  empresaId: string;
  empresaNome: string;
  usuarioSolicitanteId?: string;
  usuarioSolicitanteNome?: string;
  planoAtual: PlanoEmpresa;
  planoDesejado?: PlanoEmpresa;
  modulosAtuais: ModuloSistema[];
  modulosDesejados: ModuloSistema[];
  valorAtual: number;
  valorEstimado: number;
  observacao?: string;
  contatoWhatsApp?: string;
  status: StatusSolicitacaoUpgrade;
  motivoDecisao?: string;
  criadoEm: string;
  decididoEm?: string;
}

export interface BillingEvento {
  id: string;
  eventId?: string;
  empresaId?: string;
  empresaNome?: string;
  provedor: string;
  tipoEvento: string;
  status: 'PROCESSADO' | 'IGNORADO' | 'ERRO';
  resumo: string;
  payload?: Record<string, any>;
  criadoEm: string;
}

export interface Empresa {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  telefone: string;
  email: string;
  cep?: string;
  cidade: string;
  estado: string;
  endereco: string;
  numero?: string;
  bairro?: string;
  complemento?: string;
  plano: PlanoEmpresa;
  status: StatusEmpresa;
  limiteUsuarios: number;
  limitePedidosMes: number;
  valorMensalidade: number;
  totalPedidosRealizados?: number;
  totalUsuariosAtivos?: number;
  observacoes?: string;
  criadoEm: string;
  ultimoAcesso?: string;
  modulosAtivos?: ModuloSistema[];
  modulosConfig?: EmpresaModuloConfig[];
  configuracoes?: {
    logoUrl?: string;
    corTema?: string;
    cobrarTaxaEntregaPadrao?: number;
    modulosTrials?: Partial<Record<ModuloSistema, ModuloTrialRegistro>>;
    percentualCashback?: number;
    diasBloqueioFiado?: number;
    minutosAntecedenciaAgenda?: number;
    bloquearDespachoAcimaCapacidade?: boolean;
    /** Quando false, a loja/PDV oculta produtos com estoque cheio zerado. */
    exibirProdutosSemEstoque?: boolean;
    /** Exige sessão de caixa do balcão aberta para gravar venda/receber fiado no PDV. Default: true. */
    exigirCaixaAbertoParaVender?: boolean;
    /** Valor sugerido de fundo de troco na abertura do caixa. */
    valorFundoTrocoPadrao?: number;
    /** Exige PIN de gerente/admin para sangria. Default: true. */
    exigirAutorizacaoSangria?: boolean;
    /** Tolerância em R$ para considerar fechamento "bateu" por forma. */
    toleranciaDiferencaFechamento?: number;
    /** Se false, impede venda com caixa aberto de dia anterior. Default: false. */
    permitirVendaComCaixaDivergente?: boolean;
  };
}

export interface PermissoesUsuario {
  emitirPedidos: boolean;
  despacharPedidos: boolean;
  cancelarPedidos: boolean;
  editarPedidos: boolean;
  devolverPedidos: boolean;
  realizarAcertoCaixa: boolean;
  ajustarEstoque: boolean;
  verDashboardGerencial: boolean;
  acessarCadastros: boolean;
  gerenciarUsuarios: boolean;
  importarErp: boolean;
}

export type AssignmentType = 'titular' | 'interino' | 'transicao';

export interface Role {
  id: string;
  empresaId: string;
  name: string;
  department?: string;
  quantidadeVagas: number;
  vagasOcupadas?: number;
  vagasDisponiveis?: number;
  permissions: Partial<PermissoesUsuario>;
  isActive: boolean;
  createdAt: string;
  currentHolder?: RoleHolderResolution | null;
  activeHolders?: RoleHolderResolution[];
}

export interface UserRoleAssignment {
  id: string;
  empresaId: string;
  roleId: string;
  userId: string;
  userName?: string;
  userLogin?: string;
  userAtivo?: boolean;
  roleName?: string;
  roleDepartment?: string;
  startDate: string;
  endDate?: string | null;
  assignmentType: AssignmentType;
  notes?: string;
  createdByUserId?: string;
  createdByUserName?: string;
  createdAt: string;
}

export interface RoleHolderResolution {
  assignmentId: string;
  roleId: string;
  roleName?: string;
  userId: string;
  userName: string;
  assignmentType: AssignmentType;
  startDate: string;
  endDate?: string | null;
}

export interface Usuario {
  id: string;
  empresaId?: string | null; // null para SUPER_ADMIN (Acesso global a todas as empresas)
  nome: string;
  login: string;
  email?: string;
  senha?: string;
  telefone?: string;
  perfil: PerfilUsuario;
  cargo: string;
  ativo: boolean;
  pinAcesso?: string;
  entregadorIdVinculado?: string;
  permissoes: PermissoesUsuario;
  activeRoles?: Role[];
  activeAssignments?: UserRoleAssignment[];
  criadoEm: string;
  ultimoAcesso?: string;
}

export interface BairroTaxa {
  id: string;
  empresaId?: string;
  nome: string;
  taxaEntrega: number;
  tempoMedioMin: number;
  ativo: boolean;
}

export interface ItemPedidoRecorrente {
  produtoId: string;
  tipoVenda: string;
  quantidade: number;
}

export interface PedidoRecorrente {
  ativo: boolean;
  diaSemana: number;
  hora: string;
  itens: ItemPedidoRecorrente[];
  formaPagamento?: string;
  trocoPara?: number;
}

export interface Cliente {
  id: string;
  empresaId?: string;
  nome: string;
  telefone: string;
  cpfCnpj?: string;
  email?: string;
  cep?: string;
  endereco: string;
  numero: string;
  complemento?: string;
  bairroId: string;
  bairroNome: string;
  cidade?: string;
  estado?: string;
  referencia?: string;
  lat: number;
  lng: number;
  saldoDevedor: number;
  limiteCredito?: number | null;
  totalPedidos: number;
  saldoCashback?: number;
  pontosFidelidade?: number;
  vasilhamesPendentes: {
    P13: number;
    P20L: number;
    P45?: number;
  };
  vasilhamesComCliente?: {
    P13: number;
    P20L: number;
    P45?: number;
  };
  pedidoRecorrente?: PedidoRecorrente | null;
}

export interface Produto {
  id: string;
  empresaId?: string;
  codigo: string;
  nome: string;
  marca?: string;
  tipoItem?: TipoItemProduto; // PRODUTO_FINAL, INSUMO_MATERIA_PRIMA, REVENDA
  unidadeMedida?: string; // UN, L, KG, G, CENTO, PACK, CX, GL, etc.
  categoria: CategoriaProduto;
  tipoVasilhame: TipoVasilhame;
  precoRecarga: number;
  precoCompleto: number; // Preço com o casco
  precoCusto?: number;
  estoqueAtual?: number;
  estoqueCheio: number;
  estoqueVazio: number;
  estoqueMinimo: number;
  imagemUrl?: string;
  permiteVendaCasco: boolean;
  maisUtilizado?: boolean;
  vendasCount?: number;
  estrutura?: ItemEstruturaProduto[]; // Ficha Técnica / Ingredientes
}

export interface ItemPedido {
  id: string;
  empresaId?: string;
  produtoId: string;
  nomeProduto: string;
  categoria: CategoriaProduto;
  tipoVasilhame: TipoVasilhame;
  tipoVenda: TipoVendaItem;
  quantidade: number;
  precoUnitario: number;
  subtotal: number;
  vasilhamesRecolhidosEsperados: number;
  vasilhamesRecolhidosReais?: number;
  vasilhamesPendentes?: number;
}

export type EstadoCasco = 'PERFEITO' | 'AVARIADO' | 'VENCIDO' | 'OUTRA_MARCA';

export interface CascoItemRecolhimento {
  id: string;
  itemId?: string;
  produtoId: string;
  nomeProduto: string;
  tipoVasilhame: TipoVasilhame | string;
  nomeCasco: string; // Ex: 'Botijão P13 (GLP 13kg)', 'Galão 20L Água Mineral', 'Cilindro P45'
  quantidadeEsperada: number;
  quantidadeRecolhida: number;
  quantidadePendente: number;
  estadoCasco: EstadoCasco;
  marcaCasco?: string; // Ex: Ultragaz, Liquigás, Nacional, Supergasbras, Consigaz, Indaiá, etc.
  motivoPendente?: string; // Ex: 'Vale-Casco gerado', 'Cliente devolverá na base', 'Pago valor avulso'
  valorCascoCobrado?: number; // Valor financeiro se o cliente comprou o casco no ato
}

export interface Pedido {
  id: string;
  empresaId?: string;
  codigo: string; // Ex: #1042
  clienteId: string;
  cliente: Cliente;
  entregadorId?: string;
  entregadorNome?: string;
  status: StatusPedido;
  itens: ItemPedido[];
  subtotal: number;
  taxaEntrega: number;
  desconto: number;
  total: number;
  formaPagamentoPrevista: FormaPagamento;
  pagamentosPrevistos?: PagamentoItem[];
  trocoPara?: number;
  formaPagamentoRealizada?: FormaPagamento;
  pagamentosRealizados?: PagamentoItem[];
  valorRecebido?: number;
  observacoes?: string;
  
  // Agendamento / Data e Hora de Entrega
  tipoEntrega?: TipoEntrega;
  dataHoraEntregaAgendada?: string; // Formato ISO ou YYYY-MM-DDTHH:mm
  previsaoMinutos?: number;

  // Auditoria de Controle de Usuário
  emitidoPorId?: string;
  emitidoPorNome?: string;
  emitidoPorPerfil?: PerfilUsuario;
  despachadoPor?: string;
  entreguePor?: string;
  /** Sessão de caixa do balcão vinculada à venda (quando exigida). */
  sessaoCaixaId?: string;
  
  // Devolução para Correção
  devolvidoParaCorrecao?: boolean;
  motivoDevolucao?: string;
  observacaoDevolucao?: string;
  devolvidoEm?: string;
  devolvidoPorId?: string;
  devolvidoPorNome?: string;

  // Dinâmica de Recolhimento de Cascos / Vasilhames
  cascosRecolhidos?: CascoItemRecolhimento[];
  totalCascosRecolhidos?: number;
  totalCascosPendentes?: number;
  valeCascoGerado?: boolean;

  // Fidelidade & WhatsApp
  cashbackGanho?: number;
  descontoCashbackUsado?: number;
  whatsappEnviado?: boolean;

  criadoEm: string;
  despachadoEm?: string;
  entregueEm?: string;
  concluidoEm?: string;
  origemOffline?: boolean;
  sincronizado: boolean;
  versao: number;
}

export type TipoVeiculo = 'MOTO' | 'CARRO' | 'TRICICLO' | 'CAMINHAO' | 'OUTRO';
export type StatusVeiculo = 'DISPONIVEL' | 'EM_USO' | 'MANUTENCAO';

export interface Veiculo {
  id: string;
  empresaId?: string;
  placa: string;
  modelo: string; // Ex: Honda Fan 160, Fiat Fiorino 1.4
  tipo: TipoVeiculo;
  ano?: number;
  cor?: string;
  kmAtual: number; // Odômetro atual
  kmUltimaRevisao?: number;
  status: StatusVeiculo;
  observacoes?: string;
  criadoEm?: string;
}

export interface Colaborador {
  id: string;
  empresaId?: string;
  nome: string;
  cpf?: string;
  rg?: string;
  cnh?: string;
  categoriaCnh?: string; // 'A', 'B', 'AB', 'C', 'D'
  validadeCnh?: string;
  telefone: string;
  email?: string;
  endereco?: string;
  bairro?: string;
  cidade?: string;
  dataNascimento?: string;
  dataAdmissao?: string;
  dataDemissao?: string;
  cargo: string; // Ex: 'Entregador', 'Motorista', 'Atendente'
  usuarioIdVinculado?: string; // ID da conta de Usuario do sistema
  veiculoIdAtual?: string;
  status: 'ATIVO' | 'INATIVO' | 'AFASTADO';
  observacoes?: string;
  criadoEm?: string;
}

export interface Entregador {
  id: string;
  empresaId?: string;
  nome: string;
  telefone: string;
  veiculo: string; // 'Moto 01 (Honda Fan)', 'Carro 01 (Fiorino)'
  placa: string;
  capacidadeP13?: number;
  capacidadeP20l?: number;
  capacidadeP45?: number;
  status: StatusEntregador;
  pedidosAtivosCount: number;
  bateriaNivel: number;
  ultimaSincronizacao: string;
  totalEntregasHoje: number;
  // Detalhes estendidos do colaborador
  cpf?: string;
  rg?: string;
  cnh?: string;
  categoriaCnh?: string;
  validadeCnh?: string;
  dataAdmissao?: string;
  usuarioIdVinculado?: string;
  colaboradorId?: string;
  veiculoIdAtual?: string;
  trocoInicialAtual?: number;
  kmInicialAtual?: number;
  turnoAtivoId?: string;
  latAtual?: number;
  lngAtual?: number;
  ultimaAtualizacaoGps?: string;
}

export interface ExtratoCashback {
  id: string;
  empresaId?: string;
  clienteId: string;
  pedidoId?: string;
  valor: number;
  tipo: 'CREDITO' | 'DEBITO';
  descricao: string;
  criadoEm: string;
}

export type StatusTurno = 'EM_ANDAMENTO' | 'FECHADO';

export type StatusCaixaBalcao = 'ABERTO' | 'FECHADO';

export type TipoMovimentoCaixaBalcao = 'SANGRIA' | 'SUPRIMENTO';

/** Sessão de caixa do balcão (turno do operador no PDV). */
export interface SessaoCaixaBalcao {
  id: string;
  empresaId: string;
  usuarioId: string;
  usuarioNome: string;
  status: StatusCaixaBalcao;
  abertoEm: string;
  fechadoEm?: string;
  fundoTrocoInicial: number;
  totalSangrias: number;
  totalSuprimentos: number;
  totalDinheiroEsperado?: number;
  totalPixEsperado?: number;
  totalCartaoDebitoEsperado?: number;
  totalCartaoCreditoEsperado?: number;
  totalFiadoLiquidadoEsperado?: number;
  totalDinheiroInformado?: number;
  totalPixInformado?: number;
  totalCartaoDebitoInformado?: number;
  totalCartaoCreditoInformado?: number;
  totalFiadoLiquidadoInformado?: number;
  diferencaDinheiro?: number;
  diferencaPix?: number;
  diferencaCartaoDebito?: number;
  diferencaCartaoCredito?: number;
  diferencaFiado?: number;
  diferencaTotal?: number;
  observacoes?: string;
  autorizadoFechamentoPorId?: string;
  autorizadoFechamentoPorNome?: string;
}

export interface MovimentoCaixaBalcao {
  id: string;
  empresaId: string;
  sessaoCaixaId: string;
  tipo: TipoMovimentoCaixaBalcao;
  valor: number;
  motivo?: string;
  criadoEm: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  autorizadoPorId?: string;
  autorizadoPorNome?: string;
}

export interface RecebimentoFiado {
  id: string;
  empresaId: string;
  clienteId: string;
  clienteNome: string;
  valorAbatido: number;
  saldoAnterior: number;
  saldoAtual: number;
  formaPagamento: FormaPagamento;
  usuarioResponsavel: string;
  usuarioId?: string;
  sessaoCaixaId?: string;
  criadoEm: string;
}

export interface TotaisEsperadosCaixaBalcao {
  totalDinheiro: number;
  totalPix: number;
  totalCartaoDebito: number;
  totalCartaoCredito: number;
  totalFiadoLiquidado: number;
  fundoTrocoInicial: number;
  totalSangrias: number;
  totalSuprimentos: number;
  /** Dinheiro em gaveta esperado = fundo + vendas dinheiro + fiado dinheiro + suprimentos - sangrias */
  dinheiroEmGaveta: number;
  qtdPedidosBalcao: number;
  qtdRecebimentosFiado: number;
}

export interface TurnoEntregador {
  id: string;
  empresaId?: string;
  entregadorId: string;
  entregadorNome: string;
  colaboradorId?: string;
  usuarioId?: string;
  veiculoId: string;
  veiculoPlaca: string;
  veiculoModelo: string;
  
  // Abertura de Turno
  dataHoraAbertura: string;
  trocoInicial: number; // Quantia em dinheiro concedida para troco
  kmInicial: number; // Odômetro inicial ao sair
  
  // Fechamento de Turno
  dataHoraFechamento?: string;
  kmFinal?: number; // Odômetro final ao retornar
  kmRodados?: number; // kmFinal - kmInicial
  
  totalEntregasRealizadas?: number;
  totalDinheiroVendas?: number;
  totalPixVendas?: number;
  totalCartaoVendas?: number;
  totalPrazoVendas?: number;
  totalDinheiroEsperadoComTroco?: number; // trocoInicial + totalDinheiroVendas
  totalDinheiroInformado?: number;
  diferencaDinheiro?: number;
  
  cascosP13Recolhidos?: number;
  cascosP20LRecolhidos?: number;
  status: StatusTurno;
  observacoes?: string;
  fechamentoCaixaId?: string;
}

export interface FechamentoCaixaEntregador {
  id: string;
  empresaId?: string;
  entregadorId: string;
  entregadorNome: string;
  data: string;
  pedidosIds: string[];
  totalDinheiroEsperado: number;
  totalDinheiroInformado: number;
  totalPix: number;
  totalCartao: number;
  totalCartaoDebito?: number;
  totalCartaoCredito?: number;
  totalFiado?: number;
  diferenca: number;
  cascosP13Recolhidos: number;
  cascosP20LRecolhidos: number;
  cascosP13Pendentes: number;
  cascosP20LPendentes: number;
  status: 'ABERTO' | 'CONCLUIDO';
  observacoes?: string;
}

export interface SyncQueueItem {
  id: string;
  idempotencyKey: string;
  tipoAcao: 'BAIXA_ENTREGA' | 'DEVOLVER_PEDIDO' | 'ATUALIZAR_PAGAMENTO' | 'REGISTRO_VASILHAME';
  pedidoId: string;
  entregadorId: string;
  timestampOffline: string;
  payload: {
    formaPagamentoRealizada?: FormaPagamento;
    pagamentosRealizados?: PagamentoItem[];
    valorRecebido?: number;
    trocoDevolvido?: number;
    vasilhamesRecolhidos?: {
      P13: number;
      P20L: number;
      [key: string]: number;
    };
    vasilhamesPendentes?: {
      P13: number;
      P20L: number;
      [key: string]: number;
    };
    cascosDetalhados?: CascoItemRecolhimento[];
    itensEntregues?: ItemPedido[];
    observacaoEntrega?: string;
    atualizarGpsCliente?: boolean;
    latConfirmacao?: number;
    lngConfirmacao?: number;
    motivoDevolucao?: string;
    observacaoDevolucao?: string;
  };
  tentativas: number;
  erro?: string;
}

export type TipoNotificacaoPush = 'NOVO_PEDIDO' | 'ATUALIZACAO_ROTA' | 'CANCELAMENTO' | 'TESTE' | 'ALERTA_ESTOQUE';
export type PrioridadeNotificacao = 'NORMAL' | 'ALTA' | 'URGENTE';
export type CanalNotificacao = 'SUPABASE_REALTIME' | 'WEB_PUSH' | 'FIREBASE_FCM';

export interface NotificacaoPush {
  id: string;
  entregadorId: string;
  titulo: string;
  corpo: string;
  tipo: TipoNotificacaoPush;
  pedidoId?: string;
  pedidoCodigo?: string;
  valorTotal?: number;
  bairroNome?: string;
  endereco?: string;
  itensResumo?: string;
  prioridade: PrioridadeNotificacao;
  canal: CanalNotificacao;
  timestamp: string;
  lida: boolean;
  acoes?: Array<{
    id: string;
    titulo: string;
    url?: string;
  }>;
}

export interface PushSubscriptionData {
  id: string;
  entregadorId: string;
  endpoint: string;
  p256dh?: string;
  authKey?: string;
  userAgent?: string;
  plataforma: 'WEB' | 'ANDROID' | 'IOS';
  ativo: boolean;
  criadoEm: string;
}

export type TipoMovimentacaoEstoque =
  | 'ENTRADA'
  | 'SAIDA_VENDA'
  | 'DESPACHO_ROTA'
  | 'RETORNO_ROTA'
  | 'AJUSTE_MANUAL'
  | 'CANCELAMENTO_ESTORNO'
  | 'DEVOLUCAO_AVARIA'
  | 'CONSUMO_PRODUCAO';

export interface MovimentacaoEstoque {
  id: string;
  empresaId?: string;
  produtoId: string;
  produtoNome: string;
  tipoVasilhame: TipoVasilhame;
  tipoMovimentacao: TipoMovimentacaoEstoque;
  quantidadeCheio: number;
  quantidadeVazio: number;
  estoqueCheioAnterior: number;
  estoqueCheioAtual: number;
  estoqueVazioAnterior: number;
  estoqueVazioAtual: number;
  pedidoId?: string;
  pedidoCodigo?: string;
  entregadorId?: string;
  entregadorNome?: string;
  usuarioResponsavel?: string;
  motivo?: string;
  timestamp: string;
}

export interface PontoLocalizacaoHistorico {
  id: string;
  empresaId?: string;
  entregadorId: string;
  entregadorNome?: string;
  lat: number;
  lng: number;
  velocidadeKmh?: number;
  bateriaNivel?: number;
  precisaoMetros?: number;
  pedidoIdEmAndamento?: string;
  pedidoCodigoEmAndamento?: string;
  statusEntregador?: StatusEntregador;
  timestamp: string;
}
