export type CategoriaProduto = 'GAS' | 'AGUA' | 'BEBIDAS' | 'CONVENIENCIA' | 'ALIMENTOS' | 'SALGADOS' | 'INSUMOS' | 'OUTROS';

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

export type TipoItemProduto = 'PRODUTO_FINAL' | 'INSUMO_MATERIA_PRIMA' | 'REVENDA';

export type TipoVasilhame = 'P13' | 'P45' | 'P20L' | 'NENHUM';

export type TipoVendaItem = 'RECARGA' | 'COMPLETO'; // Recarga = só o líquido/gás (devolve casco); Completo = compra o casco + líquido

export type StatusPedido = 'PENDENTE' | 'EM_ROTA' | 'ENTREGUE' | 'CONCLUIDO' | 'CANCELADO' | 'DEVOLVIDO_CORRECAO';

export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'CARTAO_DEBITO' | 'CARTAO_CREDITO' | 'A_PRAZO_FIADO' | 'VALE_PRE_PAGO';

export type EtapaRotaEntregador = 'AGUARDANDO_ACEITE' | 'EM_DESLOCAMENTO' | 'NO_CLIENTE' | 'ENTREGUE';

export type OrigemCanalPedido = 'PDV' | 'CATALOGO_WEB' | 'RECORRENCIA';

export type TipoEntrega = 'IMEDIATA' | 'AGENDADA' | 'RETIRADA_BALCAO';

export type StatusOrdemProducao = 'PLANEJADA' | 'EM_PREPARO' | 'FRITURA' | 'CONCLUIDA' | 'CANCELADA';

export type TipoOrigemOP = 'SOB_ENCOMENDA' | 'PARA_ESTOQUE';

export interface ItemEstruturaProduto {
  id: string;
  empresaId?: string;
  produtoPaiId: string;
  insumoId: string;
  insumoNome?: string;
  quantidadeNecessaria: number;
  quantidadeBrutaLote?: number;
  rendimentoLote?: number;
  perdaPercentual?: number;
  unidadeMedida: string; // KG, G, UN, L, ML
  custoEstimado?: number;
  criadoEm?: string;
}

export interface InsumoOrdemProducao {
  id: string;
  empresaId?: string;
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

export type StatusEmpresa = 'ATIVO' | 'INATIVO' | 'SUSPENSO' | 'BLOQUEADO' | 'PENDENTE';

export type MainTab =
  | 'pdv'
  | 'pedidos'
  | 'producao'
  | 'despacho'
  | 'acerto'
  | 'contas_pagar'
  | 'contas_receber'
  | 'ger_dre'
  | 'estoque'
  | 'vasilhames'
  | 'gerencia'
  | 'analise_vendas'
  | 'ger_produtividade'
  | 'cad_produtos'
  | 'cad_tabelas'
  | 'cad_clientes'
  | 'cad_colaboradores'
  | 'cad_usuarios'
  | 'cad_cargos'
  | 'cad_veiculos'
  | 'cad_bairros'
  | 'config_regras'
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

export type TipoDescontoPromocao = 'PERCENTUAL' | 'VALOR';
export type PeriodoLimiteVenda = 'PEDIDO' | 'DIA';

export interface PromocaoComercial {
  id: string;
  nome: string;
  produtoId: string;
  tipo: TipoDescontoPromocao;
  valor: number;
  quantidadeMinima: number;
  ativo: boolean;
  inicio?: string;
  fim?: string;
}

export interface LimiteVendaProduto {
  id: string;
  produtoId: string;
  quantidadeMaxima: number;
  periodo: PeriodoLimiteVenda;
}

export interface TabelaPrecoConfig {
  id: string;
  nome: string;
  descricao?: string;
  fixa?: boolean;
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
    chavePix?: string;
    nomeRecebedorPix?: string;
    cidadePix?: string;
    bloquearVendaSemEstoque?: boolean;
    /** Quando false, a loja/PDV oculta produtos com estoque cheio zerado. */
    exibirProdutosSemEstoque?: boolean;
    promocoes?: PromocaoComercial[];
    limitesVenda?: LimiteVendaProduto[];
    tabelasPreco?: TabelaPrecoConfig[];
    // Regras de Operação, Caixa e Turnos
    aberturaCaixaBalcaoNoPdv?: 'OPCIONAL' | 'AVISAR' | 'EXIGIR';
    turnoEntregadorNoPdvDelivery?: 'LIVRE' | 'AVISAR_CONFIRMAR' | 'BLOQUEAR';
    fechamentoTurnoComEmRota?: 'BLOQUEAR' | 'PERMITIR_COM_CONFIRMACAO';
    alertarTurnosAbertosNoFechamentoBalcao?: boolean;
    conferenciaCegaNoFechamento?: boolean;
    exigirJustificativaDivergencia?: boolean;
    // Regras de Entregas e Vasilhames
    permitirBaixaEntregaNoHub?: boolean;
    permitirDespachoDiretoNoPdv?: boolean;
    exigirComprovanteEntrega?: boolean;
    exigirCascoOuValeNaRecarga?: boolean;
    // Regras de PDV, Cadastros e Produção
    modalidadePadraoPdv?: 'ENTREGA' | 'BALCAO';
    impressaoAutomaticaPdv?: boolean;
    exigirTelefoneCliente?: boolean;
    exigirEnderecoDelivery?: boolean;
    gerarCodigoProdutoAutomatico?: boolean;
    permitirIniciarOpSemInsumo?: 'PERMITIR_COM_AVISO' | 'BLOQUEAR';
    baixarInsumosAoConcluirOp?: boolean;
    gerarOpAutomaticaSemEstoque?: boolean;
    modoQtdOpAutomatica?: 'FALTANTE_PEDIDO' | 'TOTAL_PEDIDO' | 'LOTE_MINIMO' | 'CONSUMO_MEDIO';
    loteMinimoOpAutomatica?: number;
    diasHistoricoConsumoOp?: number;
    diasCoberturaConsumoOp?: number;
  };
  slug?: string;
  chavePix?: string;
  nomeRecebedorPix?: string;
  cidadePix?: string;
  webhookWhatsappUrl?: string;
  webhookWhatsappToken?: string;
  assinaturaStatus?: 'ATIVA' | 'ATRASADA' | 'SUSPENSA' | 'TRIAL';
  proximoVencimento?: string;
  gatewayCustomerId?: string;
  gatewaySubscriptionId?: string;
  permissoesCustomPerfil?: Partial<Record<PerfilUsuario, Partial<PermissoesUsuario>>>;
}

