import type { Express, NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditLogRegistro,
  BairroTaxa,
  BillingEvento,
  CaixaBalcao,
  Cliente,
  Colaborador,
  ComodatoVasilhame,
  CompraEstoque,
  ContaPagar,
  CupomDesconto,
  Empresa,
  Entregador,
  FaturaSaas,
  FechamentoCaixaEntregador,
  FrotaAbastecimento,
  FrotaManutencao,
  InsumoOrdemProducao,
  ItemEstruturaProduto,
  ModuloSistema,
  MovimentacaoEstoque,
  NotificacaoPush,
  OrdemProducao,
  Pedido,
  PedidoEvento,
  PermissoesUsuario,
  PontoLocalizacaoHistorico,
  Produto,
  PushSubscriptionData,
  RecebimentoFiado,
  Role,
  SolicitacaoUpgrade,
  TipoMovimentacaoEstoque,
  TurnoEntregador,
  UserRoleAssignment,
  Usuario,
  Veiculo,
} from '../types.js';

export interface ServerInMemoryState {
  empresas: Empresa[];
  bairros: BairroTaxa[];
  produtos: Produto[];
  clientes: Cliente[];
  entregadores: Entregador[];
  colaboradores: Colaborador[];
  veiculos: Veiculo[];
  turnos: TurnoEntregador[];
  usuarios: Usuario[];
  pedidos: Pedido[];
  fechamentos: FechamentoCaixaEntregador[];
  solicitacoesUpgrade: SolicitacaoUpgrade[];
  billingEventos: BillingEvento[];
  recebimentosFiado: RecebimentoFiado[];
  produtosEstruturas: ItemEstruturaProduto[];
  ordensProducao: OrdemProducao[];
  ordensProducaoInsumos: InsumoOrdemProducao[];
  roles: Role[];
  userRoleAssignments: UserRoleAssignment[];
  movimentacoesEstoque: MovimentacaoEstoque[];
  historicoLocalizacoes: PontoLocalizacaoHistorico[];
  pushSubscriptions: PushSubscriptionData[];
  pushNotificationsLog: NotificacaoPush[];
  caixasBalcao: CaixaBalcao[];
  comprasEstoque: CompraEstoque[];
  contasPagar: ContaPagar[];
  cuponsDesconto: CupomDesconto[];
  comodatosVasilhames: ComodatoVasilhame[];
  frotaAbastecimentos: FrotaAbastecimento[];
  frotaManutencoes: FrotaManutencao[];
  faturasSaas: FaturaSaas[];
  pedidosEventos: PedidoEvento[];
  auditLogs: AuditLogRegistro[];
}

export interface ServerRouteContext {
  getSupabase: () => SupabaseClient<any, any, any> | null;
  ensureInitialSync: () => Promise<void>;
  getState: () => ServerInMemoryState;
  getTargetEmpresaId: (req: Request | any) => string | null;
  belongsToTenant: (entityEmpresaId: string | null | undefined, targetEmpresaId: string | null | undefined) => boolean;
  requireModule: (modulo: ModuloSistema) => (req: any, res: Response, next: NextFunction) => any;
  requirePermission: (...perms: Array<keyof PermissoesUsuario>) => (req: any, res: Response, next: NextFunction) => any;
  requireSuperAdmin: (req: any, res: Response, next: NextFunction) => any;
  gerarTokenJwt: (payload: {
    userId: string;
    empresaId?: string;
    perfil: string;
    login: string;
    tokenVersion?: number;
    [key: string]: any;
  }, expiresInSeconds?: number) => string;
  verificarTokenJwt: (token: string) => any;
  hashSenha: (plain: string) => string;
  verificarSenha: (plain: string, stored?: string) => boolean;
  gerarProximoCodigoPedido: (empresaId?: string) => Promise<string>;
  gerarProximoNumeroOp: (empresaId?: string) => Promise<string>;
  gerarOpsAutomaticasParaPedido: (params: {
    pedido: Pedido;
    empId: string;
    origemLabel?: string;
    estoqueAntesPorProduto?: Map<string, number>;
    persistirSupabase?: boolean;
  }) => Promise<OrdemProducao[]>;
  registrarMovimentacaoEstoque: (params: {
    produtoId: string;
    empresaId?: string;
    tipoMovimentacao: TipoMovimentacaoEstoque;
    deltaCheio: number;
    deltaVazio?: number;
    pedidoId?: string;
    pedidoCodigo?: string;
    entregadorId?: string;
    entregadorNome?: string;
    usuarioResponsavel?: string;
    motivo?: string;
    ordemProducaoId?: string;
    executedByUserId?: string;
  }) => Promise<MovimentacaoEstoque | null>;
  registrarEventoPedido: (params: {
    empresaId: string;
    pedidoId: string;
    tipo: string;
    descricao: string;
    metadata?: Record<string, any>;
    usuarioId?: string;
    usuarioNome?: string;
  }) => Promise<PedidoEvento>;
  registrarAuditLog: (params: {
    empresaId?: string;
    usuarioId?: string;
    usuarioNome?: string;
    acao: string;
    entidade: string;
    entidadeId?: string;
    detalhes?: Record<string, any>;
    ip?: string;
  }) => Promise<AuditLogRegistro>;
  dispararNotificacaoPush: (dados: {
    entregadorId: string;
    titulo: string;
    corpo: string;
    tipo?: NotificacaoPush['tipo'];
    pedidoId?: string;
    pedidoCodigo?: string;
    valorTotal?: number;
    bairroNome?: string;
    endereco?: string;
    itensResumo?: string;
    prioridade?: NotificacaoPush['prioridade'];
  }) => Promise<NotificacaoPush>;
  getFreshEmpresas: () => Promise<Empresa[]>;
  getFreshProdutos: () => Promise<Produto[]>;
  getFreshClientes: () => Promise<Cliente[]>;
  getFreshPedidos: () => Promise<Pedido[]>;
  getFreshUsuarios: () => Promise<Usuario[]>;
  getFreshEntregadores: () => Promise<Entregador[]>;
  getFreshTurnos: () => Promise<TurnoEntregador[]>;
  getFreshVeiculos: () => Promise<Veiculo[]>;
  enrichUsuarioWithRoles: (user: Usuario) => Usuario;
  sincronizarEmpresaModulosSupabase: (
    empresaId: string,
    modulos: ModuloSistema[],
    origem?: 'PLANO' | 'ADDON' | 'TRIAL',
    empresaRef?: Empresa | null
  ) => Promise<void>;
  sanitizarUsuarioSaida: (u: Usuario) => Usuario;
  syncSupabaseAuthUser: (email?: string, plainPassword?: string, metadata?: Record<string, any>) => Promise<void>;
}