export interface PermissoesUsuario {
  emitirPedidos: boolean;
  despacharPedidos: boolean;
  cancelarPedidos: boolean;
  editarPedidos: boolean;
  devolverPedidos: boolean;
  operarCaixaBalcao: boolean;
  realizarAcertoCaixa: boolean;
  gerenciarJornadas: boolean;
  gerenciarContasPagar: boolean;
  gerenciarContasReceber: boolean;
  verDreFinanceiro: boolean;
  ajustarEstoque: boolean;
  verDashboardGerencial: boolean;
  acessarCadastros: boolean;
  gerenciarUsuarios: boolean;
  configurarRegrasNegocio: boolean;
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
  realizaEntregas?: boolean;
  atuaNaProducao?: boolean;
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
  tokenVersion?: number;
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
  diasSemana?: number[];
  intervaloDias?: number;
  proximaData?: string;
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
  senhaHash?: string;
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
  descricao?: string;
  exibirNoCatalogo?: boolean;
  permiteVendaCasco: boolean;
  maisUtilizado?: boolean;
  vendasCount?: number;
  atualizadoEm?: string;
  estrutura?: ItemEstruturaProduto[]; // Ficha Técnica / Ingredientes
  codigoBarras?: string;
  precoBalcao?: number;
  precoAtacado?: number;
  qtdMinimaAtacado?: number;
  precosTabelas?: Record<string, number>;
  ehCombo?: boolean;
  itensCombo?: Array<{ produtoId: string; produtoNome?: string; quantidade: number }>;
  geraOpAutomatica?: boolean;
  rendimentoReceita?: number;
  loteMinimoProducao?: number;
  roleIdProducaoPadrao?: string;
  instrucoesProducao?: string;
}

export interface ItemPedido {
  id: string;
  empresaId?: string;
  produtoId: string;
  codigoProduto?: string;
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
  troco?: number;
  totalAjustado?: number;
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
  cupomCodigo?: string;
  descontoCupom?: number;

  // Rastreio, Canal, Rota, POD & PIX
  rastreioToken?: string;
  origemCanal?: OrigemCanalPedido;
  etapaRota?: EtapaRotaEntregador | 'AGUARDANDO' | 'A_CAMINHO' | 'NO_LOCAL' | 'ENTREGUE';
  ordemRota?: number;
  aceitoEntregadorEm?: string;
  chegadaClienteEm?: string;
  comprovanteEntrega?: ComprovanteEntrega;
  valorCascoCobrado?: number;
  pixTxid?: string;
  pixCopiaCola?: string;
  pixStatus?: 'PENDENTE' | 'AGUARDANDO' | 'PAGO' | 'EXPIRADO' | 'CANCELADO';
  canceladoEm?: string;
  motivoCancelamento?: string;
  dataVencimentoFiado?: string;
  caixaBalcaoId?: string;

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
  tipoVinculo?: 'CLT' | 'FREELANCER';
  atuaComoEntregador?: boolean;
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
  /** Soma do dinheiro já recolhido em sangrias/acertos parciais durante o turno. */
  totalDinheiroSangrado?: number;
  totalDinheiroEsperadoComTroco?: number; // conferência física na devolução (troco + vendas − sangrias)
  totalDinheiroInformado?: number;
  diferencaDinheiro?: number;
  
  cascosP13Recolhidos?: number;
  cascosP20LRecolhidos?: number;
  status: StatusTurno;
  observacoes?: string;
  fechamentoCaixaId?: string;
  trocoInicialPrestado?: boolean;
}

export interface FechamentoCaixaEntregador {
  id: string;
  empresaId?: string;
  turnoId?: string;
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
  cascosP45Recolhidos?: number;
  cascosP13Pendentes: number;
  cascosP20LPendentes: number;
  cascosP45Pendentes?: number;
  status: 'ABERTO' | 'CONCLUIDO';
  observacoes?: string;
  justificativaDivergencia?: string;
  romaneioResumo?: Record<string, any>;
}

export interface MovimentacaoCaixaBalcao {
  id: string;
  tipo: 'SUPRIMENTO' | 'SANGRIA' | 'VENDA_BALCAO' | 'RECEBIMENTO_FIADO';
  valor: number;
  formaPagamento?: FormaPagamento;
  descricao?: string;
  motivo?: string;
  pedidoId?: string;
  usuarioNome?: string;
  timestamp?: string;
  criadoEm?: string;
}

export interface CaixaBalcao {
  id: string;
  empresaId: string;
  operadorId?: string;
  operadorNome?: string;
  status: 'ABERTO' | 'FECHADO';
  saldoInicial: number;
  totalSuprimentos: number;
  totalSangrias: number;
  totalDinheiroVendas: number;
  totalPixVendas: number;
  totalCartaoVendas: number;
  totalCartaoDebitoVendas?: number;
  totalCartaoCreditoVendas?: number;
  totalFiadoRecebido: number;
  saldoEsperadoDinheiro: number;
  saldoInformadoDinheiro?: number;
  diferencaDinheiro?: number;
  totalPixInformado?: number;
  totalCartaoDebitoInformado?: number;
  totalCartaoCreditoInformado?: number;
  totalFiadoInformado?: number;
  diferencaPix?: number;
  diferencaCartaoDebito?: number;
  diferencaCartaoCredito?: number;
  diferencaFiado?: number;
  diferencaTotal?: number;
  justificativaDivergencia?: string;
  movimentacoes: MovimentacaoCaixaBalcao[];
  abertoEm: string;
  fechadoEm?: string;
  fechadoPorNome?: string;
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
    comprovanteEntrega?: ComprovanteEntrega;
    valorCascoCobrado?: number;
    totalAjustado?: number;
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
  empresaId?: string;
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


export interface ComprovanteEntrega {
  recebedorNome?: string;
  recebedorDocumento?: string;
  assinaturaBase64?: string;
  fotoBase64?: string;
  observacoes?: string;
  registradoEm: string;
}

export interface PedidoEvento {
  id: string;
  empresaId: string;
  pedidoId: string;
  tipo: string;
  descricao: string;
  metadata?: Record<string, any>;
  usuarioId?: string;
  usuarioNome?: string;
  criadoEm: string;
}

export interface AuditLogRegistro {
  id: string;
  empresaId?: string;
  usuarioId?: string;
  usuarioNome?: string;
  acao: string;
  entidade: string;
  entidadeId?: string;
  detalhes?: Record<string, any>;
  ip?: string;
  criadoEm: string;
}

export interface RecebimentoFiado {
  id: string;
  empresaId: string;
  clienteId: string;
  clienteNome: string;
  pedidoId?: string;
  valorAbatido: number;
  saldoAnterior?: number;
  saldoAtual?: number;
  formaPagamento: FormaPagamento;
  observacao?: string;
  usuarioId?: string;
  usuarioResponsavel: string;
  caixaBalcaoId?: string;
  criadoEm: string;
}

export interface ItemCompraEstoque {
  produtoId: string;
  produtoNome: string;
  quantidadeCheio: number;
  quantidadeVazioDevolvido?: number;
  custoUnitario: number;
  subtotal: number;
}

export interface CompraEstoque {
  id: string;
  empresaId: string;
  fornecedorNome: string;
  numeroReferencia?: string;
  itens: ItemCompraEstoque[];
  valorTotal: number;
  formaPagamento: FormaPagamento;
  gerarContaPagar: boolean;
  dataVencimento?: string;
  status: 'CONCLUIDA' | 'CANCELADA';
  observacoes?: string;
  usuarioNome?: string;
  criadoEm: string;
}

export type CategoriaContaPagar = 'FORNECEDOR' | 'FROTA' | 'ALUGUEL' | 'ENERGIA_AGUA' | 'FOLHA' | 'MARKETING' | 'OUTROS';

export interface ContaPagar {
  id: string;
  empresaId: string;
  descricao: string;
  categoria: CategoriaContaPagar;
  fornecedorNome?: string;
  valor: number;
  dataVencimento: string;
  dataPagamento?: string;
  formaPagamento?: FormaPagamento;
  status: 'PENDENTE' | 'PAGA' | 'ATRASADA' | 'CANCELADA';
  compraId?: string;
  veiculoId?: string;
  recorrente?: boolean;
  observacoes?: string;
  criadoPorNome?: string;
  criadoEm: string;
}

export interface CupomDesconto {
  id: string;
  empresaId: string;
  codigo: string;
  tipo: 'PERCENTUAL' | 'VALOR_FIXO';
  valor: number;
  pedidoMinimo: number;
  limiteUsos?: number | null;
  usosAtuais: number;
  validoAte?: string | null;
  ativo: boolean;
  criadoEm: string;
}

export interface ComodatoVasilhame {
  id: string;
  empresaId: string;
  clienteId: string;
  clienteNome: string;
  tipoRegistro: 'COMODATO' | 'VALE_GAS_PRE_PAGO';
  tipoVasilhame: TipoVasilhame;
  produtoId?: string;
  quantidadeContratada: number;
  quantidadeSaldo: number;
  valorCaucaoOuPago: number;
  status: 'ATIVO' | 'ENCERRADO';
  observacoes?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface FrotaAbastecimento {
  id: string;
  empresaId: string;
  veiculoId: string;
  veiculoPlaca: string;
  entregadorId?: string;
  entregadorNome?: string;
  litros: number;
  valorTotal: number;
  kmOdometro: number;
  consumoKml?: number;
  posto?: string;
  contaPagarId?: string;
  dataAbastecimento: string;
  criadoEm: string;
}

export interface FrotaManutencao {
  id: string;
  empresaId: string;
  veiculoId: string;
  veiculoPlaca: string;
  tipo: 'PREVENTIVA' | 'CORRETIVA';
  descricao: string;
  oficina?: string;
  valorTotal: number;
  kmOdometro: number;
  proximoKmRevisao?: number;
  status: 'AGENDADA' | 'EM_ANDAMENTO' | 'CONCLUIDA';
  contaPagarId?: string;
  dataManutencao: string;
  criadoEm: string;
}

export interface FaturaSaas {
  id: string;
  empresaId: string;
  empresaNome: string;
  competencia: string;
  valor: number;
  vencimento: string;
  status: 'PENDENTE' | 'PAGA' | 'ATRASADA' | 'CANCELADA';
  metodoPagamento: 'PIX' | 'CARTAO' | 'BOLETO';
  pixCopiaCola?: string;
  externalId?: string;
  pagoEm?: string;
  criadoEm: string;
}

export interface DreCompletoResumo {
  periodoInicio: string;
  periodoFim: string;
  receitaBruta: number;
  descontosECupons: number;
  cashbackConcedido: number;
  receitaLiquida: number;
  cmvEstimado: number;
  lucroBruto: number;
  margemBrutaPercent: number;
  despesasContasPagar: number;
  despesasFrota: number;
  despesasTotais: number;
  lucroLiquido: number;
  margemLiquidaPercent: number;
  totalPedidosEntregues: number;
  totalCancelados: number;
  porFormaPagamento: Record<string, number>;
  recebimentosFiadoPeriodo: number;
}
