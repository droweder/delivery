import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { GoogleGenAI, Type } from '@google/genai';
import {
  INITIAL_BAIRROS,
  INITIAL_CLIENTES,
  INITIAL_COLABORADORES,
  INITIAL_EMPRESAS,
  INITIAL_ENTREGADORES,
  INITIAL_PEDIDOS,
  INITIAL_PRODUTOS,
  INITIAL_TURNOS,
  INITIAL_USUARIOS,
  INITIAL_VEICULOS,
} from './src/data/initialData.js';
import { SQL_SCHEMA_POSTGRESQL, SQL_TRIGGER_ESTOQUE } from './src/data/schemaSql.js';
import { normalizarCodigoProduto } from './src/lib/produto.js';
import { gerarPixCopiaCola, sanitizarTxid } from './src/lib/pixPayload.js';
import { TRANSICOES_OP, quantidadeNaUnidadeEstoque, calcularConsumoMedioDiarioProduto, calcularQtdOpAutomatica } from './src/lib/producao.js';
import { regrasOperacaoDaEmpresa } from './src/lib/operacaoRegras.js';
import {
  avaliarAptidaoRhEntregador,
  colaboradorAtuaComoEntregador,
  dataHojeLocalIso,
  ehCargoDeEntrega,
  nomeSemComplementoParenteses,
  encontrarColaboradorDoEntregador,
} from './src/lib/vinculoRh.js';
import {
  AuditLogRegistro,
  BairroTaxa,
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
  FormaPagamento,
  FrotaAbastecimento,
  FrotaManutencao,
  ItemPedido,
  MovimentacaoEstoque,
  NotificacaoPush,
  PagamentoItem,
  Pedido,
  PedidoEvento,
  Produto,
  PushSubscriptionData,
  RecebimentoFiado,
  StatusPedido,
  SyncQueueItem,
  TipoEntrega,
  TipoMovimentacaoEstoque,
  TurnoEntregador,
  Usuario,
  Veiculo,
  PontoLocalizacaoHistorico,
  CascoItemRecolhimento,
  ItemEstruturaProduto,
  OrdemProducao,
  InsumoOrdemProducao,
  StatusOrdemProducao,
  TipoOrigemOP,
  TipoItemProduto,
  ModuloSistema,
  PermissoesUsuario,
  PlanoEmpresa,
  BillingEvento,
  QuotasEmpresa,
  SolicitacaoUpgrade,
  AssignmentType,
  Role,
  UserRoleAssignment,
  RoleHolderResolution,
} from './src/types.js';
import type { ServerInMemoryState, ServerRouteContext } from './src/server/types.js';
import { registerSaasAuthSecurityRoutes } from './src/server/routes/saasAuthRoutes.js';
import { registerPdvCatalogoRoutes } from './src/server/routes/pdvCatalogoRoutes.js';
import { registerLogisticaFrotaRoutes } from './src/server/routes/logisticaFrotaRoutes.js';
import { registerEstoqueFinProducaoRoutes } from './src/server/routes/estoqueFinRoutes.js';
import {
  CATALOGO_MODULOS,
  DIAS_TRIAL_PADRAO,
  PLANOS_PRESETS,
  VALOR_BASE_CORE,
  calcularValorSugeridoModulos,
  empresaPossuiModulo,
  normalizarModulosComDependencias,
  obterModuloCatalogo,
  obterModulosContratadosPermanentes,
  obterTrialsAtivosEmpresa,
  obterTrialsExpiradosEmpresa,
  removerModuloComDependentes,
  resolverModulosAtivosEmpresa,
} from './src/config/modulesCatalog.js';
import {
  aplicarPromocao,
  avaliarNovoFiado,
  calcularCashback,
  cargaDeItens,
  chaveCasco,
  dataNoFuso,
  diasBloqueioFiado,
  diasDividaFiado,
  empresaPodeVender,
  excessoDeCapacidade,
  fusoDaEmpresa,
  isoNoFuso,
  minutosAntecedenciaAgenda,
  motivoLimiteVenda,
  normalizarLimitesVenda,
  normalizarPedidoRecorrente,
  normalizarPromocoes,
  normalizarSaldoCasco,
  quantidadesTotaisPorProduto,
  quantidadeVendidaNoDia,
  pedidoDentroDaJanela,
  somarCarga,
  unificarSaldoCasco,
  validarDisponibilidadeItens,
  valorFiadoDePagamentos,
} from './src/lib/operacaoRegras.js';
import {
  filtrarProdutosNaoSobEncomenda,
  liberarReservaCarrinhoSessao,
  montarFonteCompromisso,
  registerEstoqueCompromissoRoutes,
} from './src/server/estoqueCompromisso.js';

// In-Memory Relational Store
let empresas: Empresa[] = [...INITIAL_EMPRESAS];
let bairros: BairroTaxa[] = [...INITIAL_BAIRROS];
let produtos: Produto[] = [...INITIAL_PRODUTOS];
let clientes: Cliente[] = [...INITIAL_CLIENTES];
let entregadores: Entregador[] = [...INITIAL_ENTREGADORES];
let colaboradores: Colaborador[] = [...INITIAL_COLABORADORES];
let veiculos: Veiculo[] = [...INITIAL_VEICULOS];
let turnos: TurnoEntregador[] = [...INITIAL_TURNOS];
let usuarios: Usuario[] = [...INITIAL_USUARIOS];
let pedidos: Pedido[] = [...INITIAL_PEDIDOS];
let fechamentos: FechamentoCaixaEntregador[] = [];
let solicitacoesUpgrade: SolicitacaoUpgrade[] = [];
let billingEventos: BillingEvento[] = [];
let recebimentosFiado: RecebimentoFiado[] = [];
let produtosEstruturas: ItemEstruturaProduto[] = [];
let ordensProducao: OrdemProducao[] = [];
let ordensProducaoInsumos: InsumoOrdemProducao[] = [];
let roles: Role[] = [];
let userRoleAssignments: UserRoleAssignment[] = [];
let caixasBalcao: CaixaBalcao[] = [];
let comprasEstoque: CompraEstoque[] = [];
let contasPagar: ContaPagar[] = [];
let cuponsDesconto: CupomDesconto[] = [];
let comodatosVasilhames: ComodatoVasilhame[] = [];
let frotaAbastecimentos: FrotaAbastecimento[] = [];
let frotaManutencoes: FrotaManutencao[] = [];
let faturasSaas: FaturaSaas[] = [];
let pedidosEventos: PedidoEvento[] = [];
let auditLogs: AuditLogRegistro[] = [];

let orderCounter = 1045;
let opCounter = 2000;

function inferirDepartamentoPorPerfil(perfil: string): string {
  switch (perfil) {
    case 'ADMIN':
      return 'Diretoria';
    case 'GERENTE':
      return 'Operações';
    case 'ATENDENTE_PDV':
      return 'Comercial / PDV';
    case 'ENTREGADOR':
      return 'Logística';
    default:
      return 'Geral';
  }
}

function inicializarCargosEmMemoria() {
  if (roles.length > 0) return;
  const roleMap = new Map<string, Role>();

  for (const u of usuarios) {
    if (!u.empresaId) continue;
    const roleName = (u.cargo || '').trim() || u.perfil;
    const key = `${u.empresaId}:${roleName.toLowerCase()}`;
    let role = roleMap.get(key);
    if (!role) {
      role = {
        id: `role_init_${roleMap.size + 1}`,
        empresaId: u.empresaId,
        name: roleName,
        department: inferirDepartamentoPorPerfil(u.perfil),
        quantidadeVagas: 0,
        permissions: { ...(u.permissoes || {}) },
        isActive: true,
        createdAt: u.criadoEm || new Date().toISOString(),
      };
      roleMap.set(key, role);
      roles.push(role);
    }

    if (u.ativo) {
      role.quantidadeVagas += 1;
      userRoleAssignments.push({
        id: `ura_init_${userRoleAssignments.length + 1}`,
        empresaId: u.empresaId,
        roleId: role.id,
        userId: u.id,
        startDate: u.criadoEm || new Date().toISOString(),
        endDate: null,
        assignmentType: 'titular',
        notes: 'Vínculo inicial automático',
        createdAt: new Date().toISOString(),
      });
    }
  }

  for (const r of roles) {
    if (r.quantidadeVagas < 1) r.quantidadeVagas = 1;
  }
}

inicializarCargosEmMemoria();

// Histórico de Localizações GPS / Telemetria dos Entregadores
const agoraTimestamp = Date.now();
let historicoLocalizacoes: PontoLocalizacaoHistorico[] = [
  // Marcos Vinicius (e1) - rota ativa hoje
  {
    id: 'loc_init_1',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55052,
    lng: -46.633308,
    velocidadeKmh: 0,
    bateriaNivel: 98,
    precisaoMetros: 5,
    statusEntregador: 'DISPONIVEL',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 110).toISOString(),
  },
  {
    id: 'loc_init_2',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55210,
    lng: -46.63510,
    velocidadeKmh: 28,
    bateriaNivel: 97,
    precisaoMetros: 8,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1039',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 95).toISOString(),
  },
  {
    id: 'loc_init_3',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55420,
    lng: -46.63780,
    velocidadeKmh: 36,
    bateriaNivel: 97,
    precisaoMetros: 6,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1039',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 85).toISOString(),
  },
  {
    id: 'loc_init_4',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55640,
    lng: -46.64050,
    velocidadeKmh: 0,
    bateriaNivel: 96,
    precisaoMetros: 4,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1039',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 70).toISOString(),
  },
  {
    id: 'loc_init_5',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55810,
    lng: -46.64320,
    velocidadeKmh: 32,
    bateriaNivel: 95,
    precisaoMetros: 7,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1040',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 55).toISOString(),
  },
  {
    id: 'loc_init_6',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.56100,
    lng: -46.64750,
    velocidadeKmh: 34,
    bateriaNivel: 94,
    precisaoMetros: 5,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1040',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 40).toISOString(),
  },
  {
    id: 'loc_init_7',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.56350,
    lng: -46.65200,
    velocidadeKmh: 0,
    bateriaNivel: 93,
    precisaoMetros: 4,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1040',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 25).toISOString(),
  },
  {
    id: 'loc_init_8',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55880,
    lng: -46.64650,
    velocidadeKmh: 30,
    bateriaNivel: 93,
    precisaoMetros: 6,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1041',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 12).toISOString(),
  },
  {
    id: 'loc_init_9',
    empresaId: 'emp1',
    entregadorId: 'e1',
    entregadorNome: 'Marcos Vinicius',
    lat: -23.55520,
    lng: -46.64300,
    velocidadeKmh: 24,
    bateriaNivel: 92,
    precisaoMetros: 5,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1041',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 2).toISOString(),
  },

  // Lucas Gabriel (e2)
  {
    id: 'loc_init_10',
    empresaId: 'emp1',
    entregadorId: 'e2',
    entregadorNome: 'Lucas Gabriel',
    lat: -23.55052,
    lng: -46.633308,
    velocidadeKmh: 0,
    bateriaNivel: 95,
    precisaoMetros: 5,
    statusEntregador: 'DISPONIVEL',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 180).toISOString(),
  },
  {
    id: 'loc_init_11',
    empresaId: 'emp1',
    entregadorId: 'e2',
    entregadorNome: 'Lucas Gabriel',
    lat: -23.56010,
    lng: -46.63900,
    velocidadeKmh: 35,
    bateriaNivel: 91,
    precisaoMetros: 8,
    statusEntregador: 'EM_ROTA',
    pedidoCodigoEmAndamento: '#1037',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 150).toISOString(),
  },
  {
    id: 'loc_init_12',
    empresaId: 'emp1',
    entregadorId: 'e2',
    entregadorNome: 'Lucas Gabriel',
    lat: -23.56800,
    lng: -46.65200,
    velocidadeKmh: 0,
    bateriaNivel: 85,
    precisaoMetros: 5,
    statusEntregador: 'DISPONIVEL',
    timestamp: new Date(agoraTimestamp - 1000 * 60 * 5).toISOString(),
  },
];

let movimentacoesEstoque: MovimentacaoEstoque[] = [
  {
    id: 'mov_init_1',
    produtoId: 'p1',
    produtoNome: 'Botijão de Gás P13 (Ultragaz)',
    tipoVasilhame: 'P13',
    tipoMovimentacao: 'ENTRADA',
    quantidadeCheio: 50,
    quantidadeVazio: 0,
    estoqueCheioAnterior: 0,
    estoqueCheioAtual: 50,
    estoqueVazioAnterior: 30,
    estoqueVazioAtual: 30,
    usuarioResponsavel: 'Administrador',
    motivo: 'Carga inicial de estoque da base',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  },
  {
    id: 'mov_init_2',
    produtoId: 'p2',
    produtoNome: 'Água Mineral 20L (Indaiá)',
    tipoVasilhame: 'P20L',
    tipoMovimentacao: 'ENTRADA',
    quantidadeCheio: 80,
    quantidadeVazio: 0,
    estoqueCheioAnterior: 0,
    estoqueCheioAtual: 80,
    estoqueVazioAnterior: 45,
    estoqueVazioAtual: 45,
    usuarioResponsavel: 'Administrador',
    motivo: 'Carga inicial de estoque da base',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  },
];
let syncAuditLog: Array<{
  id: string;
  idempotencyKey: string;
  entregadorId: string;
  pedidoId: string;
  tipoAcao?: string;
  timestampOffline: string;
  timestampServidor: string;
}> = [];

const defaultPermissoes = {
  ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    operarCaixaBalcao: true,
    realizarAcertoCaixa: true,
    gerenciarJornadas: true,
    gerenciarContasPagar: true,
    gerenciarContasReceber: true,
    verDreFinanceiro: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    configurarRegrasNegocio: true,
    importarErp: true,
  },
  GERENTE: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    operarCaixaBalcao: true,
    realizarAcertoCaixa: true,
    gerenciarJornadas: true,
    gerenciarContasPagar: false,
    gerenciarContasReceber: true,
    verDreFinanceiro: false,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: true,
  },
  ATENDENTE_PDV: {
    emitirPedidos: true,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: true,
    devolverPedidos: false,
    operarCaixaBalcao: false,
    realizarAcertoCaixa: false,
    gerenciarJornadas: false,
    gerenciarContasPagar: false,
    gerenciarContasReceber: false,
    verDreFinanceiro: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: false,
  },
  ENTREGADOR: {
    emitirPedidos: false,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: false,
    devolverPedidos: true,
    operarCaixaBalcao: false,
    realizarAcertoCaixa: false,
    gerenciarJornadas: false,
    gerenciarContasPagar: false,
    gerenciarContasReceber: false,
    verDreFinanceiro: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: false,
  },
  SUPER_ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    operarCaixaBalcao: true,
    realizarAcertoCaixa: true,
    gerenciarJornadas: true,
    gerenciarContasPagar: true,
    gerenciarContasReceber: true,
    verDreFinanceiro: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    configurarRegrasNegocio: true,
    importarErp: true,
  },
};

// Helper para Registrar Movimentações de Estoque e Vasilhames (Atômico e Assíncrono)
async function registrarMovimentacaoEstoque(dados: {
  produtoId: string;
  empresaId?: string;
  tipoMovimentacao: TipoMovimentacaoEstoque;
  deltaCheio: number; // positivo aumenta, negativo reduz
  deltaVazio?: number; // positivo aumenta, negativo reduz
  pedidoId?: string;
  pedidoCodigo?: string;
  entregadorId?: string;
  entregadorNome?: string;
  usuarioResponsavel?: string;
  motivo?: string;
  ordemProducaoId?: string;
  executedByUserId?: string;
}): Promise<MovimentacaoEstoque | null> {
  const prod = produtos.find(
    (p) => p.id === dados.produtoId && (!dados.empresaId || belongsToTenant(p.empresaId, dados.empresaId))
  );
  if (!prod) return null;

  const deltaCheio = Number(dados.deltaCheio) || 0;
  const deltaVazio = Number(dados.deltaVazio ?? 0) || 0;
  const estoqueCheioAnterior = Number(prod.estoqueCheio ?? prod.estoqueAtual ?? 0);
  const estoqueVazioAnterior = Number(prod.estoqueVazio ?? 0);

  prod.estoqueCheio = Math.max(0, estoqueCheioAnterior + deltaCheio);
  prod.estoqueAtual = prod.estoqueCheio;
  prod.estoqueVazio = Math.max(0, estoqueVazioAnterior + deltaVazio);
  prod.atualizadoEm = new Date().toISOString();

  const empIdMov = prod.empresaId || dados.empresaId || 'emp1';
  const mov: MovimentacaoEstoque = {
    id: `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    empresaId: empIdMov,
    produtoId: prod.id,
    produtoNome: prod.nome,
    tipoVasilhame: prod.tipoVasilhame,
    tipoMovimentacao: dados.tipoMovimentacao,
    quantidadeCheio: Math.abs(deltaCheio),
    quantidadeVazio: Math.abs(deltaVazio),
    estoqueCheioAnterior,
    estoqueCheioAtual: prod.estoqueCheio,
    estoqueVazioAnterior,
    estoqueVazioAtual: prod.estoqueVazio,
    pedidoId: dados.pedidoId,
    pedidoCodigo: dados.pedidoCodigo,
    entregadorId: dados.entregadorId,
    entregadorNome: dados.entregadorNome,
    usuarioResponsavel: dados.usuarioResponsavel || 'Sistema',
    motivo: dados.motivo,
    timestamp: new Date().toISOString(),
  };

  movimentacoesEstoque.unshift(mov);
  if (movimentacoesEstoque.length > 500) movimentacoesEstoque.pop();

  try {
    const supabase = getSupabase();
    if (supabase) {
      const movDb: Record<string, any> = {
        id: mov.id,
        empresa_id: empIdMov,
        produto_id: prod.id,
        produto_nome: prod.nome,
        tipo_vasilhame: prod.tipoVasilhame,
        tipo_movimentacao: dados.tipoMovimentacao,
        quantidade: Math.abs(deltaCheio) || Math.abs(deltaVazio),
        quantidade_cheio: Math.abs(deltaCheio),
        quantidade_vazio: Math.abs(deltaVazio),
        estoque_anterior: estoqueCheioAnterior,
        estoque_atual: prod.estoqueCheio,
        estoque_cheio_anterior: estoqueCheioAnterior,
        estoque_cheio_atual: prod.estoqueCheio,
        estoque_vazio_anterior: estoqueVazioAnterior,
        estoque_vazio_atual: prod.estoqueVazio,
        pedido_id: dados.pedidoId || null,
        pedido_codigo: dados.pedidoCodigo || null,
        entregador_id: dados.entregadorId || null,
        entregador_nome: dados.entregadorNome || null,
        usuario_responsavel: dados.usuarioResponsavel || 'Sistema',
        executed_by_user_id: dados.executedByUserId || null,
        motivo: dados.motivo || null,
        timestamp: mov.timestamp,
      };
      const { error: movErr } = await supabase.from('movimentacoes_estoque').insert([movDb]);
      if (movErr && /executed_by_user_id/i.test(movErr.message || '')) {
        delete movDb.executed_by_user_id;
        await supabase.from('movimentacoes_estoque').insert([movDb]);
      }
      await supabase
        .from('produtos')
        .update({
          estoque_cheio: prod.estoqueCheio,
          estoque_vazio: prod.estoqueVazio,
          estoque_atual: prod.estoqueCheio,
          atualizado_em: prod.atualizadoEm,
        })
        .eq('id', prod.id);
    }
  } catch (e: any) {
    console.warn('[Supabase Movimentação] Erro:', e?.message || e);
  }

  return mov;
}

async function registrarEventoPedido(params: {
  empresaId: string;
  pedidoId: string;
  tipo: string;
  descricao: string;
  metadata?: Record<string, any>;
  usuarioId?: string;
  usuarioNome?: string;
}): Promise<PedidoEvento> {
  const ev: PedidoEvento = {
    id: `pev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    empresaId: params.empresaId || 'emp1',
    pedidoId: params.pedidoId,
    tipo: params.tipo,
    descricao: params.descricao,
    metadata: params.metadata || undefined,
    usuarioId: params.usuarioId,
    usuarioNome: params.usuarioNome,
    criadoEm: new Date().toISOString(),
  };
  pedidosEventos.push(ev);
  if (pedidosEventos.length > 3000) pedidosEventos.shift();

  try {
    const supabase = getSupabase();
    if (supabase) {
      await supabase.from('pedidos_eventos').insert([
        {
          id: ev.id,
          empresa_id: ev.empresaId,
          pedido_id: ev.pedidoId,
          tipo: ev.tipo,
          descricao: ev.descricao,
          metadata: ev.metadata || {},
          usuario_id: ev.usuarioId || null,
          usuario_nome: ev.usuarioNome || null,
          criado_em: ev.criadoEm,
        },
      ]);
    }
  } catch (e: any) {
    console.warn('[Supabase PedidoEvento] Erro:', e?.message || e);
  }
  return ev;
}

async function registrarAuditLog(params: {
  empresaId?: string;
  usuarioId?: string;
  usuarioNome?: string;
  acao: string;
  entidade: string;
  entidadeId?: string;
  detalhes?: Record<string, any>;
  ip?: string;
}): Promise<AuditLogRegistro> {
  const reg: AuditLogRegistro = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    empresaId: params.empresaId,
    usuarioId: params.usuarioId,
    usuarioNome: params.usuarioNome,
    acao: params.acao,
    entidade: params.entidade,
    entidadeId: params.entidadeId,
    detalhes: params.detalhes || undefined,
    ip: params.ip,
    criadoEm: new Date().toISOString(),
  };
  auditLogs.unshift(reg);
  if (auditLogs.length > 2000) auditLogs.pop();

  try {
    const supabase = getSupabase();
    if (supabase) {
      await supabase.from('audit_logs').insert([
        {
          id: reg.id,
          empresa_id: reg.empresaId || null,
          usuario_id: reg.usuarioId || null,
          usuario_nome: reg.usuarioNome || null,
          acao: reg.acao,
          entidade: reg.entidade,
          entidade_id: reg.entidadeId || null,
          detalhes: reg.detalhes || {},
          ip: reg.ip || null,
          criado_em: reg.criadoEm,
        },
      ]);
    }
  } catch (e: any) {
    console.warn('[Supabase AuditLog] Erro:', e?.message || e);
  }
  return reg;
}

function sincronizarContagemEntregadores(ids: Array<string | undefined>) {
  const unicos = Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
  const supabase = getSupabase();
  unicos.forEach((entId) => {
    const ent = entregadores.find((e) => e.id === entId);
    if (!ent) return;
    const ativos = pedidos.filter((p) => p.entregadorId === ent.id && p.status === 'EM_ROTA').length;
    ent.pedidosAtivosCount = ativos;
    if (ent.status !== 'FOLGA') {
      ent.status = ativos > 0 ? 'EM_ROTA' : 'DISPONIVEL';
    }
    if (supabase) {
      Promise.resolve(
        supabase
          .from('entregadores')
          .update({
            pedidos_ativos_count: ent.pedidosAtivosCount,
            status: ent.status,
          })
          .eq('id', ent.id)
      ).catch(() => {});
    }
  });
}

async function registrarExtratoCashbackDb(params: {
  empresaId: string;
  clienteId: string;
  pedidoId?: string;
  tipo: 'CREDITO' | 'DEBITO';
  valor: number;
  saldoApos: number;
  descricao: string;
}) {
  try {
    const supabase = getSupabase();
    if (supabase) {
      await supabase.from('extratos_cashback').insert([
        {
          id: `cb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresa_id: params.empresaId,
          cliente_id: params.clienteId,
          pedido_id: params.pedidoId || null,
          tipo: params.tipo,
          valor: params.valor,
          saldo_apos: params.saldoApos,
          descricao: params.descricao,
          criado_em: new Date().toISOString(),
        },
      ]);
    }
  } catch (e: any) {
    console.warn('[Supabase Cashback Extrato] Erro:', e?.message || e);
  }
}

async function reverterEfeitosPedidoAoCancelar(
  pedido: Pedido,
  statusAnterior: StatusPedido,
  responsavel: string
) {
  const empIdPed = pedido.empresaId || 'emp1';
  const jaBaixouEntrega = statusAnterior === 'ENTREGUE' || statusAnterior === 'CONCLUIDO';
  const jaSaiuEstoque =
    statusAnterior === 'EM_ROTA' || statusAnterior === 'ENTREGUE' || statusAnterior === 'CONCLUIDO';

  // 1. Estorna estoque cheio (e descontos de vazio recolhido caso já tivesse dado baixa)
  if (jaSaiuEstoque) {
    for (const it of pedido.itens || []) {
      const vaziosRecolhidos = jaBaixouEntrega ? Number(it.vasilhamesRecolhidosReais || 0) : 0;
      await registrarMovimentacaoEstoque({
        produtoId: it.produtoId,
        empresaId: empIdPed,
        tipoMovimentacao: 'CANCELAMENTO_ESTORNO',
        deltaCheio: it.quantidade,
        deltaVazio: -vaziosRecolhidos,
        pedidoId: pedido.id,
        pedidoCodigo: pedido.codigo,
        entregadorId: pedido.entregadorId,
        entregadorNome: pedido.entregadorNome,
        usuarioResponsavel: responsavel,
        motivo: `Estorno por cancelamento do pedido ${pedido.codigo} (estava ${statusAnterior})`,
      });
    }
  }

  // 2. Se já tinha concluído/entregue, estorna Fiado, Vale-Casco, Comodato e Cashback ganho
  const cli = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, empIdPed));
  if (cli) {
    let alterouCli = false;
    if (jaBaixouEntrega) {
      const listaPg: PagamentoItem[] =
        pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
          ? pedido.pagamentosRealizados
          : pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0
          ? pedido.pagamentosPrevistos
          : [
              {
                forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista,
                valor: pedido.valorRecebido ?? pedido.total,
              },
            ];

      const valorFiado = listaPg
        .filter((pg) => pg.forma === 'A_PRAZO_FIADO')
        .reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0);

      if (valorFiado > 0) {
        cli.saldoDevedor = Number(Math.max(0, (cli.saldoDevedor || 0) - valorFiado).toFixed(2));
        alterouCli = true;
      }

      if (pedido.valeCascoGerado && cli.vasilhamesPendentes) {
        for (const it of pedido.itens || []) {
          const pend = Number(it.vasilhamesPendentes || 0);
          const chave = chaveCasco(it.tipoVasilhame);
          if (pend > 0 && chave) {
            cli.vasilhamesPendentes[chave] = Math.max(0, (cli.vasilhamesPendentes[chave] || 0) - pend);
            alterouCli = true;
          }
        }
      }

      if (pedido.tipoEntrega === 'RETIRADA_BALCAO' && cli.vasilhamesComCliente) {
        for (const it of pedido.itens || []) {
          const chave = chaveCasco(it.tipoVasilhame);
          if (it.tipoVenda === 'COMPLETO' && chave) {
            cli.vasilhamesComCliente[chave] = Math.max(0, (cli.vasilhamesComCliente[chave] || 0) - Number(it.quantidade || 0));
            alterouCli = true;
          }
        }
      }

      if (pedido.cashbackGanho && pedido.cashbackGanho > 0) {
        const cbEstorno = Number(pedido.cashbackGanho);
        cli.saldoCashback = Number(Math.max(0, (cli.saldoCashback || 0) - cbEstorno).toFixed(2));
        cli.pontosFidelidade = Math.max(0, (cli.pontosFidelidade || 0) - Math.max(1, Math.round(cbEstorno)));
        pedido.cashbackGanho = 0;
        alterouCli = true;
        await registrarExtratoCashbackDb({
          empresaId: empIdPed,
          clienteId: cli.id,
          pedidoId: pedido.id,
          tipo: 'DEBITO',
          valor: cbEstorno,
          saldoApos: cli.saldoCashback,
          descricao: `Estorno de cashback por cancelamento do pedido ${pedido.codigo}`,
        });
      }
    }

    if ((pedido.descontoCashbackUsado || 0) > 0) {
      const cbRestaurado = Number(pedido.descontoCashbackUsado || 0);
      cli.saldoCashback = Number(((cli.saldoCashback || 0) + cbRestaurado).toFixed(2));
      pedido.descontoCashbackUsado = 0;
      alterouCli = true;
      await registrarExtratoCashbackDb({
        empresaId: empIdPed,
        clienteId: cli.id,
        pedidoId: pedido.id,
        tipo: 'CREDITO',
        valor: cbRestaurado,
        saldoApos: cli.saldoCashback,
        descricao: `Devolução de cashback resgatado no pedido ${pedido.codigo}`,
      });
    }

    if (alterouCli) {
      if (pedido.cliente) {
        pedido.cliente.saldoDevedor = cli.saldoDevedor;
        pedido.cliente.saldoCashback = cli.saldoCashback;
        pedido.cliente.pontosFidelidade = cli.pontosFidelidade;
        pedido.cliente.vasilhamesPendentes = { ...cli.vasilhamesPendentes };
        if (cli.vasilhamesComCliente) pedido.cliente.vasilhamesComCliente = { ...cli.vasilhamesComCliente };
      }
      await persistirFinanceiroCliente(cli);
    }
  }

  // 3. Reverte uso de cupom e cancela OPs vinculadas ainda não concluídas
  if (pedido.cupomCodigo) {
    const cupom = cuponsDesconto.find(
      (cp) => belongsToTenant(cp.empresaId, empIdPed) && cp.codigo.toUpperCase() === pedido.cupomCodigo!.toUpperCase()
    );
    if (cupom && cupom.usosAtuais > 0) {
      cupom.usosAtuais -= 1;
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('cupons_desconto').update({ usos_atuais: cupom.usosAtuais }).eq('id', cupom.id).then(() => {}, () => {});
      }
    }
  }

  const opsVinculadas = ordensProducao.filter(
    (op) => op.pedidoId === pedido.id && op.status !== 'CONCLUIDA' && op.status !== 'CANCELADA'
  );
  if (opsVinculadas.length > 0) {
    const supabase = getSupabase();
    for (const op of opsVinculadas) {
      op.status = 'CANCELADA';
      op.observacoes = `${op.observacoes ? `${op.observacoes} | ` : ''}Cancelada junto ao pedido ${pedido.codigo}`.trim();
      if (supabase) {
        await supabase.from('ordens_producao').update({ status: 'CANCELADA', observacoes: op.observacoes }).eq('id', op.id).then(() => {}, () => {});
      }
    }
  }
}

async function aplicarAjusteItensEGpsNaBaixa(pedido: Pedido, payload: any) {
  if (!payload) return;
  const empIdPed = pedido.empresaId || 'emp1';

  if (Array.isArray(payload.itensEntregues) && payload.itensEntregues.length > 0) {
    const itensOriginais = [...pedido.itens];
    const novosItens: ItemPedido[] = [];

    for (const orig of itensOriginais) {
      const match = payload.itensEntregues.find(
        (it: any) => (it.id && it.id === orig.id) || it.produtoId === orig.produtoId
      );
      const qtdEntregue = match ? Math.max(0, Number(match.quantidade) || 0) : 0;

      if (qtdEntregue < orig.quantidade) {
        const diffRetorno = orig.quantidade - qtdEntregue;
        await registrarMovimentacaoEstoque({
          produtoId: orig.produtoId,
          empresaId: empIdPed,
          tipoMovimentacao: 'RETORNO_ROTA',
          deltaCheio: diffRetorno,
          deltaVazio: 0,
          pedidoId: pedido.id,
          pedidoCodigo: pedido.codigo,
          entregadorId: pedido.entregadorId,
          entregadorNome: pedido.entregadorNome,
          motivo: `Retorno parcial na porta do cliente (${pedido.codigo}): entregue ${qtdEntregue} de ${orig.quantidade}`,
        });
      } else if (qtdEntregue > orig.quantidade) {
        const diffExtra = qtdEntregue - orig.quantidade;
        await registrarMovimentacaoEstoque({
          produtoId: orig.produtoId,
          empresaId: empIdPed,
          tipoMovimentacao: 'SAIDA_VENDA',
          deltaCheio: -diffExtra,
          deltaVazio: 0,
          pedidoId: pedido.id,
          pedidoCodigo: pedido.codigo,
          entregadorId: pedido.entregadorId,
          entregadorNome: pedido.entregadorNome,
          motivo: `Item adicional entregue na porta (${pedido.codigo})`,
        });
      }

      if (qtdEntregue > 0) {
        const precisaCasco = orig.tipoVenda === 'RECARGA' && orig.tipoVasilhame !== 'NENHUM';
        novosItens.push({
          ...orig,
          quantidade: qtdEntregue,
          subtotal: Number((orig.precoUnitario * qtdEntregue).toFixed(2)),
          vasilhamesRecolhidosEsperados: precisaCasco ? qtdEntregue : 0,
        });
      }
    }

    if (novosItens.length > 0) {
      pedido.itens = novosItens;
      pedido.subtotal = Number(
        novosItens.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0).toFixed(2)
      );
      pedido.total = Number(
        Math.max(0, pedido.subtotal + (pedido.taxaEntrega || 0) - (pedido.desconto || 0)).toFixed(2)
      );
    }
  }

  const valorCascoCobrado = Number(payload.valorCascoCobrado || 0);
  if (Number.isFinite(valorCascoCobrado) && valorCascoCobrado > 0) {
    pedido.valorCascoCobrado = Number(valorCascoCobrado.toFixed(2));
    pedido.total = Number(
      Math.max(0, pedido.subtotal + (pedido.taxaEntrega || 0) - (pedido.desconto || 0) + pedido.valorCascoCobrado).toFixed(2)
    );
  }
  if (payload.totalAjustado !== undefined && payload.totalAjustado !== null && Number.isFinite(Number(payload.totalAjustado))) {
    pedido.total = Number(Math.max(0, Number(payload.totalAjustado)).toFixed(2));
  }
  if (payload.comprovanteEntrega && typeof payload.comprovanteEntrega === 'object') {
    pedido.comprovanteEntrega = {
      ...payload.comprovanteEntrega,
      registradoEm: payload.comprovanteEntrega.registradoEm || new Date().toISOString(),
    };
  }

  if (
    payload.atualizarGpsCliente &&
    typeof payload.latConfirmacao === 'number' &&
    typeof payload.lngConfirmacao === 'number'
  ) {
    if (pedido.cliente) {
      pedido.cliente.lat = payload.latConfirmacao;
      pedido.cliente.lng = payload.lngConfirmacao;
    }
    const cli = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, empIdPed));
    if (cli) {
      cli.lat = payload.latConfirmacao;
      cli.lng = payload.lngConfirmacao;
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('clientes')
          .update({ lat: cli.lat, lng: cli.lng })
          .eq('id', cli.id)
          .then(() => {}, () => {});
      }
    }
  }
}


// Supabase Lazy Client
let supabaseClient: any = null;
let supabaseKeyRoleStatus: 'service_role' | 'anon' | 'missing' | 'unknown' = 'missing';
let supabaseServiceRoleWarningShown = false;

// Seed local opcional de senha do Super Admin via variável de ambiente (nunca em initialData.ts)
if (process.env.SUPER_ADMIN_PASSWORD) {
  const sa = usuarios.find((u) => u.id === 'super_admin_master');
  if (sa && !sa.senha) {
    sa.senha = hashSenha(process.env.SUPER_ADMIN_PASSWORD);
    if (process.env.SUPER_ADMIN_PIN) {
      sa.pinAcesso = normalizarPinAcesso(process.env.SUPER_ADMIN_PIN);
    }
  }
}

// --------------------------------------------------------------------------
// JWT AUTH & MULTI-TENANT ISOLATION UTILITIES
// --------------------------------------------------------------------------
const JWT_SECRET = (() => {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    console.warn('[Security] JWT_SECRET não configurado em produção! Gerando segredo efêmero para este processo.');
    return crypto.randomBytes(48).toString('hex');
  }
  const devSeed = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || 'movedelivery-dev-secret').trim();
  console.warn('[Security] JWT_SECRET não configurado. Usando segredo determinístico de desenvolvimento.');
  return crypto.createHash('sha256').update(devSeed).digest('hex');
})();

export interface JwtTokenPayload {
  userId: string;
  empresaId?: string;
  perfil: string;
  login: string;
  tokenVersion?: number;
  iat?: number;
  exp?: number;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf8');
}

function gerarTokenJwt(payload: JwtTokenPayload, expiresInSeconds = 7 * 24 * 3600): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    tokenVersion: Number(payload.tokenVersion ?? 1),
    iat: now,
    exp: now + expiresInSeconds,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${encodedHeader}.${encodedPayload}`;

  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(data)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  return `${data}.${signature}`;
}

function verificarTokenJwt(token: string): JwtTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signatureB64] = parts;
    const data = `${headerB64}.${payloadB64}`;

    const expectedSig = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(data)
      .digest('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

    const sigBuffer = Buffer.from(signatureB64);
    const expectedBuffer = Buffer.from(expectedSig);
    if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
      return null;
    }

    const payload: JwtTokenPayload = JSON.parse(base64UrlDecode(payloadB64));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) {
      return null;
    }

    return payload;
  } catch (err) {
    return null;
  }
}

// --------------------------------------------------------------------------
// HASH DE SENHAS (SCRYPT), NORMALIZAÇÃO DE PIN & HELPERS RBAC
// --------------------------------------------------------------------------
function hashSenha(plain: string): string {
  const clean = String(plain || '').trim();
  if (!clean) return '';
  if (clean.startsWith('scrypt$')) return clean;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verificarSenha(plain: string, stored?: string): boolean {
  const cleanPlain = String(plain || '').trim();
  const cleanStored = String(stored || '').trim();
  if (!cleanPlain || !cleanStored) return false;

  if (cleanStored.startsWith('scrypt$')) {
    const parts = cleanStored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    try {
      const derived = crypto.scryptSync(cleanPlain, salt, 64);
      const expected = Buffer.from(hashHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  // Compatibilidade retroativa com senhas legadas em texto puro no banco/seed
  return cleanStored === cleanPlain;
}

function normalizarPinAcesso(pinRaw?: string, fallback = ''): string {
  const base = String(pinRaw ?? fallback).trim();
  if (!base || base === '••••') return String(fallback || '').trim().slice(0, 10);
  return base.slice(0, 10);
}

function canManageUsers(req: any): boolean {
  return Boolean(
    req.isSuperAdmin ||
      req.user?.perfil === 'ADMIN' ||
      req.user?.permissoes?.gerenciarUsuarios
  );
}

function validarLimiteUsuariosAtivos(targetEmpresaId?: string | null): string | null {
  if (!targetEmpresaId) return null;
  const emp = empresas.find((e) => e.id === targetEmpresaId);
  if (emp && emp.limiteUsuarios > 0) {
    const ativosCount = usuarios.filter(
      (u) => u.empresaId === targetEmpresaId && u.ativo && u.perfil !== 'SUPER_ADMIN'
    ).length;
    if (ativosCount >= emp.limiteUsuarios) {
      return `Limite de usuários ativos do plano (${emp.limiteUsuarios}) atingido para esta empresa.`;
    }
  }
  return null;
}

async function syncSupabaseAuthUser(
  email?: string,
  plainPassword?: string,
  metadata?: Record<string, any>
) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(plainPassword || '').trim();
  if (!cleanEmail || !cleanEmail.includes('@') || cleanPass.length < 6) return;

  try {
    const supabase = getSupabase();
    const authAdmin = (supabase?.auth as any)?.admin;
    if (!authAdmin) return;

    const { data: listData } = await authAdmin.listUsers?.({ page: 1, perPage: 1000 });
    const existing = listData?.users?.find(
      (au: any) => String(au.email || '').toLowerCase() === cleanEmail
    );

    if (existing) {
      await authAdmin.updateUserById?.(existing.id, {
        password: cleanPass,
        user_metadata: metadata ? { ...(existing.user_metadata || {}), ...metadata } : existing.user_metadata,
      });
    } else {
      await authAdmin.createUser?.({
        email: cleanEmail,
        password: cleanPass,
        email_confirm: true,
        user_metadata: metadata || {},
      });
    }
  } catch (err: any) {
    console.warn('[Supabase Auth Sync] Aviso:', err?.message || err);
  }
}

function getTargetEmpresaId(req: any): string | null {
  // Se a requisição foi autenticada pelo authMiddleware:
  // Se for SUPER_ADMIN, permite alternar o contexto de visualização entre empresas
  if (req.isSuperAdmin) {
    const header = req.headers ? (req.headers['x-empresa-id'] as string) : null;
    const query = req.query ? (req.query.empresaId as string) : null;
    const body = req.body ? (req.body.empresaId || req.body.empresa_id) : null;
    const val = header || query || body;
    if (val && String(val).trim()) return String(val).trim();
    return req.empresaId || null;
  }

  // Para operadores e administradores de empresa: o empresaId é RIGIDAMENTE travado na empresa da sessão
  if (req.empresaId) {
    return req.empresaId;
  }

  // Fallback seguro de compatibilidade
  const header = req.headers ? (req.headers['x-empresa-id'] as string) : null;
  const query = req.query ? (req.query.empresaId as string) : null;
  const body = req.body ? (req.body.empresaId || req.body.empresa_id) : null;
  const val = header || query || body;
  return val ? String(val).trim() : null;
}

function belongsToTenant(
  entityEmpresaId: string | null | undefined,
  targetEmpresaId: string | null | undefined
): boolean {
  if (!targetEmpresaId) return true;
  return (entityEmpresaId || 'emp1') === targetEmpresaId;
}

function isAuthorizedForEntregador(req: any, entregadorId?: string | null): boolean {
  if (req.isSuperAdmin || req.user?.perfil === 'ADMIN' || req.user?.perfil === 'GERENTE') return true;
  const perms = req.effectivePermissions || resolveEffectivePermissions(req.user);
  if (perms.despacharPedidos || perms.realizarAcertoCaixa || perms.verDashboardGerencial) return true;
  if (!entregadorId || !req.user?.id) return false;
  if (req.user.entregadorIdVinculado && req.user.entregadorIdVinculado === entregadorId) return true;
  const ent = entregadores.find((e) => e.id === entregadorId);
  if (!ent) return false;
  if (ent.usuarioIdVinculado === req.user.id) return true;
  if (ent.colaboradorId) {
    const colab = colaboradores.find((c) => c.id === ent.colaboradorId);
    if (colab?.usuarioIdVinculado === req.user.id) return true;
  }
  return false;
}

async function authMiddleware(req: any, res: express.Response, next: express.NextFunction) {
  try {
    const normalizedPath = (req.path || '').replace(/\/+$/, '') || '/';

    // Rotas públicas que não requerem token (comparação estrita de path para evitar bypass via query/URL)
    const isPublic =
      normalizedPath === '/auth/login' ||
      normalizedPath === '/auth/esqueci-senha' ||
      normalizedPath === '/auth/cadastro-gratis' ||
      normalizedPath === '/auth/redefinir-senha' ||
      normalizedPath === '/public' ||
      normalizedPath.startsWith('/public/') ||
      normalizedPath === '/health' ||
      normalizedPath === '/status/supabase' ||
      normalizedPath === '/push/vapid-public-key' ||
      normalizedPath === '/billing/webhook' ||
      normalizedPath.startsWith('/consulta/');

    if (isPublic) {
      return next();
    }

    const authHeader = req.headers ? (req.headers['authorization'] as string) : null;
    let token: string | null = null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    }
    if (!token && req.headers && req.headers['x-auth-token']) {
      token = String(req.headers['x-auth-token']).trim();
    }
    if (!token && req.query && req.query.token) {
      token = String(req.query.token).trim();
    }

    if (!token) {
      return res.status(401).json({ error: 'Acesso não autorizado. Token de autenticação ausente.' });
    }

    const payload = verificarTokenJwt(token);
    if (!payload || (payload as any).scope === 'CLIENTE_LOJA') {
      return res.status(401).json({ error: 'Token de autenticação inválido ou expirado.' });
    }

    let user = usuarios.find((u) => u.id === payload.userId && u.ativo);
    if (!user) {
      await getFreshUsuarios();
      user = usuarios.find((u) => u.id === payload.userId && u.ativo);
    }
    if (!user && payload.login) {
      const loginLower = String(payload.login).toLowerCase().trim();
      user = usuarios.find(
        (u) =>
          u.ativo &&
          ((u.login && u.login.toLowerCase().trim() === loginLower) ||
            (u.email && u.email.toLowerCase().trim() === loginLower))
      );
    }
    if (!user) {
      return res.status(401).json({ error: 'Usuário associado à sessão não encontrado ou inativo.' });
    }

    const userTokenVersion = Number((user as any).tokenVersion ?? 1);
    const payloadTokenVersion = Number(payload.tokenVersion ?? 1);
    if (payloadTokenVersion !== userTokenVersion) {
      return res.status(401).json({ error: 'Sessão revogada ou expirada. Faça login novamente.' });
    }

    req.user = user;
    req.userPayload = payload;
    req.isSuperAdmin = user.perfil === 'SUPER_ADMIN';
    req.activeAssignments = getUserActiveAssignments(user.id, user.empresaId || undefined);
    req.activeRoles = getUserActiveRoles(user.id, user.empresaId || undefined);
    req.effectivePermissions = resolveEffectivePermissions(user);

    // Isolamento Multi-tenant estrito:
    // SUPER_ADMIN pode escolher a empresa alvo; demais usuários são estritamente restritos ao seu empresaId
    if (req.isSuperAdmin) {
      const requestedTenant = req.headers ? (req.headers['x-empresa-id'] as string) : null;
      req.empresaId = requestedTenant ? requestedTenant.trim() : (user.empresaId || undefined);
    } else {
      req.empresaId = user.empresaId || 'emp1';
      let emp = empresas.find((e) => e.id === req.empresaId);
      if (!emp) {
        await getFreshEmpresas();
        emp = empresas.find((e) => e.id === req.empresaId);
      }
      if (emp && emp.status === 'PENDENTE') {
        return res.status(403).json({
          error: 'O cadastro desta empresa ainda está pendente de liberação.',
        });
      }
      if (emp && (emp.status === 'INATIVO' || emp.status === 'BLOQUEADO' || emp.status === 'SUSPENSO')) {
        if (user.perfil !== 'ADMIN') {
          return res.status(403).json({
            error: `A empresa "${emp.nomeFantasia}" está ${emp.status.toLowerCase()}. Acesso permitido apenas ao usuário administrador da empresa para consultas.`,
          });
        }
      }
    }

    next();
  } catch (err) {
    next(err);
  }
}

function requireModule(modulo: ModuloSistema) {
  return async (req: any, res: express.Response, next: express.NextFunction) => {
    try {
      if (modulo === 'core_pdv' || req.isSuperAdmin) return next();
      const empId = getTargetEmpresaId(req);
      if (!empId) return next();
      let emp = empresas.find((e) => e.id === empId);
      if (!emp) {
        await getFreshEmpresas();
        emp = empresas.find((e) => e.id === empId);
      }
      if (!empresaPossuiModulo(emp, modulo)) {
        return res.status(403).json({
          error: `O módulo "${modulo}" não está habilitado no plano desta empresa.`,
          codigoErro: 'MODULO_NAO_CONTRATADO',
          modulo,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requireAnyModule(...modulos: ModuloSistema[]) {
  return async (req: any, res: express.Response, next: express.NextFunction) => {
    try {
      if (req.isSuperAdmin || modulos.includes('core_pdv')) return next();
      const empId = getTargetEmpresaId(req);
      if (!empId) return next();
      let emp = empresas.find((e) => e.id === empId);
      if (!emp) {
        await getFreshEmpresas();
        emp = empresas.find((e) => e.id === empId);
      }
      if (!modulos.some((m) => empresaPossuiModulo(emp, m))) {
        return res.status(403).json({
          error: `Nenhum dos módulos necessários (${modulos.join(', ')}) está habilitado no plano desta empresa.`,
          codigoErro: 'MODULO_NAO_CONTRATADO',
          modulo: modulos[0],
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requirePermission(...perms: Array<keyof PermissoesUsuario>) {
  return (req: any, res: express.Response, next: express.NextFunction) => {
    if (req.isSuperAdmin || req.user?.perfil === 'ADMIN') return next();
    const userPerms = req.effectivePermissions || resolveEffectivePermissions(req.user);
    const allowed = perms.some((p) => Boolean(userPerms[p]));
    if (!allowed) {
      return res.status(403).json({
        error: 'Você não possui permissão para executar esta operação.',
        codigoErro: 'PERMISSAO_NEGADA',
        permissoesRequeridas: perms,
      });
    }
    next();
  };
}

function requireSuperAdmin(req: any, res: express.Response, next: express.NextFunction) {
  if (!req.isSuperAdmin) {
    return res.status(403).json({ error: 'Acesso restrito ao Super Admin da plataforma.' });
  }
  return next();
}

async function sincronizarEmpresaModulosSupabase(
  empresaId: string,
  modulos: ModuloSistema[],
  origem: 'PLANO' | 'ADDON' | 'TRIAL' = 'PLANO',
  empresaRef?: Empresa | null
) {
  try {
    const supabase = getSupabase();
    if (!supabase) return;
    const ativosSet = new Set(modulos);
    const trialsMap = new Map(obterTrialsAtivosEmpresa(empresaRef).map((t) => [t.moduloCodigo, t]));
    const agoraIso = new Date().toISOString();
    const rows = CATALOGO_MODULOS.map((m) => {
      const trial = trialsMap.get(m.codigo);
      const emTrial = !ativosSet.has(m.codigo) && Boolean(trial);
      return {
        id: `${empresaId}_${m.codigo}`,
        empresa_id: empresaId,
        modulo_codigo: m.codigo,
        ativo: ativosSet.has(m.codigo) || emTrial,
        origem: emTrial ? 'TRIAL' : origem,
        preco_negociado: m.precoMensalSugerido,
        valido_ate: emTrial && trial ? trial.validoAte : null,
        atualizado_em: agoraIso,
      };
    });
    await supabase.from('empresa_modulos').upsert(rows);
  } catch {
    // Tabela empresa_modulos opcional caso a migração SQL da Etapa 2 ainda não tenha sido aplicada
  }
}

function calcularQuotasEmpresa(emp: Empresa): QuotasEmpresa {
  const usuariosAtivos = usuarios.filter(
    (u) => u.empresaId === emp.id && u.ativo && u.perfil !== 'SUPER_ADMIN'
  ).length;
  const limiteUsuarios = Math.max(1, Number(emp.limiteUsuarios) || 1);
  const agora = new Date();
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  const pedidosMesAtual = pedidos.filter((p) => {
    if ((p.empresaId || 'emp1') !== emp.id || p.status === 'CANCELADO') return false;
    const dt = new Date(p.criadoEm);
    return !Number.isNaN(dt.getTime()) && dt >= inicioMes;
  }).length;
  const limitePedidosMes = Math.max(1, Number(emp.limitePedidosMes) || 1);

  return {
    usuariosAtivos,
    limiteUsuarios,
    percentualUsuarios: Math.min(100, Math.round((usuariosAtivos / limiteUsuarios) * 100)),
    pedidosMesAtual,
    limitePedidosMes,
    percentualPedidos: Math.min(100, Math.round((pedidosMesAtual / limitePedidosMes) * 100)),
  };
}

async function persistirSolicitacaoUpgradeSupabase(sol: SolicitacaoUpgrade) {
  try {
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.from('solicitacoes_upgrade').upsert([
      {
        id: sol.id,
        empresa_id: sol.empresaId,
        empresa_nome: sol.empresaNome,
        usuario_solicitante_id: sol.usuarioSolicitanteId || null,
        usuario_solicitante_nome: sol.usuarioSolicitanteNome || null,
        plano_atual: sol.planoAtual,
        plano_desejado: sol.planoDesejado || null,
        modulos_atuais: sol.modulosAtuais,
        modulos_desejados: sol.modulosDesejados,
        valor_atual: sol.valorAtual,
        valor_estimado: sol.valorEstimado,
        observacao: sol.observacao || null,
        contato_whatsapp: sol.contatoWhatsApp || null,
        status: sol.status,
        motivo_decisao: sol.motivoDecisao || null,
        criado_em: sol.criadoEm,
        decidido_em: sol.decididoEm || null,
      },
    ]);
  } catch {
    // Tabela opcional caso a migração SQL da Etapa 4 ainda não tenha sido aplicada
  }
}

async function registrarBillingEvento(
  ev: Omit<BillingEvento, 'id' | 'criadoEm'> & { id?: string; criadoEm?: string }
): Promise<BillingEvento> {
  const completo: BillingEvento = {
    id: ev.id || `bil_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    criadoEm: ev.criadoEm || new Date().toISOString(),
    ...ev,
  };
  billingEventos = [completo, ...billingEventos].slice(0, 300);

  try {
    const supabase = getSupabase();
    if (supabase) {
      await supabase.from('billing_eventos').upsert([
        {
          id: completo.id,
          event_id: completo.eventId || null,
          empresa_id: completo.empresaId || null,
          empresa_nome: completo.empresaNome || null,
          provedor: completo.provedor,
          tipo_evento: completo.tipoEvento,
          status: completo.status,
          resumo: completo.resumo,
          payload: completo.payload || null,
          criado_em: completo.criadoEm,
        },
      ]);
    }
  } catch {
    // Tabela opcional caso a migração SQL da Etapa 4 ainda não tenha sido aplicada
  }
  return completo;
}

let comercializacaoCarregada = false;
async function carregarComercializacaoSupabase(force = false) {
  if (comercializacaoCarregada && !force) return;
  try {
    const supabase = getSupabase();
    if (!supabase) return;

    const { data: sols, error: solErr } = await supabase
      .from('solicitacoes_upgrade')
      .select('*')
      .order('criado_em', { ascending: false })
      .limit(100);
    if (!solErr && Array.isArray(sols)) {
      const mappedSols: SolicitacaoUpgrade[] = sols.map((r: any) => ({
        id: r.id,
        empresaId: r.empresa_id,
        empresaNome: r.empresa_nome || '',
        usuarioSolicitanteId: r.usuario_solicitante_id || undefined,
        usuarioSolicitanteNome: r.usuario_solicitante_nome || undefined,
        planoAtual: r.plano_atual || 'PRO',
        planoDesejado: r.plano_desejado || undefined,
        modulosAtuais: Array.isArray(r.modulos_atuais) ? r.modulos_atuais : [],
        modulosDesejados: Array.isArray(r.modulos_desejados) ? r.modulos_desejados : [],
        valorAtual: Number(r.valor_atual ?? 0),
        valorEstimado: Number(r.valor_estimado ?? 0),
        observacao: r.observacao || undefined,
        contatoWhatsApp: r.contato_whatsapp || undefined,
        status: r.status || 'PENDENTE',
        motivoDecisao: r.motivo_decisao || undefined,
        criadoEm: r.criado_em || new Date().toISOString(),
        decididoEm: r.decidido_em || undefined,
      }));
      const ids = new Set(mappedSols.map((s) => s.id));
      solicitacoesUpgrade = [...mappedSols, ...solicitacoesUpgrade.filter((s) => !ids.has(s.id))];
    }

    const { data: evs, error: evErr } = await supabase
      .from('billing_eventos')
      .select('*')
      .order('criado_em', { ascending: false })
      .limit(150);
    if (!evErr && Array.isArray(evs)) {
      const mappedEvs: BillingEvento[] = evs.map((r: any) => ({
        id: r.id,
        eventId: r.event_id || undefined,
        empresaId: r.empresa_id || undefined,
        empresaNome: r.empresa_nome || undefined,
        provedor: r.provedor || 'SISTEMA',
        tipoEvento: r.tipo_evento || 'EVENTO',
        status: r.status || 'PROCESSADO',
        resumo: r.resumo || '',
        payload: r.payload || undefined,
        criadoEm: r.criado_em || new Date().toISOString(),
      }));
      const ids = new Set(mappedEvs.map((e) => e.id));
      billingEventos = [...mappedEvs, ...billingEventos.filter((e) => !ids.has(e.id))].slice(0, 300);
    }

    comercializacaoCarregada = true;
  } catch {
    // Tabelas da Etapa 4 ainda não criadas no Supabase — segue normalmente em memória
  }
}

function validarAssinaturaBillingWebhook(req: express.Request): { ok: true } | { ok: false; status: number; error: string } {
  const configuredSecret = (process.env.BILLING_WEBHOOK_SECRET || '').trim();
  if (!configuredSecret) {
    return {
      ok: false,
      status: 503,
      error: 'BILLING_WEBHOOK_SECRET não configurado no servidor (endpoint desativado por segurança).',
    };
  }
  const providedRaw =
    req.headers['x-billing-secret'] ||
    req.headers['asaas-access-token'] ||
    req.headers['x-webhook-secret'] ||
    '';
  const provided = String(Array.isArray(providedRaw) ? providedRaw[0] : providedRaw).trim();
  if (!provided) {
    return { ok: false, status: 401, error: 'Cabeçalho de autenticação do webhook ausente.' };
  }
  const bufExpected = Buffer.from(configuredSecret, 'utf8');
  const bufProvided = Buffer.from(provided, 'utf8');
  if (bufExpected.length !== bufProvided.length || !crypto.timingSafeEqual(bufExpected, bufProvided)) {
    return { ok: false, status: 401, error: 'Segredo do webhook inválido.' };
  }
  return { ok: true };
}

function mapEmpresaFromDb(r: any): Empresa {
  const rawModulos = Array.isArray(r.modulos_ativos)
    ? normalizarModulosComDependencias(r.modulos_ativos)
    : Array.isArray(r.modulosAtivos)
    ? normalizarModulosComDependencias(r.modulosAtivos)
    : undefined;

  return {
    id: r.id,
    razaoSocial: r.razao_social || r.razaoSocial || r.nome_fantasia || '',
    nomeFantasia: r.nome_fantasia || r.nomeFantasia || '',
    cnpj: r.cnpj || '',
    telefone: r.telefone || '',
    email: r.email || '',
    cep: r.cep || '',
    cidade: r.cidade || 'São Paulo',
    estado: r.estado || 'SP',
    endereco: r.endereco || '',
    numero: r.numero || '',
    bairro: r.bairro || '',
    complemento: r.complemento || '',
    plano: r.plano || 'PRO',
    status: r.status || 'ATIVO',
    limiteUsuarios: Number(r.limite_usuarios ?? r.limiteUsuarios ?? 10),
    limitePedidosMes: Number(r.limite_pedidos_mes ?? r.limitePedidosMes ?? 5000),
    valorMensalidade: Number(r.valor_mensalidade ?? r.valorMensalidade ?? 199),
    totalPedidosRealizados: Number(r.total_pedidos_realizados ?? r.totalPedidosRealizados ?? 0),
    totalUsuariosAtivos: Number(r.total_usuarios_ativos ?? r.totalUsuariosAtivos ?? 1),
    observacoes: r.observacoes || '',
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
    ultimoAcesso: r.ultimo_acesso || r.ultimoAcesso || new Date().toISOString(),
    modulosAtivos: rawModulos,
    configuracoes: r.configuracoes || {},
    slug: r.slug || undefined,
    chavePix: r.chave_pix || r.chavePix || undefined,
    nomeRecebedorPix: r.nome_recebedor_pix || r.nomeRecebedorPix || undefined,
    cidadePix: r.cidade_pix || r.cidadePix || undefined,
    webhookWhatsappUrl: r.webhook_whatsapp_url || r.webhookWhatsappUrl || undefined,
    webhookWhatsappToken: r.webhook_whatsapp_token || r.webhookWhatsappToken || undefined,
    assinaturaStatus: r.assinatura_status || r.assinaturaStatus || 'ATIVA',
    proximoVencimento: r.proximo_vencimento || r.proximoVencimento || undefined,
    gatewayCustomerId: r.gateway_customer_id || r.gatewayCustomerId || undefined,
    gatewaySubscriptionId: r.gateway_subscription_id || r.gatewaySubscriptionId || undefined,
    permissoesCustomPerfil: r.permissoes_custom_perfil || r.permissoesCustomPerfil || undefined,
  };
}

function mapBairroFromDb(r: any): BairroTaxa {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    nome: r.nome || 'Bairro',
    taxaEntrega: Number(r.taxa_entrega ?? r.taxaEntrega ?? r.taxa ?? 0),
    tempoMedioMin: Number(r.tempo_medio_min ?? r.tempoMedioMin ?? r.prazo_estimado ?? 25),
    ativo: r.ativo !== undefined ? Boolean(r.ativo) : (r.status !== 'INATIVO'),
  };
}

function mapProdutoFromDb(r: any): Produto {
  const precoRecarga = Number(r.preco_recarga ?? r.precoRecarga ?? r.preco ?? 0);
  const precoCompleto = Number(
    r.preco_completo != null
      ? r.preco_completo
      : r.precoCompleto != null
      ? r.precoCompleto
      : precoRecarga
  );
  const estoqueCheio = Number(r.estoque_cheio ?? r.estoqueCheio ?? r.estoque_atual ?? r.estoqueAtual ?? 0);
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    codigo: r.codigo || `PROD-${r.id}`,
    codigoBarras: r.codigo_barras || r.codigoBarras || undefined,
    nome: r.nome || 'Produto',
    marca: r.marca || 'Conveniência',
    tipoItem: r.tipo_item || r.tipoItem || (r.tipo_vasilhame && r.tipo_vasilhame !== 'NENHUM' ? 'PRODUTO_FINAL' : (r.categoria === 'INSUMOS' ? 'INSUMO_MATERIA_PRIMA' : 'PRODUTO_FINAL')),
    unidadeMedida: r.unidade_medida || r.unidadeMedida || 'UN',
    categoria: r.categoria || 'GAS',
    tipoVasilhame: r.tipo_vasilhame || r.tipoVasilhame || 'NENHUM',
    precoRecarga,
    precoCompleto,
    precoBalcao: r.preco_balcao != null ? Number(r.preco_balcao) : r.precoBalcao != null ? Number(r.precoBalcao) : undefined,
    precoAtacado: r.preco_atacado != null ? Number(r.preco_atacado) : r.precoAtacado != null ? Number(r.precoAtacado) : undefined,
    qtdMinimaAtacado: r.qtd_minima_atacado != null ? Number(r.qtd_minima_atacado) : r.qtdMinimaAtacado != null ? Number(r.qtdMinimaAtacado) : undefined,
    precosTabelas:
      r.precos_tabelas && typeof r.precos_tabelas === 'object'
        ? r.precos_tabelas
        : r.precosTabelas && typeof r.precosTabelas === 'object'
          ? r.precosTabelas
          : undefined,
    precoCusto: Number(r.preco_custo ?? r.precoCusto ?? 0),
    estoqueAtual: estoqueCheio,
    estoqueCheio,
    estoqueVazio: Number(r.estoque_vazio ?? r.estoqueVazio ?? 0),
    estoqueMinimo: Number(r.estoque_minimo ?? r.estoqueMinimo ?? 5),
    imagemUrl: r.imagem_url || r.imagemUrl,
    descricao: r.descricao || undefined,
    exibirNoCatalogo: r.exibir_no_catalogo ?? r.exibirNoCatalogo ?? (r.tipo_item !== 'INSUMO_MATERIA_PRIMA'),
    permiteVendaCasco: r.permite_venda_casco ?? r.permiteVendaCasco ?? (r.tipo_vasilhame && r.tipo_vasilhame !== 'NENHUM'),
    maisUtilizado: Boolean(r.mais_utilizado ?? r.maisUtilizado ?? false),
    ehCombo: Boolean(r.eh_combo ?? r.ehCombo ?? false),
    itensCombo: Array.isArray(r.itens_combo) ? r.itens_combo : Array.isArray(r.itensCombo) ? r.itensCombo : undefined,
    geraOpAutomatica: Boolean(r.gera_op_automatica ?? r.geraOpAutomatica ?? false),
    rendimentoReceita: r.rendimento_receita != null ? Number(r.rendimento_receita) : r.rendimentoReceita != null ? Number(r.rendimentoReceita) : 1,
    loteMinimoProducao: r.lote_minimo_producao != null ? Number(r.lote_minimo_producao) : r.loteMinimoProducao != null ? Number(r.loteMinimoProducao) : undefined,
    roleIdProducaoPadrao: r.role_id_producao_padrao || r.roleIdProducaoPadrao || undefined,
    instrucoesProducao: r.instrucoes_producao || r.instrucoesProducao || undefined,
    vendasCount: Number(r.vendas_count ?? r.vendasCount ?? 0),
    atualizadoEm: r.atualizado_em || r.atualizadoEm || undefined,
  };
}

function mapProdutoEstruturaFromDb(r: any): ItemEstruturaProduto {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    produtoPaiId: r.produto_pai_id || r.produtoPaiId,
    insumoId: r.insumo_id || r.insumoId,
    quantidadeNecessaria: Number(r.quantidade_necessaria ?? r.quantidadeNecessaria ?? 1),
    quantidadeBrutaLote: r.quantidade_bruta_lote != null ? Number(r.quantidade_bruta_lote) : r.quantidadeBrutaLote != null ? Number(r.quantidadeBrutaLote) : undefined,
    rendimentoLote: r.rendimento_lote != null ? Number(r.rendimento_lote) : r.rendimentoLote != null ? Number(r.rendimentoLote) : 1,
    perdaPercentual: r.perda_percentual != null ? Number(r.perda_percentual) : r.perdaPercentual != null ? Number(r.perdaPercentual) : 0,
    unidadeMedida: r.unidade_medida || r.unidadeMedida || 'UN',
    custoEstimado: Number(r.custo_estimado ?? r.custoEstimado ?? 0),
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

function mapOrdemProducaoFromDb(r: any): OrdemProducao {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    numeroOp: r.numero_op || r.numeroOp || '#OP-001',
    pedidoId: r.pedido_id || r.pedidoId,
    clienteId: r.cliente_id || r.clienteId,
    clienteNome: r.cliente_nome || r.clienteNome,
    produtoId: r.produto_id || r.produtoId,
    produtoNome: r.produto_nome || r.produtoNome,
    quantidadePlanejada: Number(r.quantidade_planejada ?? r.quantidadePlanejada ?? 0),
    quantidadeProduzida: Number(r.quantidade_produzida ?? r.quantidadeProduzida ?? 0),
    unidadeMedida: r.unidade_medida || r.unidadeMedida || 'CENTO',
    dataPrevisaoEntrega: r.data_previsao_entrega || r.dataPrevisaoEntrega,
    status: r.status || 'PLANEJADA',
    tipoOrigem: r.tipo_origem || r.tipoOrigem || 'SOB_ENCOMENDA',
    roleId: r.role_id || r.roleId || undefined,
    responsavelId: r.responsavel_id || r.responsavelId,
    responsavelNome: r.responsavel_nome || r.responsavelNome,
    createdByUserId: r.created_by_user_id || r.createdByUserId || undefined,
    executedByUserId: r.executed_by_user_id || r.executedByUserId || undefined,
    observacoes: r.observacoes || '',
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
    iniciadoEm: r.iniciado_em || r.iniciadoEm,
    concluidoEm: r.concluido_em || r.concluidoEm,
  };
}

function mapOrdemProducaoInsumoFromDb(r: any): InsumoOrdemProducao {
  return {
    id: r.id,
    ordemProducaoId: r.ordem_producao_id || r.ordemProducaoId,
    insumoId: r.insumo_id || r.insumoId,
    insumoNome: r.insumo_nome || r.insumoNome,
    quantidadeNecessaria: Number(r.quantidade_necessaria ?? r.quantidadeNecessaria ?? 0),
    quantidadeUtilizada: Number(r.quantidade_utilizada ?? r.quantidadeUtilizada ?? 0),
    unidadeMedida: r.unidade_medida || r.unidadeMedida || 'KG',
    baixado: Boolean(r.baixado),
  };
}

function mapClienteFromDb(r: any): Cliente {
  const pend = normalizarSaldoCasco(r.vasilhames_pendentes || r.vasilhamesPendentes);
  const comCli = normalizarSaldoCasco(r.vasilhames_com_cliente || r.vasilhamesComCliente);
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    nome: r.nome || 'Cliente',
    telefone: r.telefone || '',
    cpfCnpj: r.cpf_cnpj || r.cpfCnpj || '',
    email: r.email || '',
    senhaHash: r.senha_hash || r.senhaHash || undefined,
    cep: r.cep || '',
    endereco: r.endereco || '',
    numero: r.numero || '',
    complemento: r.complemento || '',
    bairroId: r.bairro_id || r.bairroId || 'b1',
    bairroNome: r.bairro_nome || r.bairroNome || 'Centro',
    cidade: r.cidade || 'São Paulo',
    estado: r.estado || 'SP',
    referencia: r.referencia || '',
    lat: Number(r.lat ?? -23.55052),
    lng: Number(r.lng ?? -46.633308),
    saldoDevedor: Number(r.saldo_devedor ?? r.saldoDevedor ?? 0),
    limiteCredito:
      r.limite_credito === null || r.limite_credito === undefined
        ? r.limiteCredito === null || r.limiteCredito === undefined
          ? null
          : Number(r.limiteCredito)
        : Number(r.limite_credito),
    totalPedidos: Number(r.total_pedidos ?? r.totalPedidos ?? 0),
    saldoCashback: Number(r.saldo_cashback ?? r.saldoCashback ?? 0),
    pontosFidelidade: Number(r.pontos_fidelidade ?? r.pontosFidelidade ?? 0),
    vasilhamesPendentes: pend,
    vasilhamesComCliente: comCli,
    pedidoRecorrente: normalizarPedidoRecorrente(r.pedido_recorrente || r.pedidoRecorrente),
  };
}

function espelharSaldoCasco(cli: Cliente) {
  cli.vasilhamesPendentes = normalizarSaldoCasco(cli.vasilhamesPendentes);
  cli.vasilhamesComCliente = normalizarSaldoCasco(cli.vasilhamesComCliente);
  return cli.vasilhamesPendentes;
}

async function persistirFinanceiroCliente(cli: Cliente) {
  espelharSaldoCasco(cli);
  const supabase = getSupabase();
  if (!supabase) return;
  const patch: Record<string, unknown> = {
    saldo_devedor: cli.saldoDevedor || 0,
    saldo_cashback: cli.saldoCashback || 0,
    pontos_fidelidade: cli.pontosFidelidade || 0,
    total_pedidos: cli.totalPedidos || 0,
    vasilhames_pendentes: normalizarSaldoCasco(cli.vasilhamesPendentes),
    vasilhames_com_cliente: normalizarSaldoCasco(cli.vasilhamesComCliente),
  };
  if (cli.limiteCredito !== undefined) patch.limite_credito = cli.limiteCredito;
  try {
    const { error } = await supabase.from('clientes').update(patch).eq('id', cli.id);
    if (error && /limite_credito/i.test(error.message || '')) {
      delete patch.limite_credito;
      await supabase.from('clientes').update(patch).eq('id', cli.id);
    }
  } catch (e) {}
}

function aplicarCashbackNoPedido(pedido: Pedido) {
  if (pedido.cashbackGanho && pedido.cashbackGanho > 0) return;
  const empIdPed = pedido.empresaId || 'emp1';
  const emp = empresas.find((e) => e.id === empIdPed);
  const valor = calcularCashback(pedido.total, emp?.configuracoes?.percentualCashback);
  if (valor <= 0) return;
  pedido.cashbackGanho = valor;
  const cli = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedido.empresaId));
  if (!cli) return;
  cli.saldoCashback = Number(((cli.saldoCashback || 0) + valor).toFixed(2));
  cli.pontosFidelidade = (cli.pontosFidelidade || 0) + Math.max(1, Math.round(valor));
  if (pedido.cliente) {
    pedido.cliente.saldoCashback = cli.saldoCashback;
    pedido.cliente.pontosFidelidade = cli.pontosFidelidade;
  }
  void persistirFinanceiroCliente(cli);
  void registrarExtratoCashbackDb({
    empresaId: empIdPed,
    clienteId: cli.id,
    pedidoId: pedido.id,
    tipo: 'CREDITO',
    valor,
    saldoApos: cli.saldoCashback,
    descricao: `Cashback ganho no pedido ${pedido.codigo}`,
  });
}

function motivoRecusaFiado(empId: string | undefined, cliente: Cliente, valorNovo: number): string | null {
  if (valorNovo <= 0.009) return null;
  const targetEmp = empId || cliente.empresaId || 'emp1';
  const emp = empresas.find((e) => e.id === targetEmp);
  const dias = diasDividaFiado(
    pedidos.filter((p) => belongsToTenant(p.empresaId, targetEmp)),
    cliente.id,
    Number(cliente.saldoDevedor || 0),
    Date.now(),
    recebimentosFiado.filter((r) => belongsToTenant(r.empresaId, targetEmp))
  );
  return avaliarNovoFiado({
    saldoAtual: Number(cliente.saldoDevedor || 0),
    limiteCredito: cliente.limiteCredito,
    valorNovo,
    diasEmAberto: dias,
    diasBloqueio: diasBloqueioFiado(emp),
  });
}

function mapEntregadorFromDb(r: any): Entregador {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    nome: r.nome || 'Entregador',
    telefone: r.telefone || '',
    veiculo: r.veiculo || 'Moto',
    placa: r.placa || 'ABC-1234',
    capacidadeP13: r.capacidade_p13 != null ? Number(r.capacidade_p13) : r.capacidadeP13 != null ? Number(r.capacidadeP13) : undefined,
    capacidadeP20l: r.capacidade_p20l != null ? Number(r.capacidade_p20l) : r.capacidadeP20l != null ? Number(r.capacidadeP20l) : undefined,
    capacidadeP45: r.capacidade_p45 != null ? Number(r.capacidade_p45) : r.capacidadeP45 != null ? Number(r.capacidadeP45) : undefined,
    status: r.status || 'DISPONIVEL',
    pedidosAtivosCount: Number(r.pedidos_ativos_count ?? r.pedidosAtivosCount ?? 0),
    bateriaNivel: Number(r.bateria ?? r.bateriaNivel ?? 100),
    ultimaSincronizacao: r.ultima_localizacao || r.ultimaSincronizacao || new Date().toISOString(),
    totalEntregasHoje: Number(r.total_entregas_hoje ?? r.totalEntregasHoje ?? 0),
    cpf: r.cpf,
    rg: r.rg,
    cnh: r.cnh,
    categoriaCnh: r.categoria_cnh || r.categoriaCnh,
    validadeCnh: r.validade_cnh || r.validadeCnh,
    colaboradorId: r.colaborador_id || r.colaboradorId,
    usuarioIdVinculado: r.usuario_id_vinculado || r.usuarioIdVinculado,
    veiculoIdAtual: r.veiculo_id_atual || r.veiculoIdAtual,
    trocoInicialAtual: r.troco_inicial_atual ? Number(r.troco_inicial_atual) : undefined,
    kmInicialAtual: r.km_inicial_atual ? Number(r.km_inicial_atual) : undefined,
    turnoAtivoId: r.turno_ativo_id || r.turnoAtivoId,
    latAtual: r.lat_atual !== undefined ? Number(r.lat_atual) : (r.lat !== undefined ? Number(r.lat) : undefined),
    lngAtual: r.lng_atual !== undefined ? Number(r.lng_atual) : (r.lng !== undefined ? Number(r.lng) : undefined),
    ultimaAtualizacaoGps: r.ultima_atualizacao_gps || r.ultimaAtualizacaoGps,
  };
}

function mapEntregadorToDb(e: Partial<Entregador>) {
  const obj: any = {};
  if (e.id !== undefined) obj.id = e.id;
  if (e.empresaId !== undefined) obj.empresa_id = e.empresaId;
  if (e.nome !== undefined) obj.nome = e.nome;
  if (e.telefone !== undefined) obj.telefone = e.telefone;
  if (e.veiculo !== undefined) obj.veiculo = e.veiculo;
  if (e.placa !== undefined) obj.placa = e.placa;
  if (e.capacidadeP13 !== undefined) obj.capacidade_p13 = e.capacidadeP13;
  if (e.capacidadeP20l !== undefined) obj.capacidade_p20l = e.capacidadeP20l;
  if (e.capacidadeP45 !== undefined) obj.capacidade_p45 = e.capacidadeP45;
  if (e.status !== undefined) obj.status = e.status;
  if (e.pedidosAtivosCount !== undefined) obj.pedidos_ativos_count = e.pedidosAtivosCount;
  if (e.bateriaNivel !== undefined) obj.bateria = e.bateriaNivel;
  if (e.ultimaSincronizacao !== undefined) obj.ultima_localizacao = e.ultimaSincronizacao;
  if (e.totalEntregasHoje !== undefined) obj.total_entregas_hoje = e.totalEntregasHoje;
  if (e.cpf !== undefined) obj.cpf = e.cpf;
  if (e.rg !== undefined) obj.rg = e.rg;
  if (e.cnh !== undefined) obj.cnh = e.cnh;
  if (e.categoriaCnh !== undefined) obj.categoria_cnh = e.categoriaCnh;
  if (e.validadeCnh !== undefined) obj.validade_cnh = e.validadeCnh;
  if (e.colaboradorId !== undefined) obj.colaborador_id = e.colaboradorId;
  if (e.usuarioIdVinculado !== undefined) obj.usuario_id_vinculado = e.usuarioIdVinculado;
  if (e.veiculoIdAtual !== undefined) obj.veiculo_id_atual = e.veiculoIdAtual;
  if (e.trocoInicialAtual !== undefined) obj.troco_inicial_atual = e.trocoInicialAtual;
  if (e.kmInicialAtual !== undefined) obj.km_inicial_atual = e.kmInicialAtual;
  if (e.turnoAtivoId !== undefined) obj.turno_ativo_id = e.turnoAtivoId;
  if (e.latAtual !== undefined) {
    obj.lat_atual = e.latAtual;
    obj.lat = e.latAtual;
  }
  if (e.lngAtual !== undefined) {
    obj.lng_atual = e.lngAtual;
    obj.lng = e.lngAtual;
  }
  if (e.ultimaAtualizacaoGps !== undefined) obj.ultima_atualizacao_gps = e.ultimaAtualizacaoGps;
  return obj;
}

function codigoProdutoDuplicado(codigo: string, empId: string, ignorarId?: string): boolean {
  const alvo = normalizarCodigoProduto(codigo);
  if (!alvo) return false;
  return produtos.some(
    (p) =>
      p.id !== ignorarId &&
      (p.empresaId || 'emp1') === (empId || 'emp1') &&
      normalizarCodigoProduto(p.codigo) === alvo
  );
}

function codigoProdutoPorId(produtoId?: string): string | undefined {
  if (!produtoId) return undefined;
  const codigo = normalizarCodigoProduto(produtos.find((p) => p.id === produtoId)?.codigo);
  return codigo || undefined;
}

function mapItemPedidoFromDb(it: any, pedidoId: string) {
  const produtoId = it.produtoId || it.produto_id;
  return {
    id: it.id,
    empresaId: it.empresaId || it.empresa_id,
    produtoId,
    codigoProduto: it.codigoProduto || it.codigo_produto || codigoProdutoPorId(produtoId),
    nomeProduto: it.nomeProduto || it.nome_produto || it.produto_nome || 'Produto',
    categoria: it.categoria || 'OUTROS',
    tipoVasilhame: it.tipoVasilhame || it.tipo_vasilhame || 'NENHUM',
    quantidade: Number(it.quantidade || 1),
    tipoVenda: it.tipoVenda || it.tipo_venda || 'RECARGA',
    precoUnitario: Number(it.precoUnitario ?? it.preco_unitario ?? 0),
    subtotal: Number(it.subtotal || 0),
    vasilhamesRecolhidosEsperados: Number(it.vasilhamesRecolhidosEsperados ?? it.vasilhames_recolhidos_esperados ?? 0),
    vasilhamesRecolhidosReais: Number(it.vasilhamesRecolhidosReais ?? it.vasilhames_recolhidos_reais ?? 0),
    vasilhamesPendentes: Number(it.vasilhamesPendentes ?? it.vasilhames_pendentes ?? 0),
  };
}

function mapPedidoFromDb(r: any): Pedido {
  let clienteObj: Cliente = r.cliente;
  if (!clienteObj || !clienteObj.nome) {
    const cliFound = clientes.find((c) => c.id === (r.cliente_id || r.clienteId));
    clienteObj = cliFound || {
      id: r.cliente_id || r.clienteId || 'c1',
      empresaId: r.empresa_id || r.empresaId || 'emp1',
      nome: 'Cliente ' + (r.cliente_id || ''),
      telefone: '',
      endereco: 'Endereço',
      numero: 'S/N',
      bairroId: 'b1',
      bairroNome: 'Centro',
      lat: -23.55052,
      lng: -46.633308,
      saldoDevedor: 0,
      totalPedidos: 1,
      vasilhamesPendentes: { P13: 0, P20L: 0 },
    };
  }

  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    codigo: r.codigo || r.numero_pedido || `#${r.id}`,
    clienteId: r.cliente_id || r.clienteId || clienteObj.id,
    cliente: clienteObj,
    entregadorId: r.entregador_id || r.entregadorId,
    entregadorNome: r.entregador_nome || r.entregadorNome,
    status: r.status || 'PENDENTE',
    itens: (Array.isArray(r.itens) && r.itens.length > 0
      ? r.itens
      : Array.isArray(r.itens_pedido)
      ? r.itens_pedido
      : []
    ).map((it: any) => mapItemPedidoFromDb(it, r.id)),
    subtotal: Number(r.subtotal || 0),
    taxaEntrega: Number(r.taxa_entrega ?? r.taxaEntrega ?? 0),
    desconto: Number(r.desconto || 0),
    total: Number(r.total || 0),
    formaPagamentoPrevista: r.forma_pagamento_prevista || r.formaPagamentoPrevista || 'PIX',
    pagamentosPrevistos: r.pagamentos_previstos || r.pagamentosPrevistos,
    trocoPara: r.troco_para ?? r.trocoPara,
    formaPagamentoRealizada: r.forma_pagamento_realizada || r.formaPagamentoRealizada,
    pagamentosRealizados: r.pagamentos_realizados || r.pagamentosRealizados,
    valorRecebido: r.valor_recebido ?? r.valorRecebido,
    observacoes: r.observacoes || '',
    tipoEntrega: r.tipo_entrega || r.tipoEntrega || 'IMEDIATA',
    dataHoraEntregaAgendada: r.data_hora_entrega_agendada || r.dataHoraEntregaAgendada,
    previsaoMinutos: Number(r.tempo_estimado_min ?? r.previsaoMinutos ?? r.previsao_minutos ?? 0) || undefined,
    cashbackGanho: r.cashback_ganho != null ? Number(r.cashback_ganho) : r.cashbackGanho != null ? Number(r.cashbackGanho) : undefined,
    emitidoPorId: r.emitido_por_id || r.emitidoPorId,
    emitidoPorNome: r.emitido_por_nome || r.emitidoPorNome,
    emitidoPorPerfil: r.emitido_por_perfil || r.emitidoPorPerfil,
    despachadoPor: r.despachado_por || r.despachadoPor,
    entreguePor: r.entregue_por || r.entreguePor,
    devolvidoParaCorrecao: Boolean(r.devolvido_para_correcao ?? r.devolvidoParaCorrecao),
    motivoDevolucao: r.motivo_devolucao || r.motivoDevolucao,
    observacaoDevolucao: r.observacao_devolucao || r.observacaoDevolucao,
    devolvidoEm: r.devolvido_em || r.devolvidoEm,
    devolvidoPorId: r.devolvido_por_id || r.devolvidoPorId,
    devolvidoPorNome: r.devolvido_por_nome || r.devolvidoPorNome,
    cascosRecolhidos: Array.isArray(r.cascos_recolhidos) ? r.cascos_recolhidos : r.cascosRecolhidos,
    totalCascosRecolhidos: r.total_cascos_recolhidos != null ? Number(r.total_cascos_recolhidos) : r.totalCascosRecolhidos,
    totalCascosPendentes: r.total_cascos_pendentes != null ? Number(r.total_cascos_pendentes) : r.totalCascosPendentes,
    valeCascoGerado: r.vale_casco_gerado !== undefined ? Boolean(r.vale_casco_gerado) : r.valeCascoGerado,
    valorCascoCobrado: r.valor_casco_cobrado != null ? Number(r.valor_casco_cobrado) : r.valorCascoCobrado,
    cupomCodigo: r.cupom_codigo || r.cupomCodigo,
    descontoCupom: r.desconto_cupom != null ? Number(r.desconto_cupom) : r.descontoCupom,
    rastreioToken: r.rastreio_token || r.rastreioToken,
    origemCanal: r.origem_canal || r.origemCanal || 'PDV',
    etapaRota: r.etapa_rota || r.etapaRota,
    ordemRota: r.ordem_rota != null ? Number(r.ordem_rota) : r.ordemRota,
    aceitoEntregadorEm: r.aceito_entregador_em || r.aceitoEntregadorEm,
    chegadaClienteEm: r.chegada_cliente_em || r.chegadaClienteEm,
    comprovanteEntrega: r.comprovante_entrega || r.comprovanteEntrega,
    pixTxid: r.pix_txid || r.pixTxid,
    pixCopiaCola: r.pix_copia_cola || r.pixCopiaCola,
    pixStatus: r.pix_status || r.pixStatus,
    canceladoEm: r.cancelado_em || r.canceladoEm,
    motivoCancelamento: r.motivo_cancelamento || r.motivoCancelamento,
    dataVencimentoFiado: r.data_vencimento_fiado || r.dataVencimentoFiado,
    caixaBalcaoId: r.caixa_balcao_id || r.caixaBalcaoId,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
    despachadoEm: r.despachado_em || r.despachadoEm,
    entregueEm: r.entregue_em || r.entregueEm,
    concluidoEm: r.concluido_em || r.concluidoEm,
    origemOffline: r.origem_offline !== undefined ? Boolean(r.origem_offline) : r.origemOffline,
    sincronizado: r.sincronizado !== undefined ? Boolean(r.sincronizado) : true,
    versao: Number(r.versao || 1),
  };
}

function mapUsuarioFromDb(r: any): Usuario {
  const user: Usuario & {
    tokenVersion?: number;
    resetTokenHash?: string;
    resetTokenExpiraEm?: string;
  } = {
    id: r.id,
    empresaId: r.empresa_id !== undefined ? r.empresa_id : r.empresaId,
    nome: r.nome || 'Usuário',
    login: r.login || '',
    email: r.email || '',
    senha: r.senha || '',
    telefone: r.telefone || '',
    perfil: r.perfil || 'ATENDENTE_PDV',
    cargo: r.cargo || 'Atendente',
    ativo: r.ativo !== undefined ? Boolean(r.ativo) : true,
    pinAcesso: r.pin_acesso || r.pinAcesso || '',
    entregadorIdVinculado: r.entregador_id_vinculado || r.entregadorIdVinculado,
    permissoes: r.permissoes || {
      emitirPedidos: true,
      despacharPedidos: false,
      cancelarPedidos: false,
      editarPedidos: true,
      devolverPedidos: false,
      operarCaixaBalcao: false,
      realizarAcertoCaixa: false,
      gerenciarJornadas: false,
      gerenciarContasPagar: false,
      gerenciarContasReceber: false,
      verDreFinanceiro: false,
      ajustarEstoque: false,
      verDashboardGerencial: false,
      acessarCadastros: false,
      gerenciarUsuarios: false,
      configurarRegrasNegocio: false,
      importarErp: false,
    },
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
    ultimoAcesso: r.ultimo_acesso || r.ultimoAcesso,
    tokenVersion: Number(r.token_version ?? r.tokenVersion ?? 1),
    resetTokenHash: r.reset_token_hash || r.resetTokenHash || undefined,
    resetTokenExpiraEm: r.reset_token_expira_em || r.resetTokenExpiraEm || undefined,
  };
  return user;
}

function sanitizeUsuario(u: Usuario): Omit<Usuario, 'senha'> {
  const { senha, ...resto } = u;
  return resto;
}

function sanitizeUsuarioParaListagem(u: Usuario): Omit<Usuario, 'senha'> & { temSenhaConfigurada?: boolean } {
  const { senha, pinAcesso, ...resto } = u;
  const possuiCredencial = Boolean((senha && senha.trim() !== '') || (pinAcesso && pinAcesso.trim() !== ''));
  return {
    ...resto,
    pinAcesso: possuiCredencial ? '••••' : '',
    temSenhaConfigurada: possuiCredencial,
  };
}

function mapVeiculoFromDb(r: any): Veiculo {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    placa: r.placa || '',
    modelo: r.modelo || '',
    tipo: r.tipo || 'MOTO',
    ano: r.ano ? Number(r.ano) : undefined,
    cor: r.cor,
    kmAtual: Number(r.km_atual ?? r.kmAtual ?? 0),
    kmUltimaRevisao: r.km_ultima_revisao ? Number(r.km_ultima_revisao) : undefined,
    status: r.status || 'DISPONIVEL',
    observacoes: r.observacoes,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

function mapColaboradorFromDb(r: any): Colaborador {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    nome: r.nome || '',
    cpf: r.cpf,
    rg: r.rg,
    cnh: r.cnh,
    categoriaCnh: r.categoria_cnh || r.categoriaCnh,
    validadeCnh: r.validade_cnh || r.validadeCnh,
    telefone: r.telefone || '',
    email: r.email,
    endereco: r.endereco,
    bairro: r.bairro,
    cidade: r.cidade,
    dataNascimento: r.data_nascimento || r.dataNascimento,
    dataAdmissao: r.data_admissao || r.dataAdmissao,
    dataDemissao: r.data_demissao || r.dataDemissao,
    cargo: r.cargo || 'Entregador de Rota',
    tipoVinculo:
      String(r.tipo_vinculo || r.tipoVinculo || '').toUpperCase() === 'FREELANCER'
        ? 'FREELANCER'
        : 'CLT',
    atuaComoEntregador:
      r.atua_como_entregador !== undefined && r.atua_como_entregador !== null
        ? Boolean(r.atua_como_entregador)
        : r.atuaComoEntregador !== undefined
        ? Boolean(r.atuaComoEntregador)
        : undefined,
    usuarioIdVinculado: r.usuario_id_vinculado || r.usuarioIdVinculado,
    veiculoIdAtual: r.veiculo_id_atual || r.veiculoIdAtual,
    status: r.status || 'ATIVO',
    observacoes: r.observacoes,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

function mapTurnoFromDb(r: any): TurnoEntregador {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    entregadorId: r.entregador_id || r.entregadorId,
    entregadorNome: r.entregador_nome || r.entregadorNome,
    colaboradorId: r.colaborador_id || r.colaboradorId,
    usuarioId: r.usuario_id || r.usuarioId,
    veiculoId: r.veiculo_id || r.veiculoId,
    veiculoPlaca: r.veiculo_placa || r.veiculoPlaca,
    veiculoModelo: r.veiculo_modelo || r.veiculoModelo,
    dataHoraAbertura: r.data_hora_abertura || r.dataHoraAbertura || new Date().toISOString(),
    trocoInicial: Number(r.troco_inicial ?? r.trocoInicial ?? 0),
    kmInicial: Number(r.km_inicial ?? r.kmInicial ?? 0),
    dataHoraFechamento: r.data_hora_fechamento || r.dataHoraFechamento,
    kmFinal: r.km_final ? Number(r.km_final) : undefined,
    kmRodados: r.km_rodados ? Number(r.km_rodados) : undefined,
    totalEntregasRealizadas: r.total_entregas_realizadas ? Number(r.total_entregas_realizadas) : undefined,
    totalDinheiroVendas: r.total_dinheiro_vendas ? Number(r.total_dinheiro_vendas) : undefined,
    totalPixVendas: r.total_pix_vendas ? Number(r.total_pix_vendas) : undefined,
    totalCartaoVendas: r.total_cartao_vendas ? Number(r.total_cartao_vendas) : undefined,
    totalPrazoVendas: r.total_prazo_vendas ? Number(r.total_prazo_vendas) : undefined,
    totalDinheiroSangrado: r.total_dinheiro_sangrado != null ? Number(r.total_dinheiro_sangrado) : undefined,
    totalDinheiroEsperadoComTroco: r.total_dinheiro_esperado_com_troco ? Number(r.total_dinheiro_esperado_com_troco) : undefined,
    totalDinheiroInformado: r.total_dinheiro_informado ? Number(r.total_dinheiro_informado) : undefined,
    diferencaDinheiro: r.diferenca_dinheiro != null ? Number(r.diferenca_dinheiro) : undefined,
    cascosP13Recolhidos: r.cascos_p13_recolhidos ? Number(r.cascos_p13_recolhidos) : undefined,
    cascosP20LRecolhidos: r.cascos_p20l_recolhidos ? Number(r.cascos_p20l_recolhidos) : undefined,
    status: r.status || 'EM_ANDAMENTO',
    observacoes: r.observacoes,
    fechamentoCaixaId: r.fechamento_caixa_id || r.fechamentoCaixaId,
    trocoInicialPrestado: Boolean(r.troco_inicial_prestado ?? r.trocoInicialPrestado),
  };
}

function mapFechamentoFromDb(r: any): FechamentoCaixaEntregador {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    turnoId: r.turno_id || r.turnoId || undefined,
    entregadorId: r.entregador_id || r.entregadorId,
    entregadorNome: r.entregador_nome || r.entregadorNome || 'Entregador',
    data: r.data_inicio || r.criado_em || r.data || new Date().toISOString(),
    pedidosIds: Array.isArray(r.pedidos_ids) ? r.pedidos_ids : [],
    totalDinheiroEsperado: Number(r.total_dinheiro_esperado ?? r.totalDinheiroEsperado ?? 0),
    totalDinheiroInformado: Number(r.total_dinheiro_informado ?? r.totalDinheiroInformado ?? 0),
    totalPix: Number(r.total_pix ?? r.totalPix ?? 0),
    totalCartao: Number(r.total_cartao ?? r.totalCartao ?? 0),
    totalCartaoDebito: r.total_cartao_debito != null ? Number(r.total_cartao_debito) : r.totalCartaoDebito,
    totalCartaoCredito: r.total_cartao_credito != null ? Number(r.total_cartao_credito) : r.totalCartaoCredito,
    totalFiado: r.total_fiado != null ? Number(r.total_fiado) : r.totalFiado,
    diferenca: Number(r.diferenca_dinheiro ?? r.diferenca ?? 0),
    cascosP13Recolhidos: Number(r.cascos_p13_recolhidos ?? r.cascosP13Recolhidos ?? 0),
    cascosP20LRecolhidos: Number(r.cascos_p20l_recolhidos ?? r.cascosP20LRecolhidos ?? 0),
    cascosP45Recolhidos: Number(r.cascos_p45_recolhidos ?? r.cascosP45Recolhidos ?? 0),
    cascosP13Pendentes: Number(r.cascos_p13_pendentes ?? r.cascosP13Pendentes ?? 0),
    cascosP20LPendentes: Number(r.cascos_p20l_pendentes ?? r.cascosP20LPendentes ?? 0),
    cascosP45Pendentes: Number(r.cascos_p45_pendentes ?? r.cascosP45Pendentes ?? 0),
    status: r.status || 'CONCLUIDO',
    observacoes: r.observacoes,
    justificativaDivergencia: r.justificativa_divergencia || r.justificativaDivergencia || undefined,
    romaneioResumo: r.romaneio_resumo || r.romaneioResumo || undefined,
  };
}

function mapMovimentacaoEstoqueFromDb(r: any): MovimentacaoEstoque {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    produtoId: r.produto_id || r.produtoId,
    produtoNome: r.produto_nome || r.produtoNome || 'Produto',
    tipoVasilhame: r.tipo_vasilhame || r.tipoVasilhame || 'NENHUM',
    tipoMovimentacao: r.tipo_movimentacao || r.tipoMovimentacao || 'AJUSTE_MANUAL',
    quantidadeCheio: Number(r.quantidade_cheio ?? r.quantidadeCheio ?? r.quantidade ?? 0),
    quantidadeVazio: Number(r.quantidade_vazio ?? r.quantidadeVazio ?? 0),
    estoqueCheioAnterior: Number(r.estoque_cheio_anterior ?? r.estoqueCheioAnterior ?? r.estoque_anterior ?? 0),
    estoqueCheioAtual: Number(r.estoque_cheio_atual ?? r.estoqueCheioAtual ?? r.estoque_atual ?? 0),
    estoqueVazioAnterior: Number(r.estoque_vazio_anterior ?? r.estoqueVazioAnterior ?? 0),
    estoqueVazioAtual: Number(r.estoque_vazio_atual ?? r.estoqueVazioAtual ?? 0),
    pedidoId: r.pedido_id || r.pedidoId || undefined,
    pedidoCodigo: r.pedido_codigo || r.pedidoCodigo || undefined,
    entregadorId: r.entregador_id || r.entregadorId || undefined,
    entregadorNome: r.entregador_nome || r.entregadorNome || undefined,
    usuarioResponsavel: r.usuario_responsavel || r.usuarioResponsavel || 'Sistema',
    motivo: r.motivo || undefined,
    timestamp: r.timestamp || new Date().toISOString(),
  };
}

function mapPushSubscriptionFromDb(r: any): PushSubscriptionData {
  return {
    id: r.id,
    entregadorId: r.entregador_id || r.entregadorId,
    endpoint: r.endpoint,
    p256dh: r.p256dh || undefined,
    authKey: r.auth_key || r.authKey || undefined,
    userAgent: r.user_agent || r.userAgent || undefined,
    plataforma: r.plataforma || 'WEB',
    ativo: r.ativo !== undefined ? Boolean(r.ativo) : true,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

function mapNotificacaoPushFromDb(r: any): NotificacaoPush {
  return {
    id: r.id,
    entregadorId: r.entregador_id || r.entregadorId,
    titulo: r.titulo || '',
    corpo: r.corpo || '',
    tipo: r.tipo || 'NOVO_PEDIDO',
    pedidoId: r.pedido_id || r.pedidoId || undefined,
    pedidoCodigo: r.pedido_codigo || r.pedidoCodigo || undefined,
    valorTotal: r.valor_total != null ? Number(r.valor_total) : undefined,
    bairroNome: r.bairro_nome || r.bairroNome || undefined,
    endereco: r.endereco || undefined,
    itensResumo: r.itens_resumo || r.itensResumo || undefined,
    prioridade: r.prioridade || 'ALTA',
    canal: r.canal || 'SUPABASE_REALTIME',
    timestamp: r.timestamp || new Date().toISOString(),
    lida: Boolean(r.lida),
    acoes: Array.isArray(r.payload_json) ? r.payload_json : undefined,
  };
}

function mapSolicitacaoUpgradeFromDb(r: any): SolicitacaoUpgrade {
  return {
    id: r.id,
    empresaId: r.empresa_id,
    empresaNome: r.empresa_nome || '',
    usuarioSolicitanteId: r.usuario_solicitante_id || undefined,
    usuarioSolicitanteNome: r.usuario_solicitante_nome || undefined,
    planoAtual: r.plano_atual || 'PRO',
    planoDesejado: r.plano_desejado || undefined,
    modulosAtuais: Array.isArray(r.modulos_atuais) ? r.modulos_atuais : [],
    modulosDesejados: Array.isArray(r.modulos_desejados) ? r.modulos_desejados : [],
    valorAtual: Number(r.valor_atual ?? 0),
    valorEstimado: Number(r.valor_estimado ?? 0),
    observacao: r.observacao || undefined,
    contatoWhatsApp: r.contato_whatsapp || undefined,
    status: r.status || 'PENDENTE',
    motivoDecisao: r.motivo_decisao || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
    decididoEm: r.decidido_em || undefined,
  };
}

function mapBillingEventoFromDb(r: any): BillingEvento {
  return {
    id: r.id,
    eventId: r.event_id || undefined,
    empresaId: r.empresa_id || undefined,
    empresaNome: r.empresa_nome || undefined,
    provedor: r.provedor || 'SISTEMA',
    tipoEvento: r.tipo_evento || 'EVENTO',
    status: r.status || 'PROCESSADO',
    resumo: r.resumo || '',
    payload: r.payload || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapRecebimentoFiadoFromDb(r: any): RecebimentoFiado {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    clienteId: r.cliente_id || r.clienteId,
    clienteNome: r.cliente_nome || r.clienteNome || 'Cliente',
    pedidoId: r.pedido_id || r.pedidoId || undefined,
    valorAbatido: Number(r.valor ?? r.valor_abatido ?? r.valorAbatido ?? 0),
    saldoAnterior: r.saldo_anterior != null ? Number(r.saldo_anterior) : undefined,
    saldoAtual: r.saldo_atual != null ? Number(r.saldo_atual) : undefined,
    formaPagamento: r.forma_pagamento || r.formaPagamento || 'DINHEIRO',
    observacao: r.observacao || undefined,
    usuarioId: r.usuario_id || r.usuarioId || undefined,
    usuarioResponsavel: r.usuario_nome || r.usuario_responsavel || r.usuarioResponsavel || 'Operador',
    caixaBalcaoId: r.caixa_balcao_id || r.caixaBalcaoId || undefined,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

function mapSyncQueueAuditFromDb(r: any) {
  return {
    id: r.id,
    idempotencyKey: r.sync_key || r.idempotency_key || r.id,
    entregadorId: r.entregador_id || r.entregadorId || '',
    pedidoId: r.pedido_id || r.pedidoId || '',
    tipoAcao: r.operacao || r.tipo_acao || undefined,
    timestampOffline: r.timestamp_offline || r.processado_em || new Date().toISOString(),
    timestampServidor: r.processado_em || r.timestamp_servidor || new Date().toISOString(),
  };
}

function mapCaixaBalcaoFromDb(r: any): CaixaBalcao {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    operadorId: r.operador_id || r.operadorId || undefined,
    operadorNome: r.operador_nome || r.operadorNome || 'Operador',
    status: r.status || 'ABERTO',
    saldoInicial: Number(r.saldo_inicial ?? 0),
    totalSuprimentos: Number(r.total_suprimentos ?? 0),
    totalSangrias: Number(r.total_sangrias ?? 0),
    totalDinheiroVendas: Number(r.total_dinheiro_vendas ?? 0),
    totalPixVendas: Number(r.total_pix_vendas ?? 0),
    totalCartaoVendas: Number(r.total_cartao_vendas ?? 0),
    totalFiadoRecebido: Number(r.total_fiado_recebido ?? 0),
    saldoEsperadoDinheiro: Number(r.saldo_esperado_dinheiro ?? 0),
    saldoInformadoDinheiro: r.saldo_informado_dinheiro != null ? Number(r.saldo_informado_dinheiro) : undefined,
    diferencaDinheiro: r.diferenca_dinheiro != null ? Number(r.diferenca_dinheiro) : undefined,
    justificativaDivergencia: r.justificativa_divergencia || undefined,
    movimentacoes: Array.isArray(r.movimentacoes) ? r.movimentacoes : [],
    abertoEm: r.aberto_em || new Date().toISOString(),
    fechadoEm: r.fechado_em || undefined,
    fechadoPorNome: r.fechado_por_nome || undefined,
    observacoes: r.observacoes || undefined,
  };
}

function mapCompraEstoqueFromDb(r: any): CompraEstoque {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    fornecedorNome: r.fornecedor_nome || '',
    numeroReferencia: r.numero_referencia || undefined,
    itens: Array.isArray(r.itens) ? r.itens : [],
    valorTotal: Number(r.valor_total ?? 0),
    formaPagamento: r.forma_pagamento || 'PIX',
    gerarContaPagar: Boolean(r.gerar_conta_pagar),
    dataVencimento: r.data_vencimento || undefined,
    status: r.status || 'CONCLUIDA',
    observacoes: r.observacoes || undefined,
    usuarioNome: r.usuario_nome || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapContaPagarFromDb(r: any): ContaPagar {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    descricao: r.descricao || '',
    categoria: r.categoria || 'OUTROS',
    fornecedorNome: r.fornecedor_nome || undefined,
    valor: Number(r.valor ?? 0),
    dataVencimento: r.data_vencimento || new Date().toISOString().slice(0, 10),
    dataPagamento: r.data_pagamento || undefined,
    formaPagamento: r.forma_pagamento || undefined,
    status: r.status || 'PENDENTE',
    compraId: r.compra_id || undefined,
    veiculoId: r.veiculo_id || undefined,
    recorrente: Boolean(r.recorrente),
    observacoes: r.observacoes || undefined,
    criadoPorNome: r.criado_por_nome || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapCupomDescontoFromDb(r: any): CupomDesconto {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    codigo: r.codigo || '',
    tipo: r.tipo || 'PERCENTUAL',
    valor: Number(r.valor ?? 0),
    pedidoMinimo: Number(r.pedido_minimo ?? 0),
    limiteUsos: r.limite_usos != null ? Number(r.limite_usos) : null,
    usosAtuais: Number(r.usos_atuais ?? 0),
    validoAte: r.valido_ate || null,
    ativo: r.ativo !== undefined ? Boolean(r.ativo) : true,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapComodatoVasilhameFromDb(r: any): ComodatoVasilhame {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    clienteId: r.cliente_id,
    clienteNome: r.cliente_nome || '',
    tipoRegistro: r.tipo_registro || 'COMODATO',
    tipoVasilhame: r.tipo_vasilhame || 'P13',
    produtoId: r.produto_id || undefined,
    quantidadeContratada: Number(r.quantidade_contratada ?? 0),
    quantidadeSaldo: Number(r.quantidade_saldo ?? 0),
    valorCaucaoOuPago: Number(r.valor_caucao_ou_pago ?? 0),
    status: r.status || 'ATIVO',
    observacoes: r.observacoes || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
    atualizadoEm: r.atualizado_em || r.criado_em || new Date().toISOString(),
  };
}

function mapFrotaAbastecimentoFromDb(r: any): FrotaAbastecimento {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    veiculoId: r.veiculo_id,
    veiculoPlaca: r.veiculo_placa || '',
    entregadorId: r.entregador_id || undefined,
    entregadorNome: r.entregador_nome || undefined,
    litros: Number(r.litros ?? 0),
    valorTotal: Number(r.valor_total ?? 0),
    kmOdometro: Number(r.km_odometro ?? 0),
    consumoKml: r.consumo_kml != null ? Number(r.consumo_kml) : undefined,
    posto: r.posto || undefined,
    contaPagarId: r.conta_pagar_id || undefined,
    dataAbastecimento: r.data_abastecimento || new Date().toISOString(),
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapFrotaManutencaoFromDb(r: any): FrotaManutencao {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    veiculoId: r.veiculo_id,
    veiculoPlaca: r.veiculo_placa || '',
    tipo: r.tipo || 'PREVENTIVA',
    descricao: r.descricao || '',
    oficina: r.oficina || undefined,
    valorTotal: Number(r.valor_total ?? 0),
    kmOdometro: Number(r.km_odometro ?? 0),
    proximoKmRevisao: r.proximo_km_revisao != null ? Number(r.proximo_km_revisao) : undefined,
    status: r.status || 'CONCLUIDA',
    contaPagarId: r.conta_pagar_id || undefined,
    dataManutencao: r.data_manutencao || new Date().toISOString(),
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapFaturaSaasFromDb(r: any): FaturaSaas {
  return {
    id: r.id,
    empresaId: r.empresa_id,
    empresaNome: r.empresa_nome || '',
    competencia: r.competencia || '',
    valor: Number(r.valor ?? 0),
    vencimento: r.vencimento || new Date().toISOString().slice(0, 10),
    status: r.status || 'PENDENTE',
    metodoPagamento: r.metodo_pagamento || 'PIX',
    pixCopiaCola: r.pix_copia_cola || undefined,
    externalId: r.external_id || undefined,
    pagoEm: r.pago_em || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapPedidoEventoFromDb(r: any): PedidoEvento {
  return {
    id: r.id,
    empresaId: r.empresa_id || 'emp1',
    pedidoId: r.pedido_id,
    tipo: r.tipo || 'EVENTO',
    descricao: r.descricao || '',
    metadata: r.metadata || undefined,
    usuarioId: r.usuario_id || undefined,
    usuarioNome: r.usuario_nome || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapAuditLogFromDb(r: any): AuditLogRegistro {
  return {
    id: r.id,
    empresaId: r.empresa_id || undefined,
    usuarioId: r.usuario_id || undefined,
    usuarioNome: r.usuario_nome || undefined,
    acao: r.acao || '',
    entidade: r.entidade || '',
    entidadeId: r.entidade_id || undefined,
    detalhes: r.detalhes || undefined,
    ip: r.ip || undefined,
    criadoEm: r.criado_em || new Date().toISOString(),
  };
}

function mapHistoricoLocalizacaoFromDb(r: any): PontoLocalizacaoHistorico {
  return {
    id: r.id,
    empresaId: r.empresa_id || 'emp1',
    entregadorId: r.entregador_id,
    entregadorNome: r.entregador_nome || undefined,
    lat: Number(r.lat),
    lng: Number(r.lng),
    velocidadeKmh: r.velocidade_kmh != null ? Number(r.velocidade_kmh) : 0,
    bateriaNivel: r.bateria_nivel != null ? Number(r.bateria_nivel) : 100,
    precisaoMetros: r.precisao_metros != null ? Number(r.precisao_metros) : 10,
    pedidoIdEmAndamento: r.pedido_id_em_andamento || undefined,
    pedidoCodigoEmAndamento: r.pedido_codigo_em_andamento || undefined,
    statusEntregador: r.status_entregador || 'EM_ROTA',
    timestamp: r.timestamp || new Date().toISOString(),
  };
}

function mapVeiculoToDb(v: Partial<Veiculo>) {
  const obj: any = {};
  if (v.id !== undefined) obj.id = v.id;
  if (v.empresaId !== undefined) obj.empresa_id = v.empresaId;
  if (v.placa !== undefined) obj.placa = v.placa;
  if (v.modelo !== undefined) obj.modelo = v.modelo;
  if (v.tipo !== undefined) obj.tipo = v.tipo;
  if (v.ano !== undefined) obj.ano = v.ano;
  if (v.cor !== undefined) obj.cor = v.cor;
  if (v.kmAtual !== undefined) obj.km_atual = v.kmAtual;
  if (v.kmUltimaRevisao !== undefined) obj.km_ultima_revisao = v.kmUltimaRevisao;
  if (v.status !== undefined) obj.status = v.status;
  if (v.observacoes !== undefined) obj.observacoes = v.observacoes;
  return obj;
}

function mapColaboradorToDb(c: Partial<Colaborador>) {
  const obj: any = {};
  if (c.id !== undefined) obj.id = c.id;
  if (c.empresaId !== undefined) obj.empresa_id = c.empresaId;
  if (c.nome !== undefined) obj.nome = c.nome;
  if (c.cpf !== undefined) obj.cpf = c.cpf;
  if (c.rg !== undefined) obj.rg = c.rg;
  if (c.cnh !== undefined) obj.cnh = c.cnh;
  if (c.categoriaCnh !== undefined) obj.categoria_cnh = c.categoriaCnh;
  if (c.validadeCnh !== undefined) obj.validade_cnh = c.validadeCnh;
  if (c.telefone !== undefined) obj.telefone = c.telefone;
  if (c.email !== undefined) obj.email = c.email;
  if (c.endereco !== undefined) obj.endereco = c.endereco;
  if (c.bairro !== undefined) obj.bairro = c.bairro;
  if (c.cidade !== undefined) obj.cidade = c.cidade;
  if (c.dataNascimento !== undefined) obj.data_nascimento = c.dataNascimento;
  if (c.dataAdmissao !== undefined) obj.data_admissao = c.dataAdmissao;
  if (c.dataDemissao !== undefined) obj.data_demissao = c.dataDemissao;
  if (c.cargo !== undefined) obj.cargo = c.cargo;
  if (c.tipoVinculo !== undefined) obj.tipo_vinculo = c.tipoVinculo;
  if (c.atuaComoEntregador !== undefined) obj.atua_como_entregador = c.atuaComoEntregador;
  if (c.usuarioIdVinculado !== undefined) obj.usuario_id_vinculado = c.usuarioIdVinculado;
  if (c.veiculoIdAtual !== undefined) obj.veiculo_id_atual = c.veiculoIdAtual;
  if (c.status !== undefined) obj.status = c.status;
  if (c.observacoes !== undefined) obj.observacoes = c.observacoes;
  return obj;
}

function mapTurnoToDb(t: Partial<TurnoEntregador>) {
  const obj: any = {};
  if (t.id !== undefined) obj.id = t.id;
  if (t.empresaId !== undefined) obj.empresa_id = t.empresaId;
  if (t.entregadorId !== undefined) obj.entregador_id = t.entregadorId;
  if (t.entregadorNome !== undefined) obj.entregador_nome = t.entregadorNome;
  if (t.colaboradorId !== undefined) obj.colaborador_id = t.colaboradorId;
  if (t.usuarioId !== undefined) obj.usuario_id = t.usuarioId;
  if (t.veiculoId !== undefined) obj.veiculo_id = t.veiculoId;
  if (t.veiculoPlaca !== undefined) obj.veiculo_placa = t.veiculoPlaca;
  if (t.veiculoModelo !== undefined) obj.veiculo_modelo = t.veiculoModelo;
  if (t.dataHoraAbertura !== undefined) obj.data_hora_abertura = t.dataHoraAbertura;
  if (t.trocoInicial !== undefined) obj.troco_inicial = t.trocoInicial;
  if (t.kmInicial !== undefined) obj.km_inicial = t.kmInicial;
  if (t.dataHoraFechamento !== undefined) obj.data_hora_fechamento = t.dataHoraFechamento;
  if (t.kmFinal !== undefined) obj.km_final = t.kmFinal;
  if (t.kmRodados !== undefined) obj.km_rodados = t.kmRodados;
  if (t.totalEntregasRealizadas !== undefined) obj.total_entregas_realizadas = t.totalEntregasRealizadas;
  if (t.totalDinheiroVendas !== undefined) obj.total_dinheiro_vendas = t.totalDinheiroVendas;
  if (t.totalPixVendas !== undefined) obj.total_pix_vendas = t.totalPixVendas;
  if (t.totalCartaoVendas !== undefined) obj.total_cartao_vendas = t.totalCartaoVendas;
  if (t.totalPrazoVendas !== undefined) obj.total_prazo_vendas = t.totalPrazoVendas;
  if (t.totalDinheiroSangrado !== undefined) obj.total_dinheiro_sangrado = t.totalDinheiroSangrado;
  if (t.totalDinheiroEsperadoComTroco !== undefined) obj.total_dinheiro_esperado_com_troco = t.totalDinheiroEsperadoComTroco;
  if (t.totalDinheiroInformado !== undefined) obj.total_dinheiro_informado = t.totalDinheiroInformado;
  if (t.diferencaDinheiro !== undefined) obj.diferenca_dinheiro = t.diferencaDinheiro;
  if (t.cascosP13Recolhidos !== undefined) obj.cascos_p13_recolhidos = t.cascosP13Recolhidos;
  if (t.cascosP20LRecolhidos !== undefined) obj.cascos_p20l_recolhidos = t.cascosP20LRecolhidos;
  if (t.status !== undefined) obj.status = t.status;
  if (t.observacoes !== undefined) obj.observacoes = t.observacoes;
  if (t.fechamentoCaixaId !== undefined) obj.fechamento_caixa_id = t.fechamentoCaixaId;
  if ((t as any).trocoInicialPrestado !== undefined) obj.troco_inicial_prestado = Boolean((t as any).trocoInicialPrestado);
  return obj;
}

let initialSyncPromise: Promise<void> | null = null;

async function syncFromSupabase() {
  const supabase = getSupabase();
  if (!supabase) return { success: false, error: 'Supabase não configurado ou chaves ausentes' };
  try {
    console.log('[Supabase] Sincronizando dados do schema delivery com isolamento multi-tenant...');
    const tables: Array<{
      name: string;
      ref: any[];
      mapper?: (r: any) => any;
      select?: string;
      orderCol?: string;
      ascending?: boolean;
      limit?: number;
      reverseAfter?: boolean;
    }> = [
      { name: 'empresas', ref: empresas, mapper: mapEmpresaFromDb },
      { name: 'bairros_taxas', ref: bairros, mapper: mapBairroFromDb },
      { name: 'produtos', ref: produtos, mapper: mapProdutoFromDb },
      { name: 'clientes', ref: clientes, mapper: mapClienteFromDb },
      { name: 'entregadores', ref: entregadores, mapper: mapEntregadorFromDb },
      {
        name: 'pedidos',
        ref: pedidos,
        mapper: mapPedidoFromDb,
        select: '*, itens_pedido(*)',
        orderCol: 'criado_em',
        ascending: false,
      },
      { name: 'usuarios', ref: usuarios, mapper: mapUsuarioFromDb },
      { name: 'roles', ref: roles, mapper: mapRoleFromDb },
      { name: 'user_role_assignments', ref: userRoleAssignments, mapper: mapAssignmentFromDb },
      { name: 'veiculos', ref: veiculos, mapper: mapVeiculoFromDb },
      { name: 'colaboradores', ref: colaboradores, mapper: mapColaboradorFromDb },
      { name: 'turnos_entregador', ref: turnos, mapper: mapTurnoFromDb },
      { name: 'fechamentos_caixa', ref: fechamentos, mapper: mapFechamentoFromDb },
      {
        name: 'movimentacoes_estoque',
        ref: movimentacoesEstoque,
        mapper: mapMovimentacaoEstoqueFromDb,
        orderCol: 'timestamp',
        ascending: false,
        limit: 500,
      },
      { name: 'produtos_estruturas', ref: produtosEstruturas, mapper: mapProdutoEstruturaFromDb },
      { name: 'ordens_producao', ref: ordensProducao, mapper: mapOrdemProducaoFromDb },
      { name: 'ordens_producao_insumos', ref: ordensProducaoInsumos, mapper: mapOrdemProducaoInsumoFromDb },
      { name: 'push_subscriptions', ref: pushSubscriptions, mapper: mapPushSubscriptionFromDb },
      {
        name: 'notificacoes_push',
        ref: pushNotificationsLog,
        mapper: mapNotificacaoPushFromDb,
        orderCol: 'timestamp',
        ascending: false,
        limit: 200,
      },
      {
        name: 'solicitacoes_upgrade',
        ref: solicitacoesUpgrade,
        mapper: mapSolicitacaoUpgradeFromDb,
        orderCol: 'criado_em',
        ascending: false,
        limit: 200,
      },
      {
        name: 'billing_eventos',
        ref: billingEventos,
        mapper: mapBillingEventoFromDb,
        orderCol: 'criado_em',
        ascending: false,
        limit: 300,
      },
      {
        name: 'recebimentos_fiado',
        ref: recebimentosFiado,
        mapper: mapRecebimentoFiadoFromDb,
        orderCol: 'criado_em',
        ascending: false,
        limit: 500,
      },
      { name: 'sync_queue_audit', ref: syncAuditLog, mapper: mapSyncQueueAuditFromDb, limit: 1000 },
      {
        name: 'historico_localizacoes',
        ref: historicoLocalizacoes,
        mapper: mapHistoricoLocalizacaoFromDb,
        orderCol: 'timestamp',
        ascending: false,
        limit: 500,
        reverseAfter: true,
      },
      { name: 'caixas_balcao', ref: caixasBalcao, mapper: mapCaixaBalcaoFromDb, orderCol: 'aberto_em', ascending: false },
      { name: 'compras_estoque', ref: comprasEstoque, mapper: mapCompraEstoqueFromDb, orderCol: 'criado_em', ascending: false },
      { name: 'contas_pagar', ref: contasPagar, mapper: mapContaPagarFromDb, orderCol: 'data_vencimento', ascending: true },
      { name: 'cupons_desconto', ref: cuponsDesconto, mapper: mapCupomDescontoFromDb },
      { name: 'comodatos_vasilhames', ref: comodatosVasilhames, mapper: mapComodatoVasilhameFromDb },
      { name: 'frota_abastecimentos', ref: frotaAbastecimentos, mapper: mapFrotaAbastecimentoFromDb, orderCol: 'data_abastecimento', ascending: false },
      { name: 'frota_manutencoes', ref: frotaManutencoes, mapper: mapFrotaManutencaoFromDb, orderCol: 'data_manutencao', ascending: false },
      { name: 'faturas_saas', ref: faturasSaas, mapper: mapFaturaSaasFromDb, orderCol: 'vencimento', ascending: false },
      { name: 'pedidos_eventos', ref: pedidosEventos, mapper: mapPedidoEventoFromDb, orderCol: 'criado_em', ascending: true, limit: 2000 },
      { name: 'audit_logs', ref: auditLogs, mapper: mapAuditLogFromDb, orderCol: 'criado_em', ascending: false, limit: 1000 },
    ];
    const details: Record<string, any> = {};
    let hasError = false;
    let errorMessage = '';

    const summary: string[] = [];
    for (const t of tables) {
      try {
        let query = supabase.from(t.name).select(t.select || '*');
        if (t.orderCol) {
          query = query.order(t.orderCol, { ascending: t.ascending ?? true });
        }
        if (t.limit) {
          query = query.limit(t.limit);
        }
        const { data, error } = await query;
        if (error) {
          details[t.name] = { status: 'erro', message: error.message, code: error.code };
          if (['bairros_taxas', 'produtos', 'clientes', 'pedidos'].includes(t.name)) {
            hasError = true;
            errorMessage = error.message;
          }
        } else if (Array.isArray(data)) {
          details[t.name] = { status: 'ok', count: data.length };
          let mapped = t.mapper ? data.map(t.mapper) : data;
          if (t.reverseAfter) mapped = mapped.reverse();
          if (t.name === 'usuarios') {
            const superAdminsPreservados = usuarios.filter((u) => u.perfil === 'SUPER_ADMIN');
            const mappedIds = new Set(mapped.map((m: any) => m.id));
            const mappedEmails = new Set(
              mapped.map((m: any) => String(m.email || '').toLowerCase()).filter(Boolean)
            );
            for (const sa of superAdminsPreservados) {
              const saEmail = String(sa.email || '').toLowerCase();
              if (!mappedIds.has(sa.id) && (!saEmail || !mappedEmails.has(saEmail))) {
                mapped.push(sa);
              }
            }
          }
          t.ref.splice(0, t.ref.length, ...mapped);
          if (data.length > 0) {
            summary.push(`${data.length} ${t.name}`);
          }

          if (t.name === 'pedidos') {
            for (const p of mapped) {
              const match = String(p.codigo || p.numero_pedido || '').match(/\d+/);
              if (match) {
                const num = parseInt(match[0], 10);
                if (num >= orderCounter && num < 1000000) {
                  orderCounter = num + 1;
                }
              }
            }
          }
          if (t.name === 'ordens_producao') {
            for (const op of mapped) {
              const match = String(op.numeroOp || op.numero_op || '').match(/\d+/);
              if (match) {
                const num = parseInt(match[0], 10);
                if (num >= opCounter && num < 1000000) {
                  opCounter = num + 1;
                }
              }
            }
          }
          if (t.name === 'solicitacoes_upgrade' || t.name === 'billing_eventos') {
            comercializacaoCarregada = true;
          }
        }
      } catch (errInner: any) {
        details[t.name] = { status: 'erro', message: errInner.message };
      }
    }
    return {
      success: !hasError,
      schema: 'delivery',
      mensagem: summary.length > 0 ? `Sincronizados com sucesso: ${summary.join(', ')}.` : 'Dados sincronizados do Supabase.',
      error: hasError ? errorMessage : undefined,
      details,
      timestamp: new Date().toISOString(),
    };
  } catch (err: any) {
    console.error('[Supabase] Erro na sincronizacao:', err);
    return { success: false, error: err.message };
  }
}

async function ensureInitialSync(): Promise<void> {
  if (!getSupabase()) return;
  if (!initialSyncPromise) {
    initialSyncPromise = syncFromSupabase()
      .then((res) => {
        if (!res.success) {
          console.warn('[ensureInitialSync] Sync inicial completou com alertas:', res.error);
          initialSyncPromise = null;
        }
      })
      .catch((err) => {
        console.warn('[ensureInitialSync] Falha no sync inicial:', err?.message || err);
        initialSyncPromise = null;
      });
  }
  await initialSyncPromise;
}

function detectSupabaseKeyRole(key?: string): 'service_role' | 'anon' | 'missing' | 'unknown' {
  if (!key) return 'missing';
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  const parts = key.split('.');
  if (parts.length !== 3) return 'unknown';
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (payload?.role === 'service_role') return 'service_role';
    if (payload?.role === 'anon') return 'anon';
  } catch {}
  return 'unknown';
}

function getSupabase() {
  if (!supabaseClient) {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://phofwpyxbeulodrzfdjq.supabase.co';
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const key = serviceKey || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (!url || !key) {
      supabaseKeyRoleStatus = 'missing';
      return null;
    }
    supabaseKeyRoleStatus = detectSupabaseKeyRole(serviceKey || key);
    if (!supabaseServiceRoleWarningShown && supabaseKeyRoleStatus === 'anon') {
      supabaseServiceRoleWarningShown = true;
      console.warn(
        '[Supabase] AVISO CRÍTICO: SUPABASE_SERVICE_ROLE_KEY está configurada com uma chave "anon" em vez da chave "service_role". Tabelas com RLS restrita podem bloquear gravações do backend até atualizar o .env.'
      );
    }
    supabaseClient = createClient(url, key, {
      db: { schema: 'delivery' },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return supabaseClient;
}

function getSupabaseAuthClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://phofwpyxbeulodrzfdjq.supabase.co';
  const anonOrFallbackKey =
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonOrFallbackKey) return null;
  return createClient(url, anonOrFallbackKey, {
    db: { schema: 'delivery' },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function getFreshEmpresas(): Promise<Empresa[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('empresas').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapEmpresaFromDb);
        empresas.splice(0, empresas.length, ...mapped);
      }
    } catch (e) {}
  }
  return empresas;
}

async function getFreshBairros(): Promise<BairroTaxa[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('bairros_taxas').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapBairroFromDb);
        bairros.splice(0, bairros.length, ...mapped);
      }
    } catch (e) {}
  }
  return bairros;
}

async function getFreshProdutos(): Promise<Produto[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('produtos').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapProdutoFromDb);
        produtos.splice(0, produtos.length, ...mapped);
      }
    } catch (e) {}
  }
  return produtos;
}

async function getFreshClientes(): Promise<Cliente[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('clientes').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapClienteFromDb);
        clientes.splice(0, clientes.length, ...mapped);
      }
    } catch (e) {}
  }
  return clientes;
}

async function getFreshEntregadores(): Promise<Entregador[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('entregadores').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapEntregadorFromDb);
        entregadores.splice(0, entregadores.length, ...mapped);
      }
    } catch (e) {}
  }
  return entregadores;
}

async function getFreshUsuarios(): Promise<Usuario[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('usuarios').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapUsuarioFromDb);
        const superAdminsPreservados = usuarios.filter((u) => u.perfil === 'SUPER_ADMIN');
        const mappedIds = new Set(mapped.map((m) => m.id));
        const mappedEmails = new Set(
          mapped.map((m) => String(m.email || '').toLowerCase()).filter(Boolean)
        );
        for (const sa of superAdminsPreservados) {
          const saEmail = String(sa.email || '').toLowerCase();
          if (!mappedIds.has(sa.id) && (!saEmail || !mappedEmails.has(saEmail))) {
            mapped.push(sa);
          }
        }
        usuarios.splice(0, usuarios.length, ...mapped);
      }
    } catch (e) {}
  }
  return usuarios;
}

function mapRoleFromDb(r: any): Role {
  const name = r.name || r.nome || '';
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    name,
    department: r.department || r.departamento || 'Geral',
    quantidadeVagas: Math.max(1, Number(r.quantidade_vagas ?? r.quantidadeVagas ?? 1) || 1),
    permissions: r.permissions || r.permissoes || {},
    realizaEntregas:
      r.realiza_entregas !== undefined && r.realiza_entregas !== null
        ? Boolean(r.realiza_entregas)
        : r.realizaEntregas !== undefined
        ? Boolean(r.realizaEntregas)
        : ehCargoDeEntrega(name),
    atuaNaProducao:
      r.atua_na_producao !== undefined && r.atua_na_producao !== null
        ? Boolean(r.atua_na_producao)
        : Boolean(r.atuaNaProducao),
    isActive: r.is_active !== undefined ? Boolean(r.is_active) : r.isActive !== undefined ? Boolean(r.isActive) : true,
    createdAt: r.created_at || r.createdAt || new Date().toISOString(),
  };
}

function roleRealizaEntregas(empId: string, cargoNome?: string): boolean {
  const clean = String(cargoNome || '').trim().toLowerCase();
  if (!clean) return false;
  const role = roles.find(
    (r) => (r.empresaId || 'emp1') === empId && r.name.trim().toLowerCase() === clean
  );
  if (role && typeof role.realizaEntregas === 'boolean') {
    return role.realizaEntregas;
  }
  return ehCargoDeEntrega(cargoNome);
}

function mapAssignmentFromDb(r: any): UserRoleAssignment {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    roleId: r.role_id || r.roleId,
    userId: r.user_id || r.userId,
    startDate: r.start_date || r.startDate,
    endDate: r.end_date !== undefined ? r.end_date : r.endDate ?? null,
    assignmentType: (r.assignment_type || r.assignmentType || 'titular') as AssignmentType,
    notes: r.notes || undefined,
    createdByUserId: r.created_by_user_id || r.createdByUserId || undefined,
    createdAt: r.created_at || r.createdAt || new Date().toISOString(),
  };
}

async function getFreshRoles(): Promise<Role[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('roles').select('*');
      if (error) {
        console.warn('[Supabase] roles:', error.message);
      } else if (Array.isArray(data) && (data.length > 0 || roles.length === 0)) {
        const mapped = data.map(mapRoleFromDb);
        roles.splice(0, roles.length, ...mapped);
      }
    } catch (e) {}
  }
  if (roles.length === 0) {
    inicializarCargosEmMemoria();
  }
  return roles;
}

async function getFreshUserRoleAssignments(): Promise<UserRoleAssignment[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('user_role_assignments').select('*');
      if (error) {
        console.warn('[Supabase] user_role_assignments:', error.message);
      } else if (Array.isArray(data) && (data.length > 0 || userRoleAssignments.length === 0)) {
        const mapped = data.map(mapAssignmentFromDb);
        userRoleAssignments.splice(0, userRoleAssignments.length, ...mapped);
      }
    } catch (e) {}
  }
  return userRoleAssignments;
}

const ASSIGNMENT_PRIORITY: Record<AssignmentType, number> = {
  titular: 1,
  interino: 2,
  transicao: 3,
};

function getRoleHolderAtDate(
  roleId: string,
  targetDate: string | Date = new Date(),
  empresaId?: string
): RoleHolderResolution | null {
  if (!roleId) return null;
  const targetMs = typeof targetDate === 'string' ? new Date(targetDate).getTime() : targetDate.getTime();
  if (!Number.isFinite(targetMs)) return null;

  const role = roles.find((r) => r.id === roleId && (!empresaId || r.empresaId === empresaId));
  const candidates = userRoleAssignments
    .filter((a) => {
      if (a.roleId !== roleId) return false;
      if (empresaId && a.empresaId !== empresaId) return false;
      const startMs = new Date(a.startDate).getTime();
      const endMs = a.endDate ? new Date(a.endDate).getTime() : Infinity;
      return startMs <= targetMs && targetMs <= endMs;
    })
    .sort((a, b) => {
      const prioDiff = (ASSIGNMENT_PRIORITY[a.assignmentType] || 9) - (ASSIGNMENT_PRIORITY[b.assignmentType] || 9);
      if (prioDiff !== 0) return prioDiff;
      return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
    });

  const best = candidates[0];
  if (!best) return null;

  const user = usuarios.find((u) => u.id === best.userId);
  return {
    assignmentId: best.id,
    roleId: best.roleId,
    roleName: role?.name,
    userId: best.userId,
    userName: user?.nome || 'Colaborador',
    assignmentType: best.assignmentType,
    startDate: best.startDate,
    endDate: best.endDate ?? null,
  };
}

function getUserActiveAssignments(userId: string, empresaId?: string): UserRoleAssignment[] {
  const nowMs = Date.now();
  return userRoleAssignments
    .filter((a) => {
      if (a.userId !== userId) return false;
      if (empresaId && a.empresaId !== empresaId) return false;
      const startMs = new Date(a.startDate).getTime();
      const endMs = a.endDate ? new Date(a.endDate).getTime() : Infinity;
      return startMs <= nowMs && nowMs <= endMs;
    })
    .map((a) => {
      const role = roles.find((r) => r.id === a.roleId);
      return {
        ...a,
        roleName: role?.name,
        roleDepartment: role?.department,
      };
    });
}

function getUserActiveRoles(userId: string, empresaId?: string): Role[] {
  const activeAssignments = getUserActiveAssignments(userId, empresaId);
  const roleIds = new Set(activeAssignments.map((a) => a.roleId));
  return roles.filter((r) => r.isActive && roleIds.has(r.id) && (!empresaId || r.empresaId === empresaId));
}

function resolveEffectivePermissions(user?: Usuario | null): PermissoesUsuario {
  const emp = user?.empresaId ? empresas.find((e) => e.id === user.empresaId) : undefined;
  const customPerfil =
    user && user.perfil !== 'SUPER_ADMIN' ? emp?.permissoesCustomPerfil?.[user.perfil] || {} : {};
  const base: PermissoesUsuario = {
    emitirPedidos: false,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: false,
    devolverPedidos: false,
    operarCaixaBalcao: false,
    realizarAcertoCaixa: false,
    gerenciarJornadas: false,
    gerenciarContasPagar: false,
    gerenciarContasReceber: false,
    verDreFinanceiro: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: false,
    ...(user?.permissoes || {}),
    ...customPerfil,
  };

  if (!user) return base;
  const activeRoles = getUserActiveRoles(user.id, user.empresaId || undefined);
  for (const role of activeRoles) {
    const perms = role.permissions || {};
    (Object.keys(perms) as Array<keyof PermissoesUsuario>).forEach((k) => {
      if (perms[k]) base[k] = true;
    });
  }
  return base;
}

function enrichUsuarioWithRoles<T extends Omit<Usuario, 'senha'>>(u: T): T {
  const activeAssignments = getUserActiveAssignments(u.id, u.empresaId || undefined);
  const activeRoles = getUserActiveRoles(u.id, u.empresaId || undefined);
  const effectivePerms = resolveEffectivePermissions(u as Usuario);
  return {
    ...u,
    permissoes: effectivePerms,
    activeRoles,
    activeAssignments,
  };
}

async function getFreshVeiculos(): Promise<Veiculo[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('veiculos').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapVeiculoFromDb);
        veiculos.splice(0, veiculos.length, ...mapped);
      }
    } catch (e) {}
  }
  return veiculos;
}

async function getFreshColaboradores(): Promise<Colaborador[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('colaboradores').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapColaboradorFromDb);
        colaboradores.splice(0, colaboradores.length, ...mapped);
      }
    } catch (e) {}
  }
  return colaboradores;
}

async function getFreshTurnos(): Promise<TurnoEntregador[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('turnos_entregador').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapTurnoFromDb);
        turnos.splice(0, turnos.length, ...mapped);
      }
    } catch (e) {}
  }
  return turnos;
}

async function getFreshPedidos(): Promise<Pedido[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('pedidos').select('*, itens_pedido(*)').order('criado_em', { ascending: false });
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapPedidoFromDb);
        const idsDb = new Set(mapped.map((p) => p.id));
        const pedidosLocaisNaoNoDb = pedidos.filter((p) => !idsDb.has(p.id) && p.sincronizado === false);

        const merged = mapped.map((dbPed) => {
          const localPed = pedidos.find((lp) => lp.id === dbPed.id);
          if (localPed) {
            if (localPed.status === 'ENTREGUE' && dbPed.status !== 'ENTREGUE' && dbPed.status !== 'CONCLUIDO') {
              return localPed;
            }
            if (localPed.status === 'EM_ROTA' && dbPed.status === 'PENDENTE') {
              return localPed;
            }
            if (localPed.versao >= dbPed.versao) {
              return localPed;
            }
          }
          return dbPed;
        });

        pedidos.splice(0, pedidos.length, ...pedidosLocaisNaoNoDb, ...merged);

        for (const p of mapped) {
          const match = String(p.codigo || '').match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num >= orderCounter && num < 1000000) {
              orderCounter = num + 1;
            }
          }
        }
      }
    } catch (e) {}
  }
  return pedidos;
}

// VAPID Web Push Keys Setup (Supabase / W3C Standard)
const VAPID_CACHE_PATH = path.resolve(process.cwd(), '.env.vapid.json');
let vapidKeys = {
  publicKey: process.env.VAPID_PUBLIC_KEY || '',
  privateKey: process.env.VAPID_PRIVATE_KEY || '',
};

if (!vapidKeys.publicKey || !vapidKeys.privateKey) {
  try {
    if (fs.existsSync(VAPID_CACHE_PATH)) {
      const saved = JSON.parse(fs.readFileSync(VAPID_CACHE_PATH, 'utf-8'));
      if (saved?.publicKey && saved?.privateKey) {
        vapidKeys = { publicKey: String(saved.publicKey), privateKey: String(saved.privateKey) };
        console.log('[Web Push] Chaves VAPID carregadas de .env.vapid.json (persistentes entre reinícios).');
      }
    }
  } catch (e) {
    console.warn('[Web Push] Erro ao ler .env.vapid.json:', e);
  }
}

if (!vapidKeys.publicKey || !vapidKeys.privateKey) {
  try {
    const generated = webpush.generateVAPIDKeys();
    vapidKeys = generated;
    try {
      fs.writeFileSync(VAPID_CACHE_PATH, JSON.stringify(generated, null, 2), 'utf-8');
      console.log('[Web Push / Supabase] Chaves VAPID geradas e salvas em .env.vapid.json (defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY em produção).');
    } catch {
      console.log('[Web Push / Supabase] Chaves VAPID geradas automaticamente para Web Push W3C.');
    }
  } catch (e) {
    console.warn('[Web Push] Aviso ao gerar chaves VAPID:', e);
  }
}

try {
  if (vapidKeys.publicKey && vapidKeys.privateKey) {
    webpush.setVapidDetails(
      'mailto:admin@diskentrega.com.br',
      vapidKeys.publicKey,
      vapidKeys.privateKey
    );
    console.log('[Web Push / Supabase] VAPID Details configurados com sucesso.');
  }
} catch (e) {
  console.warn('[Web Push] Aviso ao configurar VAPID details:', e);
}
// Push Subscriptions & Push Notifications Log (Supabase / Web Push)
let pushSubscriptions: PushSubscriptionData[] = [];
let pushNotificationsLog: NotificacaoPush[] = [
  {
    id: 'notif_init_1',
    entregadorId: 'e1',
    titulo: '🔔 Novo Pedido #1041 Atribuído',
    corpo: 'Carlos Silva • Rua das Flores, 120 - Centro • Total: R$ 115,00 (1x Botijão P13)',
    tipo: 'NOVO_PEDIDO',
    pedidoId: 'p1',
    pedidoCodigo: '#1041',
    valorTotal: 115,
    bairroNome: 'Centro',
    endereco: 'Rua das Flores, 120',
    itensResumo: '1x Botijão P13 13kg',
    prioridade: 'ALTA',
    canal: 'SUPABASE_REALTIME',
    timestamp: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    lida: true,
  },
  {
    id: 'notif_init_2',
    entregadorId: 'e1',
    titulo: '🔔 Novo Pedido #1042 Atribuído',
    corpo: 'Mariana Souza • Av. Brasil, 450 - Vila Nova • Total: R$ 52,00 (2x Galão Água 20L)',
    tipo: 'NOVO_PEDIDO',
    pedidoId: 'p2',
    pedidoCodigo: '#1042',
    valorTotal: 52,
    bairroNome: 'Vila Nova',
    endereco: 'Av. Brasil, 450',
    itensResumo: '2x Água Mineral 20L',
    prioridade: 'NORMAL',
    canal: 'WEB_PUSH',
    timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    lida: false,
  },
];

const pushSSEClients: Array<{ entregadorId?: string; empresaId?: string; res: express.Response }> = [];

async function dispararNotificacaoPush(
  dados: Partial<NotificacaoPush> & { entregadorId: string; titulo: string; corpo: string }
): Promise<NotificacaoPush> {
  const notificacao: NotificacaoPush = {
    id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    entregadorId: dados.entregadorId,
    titulo: dados.titulo,
    corpo: dados.corpo,
    tipo: dados.tipo || 'NOVO_PEDIDO',
    pedidoId: dados.pedidoId,
    pedidoCodigo: dados.pedidoCodigo,
    valorTotal: dados.valorTotal,
    bairroNome: dados.bairroNome,
    endereco: dados.endereco,
    itensResumo: dados.itensResumo,
    prioridade: dados.prioridade || 'ALTA',
    canal: dados.canal || 'SUPABASE_REALTIME',
    timestamp: new Date().toISOString(),
    lida: false,
    acoes: dados.acoes || [
      { id: 'abrir', titulo: 'Ver Rota' },
      { id: 'dispensar', titulo: 'Dispensar' },
    ],
  };

  pushNotificationsLog.unshift(notificacao);
  if (pushNotificationsLog.length > 100) pushNotificationsLog.pop();

  const entDestino = entregadores.find((e) => e.id === notificacao.entregadorId);
  const empresaNotif = entDestino?.empresaId || 'emp1';

  // 1. Tenta persistir no Supabase (se configurado)
  try {
    const supabase = getSupabase();
    if (supabase) {
      const notifDb = {
        id: notificacao.id,
        empresa_id: empresaNotif,
        entregador_id: notificacao.entregadorId,
        pedido_id: notificacao.pedidoId || null,
        pedido_codigo: notificacao.pedidoCodigo || null,
        titulo: notificacao.titulo,
        corpo: notificacao.corpo,
        tipo: notificacao.tipo,
        prioridade: notificacao.prioridade,
        canal: notificacao.canal,
        valor_total: notificacao.valorTotal ?? null,
        bairro_nome: notificacao.bairroNome || null,
        endereco: notificacao.endereco || null,
        itens_resumo: notificacao.itensResumo || null,
        lida: notificacao.lida,
        payload_json: notificacao.acoes || null,
        timestamp: notificacao.timestamp,
      };
      const { error: notifErr } = await supabase.from('notificacoes_push').insert([notifDb]);
      if (notifErr) {
        console.warn('[Supabase Push Log] Erro:', notifErr.message);
      }
    }
  } catch (e: any) {
    console.warn('[Supabase Push Log] Exceção:', e?.message || e);
  }

  // 2. Disparo Web Push Real (W3C Push via VAPID para os navegadores do entregador)
  const subsDoEntregador = pushSubscriptions.filter((s) => s.entregadorId === dados.entregadorId && s.ativo);
  const payloadPush = JSON.stringify({
    id: notificacao.id,
    title: notificacao.titulo,
    body: notificacao.corpo,
    pedidoId: notificacao.pedidoId,
    pedidoCodigo: notificacao.pedidoCodigo,
    valorTotal: notificacao.valorTotal,
    prioridade: notificacao.prioridade,
    url: `/?tab=entregador&pedido=${encodeURIComponent(notificacao.pedidoId || '')}`,
    timestamp: notificacao.timestamp,
  });

  subsDoEntregador.forEach((sub) => {
    if (sub.endpoint && sub.p256dh && sub.authKey && !sub.endpoint.includes('supabase.push.gateway')) {
      webpush
        .sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.authKey,
            },
          },
          payloadPush
        )
        .then(() => {
          console.log(`[Web Push] Push entregue via W3C para endpoint: ${sub.endpoint.substring(0, 45)}...`);
        })
        .catch((err: any) => {
          if (err.statusCode === 410 || err.statusCode === 404) {
            console.log(`[Web Push] Inscrição expirada ou cancelada: ${sub.endpoint.substring(0, 45)}...`);
            sub.ativo = false;
            try {
              const sb = getSupabase();
              if (sb) {
                Promise.resolve(
                  sb.from('push_subscriptions').update({ ativo: false }).eq('endpoint', sub.endpoint)
                ).catch(() => {});
              }
            } catch {}
          } else {
            console.warn('[Web Push] Falha ao entregar push nativo:', err.message || err);
          }
        });
    }
  });

  // 3. Envia via Server-Sent Events (SSE) para conexões abertas no navegador
  pushSSEClients.forEach((client) => {
    const matchEntregador = !client.entregadorId || client.entregadorId === notificacao.entregadorId;
    const matchEmpresa = !client.empresaId || client.empresaId === empresaNotif;
    if (matchEntregador && matchEmpresa) {
      try {
        client.res.write(`data: ${JSON.stringify(notificacao)}\n\n`);
      } catch (err) {
        // Ignora erros em sockets fechados
      }
    }
  });

  console.log(`[Push / Supabase] Notificação enviada para entregador ${notificacao.entregadorId}: ${notificacao.titulo}`);
  return notificacao;


}

async function gerarProximoCodigoPedido(empresaId?: string): Promise<string> {
  const sb = getSupabase();
  let maiorNumero = 1044;

  // 1. Vasculha pedidos em memória (filtrando por tenant quando especificado)
  for (const p of pedidos) {
    if (!empresaId || (p.empresaId || 'emp1') === empresaId) {
      const match = String(p.codigo || '').match(/\d+/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (num > maiorNumero && num < 1000000) {
          maiorNumero = num;
        }
      }
    }
  }

  // 2. Se Supabase estiver conectado, consulta o banco para evitar colisão após reinício
  if (sb) {
    try {
      let query = sb
        .from('pedidos')
        .select('codigo, numero_pedido')
        .order('criado_em', { ascending: false })
        .limit(30);

      if (empresaId) {
        query = query.eq('empresa_id', empresaId);
      }

      const { data, error } = await query;
      if (!error && data) {
        for (const row of data) {
          const val = row.codigo || row.numero_pedido || '';
          const match = String(val).match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maiorNumero && num < 1000000) {
              maiorNumero = num;
            }
          }
        }
      }
    } catch (err: any) {
      console.warn('[Gerador Pedido] Erro ao consultar último código no Supabase:', err?.message || err);
    }
  }

  const proximoNumero = Math.max(orderCounter, maiorNumero + 1);
  orderCounter = proximoNumero + 1;
  return `#${proximoNumero}`;
}

async function gerarProximoNumeroOp(empresaId?: string): Promise<string> {
  const sb = getSupabase();
  let maiorNumero = 2000;

  for (const op of ordensProducao) {
    if (!empresaId || (op.empresaId || 'emp1') === empresaId) {
      const match = String(op.numeroOp || '').match(/\d+/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (num > maiorNumero && num < 1000000) {
          maiorNumero = num;
        }
      }
    }
  }

  if (sb) {
    try {
      let query = sb
        .from('ordens_producao')
        .select('numero_op')
        .order('criado_em', { ascending: false })
        .limit(30);
      if (empresaId) {
        query = query.eq('empresa_id', empresaId);
      }
      const { data, error } = await query;
      if (!error && data) {
        for (const row of data) {
          const match = String(row.numero_op || '').match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maiorNumero && num < 1000000) {
              maiorNumero = num;
            }
          }
        }
      }
    } catch (err: any) {
      console.warn('[Gerador OP] Erro ao consultar último número no Supabase:', err?.message || err);
    }
  }

  const proximoNumero = Math.max(opCounter + 1, maiorNumero + 1);
  opCounter = proximoNumero;
  return `#OP-${proximoNumero}`;
}

async function gerarOpsAutomaticasParaPedido(params: {
  pedido: Pedido;
  empId: string;
  origemLabel?: string;
  estoqueAntesPorProduto?: Map<string, number>;
  persistirSupabase?: boolean;
}): Promise<OrdemProducao[]> {
  const { pedido, empId, origemLabel = 'PDV', estoqueAntesPorProduto, persistirSupabase = true } = params;
  const emp = empresas.find((e) => e.id === empId);
  const regras = regrasOperacaoDaEmpresa(emp);
  if (!regras.gerarOpAutomaticaSemEstoque) return [];

  const opsCriadas: OrdemProducao[] = [];
  const agoraIso = new Date().toISOString();
  const pedidosTenant =
    regras.modoQtdOpAutomatica === 'CONSUMO_MEDIO'
      ? pedidos.filter((p) => belongsToTenant(p.empresaId, empId))
      : [];

  for (const it of pedido.itens || []) {
    const prodOp = produtos.find((p) => p.id === it.produtoId && belongsToTenant(p.empresaId, empId));
    if (!prodOp || !prodOp.geraOpAutomatica) continue;
    const receitas = produtosEstruturas.filter(
      (e) => e.produtoPaiId === prodOp.id && belongsToTenant(e.empresaId, empId)
    );
    if (receitas.length === 0) continue;

    const estoqueAntes =
      estoqueAntesPorProduto?.get(prodOp.id) ?? Number(prodOp.estoqueCheio ?? prodOp.estoqueAtual ?? 0);
    const consumoMedio =
      regras.modoQtdOpAutomatica === 'CONSUMO_MEDIO'
        ? calcularConsumoMedioDiarioProduto(pedidosTenant, prodOp.id, regras.diasHistoricoConsumoOp)
        : 0;

    const loteMinimoEfetivo =
      prodOp.loteMinimoProducao && prodOp.loteMinimoProducao > 0
        ? prodOp.loteMinimoProducao
        : regras.loteMinimoOpAutomatica;

    const qtdPlan = calcularQtdOpAutomatica({
      modo: regras.modoQtdOpAutomatica,
      quantidadeVendida: Number(it.quantidade) || 1,
      estoqueAntesVenda: estoqueAntes,
      loteMinimo: loteMinimoEfetivo,
      consumoMedioDiario: consumoMedio,
      diasCobertura: regras.diasCoberturaConsumoOp,
    });
    if (qtdPlan <= 0) continue;

    const opId = `op_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const numeroOp = await gerarProximoNumeroOp(empId);
    const rolePadrao = prodOp.roleIdProducaoPadrao
      ? roles.find((r) => r.id === prodOp.roleIdProducaoPadrao && r.empresaId === empId)
      : undefined;
    const holderPadrao = rolePadrao ? getRoleHolderAtDate(rolePadrao.id, new Date(), empId) : null;
    const obsAuto = [
      `Gerada automaticamente pelo pedido ${pedido.codigo} (${regras.modoQtdOpAutomatica})`,
      prodOp.instrucoesProducao ? `Preparo: ${prodOp.instrucoesProducao}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const novaOp: OrdemProducao = {
      id: opId,
      empresaId: empId,
      numeroOp,
      pedidoId: pedido.id,
      clienteId: pedido.clienteId,
      clienteNome: pedido.cliente?.nome,
      produtoId: prodOp.id,
      produtoNome: prodOp.nome,
      quantidadePlanejada: qtdPlan,
      quantidadeProduzida: 0,
      unidadeMedida: prodOp.unidadeMedida || 'UN',
      dataPrevisaoEntrega: pedido.dataHoraEntregaAgendada || undefined,
      status: 'PLANEJADA',
      tipoOrigem: 'SOB_ENCOMENDA',
      roleId: rolePadrao?.id,
      roleName: rolePadrao?.name,
      responsibleUserId: holderPadrao?.userId,
      responsibleUserName: holderPadrao?.userName || (rolePadrao ? 'Cargo vago' : `Produção Automática (${origemLabel})`),
      responsibleAssignmentType: holderPadrao?.assignmentType,
      responsavelId: holderPadrao?.userId,
      responsavelNome: rolePadrao
        ? `${rolePadrao.name}${holderPadrao ? ` (${holderPadrao.userName})` : ''}`
        : `Produção Automática (${origemLabel})`,
      createdByUserId: pedido.emitidoPorId,
      observacoes: obsAuto,
      criadoEm: agoraIso,
    };
    const insumosOp: InsumoOrdemProducao[] = receitas.map((r, rIdx) => {
      const insProd = produtos.find((p) => p.id === r.insumoId && belongsToTenant(p.empresaId, empId));
      return {
        id: `op_ins_${opId}_${rIdx}`,
        empresaId: empId,
        ordemProducaoId: opId,
        insumoId: r.insumoId,
        insumoNome: insProd ? insProd.nome : 'Ingrediente',
        quantidadeNecessaria: Number((r.quantidadeNecessaria * qtdPlan).toFixed(4)),
        quantidadeUtilizada: 0,
        unidadeMedida: r.unidadeMedida,
        baixado: false,
      };
    });
    ordensProducao.unshift(novaOp);
    ordensProducaoInsumos.push(...insumosOp);
    opsCriadas.push(novaOp);

    if (persistirSupabase) {
      try {
        const supabase = getSupabase();
        if (supabase) {
          await supabase.from('ordens_producao').insert([{
            id: novaOp.id,
            empresa_id: novaOp.empresaId,
            numero_op: novaOp.numeroOp,
            pedido_id: novaOp.pedidoId || null,
            cliente_id: novaOp.clienteId || null,
            cliente_nome: novaOp.clienteNome || null,
            produto_id: novaOp.produtoId,
            produto_nome: novaOp.produtoNome,
            quantidade_planejada: novaOp.quantidadePlanejada,
            quantidade_produzida: 0,
            unidade_medida: novaOp.unidadeMedida,
            data_previsao_entrega: novaOp.dataPrevisaoEntrega || null,
            status: novaOp.status,
            tipo_origem: novaOp.tipoOrigem,
            responsavel_nome: novaOp.responsavelNome || null,
            created_by_user_id: novaOp.createdByUserId || null,
            observacoes: novaOp.observacoes || '',
            criado_em: novaOp.criadoEm,
          }]);
          if (insumosOp.length > 0) {
            await supabase.from('ordens_producao_insumos').insert(insumosOp.map((ins) => ({
              id: ins.id,
              empresa_id: novaOp.empresaId,
              ordem_producao_id: ins.ordemProducaoId,
              insumo_id: ins.insumoId,
              insumo_nome: ins.insumoNome,
              quantidade_necessaria: ins.quantidadeNecessaria,
              quantidade_utilizada: 0,
              unidade_medida: ins.unidadeMedida,
              baixado: false,
            })));
          }
        }
      } catch (e: any) {
        console.warn('[Supabase OP Auto Insert] Erro:', e?.message || e);
      }
    }
  }
  return opsCriadas;
}

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

// Hardening de Segurança Perimétrica: Helmet (Security Headers)
app.use(
  helmet({
    contentSecurityPolicy: false, // Mantém compatibilidade com Leaflet tiles e Google Maps
    crossOriginEmbedderPolicy: false,
  })
);

// Rota silenciosa para favicon.ico (evita 404 no console do navegador)
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Limite estendido de 20MB exclusivamente para rotas de OCR de documentos / imagens
app.use('/api/ocr', express.json({ limit: '20mb' }));
app.use('/api/ocr', express.urlencoded({ limit: '20mb', extended: true }));

// Limite estendido de 10MB para upload de logotipo da empresa
app.use('/api/superadmin/empresas/logo', express.json({ limit: '10mb' }));
app.use('/api/superadmin/empresas/logo', express.urlencoded({ limit: '10mb', extended: true }));

// Limite geral restritivo de 1MB para todas as demais rotas (proteção contra DoS e Payload Bombing)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));

// Rate Limiters para proteção contra ataques de força bruta e esgotamento de cota
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 30, // máximo 30 tentativas por IP
  message: { error: 'Muitas tentativas de autenticação. Tente novamente em 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { forwardedHeader: false },
});
app.use('/api/auth/login', authLimiter);
app.use('/api/usuarios/login-pin', authLimiter);

const ocrLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: 'Limite de requisições de OCR excedido. Tente novamente mais tarde.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { forwardedHeader: false },
});
app.use('/api/ocr', ocrLimiter);

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minuto
  max: 300, // 300 requisições por minuto por IP
  message: { error: 'Muitas requisições. Aguarde um instante.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { forwardedHeader: false },
});
app.use('/api', apiLimiter);

// Hidratação serverless / cold-start do Supabase antes de qualquer rota /api
app.use('/api', async (req, _res, next) => {
  const pathNorm = (req.path || '').replace(/\/+$/, '') || '/';
  if (pathNorm === '/health' || pathNorm === '/modulos/catalogo') {
    return next();
  }
  try {
    await ensureInitialSync();
  } catch (err) {
    // Fallback em memória caso Supabase esteja indisponível
  }
  next();
});

// Middleware Global de Autenticação JWT e Isolamento Multi-Tenant
app.use('/api', authMiddleware);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// --------------------------------------------------------------------------
// API ROUTES
// --------------------------------------------------------------------------

// OCR Document Parsing Endpoints (Gemini AI Vision)
app.post('/api/ocr/veiculo', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
  try {
    const aiClient = getGeminiClient();
    if (!aiClient) {
      return res.status(503).json({
        error: 'Serviço OCR indisponível: variável GEMINI_API_KEY não configurada no servidor.',
      });
    }
    const { imageBase64, mimeType } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'Nenhum documento/imagem fornecido' });
    }

    let cleanBase64 = imageBase64;
    let detectedMime = mimeType || 'image/jpeg';

    if (imageBase64.includes(';base64,')) {
      const parts = imageBase64.split(';base64,');
      detectedMime = parts[0].replace('data:', '');
      cleanBase64 = parts[1];
    }

    const imagePart = {
      inlineData: {
        data: cleanBase64,
        mimeType: detectedMime,
      },
    };

    const prompt = `Você é um especialista em OCR e leitura inteligente de documentos veiculares brasileiros (CRLV - Certificado de Registro e Licenciamento de Veículo / Documento do Veículo).
Analise o documento fornecido e extraia com precisão os dados para preenchimento do cadastro do veículo.
Retorne um objeto JSON com os seguintes campos:
- placa: string (placa do veículo em letras maiúsculas sem traço, ex: ABC1D23 ou ABC1234)
- modelo: string (marca e modelo completo do veículo, ex: HONDA CG 160 FAN, FIAT FIORINO 1.4)
- tipo: string (deve ser um destes exatos valores em maiúsculas: 'MOTO', 'CARRO', 'TRICICLO', 'CAMINHAO' ou 'OUTRO')
- ano: number ou null (ano de fabricação ou modelo, ex: 2022)
- cor: string ou null (cor do veículo, ex: PRETA, BRANCA, PRATA)
- renavam: string ou null (número do RENAVAM se presente)
- chassi: string ou null (número do chassi se presente)
- observacoes: string ou null (informações complementares se houver)

Se algum campo não for identificado com clareza no documento, retorne null para ele.`;

    const response = await aiClient.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [imagePart, { text: prompt }] },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            placa: { type: Type.STRING },
            modelo: { type: Type.STRING },
            tipo: { type: Type.STRING },
            ano: { type: Type.NUMBER },
            cor: { type: Type.STRING },
            renavam: { type: Type.STRING },
            chassi: { type: Type.STRING },
            observacoes: { type: Type.STRING },
          },
        },
      },
    });

    const text = response.text || '{}';
    const dadosExtraidos = JSON.parse(text);

    return res.json({
      success: true,
      dados: dadosExtraidos,
    });
  } catch (error: any) {
    console.error('Erro na extração OCR do documento do veículo:', error);
    return res.status(500).json({
      error: 'Falha ao analisar o documento do veículo com IA',
      message: error.message || String(error),
    });
  }
});

app.post('/api/ocr/colaborador', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
  try {
    const aiClient = getGeminiClient();
    if (!aiClient) {
      return res.status(503).json({
        error: 'Serviço OCR indisponível: variável GEMINI_API_KEY não configurada no servidor.',
      });
    }
    const { imageBase64, mimeType } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'Nenhum documento/imagem fornecido' });
    }

    let cleanBase64 = imageBase64;
    let detectedMime = mimeType || 'image/jpeg';

    if (imageBase64.includes(';base64,')) {
      const parts = imageBase64.split(';base64,');
      detectedMime = parts[0].replace('data:', '');
      cleanBase64 = parts[1];
    }

    const imagePart = {
      inlineData: {
        data: cleanBase64,
        mimeType: detectedMime,
      },
    };

    const prompt = `Você é um especialista em OCR e extração inteligente de documentos pessoais brasileiros (CNH - Carteira Nacional de Habilitação, RG ou CPF).
Analise o documento fornecido e extraia com precisão os dados para o cadastro do colaborador / entregador.
Retorne um objeto JSON com os seguintes campos:
- nome: string (nome completo da pessoa)
- cpf: string ou null (número do CPF no formato 000.000.000-00)
- rg: string ou null (número do RG)
- cnh: string ou null (número do registro da CNH)
- categoriaCnh: string ou null (categoria da CNH em maiúsculas ex: 'A', 'B', 'AB', 'C', 'D')
- validadeCnh: string ou null (data de validade da CNH no formato AAAA-MM-DD)
- dataNascimento: string ou null (data de nascimento no formato AAAA-MM-DD)
- telefone: string ou null (caso haja telefone de contato)
- cargoSugerido: string ou null (sugestão de cargo ex: 'Entregador de Rota' se CNH for A ou AB, 'Motorista' se CNH for C ou D, ou 'Atendente')

Se algum campo não for identificado no documento, retorne null para ele.`;

    const response = await aiClient.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [imagePart, { text: prompt }] },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            nome: { type: Type.STRING },
            cpf: { type: Type.STRING },
            rg: { type: Type.STRING },
            cnh: { type: Type.STRING },
            categoriaCnh: { type: Type.STRING },
            validadeCnh: { type: Type.STRING },
            dataNascimento: { type: Type.STRING },
            telefone: { type: Type.STRING },
            cargoSugerido: { type: Type.STRING },
          },
        },
      },
    });

    const text = response.text || '{}';
    const dadosExtraidos = JSON.parse(text);

    return res.json({
      success: true,
      dados: dadosExtraidos,
    });
  } catch (error: any) {
    console.error('Erro na extração OCR do documento do colaborador:', error);
    return res.status(500).json({
      error: 'Falha ao analisar o documento do colaborador com IA',
      message: error.message || String(error),
    });
  }
});

  // 1. Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', serverTime: new Date().toISOString() });
  });

  // 1.0 Catálogo de Módulos e Contexto da Sessão (Entitlements)
  app.get('/api/modulos/catalogo', (_req, res) => {
    res.json({
      valorBaseCore: VALOR_BASE_CORE,
      modulos: CATALOGO_MODULOS,
      planosPresets: PLANOS_PRESETS,
    });
  });

  app.get('/api/me/context', async (req: any, res) => {
    const empId = getTargetEmpresaId(req);
    let emp: Empresa | null = null;
    if (empId) {
      emp = empresas.find((e) => e.id === empId) || null;
      if (!emp) {
        await getFreshEmpresas();
        emp = empresas.find((e) => e.id === empId) || null;
      }
      await getFreshUsuarios();
      await Promise.all([getFreshRoles(), getFreshUserRoleAssignments(), getFreshPedidos()]);
    }
    res.json({
      usuario: req.user ? enrichUsuarioWithRoles(sanitizeUsuario(req.user)) : null,
      empresa: emp,
      activeRoles: req.user ? getUserActiveRoles(req.user.id, empId || req.user.empresaId || undefined) : [],
      activeAssignments: req.user ? getUserActiveAssignments(req.user.id, empId || req.user.empresaId || undefined) : [],
      modulosAtivos: resolverModulosAtivosEmpresa(emp),
      quotas: emp ? calcularQuotasEmpresa(emp) : null,
      trialsAtivos: obterTrialsAtivosEmpresa(emp),
      isSuperAdmin: Boolean(req.isSuperAdmin),
    });
  });

  app.put('/api/empresas/:id/modulos', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode alterar módulos contratados.' });
    }
    const { id } = req.params;
    const emp = empresas.find((e) => e.id === id);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada' });

    const { modulosAtivos, valorMensalidade } = req.body || {};
    if (!Array.isArray(modulosAtivos)) {
      return res.status(400).json({ error: 'modulosAtivos deve ser um array de códigos de módulo.' });
    }

    emp.modulosAtivos = normalizarModulosComDependencias(modulosAtivos);
    if (valorMensalidade !== undefined && Number.isFinite(Number(valorMensalidade))) {
      emp.valorMensalidade = Number(valorMensalidade);
    }
    emp.ultimoAcesso = new Date().toISOString();

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('empresas')
          .update({
            modulos_ativos: emp.modulosAtivos,
            valor_mensalidade: emp.valorMensalidade,
            ultimo_acesso: emp.ultimoAcesso,
          })
          .eq('id', emp.id);
        await sincronizarEmpresaModulosSupabase(emp.id, emp.modulosAtivos, 'ADDON', emp);
      }
    } catch (err: any) {
      console.warn('[Supabase Modulos] Erro ao atualizar modulos da empresa:', err?.message || err);
    }

    res.json({
      sucesso: true,
      empresa: emp,
      modulosAtivos: resolverModulosAtivosEmpresa(emp),
    });
  });

  // 1.0.1 Comercialização & Self-Service (Meu Plano, Trials, Upgrades, Auditoria de Quotas e Webhook)
  app.get('/api/meu-plano/resumo', async (req: any, res) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && req.user?.perfil !== 'GERENTE') {
      return res.status(403).json({ error: 'Apenas administradores ou gerentes podem visualizar os detalhes do plano.' });
    }
    const empId = getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa não identificada no contexto da sessão.' });

    const emps = await getFreshEmpresas();
    const emp = emps.find((e) => e.id === empId);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada.' });

    await getFreshUsuarios();
    await getFreshPedidos();
    await carregarComercializacaoSupabase();

    const agoraMs = Date.now();
    const quotas = calcularQuotasEmpresa(emp);
    const contratados = new Set(obterModulosContratadosPermanentes(emp));
    const trialsAtivos = obterTrialsAtivosEmpresa(emp, agoraMs);
    const trialsExpirados = new Set(obterTrialsExpiradosEmpresa(emp, agoraMs));
    const trialsAtivosMap = new Map(trialsAtivos.map((t) => [t.moduloCodigo, t]));
    const ativosTotais = resolverModulosAtivosEmpresa(emp, agoraMs);
    const trialsHist = emp.configuracoes?.modulosTrials || {};

    const modulos = CATALOGO_MODULOS.map((m) => {
      const trialAtivo = trialsAtivosMap.get(m.codigo);
      const jaUsouTrial = Boolean(trialsHist[m.codigo]);
      const status = m.obrigatorio
        ? 'INCLUSO_CORE'
        : contratados.has(m.codigo)
        ? 'CONTRATADO'
        : trialAtivo
        ? 'TRIAL'
        : trialsExpirados.has(m.codigo)
        ? 'EXPIRADO'
        : 'DISPONIVEL';

      return {
        ...m,
        status,
        ativoAgora: ativosTotais.includes(m.codigo),
        validoAte: trialAtivo?.validoAte || null,
        diasRestantes: trialAtivo?.diasRestantes ?? null,
        podeIniciarTrial: !m.obrigatorio && !contratados.has(m.codigo) && !jaUsouTrial,
        jaUsouTrial,
      };
    });

    res.json({
      empresa: emp,
      quotas,
      valorBaseCore: VALOR_BASE_CORE,
      valorSugeridoAtual: calcularValorSugeridoModulos(Array.from(contratados)),
      valorSugeridoComTrials: calcularValorSugeridoModulos(ativosTotais),
      modulos,
      trialsAtivos,
      solicitacoes: solicitacoesUpgrade.filter((s) => s.empresaId === emp.id),
      eventosRecentes: billingEventos.filter((e) => e.empresaId === emp.id).slice(0, 15),
    });
  });

  app.post('/api/meu-plano/iniciar-trial', async (req: any, res) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN') {
      return res.status(403).json({ error: 'Apenas o administrador da empresa pode ativar testes gratuitos de módulos.' });
    }
    const empId = getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa não identificada.' });

    const emps = await getFreshEmpresas();
    const emp = emps.find((e) => e.id === empId);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada.' });

    const moduloCodigo = String(req.body?.moduloCodigo || '') as ModuloSistema;
    const moduloInfo = obterModuloCatalogo(moduloCodigo);
    if (!moduloInfo) {
      return res.status(400).json({ error: 'Módulo informado não encontrado no catálogo.' });
    }
    if (moduloInfo.obrigatorio) {
      return res.status(400).json({ error: 'Este módulo já faz parte do núcleo obrigatório (Core).' });
    }

    const contratados = obterModulosContratadosPermanentes(emp);
    if (contratados.includes(moduloCodigo)) {
      return res.status(409).json({ error: `O módulo "${moduloInfo.nomeCurto}" já está contratado permanentemente.` });
    }

    const cfgAtual = emp.configuracoes || {};
    const trialsHist = { ...(cfgAtual.modulosTrials || {}) };
    if (trialsHist[moduloCodigo] && !req.isSuperAdmin) {
      return res.status(409).json({
        error: `Esta empresa já utilizou o período de teste gratuito para "${moduloInfo.nomeCurto}". Solicite a contratação definitiva.`,
      });
    }

    const agora = new Date();
    const validoAte = new Date(agora.getTime() + DIAS_TRIAL_PADRAO * 86400000).toISOString();
    trialsHist[moduloCodigo] = {
      iniciadoEm: agora.toISOString(),
      validoAte,
    };

    emp.configuracoes = {
      ...cfgAtual,
      modulosTrials: trialsHist,
    };
    emp.ultimoAcesso = agora.toISOString();

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('empresas')
          .update({
            configuracoes: emp.configuracoes,
            ultimo_acesso: emp.ultimoAcesso,
          })
          .eq('id', emp.id);
        await sincronizarEmpresaModulosSupabase(emp.id, contratados, 'PLANO', emp);
      }
    } catch (err: any) {
      console.warn('[Trial] Erro ao persistir trial no Supabase:', err?.message || err);
    }

    await registrarBillingEvento({
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia,
      provedor: 'SELF_SERVICE',
      tipoEvento: 'TRIAL_INICIADO',
      status: 'PROCESSADO',
      resumo: `Trial de ${DIAS_TRIAL_PADRAO} dias ativado para ${moduloInfo.nomeCurto} por ${req.user?.nome || 'Admin'}.`,
      payload: { moduloCodigo, validoAte },
    });

    res.status(201).json({
      sucesso: true,
      moduloCodigo,
      validoAte,
      diasRestantes: DIAS_TRIAL_PADRAO,
      empresa: emp,
      modulosAtivos: resolverModulosAtivosEmpresa(emp),
      trialsAtivos: obterTrialsAtivosEmpresa(emp),
    });
  });

  app.post('/api/meu-plano/solicitar-upgrade', async (req: any, res) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && req.user?.perfil !== 'GERENTE') {
      return res.status(403).json({ error: 'Apenas administradores ou gerentes podem solicitar contratação de módulos.' });
    }
    const empId = getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa não identificada.' });

    const emps = await getFreshEmpresas();
    const emp = emps.find((e) => e.id === empId);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada.' });

    const { modulosDesejados, planoDesejado, observacao, contatoWhatsApp } = req.body || {};
    const contratados = obterModulosContratadosPermanentes(emp);
    const listaBase: string[] = Array.isArray(modulosDesejados) && modulosDesejados.length > 0
      ? modulosDesejados
      : planoDesejado && PLANOS_PRESETS[planoDesejado as PlanoEmpresa]
      ? PLANOS_PRESETS[planoDesejado as PlanoEmpresa].modulos
      : contratados;

    const modulosNormalizados = normalizarModulosComDependencias(listaBase);
    const valorEstimado =
      planoDesejado && PLANOS_PRESETS[planoDesejado as PlanoEmpresa] && (!Array.isArray(modulosDesejados) || modulosDesejados.length === 0)
        ? PLANOS_PRESETS[planoDesejado as PlanoEmpresa].valorMensalidade
        : calcularValorSugeridoModulos(modulosNormalizados);

    const sol: SolicitacaoUpgrade = {
      id: `upg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia || emp.razaoSocial,
      usuarioSolicitanteId: req.user?.id,
      usuarioSolicitanteNome: req.user?.nome,
      planoAtual: emp.plano,
      planoDesejado: planoDesejado || undefined,
      modulosAtuais: contratados,
      modulosDesejados: modulosNormalizados,
      valorAtual: Number(emp.valorMensalidade || 0),
      valorEstimado,
      observacao: observacao ? String(observacao).slice(0, 500) : undefined,
      contatoWhatsApp: contatoWhatsApp ? String(contatoWhatsApp).slice(0, 40) : emp.telefone,
      status: 'PENDENTE',
      criadoEm: new Date().toISOString(),
    };

    solicitacoesUpgrade = [sol, ...solicitacoesUpgrade];
    await persistirSolicitacaoUpgradeSupabase(sol);
    await registrarBillingEvento({
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia,
      provedor: 'SELF_SERVICE',
      tipoEvento: 'UPGRADE_SOLICITADO',
      status: 'PROCESSADO',
      resumo: `Solicitação de upgrade (${modulosNormalizados.length} módulos, R$ ${valorEstimado.toFixed(2)}/mês) enviada por ${req.user?.nome || 'Admin'}.`,
      payload: { solicitacaoId: sol.id, modulosDesejados: modulosNormalizados, planoDesejado },
    });

    res.status(201).json({ sucesso: true, solicitacao: sol });
  });

  app.get('/api/superadmin/solicitacoes-upgrade', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode consultar a fila de upgrades.' });
    }
    await carregarComercializacaoSupabase();
    res.json(solicitacoesUpgrade);
  });

  app.post('/api/superadmin/solicitacoes-upgrade/:id/aprovar', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode aprovar solicitações de upgrade.' });
    }
    await carregarComercializacaoSupabase();
    const sol = solicitacoesUpgrade.find((s) => s.id === req.params.id);
    if (!sol) return res.status(404).json({ error: 'Solicitação de upgrade não encontrada.' });
    if (sol.status !== 'PENDENTE') {
      return res.status(409).json({ error: `Esta solicitação já foi ${sol.status.toLowerCase()}.` });
    }

    const emps = await getFreshEmpresas();
    const emp = emps.find((e) => e.id === sol.empresaId);
    if (!emp) return res.status(404).json({ error: 'Empresa da solicitação não encontrada.' });

    const { valorMensalidade, motivoDecisao } = req.body || {};
    const novosModulos = normalizarModulosComDependencias(sol.modulosDesejados);
    emp.modulosAtivos = novosModulos;
    if (sol.planoDesejado && PLANOS_PRESETS[sol.planoDesejado]) {
      emp.plano = sol.planoDesejado;
      emp.limiteUsuarios = Math.max(emp.limiteUsuarios, PLANOS_PRESETS[sol.planoDesejado].limiteUsuarios);
      emp.limitePedidosMes = Math.max(emp.limitePedidosMes, PLANOS_PRESETS[sol.planoDesejado].limitePedidosMes);
    }
    if (valorMensalidade !== undefined && Number.isFinite(Number(valorMensalidade))) {
      emp.valorMensalidade = Number(valorMensalidade);
    } else if (sol.valorEstimado > 0) {
      emp.valorMensalidade = sol.valorEstimado;
    }

    const agoraIso = new Date().toISOString();
    emp.ultimoAcesso = agoraIso;
    if (emp.configuracoes?.modulosTrials) {
      const nextTrials = { ...emp.configuracoes.modulosTrials };
      for (const cod of novosModulos) {
        if (nextTrials[cod] && !nextTrials[cod]!.convertidoEm) {
          nextTrials[cod] = { ...nextTrials[cod]!, convertidoEm: agoraIso };
        }
      }
      emp.configuracoes = { ...emp.configuracoes, modulosTrials: nextTrials };
    }

    sol.status = 'APROVADA';
    sol.motivoDecisao = motivoDecisao ? String(motivoDecisao) : 'Aprovado pelo Super Admin';
    sol.decididoEm = agoraIso;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('empresas')
          .update({
            plano: emp.plano,
            limite_usuarios: emp.limiteUsuarios,
            limite_pedidos_mes: emp.limitePedidosMes,
            modulos_ativos: emp.modulosAtivos,
            valor_mensalidade: emp.valorMensalidade,
            configuracoes: emp.configuracoes,
            ultimo_acesso: emp.ultimoAcesso,
          })
          .eq('id', emp.id);
        await sincronizarEmpresaModulosSupabase(emp.id, emp.modulosAtivos, 'ADDON', emp);
      }
    } catch (err: any) {
      console.warn('[Upgrade Aprovar] Erro ao atualizar empresa no Supabase:', err?.message || err);
    }

    await persistirSolicitacaoUpgradeSupabase(sol);
    await registrarBillingEvento({
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia,
      provedor: 'SUPERADMIN',
      tipoEvento: 'UPGRADE_APROVADO',
      status: 'PROCESSADO',
      resumo: `Upgrade aprovado para ${emp.nomeFantasia}: ${emp.modulosAtivos.length} módulos ativos (R$ ${emp.valorMensalidade.toFixed(2)}/mês).`,
      payload: { solicitacaoId: sol.id, modulosAtivos: emp.modulosAtivos, valorMensalidade: emp.valorMensalidade },
    });

    res.json({ sucesso: true, solicitacao: sol, empresa: emp });
  });

  app.post('/api/superadmin/solicitacoes-upgrade/:id/recusar', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode recusar solicitações de upgrade.' });
    }
    await carregarComercializacaoSupabase();
    const sol = solicitacoesUpgrade.find((s) => s.id === req.params.id);
    if (!sol) return res.status(404).json({ error: 'Solicitação de upgrade não encontrada.' });
    if (sol.status !== 'PENDENTE') {
      return res.status(409).json({ error: `Esta solicitação já foi ${sol.status.toLowerCase()}.` });
    }

    sol.status = 'RECUSADA';
    sol.motivoDecisao = req.body?.motivoDecisao ? String(req.body.motivoDecisao) : 'Recusado pelo Super Admin';
    sol.decididoEm = new Date().toISOString();
    await persistirSolicitacaoUpgradeSupabase(sol);

    res.json({ sucesso: true, solicitacao: sol });
  });

  app.get('/api/superadmin/billing-eventos', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode consultar os eventos de cobrança.' });
    }
    await carregarComercializacaoSupabase();
    res.json({
      webhookConfigurado: Boolean((process.env.BILLING_WEBHOOK_SECRET || '').trim()),
      eventos: billingEventos,
    });
  });

  app.post('/api/billing/webhook', async (req: express.Request, res: express.Response) => {
    const auth = validarAssinaturaBillingWebhook(req);
    if ('error' in auth) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const body = req.body || {};
    const provedor = String(body.provedor || (body.event && body.payment ? 'ASAAS' : 'WEBHOOK')).toUpperCase();
    const tipoEvento = String(body.tipoEvento || body.event || body.type || '').trim();
    const eventId = body.eventId ? String(body.eventId) : body.id ? String(body.id) : undefined;
    const empresaId = body.empresaId || body.payment?.externalReference || body.customerExternalReference;
    const cnpjLimpo = body.cnpj ? String(body.cnpj).replace(/\D/g, '') : '';

    if (!tipoEvento) {
      return res.status(400).json({ error: 'Campo tipoEvento/event obrigatório.' });
    }

    if (eventId && billingEventos.some((e) => e.eventId === eventId)) {
      return res.status(200).json({ sucesso: true, idempotente: true, mensagem: 'Evento já processado anteriormente.' });
    }

    const emps = await getFreshEmpresas();
    const emp = emps.find(
      (e) => (empresaId && e.id === String(empresaId)) || (cnpjLimpo && e.cnpj.replace(/\D/g, '') === cnpjLimpo)
    );

    if (!emp) {
      await registrarBillingEvento({
        eventId,
        provedor,
        tipoEvento,
        status: 'IGNORADO',
        resumo: `Empresa não encontrada para o webhook (${empresaId || cnpjLimpo || 'sem referência'}).`,
        payload: body,
      });
      return res.status(404).json({ error: 'Empresa não encontrada para referência informada.' });
    }

    const modulosPayload: ModuloSistema[] = Array.isArray(body.modulos)
      ? body.modulos
      : Array.isArray(body.modulosAtivos)
      ? body.modulosAtivos
      : [];
    const agoraIso = new Date().toISOString();
    let resumoAcao = `Evento ${tipoEvento} aplicado em ${emp.nomeFantasia}.`;

    const tipoNorm = tipoEvento.toUpperCase();
    if (tipoNorm === 'PAYMENT_CONFIRMED' || tipoNorm === 'PAYMENT_RECEIVED' || tipoNorm === 'INVOICE.PAID') {
      emp.status = 'ATIVO';
      if (modulosPayload.length > 0) {
        const atuais = obterModulosContratadosPermanentes(emp);
        emp.modulosAtivos = normalizarModulosComDependencias([...atuais, ...modulosPayload]);
      }
      resumoAcao = `Pagamento confirmado: empresa ${emp.nomeFantasia} reativada/mantida ATIVA.`;
    } else if (
      tipoNorm === 'PAYMENT_OVERDUE' ||
      tipoNorm === 'SUBSCRIPTION_SUSPENDED' ||
      tipoNorm === 'INVOICE.PAYMENT_FAILED'
    ) {
      emp.status = 'BLOQUEADO';
      resumoAcao = `Inadimplência/suspensão (${tipoEvento}): empresa ${emp.nomeFantasia} bloqueada automaticamente.`;
    } else if (tipoNorm === 'ADDON_ACTIVATED' || tipoNorm === 'MODULE_ACTIVATED') {
      const atuais = obterModulosContratadosPermanentes(emp);
      emp.modulosAtivos = normalizarModulosComDependencias([...atuais, ...modulosPayload]);
      if (body.valorMensalidade !== undefined && Number.isFinite(Number(body.valorMensalidade))) {
        emp.valorMensalidade = Number(body.valorMensalidade);
      }
      resumoAcao = `Add-on ativado em ${emp.nomeFantasia}: ${emp.modulosAtivos.length} módulos ativos.`;
    } else if (tipoNorm === 'ADDON_CANCELLED' || tipoNorm === 'MODULE_REMOVED') {
      let atuais = obterModulosContratadosPermanentes(emp);
      for (const m of modulosPayload) {
        atuais = removerModuloComDependentes(atuais, m);
      }
      emp.modulosAtivos = atuais;
      if (body.valorMensalidade !== undefined && Number.isFinite(Number(body.valorMensalidade))) {
        emp.valorMensalidade = Number(body.valorMensalidade);
      }
      resumoAcao = `Add-on removido de ${emp.nomeFantasia}: ${emp.modulosAtivos.length} módulos ativos.`;
    } else if (tipoNorm === 'PLAN_UPDATED') {
      const novoPlano = String(body.plano || '').toUpperCase() as PlanoEmpresa;
      if (PLANOS_PRESETS[novoPlano]) {
        emp.plano = novoPlano;
        emp.limiteUsuarios = Number(body.limiteUsuarios) || PLANOS_PRESETS[novoPlano].limiteUsuarios;
        emp.limitePedidosMes = Number(body.limitePedidosMes) || PLANOS_PRESETS[novoPlano].limitePedidosMes;
        emp.valorMensalidade =
          body.valorMensalidade !== undefined
            ? Number(body.valorMensalidade)
            : PLANOS_PRESETS[novoPlano].valorMensalidade;
        emp.modulosAtivos =
          modulosPayload.length > 0
            ? normalizarModulosComDependencias(modulosPayload)
            : [...PLANOS_PRESETS[novoPlano].modulos];
      }
      resumoAcao = `Plano atualizado via webhook para ${emp.plano} em ${emp.nomeFantasia}.`;
    } else {
      await registrarBillingEvento({
        eventId,
        empresaId: emp.id,
        empresaNome: emp.nomeFantasia,
        provedor,
        tipoEvento,
        status: 'IGNORADO',
        resumo: `Tipo de evento não mapeado (${tipoEvento}) registrado para auditoria.`,
        payload: body,
      });
      return res.status(200).json({ sucesso: true, ignorado: true, mensagem: 'Tipo de evento registrado sem alterações.' });
    }

    emp.ultimoAcesso = agoraIso;
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('empresas')
          .update({
            status: emp.status,
            plano: emp.plano,
            limite_usuarios: emp.limiteUsuarios,
            limite_pedidos_mes: emp.limitePedidosMes,
            valor_mensalidade: emp.valorMensalidade,
            modulos_ativos: emp.modulosAtivos,
            ultimo_acesso: emp.ultimoAcesso,
          })
          .eq('id', emp.id);
        await sincronizarEmpresaModulosSupabase(emp.id, obterModulosContratadosPermanentes(emp), 'ADDON', emp);
      }
    } catch (err: any) {
      console.warn('[Billing Webhook] Erro ao persistir no Supabase:', err?.message || err);
    }

    await registrarBillingEvento({
      eventId,
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia,
      provedor,
      tipoEvento,
      status: 'PROCESSADO',
      resumo: resumoAcao,
      payload: body,
    });

    res.json({
      sucesso: true,
      empresaId: emp.id,
      status: emp.status,
      plano: emp.plano,
      modulosAtivos: resolverModulosAtivosEmpresa(emp),
    });
  });

  const sanitizarEmpresaParaNaoAdmin = (emp: any) => {
    if (!emp) return emp;
    const {
      webhookWhatsappToken,
      gatewayCustomerId,
      permissoesCustomPerfil,
      ...rest
    } = emp;
    return rest;
  };

  // 1.1 Multi-Tenant Empresas (Super Admin)
  app.get('/api/empresas', async (req: any, res) => {
    const emps = await getFreshEmpresas();
    if (req.isSuperAdmin) {
      return res.json(emps);
    }
    const ownEmpId = req.empresaId;
    const filtered = ownEmpId ? emps.filter((e) => e.id === ownEmpId) : [];
    const isAdmin = req.user?.perfil === 'ADMIN';
    res.json(isAdmin ? filtered : filtered.map(sanitizarEmpresaParaNaoAdmin));
  });

  app.get('/api/empresas/:id', async (req: any, res) => {
    const { id } = req.params;
    if (!req.isSuperAdmin && req.empresaId !== id) {
      return res.status(403).json({ error: 'Acesso negado: você só pode consultar os dados da sua empresa.' });
    }
    const emps = await getFreshEmpresas();
    const emp = emps.find((e) => e.id === id);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada' });
    const isAdmin = req.isSuperAdmin || req.user?.perfil === 'ADMIN';
    res.json(isAdmin ? emp : sanitizarEmpresaParaNaoAdmin(emp));
  });

  app.post('/api/empresas', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode cadastrar novas empresas.' });
    }
    const dados = req.body;
    if (!dados.nomeFantasia || !dados.cnpj) {
      return res.status(400).json({ error: 'Nome fantasia e CNPJ são obrigatórios' });
    }

    await getFreshUsuarios();

    // 1. Criação Automática do Usuário Administrador (Master) da Empresa (Supabase Auth Ready)
    const adminData = dados.adminInicial || {};
    const empresaId = dados.id || `emp_${Date.now()}`;
    const cleanFantasia = String(dados.nomeFantasia).toLowerCase().replace(/[^a-z0-9]/g, '');
    let adminEmail = (adminData.email || adminData.login || dados.email || '').trim().toLowerCase();
    if (!adminEmail || !adminEmail.includes('@')) {
      adminEmail = `admin@${cleanFantasia || empresaId}.com.br`;
    }
    const adminLogin = adminEmail;

    const loginDuplicado = usuarios.find(
      (u) =>
        (u.login && u.login.toLowerCase().trim() === adminLogin) ||
        (u.email && u.email.toLowerCase().trim() === adminEmail)
    );
    if (loginDuplicado) {
      return res.status(400).json({
        error: `Já existe um usuário cadastrado com o login/e-mail "${adminEmail}". Informe outro e-mail na aba Acesso Master.`,
      });
    }

    const planoEscolhido = (dados.plano || 'PRO') as PlanoEmpresa;
    const modulosResolvidos = Array.isArray(dados.modulosAtivos)
      ? normalizarModulosComDependencias(dados.modulosAtivos)
      : [...(PLANOS_PRESETS[planoEscolhido]?.modulos || PLANOS_PRESETS.PRO.modulos)];

    const novaEmpresa: Empresa = {
      id: empresaId,
      razaoSocial: dados.razaoSocial || dados.nomeFantasia,
      nomeFantasia: dados.nomeFantasia,
      cnpj: dados.cnpj,
      telefone: dados.telefone || '',
      email: dados.email || '',
      cep: dados.cep || '',
      cidade: dados.cidade || 'São Paulo',
      estado: dados.estado || 'SP',
      endereco: dados.endereco || '',
      numero: dados.numero || '',
      bairro: dados.bairro || '',
      complemento: dados.complemento || '',
      plano: planoEscolhido,
      status: dados.status || 'ATIVO',
      limiteUsuarios: Number(dados.limiteUsuarios) || PLANOS_PRESETS[planoEscolhido]?.limiteUsuarios || 10,
      limitePedidosMes: Number(dados.limitePedidosMes) || PLANOS_PRESETS[planoEscolhido]?.limitePedidosMes || 5000,
      valorMensalidade: Number(dados.valorMensalidade) || PLANOS_PRESETS[planoEscolhido]?.valorMensalidade || 199.0,
      totalPedidosRealizados: 0,
      totalUsuariosAtivos: 1,
      observacoes: dados.observacoes || '',
      criadoEm: new Date().toISOString(),
      ultimoAcesso: new Date().toISOString(),
      modulosAtivos: modulosResolvidos,
      configuracoes: dados.configuracoes || {},
      slug: dados.slug ? String(dados.slug).trim().toLowerCase().replace(/[^a-z0-9-]/g, '-') : undefined,
      chavePix: dados.chavePix ? String(dados.chavePix).trim() : undefined,
      nomeRecebedorPix: dados.nomeRecebedorPix ? String(dados.nomeRecebedorPix).trim() : undefined,
      cidadePix: dados.cidadePix ? String(dados.cidadePix).trim() : undefined,
      webhookWhatsappUrl: dados.webhookWhatsappUrl ? String(dados.webhookWhatsappUrl).trim() : undefined,
      webhookWhatsappToken: dados.webhookWhatsappToken ? String(dados.webhookWhatsappToken).trim() : undefined,
      assinaturaStatus: dados.assinaturaStatus || (dados.status === 'TRIAL' ? 'TRIAL' : 'ATIVA'),
      proximoVencimento: dados.proximoVencimento || undefined,
    };

    empresas.push(novaEmpresa);

    const adminNome = adminData.nome?.trim() || `Admin ${novaEmpresa.nomeFantasia}`;
    const adminSenhaPlana = adminData.senha?.trim() || 'Admin@123';
    const adminPin = normalizarPinAcesso(
      adminData.pinAcesso,
      Math.floor(1000 + Math.random() * 9000).toString()
    );
    const adminTelefone = adminData.telefone?.trim() || dados.telefone?.trim() || '';

    const novoUsuarioAdmin: Usuario = {
      id: `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      empresaId: novaEmpresa.id,
      nome: adminNome,
      login: adminLogin,
      email: adminEmail,
      senha: hashSenha(adminSenhaPlana),
      pinAcesso: adminPin,
      telefone: adminTelefone,
      perfil: 'ADMIN',
      cargo: 'Diretor / Administrador',
      ativo: true,
      permissoes: { ...defaultPermissoes.ADMIN },
      criadoEm: new Date().toISOString(),
    };

    usuarios.push(novoUsuarioAdmin);

    // 2. Seeding condicional conforme módulos contratados pela empresa
    const bairroCentro: BairroTaxa | null = modulosResolvidos.includes('delivery_rotas')
      ? {
          id: `b_${Date.now()}_1`,
          empresaId: novaEmpresa.id,
          nome: 'Centro',
          taxaEntrega: 5.0,
          tempoMedioMin: 25,
          ativo: true,
        }
      : null;
    if (bairroCentro) {
      bairros.push(bairroCentro);
    }

    const produtosSeed: Produto[] = modulosResolvidos.includes('vasilhames')
      ? [
          {
            id: `p_${Date.now()}_gas`,
            empresaId: novaEmpresa.id,
            codigo: 'GAS-P13',
            nome: 'Gás de Cozinha P13 (GLP 13kg)',
            marca: 'Ultragaz / Nacional',
            unidadeMedida: 'UN',
            categoria: 'GAS',
            tipoVasilhame: 'P13',
            precoRecarga: 115.0,
            precoCompleto: 280.0,
            estoqueCheio: 50,
            estoqueVazio: 30,
            estoqueMinimo: 10,
            permiteVendaCasco: true,
            maisUtilizado: true,
            vendasCount: 0,
          },
          {
            id: `p_${Date.now()}_agua`,
            empresaId: novaEmpresa.id,
            codigo: 'AGUA-20L',
            nome: 'Água Mineral Galão 20L',
            marca: 'Fonte Natural',
            unidadeMedida: 'UN',
            categoria: 'AGUA',
            tipoVasilhame: 'P20L',
            precoRecarga: 15.0,
            precoCompleto: 45.0,
            estoqueCheio: 40,
            estoqueVazio: 20,
            estoqueMinimo: 8,
            permiteVendaCasco: true,
            maisUtilizado: true,
            vendasCount: 0,
          },
        ]
      : [
          {
            id: `p_${Date.now()}_starter`,
            empresaId: novaEmpresa.id,
            codigo: 'PROD-001',
            nome: 'Produto Exemplo',
            marca: 'Padrão',
            unidadeMedida: 'UN',
            categoria: 'OUTROS',
            tipoVasilhame: 'NENHUM',
            precoRecarga: 25.0,
            precoCompleto: 25.0,
            estoqueCheio: 20,
            estoqueVazio: 0,
            estoqueMinimo: 5,
            permiteVendaCasco: false,
            maisUtilizado: true,
            vendasCount: 0,
          },
        ];
    produtos.push(...produtosSeed);

    // 3. Sincronização com Supabase se configurado
    try {
      const supabase = getSupabase();
      if (supabase) {
        const empInsertPayload = {
          id: novaEmpresa.id,
          razao_social: novaEmpresa.razaoSocial,
          nome_fantasia: novaEmpresa.nomeFantasia,
          cnpj: novaEmpresa.cnpj,
          telefone: novaEmpresa.telefone,
          email: novaEmpresa.email,
          cep: novaEmpresa.cep,
          cidade: novaEmpresa.cidade,
          estado: novaEmpresa.estado,
          endereco: novaEmpresa.endereco,
          numero: novaEmpresa.numero,
          bairro: novaEmpresa.bairro,
          complemento: novaEmpresa.complemento,
          plano: novaEmpresa.plano,
          status: novaEmpresa.status,
          limite_usuarios: novaEmpresa.limiteUsuarios,
          limite_pedidos_mes: novaEmpresa.limitePedidosMes,
          valor_mensalidade: novaEmpresa.valorMensalidade,
          observacoes: novaEmpresa.observacoes,
          modulos_ativos: novaEmpresa.modulosAtivos,
          configuracoes: novaEmpresa.configuracoes,
          slug: novaEmpresa.slug || null,
          chave_pix: novaEmpresa.chavePix || null,
          nome_recebedor_pix: novaEmpresa.nomeRecebedorPix || null,
          cidade_pix: novaEmpresa.cidadePix || null,
          webhook_whatsapp_url: novaEmpresa.webhookWhatsappUrl || null,
          webhook_whatsapp_token: novaEmpresa.webhookWhatsappToken || null,
          assinatura_status: novaEmpresa.assinaturaStatus || null,
          proximo_vencimento: novaEmpresa.proximoVencimento || null,
        };
        const { error: errInsertEmp } = await supabase.from('empresas').insert([empInsertPayload]);
        if (errInsertEmp) {
          const { modulos_ativos: _omit, ...fallbackPayload } = empInsertPayload;
          await supabase.from('empresas').insert([fallbackPayload]);
        }

        await sincronizarEmpresaModulosSupabase(novaEmpresa.id, modulosResolvidos, 'PLANO');

        await supabase
          .from('usuarios')
          .insert([
            {
              id: novoUsuarioAdmin.id,
              empresa_id: novaEmpresa.id,
              nome: novoUsuarioAdmin.nome,
              login: novoUsuarioAdmin.login,
              email: novoUsuarioAdmin.email,
              senha: novoUsuarioAdmin.senha,
              pin_acesso: novoUsuarioAdmin.pinAcesso,
              telefone: novoUsuarioAdmin.telefone,
              perfil: novoUsuarioAdmin.perfil,
              cargo: novoUsuarioAdmin.cargo,
              ativo: true,
              permissoes: novoUsuarioAdmin.permissoes,
            },
          ]);

        if (bairroCentro) {
          await supabase
            .from('bairros_taxas')
            .insert([
              {
                id: bairroCentro.id,
                empresa_id: novaEmpresa.id,
                nome: bairroCentro.nome,
                taxa_entrega: bairroCentro.taxaEntrega,
                tempo_medio_min: bairroCentro.tempoMedioMin,
                ativo: true,
              },
            ]);
        }

        await supabase.from('produtos').insert(
          produtosSeed.map((prod) => ({
            id: prod.id,
            empresa_id: novaEmpresa.id,
            codigo: prod.codigo,
            nome: prod.nome,
            marca: prod.marca,
            unidade_medida: prod.unidadeMedida,
            categoria: prod.categoria,
            tipo_vasilhame: prod.tipoVasilhame,
            preco_recarga: prod.precoRecarga,
            preco_completo: prod.precoCompleto,
            estoque_cheio: prod.estoqueCheio,
            estoque_vazio: prod.estoqueVazio,
            estoque_minimo: prod.estoqueMinimo,
            permite_venda_casco: prod.permiteVendaCasco,
            mais_utilizado: true,
          }))
        );
      }
    } catch (err: any) {
      console.warn('[Supabase Sync Error]:', err?.message || err);
    }

    res.status(201).json({
      sucesso: true,
      ...novaEmpresa,
      usuarioAdmin: sanitizeUsuario(novoUsuarioAdmin),
      credenciais: {
        nome: novoUsuarioAdmin.nome,
        login: novoUsuarioAdmin.login,
        email: novoUsuarioAdmin.email,
        senha: adminSenhaPlana,
        pinAcesso: novoUsuarioAdmin.pinAcesso,
        perfil: 'ADMIN',
        cargo: novoUsuarioAdmin.cargo,
        empresaNome: novaEmpresa.nomeFantasia,
        empresaCnpj: novaEmpresa.cnpj,
        empresaId: novaEmpresa.id,
      },
    });

    syncSupabaseAuthUser(novoUsuarioAdmin.email, adminSenhaPlana, {
      nome: novoUsuarioAdmin.nome,
      empresaId: novaEmpresa.id,
      perfil: 'ADMIN',
      cargo: novoUsuarioAdmin.cargo,
    });
  });

  app.put('/api/empresas/:id', async (req: any, res) => {
    const { id } = req.params;
    if (!req.isSuperAdmin && !(req.user?.perfil === 'ADMIN' && req.empresaId === id)) {
      return res.status(403).json({ error: 'Acesso negado: apenas o Super Admin ou o Admin da empresa podem editar estes dados.' });
    }
    const emp = empresas.find((e) => e.id === id);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada' });

    const dados = req.body;
    if (dados.razaoSocial !== undefined) emp.razaoSocial = dados.razaoSocial;
    if (dados.nomeFantasia !== undefined) emp.nomeFantasia = dados.nomeFantasia;
    if (dados.cnpj !== undefined) emp.cnpj = dados.cnpj;
    if (dados.telefone !== undefined) emp.telefone = dados.telefone;
    if (dados.email !== undefined) emp.email = dados.email;
    if (dados.cep !== undefined) emp.cep = dados.cep;
    if (dados.cidade !== undefined) emp.cidade = dados.cidade;
    if (dados.estado !== undefined) emp.estado = dados.estado;
    if (dados.endereco !== undefined) emp.endereco = dados.endereco;
    if (dados.numero !== undefined) emp.numero = dados.numero;
    if (dados.bairro !== undefined) emp.bairro = dados.bairro;
    if (dados.complemento !== undefined) emp.complemento = dados.complemento;
    if (dados.slug !== undefined) emp.slug = String(dados.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (dados.chavePix !== undefined) emp.chavePix = dados.chavePix;
    if (dados.nomeRecebedorPix !== undefined) emp.nomeRecebedorPix = dados.nomeRecebedorPix;
    if (dados.cidadePix !== undefined) emp.cidadePix = dados.cidadePix;
    if (dados.webhookWhatsappUrl !== undefined) emp.webhookWhatsappUrl = dados.webhookWhatsappUrl;
    if (dados.webhookWhatsappToken !== undefined) emp.webhookWhatsappToken = dados.webhookWhatsappToken;
    if (req.isSuperAdmin) {
      if (dados.plano !== undefined) emp.plano = dados.plano;
      if (dados.status !== undefined) emp.status = dados.status;
      if (dados.limiteUsuarios !== undefined) emp.limiteUsuarios = Number(dados.limiteUsuarios);
      if (dados.limitePedidosMes !== undefined) emp.limitePedidosMes = Number(dados.limitePedidosMes);
      if (dados.valorMensalidade !== undefined) emp.valorMensalidade = Number(dados.valorMensalidade);
      if (dados.observacoes !== undefined) emp.observacoes = dados.observacoes;
      if (dados.assinaturaStatus !== undefined) emp.assinaturaStatus = dados.assinaturaStatus;
      if (dados.proximoVencimento !== undefined) emp.proximoVencimento = dados.proximoVencimento || undefined;
      if (Array.isArray(dados.modulosAtivos)) {
        emp.modulosAtivos = normalizarModulosComDependencias(dados.modulosAtivos);
      }
    }
    if (dados.configuracoes && typeof dados.configuracoes === 'object') {
      const cfg = dados.configuracoes;
      const cfgSegura = req.isSuperAdmin
        ? cfg
        : {
            ...(cfg.logoUrl !== undefined ? { logoUrl: cfg.logoUrl } : {}),
            ...(cfg.corTema !== undefined ? { corTema: cfg.corTema } : {}),
            ...(cfg.cobrarTaxaEntregaPadrao !== undefined
              ? { cobrarTaxaEntregaPadrao: Number(cfg.cobrarTaxaEntregaPadrao) }
              : {}),
            ...(cfg.percentualCashback !== undefined
              ? { percentualCashback: Math.max(0, Number(cfg.percentualCashback) || 0) }
              : {}),
            ...(cfg.diasBloqueioFiado !== undefined
              ? { diasBloqueioFiado: Math.max(0, Number(cfg.diasBloqueioFiado) || 0) }
              : {}),
            ...(cfg.minutosAntecedenciaAgenda !== undefined
              ? { minutosAntecedenciaAgenda: Math.max(0, Number(cfg.minutosAntecedenciaAgenda) || 0) }
              : {}),
            ...(cfg.bloquearDespachoAcimaCapacidade !== undefined
              ? { bloquearDespachoAcimaCapacidade: Boolean(cfg.bloquearDespachoAcimaCapacidade) }
              : {}),
            ...(cfg.bloquearVendaSemEstoque !== undefined
              ? { bloquearVendaSemEstoque: Boolean(cfg.bloquearVendaSemEstoque) }
              : {}),
            ...(cfg.exibirProdutosSemEstoque !== undefined
              ? { exibirProdutosSemEstoque: Boolean(cfg.exibirProdutosSemEstoque) }
              : {}),
            ...(cfg.promocoes !== undefined ? { promocoes: normalizarPromocoes(cfg.promocoes) } : {}),
            ...(cfg.limitesVenda !== undefined ? { limitesVenda: normalizarLimitesVenda(cfg.limitesVenda) } : {}),
            ...(Array.isArray(cfg.tabelasPreco) ? { tabelasPreco: cfg.tabelasPreco } : {}),
            ...(cfg.chavePix !== undefined ? { chavePix: cfg.chavePix } : {}),
            ...(cfg.nomeRecebedorPix !== undefined ? { nomeRecebedorPix: cfg.nomeRecebedorPix } : {}),
            ...(cfg.cidadePix !== undefined ? { cidadePix: cfg.cidadePix } : {}),
          };
      if (cfg.chavePix !== undefined) emp.chavePix = String(cfg.chavePix || '').trim() || undefined;
      if (cfg.nomeRecebedorPix !== undefined) emp.nomeRecebedorPix = String(cfg.nomeRecebedorPix || '').trim() || undefined;
      if (cfg.cidadePix !== undefined) emp.cidadePix = String(cfg.cidadePix || '').trim() || undefined;
      if (cfgSegura.promocoes !== undefined) cfgSegura.promocoes = normalizarPromocoes(cfgSegura.promocoes);
      if (cfgSegura.limitesVenda !== undefined) cfgSegura.limitesVenda = normalizarLimitesVenda(cfgSegura.limitesVenda);
      const nextConfiguracoes = { ...emp.configuracoes, ...cfgSegura };
      if (cfg.logoUrl === '' || cfg.logoUrl === null) {
        delete nextConfiguracoes.logoUrl;
      }
      emp.configuracoes = nextConfiguracoes;
    }
    emp.ultimoAcesso = new Date().toISOString();

    // Atualização opcional do Administrador Master da Empresa existente
    let usuarioAdminAtualizado: Usuario | null = null;
    let credenciaisGeradas: any = null;
    const adminData = dados.adminData || dados.adminInicial || dados.adminAtual;

    if (adminData) {
      let adminUsr =
        usuarios.find((u) => u.empresaId === emp.id && u.perfil === 'ADMIN') ||
        usuarios.find((u) => u.empresaId === emp.id && u.perfil === 'GERENTE');
      const adminNome = adminData.nome?.trim();
      const adminEmail = (adminData.email || adminData.login || '').trim().toLowerCase();
      const adminLogin = adminEmail || adminData.login?.trim().toLowerCase();
      const adminSenha = adminData.senha?.trim();
      const adminPin = adminData.pinAcesso?.trim();
      const adminTelefone = adminData.telefone?.trim();

      const targetLoginCheck = adminEmail || adminLogin;
      if (targetLoginCheck) {
        const conflito = usuarios.find(
          (u) =>
            u.id !== adminUsr?.id &&
            ((u.login && u.login.toLowerCase().trim() === targetLoginCheck) ||
              (u.email && u.email.toLowerCase().trim() === targetLoginCheck))
        );
        if (conflito) {
          return res.status(400).json({
            error: `Já existe outro usuário utilizando o login/e-mail "${targetLoginCheck}".`,
          });
        }
      }

      if (!adminUsr) {
        // Se a empresa ainda não tinha um admin cadastrado, cria um agora
        const cleanFantasia = emp.nomeFantasia.toLowerCase().replace(/[^a-z0-9]/g, '');
        const emailFinal = adminEmail || emp.email || `admin@${cleanFantasia || emp.id}.com.br`;
        const senhaInicial = adminSenha || 'Admin@123';
        adminUsr = {
          id: `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          empresaId: emp.id,
          nome: adminNome || `Admin ${emp.nomeFantasia}`,
          login: emailFinal,
          email: emailFinal,
          senha: hashSenha(senhaInicial),
          pinAcesso: normalizarPinAcesso(adminPin, '1234'),
          telefone: adminTelefone || emp.telefone || '',
          perfil: 'ADMIN',
          cargo: 'Diretor / Administrador',
          ativo: true,
          permissoes: { ...defaultPermissoes.ADMIN },
          criadoEm: new Date().toISOString(),
        };
        usuarios.push(adminUsr);
        if (adminSenha || !adminData.senha) {
          await syncSupabaseAuthUser(adminUsr.email, senhaInicial, {
            nome: adminUsr.nome,
            empresaId: emp.id,
            perfil: 'ADMIN',
          });
        }
      } else {
        if (adminNome) adminUsr.nome = adminNome;
        if (adminEmail) {
          adminUsr.email = adminEmail;
          adminUsr.login = adminEmail;
        } else if (adminLogin) {
          adminUsr.login = adminLogin;
        }
        if (adminTelefone !== undefined) adminUsr.telefone = adminTelefone;
        if (adminPin) adminUsr.pinAcesso = normalizarPinAcesso(adminPin, adminUsr.pinAcesso || '1234');
        if (adminSenha) {
          adminUsr.senha = hashSenha(adminSenha);
          await syncSupabaseAuthUser(adminUsr.email || adminUsr.login, adminSenha, {
            nome: adminUsr.nome,
            empresaId: emp.id,
            perfil: adminUsr.perfil,
          });
        }
        adminUsr.ativo = true;
      }

      usuarioAdminAtualizado = adminUsr;
      const permissoesAdmin = adminUsr.permissoes || defaultPermissoes.ADMIN;
      adminUsr.permissoes = permissoesAdmin;

      // Nunca retornar a senha armazenada/hash; apenas retorna se nova senha foi explicitamente informada
      credenciaisGeradas = {
        nome: adminUsr.nome,
        login: adminUsr.login,
        email: adminUsr.email,
        senha: adminSenha || '(Mantida anterior)',
        pinAcesso: adminUsr.pinAcesso || '1234',
        telefone: adminUsr.telefone || emp.telefone || '',
        perfil: 'ADMIN',
        cargo: adminUsr.cargo || 'Diretor / Administrador',
        empresaNome: emp.nomeFantasia,
        empresaCnpj: emp.cnpj,
        empresaId: emp.id,
      };

      // Sincroniza atualização do usuário no Supabase
      try {
        const supabase = getSupabase();
        if (supabase) {
          const { error: errUpsertUser } = await supabase
            .from('usuarios')
            .upsert([
              {
                id: adminUsr.id,
                empresa_id: emp.id,
                nome: adminUsr.nome,
                login: adminUsr.login,
                email: adminUsr.email,
                senha: adminUsr.senha,
                pin_acesso: adminUsr.pinAcesso,
                telefone: adminUsr.telefone,
                perfil: adminUsr.perfil,
                cargo: adminUsr.cargo,
                ativo: adminUsr.ativo,
                permissoes: permissoesAdmin,
              },
            ]);
          if (errUpsertUser) {
            console.error('[Supabase] Erro ao atualizar admin da empresa:', errUpsertUser);
          }
        }
      } catch (e: any) {
        console.warn('[Supabase] Erro ao atualizar admin da empresa:', e.message);
      }
    }

    // Sincroniza empresa no Supabase com resiliência
    try {
      const supabase = getSupabase();
      if (supabase) {
        const payloadCompleto: any = {
          razao_social: emp.razaoSocial,
          nome_fantasia: emp.nomeFantasia,
          cnpj: emp.cnpj,
          telefone: emp.telefone,
          email: emp.email,
          cep: emp.cep,
          cidade: emp.cidade,
          estado: emp.estado,
          endereco: emp.endereco,
          numero: emp.numero,
          bairro: emp.bairro,
          complemento: emp.complemento,
          plano: emp.plano,
          status: emp.status,
          limite_usuarios: emp.limiteUsuarios,
          limite_pedidos_mes: emp.limitePedidosMes,
          valor_mensalidade: emp.valorMensalidade,
          observacoes: emp.observacoes,
          modulos_ativos: emp.modulosAtivos ?? null,
          configuracoes: emp.configuracoes,
          slug: emp.slug || null,
          chave_pix: emp.chavePix || null,
          nome_recebedor_pix: emp.nomeRecebedorPix || null,
          cidade_pix: emp.cidadePix || null,
          webhook_whatsapp_url: emp.webhookWhatsappUrl || null,
          webhook_whatsapp_token: emp.webhookWhatsappToken || null,
          assinatura_status: emp.assinaturaStatus || null,
          proximo_vencimento: emp.proximoVencimento || null,
          ultimo_acesso: emp.ultimoAcesso,
        };

        const { error: updateError } = await supabase
          .from('empresas')
          .update(payloadCompleto)
          .eq('id', emp.id);

        if (emp.modulosAtivos) {
          await sincronizarEmpresaModulosSupabase(emp.id, emp.modulosAtivos, 'ADDON', emp);
        }

        if (updateError) {
          console.warn('[Supabase] Tentando update com campos essenciais:', updateError.message);
          // Fallback para schema anterior caso alguma coluna customizada não exista ainda
          await supabase
            .from('empresas')
            .update({
              razao_social: emp.razaoSocial,
              nome_fantasia: emp.nomeFantasia,
              cnpj: emp.cnpj,
              telefone: emp.telefone,
              email: emp.email,
              cidade: emp.cidade,
              estado: emp.estado,
              endereco: emp.endereco,
              plano: emp.plano,
              status: emp.status,
              limite_usuarios: emp.limiteUsuarios,
              limite_pedidos_mes: emp.limitePedidosMes,
              valor_mensalidade: emp.valorMensalidade,
            })
            .eq('id', emp.id);
        }
      }
    } catch (e: any) {
      console.warn('[Supabase] Erro ao sincronizar empresa:', e.message);
    }

    res.json({
      sucesso: true,
      ...emp,
      empresa: emp,
      usuarioAdmin: usuarioAdminAtualizado ? sanitizeUsuario(usuarioAdminAtualizado) : null,
      credenciais: credenciaisGeradas,
    });
  });

  // 1.2.3 Obter Administrador Master de uma Empresa Específica (Protegido para Admin / Super Admin)
  app.post('/api/superadmin/empresas/logo', requireSuperAdmin, async (req: any, res) => {
    try {
      const { dataUrl, url, empresaId } = req.body || {};
      let buffer: Buffer | null = null;
      let contentType = 'image/png';

      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|svg\+xml));base64,(.+)$/i);
        if (!match) {
          return res.status(400).json({ error: 'Formato de imagem inválido. Use PNG, JPG, WebP ou SVG.' });
        }
        contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        buffer = Buffer.from(match[2], 'base64');
      } else if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const imgRes = await fetch(url.trim(), { signal: controller.signal });
          if (imgRes.ok) {
            const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
            if (ct.startsWith('image/')) {
              contentType = ct.split(';')[0].trim();
              const arrBuf = await imgRes.arrayBuffer();
              buffer = Buffer.from(arrBuf);
            }
          }
        } catch {
          buffer = null;
        } finally {
          clearTimeout(timer);
        }
      } else {
        return res.status(400).json({ error: 'Informe um arquivo de imagem ou URL válida.' });
      }

      if (buffer && buffer.length > 5 * 1024 * 1024) {
        return res.status(400).json({ error: 'O logotipo excede o limite máximo de 5 MB.' });
      }

      const supabase = getSupabase();
      if (supabase && buffer) {
        try {
          const bucket = 'logos_empresas';
          const { data: buckets } = await supabase.storage.listBuckets();
          if (!buckets?.some((b: any) => b.name === bucket)) {
            await supabase.storage.createBucket(bucket, { public: true });
          }
          const rawExt = contentType.split('/')[1] || 'png';
          const ext = rawExt === 'svg+xml' ? 'svg' : rawExt === 'jpeg' ? 'jpg' : rawExt;
          const safeEmpId = String(empresaId || 'nova').replace(/[^a-zA-Z0-9_-]/g, '');
          const caminho = `${safeEmpId}/logo_${Date.now()}_${crypto.randomBytes(2).toString('hex')}.${ext}`;
          const { error: upErr } = await supabase.storage.from(bucket).upload(caminho, buffer, {
            contentType,
            upsert: true,
          });
          if (!upErr) {
            const { data: pub } = supabase.storage.from(bucket).getPublicUrl(caminho);
            if (pub?.publicUrl) {
              return res.json({ logoUrl: pub.publicUrl, hospedada: true });
            }
          } else {
            console.warn('[Storage Logos] Erro no upload:', upErr.message);
          }
        } catch (stErr: any) {
          console.warn('[Storage Logos] Fallback para URL original:', stErr?.message || stErr);
        }
      }

      if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
        return res.json({ logoUrl: url.trim(), hospedada: false });
      }
      if (typeof dataUrl === 'string' && buffer && buffer.length <= 450 * 1024) {
        return res.json({ logoUrl: dataUrl, hospedada: false });
      }
      return res.status(400).json({
        error: 'Não foi possível salvar o logotipo no Supabase Storage. Tente uma imagem menor (até 450 KB) ou informe uma URL direta.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao processar logotipo da empresa.' });
    }
  });

  app.get('/api/empresas/:id/admin', (req: any, res) => {
    const { id } = req.params;
    const isSuperAdmin = Boolean(req.isSuperAdmin);
    const isEmpresaAdmin = Boolean(
      req.user && req.user.empresaId === id && (req.user.perfil === 'ADMIN' || req.user.perfil === 'GERENTE')
    );

    if (!isSuperAdmin && !isEmpresaAdmin) {
      return res.status(403).json({ error: 'Acesso negado: dados confidenciais restritos ao administrador.' });
    }

    const emp = empresas.find((e) => e.id === id);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada' });

    let admin =
      usuarios.find((u) => u.empresaId === id && u.perfil === 'ADMIN') ||
      usuarios.find((u) => u.empresaId === id && u.perfil === 'GERENTE');
    if (!admin) {
      // Fallback: se ainda não existir, cria representação inicial
      admin = {
        id: `usr_${Date.now()}`,
        empresaId: emp.id,
        nome: `Administrador - ${emp.nomeFantasia}`,
        login: `admin_${emp.nomeFantasia.toLowerCase().replace(/[^a-z0-9]/g, '') || emp.id}`,
        email: emp.email || '',
        senha: hashSenha('Admin@123'),
        pinAcesso: Math.floor(1000 + Math.random() * 9000).toString(),
        telefone: emp.telefone || '',
        perfil: 'ADMIN',
        cargo: 'Diretor / Administrador',
        ativo: true,
        permissoes: { ...defaultPermissoes.ADMIN },
        criadoEm: new Date().toISOString(),
      };
      usuarios.push(admin);
    }

    res.json({
      sucesso: true,
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia,
      empresaCnpj: emp.cnpj,
      usuario: {
        id: admin.id,
        nome: admin.nome,
        login: admin.login,
        email: admin.email,
        telefone: admin.telefone || emp.telefone || '',
        pinAcesso: admin.pinAcesso ? '••••' : '',
        perfil: admin.perfil,
        cargo: admin.cargo,
        ativo: admin.ativo,
        temSenhaDefinida: Boolean(admin.senha),
      },
    });
  });

  // 1.2.4 Redefinir Acesso / Senha do Administrador de uma Empresa (Protegido)
  app.post('/api/empresas/:id/redefinir-acesso', async (req: any, res) => {
    const { id } = req.params;
    const isSuperAdmin = Boolean(req.isSuperAdmin);
    const isEmpresaAdmin = Boolean(
      req.user && req.user.empresaId === id && req.user.perfil === 'ADMIN'
    );

    if (!isSuperAdmin && !isEmpresaAdmin) {
      return res.status(403).json({ error: 'Acesso negado: apenas o Super Admin ou o Admin da empresa podem redefinir o acesso.' });
    }

    const emp = empresas.find((e) => e.id === id);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada' });

    const { nome, login, email, senha, pinAcesso, telefone } = req.body;
    let admin =
      usuarios.find((u) => u.empresaId === id && u.perfil === 'ADMIN') ||
      usuarios.find((u) => u.empresaId === id && u.perfil === 'GERENTE');

    const novaSenhaPlana = senha?.trim() || Math.random().toString(36).slice(-8) + '!';
    if (senha !== undefined && novaSenhaPlana.length < 6) {
      return res.status(400).json({ error: 'A senha deve conter pelo menos 6 caracteres.' });
    }
    const novoPin = normalizarPinAcesso(
      pinAcesso,
      Math.floor(1000 + Math.random() * 9000).toString()
    );
    const emailFinal = (email || login || emp.email || '').trim().toLowerCase();

    if (emailFinal) {
      const conflito = usuarios.find(
        (u) =>
          u.id !== admin?.id &&
          ((u.login && u.login.toLowerCase().trim() === emailFinal) ||
            (u.email && u.email.toLowerCase().trim() === emailFinal))
      );
      if (conflito) {
        return res.status(400).json({ error: `Já existe outro usuário utilizando o e-mail/login "${emailFinal}".` });
      }
    }

    if (!admin) {
      admin = {
        id: `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        empresaId: emp.id,
        nome: nome?.trim() || `Admin ${emp.nomeFantasia}`,
        login: emailFinal || `admin_${emp.nomeFantasia.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        email: emailFinal || emp.email || '',
        senha: hashSenha(novaSenhaPlana),
        pinAcesso: novoPin,
        telefone: telefone?.trim() || emp.telefone || '',
        perfil: 'ADMIN',
        cargo: 'Diretor / Administrador',
        ativo: true,
        permissoes: { ...defaultPermissoes.ADMIN },
        criadoEm: new Date().toISOString(),
      };
      usuarios.push(admin);
    } else {
      if (nome) admin.nome = nome.trim();
      if (emailFinal) {
        admin.email = emailFinal;
        admin.login = emailFinal;
      }
      if (telefone !== undefined) admin.telefone = telefone.trim();
      admin.senha = hashSenha(novaSenhaPlana);
      admin.pinAcesso = novoPin;
      admin.ativo = true;
      (admin as any).tokenVersion = Number((admin as any).tokenVersion ?? 1) + 1;
    }

    // Sincroniza com Supabase se ativo
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('usuarios')
          .upsert([
            {
              id: admin.id,
              empresa_id: emp.id,
              nome: admin.nome,
              login: admin.login,
              email: admin.email,
              senha: admin.senha,
              pin_acesso: admin.pinAcesso,
              telefone: admin.telefone,
              perfil: admin.perfil,
              cargo: admin.cargo,
              ativo: true,
              permissoes: admin.permissoes,
              token_version: Number((admin as any).tokenVersion ?? 1),
            },
          ]);
      }
      await syncSupabaseAuthUser(admin.email || admin.login, novaSenhaPlana, {
        nome: admin.nome,
        empresaId: emp.id,
        perfil: admin.perfil,
      });
    } catch (e: any) {
      console.warn('[Supabase] Erro ao redefinir acesso:', e?.message || e);
    }

    res.json({
      sucesso: true,
      mensagem: 'Credenciais de acesso redefinidas com sucesso!',
      empresa: emp,
      usuarioAdmin: sanitizeUsuario(admin),
      credenciais: {
        nome: admin.nome,
        login: admin.login,
        email: admin.email,
        senha: novaSenhaPlana,
        pinAcesso: novoPin,
        telefone: admin.telefone || emp.telefone || '',
        perfil: 'ADMIN',
        cargo: admin.cargo || 'Diretor / Administrador',
        empresaNome: emp.nomeFantasia,
        empresaCnpj: emp.cnpj,
        empresaId: emp.id,
      },
    });
  });

  app.delete('/api/empresas/:id', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode excluir empresas.' });
    }
    const { id } = req.params;
    const index = empresas.findIndex((e) => e.id === id);
    if (index === -1) return res.status(404).json({ error: 'Empresa não encontrada' });

    const [removida] = empresas.splice(index, 1);

    // Remove registros vinculados da memória para evitar sessões/usuários órfãos
    const pedidoIdsRemovidos = new Set(pedidos.filter((p) => p.empresaId === id).map((p) => p.id));
    const opIdsRemovidas = new Set(ordensProducao.filter((op) => op.empresaId === id).map((op) => op.id));
    usuarios = usuarios.filter((u) => u.empresaId !== id);
    bairros = bairros.filter((b) => b.empresaId !== id);
    produtos = produtos.filter((p) => p.empresaId !== id);
    clientes = clientes.filter((c) => c.empresaId !== id);
    entregadores = entregadores.filter((e) => e.empresaId !== id);
    veiculos = veiculos.filter((v) => v.empresaId !== id);
    colaboradores = colaboradores.filter((c) => c.empresaId !== id);
    pedidos = pedidos.filter((p) => p.empresaId !== id);
    turnos = turnos.filter((t) => t.empresaId !== id);
    fechamentos = fechamentos.filter((f) => f.empresaId !== id);
    caixasBalcao = caixasBalcao.filter((c) => c.empresaId !== id);
    movimentacoesEstoque = movimentacoesEstoque.filter((m) => m.empresaId !== id);
    recebimentosFiado = recebimentosFiado.filter((r) => r.empresaId !== id);
    ordensProducao = ordensProducao.filter((op) => op.empresaId !== id);
    ordensProducaoInsumos = ordensProducaoInsumos.filter((ins) => !opIdsRemovidas.has(ins.ordemProducaoId));
    produtosEstruturas = produtosEstruturas.filter((pe) => pe.empresaId !== id);
    roles = roles.filter((r) => r.empresaId !== id);
    userRoleAssignments = userRoleAssignments.filter((a) => a.empresaId !== id);

    try {
      const supabase = getSupabase();
      if (supabase) {
        const { data: pedRows } = await supabase.from('pedidos').select('id').eq('empresa_id', id);
        const idsPedDb = Array.from(new Set([...Array.from(pedidoIdsRemovidos), ...((pedRows || []).map((r: any) => r.id))]));
        if (idsPedDb.length > 0) {
          await supabase.from('itens_pedido').delete().in('pedido_id', idsPedDb);
        }
        const tabelasDependentes = [
          'pedidos',
          'ordens_producao_insumos',
          'ordens_producao',
          'produtos_estruturas',
          'movimentacoes_estoque',
          'recebimentos_fiado',
          'fechamentos_caixa',
          'caixas_balcao',
          'turnos_entregador',
          'user_role_assignments',
          'roles',
          'colaboradores',
          'entregadores',
          'veiculos',
          'clientes',
          'produtos',
          'bairros_taxas',
          'usuarios',
        ];
        for (const tab of tabelasDependentes) {
          const { error: tabErr } = await supabase.from(tab).delete().eq('empresa_id', id);
          if (tabErr) console.warn(`[Supabase] Limpeza ${tab} (${id}):`, tabErr.message);
        }
        const { error: empDelErr } = await supabase.from('empresas').delete().eq('id', id);
        if (empDelErr) console.warn('[Supabase] Erro ao excluir empresa:', empDelErr.message);
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao excluir empresa:', err?.message || err);
    }

    res.json({ sucesso: true, empresa: removida });
  });

  // --------------------------------------------------------------------------
  // CONSULTA EXTERNA: CNPJ, CEP E ENDEREÇOS (BrasilAPI + ReceitaWS + ViaCEP)
  // --------------------------------------------------------------------------
  app.get('/api/consulta/cnpj/:cnpj', async (req, res) => {
    const rawCnpj = String(req.params.cnpj || '').replace(/\D/g, '');
    if (rawCnpj.length !== 14) {
      return res.status(400).json({ sucesso: false, mensagem: 'CNPJ inválido. Forneça exatamente 14 dígitos numéricos.' });
    }

    try {
      // 1. Tenta BrasilAPI primeiro
      let data: any = null;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${rawCnpj}`, {
          signal: controller.signal,
          headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
        });
        clearTimeout(timeout);
        if (resp.ok) {
          data = await resp.json();
        }
      } catch (err) {
        // Fallback para ReceitaWS se timeout/erro
      }

      // 2. Se BrasilAPI falhar, tenta ReceitaWS
      if (!data || !data.razao_social) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 7000);
          const resp = await fetch(`https://receitaws.com.br/v1/cnpj/${rawCnpj}`, {
            signal: controller.signal,
            headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
          });
          clearTimeout(timeout);
          if (resp.ok) {
            const rawReceita = await resp.json();
            if (rawReceita && rawReceita.status !== 'ERROR') {
              data = {
                cnpj: rawReceita.cnpj?.replace(/\D/g, '') || rawCnpj,
                razao_social: rawReceita.nome,
                nome_fantasia: rawReceita.fantasia || rawReceita.nome,
                ddd_telefone_1: rawReceita.telefone,
                email: rawReceita.email,
                cep: rawReceita.cep?.replace(/\D/g, ''),
                logradouro: rawReceita.logradouro,
                numero: rawReceita.numero,
                complemento: rawReceita.complemento,
                bairro: rawReceita.bairro,
                municipio: rawReceita.municipio,
                uf: rawReceita.uf,
                descricao_situacao_cadastral: rawReceita.situacao,
                cnae_fiscal_descricao: rawReceita.atividade_principal?.[0]?.text,
                data_inicio_atividade: rawReceita.abertura,
              };
            }
          }
        } catch (err) {
          // Erro de rede no fallback
        }
      }

      if (!data || (!data.razao_social && !data.nome)) {
        return res.status(404).json({
          sucesso: false,
          mensagem: `CNPJ ${rawCnpj} não foi localizado na Receita Federal. Verifique os dígitos e tente novamente.`,
        });
      }

      const cnpjFormatado = `${rawCnpj.slice(0, 2)}.${rawCnpj.slice(2, 5)}.${rawCnpj.slice(5, 8)}/${rawCnpj.slice(8, 12)}-${rawCnpj.slice(12)}`;
      const cepClean = (data.cep || '').replace(/\D/g, '');
      const cepFormatado = cepClean.length === 8 ? `${cepClean.slice(0, 5)}-${cepClean.slice(5)}` : cepClean;

      let logradouroFinal = '';
      if (data.descricao_tipo_de_logradouro && data.logradouro) {
        logradouroFinal = `${data.descricao_tipo_de_logradouro} ${data.logradouro}`.trim();
      } else {
        logradouroFinal = (data.logradouro || data.descricao_tipo_de_logradouro || '').trim();
      }

      res.json({
        sucesso: true,
        cnpj: rawCnpj,
        cnpjFormatado,
        razaoSocial: data.razao_social || data.nome || '',
        nomeFantasia: data.nome_fantasia || data.fantasia || data.razao_social || data.nome || '',
        telefone: data.ddd_telefone_1 || data.telefone || data.ddd_telefone_2 || '',
        email: data.email || '',
        cep: cepClean,
        cepFormatado,
        logradouro: logradouroFinal,
        numero: data.numero || '',
        complemento: data.complemento || '',
        bairro: data.bairro || '',
        cidade: data.municipio || data.cidade || '',
        estado: (data.uf || data.estado || '').toUpperCase(),
        situacao: data.descricao_situacao_cadastral || data.situacao || 'ATIVA',
        cnae: data.cnae_fiscal_descricao || '',
        abertura: data.data_inicio_atividade || data.abertura || '',
      });
    } catch (err: any) {
      console.error('[API Consulta CNPJ] Erro:', err);
      res.status(500).json({ sucesso: false, mensagem: 'Erro interno ao consultar serviço de CNPJ.' });
    }
  });

  app.get('/api/consulta/cep/:cep', async (req, res) => {
    const rawCep = String(req.params.cep || '').replace(/\D/g, '');
    if (rawCep.length !== 8) {
      return res.status(400).json({ sucesso: false, mensagem: 'CEP inválido. Forneça exatamente 8 dígitos numéricos.' });
    }

    const cepFormatado = `${rawCep.slice(0, 5)}-${rawCep.slice(5)}`;

    try {
      let data: any = null;

      // 1. Tenta BrasilAPI v2 (com coordenadas geográficas)
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const resp = await fetch(`https://brasilapi.com.br/api/cep/v2/${rawCep}`, {
          signal: controller.signal,
          headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
        });
        clearTimeout(timeout);
        if (resp.ok) {
          data = await resp.json();
        }
      } catch (err) {
        // Fallback
      }

      // 2. Tenta BrasilAPI v1 se v2 falhar
      if (!data || (!data.street && !data.city)) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const resp = await fetch(`https://brasilapi.com.br/api/cep/v1/${rawCep}`, {
            signal: controller.signal,
            headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
          });
          clearTimeout(timeout);
          if (resp.ok) {
            data = await resp.json();
          }
        } catch (err) {
          // Fallback
        }
      }

      // 3. Fallback para ViaCEP
      if (!data || (!data.street && !data.city)) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const resp = await fetch(`https://viacep.com.br/ws/${rawCep}/json/`, {
            signal: controller.signal,
          });
          clearTimeout(timeout);
          if (resp.ok) {
            const rawViaCep = await resp.json();
            if (!rawViaCep.erro) {
              data = {
                cep: rawViaCep.cep?.replace(/\D/g, '') || rawCep,
                state: rawViaCep.uf,
                city: rawViaCep.localidade,
                neighborhood: rawViaCep.bairro,
                street: rawViaCep.logradouro,
                complemento: rawViaCep.complemento,
              };
            }
          }
        } catch (err) {
          // Erro de rede
        }
      }

      // 4. Fallback para AwesomeAPI CEP
      if (!data || (!data.street && !data.city && !data.localidade)) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const resp = await fetch(`https://cep.awesomeapi.com.br/json/${rawCep}`, {
            signal: controller.signal,
          });
          clearTimeout(timeout);
          if (resp.ok) {
            const rawAwesome = await resp.json();
            if (rawAwesome.cep) {
              data = {
                cep: rawAwesome.cep.replace(/\D/g, ''),
                state: rawAwesome.state,
                city: rawAwesome.city,
                neighborhood: rawAwesome.district,
                street: rawAwesome.address,
                location: {
                  coordinates: {
                    latitude: rawAwesome.lat,
                    longitude: rawAwesome.lng,
                  }
                }
              };
            }
          }
        } catch (err) {
          // Erro de rede
        }
      }

      // 5. Fallback para CEP geral do município (ex: 89370-000 ou 89300-000)
      if (!data || (!data.street && !data.city && !data.localidade && !data.neighborhood)) {
        const baseCep5 = `${rawCep.slice(0, 5)}000`;
        const baseCep2 = `${rawCep.slice(0, 2)}000000`;

        for (const fallbackCep of [baseCep5, baseCep2]) {
          try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 3000);
            const resp = await fetch(`https://viacep.com.br/ws/${fallbackCep}/json/`, { signal: controller.signal });
            clearTimeout(timeout);
            if (resp.ok) {
              const rawFallback = await resp.json();
              if (!rawFallback.erro && rawFallback.localidade) {
                data = {
                  cep: rawCep,
                  state: rawFallback.uf,
                  city: rawFallback.localidade,
                  neighborhood: rawFallback.bairro || '',
                  street: '',
                  aviso: 'Cidade identificada por aproximação regional. Preencha rua e número.',
                };
                break;
              }
            }
          } catch (err) {
            // Continua
          }
        }
      }

      // Se mesmo assim não for encontrado em nenhuma base oficial
      if (!data || (!data.street && !data.city && !data.localidade && !data.neighborhood && !data.state)) {
        return res.json({
          sucesso: true,
          localizado: false,
          cep: rawCep,
          cepFormatado,
          logradouro: '',
          bairro: '',
          cidade: '',
          estado: '',
          mensagem: `CEP ${cepFormatado} não foi localizado automaticamente nas bases dos Correios. Preencha os campos de endereço manualmente.`,
        });
      }

      const lat = data.location?.coordinates?.latitude ? Number(data.location.coordinates.latitude) : undefined;
      const lng = data.location?.coordinates?.longitude ? Number(data.location.coordinates.longitude) : undefined;

      res.json({
        sucesso: true,
        localizado: true,
        cep: rawCep,
        cepFormatado,
        logradouro: data.street || data.logradouro || data.address || '',
        bairro: data.neighborhood || data.bairro || data.district || '',
        cidade: data.city || data.localidade || '',
        estado: (data.state || data.uf || '').toUpperCase(),
        complemento: data.complemento || '',
        aviso: data.aviso || undefined,
        lat,
        lng,
      });
    } catch (err: any) {
      console.error('[API Consulta CEP] Erro:', err);
      res.json({
        sucesso: true,
        localizado: false,
        cep: rawCep,
        cepFormatado,
        logradouro: '',
        bairro: '',
        cidade: '',
        estado: '',
        mensagem: `CEP ${cepFormatado} não localizado no momento. Preencha o endereço manualmente.`,
      });
    }
  });

  app.get('/api/consulta/endereco', async (req, res) => {
    const { uf, cidade, logradouro } = req.query as { uf?: string; cidade?: string; logradouro?: string };
    if (!uf || !cidade || !logradouro || logradouro.length < 3) {
      return res.status(400).json({
        sucesso: false,
        mensagem: 'Parâmetros uf, cidade e logradouro (min 3 letras) são obrigatórios.',
      });
    }

    try {
      const resp = await fetch(
        `https://viacep.com.br/ws/${encodeURIComponent(uf)}/${encodeURIComponent(cidade)}/${encodeURIComponent(logradouro)}/json/`
      );
      if (resp.ok) {
        const list = await resp.json();
        return res.json({ sucesso: true, resultados: Array.isArray(list) ? list : [] });
      }
      res.json({ sucesso: true, resultados: [] });
    } catch (err) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao buscar endereços.' });
    }
  });

  // Geocoding Proxy (Google Maps API + Fallbacks)
  app.get('/api/geocode', async (req, res) => {
    const address = ((req.query.address as string) || '').trim();
    if (!address) {
      return res.status(400).json({ sucesso: false, mensagem: 'Endereço é obrigatório.' });
    }

    const mapsKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (mapsKey) {
      try {
        const resp = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${mapsKey}`
        );
        if (resp.ok) {
          const data = await resp.json();
          if (data.status === 'OK' && data.results && data.results.length > 0) {
            const loc = data.results[0].geometry.location;
            return res.json({ sucesso: true, lat: loc.lat, lng: loc.lng, formatado: data.results[0].formatted_address });
          }
        }
      } catch (e) {
        // Continuar para fallback
      }
    }

    // Fallback gratuito OpenStreetMap Nominatim
    try {
      const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`, {
        headers: { 'User-Agent': 'DeliveryApp/1.0 (contact@droweder.com.br)' },
      });
      if (resp.ok) {
        const list = await resp.json();
        if (Array.isArray(list) && list.length > 0) {
          return res.json({
            sucesso: true,
            lat: parseFloat(list[0].lat),
            lng: parseFloat(list[0].lon),
            formatado: list[0].display_name,
          });
        }
      }
    } catch (e) {}

    return res.json({ sucesso: false, mensagem: 'Coordenadas não encontradas para o endereço.' });
  });

  const cacheAreaGeografica = new Map<string, { sucesso: boolean; lat?: number; lng?: number; sul?: number; norte?: number; oeste?: number; leste?: number; poligono?: unknown }>();
  let filaAreaGeografica: Promise<void> = Promise.resolve();

  function consultarAreaGeografica(consulta: string) {
    const chave = consulta.trim().toLowerCase();
    const emCache = cacheAreaGeografica.get(chave);
    if (emCache) return Promise.resolve(emCache);
    const execucao = filaAreaGeografica.then(async () => {
      try {
        const resp = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&polygon_geojson=1&addressdetails=1&limit=1&q=${encodeURIComponent(consulta)}`,
          { headers: { 'User-Agent': 'DeliveryApp/1.0 (contact@droweder.com.br)', 'Accept-Language': 'pt-BR' } }
        );
        const lista = resp.ok ? await resp.json() : [];
        const item = Array.isArray(lista) ? lista[0] : null;
        if (!item) {
          const vazio = { sucesso: false as const };
          cacheAreaGeografica.set(chave, vazio);
          return vazio;
        }
        const caixa = Array.isArray(item.boundingbox) ? item.boundingbox.map(Number) : [];
        const geometria = item.geojson;
        const poligono =
          geometria && (geometria.type === 'Polygon' || geometria.type === 'MultiPolygon') && JSON.stringify(geometria).length < 120000
            ? geometria
            : undefined;
        const area = {
          sucesso: true as const,
          lat: Number(item.lat),
          lng: Number(item.lon),
          sul: caixa[0],
          norte: caixa[1],
          oeste: caixa[2],
          leste: caixa[3],
          poligono,
        };
        cacheAreaGeografica.set(chave, area);
        return area;
      } catch {
        return { sucesso: false as const };
      }
    });
    filaAreaGeografica = execucao.then(
      () => new Promise((resolver) => setTimeout(resolver, 1100)),
      () => new Promise((resolver) => setTimeout(resolver, 1100))
    );
    return execucao;
  }

  app.get('/api/geocode/area', async (req, res) => {
    const consulta = String(req.query.q || '').trim();
    if (consulta.length < 3) {
      return res.status(400).json({ sucesso: false, mensagem: 'Informe o local para localizar no mapa.' });
    }
    const area = await consultarAreaGeografica(consulta);
    res.json(area);
  });

  // --------------------------------------------------------------------------
  // SUÍTE COMPLETA DE CONSULTAS BRASILAPI / APIBRASIL
  // --------------------------------------------------------------------------

  // 1. Consulta DDD (Estado e Cidades pertencentes ao DDD)
  app.get('/api/consulta/ddd/:ddd', async (req, res) => {
    const rawDdd = String(req.params.ddd || '').replace(/\D/g, '');
    if (rawDdd.length !== 2) {
      return res.status(400).json({ sucesso: false, mensagem: 'DDD deve conter 2 dígitos numéricos.' });
    }
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/ddd/v1/${rawDdd}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (!resp.ok) {
        return res.status(404).json({ sucesso: false, mensagem: `DDD ${rawDdd} não localizado.` });
      }
      const data = await resp.json();
      res.json({
        sucesso: true,
        ddd: rawDdd,
        state: data.state,
        cities: data.cities || [],
      });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar DDD.' });
    }
  });

  // 2. Consulta Lista Oficial de Bancos (COMPE, ISPB, Nome)
  let cacheBancos: any[] | null = null;
  let cacheBancosTimestamp = 0;
  app.get('/api/consulta/bancos', async (req, res) => {
    const agora = Date.now();
    if (cacheBancos && agora - cacheBancosTimestamp < 3600000) {
      return res.json({ sucesso: true, bancos: cacheBancos });
    }
    try {
      const resp = await fetch('https://brasilapi.com.br/api/banks/v1', {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (resp.ok) {
        const data = await resp.json();
        cacheBancos = Array.isArray(data) ? data : [];
        cacheBancosTimestamp = agora;
        return res.json({ sucesso: true, bancos: cacheBancos });
      }
      res.status(502).json({ sucesso: false, mensagem: 'Falha ao buscar lista de bancos.' });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar bancos.' });
    }
  });

  // 3. Consulta Tabela FIPE Marcas (motos, carros, caminhoes)
  app.get('/api/consulta/fipe/marcas/:tipo', async (req, res) => {
    const tipo = String(req.params.tipo || 'motos').toLowerCase();
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/fipe/marcas/v1/${tipo}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (resp.ok) {
        const data = await resp.json();
        return res.json({ sucesso: true, tipo, marcas: Array.isArray(data) ? data : [] });
      }
      res.status(404).json({ sucesso: false, mensagem: 'Marcas não localizadas para o tipo informado.' });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar marcas FIPE.' });
    }
  });

  // 4. Consulta Tabela FIPE Preço e Dados do Veículo por Código FIPE
  app.get('/api/consulta/fipe/preco/:codigoFipe', async (req, res) => {
    const { codigoFipe } = req.params;
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/fipe/preco/v1/${codigoFipe}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (resp.ok) {
        const data = await resp.json();
        return res.json({ sucesso: true, dados: data });
      }
      res.status(404).json({ sucesso: false, mensagem: 'Código FIPE não localizado.' });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar veículo FIPE.' });
    }
  });

  // 5. Consulta Feriados Nacionais por Ano
  app.get('/api/consulta/feriados/:ano', async (req, res) => {
    const ano = String(req.params.ano || new Date().getFullYear());
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/feriados/v1/${ano}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (resp.ok) {
        const data = await resp.json();
        return res.json({ sucesso: true, ano, feriados: Array.isArray(data) ? data : [] });
      }
      res.status(404).json({ sucesso: false, mensagem: 'Feriados não encontrados para o ano.' });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar feriados nacionais.' });
    }
  });

  // 6. Consulta IBGE: UFs (Estados)
  let cacheUfs: any[] | null = null;
  app.get('/api/consulta/ibge/ufs', async (req, res) => {
    if (cacheUfs) {
      return res.json({ sucesso: true, ufs: cacheUfs });
    }
    try {
      const resp = await fetch('https://brasilapi.com.br/api/ibge/uf/v1', {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (resp.ok) {
        const data = await resp.json();
        cacheUfs = Array.isArray(data) ? data : [];
        return res.json({ sucesso: true, ufs: cacheUfs });
      }
      res.status(502).json({ sucesso: false, mensagem: 'Falha ao buscar UFs no IBGE.' });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar UFs.' });
    }
  });

  // 7. Consulta IBGE: Municípios por UF
  app.get('/api/consulta/ibge/municipios/:uf', async (req, res) => {
    const uf = String(req.params.uf || '').toUpperCase();
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/ibge/municipios/v1/${uf}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
      });
      if (resp.ok) {
        const data = await resp.json();
        return res.json({ sucesso: true, uf, municipios: Array.isArray(data) ? data : [] });
      }
      res.status(404).json({ sucesso: false, mensagem: 'Municípios não localizados para esta UF.' });
    } catch (err: any) {
      res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar municípios IBGE.' });
    }
  });

  // 1.2 Status de Integração Supabase & Servidor
  app.get('/api/status/supabase', async (req, res) => {
    const supabase = getSupabase();
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    let schemaStatus = 'unknown';
    let schemaError = null;
    if (supabase) {
      try {
        const { error } = await supabase.from('produtos').select('id', { count: 'exact', head: true });
        if (error) {
          schemaStatus = 'erro';
          schemaError = error.message;
        } else {
          schemaStatus = 'ok';
        }
      } catch (e: any) {
        schemaStatus = 'erro';
        schemaError = e.message;
      }
    }
    res.json({
      conectado: Boolean(supabase),
      supabaseKeyRole: supabaseKeyRoleStatus,
      schema: 'delivery',
      schemaStatus,
      schemaError,
      url: url ? `${url.substring(0, 25)}...` : 'Não configurado (Usando modo Local/Demo)',
      pushVapidAtivo: Boolean(vapidKeys.publicKey),
      tabelasDisponiveis: [
        'empresas',
        'usuarios',
        'bairros_taxas',
        'produtos',
        'clientes',
        'entregadores',
        'pedidos',
        'itens_pedido',
        'fechamentos_caixa',
        'movimentacoes_estoque',
        'push_subscriptions',
        'notificacoes_push',
      ],
      totalProdutos: produtos.length,
      totalClientes: clientes.length,
      totalPedidos: pedidos.length,
      totalMovimentacoesEstoque: movimentacoesEstoque.length,
    });
  });

  // 1.2.1 Sincronização Manual / Re-sincronização do Supabase (Exclusivo Super Admin)
  app.get('/api/supabase/sync', requireSuperAdmin, async (_req: any, res) => {
    const result = await syncFromSupabase();
    res.json(result);
  });

  app.post('/api/supabase/sync', requireSuperAdmin, async (_req: any, res) => {
    const result = await syncFromSupabase();
    res.json(result);
  });

  // 1.3 Autenticação Unificada (Login/E-mail + Senha; PIN restrito a /api/usuarios/login-pin)
  app.post('/api/auth/login', async (req, res) => {
    const { login, senha } = req.body || {};
    const loginFormatado = String(login || '').toLowerCase().trim();
    const senhaInformada = String(senha || '').trim();

    if (!loginFormatado || !senhaInformada) {
      return res.status(400).json({ error: 'Informe seu login ou e-mail e senha para autenticar.' });
    }

    try {
      await Promise.all([getFreshUsuarios(), getFreshEmpresas(), getFreshRoles(), getFreshUserRoleAssignments()]);

      const validarStatusUsuarioEEmpresa = (usr: Usuario): string | null => {
        if (!usr.ativo) {
          return 'Sua conta de usuário está desativada. Contate o administrador.';
        }
        if (usr.perfil !== 'SUPER_ADMIN' && usr.empresaId) {
          const empUser = empresas.find((e) => e.id === usr.empresaId);
          if (empUser?.status === 'PENDENTE') {
            return 'O cadastro desta empresa ainda está pendente de liberação.';
          }
          if (empUser && (empUser.status === 'INATIVO' || empUser.status === 'BLOQUEADO' || empUser.status === 'SUSPENSO')) {
            if (usr.perfil !== 'ADMIN') {
              return `A empresa "${empUser.nomeFantasia}" está ${empUser.status.toLowerCase()}. Acesso permitido apenas ao usuário administrador da empresa para consultas.`;
            }
          }
        }
        return null;
      };

      const supabase = getSupabase();
      const sbAuth = getSupabaseAuthClient() || supabase;
      if (supabase && sbAuth && loginFormatado.includes('@') && senhaInformada) {
        // Tenta autenticação real no Supabase Auth em cliente isolado (preserva service_role do servidor)
        const { data, error } = await sbAuth.auth.signInWithPassword({
          email: loginFormatado,
          password: senhaInformada,
        });

        if (!error && data?.user) {
          let usuarioEncontrado = usuarios.find(
            (u) => u.email?.toLowerCase() === loginFormatado || u.id === data.user.id
          );
          if (!usuarioEncontrado) {
            const isSuper = loginFormatado === 'admin@droweder.com.br';
            const userEmpresaId = isSuper ? undefined : (data.user.user_metadata?.empresaId || 'emp1');
            const userPerfil = isSuper
              ? 'SUPER_ADMIN'
              : ((data.user.user_metadata?.perfil as any) || 'ATENDENTE_PDV');

            usuarioEncontrado = {
              id: data.user.id,
              empresaId: userEmpresaId,
              nome: data.user.user_metadata?.nome || data.user.email?.split('@')[0] || 'Usuário Supabase',
              login: loginFormatado,
              email: data.user.email || loginFormatado,
              perfil: userPerfil,
              cargo: data.user.user_metadata?.cargo || (userPerfil === 'ADMIN' ? 'Administrador' : 'Atendente'),
              ativo: true,
              permissoes: defaultPermissoes[userPerfil as keyof typeof defaultPermissoes] || defaultPermissoes.ATENDENTE_PDV,
              criadoEm: new Date().toISOString(),
            };
            usuarios.push(usuarioEncontrado);
            try {
              await supabase.from('usuarios').upsert([
                {
                  id: usuarioEncontrado.id,
                  empresa_id: usuarioEncontrado.empresaId || null,
                  nome: usuarioEncontrado.nome,
                  login: usuarioEncontrado.login,
                  email: usuarioEncontrado.email || null,
                  senha: '',
                  perfil: usuarioEncontrado.perfil,
                  cargo: usuarioEncontrado.cargo,
                  ativo: usuarioEncontrado.ativo,
                  permissoes: usuarioEncontrado.permissoes,
                  criado_em: usuarioEncontrado.criadoEm,
                },
              ]);
            } catch (_e) {}
          }

          const bloqueioMsg = validarStatusUsuarioEEmpresa(usuarioEncontrado);
          if (bloqueioMsg) {
            return res.status(403).json({ error: bloqueioMsg });
          }

          usuarioEncontrado.ultimoAcesso = new Date().toISOString();
          const emp = usuarioEncontrado.empresaId
            ? empresas.find((e) => e.id === usuarioEncontrado!.empresaId)
            : null;

          const tokenJwt = gerarTokenJwt({
            userId: usuarioEncontrado.id,
            empresaId: usuarioEncontrado.empresaId,
            perfil: usuarioEncontrado.perfil,
            login: usuarioEncontrado.login,
            tokenVersion: Number((usuarioEncontrado as any).tokenVersion ?? 1),
          });

          return res.json({
            sucesso: true,
            usuario: enrichUsuarioWithRoles(sanitizeUsuario(usuarioEncontrado)),
            empresa: emp || null,
            token: tokenJwt,
            modo: 'SUPABASE_AUTH',
          });
        }
      }

      // Fallback em memória / Banco delivery.usuarios (somente login ou e-mail + senha)
      const usuarioLocal: Usuario | undefined = usuarios.find(
        (u) =>
          (u.login && u.login.toLowerCase().trim() === loginFormatado) ||
          (u.email && u.email.toLowerCase().trim() === loginFormatado)
      );

      if (usuarioLocal) {
        const bloqueioMsg = validarStatusUsuarioEEmpresa(usuarioLocal);
        if (bloqueioMsg) {
          return res.status(403).json({ error: bloqueioMsg });
        }

        const senhaValida = verificarSenha(senhaInformada, usuarioLocal.senha);
        if (!senhaValida) {
          return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu login, e-mail ou senha.' });
        }

        usuarioLocal.ultimoAcesso = new Date().toISOString();
        const emp = usuarioLocal.empresaId
          ? empresas.find((e) => e.id === usuarioLocal!.empresaId)
          : null;

        const tokenJwt = gerarTokenJwt({
          userId: usuarioLocal.id,
          empresaId: usuarioLocal.empresaId,
          perfil: usuarioLocal.perfil,
          login: usuarioLocal.login,
          tokenVersion: Number((usuarioLocal as any).tokenVersion ?? 1),
        });

        return res.json({
          sucesso: true,
          usuario: enrichUsuarioWithRoles(sanitizeUsuario(usuarioLocal)),
          empresa: emp || null,
          token: tokenJwt,
          modo: 'LOCAL_DEV',
        });
      }

      return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu login, e-mail ou senha.' });
    } catch (err: any) {
      console.error('[Auth] Login error:', err);
      res.status(500).json({ error: 'Erro interno na autenticação.' });
    }
  });

  // 2. Bairros e Taxas de Entrega
  const cacheBairrosCidade = new Map<string, { nomes: string[]; em: number }>();
  const OVERPASS_MIRRORS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  function normalizarNomeBairro(nome: string): string {
    return String(nome || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function nomeBairroImportavel(nome: string): boolean {
    const limpo = String(nome || '').trim();
    if (limpo.length < 2 || limpo.length > 80) return false;
    if (/^(condom[ií]nio|loteamento|residencial|conjunto)\b/i.test(limpo)) return false;
    return true;
  }

  async function localizarMunicipioOsm(cidade: string, estado: string): Promise<{ areaId: number; rotulo: string } | null> {
    const consultas = [
      `${cidade}, ${estado}, Brasil`,
      `${cidade}, Brasil`,
    ];
    for (const consulta of consultas) {
      try {
        const resp = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(consulta)}`,
          { headers: { 'User-Agent': 'DeliveryApp/1.0 (contact@droweder.com.br)', 'Accept-Language': 'pt-BR' } }
        );
        if (!resp.ok) continue;
        const lista = await resp.json();
        if (!Array.isArray(lista) || lista.length === 0) continue;
        const uf = String(estado || '').trim().toUpperCase();
        const escolhido =
          lista.find((item: any) => {
            const addr = item?.address || {};
            const estadoItem = String(addr['ISO3166-2-lvl4'] || '').toUpperCase();
            const tipoOk =
              item?.addresstype === 'municipality' ||
              item?.addresstype === 'city' ||
              item?.type === 'administrative' ||
              item?.class === 'boundary';
            const ufOk = !uf || estadoItem === `BR-${uf}` || String(addr.state_code || '').toUpperCase() === uf;
            return tipoOk && ufOk && item?.osm_type === 'relation' && Number(item?.osm_id) > 0;
          }) ||
          lista.find((item: any) => item?.osm_type === 'relation' && Number(item?.osm_id) > 0) ||
          null;
        if (!escolhido) continue;
        const osmId = Number(escolhido.osm_id);
        if (!Number.isFinite(osmId) || osmId <= 0) continue;
        return {
          areaId: 3600000000 + osmId,
          rotulo: String(escolhido.display_name || `${cidade}/${estado}`),
        };
      } catch {
        // tenta próxima consulta
      }
    }
    return null;
  }

  async function consultarNomesBairrosCidade(cidade: string, estado: string): Promise<string[]> {
    const chave = `${normalizarNomeBairro(cidade)}|${String(estado || '').trim().toUpperCase()}`;
    const emCache = cacheBairrosCidade.get(chave);
    if (emCache && Date.now() - emCache.em < 6 * 60 * 60 * 1000) {
      return emCache.nomes;
    }

    const municipio = await localizarMunicipioOsm(cidade, estado);
    if (!municipio) {
      throw new Error(`Não foi possível localizar a cidade ${cidade}/${estado}.`);
    }

    const consultaPrincipal = `[out:json][timeout:60];
area(${municipio.areaId})->.a;
(
  nwr(area.a)["place"="suburb"];
  nwr(area.a)["place"="quarter"];
);
out tags;`;

    const consultaAmpliada = `[out:json][timeout:60];
area(${municipio.areaId})->.a;
(
  nwr(area.a)["place"="suburb"];
  nwr(area.a)["place"="quarter"];
  nwr(area.a)["place"="neighbourhood"];
);
out tags;`;

    async function executarConsulta(consulta: string): Promise<any[]> {
      let ultimoErro: Error | null = null;
      for (const mirror of OVERPASS_MIRRORS) {
        try {
          const resp = await fetch(mirror, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              'User-Agent': 'DeliveryApp/1.0 (contact@droweder.com.br)',
            },
            body: `data=${encodeURIComponent(consulta)}`,
          });
          if (!resp.ok) {
            ultimoErro = new Error(`Falha ao consultar mapa (${resp.status}).`);
            continue;
          }
          const dados = await resp.json();
          return Array.isArray(dados?.elements) ? dados.elements : [];
        } catch (err: any) {
          ultimoErro = err instanceof Error ? err : new Error(String(err?.message || err));
        }
      }
      throw ultimoErro || new Error('Não foi possível consultar os bairros da cidade no momento.');
    }

    function extrairNomes(elementos: any[]): string[] {
      const mapa = new Map<string, string>();
      for (const el of elementos) {
        const tags = el?.tags || {};
        const nome = String(tags['name:pt'] || tags.name || '').trim();
        if (!nomeBairroImportavel(nome)) continue;
        const chaveNome = normalizarNomeBairro(nome);
        if (!chaveNome || mapa.has(chaveNome)) continue;
        mapa.set(chaveNome, nome.toLocaleUpperCase('pt-BR'));
      }
      return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }

    let nomes = extrairNomes(await executarConsulta(consultaPrincipal));
    if (nomes.length < 3) {
      nomes = extrairNomes(await executarConsulta(consultaAmpliada));
    }
    if (nomes.length === 0) {
      throw new Error(`Nenhum bairro encontrado para ${cidade}/${estado}.`);
    }

    cacheBairrosCidade.set(chave, { nomes, em: Date.now() });
    return nomes;
  }

  app.get('/api/bairros', requireModule('delivery_rotas'), async (req, res) => {
    const bList = await getFreshBairros();
    const empId = getTargetEmpresaId(req);
    const resultado = empId ? bList.filter((b) => (b.empresaId || 'emp1') === empId) : bList;
    res.json(resultado);
  });

  app.post('/api/bairros/importar-cidade', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    try {
      const empId = getTargetEmpresaId(req) || 'emp1';
      await Promise.all([getFreshBairros(), getFreshEmpresas()]);
      const empresa = empresas.find((e) => e.id === empId);
      const cidade = String(req.body?.cidade || empresa?.cidade || '').trim();
      const estado = String(req.body?.estado || empresa?.estado || '').trim().toUpperCase();
      if (!cidade || estado.length !== 2) {
        return res.status(400).json({
          error: 'Informe a cidade e o estado (UF) da empresa para importar os bairros.',
        });
      }

      const taxaPadraoEmpresa = Number(
        req.body?.taxaEntrega ??
          empresa?.configuracoes?.cobrarTaxaEntregaPadrao ??
          (empresa as any)?.taxaEntregaPadrao ??
          5
      );
      const tempoPadraoEmpresa = Number(
        req.body?.tempoMedioMin ??
          (empresa as any)?.tempoMedioEntregaMin ??
          25
      );
      const taxaEntrega = Number.isFinite(taxaPadraoEmpresa) ? taxaPadraoEmpresa : 5;
      const tempoMedioMin = Number.isFinite(tempoPadraoEmpresa) && tempoPadraoEmpresa > 0 ? tempoPadraoEmpresa : 25;

      const nomes = await consultarNomesBairrosCidade(cidade, estado);
      const existentes = bairros.filter((b) => (b.empresaId || 'emp1') === empId);
      const chavesExistentes = new Set(existentes.map((b) => normalizarNomeBairro(b.nome)));

      const novos: BairroTaxa[] = [];
      const agora = Date.now();
      for (let i = 0; i < nomes.length; i += 1) {
        const nome = nomes[i];
        const chave = normalizarNomeBairro(nome);
        if (!chave || chavesExistentes.has(chave)) continue;
        chavesExistentes.add(chave);
        novos.push({
          id: `b_${agora}_${i}_${Math.random().toString(36).slice(2, 7)}`,
          empresaId: empId,
          nome,
          taxaEntrega,
          tempoMedioMin,
          ativo: true,
        });
      }

      if (novos.length > 0) {
        bairros.push(...novos);
        try {
          const supabase = getSupabase();
          if (supabase) {
            const lote = 100;
            for (let i = 0; i < novos.length; i += lote) {
              const fatia = novos.slice(i, i + lote);
              const { error } = await supabase.from('bairros_taxas').upsert(
                fatia.map((b) => ({
                  id: b.id,
                  empresa_id: b.empresaId,
                  nome: b.nome,
                  taxa_entrega: b.taxaEntrega,
                  taxa: b.taxaEntrega,
                  tempo_medio_min: b.tempoMedioMin,
                  prazo_estimado: b.tempoMedioMin,
                  ativo: b.ativo,
                  status: b.ativo ? 'ATIVO' : 'INATIVO',
                }))
              );
              if (error) {
                console.warn('[Supabase Sync] Erro importar bairros:', error.message);
              }
            }
          }
        } catch (err: any) {
          console.warn('[Supabase Sync] Erro importar bairros:', err?.message || err);
        }
      }

      res.json({
        sucesso: true,
        cidade,
        estado,
        encontrados: nomes.length,
        importados: novos.length,
        ignorados: nomes.length - novos.length,
        bairros: novos,
      });
    } catch (err: any) {
      console.error('[Bairros] importar-cidade:', err?.message || err);
      res.status(502).json({
        error: err?.message || 'Não foi possível importar os bairros desta cidade agora.',
      });
    }
  });

  app.post('/api/bairros', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const empId = getTargetEmpresaId(req) || 'emp1';
    const { nome, taxaEntrega, tempoMedioMin, ativo = true } = req.body;
    if (!nome) return res.status(400).json({ error: 'Nome do bairro é obrigatório' });

    const novoBairro: BairroTaxa = {
      id: `b_${Date.now()}`,
      empresaId: empId,
      nome: String(nome).trim(),
      taxaEntrega: Number(taxaEntrega) || 0,
      tempoMedioMin: Number(tempoMedioMin) || 20,
      ativo: Boolean(ativo),
    };
    bairros.push(novoBairro);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('bairros_taxas').upsert([{
          id: novoBairro.id,
          empresa_id: novoBairro.empresaId,
          nome: novoBairro.nome,
          taxa_entrega: novoBairro.taxaEntrega,
          taxa: novoBairro.taxaEntrega,
          tempo_medio_min: novoBairro.tempoMedioMin,
          prazo_estimado: novoBairro.tempoMedioMin,
          ativo: novoBairro.ativo,
          status: novoBairro.ativo ? 'ATIVO' : 'INATIVO'
        }]);
        
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro bairro:', err?.message || err);
    }

    res.status(201).json(novoBairro);
  });

  app.put('/api/bairros/:id', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const bairro = bairros.find((b) => b.id === id);
    if (!bairro) return res.status(404).json({ error: 'Bairro não encontrado' });
    if (empId && bairro.empresaId && bairro.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este bairro pertence a outra empresa.' });
    }

    const { nome, taxaEntrega, tempoMedioMin, ativo } = req.body;
    if (nome !== undefined) bairro.nome = String(nome).trim();
    if (taxaEntrega !== undefined) bairro.taxaEntrega = Number(taxaEntrega);
    if (tempoMedioMin !== undefined) bairro.tempoMedioMin = Number(tempoMedioMin);
    if (ativo !== undefined) bairro.ativo = Boolean(ativo);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('bairros_taxas').update({
          nome: bairro.nome,
          taxa_entrega: bairro.taxaEntrega,
          taxa: bairro.taxaEntrega,
          tempo_medio_min: bairro.tempoMedioMin,
          prazo_estimado: bairro.tempoMedioMin,
          ativo: bairro.ativo,
          status: bairro.ativo ? 'ATIVO' : 'INATIVO'
        }).eq('id', id);
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro update bairro:', err?.message || err);
    }

    res.json(bairro);
  });

  app.delete('/api/bairros/:id', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = bairros.findIndex((b) => b.id === id);
    if (index === -1) return res.status(404).json({ error: 'Bairro não encontrado' });
    if (empId && bairros[index].empresaId && bairros[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este bairro pertence a outra empresa.' });
    }

    const [removido] = bairros.splice(index, 1);
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('bairros_taxas').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true, bairro: removido });
  });

  // 3. Produtos e Estoque de Vasilhames
  app.get('/api/produtos', async (req: any, res) => {
    const pList = await getFreshProdutos();
    const empId = getTargetEmpresaId(req);
    const resultado = empId ? pList.filter((p) => (p.empresaId || 'emp1') === empId) : pList;
    const podeVerCusto = req.isSuperAdmin || req.user?.perfil === 'ADMIN';
    if (podeVerCusto) {
      return res.json(resultado);
    }
    res.json(
      resultado.map(({ precoCusto, custoMedio, ...rest }: any) => rest)
    );
  });

  app.post('/api/produtos', requirePermission('acessarCadastros', 'ajustarEstoque'), async (req, res) => {
    const dados = req.body;
    if (!dados.nome) {
      return res.status(400).json({ error: 'Nome do produto é obrigatório' });
    }
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';
    const estoqueInicial = Number(dados.estoqueCheio ?? dados.estoqueAtual ?? 0) || 0;
    const precoRecarga = typeof dados.precoRecarga === 'number' ? dados.precoRecarga : Number(dados.preco) || 0;
    const precoCompleto =
      typeof dados.precoCompleto === 'number'
        ? dados.precoCompleto
        : typeof dados.precoRecarga === 'number'
        ? dados.precoRecarga
        : Number(dados.preco) || 0;

    const empProd = empresas.find((e) => e.id === empId);
    const codigoInformado = normalizarCodigoProduto(dados.codigo);
    if (!codigoInformado && empProd?.configuracoes?.gerarCodigoProdutoAutomatico === false) {
      return res.status(400).json({ error: 'Código/SKU do produto é obrigatório conforme regra da empresa.' });
    }
    if (codigoInformado && codigoProdutoDuplicado(codigoInformado, empId)) {
      return res.status(409).json({ error: 'Já existe um produto com este código.' });
    }
    let codigoGerado = codigoInformado;
    if (!codigoGerado) {
      do {
        codigoGerado = `PROD-${Math.floor(1000 + Math.random() * 9000)}`;
      } while (codigoProdutoDuplicado(codigoGerado, empId));
    }

    const novoProduto: Produto = {
      id: dados.id || `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      empresaId: empId,
      codigo: codigoGerado,
      codigoBarras: dados.codigoBarras ? String(dados.codigoBarras).trim() : undefined,
      nome: dados.nome,
      marca: dados.marca || 'Genérica',
      unidadeMedida: dados.unidadeMedida || 'UN',
      categoria: dados.categoria || 'CONVENIENCIA',
      tipoItem: dados.tipoItem || 'REVENDA',
      tipoVasilhame: dados.tipoVasilhame || 'NENHUM',
      precoCusto: Number(dados.precoCusto) || 0,
      precoRecarga,
      precoCompleto,
      precoBalcao: dados.precoBalcao != null && dados.precoBalcao !== '' ? Number(dados.precoBalcao) : undefined,
      precoAtacado: dados.precoAtacado != null && dados.precoAtacado !== '' ? Number(dados.precoAtacado) : undefined,
      qtdMinimaAtacado: dados.qtdMinimaAtacado != null && dados.qtdMinimaAtacado !== '' ? Number(dados.qtdMinimaAtacado) : undefined,
      precosTabelas: dados.precosTabelas && typeof dados.precosTabelas === 'object' ? dados.precosTabelas : undefined,
      estoqueAtual: estoqueInicial,
      estoqueCheio: estoqueInicial,
      estoqueVazio: Number(dados.estoqueVazio) || 0,
      estoqueMinimo: Number(dados.estoqueMinimo) || 5,
      imagemUrl: dados.imagemUrl ? String(dados.imagemUrl).trim() : undefined,
      descricao: dados.descricao ? String(dados.descricao).trim() : undefined,
      exibirNoCatalogo: dados.exibirNoCatalogo !== undefined ? Boolean(dados.exibirNoCatalogo) : (dados.tipoItem !== 'INSUMO_MATERIA_PRIMA'),
      permiteVendaCasco: dados.permiteVendaCasco ?? (dados.tipoVasilhame && dados.tipoVasilhame !== 'NENHUM'),
      maisUtilizado: Boolean(dados.maisUtilizado),
      ehCombo: Boolean(dados.ehCombo),
      itensCombo: Array.isArray(dados.itensCombo) ? dados.itensCombo : undefined,
      geraOpAutomatica: Boolean(dados.geraOpAutomatica),
      rendimentoReceita: dados.rendimentoReceita != null && Number(dados.rendimentoReceita) > 0 ? Number(dados.rendimentoReceita) : 1,
      loteMinimoProducao: dados.loteMinimoProducao != null && dados.loteMinimoProducao !== '' && Number(dados.loteMinimoProducao) > 0 ? Number(dados.loteMinimoProducao) : undefined,
      roleIdProducaoPadrao: dados.roleIdProducaoPadrao ? String(dados.roleIdProducaoPadrao) : undefined,
      instrucoesProducao: dados.instrucoesProducao ? String(dados.instrucoesProducao).trim() : undefined,
      vendasCount: Number(dados.vendasCount) || 0,
      atualizadoEm: new Date().toISOString(),
    };

    produtos.push(novoProduto);

    try {
      const supabase = getSupabase();
      if (supabase) {
        const rowProduto: Record<string, any> = {
          id: novoProduto.id,
          empresa_id: novoProduto.empresaId,
          codigo: novoProduto.codigo,
          codigo_barras: novoProduto.codigoBarras || null,
          nome: novoProduto.nome,
          marca: novoProduto.marca,
          unidade_medida: novoProduto.unidadeMedida,
          categoria: novoProduto.categoria,
          tipo_item: novoProduto.tipoItem,
          tipo_vasilhame: novoProduto.tipoVasilhame,
          preco_custo: novoProduto.precoCusto,
          preco_recarga: novoProduto.precoRecarga,
          preco_completo: novoProduto.precoCompleto,
          preco_balcao: novoProduto.precoBalcao ?? null,
          preco_atacado: novoProduto.precoAtacado ?? null,
          qtd_minima_atacado: novoProduto.qtdMinimaAtacado ?? null,
          precos_tabelas: novoProduto.precosTabelas ?? {},
          estoque_cheio: novoProduto.estoqueCheio,
          estoque_atual: novoProduto.estoqueCheio,
          estoque_vazio: novoProduto.estoqueVazio,
          estoque_minimo: novoProduto.estoqueMinimo,
          imagem_url: novoProduto.imagemUrl || null,
          descricao: novoProduto.descricao || null,
          exibir_no_catalogo: novoProduto.exibirNoCatalogo ?? true,
          permite_venda_casco: novoProduto.permiteVendaCasco ?? false,
          mais_utilizado: novoProduto.maisUtilizado ?? false,
          eh_combo: novoProduto.ehCombo ?? false,
          itens_combo: novoProduto.itensCombo ?? null,
          gera_op_automatica: novoProduto.geraOpAutomatica ?? false,
          rendimento_receita: novoProduto.rendimentoReceita ?? 1,
          lote_minimo_producao: novoProduto.loteMinimoProducao ?? null,
          role_id_producao_padrao: novoProduto.roleIdProducaoPadrao || null,
          instrucoes_producao: novoProduto.instrucoesProducao || null,
          ativo: true,
        };
        const { error: prodErr } = await supabase.from('produtos').upsert([rowProduto]);
        if (prodErr) console.warn('[Supabase Sync] Erro upsert produto:', prodErr.message);
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro produto:', err?.message || err);
    }

    res.status(201).json(novoProduto);
  });

  app.put('/api/produtos/:id', requirePermission('acessarCadastros', 'ajustarEstoque'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const dados = req.body;
    const prod = produtos.find((p) => p.id === id);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });
    if (empId && prod.empresaId && prod.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    if (dados.nome !== undefined) prod.nome = dados.nome;
    if (dados.codigo !== undefined) {
      const codigoInformado = normalizarCodigoProduto(dados.codigo);
      if (codigoInformado) {
        if (codigoProdutoDuplicado(codigoInformado, prod.empresaId || empId || 'emp1', prod.id)) {
          return res.status(409).json({ error: 'Já existe um produto com este código.' });
        }
        prod.codigo = codigoInformado;
      }
    }
    if (dados.codigoBarras !== undefined) prod.codigoBarras = dados.codigoBarras ? String(dados.codigoBarras).trim() : undefined;
    if (dados.marca !== undefined) prod.marca = dados.marca;
    if (dados.unidadeMedida !== undefined) prod.unidadeMedida = dados.unidadeMedida;
    if (dados.categoria !== undefined) prod.categoria = dados.categoria;
    if (dados.tipoItem !== undefined) prod.tipoItem = dados.tipoItem;
    if (dados.tipoVasilhame !== undefined) prod.tipoVasilhame = dados.tipoVasilhame;
    if (dados.precoCusto !== undefined) prod.precoCusto = Number(dados.precoCusto);
    if (dados.precoRecarga !== undefined) prod.precoRecarga = Number(dados.precoRecarga);
    if (dados.precoCompleto !== undefined) prod.precoCompleto = Number(dados.precoCompleto);
    if (dados.precoBalcao !== undefined) {
      prod.precoBalcao = dados.precoBalcao === null || dados.precoBalcao === '' ? undefined : Number(dados.precoBalcao);
    }
    if (dados.precoAtacado !== undefined) {
      prod.precoAtacado = dados.precoAtacado === null || dados.precoAtacado === '' ? undefined : Number(dados.precoAtacado);
    }
    if (dados.qtdMinimaAtacado !== undefined) {
      prod.qtdMinimaAtacado = dados.qtdMinimaAtacado === null || dados.qtdMinimaAtacado === '' ? undefined : Number(dados.qtdMinimaAtacado);
    }
    if (dados.precosTabelas !== undefined) {
      prod.precosTabelas =
        dados.precosTabelas && typeof dados.precosTabelas === 'object'
          ? { ...(prod.precosTabelas || {}), ...dados.precosTabelas }
          : undefined;
    }
    if (dados.estoqueCheio !== undefined) {
      prod.estoqueCheio = Math.max(0, Number(dados.estoqueCheio));
      prod.estoqueAtual = prod.estoqueCheio;
    } else if (dados.estoqueAtual !== undefined) {
      prod.estoqueAtual = Math.max(0, Number(dados.estoqueAtual));
      prod.estoqueCheio = prod.estoqueAtual;
    }
    if (dados.estoqueVazio !== undefined) prod.estoqueVazio = Math.max(0, Number(dados.estoqueVazio));
    if (dados.estoqueMinimo !== undefined) prod.estoqueMinimo = Math.max(0, Number(dados.estoqueMinimo));
    if (dados.imagemUrl !== undefined) prod.imagemUrl = dados.imagemUrl ? String(dados.imagemUrl).trim() : undefined;
    if (dados.descricao !== undefined) prod.descricao = dados.descricao ? String(dados.descricao).trim() : undefined;
    if (dados.exibirNoCatalogo !== undefined) prod.exibirNoCatalogo = Boolean(dados.exibirNoCatalogo);
    if (dados.permiteVendaCasco !== undefined) prod.permiteVendaCasco = Boolean(dados.permiteVendaCasco);
    if (dados.maisUtilizado !== undefined) prod.maisUtilizado = Boolean(dados.maisUtilizado);
    if (dados.ehCombo !== undefined) prod.ehCombo = Boolean(dados.ehCombo);
    if (dados.itensCombo !== undefined) prod.itensCombo = Array.isArray(dados.itensCombo) ? dados.itensCombo : undefined;
    if (dados.geraOpAutomatica !== undefined) prod.geraOpAutomatica = Boolean(dados.geraOpAutomatica);
    if (dados.rendimentoReceita !== undefined) {
      prod.rendimentoReceita = dados.rendimentoReceita != null && Number(dados.rendimentoReceita) > 0 ? Number(dados.rendimentoReceita) : 1;
    }
    if (dados.loteMinimoProducao !== undefined) {
      prod.loteMinimoProducao = dados.loteMinimoProducao != null && dados.loteMinimoProducao !== '' && Number(dados.loteMinimoProducao) > 0 ? Number(dados.loteMinimoProducao) : undefined;
    }
    if (dados.roleIdProducaoPadrao !== undefined) {
      prod.roleIdProducaoPadrao = dados.roleIdProducaoPadrao ? String(dados.roleIdProducaoPadrao) : undefined;
    }
    if (dados.instrucoesProducao !== undefined) {
      prod.instrucoesProducao = dados.instrucoesProducao ? String(dados.instrucoesProducao).trim() : undefined;
    }
    prod.atualizadoEm = new Date().toISOString();

    try {
      const supabase = getSupabase();
      if (supabase) {
        const { error: prodErr } = await supabase.from('produtos').update({
          nome: prod.nome,
          codigo: prod.codigo,
          codigo_barras: prod.codigoBarras || null,
          marca: prod.marca,
          unidade_medida: prod.unidadeMedida,
          categoria: prod.categoria,
          tipo_item: prod.tipoItem,
          tipo_vasilhame: prod.tipoVasilhame,
          preco_custo: prod.precoCusto,
          preco_recarga: prod.precoRecarga,
          preco_completo: prod.precoCompleto,
          preco_balcao: prod.precoBalcao ?? null,
          preco_atacado: prod.precoAtacado ?? null,
          qtd_minima_atacado: prod.qtdMinimaAtacado ?? null,
          precos_tabelas: prod.precosTabelas ?? {},
          estoque_cheio: prod.estoqueCheio,
          estoque_atual: prod.estoqueCheio,
          estoque_vazio: prod.estoqueVazio,
          estoque_minimo: prod.estoqueMinimo,
          imagem_url: prod.imagemUrl || null,
          descricao: prod.descricao || null,
          exibir_no_catalogo: prod.exibirNoCatalogo ?? true,
          permite_venda_casco: prod.permiteVendaCasco ?? false,
          mais_utilizado: prod.maisUtilizado ?? false,
          eh_combo: prod.ehCombo ?? false,
          itens_combo: prod.itensCombo ?? null,
          gera_op_automatica: prod.geraOpAutomatica ?? false,
          rendimento_receita: prod.rendimentoReceita ?? 1,
          lote_minimo_producao: prod.loteMinimoProducao ?? null,
          role_id_producao_padrao: prod.roleIdProducaoPadrao || null,
          instrucoes_producao: prod.instrucoesProducao || null,
          atualizado_em: prod.atualizadoEm,
        }).eq('id', id);
        if (prodErr) console.warn('[Supabase Sync] Erro update produto:', prodErr.message);
      }
    } catch (err: any) {}

    res.json(prod);
  });

  app.put('/api/produtos/:id/toggle-favorito', requirePermission('acessarCadastros', 'ajustarEstoque', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const prod = produtos.find((p) => p.id === id);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });
    if (empId && prod.empresaId && prod.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    prod.maisUtilizado = !prod.maisUtilizado;
    prod.atualizadoEm = new Date().toISOString();
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('produtos').update({
          mais_utilizado: prod.maisUtilizado,
          atualizado_em: prod.atualizadoEm,
        }).eq('id', id);
      }
    } catch (err: any) {
      console.warn('[Supabase Toggle Favorito] Erro:', err?.message || err);
    }
    res.json(prod);
  });

  // Batch ERP Product Import API
  const handleImportacaoProdutos = async (req: any, res: any) => {
    const itens = req.body.itens || req.body.produtos;
    const modoSubstituir = req.body.modoSubstituir;
    const empId = getTargetEmpresaId(req) || 'emp1';

    if (!Array.isArray(itens) || itens.length === 0) {
      return res.status(400).json({ error: 'Lista de produtos para importação está vazia ou inválida.' });
    }

    if (modoSubstituir) {
      // Se solicitado modo substituir, remove apenas produtos da empresa ativa
      for (let i = produtos.length - 1; i >= 0; i--) {
        if ((produtos[i].empresaId || 'emp1') === empId) {
          produtos.splice(i, 1);
        }
      }
    }

    let adicionados = 0;
    let atualizados = 0;
    const produtosAfetados: Produto[] = [];
    const agoraIso = new Date().toISOString();

    itens.forEach((item: any) => {
      if (!item.nome) return;

      const nomeLimpo = String(item.nome).trim();
      const codigoLimpo = item.codigo ? String(item.codigo).trim().toUpperCase() : '';

      // Tenta achar por código ou nome aproximado dentro da mesma empresa
      const prodExistente = produtos.find(
        (p) => (p.empresaId || 'emp1') === empId && ((codigoLimpo && p.codigo.toUpperCase() === codigoLimpo) || p.nome.toLowerCase() === nomeLimpo.toLowerCase())
      );

      const precoRecarga =
        typeof item.precoRecarga === 'number'
          ? item.precoRecarga
          : typeof item.preco === 'number'
          ? item.preco
          : parseFloat(String(item.preco || item.precoRecarga || 0).replace(',', '.')) || 0;

      const precoCompleto =
        typeof item.precoCompleto === 'number'
          ? item.precoCompleto
          : Number.isFinite(Number(item.precoCompleto)) && item.precoCompleto !== undefined && item.precoCompleto !== ''
          ? Number(item.precoCompleto)
          : precoRecarga;

      const categoria = item.categoria || 'CONVENIENCIA';
      const tipoVasilhame = item.tipoVasilhame || 'NENHUM';
      const unidadeMedida = item.unidadeMedida || 'UN';
      const marca = item.marca || 'Conveniência';
      const rawEstoque = item.estoqueCheio ?? item.estoqueAtual ?? item.estoque;
      const estoqueInformado = rawEstoque !== undefined && rawEstoque !== null && rawEstoque !== '' ? Math.max(0, Number(rawEstoque) || 0) : 0;

      if (prodExistente) {
        prodExistente.nome = nomeLimpo;
        if (item.codigoBarras !== undefined) prodExistente.codigoBarras = item.codigoBarras ? String(item.codigoBarras).trim() : undefined;
        if (item.marca) prodExistente.marca = marca;
        if (item.unidadeMedida) prodExistente.unidadeMedida = unidadeMedida;
        if (item.categoria) prodExistente.categoria = categoria;
        if (item.tipoItem) prodExistente.tipoItem = item.tipoItem;
        if (item.tipoVasilhame) prodExistente.tipoVasilhame = tipoVasilhame;
        if (typeof item.precoCusto === 'number') prodExistente.precoCusto = item.precoCusto;
        prodExistente.precoRecarga = precoRecarga;
        prodExistente.precoCompleto = precoCompleto;
        if (item.precoBalcao !== undefined) prodExistente.precoBalcao = Number(item.precoBalcao) || undefined;
        if (item.precoAtacado !== undefined) prodExistente.precoAtacado = Number(item.precoAtacado) || undefined;
        if (item.qtdMinimaAtacado !== undefined) prodExistente.qtdMinimaAtacado = Number(item.qtdMinimaAtacado) || undefined;
        if (rawEstoque !== undefined && rawEstoque !== null && rawEstoque !== '') {
          prodExistente.estoqueCheio = estoqueInformado;
          prodExistente.estoqueAtual = estoqueInformado;
        }
        if (typeof item.estoqueVazio === 'number') prodExistente.estoqueVazio = Math.max(0, item.estoqueVazio);
        if (typeof item.estoqueMinimo === 'number') prodExistente.estoqueMinimo = Math.max(0, item.estoqueMinimo);
        if (typeof item.permiteVendaCasco === 'boolean') prodExistente.permiteVendaCasco = item.permiteVendaCasco;
        if (typeof item.maisUtilizado === 'boolean') prodExistente.maisUtilizado = item.maisUtilizado;
        prodExistente.atualizadoEm = agoraIso;
        produtosAfetados.push(prodExistente);
        atualizados++;
      } else {
        const novoProduto: Produto = {
          id: `prod_erp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          empresaId: empId,
          codigo: codigoLimpo || `ERP-${Math.floor(10000 + Math.random() * 90000)}`,
          codigoBarras: item.codigoBarras ? String(item.codigoBarras).trim() : undefined,
          nome: nomeLimpo,
          marca,
          tipoItem: item.tipoItem || (tipoVasilhame !== 'NENHUM' ? 'PRODUTO_FINAL' : 'REVENDA'),
          unidadeMedida,
          categoria,
          tipoVasilhame,
          precoCusto: Number(item.precoCusto) || 0,
          precoRecarga,
          precoCompleto,
          precoBalcao: item.precoBalcao != null ? Number(item.precoBalcao) : undefined,
          precoAtacado: item.precoAtacado != null ? Number(item.precoAtacado) : undefined,
          qtdMinimaAtacado: item.qtdMinimaAtacado != null ? Number(item.qtdMinimaAtacado) : undefined,
          estoqueAtual: estoqueInformado,
          estoqueCheio: estoqueInformado,
          estoqueVazio: Math.max(0, Number(item.estoqueVazio ?? 0) || 0),
          estoqueMinimo: Math.max(0, Number(item.estoqueMinimo ?? 5) || 0),
          permiteVendaCasco: item.permiteVendaCasco ?? (tipoVasilhame !== 'NENHUM'),
          maisUtilizado: Boolean(item.maisUtilizado),
          vendasCount: 0,
          atualizadoEm: agoraIso,
        };
        produtos.push(novoProduto);
        produtosAfetados.push(novoProduto);
        adicionados++;
      }
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        if (modoSubstituir) {
          await supabase.from('produtos').delete().eq('empresa_id', empId);
        }
        if (produtosAfetados.length > 0) {
          const rows = produtosAfetados.map((p) => ({
            id: p.id,
            empresa_id: p.empresaId || empId,
            codigo: p.codigo,
            codigo_barras: p.codigoBarras || null,
            nome: p.nome,
            marca: p.marca,
            tipo_item: p.tipoItem || 'REVENDA',
            unidade_medida: p.unidadeMedida,
            categoria: p.categoria,
            tipo_vasilhame: p.tipoVasilhame,
            preco_custo: p.precoCusto || 0,
            preco_recarga: p.precoRecarga,
            preco_completo: p.precoCompleto,
            preco_balcao: p.precoBalcao ?? null,
            preco_atacado: p.precoAtacado ?? null,
            qtd_minima_atacado: p.qtdMinimaAtacado ?? null,
            estoque_cheio: p.estoqueCheio,
            estoque_atual: p.estoqueCheio,
            estoque_vazio: p.estoqueVazio,
            estoque_minimo: p.estoqueMinimo,
            permite_venda_casco: p.permiteVendaCasco ?? false,
            mais_utilizado: p.maisUtilizado ?? false,
            ativo: true,
            atualizado_em: agoraIso,
          }));
          const { error: importErr } = await supabase.from('produtos').upsert(rows);
          if (importErr) console.warn('[Supabase Importacao Produtos] Erro:', importErr.message);
        }
      }
    } catch (err: any) {
      console.warn('[Supabase Importacao Produtos] Erro:', err?.message || err);
    }

    const prodsTenant = produtos.filter((p) => (p.empresaId || 'emp1') === empId);
    res.json({
      sucesso: true,
      mensagem: `Importação concluída: ${adicionados} adicionados, ${atualizados} atualizados.`,
      adicionados,
      atualizados,
      totalCatalogo: prodsTenant.length,
      produtos: prodsTenant,
    });
  };

  app.post('/api/produtos/importar', requireModule('importador_erp'), requirePermission('importarErp'), handleImportacaoProdutos);
  app.post('/api/produtos/importar-erp', requireModule('importador_erp'), requirePermission('importarErp'), handleImportacaoProdutos);

  app.delete('/api/produtos/:id', requirePermission('acessarCadastros', 'ajustarEstoque'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = produtos.findIndex((p) => p.id === id);
    if (index === -1) return res.status(404).json({ error: 'Produto não encontrado' });
    if (empId && produtos[index].empresaId && produtos[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    produtos.splice(index, 1);
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('produtos').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true });
  });

  app.put('/api/produtos/:id/estoque', requireAnyModule('estoque', 'vasilhames'), requirePermission('ajustarEstoque'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const { estoqueCheio, estoqueVazio, motivo, usuarioResponsavel } = req.body;
    const prod = produtos.find((p) => p.id === id);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });
    if (empId && prod.empresaId && prod.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    const deltaCheio = typeof estoqueCheio === 'number' ? estoqueCheio - prod.estoqueCheio : 0;
    const deltaVazio = typeof estoqueVazio === 'number' ? estoqueVazio - prod.estoqueVazio : 0;

    await registrarMovimentacaoEstoque({
      produtoId: prod.id,
      empresaId: prod.empresaId || empId || 'emp1',
      tipoMovimentacao: 'AJUSTE_MANUAL',
      deltaCheio,
      deltaVazio,
      usuarioResponsavel: usuarioResponsavel || (req as any).user?.nome || 'Gerência',
      motivo: motivo || 'Ajuste direto no painel de produtos',
    });

    res.json(prod);
  });

  // 3.1 Histórico & Ledger de Movimentações de Estoque e Vasilhames
  app.get('/api/estoque/movimentacoes', requireAnyModule('estoque', 'vasilhames'), requirePermission('ajustarEstoque', 'verDashboardGerencial'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const { produtoId, tipoVasilhame, tipoMovimentacao } = req.query as {
      produtoId?: string;
      tipoVasilhame?: string;
      tipoMovimentacao?: string;
    };

    let lista = empId ? movimentacoesEstoque.filter((m) => (m.empresaId || 'emp1') === empId) : [...movimentacoesEstoque];
    if (produtoId) lista = lista.filter((m) => m.produtoId === produtoId);
    if (tipoVasilhame) lista = lista.filter((m) => m.tipoVasilhame === tipoVasilhame);
    if (tipoMovimentacao) lista = lista.filter((m) => m.tipoMovimentacao === tipoMovimentacao);

    res.json(lista);
  });

  // 3.2 Ajuste Manual / Entrada de Carga de Vasilhames & Gás
  app.post('/api/estoque/ajustar', requireAnyModule('estoque', 'vasilhames'), requirePermission('ajustarEstoque'), async (req, res) => {
    const { produtoId, tipoMovimentacao, operacao, direcao, quantidadeCheio, quantidadeVazio, motivo, usuarioResponsavel } = req.body;
    const empId = getTargetEmpresaId(req);
    const prod = produtos.find((p) => p.id === produtoId);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });
    if (empId && prod.empresaId && prod.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    const qtdCheio = Number(quantidadeCheio) || 0;
    const qtdVazio = Number(quantidadeVazio) || 0;
    const opNorm = String(operacao || '').trim().toUpperCase();
    const dirNorm = String(direcao || '').trim().toUpperCase();
    const tipoNorm = String(tipoMovimentacao || 'AJUSTE_MANUAL').trim().toUpperCase();

    let deltaCheio = 0;
    let deltaVazio = 0;

    if (typeof req.body?.deltaCheio === 'number' || typeof req.body?.deltaVazio === 'number') {
      deltaCheio = Number(req.body.deltaCheio || 0);
      deltaVazio = Number(req.body.deltaVazio || 0);
    } else if (opNorm === 'DEFINIR' || opNorm === 'CONTAGEM' || dirNorm === 'DEFINIR') {
      deltaCheio = quantidadeCheio !== undefined ? qtdCheio - (prod.estoqueCheio ?? 0) : 0;
      deltaVazio = quantidadeVazio !== undefined ? qtdVazio - (prod.estoqueVazio ?? 0) : 0;
    } else if (tipoNorm === 'ENTRADA' && dirNorm !== 'SUBTRAIR' && opNorm !== 'SUBTRAIR') {
      // Entrada de carga: entram cheios e saem vazios devolvidos à envasadora
      deltaCheio = Math.abs(qtdCheio);
      deltaVazio = -Math.abs(qtdVazio);
    } else if (tipoNorm === 'DEVOLUCAO_AVARIA' || tipoNorm === 'PERDA' || tipoNorm === 'SAIDA_VENDA' || tipoNorm === 'CONSUMO_PRODUCAO' || dirNorm === 'SUBTRAIR' || opNorm === 'SUBTRAIR' || opNorm === 'SAIDA' || opNorm === 'REMOVER') {
      // Descarte de avaria / perda / subtração: nunca soma vazios nem cheios
      deltaCheio = -Math.abs(qtdCheio);
      deltaVazio = -Math.abs(qtdVazio);
    } else if (dirNorm === 'SOMAR' || opNorm === 'SOMAR' || opNorm === 'ADICIONAR' || opNorm === 'ENTRADA') {
      deltaCheio = Math.abs(qtdCheio);
      deltaVazio = Math.abs(qtdVazio);
    } else {
      deltaCheio = qtdCheio;
      deltaVazio = qtdVazio;
    }

    const mov = await registrarMovimentacaoEstoque({
      produtoId: prod.id,
      empresaId: prod.empresaId || empId || 'emp1',
      tipoMovimentacao: (tipoMovimentacao || 'AJUSTE_MANUAL') as TipoMovimentacaoEstoque,
      deltaCheio,
      deltaVazio,
      usuarioResponsavel: usuarioResponsavel || (req as any).user?.nome || 'Gerência',
      motivo: motivo || 'Ajuste manual de estoque',
    });

    res.json({ sucesso: true, produto: prod, movimentacao: mov });
  });

  // 3.3 Ficha Técnica / Estrutura de Produtos (BOM)
  app.get('/api/produtos/:id/estrutura', requireModule('producao'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const itens = produtosEstruturas.filter(
      (e) => e.produtoPaiId === id && (!empId || belongsToTenant(e.empresaId, empId))
    ).map((it) => {
      const ins = produtos.find((p) => p.id === it.insumoId && belongsToTenant(p.empresaId, it.empresaId || empId));
      return {
        ...it,
        insumoNome: ins ? ins.nome : it.insumoNome || 'Insumo',
        custoEstimado: ins ? (ins.precoCusto || ins.precoRecarga || 0) * it.quantidadeNecessaria : it.custoEstimado
      };
    });
    res.json(itens);
  });

  app.post('/api/produtos/:id/estrutura', requireModule('producao'), requirePermission('emitirPedidos', 'ajustarEstoque'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req) || 'emp1';
    const { itens } = req.body;

    const prodPai = produtos.find((p) => p.id === id);
    if (!prodPai) {
      return res.status(404).json({ error: 'Produto não encontrado' });
    }
    if (!belongsToTenant(prodPai.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    if (!Array.isArray(itens)) {
      return res.status(400).json({ error: 'Array de itens da estrutura é obrigatório' });
    }

    // Remove estrutura anterior do produto em memória
    produtosEstruturas = produtosEstruturas.filter(
      (e) => e.produtoPaiId !== id || !belongsToTenant(e.empresaId, empId)
    );

    const novosItens: ItemEstruturaProduto[] = itens.map((it: any, idx: number) => {
      const rendLote = Math.max(0.0001, Number(it.rendimentoLote ?? prodPai.rendimentoReceita ?? 1) || 1);
      const perdaPct = Math.max(0, Number(it.perdaPercentual ?? 0) || 0);
      const bruta = it.quantidadeBrutaLote != null ? Number(it.quantidadeBrutaLote) : Number(it.quantidadeNecessaria) * rendLote;
      const qtdUnit = it.quantidadeNecessaria != null && Number(it.quantidadeNecessaria) > 0
        ? Number(it.quantidadeNecessaria)
        : Number(((bruta / rendLote) * (1 + perdaPct / 100)).toFixed(4));
      return {
        id: it.id || `est_${id}_${Date.now()}_${idx}`,
        empresaId: empId,
        produtoPaiId: id,
        insumoId: it.insumoId,
        quantidadeNecessaria: qtdUnit || 1,
        quantidadeBrutaLote: bruta,
        rendimentoLote: rendLote,
        perdaPercentual: perdaPct,
        unidadeMedida: it.unidadeMedida || 'UN',
        custoEstimado: Number(it.custoEstimado) || 0,
        criadoEm: new Date().toISOString()
      };
    });

    produtosEstruturas.push(...novosItens);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('produtos_estruturas')
          .delete()
          .eq('produto_pai_id', id)
          .eq('empresa_id', empId);
        if (novosItens.length > 0) {
          await supabase.from('produtos_estruturas').insert(novosItens.map((ni) => ({
            id: ni.id,
            empresa_id: ni.empresaId,
            produto_pai_id: ni.produtoPaiId,
            insumo_id: ni.insumoId,
            quantidade_necessaria: ni.quantidadeNecessaria,
            quantidade_bruta_lote: ni.quantidadeBrutaLote ?? null,
            rendimento_lote: ni.rendimentoLote ?? 1,
            perda_percentual: ni.perdaPercentual ?? 0,
            unidade_medida: ni.unidadeMedida,
            custo_estimado: ni.custoEstimado
          })));
        }
      }
    } catch (e: any) {
      console.warn('[Supabase Sync Estrutura] Erro:', e?.message || e);
    }

    res.json({ sucesso: true, estrutura: novosItens });
  });

  // 3.4 Ordens de Produção (OP)
  app.get('/api/producao/ordens', requireModule('producao'), async (req, res) => {
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshRoles(), getFreshUserRoleAssignments(), getFreshUsuarios()]);
    const lista = empId ? ordensProducao.filter((op) => (op.empresaId || 'emp1') === empId) : [...ordensProducao];
    const enriquecidas = lista.map((op) => {
      const role = op.roleId ? roles.find((r) => r.id === op.roleId && belongsToTenant(r.empresaId, op.empresaId)) : undefined;
      // Para OPs concluídas/canceladas, resolve o ocupante na data de conclusão/referência; para abertas, usa agora
      const targetDate =
        op.status === 'CONCLUIDA' || op.status === 'CANCELADA'
          ? op.concluidoEm || op.dataPrevisaoEntrega || op.criadoEm
          : new Date().toISOString();
      const holder = op.roleId ? getRoleHolderAtDate(op.roleId, targetDate, op.empresaId) : null;
      const executorUser = op.executedByUserId ? usuarios.find((u) => u.id === op.executedByUserId) : undefined;

      return {
        ...op,
        roleName: role?.name || op.roleName,
        responsibleUserId: holder?.userId || op.responsavelId,
        responsibleUserName: holder?.userName || op.responsavelNome || (op.roleId ? 'Cargo vago' : undefined),
        responsibleAssignmentType: holder?.assignmentType,
        executedByUserName: executorUser?.nome,
        insumos: ordensProducaoInsumos.filter((ins) => ins.ordemProducaoId === op.id),
      };
    });
    res.json(enriquecidas);
  });

  app.get('/api/producao/produtos-com-composicao', requireModule('producao'), async (req, res) => {
    const empId = getTargetEmpresaId(req);
    const ids = [
      ...new Set(
        produtosEstruturas
          .filter((item) => (!empId || belongsToTenant(item.empresaId, empId)) && Number(item.quantidadeNecessaria) > 0)
          .map((item) => item.produtoPaiId)
      ),
    ];
    res.json({ ids });
  });

  app.post('/api/producao/ordens', requireModule('producao'), requirePermission('emitirPedidos', 'ajustarEstoque'), async (req: any, res) => {
    try {
      const empId = getTargetEmpresaId(req) || 'emp1';
      const {
        produtoId,
        quantidadePlanejada,
        unidadeMedida = 'CENTO',
        dataPrevisaoEntrega,
        tipoOrigem = 'SOB_ENCOMENDA',
        pedidoId,
        clienteId,
        clienteNome,
        observacoes,
        roleId,
        responsavelNome = 'Cozinha / Produção'
      } = req.body;

      const prod = produtos.find((p) => p.id === produtoId && belongsToTenant(p.empresaId, empId));
      if (!prod) {
        return res.status(404).json({ error: 'Produto acabado / a produzir não encontrado' });
      }

      const receitas = produtosEstruturas.filter((e) => e.produtoPaiId === prod.id && belongsToTenant(e.empresaId, empId));
      if (receitas.length === 0) {
        return res.status(400).json({ error: 'Só é possível gerar ordem de produção para produtos que possuem composição.' });
      }

      const roleIdEfetivo = roleId || prod.roleIdProducaoPadrao || undefined;
      const selectedRole = roleIdEfetivo ? roles.find((r) => r.id === roleIdEfetivo && r.empresaId === empId) : undefined;
      const holder = selectedRole ? getRoleHolderAtDate(selectedRole.id, new Date(), empId) : null;
      const obsEfetiva = (observacoes && String(observacoes).trim()) || prod.instrucoesProducao || '';

      const numeroOp = await gerarProximoNumeroOp(empId);
      const opId = `op_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const qtdPlan = Math.max(0.01, Number(quantidadePlanejada) || 1);

      const novaOp: OrdemProducao = {
        id: opId,
        empresaId: empId,
        numeroOp,
        pedidoId: pedidoId || undefined,
        clienteId: clienteId || undefined,
        clienteNome:
          clienteNome ||
          (clienteId ? clientes.find((c) => c.id === clienteId && belongsToTenant(c.empresaId, empId))?.nome : undefined),
        produtoId: prod.id,
        produtoNome: prod.nome,
        quantidadePlanejada: qtdPlan,
        quantidadeProduzida: 0,
        unidadeMedida: prod.unidadeMedida || unidadeMedida || 'UN',
        dataPrevisaoEntrega: dataPrevisaoEntrega || undefined,
        status: 'PLANEJADA',
        tipoOrigem,
        roleId: selectedRole?.id,
        roleName: selectedRole?.name,
        responsibleUserId: holder?.userId,
        responsibleUserName: holder?.userName || (selectedRole ? 'Cargo vago' : responsavelNome),
        responsibleAssignmentType: holder?.assignmentType,
        responsavelId: holder?.userId || req.user?.id,
        responsavelNome: selectedRole ? `${selectedRole.name}${holder ? ` (${holder.userName})` : ''}` : responsavelNome,
        createdByUserId: req.user?.id,
        observacoes: obsEfetiva,
        criadoEm: new Date().toISOString()
      };

      const insumosOp: InsumoOrdemProducao[] = receitas.map((r, idx) => {
        const insumoProd = produtos.find((p) => p.id === r.insumoId && belongsToTenant(p.empresaId, empId));
        return {
          id: `op_ins_${opId}_${idx}`,
          empresaId: empId,
          ordemProducaoId: opId,
          insumoId: r.insumoId,
          insumoNome: insumoProd ? insumoProd.nome : 'Ingrediente',
          quantidadeNecessaria: Number((r.quantidadeNecessaria * qtdPlan).toFixed(4)),
          quantidadeUtilizada: 0,
          unidadeMedida: r.unidadeMedida,
          baixado: false
        };
      });

      // Ao abrir a OP (PLANEJADA), insumos já ficam comprometidos — valida disponibilidade agora
      if (insumosOp.length > 0) {
        const checkInsumos = validarDisponibilidadeItens(
          insumosOp.map((ins) => ({
            produtoId: ins.insumoId,
            quantidade: ins.quantidadeNecessaria,
            nomeProduto: ins.insumoNome,
          })),
          produtos.filter((p) => belongsToTenant(p.empresaId, empId)),
          montarFonteCompromisso({
            empId,
            pedidos,
            ordensProducao,
            ordensProducaoInsumos,
            belongsToTenant,
          })
        );
        if (!checkInsumos.ok) {
          return res.status(409).json({
            error: `Insumos insuficientes para abrir a OP: ${checkInsumos.erros.join(' ')}`,
            codigo: 'ESTOQUE_INSUFICIENTE',
            detalhes: checkInsumos.detalhes,
          });
        }
      }

      ordensProducao.unshift(novaOp);
      ordensProducaoInsumos.push(...insumosOp);

      try {
        const supabase = getSupabase();
        if (supabase) {
          await supabase.from('ordens_producao').insert([{
            id: novaOp.id,
            empresa_id: novaOp.empresaId,
            numero_op: novaOp.numeroOp,
            pedido_id: novaOp.pedidoId || null,
            cliente_id: novaOp.clienteId || null,
            cliente_nome: novaOp.clienteNome || null,
            produto_id: novaOp.produtoId,
            produto_nome: novaOp.produtoNome,
            quantidade_planejada: novaOp.quantidadePlanejada,
            quantidade_produzida: 0,
            unidade_medida: novaOp.unidadeMedida,
            data_previsao_entrega: novaOp.dataPrevisaoEntrega || null,
            status: novaOp.status,
            tipo_origem: novaOp.tipoOrigem,
            role_id: novaOp.roleId || null,
            responsavel_id: novaOp.responsavelId || null,
            responsavel_nome: novaOp.responsavelNome || null,
            created_by_user_id: novaOp.createdByUserId || null,
            observacoes: novaOp.observacoes || '',
            criado_em: novaOp.criadoEm
          }]);

          if (insumosOp.length > 0) {
            await supabase.from('ordens_producao_insumos').insert(insumosOp.map((ins) => ({
              id: ins.id,
              empresa_id: novaOp.empresaId,
              ordem_producao_id: ins.ordemProducaoId,
              insumo_id: ins.insumoId,
              insumo_nome: ins.insumoNome,
              quantidade_necessaria: ins.quantidadeNecessaria,
              quantidade_utilizada: 0,
              unidade_medida: ins.unidadeMedida,
              baixado: false
            })));
          }
        }
      } catch (e: any) {
        console.warn('[Supabase OP Insert] Erro:', e?.message || e);
      }

      res.status(201).json({ ...novaOp, insumos: insumosOp });
    } catch (err: any) {
      console.error('[OP Create] Erro:', err);
      res.status(500).json({ error: err.message || 'Erro ao criar Ordem de Produção' });
    }
  });

  app.put('/api/producao/ordens/:id/status', requireModule('producao'), requirePermission('emitirPedidos', 'ajustarEstoque'), async (req, res) => {
    const { id } = req.params;
    const { status, quantidadeProduzida } = req.body;
    const empId = getTargetEmpresaId(req);
    const op = ordensProducao.find((o) => o.id === id && (!empId || belongsToTenant(o.empresaId, empId)));

    if (!op) return res.status(404).json({ error: 'Ordem de Produção não encontrada' });

    const proximos = TRANSICOES_OP[op.status] || [];
    if (!proximos.includes(status)) {
      return res.status(400).json({
        error:
          op.status === 'CONCLUIDA'
            ? 'Esta Ordem de Produção já foi concluída e não pode ser alterada.'
            : op.status === 'CANCELADA'
            ? 'Ordem de Produção cancelada não pode ter o status alterado.'
            : `Não é possível passar de ${op.status} para ${status}.`,
      });
    }

    op.status = status;
    op.executedByUserId = (req as any).user?.id || op.executedByUserId;
    if (status === 'EM_PREPARO' && !op.iniciadoEm) {
      op.iniciadoEm = new Date().toISOString();
    }

    const insumos = ordensProducaoInsumos.filter((ins) => ins.ordemProducaoId === op.id);
    if (status === 'CONCLUIDA') {
      op.concluidoEm = new Date().toISOString();
      const qtdFinal = Number(quantidadeProduzida) > 0 ? Number(quantidadeProduzida) : op.quantidadePlanejada;
      op.quantidadeProduzida = qtdFinal;

      // 1. Dá baixa automática nos insumos apenas via registrarMovimentacaoEstoque (se habilitado na empresa)
      const empOp = empresas.find((e) => e.id === op.empresaId);
      if (empOp?.configuracoes?.baixarInsumosAoConcluirOp !== false) {
        for (const ins of insumos) {
        if (!ins.baixado) {
          ins.baixado = true;
          ins.empresaId = ins.empresaId || op.empresaId;
          ins.quantidadeUtilizada = ins.quantidadeNecessaria;
          const insProd = produtos.find((p) => p.id === ins.insumoId && belongsToTenant(p.empresaId, op.empresaId));
          if (insProd) {
            const qtdEstoque = quantidadeNaUnidadeEstoque(
              ins.quantidadeNecessaria,
              ins.unidadeMedida,
              insProd.unidadeMedida
            );
            if (qtdEstoque > 0) {
              await registrarMovimentacaoEstoque({
                produtoId: insProd.id,
                empresaId: op.empresaId,
                tipoMovimentacao: 'CONSUMO_PRODUCAO',
                deltaCheio: -qtdEstoque,
                deltaVazio: 0,
                ordemProducaoId: op.id,
                executedByUserId: op.executedByUserId,
                motivo: `Consumo na OP ${op.numeroOp} (${op.produtoNome}): ${ins.quantidadeNecessaria} ${ins.unidadeMedida}`,
                usuarioResponsavel: (req as any).user?.nome || 'Produção'
              });
            }
          }
        }
      }
      }

      // 2. Incrementa estoque do produto final acabado apenas via registrarMovimentacaoEstoque (sem dupla soma)
      const prodFinal = produtos.find((p) => p.id === op.produtoId && belongsToTenant(p.empresaId, op.empresaId));
      if (prodFinal) {
        await registrarMovimentacaoEstoque({
          produtoId: prodFinal.id,
          empresaId: op.empresaId,
          tipoMovimentacao: 'ENTRADA',
          deltaCheio: qtdFinal,
          deltaVazio: 0,
          ordemProducaoId: op.id,
          executedByUserId: op.executedByUserId,
          motivo: `Conclusão da OP ${op.numeroOp} (${qtdFinal} ${op.unidadeMedida})`,
          usuarioResponsavel: (req as any).user?.nome || 'Produção'
        });
      }
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('ordens_producao').update({
          status: op.status,
          quantidade_produzida: op.quantidadeProduzida,
          executed_by_user_id: op.executedByUserId || null,
          iniciado_em: op.iniciadoEm || null,
          concluido_em: op.concluidoEm || null
        }).eq('id', op.id);

        if (status === 'CONCLUIDA') {
          for (const ins of insumos) {
            await supabase.from('ordens_producao_insumos').update({
              baixado: ins.baixado,
              quantidade_utilizada: ins.quantidadeUtilizada,
              empresa_id: op.empresaId,
            }).eq('id', ins.id);
          }
        }
      }
    } catch (e: any) {
      console.warn('[Supabase OP Update] Erro:', e?.message || e);
    }

    res.json({
      sucesso: true,
      ordem: {
        ...op,
        insumos
      }
    });
  });

  app.delete('/api/producao/ordens/:id', requireModule('producao'), requirePermission('emitirPedidos', 'ajustarEstoque'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const op = ordensProducao.find((o) => o.id === id && (!empId || belongsToTenant(o.empresaId, empId)));
    if (!op) return res.status(404).json({ error: 'Ordem de Produção não encontrada' });
    if (op.status === 'CONCLUIDA') {
      return res.status(400).json({ error: 'Ordem concluída não pode ser cancelada: o estoque já foi movimentado.' });
    }
    if (op.status === 'CANCELADA') {
      return res.status(400).json({ error: 'Esta ordem já está cancelada.' });
    }

    op.status = 'CANCELADA';
    op.observacoes = `${op.observacoes ? `${op.observacoes} | ` : ''}Cancelada manualmente.`.trim();

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('ordens_producao').update({
          status: 'CANCELADA',
          observacoes: op.observacoes,
        }).eq('id', op.id);
      }
    } catch (e: any) {
      console.warn('[Supabase OP Cancel] Erro:', e?.message || e);
    }

    res.json({ sucesso: true, ordem: op });
  });

  // 3.5 Movimentação de Estoque Geral (Entrada/Saída/Perda/Ajuste)
  app.post('/api/estoque/movimentar', requireModule('estoque'), requirePermission('ajustarEstoque'), async (req, res) => {
    const { produtoId, tipoMovimentacao, quantidade, motivo, usuarioResponsavel } = req.body;
    const empId = getTargetEmpresaId(req);
    const prod = produtos.find((p) => p.id === produtoId && (!empId || belongsToTenant(p.empresaId, empId)));
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });

    const qtd = Number(quantidade) || 0;
    if (qtd <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero' });

    const delta = (tipoMovimentacao === 'ENTRADA' || tipoMovimentacao === 'DEVOLUCAO') ? qtd : -qtd;

    const mov = await registrarMovimentacaoEstoque({
      produtoId: prod.id,
      empresaId: prod.empresaId || empId || 'emp1',
      tipoMovimentacao: tipoMovimentacao || 'AJUSTE_MANUAL',
      deltaCheio: delta,
      deltaVazio: 0,
      usuarioResponsavel: usuarioResponsavel || (req as any).user?.nome || 'Operador',
      motivo: motivo || 'Movimentação avulsa de estoque'
    });

    res.json({ sucesso: true, produto: prod, movimentacao: mov });
  });

  // 4. Clientes (Busca rápida por telefone/nome no PDV)
  app.get('/api/clientes', async (req, res) => {
    const cList = await getFreshClientes();
    const empId = getTargetEmpresaId(req);
    const resultado = empId ? cList.filter((c) => (c.empresaId || 'emp1') === empId) : cList;
    res.json(resultado);
  });

  app.get('/api/clientes/buscar', async (req, res) => {
    const cList = await getFreshClientes();
    const empId = getTargetEmpresaId(req);
    const q = ((req.query.q as string) || '').trim().toLowerCase();
    let base = empId ? cList.filter((c) => (c.empresaId || 'emp1') === empId) : cList;
    if (!q) return res.json(base);

    const filtrados = base.filter(
      (c) =>
        c.telefone.replace(/\D/g, '').includes(q.replace(/\D/g, '')) ||
        c.nome.toLowerCase().includes(q) ||
        c.endereco.toLowerCase().includes(q)
    );
    res.json(filtrados);
  });

  app.post('/api/clientes', requirePermission('acessarCadastros', 'emitirPedidos'), async (req, res) => {
    const dados = req.body;
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';
    const bairrosTenant = bairros.filter((b) => belongsToTenant(b.empresaId, empId));
    const bairro = bairrosTenant.find((b) => b.id === dados.bairroId) || bairrosTenant[0] || bairros[0];
    const novoCliente: Cliente = {
      id: dados.id || `c_${Date.now()}`,
      empresaId: empId,
      nome: String(dados.nome || '').trim(),
      telefone: String(dados.telefone || '').trim(),
      cpfCnpj: dados.cpfCnpj || '',
      email: dados.email || '',
      cep: dados.cep || '',
      endereco: String(dados.endereco || '').trim(),
      numero: String(dados.numero || '').trim(),
      complemento: dados.complemento || '',
      bairroId: bairro ? bairro.id : 'b1',
      bairroNome: bairro ? bairro.nome : 'Centro',
      cidade: dados.cidade || 'São Paulo',
      estado: dados.estado || 'SP',
      referencia: dados.referencia || '',
      lat: dados.lat || -23.55052,
      lng: dados.lng || -46.633308,
      saldoDevedor: 0,
      limiteCredito:
        dados.limiteCredito === null || dados.limiteCredito === undefined || dados.limiteCredito === ''
          ? null
          : Number(dados.limiteCredito) > 0
            ? Number(dados.limiteCredito)
            : null,
      totalPedidos: 0,
      vasilhamesPendentes: unificarSaldoCasco(dados.vasilhamesPendentes, null),
      vasilhamesComCliente: unificarSaldoCasco(dados.vasilhamesPendentes, null),
    };
    clientes.push(novoCliente);

    try {
      const supabase = getSupabase();
      if (supabase) {
        const { error: upsertErr } = await supabase.from('clientes').upsert([{
          id: novoCliente.id,
          empresa_id: novoCliente.empresaId,
          nome: novoCliente.nome,
          telefone: novoCliente.telefone,
          cpf_cnpj: novoCliente.cpfCnpj,
          email: novoCliente.email,
          cep: novoCliente.cep,
          endereco: String(novoCliente.endereco || ''),
          numero: String(novoCliente.numero || ''),
          complemento: novoCliente.complemento,
          bairro_id: novoCliente.bairroId,
          bairro_nome: novoCliente.bairroNome,
          cidade: novoCliente.cidade,
          estado: novoCliente.estado,
          referencia: novoCliente.referencia,
          lat: novoCliente.lat,
          lng: novoCliente.lng,
          limite_credito: novoCliente.limiteCredito,
          vasilhames_pendentes: novoCliente.vasilhamesPendentes,
          vasilhames_com_cliente: novoCliente.vasilhamesComCliente,
        }]);
        if (upsertErr) console.error("[Supabase Sync] Erro no UPSERT Cliente:", upsertErr);
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro cliente:', err?.message || err);
    }

    res.status(201).json(novoCliente);
  });

  app.put('/api/clientes/:id', requirePermission('acessarCadastros', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const cliente = clientes.find((c) => c.id === id);
    if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado' });
    if (empId && cliente.empresaId && cliente.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este cliente pertence a outra empresa.' });
    }

    const dados = req.body;
    if (dados.nome !== undefined) cliente.nome = dados.nome;
    if (dados.telefone !== undefined) cliente.telefone = dados.telefone;
    if (dados.cpfCnpj !== undefined) cliente.cpfCnpj = dados.cpfCnpj;
    if (dados.email !== undefined) cliente.email = dados.email;
    if (dados.cep !== undefined) cliente.cep = dados.cep;
    if (dados.endereco !== undefined) cliente.endereco = String(dados.endereco || '');
    if (dados.numero !== undefined) cliente.numero = String(dados.numero || '');
    if (dados.complemento !== undefined) cliente.complemento = dados.complemento;
    if (dados.cidade !== undefined) cliente.cidade = dados.cidade;
    if (dados.estado !== undefined) cliente.estado = dados.estado;
    if (dados.bairroId !== undefined) {
      const b = bairros.find((bx) => bx.id === dados.bairroId && (!empId || belongsToTenant(bx.empresaId, empId)));
      if (b) {
        cliente.bairroId = b.id;
        cliente.bairroNome = b.nome;
      }
    }
    if (dados.referencia !== undefined) cliente.referencia = dados.referencia;
    if (dados.lat !== undefined) cliente.lat = dados.lat;
    if (dados.lng !== undefined) cliente.lng = dados.lng;
    if (dados.saldoDevedor !== undefined) cliente.saldoDevedor = Number(dados.saldoDevedor);
    if (dados.limiteCredito !== undefined) {
      const limite = dados.limiteCredito === null || dados.limiteCredito === '' ? null : Number(dados.limiteCredito);
      cliente.limiteCredito = limite != null && Number.isFinite(limite) && limite > 0 ? limite : null;
    }
    if (dados.pedidoRecorrente !== undefined) {
      cliente.pedidoRecorrente = dados.pedidoRecorrente ? normalizarPedidoRecorrente(dados.pedidoRecorrente) : null;
    }
    if (dados.vasilhamesPendentes !== undefined || dados.vasilhamesComCliente !== undefined) {
      const saldo = unificarSaldoCasco(
        dados.vasilhamesComCliente || dados.vasilhamesPendentes,
        dados.vasilhamesPendentes || dados.vasilhamesComCliente
      );
      cliente.vasilhamesPendentes = saldo;
      cliente.vasilhamesComCliente = saldo;
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        const patchCliente: Record<string, unknown> = {
          nome: cliente.nome,
          telefone: cliente.telefone,
          cpf_cnpj: cliente.cpfCnpj,
          email: cliente.email,
          cep: cliente.cep,
          endereco: cliente.endereco,
          numero: cliente.numero,
          complemento: cliente.complemento,
          bairro_id: cliente.bairroId,
          bairro_nome: cliente.bairroNome,
          cidade: cliente.cidade,
          estado: cliente.estado,
          referencia: cliente.referencia,
          lat: cliente.lat,
          lng: cliente.lng,
          saldo_devedor: cliente.saldoDevedor,
          saldo_cashback: cliente.saldoCashback || 0,
          vasilhames_pendentes: espelharSaldoCasco(cliente),
          vasilhames_com_cliente: espelharSaldoCasco(cliente),
          ...(cliente.limiteCredito !== undefined ? { limite_credito: cliente.limiteCredito } : {}),
          pedido_recorrente: cliente.pedidoRecorrente || null,
        };
        const { error: erroCliente } = await supabase.from('clientes').update(patchCliente).eq('id', id);
        if (erroCliente && /pedido_recorrente|limite_credito/i.test(erroCliente.message || '')) {
          delete patchCliente.pedido_recorrente;
          delete patchCliente.limite_credito;
          await supabase.from('clientes').update(patchCliente).eq('id', id);
        }
      }
    } catch (err: any) {}

    res.json(cliente);
  });

  app.post('/api/clientes/:id/liquidar-fiado', requirePermission('gerenciarContasReceber', 'realizarAcertoCaixa', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const cliente = clientes.find((c) => c.id === id);
    if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado' });
    if (empId && cliente.empresaId && cliente.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este cliente pertence a outra empresa.' });
    }

    const valorPago = Number(req.body?.valorPago ?? req.body?.valor ?? 0);
    if (!Number.isFinite(valorPago) || valorPago <= 0) {
      return res.status(400).json({ error: 'Informe um valor de pagamento válido maior que zero.' });
    }

    const saldoAnterior = Number(cliente.saldoDevedor || 0);
    if (saldoAnterior <= 0) {
      return res.status(400).json({ error: 'Este cliente não possui saldo devedor (fiado) em aberto.' });
    }

    const valorAbatido = Number(Math.min(saldoAnterior, valorPago).toFixed(2));
    const novoSaldo = Number(Math.max(0, saldoAnterior - valorAbatido).toFixed(2));
    const formaPagamento: FormaPagamento = req.body?.formaPagamento || 'DINHEIRO';
    const usuarioResponsavel = (req as any).user?.nome || req.body?.usuarioResponsavel || 'Atendente Balcão';
    const tenantId = cliente.empresaId || empId || 'emp1';
    const observacao = req.body?.observacao ? String(req.body.observacao) : undefined;
    const caixaBalcaoAberto = caixasBalcao.find(
      (c) => belongsToTenant(c.empresaId, tenantId) && c.status === 'ABERTO'
    );
    cliente.saldoDevedor = novoSaldo;

    // Atualiza referência do cliente dentro dos pedidos em memória
    pedidos.forEach((p) => {
      if (p.clienteId === cliente.id && p.cliente) {
        p.cliente.saldoDevedor = novoSaldo;
      }
    });

    const recebimento: RecebimentoFiado = {
      id: `rec_fiado_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      empresaId: tenantId,
      clienteId: cliente.id,
      clienteNome: cliente.nome,
      pedidoId: req.body?.pedidoId || undefined,
      valorAbatido,
      saldoAnterior,
      saldoAtual: novoSaldo,
      formaPagamento,
      observacao,
      usuarioId: (req as any).user?.id,
      usuarioResponsavel,
      caixaBalcaoId: req.body?.caixaBalcaoId || caixaBalcaoAberto?.id,
      criadoEm: new Date().toISOString(),
    };
    recebimentosFiado.unshift(recebimento);
    if (recebimentosFiado.length > 500) recebimentosFiado.pop();

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('clientes').update({ saldo_devedor: novoSaldo }).eq('id', cliente.id);
        await supabase.from('recebimentos_fiado').insert([{
          id: recebimento.id,
          empresa_id: recebimento.empresaId,
          cliente_id: recebimento.clienteId,
          cliente_nome: recebimento.clienteNome,
          pedido_id: recebimento.pedidoId || null,
          valor: recebimento.valorAbatido,
          forma_pagamento: recebimento.formaPagamento,
          observacao: recebimento.observacao || `Saldo ${saldoAnterior.toFixed(2)} -> ${novoSaldo.toFixed(2)}`,
          usuario_id: recebimento.usuarioId || null,
          usuario_nome: recebimento.usuarioResponsavel || null,
          caixa_balcao_id: recebimento.caixaBalcaoId || null,
          criado_em: recebimento.criadoEm,
        }]);
      }
    } catch (err: any) {
      console.warn('[Supabase Liquidar Fiado] Erro:', err?.message || err);
    }

    res.json({
      sucesso: true,
      valorAbatido,
      saldoAnterior,
      saldoAtual: novoSaldo,
      formaPagamento,
      recebimento,
      cliente,
    });
  });

  app.get('/api/financeiro/recebimentos-fiado', requirePermission('gerenciarContasReceber', 'verDashboardGerencial', 'realizarAcertoCaixa', 'emitirPedidos'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const lista = empId
      ? recebimentosFiado.filter((r) => (r.empresaId || 'emp1') === empId)
      : recebimentosFiado;
    res.json(lista);
  });

  app.delete('/api/clientes/:id', requirePermission('acessarCadastros', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = clientes.findIndex((c) => c.id === id);
    if (index === -1) return res.status(404).json({ error: 'Cliente não encontrado' });
    if (empId && clientes[index].empresaId && clientes[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este cliente pertence a outra empresa.' });
    }

    const [removido] = clientes.splice(index, 1);
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('clientes').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true, cliente: removido });
  });

  // 5. Entregadores / Colaboradores
  async function persistirColaboradorDb(
    sb: ReturnType<typeof getSupabase>,
    colab: Partial<Colaborador> & { id: string },
    modo: 'upsert' | 'update' = 'upsert'
  ) {
    if (!sb) return;
    const payload = mapColaboradorToDb(colab);
    const exec = async (dadosDb: any) =>
      modo === 'upsert'
        ? sb.from('colaboradores').upsert(dadosDb)
        : sb.from('colaboradores').update(dadosDb).eq('id', colab.id);

    let res = await exec(payload);
    if (res?.error) {
      const msg = String(res.error.message || res.error.code || '');
      const fallbackPayload = { ...payload };
      let changed = false;
      if (msg.includes('atua_como_entregador')) {
        delete fallbackPayload.atua_como_entregador;
        changed = true;
      }
      if (msg.includes('tipo_vinculo')) {
        delete fallbackPayload.tipo_vinculo;
        changed = true;
      }
      if (changed) {
        res = await exec(fallbackPayload);
      }
    }
  }

  function entregadorEmOperacaoAtiva(entId: string, empId?: string | null): string | null {
    const turnoAtivo = turnos.find(
      (t) =>
        t.entregadorId === entId &&
        t.status === 'EM_ANDAMENTO' &&
        (!empId || belongsToTenant(t.empresaId, empId))
    );
    if (turnoAtivo) {
      return `possui turno aberto em andamento (Veículo: ${turnoAtivo.veiculoModelo} - ${turnoAtivo.veiculoPlaca})`;
    }
    const pedidosEmRota = pedidos.filter(
      (p) =>
        p.entregadorId === entId &&
        p.status === 'EM_ROTA' &&
        (!empId || belongsToTenant(p.empresaId, empId))
    );
    if (pedidosEmRota.length > 0) {
      return `possui ${pedidosEmRota.length} pedido(s) EM ROTA no momento`;
    }
    return null;
  }

  async function entregadorTemHistoricoOperacional(
    entId: string,
    empId?: string | null,
    sb?: ReturnType<typeof getSupabase>
  ): Promise<boolean> {
    if (
      pedidos.some((p) => p.entregadorId === entId && (!empId || belongsToTenant(p.empresaId, empId))) ||
      turnos.some((t) => t.entregadorId === entId && (!empId || belongsToTenant(t.empresaId, empId))) ||
      fechamentos.some((f) => f.entregadorId === entId && (!empId || belongsToTenant(f.empresaId, empId))) ||
      movimentacoesEstoque.some((m) => m.entregadorId === entId && (!empId || belongsToTenant(m.empresaId, empId)))
    ) {
      return true;
    }
    if (sb) {
      try {
        const { data } = await sb.from('fechamentos_caixa').select('id').eq('entregador_id', entId).limit(1);
        if (Array.isArray(data) && data.length > 0) return true;
      } catch {}
    }
    return false;
  }

  async function sincronizarColaboradorComEntregador(
    colab: Colaborador,
    empId: string,
    dadosVeiculo?: {
      entregadorIdParaVincular?: string;
      veiculo?: string;
      placa?: string;
      capacidadeP13?: number;
      capacidadeP20l?: number;
      capacidadeP45?: number;
    }
  ): Promise<{ ok: boolean; error?: string; entregador?: Entregador }> {
    const sb = getSupabase();
    const hoje = dataHojeLocalIso();
    const colabAtivo = colab.status === 'ATIVO' && !(colab.dataDemissao && colab.dataDemissao <= hoje);
    const querEntregar = colaboradorAtuaComoEntregador(colab);

    let ent = dadosVeiculo?.entregadorIdParaVincular
      ? entregadores.find(
          (e) =>
            belongsToTenant(e.empresaId, empId) &&
            e.id === dadosVeiculo.entregadorIdParaVincular &&
            (!e.colaboradorId || e.colaboradorId === colab.id)
        )
      : undefined;
    if (!ent) {
      ent = entregadores.find(
        (e) => belongsToTenant(e.empresaId, empId) && e.colaboradorId === colab.id
      );
    }
    if (!ent) {
      ent = entregadores.find(
        (e) =>
          belongsToTenant(e.empresaId, empId) &&
          !e.colaboradorId &&
          encontrarColaboradorDoEntregador(e, [colab], usuarios)?.id === colab.id
      );
    }

    if (ent && (!colabAtivo || !querEntregar)) {
      const bloqueio = entregadorEmOperacaoAtiva(ent.id, empId);
      if (bloqueio) {
        return {
          ok: false,
          error: `Não é possível alterar o status/função de "${colab.nome}" porque o entregador vinculado ${bloqueio}. Encerre o turno e as entregas em rota antes.`,
        };
      }
      ent.nome = colab.nome;
      ent.telefone = colab.telefone || ent.telefone;
      ent.cpf = colab.cpf;
      ent.rg = colab.rg;
      ent.cnh = colab.cnh;
      ent.categoriaCnh = colab.categoriaCnh;
      ent.validadeCnh = colab.validadeCnh;
      ent.colaboradorId = colab.id;
      ent.usuarioIdVinculado = colab.usuarioIdVinculado;
      ent.status = 'FOLGA';
      if (sb) {
        await sb.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', ent.id).then(() => {}, () => {});
      }
      return { ok: true, entregador: ent };
    }

    if (querEntregar && colabAtivo) {
      if (ent) {
        ent.nome = colab.nome;
        ent.telefone = colab.telefone || ent.telefone;
        ent.cpf = colab.cpf;
        ent.rg = colab.rg;
        ent.cnh = colab.cnh;
        ent.categoriaCnh = colab.categoriaCnh;
        ent.validadeCnh = colab.validadeCnh;
        ent.colaboradorId = colab.id;
        ent.usuarioIdVinculado = colab.usuarioIdVinculado;
        if (ent.status === 'FOLGA') {
          ent.status = (ent.pedidosAtivosCount || 0) > 0 ? 'EM_ROTA' : 'DISPONIVEL';
        }
        if (sb) {
          await sb.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', ent.id).then(() => {}, () => {});
        }
        return { ok: true, entregador: ent };
      }

      const novoEnt: Entregador = {
        id: `e_${Date.now()}`,
        empresaId: empId,
        nome: colab.nome,
        telefone: colab.telefone || '(11) 90000-0000',
        veiculo: dadosVeiculo?.veiculo || 'Moto/Veículo a Selecionar',
        placa: (dadosVeiculo?.placa || 'A SELECIONAR').toUpperCase(),
        capacidadeP13: dadosVeiculo?.capacidadeP13 && dadosVeiculo.capacidadeP13 > 0 ? dadosVeiculo.capacidadeP13 : undefined,
        capacidadeP20l: dadosVeiculo?.capacidadeP20l && dadosVeiculo.capacidadeP20l > 0 ? dadosVeiculo.capacidadeP20l : undefined,
        capacidadeP45: dadosVeiculo?.capacidadeP45 && dadosVeiculo.capacidadeP45 > 0 ? dadosVeiculo.capacidadeP45 : undefined,
        status: 'DISPONIVEL',
        pedidosAtivosCount: 0,
        bateriaNivel: 100,
        ultimaSincronizacao: new Date().toISOString(),
        totalEntregasHoje: 0,
        cpf: colab.cpf,
        rg: colab.rg,
        cnh: colab.cnh,
        categoriaCnh: colab.categoriaCnh,
        validadeCnh: colab.validadeCnh,
        colaboradorId: colab.id,
        usuarioIdVinculado: colab.usuarioIdVinculado,
      };
      entregadores.push(novoEnt);
      if (sb) {
        await sb
          .from('entregadores')
          .upsert([
            {
              ...mapEntregadorToDb(novoEnt),
              capacidade_p13: novoEnt.capacidadeP13 ?? 10,
              capacidade_p20l: novoEnt.capacidadeP20l ?? 10,
              ativo: true,
            },
          ])
          .then(() => {}, () => {});
      }
      return { ok: true, entregador: novoEnt };
    }

    return { ok: true, entregador: ent };
  }

  async function vincularEntregadoresAoRh(empId?: string | null): Promise<void> {
    await Promise.all([getFreshEntregadores(), getFreshColaboradores(), getFreshUsuarios()]);
    const sb = getSupabase();
    const lista = entregadores.filter((e) => !empId || (e.empresaId || 'emp1') === empId);

    for (const ent of lista) {
      const colab = encontrarColaboradorDoEntregador(ent, colaboradores, usuarios);
      if (!colab) continue;

      let mudou = false;
      if (ent.colaboradorId !== colab.id) {
        ent.colaboradorId = colab.id;
        mudou = true;
      }
      if (colab.usuarioIdVinculado && ent.usuarioIdVinculado !== colab.usuarioIdVinculado) {
        ent.usuarioIdVinculado = colab.usuarioIdVinculado;
        mudou = true;
      }
      if (!ent.cpf && colab.cpf) {
        ent.cpf = colab.cpf;
        mudou = true;
      }
      if (!ent.rg && colab.rg) {
        ent.rg = colab.rg;
        mudou = true;
      }
      if (!ent.cnh && colab.cnh) {
        ent.cnh = colab.cnh;
        mudou = true;
      }
      if (!ent.categoriaCnh && colab.categoriaCnh) {
        ent.categoriaCnh = colab.categoriaCnh;
        mudou = true;
      }
      if (!ent.validadeCnh && colab.validadeCnh) {
        ent.validadeCnh = colab.validadeCnh;
        mudou = true;
      }

      if (mudou && sb) {
        await sb.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', ent.id).then(() => {}, () => {});
      }
    }
  }

  app.get('/api/entregadores', requireModule('delivery_rotas'), async (req, res) => {
    const [eList, pList] = await Promise.all([getFreshEntregadores(), getFreshPedidos()]);
    const empId = getTargetEmpresaId(req);
    await vincularEntregadoresAoRh(empId);
    const lista = empId ? eList.filter((e) => (e.empresaId || 'emp1') === empId) : eList;
    // Recalcular contador de pedidos ativos (apenas EM_ROTA)
    lista.forEach((ent) => {
      ent.pedidosAtivosCount = pList.filter(
        (p) => (!empId || (p.empresaId || 'emp1') === empId) && p.entregadorId === ent.id && p.status === 'EM_ROTA'
      ).length;
    });
    res.json(lista);
  });

  app.post('/api/entregadores', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const dados = req.body;
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';
    await Promise.all([getFreshEmpresas(), getFreshEntregadores(), getFreshColaboradores(), getFreshUsuarios()]);

    const empRef = empresas.find((e) => e.id === empId);
    const temFrota = empresaPossuiModulo(empRef, 'frota_jornadas');
    let colabVinculado: Colaborador | undefined;

    if (temFrota) {
      if (!dados.colaboradorId) {
        return res.status(400).json({
          error: 'Não é permitido cadastrar entregador sem vínculo no RH. Cadastre ou selecione um Colaborador ativo em Equipe → Colaboradores (RH).',
        });
      }
      colabVinculado = colaboradores.find(
        (c) => c.id === dados.colaboradorId && belongsToTenant(c.empresaId, empId)
      );
      if (!colabVinculado) {
        return res.status(400).json({
          error: 'Colaborador de RH informado não foi encontrado nesta empresa.',
        });
      }
      const hoje = dataHojeLocalIso();
      if (colabVinculado.status !== 'ATIVO' || (colabVinculado.dataDemissao && colabVinculado.dataDemissao <= hoje)) {
        return res.status(400).json({
          error: `O colaborador "${colabVinculado.nome}" não está ATIVO no RH e não pode ser habilitado como entregador.`,
        });
      }
      const duplicado = entregadores.find(
        (e) => belongsToTenant(e.empresaId, empId) && e.colaboradorId === colabVinculado!.id
      );
      if (duplicado) {
        return res.status(400).json({
          error: `O colaborador "${colabVinculado.nome}" já possui perfil de entregador vinculado (${duplicado.nome}).`,
        });
      }
      if (colabVinculado.atuaComoEntregador !== true) {
        colabVinculado.atuaComoEntregador = true;
        await persistirColaboradorDb(getSupabase(), colabVinculado, 'update');
      }
    }

    const nomeFinal = String(colabVinculado?.nome || dados.nome || '').trim();
    if (!nomeFinal) return res.status(400).json({ error: 'Nome do entregador é obrigatório' });

    const novoEntregador: Entregador = {
      id: dados.id || `e_${Date.now()}`,
      empresaId: empId,
      nome: nomeFinal,
      telefone: colabVinculado?.telefone || dados.telefone || '(11) 90000-0000',
      veiculo: dados.veiculo || 'Moto (Padrão)',
      placa: (dados.placa || 'ABC-1234').toUpperCase(),
      capacidadeP13: Number(dados.capacidadeP13) > 0 ? Number(dados.capacidadeP13) : undefined,
      capacidadeP20l: Number(dados.capacidadeP20l) > 0 ? Number(dados.capacidadeP20l) : undefined,
      capacidadeP45: Number(dados.capacidadeP45) > 0 ? Number(dados.capacidadeP45) : undefined,
      cpf: colabVinculado?.cpf || dados.cpf,
      rg: colabVinculado?.rg || dados.rg,
      cnh: colabVinculado?.cnh || dados.cnh,
      categoriaCnh: colabVinculado?.categoriaCnh || dados.categoriaCnh,
      validadeCnh: colabVinculado?.validadeCnh || dados.validadeCnh,
      colaboradorId: colabVinculado?.id || dados.colaboradorId,
      usuarioIdVinculado: colabVinculado?.usuarioIdVinculado || dados.usuarioIdVinculado,
      status: dados.status || 'DISPONIVEL',
      pedidosAtivosCount: 0,
      bateriaNivel: Number(dados.bateriaNivel) || 100,
      ultimaSincronizacao: new Date().toISOString(),
      totalEntregasHoje: 0,
    };

    entregadores.push(novoEntregador);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('entregadores').upsert([{
          ...mapEntregadorToDb(novoEntregador),
          capacidade_p13: novoEntregador.capacidadeP13 ?? 10,
          capacidade_p20l: novoEntregador.capacidadeP20l ?? 10,
          ativo: true,
        }]);
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro entregador:', err?.message || err);
    }

    res.status(201).json(novoEntregador);
  });

  app.put('/api/entregadores/:id', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshEmpresas(), getFreshEntregadores(), getFreshColaboradores(), getFreshUsuarios()]);

    const ent = entregadores.find((e) => e.id === id);
    if (!ent) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (empId && ent.empresaId && ent.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    const tenantId = empId || ent.empresaId || 'emp1';
    const empRef = empresas.find((e) => e.id === tenantId);
    const temFrota = empresaPossuiModulo(empRef, 'frota_jornadas');
    const dados = req.body;

    let colabVinculado: Colaborador | undefined;
    if (temFrota) {
      if (dados.colaboradorId === '' || dados.colaboradorId === null) {
        return res.status(400).json({
          error: 'Não é permitido remover o vínculo de RH de um entregador.',
        });
      }
      const alvoColabId = dados.colaboradorId !== undefined ? dados.colaboradorId : ent.colaboradorId;
      if (alvoColabId) {
        colabVinculado = colaboradores.find(
          (c) => c.id === alvoColabId && belongsToTenant(c.empresaId, tenantId)
        );
        if (!colabVinculado) {
          return res.status(400).json({
            error: 'Colaborador de RH informado não foi encontrado nesta empresa.',
          });
        }
        const outroEnt = entregadores.find(
          (e) => e.id !== id && belongsToTenant(e.empresaId, tenantId) && e.colaboradorId === colabVinculado!.id
        );
        if (outroEnt) {
          return res.status(400).json({
            error: `O colaborador "${colabVinculado.nome}" já está vinculado a outro entregador (${outroEnt.nome}).`,
          });
        }
      } else {
        colabVinculado = encontrarColaboradorDoEntregador(ent, colaboradores, usuarios);
        if (!colabVinculado) {
          return res.status(400).json({
            error: `O entregador "${ent.nome}" não possui colaborador de RH vinculado. Vincule ou crie o colaborador no RH antes de salvar.`,
          });
        }
      }
      const hoje = dataHojeLocalIso();
      const colabAtivo = colabVinculado.status === 'ATIVO' && !(colabVinculado.dataDemissao && colabVinculado.dataDemissao <= hoje);
      if (!colabAtivo && dados.status && dados.status !== 'FOLGA') {
        return res.status(400).json({
          error: `O colaborador "${colabVinculado.nome}" está "${colabVinculado.status}" no RH e não pode ser ativado como "${dados.status}".`,
        });
      }
    }

    if (dados.nome !== undefined) ent.nome = dados.nome;
    if (dados.telefone !== undefined) ent.telefone = dados.telefone;
    if (dados.veiculo !== undefined) ent.veiculo = dados.veiculo;
    if (dados.placa !== undefined) ent.placa = dados.placa.toUpperCase();
    if (dados.capacidadeP13 !== undefined) ent.capacidadeP13 = Number(dados.capacidadeP13) > 0 ? Number(dados.capacidadeP13) : undefined;
    if (dados.capacidadeP20l !== undefined) ent.capacidadeP20l = Number(dados.capacidadeP20l) > 0 ? Number(dados.capacidadeP20l) : undefined;
    if (dados.capacidadeP45 !== undefined) ent.capacidadeP45 = Number(dados.capacidadeP45) > 0 ? Number(dados.capacidadeP45) : undefined;
    if (dados.status !== undefined) ent.status = dados.status;
    if (dados.bateriaNivel !== undefined) ent.bateriaNivel = Number(dados.bateriaNivel);
    if (dados.cpf !== undefined) ent.cpf = dados.cpf;
    if (dados.rg !== undefined) ent.rg = dados.rg;
    if (dados.cnh !== undefined) ent.cnh = dados.cnh;
    if (dados.categoriaCnh !== undefined) ent.categoriaCnh = dados.categoriaCnh;
    if (dados.validadeCnh !== undefined) ent.validadeCnh = dados.validadeCnh;
    if (dados.usuarioIdVinculado !== undefined) ent.usuarioIdVinculado = dados.usuarioIdVinculado;
    if (dados.colaboradorId !== undefined) ent.colaboradorId = dados.colaboradorId;

    if (colabVinculado) {
      ent.colaboradorId = colabVinculado.id;
      if (colabVinculado.cpf && !ent.cpf) ent.cpf = colabVinculado.cpf;
      if (colabVinculado.rg && !ent.rg) ent.rg = colabVinculado.rg;
      if (colabVinculado.cnh && !ent.cnh) ent.cnh = colabVinculado.cnh;
      if (colabVinculado.categoriaCnh && !ent.categoriaCnh) ent.categoriaCnh = colabVinculado.categoriaCnh;
      if (colabVinculado.validadeCnh && !ent.validadeCnh) ent.validadeCnh = colabVinculado.validadeCnh;
      if (colabVinculado.usuarioIdVinculado) ent.usuarioIdVinculado = colabVinculado.usuarioIdVinculado;
      if (colabVinculado.atuaComoEntregador !== true) {
        colabVinculado.atuaComoEntregador = true;
        await persistirColaboradorDb(getSupabase(), colabVinculado, 'update');
      }
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', id);
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro ao atualizar entregador:', err?.message || err);
    }

    res.json(ent);
  });

  // ==========================================
  // 5.0 RASTREAMENTO GPS EM TEMPO REAL E HISTÓRICO DE LOCALIZAÇÕES
  // ==========================================
  app.post('/api/entregadores/:id/localizacao', requireModule('app_entregador_gps'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const {
      lat,
      lng,
      velocidadeKmh,
      bateriaNivel,
      precisaoMetros,
      pedidoIdEmAndamento,
      pedidoCodigoEmAndamento,
    } = req.body;

    const ent = entregadores.find((e) => e.id === id);
    if (!ent) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (!belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (!isAuthorizedForEntregador(req, id)) {
      return res.status(403).json({ error: 'Acesso negado: você só pode enviar localização do seu próprio vínculo de entregador.' });
    }

    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || (latNum === 0 && lngNum === 0)) {
      return res.status(400).json({ error: 'Coordenadas GPS inválidas.' });
    }

    const agoraIso = new Date().toISOString();
    ent.latAtual = latNum;
    ent.lngAtual = lngNum;
    ent.ultimaAtualizacaoGps = agoraIso;
    if (bateriaNivel !== undefined && !isNaN(Number(bateriaNivel))) {
      ent.bateriaNivel = Math.min(100, Math.max(0, Number(bateriaNivel)));
    }

    // Só grava ponto no histórico se moveu >= 15m ou se passaram >= 60s desde o último ponto registrado
    let ultimoPonto: PontoLocalizacaoHistorico | undefined;
    for (let i = historicoLocalizacoes.length - 1; i >= 0; i--) {
      if (historicoLocalizacoes[i].entregadorId === ent.id) {
        ultimoPonto = historicoLocalizacoes[i];
        break;
      }
    }

    let deveGravarHistorico = true;
    if (ultimoPonto) {
      const elapsedMs = Date.now() - new Date(ultimoPonto.timestamp).getTime();
      const rad = Math.PI / 180;
      const dLat = (latNum - ultimoPonto.lat) * rad;
      const dLng = (lngNum - ultimoPonto.lng) * rad;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(ultimoPonto.lat * rad) * Math.cos(latNum * rad) * Math.sin(dLng / 2) ** 2;
      const distMetros = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      if (distMetros < 15 && elapsedMs < 60000) {
        deveGravarHistorico = false;
      }
    }

    const novoPonto: PontoLocalizacaoHistorico = {
      id: `pos_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      empresaId: ent.empresaId || 'emp1',
      entregadorId: ent.id,
      entregadorNome: ent.nome,
      lat: latNum,
      lng: lngNum,
      velocidadeKmh: velocidadeKmh !== undefined ? Number(velocidadeKmh) : 0,
      bateriaNivel: ent.bateriaNivel,
      precisaoMetros: precisaoMetros !== undefined ? Number(precisaoMetros) : 10,
      pedidoIdEmAndamento: pedidoIdEmAndamento || undefined,
      pedidoCodigoEmAndamento: pedidoCodigoEmAndamento || undefined,
      statusEntregador: ent.status,
      timestamp: agoraIso,
    };

    if (deveGravarHistorico) {
      historicoLocalizacoes.push(novoPonto);
      if (historicoLocalizacoes.length > 5000) {
        historicoLocalizacoes.shift();
      }
    }

    // Persiste no Supabase se configurado
    try {
      const supabase = getSupabase();
      if (supabase) {
        if (deveGravarHistorico) {
          Promise.resolve(
            supabase.from('historico_localizacoes').insert([
              {
                id: novoPonto.id,
                empresa_id: novoPonto.empresaId,
                entregador_id: novoPonto.entregadorId,
                entregador_nome: novoPonto.entregadorNome,
                lat: novoPonto.lat,
                lng: novoPonto.lng,
                velocidade_kmh: novoPonto.velocidadeKmh,
                bateria_nivel: novoPonto.bateriaNivel,
                precisao_metros: novoPonto.precisaoMetros,
                pedido_id_em_andamento: novoPonto.pedidoIdEmAndamento,
                pedido_codigo_em_andamento: novoPonto.pedidoCodigoEmAndamento,
                status_entregador: novoPonto.statusEntregador,
                timestamp: novoPonto.timestamp,
              },
            ])
          ).catch(() => {});
        }

        Promise.resolve(
          supabase
            .from('entregadores')
            .update({
              lat: ent.latAtual,
              lng: ent.lngAtual,
              lat_atual: ent.latAtual,
              lng_atual: ent.lngAtual,
              ultima_localizacao: agoraIso,
              ultima_atualizacao_gps: agoraIso,
              bateria: ent.bateriaNivel,
            })
            .eq('id', ent.id)
        ).catch(() => {});
      }
    } catch (e) {}

    res.json({
      sucesso: true,
      ponto: novoPonto,
      entregador: {
        id: ent.id,
        nome: ent.nome,
        latAtual: ent.latAtual,
        lngAtual: ent.lngAtual,
        bateriaNivel: ent.bateriaNivel,
        ultimaAtualizacaoGps: ent.ultimaAtualizacaoGps,
      },
    });
  });

  // Obter Histórico de Trajeto de um Entregador (com filtro de data no fuso da empresa)
  app.get('/api/entregadores/:id/historico-localizacao', requireModule('app_entregador_gps'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const { data: filtroData, limite } = req.query;
    const limitNum = limite ? Math.min(1000, Number(limite)) : 500;

    const ent = entregadores.find((e) => e.id === id);
    if (ent && !belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    const empresaRef = empresas.find((e) => e.id === (ent?.empresaId || empId || 'emp1'));
    const fuso = fusoDaEmpresa(empresaRef);
    const dataFiltroStr = filtroData && typeof filtroData === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(filtroData.trim())
      ? filtroData.trim()
      : null;
    const inicioFiltroIso = dataFiltroStr ? isoNoFuso(dataFiltroStr, '00:00', fuso) : null;
    const fimFiltroIso = dataFiltroStr
      ? new Date(new Date(isoNoFuso(dataFiltroStr, '23:59', fuso)).getTime() + 59999).toISOString()
      : null;

    let pontos = historicoLocalizacoes.filter(
      (p) => p.entregadorId === id && belongsToTenant(p.empresaId, empId)
    );

    if (dataFiltroStr) {
      pontos = pontos.filter((p) => {
        try {
          return dataNoFuso(new Date(p.timestamp), fuso) === dataFiltroStr;
        } catch {
          return p.timestamp.startsWith(dataFiltroStr);
        }
      });
    }

    // Tenta enriquecer com Supabase se houver dados persistidos no banco
    try {
      const supabase = getSupabase();
      if (supabase) {
        let query = supabase
          .from('historico_localizacoes')
          .select('*')
          .eq('entregador_id', id)
          .order('timestamp', { ascending: true })
          .limit(limitNum);

        if (empId) {
          query = query.eq('empresa_id', empId);
        }

        if (inicioFiltroIso && fimFiltroIso) {
          query = query.gte('timestamp', inicioFiltroIso).lte('timestamp', fimFiltroIso);
        }

        const { data: dbData, error } = await query;
        if (!error && dbData && dbData.length > 0) {
          const mappedDb: PontoLocalizacaoHistorico[] = dbData.map((r: any) => ({
            id: r.id,
            empresaId: r.empresa_id || 'emp1',
            entregadorId: r.entregador_id,
            entregadorNome: r.entregador_nome || ent?.nome,
            lat: Number(r.lat),
            lng: Number(r.lng),
            velocidadeKmh: Number(r.velocidade_kmh ?? 0),
            bateriaNivel: Number(r.bateria_nivel ?? 100),
            precisaoMetros: Number(r.precisao_metros ?? 10),
            pedidoIdEmAndamento: r.pedido_id_em_andamento,
            pedidoCodigoEmAndamento: r.pedido_codigo_em_andamento,
            statusEntregador: r.status_entregador || 'EM_ROTA',
            timestamp: r.timestamp,
          }));

          // Merge sem duplicatas por ID
          const idsMap = new Set(pontos.map((p) => p.id));
          for (const item of mappedDb) {
            if (!idsMap.has(item.id)) {
              pontos.push(item);
              idsMap.add(item.id);
            }
          }
        }
      }
    } catch (e) {}

    // Ordena cronologicamente crescente para desenho do trajeto
    pontos.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    res.json({
      entregadorId: id,
      entregadorNome: ent?.nome || 'Entregador',
      veiculo: ent?.veiculo,
      placa: ent?.placa,
      totalPontos: pontos.length,
      filtroData: dataFiltroStr || filtroData || null,
      fusoHorario: fuso,
      pontos,
    });
  });

  // Snapshot em Tempo Real de Toda a Frota de Entregadores
  app.get('/api/rastreamento/frota', requireModule('app_entregador_gps'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const lista = empId ? entregadores.filter((e) => (e.empresaId || 'emp1') === empId) : entregadores;

    const frota = lista.map((ent) => {
      // Pega último ponto registrado no histórico
      const ultimosPontos = historicoLocalizacoes
        .filter((p) => p.entregadorId === ent.id && belongsToTenant(p.empresaId, ent.empresaId || empId))
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const ultimoPonto = ultimosPontos[0] || null;

      // Pega pedidos em rota com este entregador (mesmo tenant)
      const pedidosDoEntregador = pedidos.filter(
        (p) =>
          belongsToTenant(p.empresaId, ent.empresaId || empId) &&
          p.entregadorId === ent.id &&
          (p.status === 'EM_ROTA' || p.status === 'PENDENTE')
      );

      const latReal = ent.latAtual ?? ultimoPonto?.lat ?? null;
      const lngReal = ent.lngAtual ?? ultimoPonto?.lng ?? null;

      return {
        id: ent.id,
        nome: ent.nome,
        telefone: ent.telefone,
        veiculo: ent.veiculo,
        placa: ent.placa,
        status: ent.status,
        pedidosAtivosCount: pedidosDoEntregador.filter((p) => p.status === 'EM_ROTA').length,
        pedidosEmRota: pedidosDoEntregador.map((p) => ({
          id: p.id,
          codigo: p.codigo,
          clienteNome: p.cliente?.nome,
          endereco: `${p.cliente?.endereco || ''}, ${p.cliente?.numero || ''} (${p.cliente?.bairroNome || ''})`,
          total: p.total,
          itensResumo: p.itens?.map((i) => `${i.quantidade}x ${i.nomeProduto}`).join(', '),
        })),
        bateriaNivel: ent.bateriaNivel,
        latAtual: latReal,
        lngAtual: lngReal,
        semSinalGps: latReal === null || lngReal === null,
        ultimaAtualizacaoGps: ent.ultimaAtualizacaoGps || ultimoPonto?.timestamp || null,
        velocidadeAtualKmh: ultimoPonto?.velocidadeKmh ?? 0,
        precisaoMetros: ultimoPonto?.precisaoMetros ?? null,
        totalEntregasHoje: ent.totalEntregasHoje || 0,
      };
    });

    res.json({
      timestamp: new Date().toISOString(),
      totalEntregadores: frota.length,
      emRotaCount: frota.filter((f) => f.status === 'EM_ROTA').length,
      disponiveisCount: frota.filter((f) => f.status === 'DISPONIVEL').length,
      frota,
    });
  });

  // Limpar histórico de posições de um entregador (útil para reiniciar testes)
  app.delete('/api/entregadores/:id/historico-localizacao', requireModule('app_entregador_gps'), (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const ent = entregadores.find((e) => e.id === id);
    if (!ent) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (!belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (!isAuthorizedForEntregador(req, id)) {
      return res.status(403).json({ error: 'Acesso negado: você só pode enviar localização do seu próprio vínculo de entregador.' });
    }
    historicoLocalizacoes = historicoLocalizacoes.filter(
      (p) => !(p.entregadorId === id && belongsToTenant(p.empresaId, empId))
    );
    res.json({ sucesso: true, mensagem: 'Histórico de localizações limpo com sucesso' });
  });

  app.delete('/api/entregadores/:id', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshEmpresas(), getFreshEntregadores(), getFreshColaboradores(), getFreshTurnos(), getFreshPedidos()]);
    const index = entregadores.findIndex((e) => e.id === id);
    if (index === -1) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (empId && entregadores[index].empresaId && entregadores[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    const alvo = entregadores[index];
    const tenantId = empId || alvo.empresaId || 'emp1';
    const bloqueioAtivo = entregadorEmOperacaoAtiva(id, tenantId);
    if (bloqueioAtivo) {
      return res.status(400).json({
        error: `Não é possível excluir o entregador "${alvo.nome}" pois ele ${bloqueioAtivo}.`,
      });
    }

    const sb = getSupabase();
    if (await entregadorTemHistoricoOperacional(id, tenantId, sb)) {
      return res.status(400).json({
        error: `Não é possível excluir o entregador "${alvo.nome}" pois ele possui histórico de pedidos, turnos ou acertos. Para afastá-lo, altere o colaborador para INATIVO no RH.`,
      });
    }

    const [removido] = entregadores.splice(index, 1);
    if (removido.colaboradorId) {
      const colab = colaboradores.find((c) => c.id === removido.colaboradorId);
      if (colab) {
        colab.atuaComoEntregador = false;
        await persistirColaboradorDb(sb, colab, 'update');
      }
    }
    try {
      if (sb) {
        await sb.from('entregadores').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true, entregador: removido });
  });

  // ==========================================
  // 5.1 CADASTRO DE VEÍCULOS
  // ==========================================
  app.get('/api/veiculos', requireModule('frota_jornadas'), async (req, res) => {
    await getFreshVeiculos();
    const empId = getTargetEmpresaId(req);
    const lista = empId ? veiculos.filter((v) => (v.empresaId || 'emp1') === empId) : veiculos;
    res.json(lista);
  });

  app.post('/api/veiculos', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
    const dados = req.body;
    if (!dados.placa || !dados.modelo) {
      return res.status(400).json({ error: 'Placa e Modelo são obrigatórios' });
    }
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';

    const novoVeiculo: Veiculo = {
      id: dados.id || `v_${Date.now()}`,
      empresaId: empId,
      placa: String(dados.placa).toUpperCase().trim(),
      modelo: String(dados.modelo).trim(),
      tipo: dados.tipo || 'MOTO',
      ano: dados.ano ? Number(dados.ano) : undefined,
      cor: dados.cor || '',
      kmAtual: Number(dados.kmAtual) || 0,
      kmUltimaRevisao: dados.kmUltimaRevisao ? Number(dados.kmUltimaRevisao) : undefined,
      status: dados.status || 'DISPONIVEL',
      observacoes: dados.observacoes || '',
      criadoEm: new Date().toISOString(),
    };

    veiculos.push(novoVeiculo);
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('veiculos').upsert(mapVeiculoToDb(novoVeiculo));
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao salvar veiculo:', err.message);
    }
    res.status(201).json(novoVeiculo);
  });

  app.put('/api/veiculos/:id', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const vec = veiculos.find((v) => v.id === id);
    if (!vec) return res.status(404).json({ error: 'Veículo não encontrado' });
    if (empId && vec.empresaId && vec.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: veículo de outra empresa.' });
    }

    const dados = req.body;
    if (dados.placa !== undefined) vec.placa = String(dados.placa).toUpperCase().trim();
    if (dados.modelo !== undefined) vec.modelo = String(dados.modelo).trim();
    if (dados.tipo !== undefined) vec.tipo = dados.tipo;
    if (dados.ano !== undefined) vec.ano = Number(dados.ano);
    if (dados.cor !== undefined) vec.cor = dados.cor;
    if (dados.kmAtual !== undefined) vec.kmAtual = Number(dados.kmAtual);
    if (dados.kmUltimaRevisao !== undefined) vec.kmUltimaRevisao = Number(dados.kmUltimaRevisao);
    if (dados.status !== undefined) vec.status = dados.status;
    if (dados.observacoes !== undefined) vec.observacoes = dados.observacoes;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('veiculos').update(mapVeiculoToDb(vec)).eq('id', id);
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao atualizar veiculo:', err.message);
    }

    res.json(vec);
  });

  app.delete('/api/veiculos/:id', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = veiculos.findIndex((v) => v.id === id);
    if (index === -1) return res.status(404).json({ error: 'Veículo não encontrado' });
    if (empId && veiculos[index].empresaId && veiculos[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: veículo de outra empresa.' });
    }

    const [removido] = veiculos.splice(index, 1);
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('veiculos').delete().eq('id', id);
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao deletar veiculo:', err.message);
    }
    res.json({ sucesso: true, veiculo: removido });
  });

  // (Rotas de abastecimentos e manutenções registradas em logisticaFrotaRoutes.ts)
  // ==========================================
  // 5.2 CADASTRO DE COLABORADORES
  // ==========================================
  const funcoesEmSincronizacao = new Map<string, Promise<void>>();

  async function sincronizarFuncaoColaboradorNoUsuario(colab: Colaborador): Promise<void> {
    const cargo = (colab.cargo || '').trim();
    if (!cargo || !colab.usuarioIdVinculado) return;

    const emAndamento = funcoesEmSincronizacao.get(colab.usuarioIdVinculado);
    if (emAndamento) {
      await emAndamento;
      return;
    }

    let liberar: () => void = () => {};
    const trava = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    funcoesEmSincronizacao.set(colab.usuarioIdVinculado, trava);
    try {
      await aplicarFuncaoColaboradorNoUsuario(colab, cargo);
    } finally {
      liberar();
      funcoesEmSincronizacao.delete(colab.usuarioIdVinculado);
    }
  }

  async function aplicarFuncaoColaboradorNoUsuario(colab: Colaborador, cargo: string): Promise<void> {
    const user = usuarios.find((u) => u.id === colab.usuarioIdVinculado);
    if (!user) return;

    const empId = colab.empresaId || user.empresaId || 'emp1';
    const sb = getSupabase();
    const nowIso = new Date().toISOString();
    const hoje = dataHojeLocalIso();
    const colabAtivo = colab.status === 'ATIVO' && !(colab.dataDemissao && colab.dataDemissao <= hoje);

    if ((user.cargo || '').trim() !== cargo) {
      user.cargo = cargo;
      if (sb) {
        await sb.from('usuarios').update({ cargo }).eq('id', user.id).then(() => {}, () => {});
      }
    }

    if (!colabAtivo) {
      const ativosDoUsuario = userRoleAssignments.filter((a) => a.userId === user.id && !a.endDate);
      for (const a of ativosDoUsuario) {
        a.endDate = nowIso;
        a.notes = a.notes ? `${a.notes} | Colaborador inativo/demitido` : 'Colaborador inativo/demitido';
        if (sb) {
          await sb
            .from('user_role_assignments')
            .update({ end_date: nowIso, notes: a.notes })
            .eq('id', a.id)
            .then(() => {}, () => {});
        }
      }
      return;
    }

    const role = await ensureRoleExists(
      empId,
      cargo,
      inferirDepartamentoPorPerfil(user.perfil),
      user.permissoes || {},
      1
    );

    // Preserva atribuições temporárias ('interino' / 'transicao') ao alinhar cargo titular do RH
    const encerrados = userRoleAssignments.filter(
      (a) => a.userId === user.id && !a.endDate && a.roleId !== role.id && a.assignmentType === 'titular'
    );
    for (const a of encerrados) {
      a.endDate = nowIso;
      a.notes = a.notes ? `${a.notes} | Função unificada para ${cargo}` : `Função unificada para ${cargo}`;
      if (sb) {
        await sb
          .from('user_role_assignments')
          .update({ end_date: nowIso, notes: a.notes })
          .eq('id', a.id)
          .then(() => {}, () => {});
      }
    }

    const jaOcupa = userRoleAssignments.some(
      (a) => a.userId === user.id && a.roleId === role.id && !a.endDate
    );
    if (jaOcupa) return;

    const ocupadas = getActiveTitularAssignmentsForRole(role.id).length;
    if (ocupadas >= role.quantidadeVagas) {
      role.quantidadeVagas = ocupadas + 1;
      if (sb) {
        await sb.from('roles').update({ quantidade_vagas: role.quantidadeVagas }).eq('id', role.id).then(() => {}, () => {});
      }
    }

    const novoVinculo: UserRoleAssignment = {
      id: `ura_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      empresaId: empId,
      roleId: role.id,
      userId: user.id,
      startDate: nowIso,
      endDate: null,
      assignmentType: 'titular',
      notes: 'Função alinhada ao cadastro de Colaboradores (RH)',
      createdAt: nowIso,
    };
    userRoleAssignments.push(novoVinculo);
    if (sb) {
      await sb.from('user_role_assignments').insert([{
        id: novoVinculo.id,
        empresa_id: novoVinculo.empresaId,
        role_id: novoVinculo.roleId,
        user_id: novoVinculo.userId,
        start_date: novoVinculo.startDate,
        end_date: null,
        assignment_type: novoVinculo.assignmentType,
        notes: novoVinculo.notes,
        created_at: novoVinculo.createdAt,
      }]).then(() => {}, () => {});
    }
  }

  async function sincronizarUsuariosParaColaboradores(empId?: string) {
    await Promise.all([getFreshUsuarios(), getFreshRoles(), getFreshUserRoleAssignments()]);
    const listaUsuarios = usuarios.filter(
      (u) => u.perfil !== 'SUPER_ADMIN' && (!empId || (u.empresaId || 'emp1') === empId)
    );
    const novosParaPersistir: Colaborador[] = [];

    for (const u of listaUsuarios) {
      const targetEmpId = u.empresaId || empId || 'emp1';
      const uNomeLower = (u.nome || '').trim().toLowerCase();
      const uEmailLower = (u.email || '').trim().toLowerCase();

      const existente = colaboradores.find(
        (c) =>
          (c.empresaId || 'emp1') === targetEmpId &&
          (c.usuarioIdVinculado === u.id ||
            (uNomeLower && c.nome.trim().toLowerCase() === uNomeLower) ||
            (uEmailLower && c.email && c.email.trim().toLowerCase() === uEmailLower))
      );

      if (existente) {
        if (!existente.usuarioIdVinculado) {
          existente.usuarioIdVinculado = u.id;
          novosParaPersistir.push(existente);
        }
        await sincronizarFuncaoColaboradorNoUsuario(existente);
      } else {
        const cargoNovoColab =
          u.cargo ||
          (u.perfil === 'ADMIN'
            ? 'Administrador'
            : u.perfil === 'GERENTE'
            ? 'Gerente'
            : u.perfil === 'ENTREGADOR'
            ? 'Entregador de Rota'
            : 'Atendente PDV');
        const novoColab: Colaborador = {
          id: `colab_${u.id}`,
          empresaId: targetEmpId,
          nome: u.nome,
          cpf: '',
          rg: '',
          cnh: '',
          categoriaCnh: '',
          validadeCnh: '',
          telefone: u.telefone || '',
          email: u.email || '',
          endereco: '',
          bairro: '',
          cidade: '',
          dataNascimento: '',
          dataAdmissao: (u.criadoEm || new Date().toISOString()).split('T')[0],
          cargo: cargoNovoColab,
          atuaComoEntregador:
            u.perfil === 'ENTREGADOR' || colaboradorAtuaComoEntregador({ cargo: cargoNovoColab }),
          usuarioIdVinculado: u.id,
          status: u.ativo ? 'ATIVO' : 'INATIVO',
          observacoes: 'Sincronizado automaticamente com Usuários & Acessos',
          criadoEm: u.criadoEm || new Date().toISOString(),
        };
        colaboradores.push(novoColab);
        novosParaPersistir.push(novoColab);
      }
    }

    if (novosParaPersistir.length > 0) {
      try {
        const supabase = getSupabase();
        for (const colabSync of novosParaPersistir) {
          await persistirColaboradorDb(supabase, colabSync, 'upsert');
        }
      } catch (err: any) {
        console.warn('[Supabase] Erro ao sincronizar colaboradores a partir de usuários:', err?.message || err);
      }
    }
  }

  async function sincronizarEntregadoresParaColaboradores(empId?: string) {
    const sb = getSupabase();
    const listaEntregadores = empId
      ? entregadores.filter((e) => belongsToTenant(e.empresaId, empId))
      : entregadores;

    for (const ent of listaEntregadores) {
      const targetEmpId = ent.empresaId || empId || 'emp1';
      const existente = encontrarColaboradorDoEntregador(ent, colaboradores, usuarios);
      if (existente) {
        if (!ent.colaboradorId) {
          ent.colaboradorId = existente.id;
          if (sb) {
            await sb.from('entregadores').update({ colaborador_id: existente.id }).eq('id', ent.id).then(() => {}, () => {});
          }
        }
        if (existente.atuaComoEntregador === undefined) {
          existente.atuaComoEntregador = true;
          await persistirColaboradorDb(sb, existente, 'update').catch(() => {});
        }
        continue;
      }

      const idDesejado = ent.colaboradorId && !colaboradores.some((c) => c.id === ent.colaboradorId)
        ? ent.colaboradorId
        : `colab_ent_${ent.id}`;
      const idFinal = colaboradores.some((c) => c.id === idDesejado)
        ? `colab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        : idDesejado;

      const novoColab: Colaborador = {
        id: idFinal,
        empresaId: targetEmpId,
        nome: nomeSemComplementoParenteses(ent.nome) || ent.nome || 'Entregador',
        cpf: ent.cpf || '',
        rg: ent.rg || '',
        cnh: ent.cnh || '',
        categoriaCnh: ent.categoriaCnh || '',
        validadeCnh: ent.validadeCnh || '',
        telefone: ent.telefone || '',
        email: '',
        endereco: '',
        bairro: '',
        cidade: '',
        dataNascimento: '',
        dataAdmissao: dataHojeLocalIso(),
        dataDemissao: '',
        cargo: 'Entregador de Rota',
        tipoVinculo: 'CLT',
        atuaComoEntregador: true,
        usuarioIdVinculado: ent.usuarioIdVinculado || '',
        status: 'ATIVO',
        observacoes: 'Migrado automaticamente da lista de entregadores',
        criadoEm: new Date().toISOString(),
      };

      colaboradores.push(novoColab);
      ent.colaboradorId = novoColab.id;

      try {
        await persistirColaboradorDb(sb, novoColab, 'upsert');
      } catch (err: any) {
        console.warn('[Supabase] Erro ao migrar entregador para colaborador:', err?.message || err);
      }
      if (sb) {
        await sb.from('entregadores').update({ colaborador_id: novoColab.id }).eq('id', ent.id).then(() => {}, () => {});
      }
    }
  }

  app.get('/api/colaboradores', requireAnyModule('frota_jornadas', 'delivery_rotas'), requirePermission('acessarCadastros', 'gerenciarUsuarios', 'despacharPedidos'), async (req: any, res) => {
    await Promise.all([getFreshColaboradores(), getFreshEntregadores()]);
    const empId = getTargetEmpresaId(req);
    await sincronizarUsuariosParaColaboradores(empId);
    await sincronizarEntregadoresParaColaboradores(empId);
    const lista = (empId ? colaboradores.filter((c) => (c.empresaId || 'emp1') === empId) : colaboradores).map((c) => {
      if (c.atuaComoEntregador !== undefined) return c;
      const temEnt = entregadores.some((e) => e.colaboradorId === c.id);
      return {
        ...c,
        atuaComoEntregador: temEnt ? true : colaboradorAtuaComoEntregador(c),
      };
    });
    const podeVerPii =
      req.isSuperAdmin ||
      req.user?.perfil === 'ADMIN' ||
      Boolean(req.effectivePermissions?.acessarCadastros) ||
      Boolean(req.effectivePermissions?.gerenciarUsuarios);
    if (podeVerPii) {
      return res.json(lista);
    }
    res.json(
      lista.map(({ cpf, rg, cnh, categoriaCnh, validadeCnh, endereco, bairro, ...rest }: any) => rest)
    );
  });

  async function sincronizarAcessoUsuarioDoColaborador(
    colab: Colaborador,
    empId: string,
    acessoUsuario: any
  ): Promise<{ ok: boolean; error?: string }> {
    if (!acessoUsuario || typeof acessoUsuario !== 'object') return { ok: true };
    const sb = getSupabase();

    if (acessoUsuario.habilitado === false) {
      colab.usuarioIdVinculado = '';
      return { ok: true };
    }

    const userIdAlvo = String(acessoUsuario.usuarioId || colab.usuarioIdVinculado || '').trim();
    const loginLimpo = String(acessoUsuario.login || acessoUsuario.email || '').trim().toLowerCase();
    const emailLimpo = String(acessoUsuario.email || (loginLimpo.includes('@') ? loginLimpo : colab.email || '')).trim().toLowerCase();
    const senhaLimpa = String(acessoUsuario.senha || '').trim();
    const pinLimpo = String(acessoUsuario.pinAcesso || '').replace(/\D/g, '').slice(0, 6);

    const existente = userIdAlvo ? usuarios.find((u) => u.id === userIdAlvo) : undefined;
    if (existente) {
      if (loginLimpo && loginLimpo !== existente.login) {
        const dup = usuarios.find((u) => u.id !== existente.id && u.login.toLowerCase() === loginLimpo);
        if (dup) {
          return { ok: false, error: `O login "${loginLimpo}" já está em uso por outro usuário.` };
        }
        existente.login = loginLimpo;
      }
      existente.nome = colab.nome;
      existente.telefone = colab.telefone || existente.telefone;
      existente.cargo = colab.cargo;
      if (emailLimpo) existente.email = emailLimpo;
      if (senhaLimpa) {
        if (senhaLimpa.length < 6) {
          return { ok: false, error: 'A senha deve ter no mínimo 6 caracteres.' };
        }
        existente.senha = hashSenha(senhaLimpa);
      }
      if (acessoUsuario.pinAcesso !== undefined) {
        existente.pinAcesso = pinLimpo || undefined;
      }
      if (acessoUsuario.perfil) existente.perfil = acessoUsuario.perfil;
      if (acessoUsuario.permissoes) existente.permissoes = acessoUsuario.permissoes;
      if (acessoUsuario.ativo !== undefined) {
        existente.ativo = Boolean(acessoUsuario.ativo);
      }
      colab.usuarioIdVinculado = existente.id;

      if (sb) {
        const upd: any = {
          nome: existente.nome,
          login: existente.login,
          email: existente.email || null,
          telefone: existente.telefone || null,
          cargo: existente.cargo || null,
          perfil: existente.perfil,
          permissoes: existente.permissoes || {},
          ativo: existente.ativo,
          pin_acesso: existente.pinAcesso || null,
        };
        if (senhaLimpa) upd.senha = existente.senha;
        await sb.from('usuarios').update(upd).eq('id', existente.id).then(() => {}, () => {});
      }
      return { ok: true };
    }

    if (!loginLimpo) {
      return { ok: false, error: 'Informe o login/e-mail para criar o acesso ao sistema.' };
    }
    if (senhaLimpa.length < 6) {
      return { ok: false, error: 'Informe uma senha com no mínimo 6 caracteres para o novo usuário.' };
    }
    const dupLogin = usuarios.find((u) => u.login.toLowerCase() === loginLimpo);
    if (dupLogin) {
      return { ok: false, error: `O login "${loginLimpo}" já está em uso por outro usuário.` };
    }

    const novoUser: Usuario = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      empresaId: empId,
      nome: colab.nome,
      login: loginLimpo,
      email: emailLimpo || undefined,
      senha: hashSenha(senhaLimpa),
      telefone: colab.telefone || undefined,
      perfil: acessoUsuario.perfil || (colab.atuaComoEntregador ? 'ENTREGADOR' : 'ATENDENTE_PDV'),
      cargo: colab.cargo,
      ativo: acessoUsuario.ativo !== undefined ? Boolean(acessoUsuario.ativo) : colab.status === 'ATIVO',
      pinAcesso: pinLimpo || undefined,
      permissoes: acessoUsuario.permissoes || {},
      criadoEm: new Date().toISOString(),
    };
    usuarios.push(novoUser);
    colab.usuarioIdVinculado = novoUser.id;

    if (sb) {
      await sb.from('usuarios').insert([{
        id: novoUser.id,
        empresa_id: novoUser.empresaId,
        nome: novoUser.nome,
        login: novoUser.login,
        email: novoUser.email || null,
        senha: novoUser.senha,
        telefone: novoUser.telefone || null,
        perfil: novoUser.perfil,
        cargo: novoUser.cargo || null,
        ativo: novoUser.ativo,
        pin_acesso: novoUser.pinAcesso || null,
        permissoes: novoUser.permissoes || {},
        criado_em: novoUser.criadoEm,
      }]).then(() => {}, () => {});
    }
    return { ok: true };
  }

  app.post('/api/colaboradores', requireAnyModule('frota_jornadas', 'delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const dados = req.body;
    if (!dados.nome) {
      return res.status(400).json({ error: 'Nome do colaborador é obrigatório' });
    }
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';
    await Promise.all([getFreshColaboradores(), getFreshEntregadores(), getFreshUsuarios(), getFreshTurnos(), getFreshPedidos(), getFreshRoles()]);

    const cargoFinal = String(dados.cargo || 'Entregador de Rota').trim();
    const atuaEntregadorFinal = roleRealizaEntregas(empId, cargoFinal);

    const novoColab: Colaborador = {
      id: dados.id || `colab_${Date.now()}`,
      empresaId: empId,
      nome: String(dados.nome).trim(),
      cpf: dados.cpf || '',
      rg: dados.rg || '',
      cnh: dados.cnh || '',
      categoriaCnh: dados.categoriaCnh || '',
      validadeCnh: dados.validadeCnh || '',
      telefone: dados.telefone || '',
      email: dados.email || '',
      endereco: dados.endereco || '',
      bairro: dados.bairro || '',
      cidade: dados.cidade || '',
      dataNascimento: dados.dataNascimento || '',
      dataAdmissao: dados.dataAdmissao || dataHojeLocalIso(),
      dataDemissao: dados.dataDemissao || '',
      cargo: cargoFinal,
      tipoVinculo: String(dados.tipoVinculo || '').toUpperCase() === 'FREELANCER' ? 'FREELANCER' : 'CLT',
      atuaComoEntregador: atuaEntregadorFinal,
      usuarioIdVinculado: dados.usuarioIdVinculado || '',
      status: dados.status || 'ATIVO',
      observacoes: dados.observacoes || '',
      criadoEm: new Date().toISOString(),
    };

    colaboradores.push(novoColab);

    const acessoRes = await sincronizarAcessoUsuarioDoColaborador(novoColab, empId, dados.acessoUsuario);
    if (!acessoRes.ok) {
      colaboradores.pop();
      return res.status(400).json({ error: acessoRes.error });
    }

    try {
      await persistirColaboradorDb(getSupabase(), novoColab, 'upsert');
    } catch (err: any) {
      console.warn('[Supabase] Erro ao salvar colaborador:', err.message);
    }

    await sincronizarColaboradorComEntregador(novoColab, empId, {
      entregadorIdParaVincular: dados.entregadorIdParaVincular,
      veiculo: dados.veiculo,
      placa: dados.placa,
      capacidadeP13: Number(dados.capacidadeP13) || undefined,
      capacidadeP20l: Number(dados.capacidadeP20l) || undefined,
      capacidadeP45: Number(dados.capacidadeP45) || undefined,
    });

    if (novoColab.cargo && novoColab.cargo.trim()) {
      await Promise.all([getFreshRoles(), getFreshUserRoleAssignments()]);
      await sincronizarFuncaoColaboradorNoUsuario(novoColab);
    }

    res.status(201).json(novoColab);
  });

  app.put('/api/colaboradores/:id', requireAnyModule('frota_jornadas', 'delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshColaboradores(), getFreshEntregadores(), getFreshUsuarios(), getFreshTurnos(), getFreshPedidos(), getFreshRoles()]);
    const colab = colaboradores.find((c) => c.id === id);
    if (!colab) return res.status(404).json({ error: 'Colaborador não encontrado' });
    if (empId && colab.empresaId && colab.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: colaborador de outra empresa.' });
    }

    const dados = req.body;
    const backup = { ...colab };

    if (dados.nome !== undefined) colab.nome = String(dados.nome).trim();
    if (dados.cpf !== undefined) colab.cpf = dados.cpf;
    if (dados.rg !== undefined) colab.rg = dados.rg;
    if (dados.cnh !== undefined) colab.cnh = dados.cnh;
    if (dados.categoriaCnh !== undefined) colab.categoriaCnh = dados.categoriaCnh;
    if (dados.validadeCnh !== undefined) colab.validadeCnh = dados.validadeCnh;
    if (dados.telefone !== undefined) colab.telefone = dados.telefone;
    if (dados.email !== undefined) colab.email = dados.email;
    if (dados.endereco !== undefined) colab.endereco = dados.endereco;
    if (dados.bairro !== undefined) colab.bairro = dados.bairro;
    if (dados.cidade !== undefined) colab.cidade = dados.cidade;
    if (dados.dataNascimento !== undefined) colab.dataNascimento = dados.dataNascimento;
    if (dados.dataAdmissao !== undefined) colab.dataAdmissao = dados.dataAdmissao;
    if (dados.dataDemissao !== undefined) colab.dataDemissao = dados.dataDemissao;
    if (dados.cargo !== undefined) colab.cargo = String(dados.cargo).trim();
    if (dados.tipoVinculo !== undefined) {
      colab.tipoVinculo = String(dados.tipoVinculo).toUpperCase() === 'FREELANCER' ? 'FREELANCER' : 'CLT';
    }
    colab.atuaComoEntregador = roleRealizaEntregas(colab.empresaId || empId || 'emp1', colab.cargo);
    if (dados.usuarioIdVinculado !== undefined) colab.usuarioIdVinculado = dados.usuarioIdVinculado;
    if (dados.status !== undefined) colab.status = dados.status;
    if (dados.observacoes !== undefined) colab.observacoes = dados.observacoes;

    const tenantId = colab.empresaId || empId || 'emp1';
    const acessoRes = await sincronizarAcessoUsuarioDoColaborador(colab, tenantId, dados.acessoUsuario);
    if (!acessoRes.ok) {
      Object.assign(colab, backup);
      return res.status(400).json({ error: acessoRes.error });
    }

    const syncRes = await sincronizarColaboradorComEntregador(colab, tenantId);
    if (!syncRes.ok) {
      Object.assign(colab, backup);
      return res.status(400).json({ error: syncRes.error });
    }

    try {
      await persistirColaboradorDb(getSupabase(), colab, 'update');
    } catch (err: any) {
      console.warn('[Supabase] Erro ao atualizar colaborador:', err.message);
    }

    if (colab.cargo && colab.cargo.trim()) {
      await Promise.all([getFreshRoles(), getFreshUserRoleAssignments()]);
      await sincronizarFuncaoColaboradorNoUsuario(colab);
    }

    res.json(colab);
  });

  app.delete('/api/colaboradores/:id', requireAnyModule('frota_jornadas', 'delivery_rotas'), requirePermission('acessarCadastros'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const excluirUsuario =
      String(req.query?.excluirUsuario || '').toLowerCase() === 'true' ||
      Boolean(req.body?.excluirUsuario);

    await Promise.all([getFreshColaboradores(), getFreshEntregadores(), getFreshTurnos(), getFreshPedidos(), getFreshUsuarios()]);
    const index = colaboradores.findIndex((c) => c.id === id);
    if (index === -1) return res.status(404).json({ error: 'Colaborador não encontrado' });
    if (empId && colaboradores[index].empresaId && colaboradores[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: colaborador de outra empresa.' });
    }

    const alvo = colaboradores[index];
    const tenantId = empId || alvo.empresaId || 'emp1';
    const sb = getSupabase();

    // Verifica entregador(es) associado(s) ao colaborador para nunca deixar entregador órfão "Sem RH"
    const entsVinculados = entregadores.filter(
      (e) =>
        belongsToTenant(e.empresaId, tenantId) &&
        (e.colaboradorId === id ||
          (!e.colaboradorId && encontrarColaboradorDoEntregador(e, [alvo], usuarios)?.id === id))
    );

    for (const ent of entsVinculados) {
      const bloqueioAtivo = entregadorEmOperacaoAtiva(ent.id, tenantId);
      if (bloqueioAtivo) {
        return res.status(400).json({
          error: `Não é possível excluir o colaborador "${alvo.nome}" pois o entregador vinculado ${bloqueioAtivo}. Encerre o turno/rota antes.`,
        });
      }
      if (await entregadorTemHistoricoOperacional(ent.id, tenantId, sb)) {
        return res.status(400).json({
          error: `Não é possível excluir o colaborador "${alvo.nome}" pois ele possui histórico operacional de entregas, turnos ou acertos de caixa. Altere o status no RH para INATIVO ou preencha a data de demissão.`,
        });
      }
    }

    const [removido] = colaboradores.splice(index, 1);

    // Sem histórico operacional: remove entregador(es) vinculado(s) em cascata para não deixar órfão "Sem RH"
    for (const ent of entsVinculados) {
      const idxEnt = entregadores.findIndex((e) => e.id === ent.id);
      if (idxEnt !== -1) entregadores.splice(idxEnt, 1);
      if (sb) {
        await sb.from('entregadores').delete().eq('id', ent.id).then(() => {}, () => {});
      }
    }

    try {
      if (sb) {
        const { error: delErr } = await sb.from('colaboradores').delete().eq('id', id);
        if (delErr) {
          console.warn('[Supabase] Erro ao deletar colaborador:', delErr.message);
        }
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao deletar colaborador:', err.message);
    }

    let usuarioExcluido = false;
    let avisoUsuario: string | undefined;

    if (excluirUsuario && removido.usuarioIdVinculado) {
      await getFreshUsuarios();
      const userIdx = usuarios.findIndex((u) => u.id === removido.usuarioIdVinculado);
      if (userIdx !== -1) {
        const targetUser = usuarios[userIdx];
        if (targetUser.perfil === 'SUPER_ADMIN') {
          avisoUsuario = 'Usuário Super Admin não pode ser excluído.';
        } else if (targetUser.id === req.user?.id) {
          avisoUsuario = 'Não é possível excluir o próprio usuário logado.';
        } else if (
          targetUser.perfil === 'ADMIN' &&
          targetUser.empresaId &&
          usuarios.filter(
            (u) => u.id !== targetUser.id && u.empresaId === targetUser.empresaId && u.perfil === 'ADMIN' && u.ativo
          ).length === 0
        ) {
          avisoUsuario = 'Não é possível excluir o único Administrador ativo da empresa.';
        } else {
          usuarios.splice(userIdx, 1);
          // Libera vagas ocupadas pelo usuário excluído
          const nowIso = new Date().toISOString();
          for (const a of userRoleAssignments) {
            if (a.userId === targetUser.id && a.endDate == null) {
              a.endDate = nowIso;
              a.notes = a.notes ? `${a.notes} | Usuário excluído` : 'Usuário excluído';
              if (sb) {
                await sb
                  .from('user_role_assignments')
                  .update({ end_date: a.endDate, notes: a.notes })
                  .eq('id', a.id)
                  .then(() => {}, () => {});
              }
            }
          }
          if (sb) {
            await sb.from('usuarios').delete().eq('id', targetUser.id).then(() => {}, () => {});
          }
          usuarioExcluido = true;
        }
      }
    }

    res.json({ sucesso: true, colaborador: removido, usuarioExcluido, avisoUsuario });
  });

  // ==========================================
  // 5.3 ROTINA DE ABERTURA E FECHAMENTO DE TURNO / TROCO / KM DE ENTREGADOR
  // ==========================================
  function validarAptidaoEntregadorParaTurno(
    ent: Entregador,
    vec?: Veiculo,
    empId?: string
  ): { valido: boolean; motivo?: string } {
    const listaColabs = empId
      ? colaboradores.filter((c) => (c.empresaId || 'emp1') === empId)
      : colaboradores;
    const res = avaliarAptidaoRhEntregador({
      ent,
      colaboradores: listaColabs,
      usuarios,
      roles,
      veiculo: vec,
      exigirCnh: Boolean(vec),
    });
    return { valido: res.apto, motivo: res.motivo };
  }

  /** Timestamp preferencial para vincular pedido ao turno (entrega/despacho > criação). */
  function timestampPedidoParaTurno(p: Pedido): number {
    const iso = p.entregueEm || p.concluidoEm || p.despachadoEm || p.criadoEm;
    const ms = iso ? new Date(iso).getTime() : NaN;
    return Number.isFinite(ms) ? ms : 0;
  }

  function pedidoNoPeriodoDoTurno(p: Pedido, turno: TurnoEntregador): boolean {
    return timestampPedidoParaTurno(p) >= new Date(turno.dataHoraAbertura).getTime();
  }

  /**
   * Extrai totais por forma. Fallback usa pedido.total (não valorRecebido/nota do cliente).
   * Em DINHEIRO, desconta troco registrado no pedido quando houver.
   */
  function extrairTotaisPagamentoPedido(p: Pedido): {
    dinheiro: number;
    pix: number;
    cartao: number;
    fiado: number;
  } {
    const trocoPedido = Number(p.troco || 0);
    const esperadoPedido = Number(p.totalAjustado ?? p.total) || 0;

    if (p.pagamentosRealizados && p.pagamentosRealizados.length > 0) {
      let dinheiro = 0;
      let pix = 0;
      let cartao = 0;
      let fiado = 0;
      p.pagamentosRealizados.forEach((pg) => {
        const v = Number(pg.valor) || 0;
        if (pg.forma === 'DINHEIRO') dinheiro += Math.max(0, v - trocoPedido);
        else if (pg.forma === 'PIX') pix += v;
        else if (pg.forma === 'CARTAO_DEBITO' || pg.forma === 'CARTAO_CREDITO') cartao += v;
        else if (pg.forma === 'A_PRAZO_FIADO') fiado += v;
      });
      return { dinheiro, pix, cartao, fiado };
    }

    if (p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0) {
      let dinheiro = 0;
      let pix = 0;
      let cartao = 0;
      let fiado = 0;
      p.pagamentosPrevistos.forEach((pg) => {
        const v = Number(pg.valor) || 0;
        if (pg.forma === 'DINHEIRO') dinheiro += Math.max(0, v - trocoPedido);
        else if (pg.forma === 'PIX') pix += v;
        else if (pg.forma === 'CARTAO_DEBITO' || pg.forma === 'CARTAO_CREDITO') cartao += v;
        else if (pg.forma === 'A_PRAZO_FIADO') fiado += v;
      });
      return { dinheiro, pix, cartao, fiado };
    }

    const forma = p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO';
    const bruto = Number(p.total) || 0;
    let dinheiro = 0;
    let pix = 0;
    let cartao = 0;
    let fiado = 0;
    if (forma === 'DINHEIRO') {
      dinheiro = trocoPedido > 0 ? Math.max(0, bruto - trocoPedido) : bruto;
    } else if (forma === 'PIX') pix = bruto;
    else if (forma === 'CARTAO_DEBITO' || forma === 'CARTAO_CREDITO') cartao = bruto;
    else if (forma === 'A_PRAZO_FIADO') fiado = esperadoPedido || bruto;
    return { dinheiro, pix, cartao, fiado };
  }

  function agregarVendasDoTurno(turno: TurnoEntregador, empId: string) {
    const pedidosDoTurno = pedidos.filter(
      (p) =>
        belongsToTenant(p.empresaId, turno.empresaId || empId) &&
        p.entregadorId === turno.entregadorId &&
        (p.status === 'ENTREGUE' || p.status === 'CONCLUIDO') &&
        pedidoNoPeriodoDoTurno(p, turno)
    );

    let totalDinheiroVendas = 0;
    let totalPixVendas = 0;
    let totalCartaoVendas = 0;
    let totalPrazoVendas = 0;
    pedidosDoTurno.forEach((p) => {
      const t = extrairTotaisPagamentoPedido(p);
      totalDinheiroVendas += t.dinheiro;
      totalPixVendas += t.pix;
      totalCartaoVendas += t.cartao;
      totalPrazoVendas += t.fiado;
    });

    return {
      pedidosDoTurno,
      totalDinheiroVendas: Number(totalDinheiroVendas.toFixed(2)),
      totalPixVendas: Number(totalPixVendas.toFixed(2)),
      totalCartaoVendas: Number(totalCartaoVendas.toFixed(2)),
      totalPrazoVendas: Number(totalPrazoVendas.toFixed(2)),
    };
  }

  /**
   * Dinheiro físico esperado na pochete ao devolver o caixa:
   * trocoInicial + vendas em dinheiro − sangrias já recolhidas na base.
   */
  function dinheiroEsperadoNaPochete(turno: TurnoEntregador, totalDinheiroVendas: number): number {
    const troco = Number(turno.trocoInicial || 0);
    const sangrado = Number(turno.totalDinheiroSangrado || 0);
    return Number((troco + totalDinheiroVendas - sangrado).toFixed(2));
  }

  async function persistirTurnoELiberarRecursos(turno: TurnoEntregador, ent?: Entregador, vec?: Veiculo) {
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('turnos_entregador').update(mapTurnoToDb(turno)).eq('id', turno.id);
        if (vec) {
          await supabase.from('veiculos').update(mapVeiculoToDb(vec)).eq('id', vec.id);
        }
        if (ent) {
          await supabase.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', ent.id);
        }
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao sincronizar fechamento de turno:', err.message);
    }
  }

  function aplicarFechamentoNoTurno(params: {
    turno: TurnoEntregador;
    empId: string;
    kmFinal?: number;
    totalDinheiroInformado?: number;
    totalDinheiroEsperadoConferencia?: number;
    diferencaConferencia?: number;
    cascosP13Recolhidos?: number;
    cascosP20LRecolhidos?: number;
    observacoes?: string;
    fechamentoCaixaId?: string;
  }): TurnoEntregador {
    const {
      turno,
      empId,
      kmFinal,
      totalDinheiroInformado,
      totalDinheiroEsperadoConferencia,
      diferencaConferencia,
      cascosP13Recolhidos,
      cascosP20LRecolhidos,
      observacoes,
      fechamentoCaixaId,
    } = params;

    const ent = entregadores.find((e) => e.id === turno.entregadorId);
    const vec = veiculos.find((v) => v.id === turno.veiculoId);
    const kmFinalNum = Number(kmFinal) || turno.kmInicial;
    const kmRodados = Math.max(0, kmFinalNum - turno.kmInicial);

    const {
      pedidosDoTurno,
      totalDinheiroVendas,
      totalPixVendas,
      totalCartaoVendas,
      totalPrazoVendas,
    } = agregarVendasDoTurno(turno, empId);

    const esperadoConferencia =
      totalDinheiroEsperadoConferencia !== undefined
        ? Number(totalDinheiroEsperadoConferencia)
        : dinheiroEsperadoNaPochete(turno, totalDinheiroVendas);
    const dinheiroInformadoNum =
      totalDinheiroInformado !== undefined ? Number(totalDinheiroInformado) : esperadoConferencia;
    const diferencaDinheiro =
      diferencaConferencia !== undefined
        ? Number(diferencaConferencia)
        : Number((dinheiroInformadoNum - esperadoConferencia).toFixed(2));

    turno.dataHoraFechamento = new Date().toISOString();
    turno.kmFinal = kmFinalNum;
    turno.kmRodados = kmRodados;
    turno.totalEntregasRealizadas = pedidosDoTurno.length;
    turno.totalDinheiroVendas = totalDinheiroVendas;
    turno.totalPixVendas = totalPixVendas;
    turno.totalCartaoVendas = totalCartaoVendas;
    turno.totalPrazoVendas = totalPrazoVendas;
    turno.totalDinheiroEsperadoComTroco = esperadoConferencia;
    turno.totalDinheiroInformado = dinheiroInformadoNum;
    turno.diferencaDinheiro = diferencaDinheiro;
    turno.cascosP13Recolhidos = cascosP13Recolhidos ? Number(cascosP13Recolhidos) : 0;
    turno.cascosP20LRecolhidos = cascosP20LRecolhidos ? Number(cascosP20LRecolhidos) : 0;
    turno.status = 'FECHADO';
    if (fechamentoCaixaId) turno.fechamentoCaixaId = fechamentoCaixaId;
    if (observacoes) turno.observacoes = (turno.observacoes ? `${turno.observacoes} | ` : '') + observacoes;

    if (vec) {
      vec.kmAtual = Math.max(vec.kmAtual, kmFinalNum);
      vec.status = 'DISPONIVEL';
    }
    if (ent) {
      ent.trocoInicialAtual = undefined;
      ent.kmInicialAtual = undefined;
      ent.turnoAtivoId = undefined;
      ent.veiculoIdAtual = undefined;
    }

    return turno;
  }

  app.get(['/api/turnos', '/api/turnos/historico'], requireModule('frota_jornadas'), async (req, res) => {
    await getFreshTurnos();
    const empId = getTargetEmpresaId(req);
    const lista = empId ? turnos.filter((t) => (t.empresaId || 'emp1') === empId) : turnos;
    res.json(lista.sort((a, b) => new Date(b.dataHoraAbertura).getTime() - new Date(a.dataHoraAbertura).getTime()));
  });

  app.get('/api/turnos/ativo', requireModule('frota_jornadas'), async (req, res) => {
    await getFreshTurnos();
    const empId = getTargetEmpresaId(req);
    const { entregadorId } = req.query;
    if (!entregadorId) return res.status(400).json({ error: 'entregadorId é obrigatório' });

    const turnoAtivo = turnos.find(
      (t) =>
        t.entregadorId === String(entregadorId) &&
        t.status === 'EM_ANDAMENTO' &&
        (!empId || (t.empresaId || 'emp1') === empId)
    );

    res.json(turnoAtivo || null);
  });

  app.post('/api/turnos/abrir', requireModule('frota_jornadas'), requirePermission('gerenciarJornadas', 'realizarAcertoCaixa', 'despacharPedidos', 'acessarCadastros'), async (req, res) => {
    const { entregadorId, veiculoId, trocoInicial, kmInicial, observacoes } = req.body;
    const empId = getTargetEmpresaId(req) || 'emp1';

    if (!entregadorId || !veiculoId) {
      return res.status(400).json({ error: 'Entregador e Veículo são obrigatórios para iniciar o turno' });
    }

    await Promise.all([getFreshEntregadores(), getFreshColaboradores(), getFreshUsuarios(), getFreshVeiculos(), getFreshTurnos(), getFreshRoles()]);
    await vincularEntregadoresAoRh(empId);

    const ent = entregadores.find((e) => e.id === entregadorId);
    if (!ent) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (!belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    const vec = veiculos.find((v) => v.id === veiculoId);
    if (!vec) return res.status(404).json({ error: 'Veículo não encontrado' });
    if (!belongsToTenant(vec.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este veículo pertence a outra empresa.' });
    }

    // Regra 1: Um turno de entregador só pode ser iniciado se ele não estiver com um turno aberto
    const turnoExistente = turnos.find(
      (t) =>
        belongsToTenant(t.empresaId, empId) &&
        (t.entregadorId === entregadorId || (ent.colaboradorId && t.colaboradorId === ent.colaboradorId)) &&
        t.status === 'EM_ANDAMENTO'
    );
    if (turnoExistente) {
      return res.status(400).json({
        error: `O entregador "${ent.nome}" já possui um turno ativo em andamento (Veículo: ${turnoExistente.veiculoModelo} - ${turnoExistente.veiculoPlaca}). Finalize o turno atual ou transfira-o antes de iniciar um novo.`,
        turnoAtivo: turnoExistente,
      });
    }

    // Regra 2: O veículo não pode estar em uso por outro turno ativo
    const veiculoEmUso = turnos.find(
      (t) => belongsToTenant(t.empresaId, empId) && t.veiculoId === vec.id && t.status === 'EM_ANDAMENTO'
    );
    if (veiculoEmUso && veiculoEmUso.entregadorId !== ent.id) {
      return res.status(400).json({
        error: `O veículo ${vec.modelo} (${vec.placa}) já está em uso no turno em andamento de ${veiculoEmUso.entregadorNome}.`,
      });
    }

    // Regra 3: O colaborador tem que ser ativo e habilitado de acordo com o cargo
    const checagemAptidao = validarAptidaoEntregadorParaTurno(ent, vec, empId);
    if (!checagemAptidao.valido) {
      return res.status(400).json({ error: checagemAptidao.motivo });
    }

    const kmInicialNum = kmInicial !== undefined && kmInicial !== null ? Number(kmInicial) : vec.kmAtual;
    const trocoNum = Number(trocoInicial) || 0;

    const novoTurno: TurnoEntregador = {
      id: `turno_${Date.now()}`,
      empresaId: empId,
      entregadorId: ent.id,
      entregadorNome: ent.nome,
      colaboradorId: ent.colaboradorId,
      usuarioId: ent.usuarioIdVinculado,
      veiculoId: vec.id,
      veiculoPlaca: vec.placa,
      veiculoModelo: vec.modelo,
      dataHoraAbertura: new Date().toISOString(),
      trocoInicial: trocoNum,
      kmInicial: kmInicialNum,
      totalDinheiroSangrado: 0,
      status: 'EM_ANDAMENTO',
      observacoes: observacoes || `Início de turno com ${vec.modelo} (${vec.placa}) e troco de R$ ${trocoNum.toFixed(2)}`,
    };

    turnos.push(novoTurno);

    // Atualiza estado do veículo e do entregador
    vec.status = 'EM_USO';
    if (kmInicialNum > vec.kmAtual) {
      vec.kmAtual = kmInicialNum;
    }

    ent.veiculo = `${vec.modelo} (${vec.placa})`;
    ent.placa = vec.placa;
    ent.veiculoIdAtual = vec.id;
    ent.trocoInicialAtual = trocoNum;
    ent.kmInicialAtual = kmInicialNum;
    ent.turnoAtivoId = novoTurno.id;
    ent.status = 'DISPONIVEL';

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('turnos_entregador').upsert(mapTurnoToDb(novoTurno));
        await supabase.from('veiculos').update(mapVeiculoToDb(vec)).eq('id', vec.id);
        await supabase.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', ent.id);
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao sincronizar abertura de turno:', err.message);
    }

    res.status(201).json({
      sucesso: true,
      mensagem: `Turno de ${ent.nome} iniciado com sucesso com o veículo ${vec.placa} e troco inicial de R$ ${trocoNum.toFixed(2)}`,
      turno: novoTurno,
    });
  });

  app.post('/api/turnos/fechar', requireModule('frota_jornadas'), requirePermission('gerenciarJornadas', 'realizarAcertoCaixa', 'despacharPedidos', 'acessarCadastros'), async (req, res) => {
    const {
      turnoId,
      entregadorId,
      kmFinal,
      totalDinheiroInformado,
      totalDinheiroEsperadoConferencia,
      diferencaConferencia,
      cascosP13Recolhidos,
      cascosP20LRecolhidos,
      observacoes,
      fechamentoCaixaId,
    } = req.body;
    const empId = getTargetEmpresaId(req) || 'emp1';

    await Promise.all([getFreshTurnos(), getFreshPedidos(), getFreshEntregadores(), getFreshVeiculos()]);

    let turno = turnos.find((t) => t.id === turnoId);
    if (!turno && entregadorId) {
      turno = turnos.find(
        (t) => t.entregadorId === entregadorId && t.status === 'EM_ANDAMENTO' && belongsToTenant(t.empresaId, empId)
      );
    }

    if (!turno) {
      return res.status(404).json({ error: 'Nenhum turno ativo em aberto foi encontrado para encerramento' });
    }
    if (!belongsToTenant(turno.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este turno pertence a outra empresa.' });
    }
    if (turno.status !== 'EM_ANDAMENTO') {
      return res.status(400).json({ error: 'Este turno já está fechado.' });
    }

    const empTurno = empresas.find((e) => e.id === (turno!.empresaId || empId));
    const permiteForcarEmRota =
      empTurno?.configuracoes?.fechamentoTurnoComEmRota === 'PERMITIR_COM_CONFIRMACAO' &&
      Boolean(req.body?.forcarFechamentoComEmRota);

    const pedidosEmRotaTurno = pedidos.filter(
      (p) =>
        belongsToTenant(p.empresaId, turno!.empresaId || empId) &&
        p.entregadorId === turno!.entregadorId &&
        p.status === 'EM_ROTA'
    );
    if (pedidosEmRotaTurno.length > 0 && !permiteForcarEmRota) {
      const codigos = pedidosEmRotaTurno.slice(0, 3).map((p) => p.codigo).join(', ');
      return res.status(400).json({
        error: `Não é possível encerrar o turno: o entregador ainda possui ${pedidosEmRotaTurno.length} pedido(s) EM ROTA (${codigos}). Dê baixa ou devolva ao Kanban antes de fechar.`,
      });
    }

    const ent = entregadores.find((e) => e.id === turno!.entregadorId);
    const vec = veiculos.find((v) => v.id === turno!.veiculoId);

    aplicarFechamentoNoTurno({
      turno,
      empId,
      kmFinal,
      totalDinheiroInformado,
      totalDinheiroEsperadoConferencia,
      diferencaConferencia,
      cascosP13Recolhidos,
      cascosP20LRecolhidos,
      observacoes,
      fechamentoCaixaId,
    });

    await persistirTurnoELiberarRecursos(turno, ent, vec);

    res.json({
      sucesso: true,
      mensagem: `Turno encerrado. Quilometragem percorrida: ${turno.kmRodados || 0} km. Diferença de caixa: R$ ${Number(turno.diferencaDinheiro || 0).toFixed(2)}`,
      turno,
    });
  });

  // 5.3.1 Transferência e Assunção de Turno / Caixa / Rota Sem Conferência Prévia
  app.post(['/api/turnos/transferir', '/api/turnos/assumir'], requireModule('frota_jornadas'), requirePermission('gerenciarJornadas', 'realizarAcertoCaixa', 'despacharPedidos', 'acessarCadastros'), async (req, res) => {
    let { entregadorOrigemId, entregadorDestinoId, turnoId, motivo, observacoes } = req.body;
    const empId = getTargetEmpresaId(req);

    await Promise.all([getFreshEntregadores(), getFreshColaboradores(), getFreshUsuarios(), getFreshVeiculos(), getFreshTurnos(), getFreshRoles()]);
    await vincularEntregadoresAoRh(empId);

    if (!entregadorOrigemId && turnoId) {
      const turnoRef = turnos.find((t) => t.id === turnoId && (!empId || (t.empresaId || 'emp1') === empId));
      if (turnoRef) {
        entregadorOrigemId = turnoRef.entregadorId;
      }
    }

    if (!entregadorOrigemId || !entregadorDestinoId) {
      return res.status(400).json({ error: 'Informe o entregador do turno atual e o entregador que assumirá o turno.' });
    }
    if (entregadorOrigemId === entregadorDestinoId) {
      return res.status(400).json({ error: 'O entregador que vai assumir deve ser diferente do entregador de origem.' });
    }

    const origem = entregadores.find(
      (e) => e.id === entregadorOrigemId && (!empId || (e.empresaId || 'emp1') === empId)
    );
    const destino = entregadores.find(
      (e) => e.id === entregadorDestinoId && (!empId || (e.empresaId || 'emp1') === empId)
    );
    if (!origem || !destino) {
      return res.status(404).json({ error: 'Entregador de origem ou destino não encontrado nesta empresa.' });
    }

    const turnoOrigem = turnos.find(
      (t) =>
        t.entregadorId === origem.id &&
        t.status === 'EM_ANDAMENTO' &&
        (!empId || (t.empresaId || 'emp1') === empId)
    );
    const turnoDestinoExistente = turnos.find(
      (t) =>
        t.entregadorId === destino.id &&
        t.status === 'EM_ANDAMENTO' &&
        (!empId || (t.empresaId || 'emp1') === empId)
    );

    // Validação de Aptidão do Entregador que está assumindo o turno
    const vecOrigem = turnoOrigem?.veiculoId ? veiculos.find((v) => v.id === turnoOrigem.veiculoId) : undefined;
    const checagemDestino = validarAptidaoEntregadorParaTurno(destino, vecOrigem, empId);
    if (!checagemDestino.valido) {
      return res.status(400).json({
        error: `O entregador "${destino.nome}" não está apto para assumir o turno: ${checagemDestino.motivo}`,
      });
    }

    // Se o entregador destino já tiver um turno aberto com outro veículo
    if (turnoDestinoExistente && turnoOrigem && turnoDestinoExistente.veiculoId !== turnoOrigem.veiculoId) {
      return res.status(400).json({
        error: `O entregador "${destino.nome}" já possui outro turno aberto em andamento com o veículo ${turnoDestinoExistente.veiculoModelo} (${turnoDestinoExistente.veiculoPlaca}). Finalize o turno atual dele antes de assumir outro veículo.`,
      });
    }

    const pedidosEmRotaOrigem = pedidos.filter(
      (p) =>
        p.entregadorId === origem.id &&
        p.status === 'EM_ROTA' &&
        (!empId || (p.empresaId || 'emp1') === empId)
    );
    const pedidosEntreguesOrigem = pedidos.filter(
      (p) =>
        p.entregadorId === origem.id &&
        p.status === 'ENTREGUE' &&
        (!empId || (p.empresaId || 'emp1') === empId)
    );

    if (!turnoOrigem && pedidosEmRotaOrigem.length === 0 && pedidosEntreguesOrigem.length === 0) {
      return res.status(400).json({
        error: `${origem.nome} não possui turno aberto, pedidos em rota ou entregas pendentes de acerto para transferir.`,
      });
    }

    const agoraIso = new Date().toISOString();
    const horaFmt = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const motivoTexto = (motivo || observacoes || 'Substituição imediata em rota sem conferência prévia').trim();
    const responsavel = (req as any).user?.nome || 'Operação / Gerência';

    // Calcula dinheiro estimado em espécie já cobrado na pochete do entregador de origem
    let dinheiroVendasRepassado = 0;
    pedidosEntreguesOrigem.forEach((p) => {
      if (p.pagamentosRealizados && p.pagamentosRealizados.length > 0) {
        p.pagamentosRealizados.forEach((pg) => {
          if (pg.forma === 'DINHEIRO') dinheiroVendasRepassado += Number(pg.valor) || 0;
        });
      } else {
        const f = p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO';
        if (f === 'DINHEIRO') dinheiroVendasRepassado += Number(p.valorRecebido ?? p.total) || 0;
      }
    });

    const trocoRepassado = turnoOrigem ? Number(turnoOrigem.trocoInicial || 0) : 0;
    const totalEspecieEstimadoRepassado = Number((dinheiroVendasRepassado + trocoRepassado).toFixed(2));

    // 1. Transfere todos os pedidos EM_ROTA e ENTREGUE (ainda não acertados) para o novo entregador
    const todosTransferidos = [...pedidosEmRotaOrigem, ...pedidosEntreguesOrigem];
    const notaPedido = `\n[REPASSE DE CAIXA/ROTA SEM CONFERÊNCIA ${horaFmt} por ${responsavel}]: De ${origem.nome} para ${destino.nome} (${motivoTexto})`;
    todosTransferidos.forEach((p) => {
      p.entregadorId = destino.id;
      p.entregadorNome = `${destino.nome} (${destino.veiculo})`;
      p.versao += 1;
      p.observacoes = (p.observacoes || '') + notaPedido;
    });

    // 2. Transfere Turno / Troco Inicial / Veículo
    let turnoDestinoFinal: TurnoEntregador | undefined = turnoDestinoExistente;
    if (turnoOrigem) {
      turnoOrigem.dataHoraFechamento = agoraIso;
      turnoOrigem.kmFinal = turnoOrigem.kmInicial;
      turnoOrigem.kmRodados = 0;
      turnoOrigem.totalEntregasRealizadas = 0;
      turnoOrigem.totalDinheiroEsperadoComTroco = 0;
      turnoOrigem.totalDinheiroInformado = 0;
      turnoOrigem.diferencaDinheiro = 0;
      turnoOrigem.status = 'FECHADO';
      turnoOrigem.observacoes =
        (turnoOrigem.observacoes ? `${turnoOrigem.observacoes} | ` : '') +
        `[REPASSADO SEM CONFERÊNCIA PARA ${destino.nome} às ${horaFmt} — Troco R$ ${trocoRepassado.toFixed(2)} + ${pedidosEntreguesOrigem.length} entregue(s) + ${pedidosEmRotaOrigem.length} em rota]`;

      if (turnoDestinoExistente) {
        turnoDestinoExistente.trocoInicial = Number(
          ((turnoDestinoExistente.trocoInicial || 0) + trocoRepassado).toFixed(2)
        );
        turnoDestinoExistente.observacoes =
          (turnoDestinoExistente.observacoes ? `${turnoDestinoExistente.observacoes} | ` : '') +
          `[RECEBEU CAIXA SEM CONFERÊNCIA DE ${origem.nome} (+R$ ${trocoRepassado.toFixed(2)} troco): ${motivoTexto}]`;

        // Libera veículo de origem caso destino esteja com outro veículo
        if (turnoOrigem.veiculoId && turnoOrigem.veiculoId !== turnoDestinoExistente.veiculoId) {
          const vecOrig = veiculos.find((v) => v.id === turnoOrigem.veiculoId);
          if (vecOrig) vecOrig.status = 'DISPONIVEL';
        }
        turnoDestinoFinal = turnoDestinoExistente;
      } else {
        const novoTurnoDestino: TurnoEntregador = {
          id: `turno_${Date.now()}_tr`,
          empresaId: empId || turnoOrigem.empresaId || 'emp1',
          entregadorId: destino.id,
          entregadorNome: destino.nome,
          colaboradorId: destino.colaboradorId,
          usuarioId: destino.usuarioIdVinculado,
          veiculoId: turnoOrigem.veiculoId,
          veiculoPlaca: turnoOrigem.veiculoPlaca,
          veiculoModelo: turnoOrigem.veiculoModelo,
          dataHoraAbertura: agoraIso,
          trocoInicial: trocoRepassado,
          kmInicial: turnoOrigem.kmInicial,
          totalDinheiroSangrado: 0,
          status: 'EM_ANDAMENTO',
          observacoes: `[ASSUMIU SEM CONFERÊNCIA de ${origem.nome} às ${horaFmt}] Troco herdado: R$ ${trocoRepassado.toFixed(2)} | Dinheiro vendas na pochete: R$ ${dinheiroVendasRepassado.toFixed(2)} | ${motivoTexto}`,
        };
        turnos.push(novoTurnoDestino);
        turnoDestinoFinal = novoTurnoDestino;

        destino.veiculo = `${novoTurnoDestino.veiculoModelo} (${novoTurnoDestino.veiculoPlaca})`;
        destino.placa = novoTurnoDestino.veiculoPlaca;
        destino.veiculoIdAtual = novoTurnoDestino.veiculoId;
        destino.trocoInicialAtual = novoTurnoDestino.trocoInicial;
        destino.kmInicialAtual = novoTurnoDestino.kmInicial;
        destino.turnoAtivoId = novoTurnoDestino.id;
      }

      if (turnoDestinoExistente) {
        destino.trocoInicialAtual = turnoDestinoExistente.trocoInicial;
      }

      origem.trocoInicialAtual = undefined;
      origem.kmInicialAtual = undefined;
      origem.turnoAtivoId = undefined;
      origem.veiculoIdAtual = undefined;
    }

    sincronizarContagemEntregadores([origem.id, destino.id]);

    if (pedidosEmRotaOrigem.length > 0) {
      dispararNotificacaoPush({
        entregadorId: destino.id,
        titulo: `🔄 ${pedidosEmRotaOrigem.length} Entrega(s) Transferida(s) p/ Você`,
        corpo: `Você assumiu o caixa e a rota de ${origem.nome} (${motivoTexto}).`,
        tipo: 'ATUALIZACAO_ROTA',
        prioridade: 'ALTA',
      });
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        const promessas: Promise<any>[] = [];
        todosTransferidos.forEach((p) => {
          promessas.push(
            supabase
              .from('pedidos')
              .update({
                entregador_id: p.entregadorId,
                observacoes: p.observacoes,
                versao: p.versao,
              })
              .eq('id', p.id)
          );
        });
        if (turnoOrigem) {
          promessas.push(
            supabase.from('turnos_entregador').update(mapTurnoToDb(turnoOrigem)).eq('id', turnoOrigem.id)
          );
        }
        if (turnoDestinoFinal) {
          promessas.push(supabase.from('turnos_entregador').upsert(mapTurnoToDb(turnoDestinoFinal)));
        }
        promessas.push(supabase.from('entregadores').update(mapEntregadorToDb(origem)).eq('id', origem.id));
        promessas.push(supabase.from('entregadores').update(mapEntregadorToDb(destino)).eq('id', destino.id));
        await Promise.allSettled(promessas);
      }
    } catch (err: any) {
      console.warn('[Supabase Transferir Turno] Erro:', err?.message || err);
    }

    res.json({
      sucesso: true,
      mensagem: `Caixa e rota transferidos de ${origem.nome} para ${destino.nome} sem conferência prévia.`,
      resumo: {
        pedidosEmRotaTransferidos: pedidosEmRotaOrigem.length,
        pedidosEntreguesTransferidos: pedidosEntreguesOrigem.length,
        trocoRepassado,
        dinheiroVendasRepassado,
        totalEspecieEstimadoRepassado,
      },
      turnoDestino: turnoDestinoFinal || null,
      entregadorOrigem: origem,
      entregadorDestino: destino,
    });
  });

  // 5.1 Usuários e Gestão de Permissões (Higienizado e Blindado com RBAC Multi-Tenant)
  app.get('/api/usuarios', requirePermission('gerenciarUsuarios', 'acessarCadastros', 'verDashboardGerencial'), async (req: any, res) => {
    const uList = await getFreshUsuarios();
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshRoles(), getFreshUserRoleAssignments()]);

    let lista: Usuario[];
    if (req.isSuperAdmin) {
      lista = empId
        ? uList.filter((u) => (u.empresaId || 'emp1') === empId && u.perfil !== 'SUPER_ADMIN')
        : uList;
    } else {
      lista = uList.filter(
        (u) => u.perfil !== 'SUPER_ADMIN' && (u.empresaId || 'emp1') === empId
      );
    }

    res.json(lista.map((u) => enrichUsuarioWithRoles(sanitizeUsuarioParaListagem(u))));
  });

  app.post('/api/usuarios', async (req: any, res) => {
    if (!canManageUsers(req)) {
      return res.status(403).json({ error: 'Você não possui permissão para criar usuários.' });
    }

    const dados = req.body;
    if (!dados.nome || !dados.login) {
      return res.status(400).json({ error: 'Nome e login são obrigatórios' });
    }
    const empId = getTargetEmpresaId(req);
    const perfil = (dados.perfil || 'ATENDENTE_PDV') as Usuario['perfil'];

    if (!req.isSuperAdmin && perfil === 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Acesso negado: apenas o Super Admin pode criar contas Super Admin.' });
    }
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && perfil === 'ADMIN') {
      return res.status(403).json({ error: 'Apenas um Administrador pode conceder perfil de Administrador.' });
    }

    const targetEmpresaId = perfil === 'SUPER_ADMIN' ? undefined : (empId || dados.empresaId || 'emp1');

    await getFreshUsuarios();

    // Validação de unicidade de login/e-mail
    const loginClean = String(dados.login).toLowerCase().trim();
    const emailClean = String(dados.email || '').toLowerCase().trim();
    const duplicado = usuarios.find(
      (u) =>
        (u.login && u.login.toLowerCase().trim() === loginClean) ||
        (emailClean && u.email && u.email.toLowerCase().trim() === emailClean)
    );
    if (duplicado) {
      return res.status(400).json({ error: 'Já existe um usuário cadastrado com este login ou e-mail.' });
    }

    // Validação de limite de usuários ativos do plano da empresa
    if (targetEmpresaId && (dados.ativo ?? true)) {
      const erroLimite = validarLimiteUsuariosAtivos(targetEmpresaId);
      if (erroLimite) {
        return res.status(400).json({ error: erroLimite });
      }
    }

    const permissoesBase =
      defaultPermissoes[perfil as keyof typeof defaultPermissoes] || defaultPermissoes.ATENDENTE_PDV;

    const rawSenha = String(dados.senha || '').trim();
    const rawPin = String(dados.pinAcesso || '').trim();
    if (rawSenha && rawSenha !== '••••' && rawSenha.length < 6) {
      return res.status(400).json({ error: 'A senha deve conter pelo menos 6 caracteres.' });
    }
    const senhaPlana =
      rawSenha && rawSenha !== '••••'
        ? rawSenha
        : `Temp#${Math.random().toString(36).slice(2, 10)}`;
    const pinFinal = normalizarPinAcesso(
      rawPin && rawPin !== '••••' ? rawPin : ''
    );

    const novoUsuario: Usuario = {
      id: dados.id || `u_${Date.now()}`,
      empresaId: targetEmpresaId,
      nome: String(dados.nome).trim(),
      login: loginClean,
      email: emailClean || (loginClean.includes('@') ? loginClean : ''),
      telefone: String(dados.telefone || '').trim(),
      perfil,
      cargo:
        dados.cargo ||
        (perfil === 'ADMIN'
          ? 'Administrador'
          : perfil === 'GERENTE'
          ? 'Gerente'
          : perfil === 'ENTREGADOR'
          ? 'Entregador'
          : 'Atendente'),
      ativo: dados.ativo ?? true,
      senha: hashSenha(senhaPlana),
      pinAcesso: pinFinal,
      tokenVersion: 1,
      entregadorIdVinculado: dados.entregadorIdVinculado,
      permissoes: dados.permissoes ? { ...permissoesBase, ...dados.permissoes } : { ...permissoesBase },
      criadoEm: new Date().toISOString(),
      ultimoAcesso: new Date().toISOString(),
    };

    usuarios.push(novoUsuario);
    await sincronizarUsuariosParaColaboradores(targetEmpresaId || undefined);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('usuarios').upsert([
          {
            id: novoUsuario.id,
            empresa_id: novoUsuario.empresaId || null,
            nome: novoUsuario.nome,
            login: novoUsuario.login,
            email: novoUsuario.email,
            telefone: novoUsuario.telefone,
            perfil: novoUsuario.perfil,
            cargo: novoUsuario.cargo,
            ativo: novoUsuario.ativo,
            senha: novoUsuario.senha,
            pin_acesso: novoUsuario.pinAcesso,
            token_version: novoUsuario.tokenVersion,
            entregador_id_vinculado: novoUsuario.entregadorIdVinculado || null,
            permissoes: novoUsuario.permissoes,
          },
        ]);
      }
      await syncSupabaseAuthUser(novoUsuario.email || novoUsuario.login, senhaPlana, {
        nome: novoUsuario.nome,
        empresaId: novoUsuario.empresaId,
        perfil: novoUsuario.perfil,
        cargo: novoUsuario.cargo,
      });
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro usuario:', err?.message || err);
    }

    res.status(201).json(sanitizeUsuario(novoUsuario));
  });

  app.put('/api/usuarios/:id', async (req: any, res) => {
    if (!canManageUsers(req)) {
      return res.status(403).json({ error: 'Você não possui permissão para editar usuários.' });
    }

    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const user = usuarios.find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });

    if (user.perfil === 'SUPER_ADMIN' && !req.isSuperAdmin) {
      return res.status(403).json({ error: 'Acesso negado: você não pode modificar o Super Admin.' });
    }
    if (!req.isSuperAdmin && (user.empresaId || 'emp1') !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este usuário pertence a outra empresa.' });
    }

    const dados = req.body;
    if (!req.isSuperAdmin && dados.perfil === 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Acesso negado: apenas o Super Admin pode atribuir este perfil.' });
    }
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && dados.perfil === 'ADMIN' && user.perfil !== 'ADMIN') {
      return res.status(403).json({ error: 'Apenas um Administrador pode promover outro usuário a Administrador.' });
    }
    if (user.id === req.user?.id && (dados.ativo === false || (dados.perfil && dados.perfil !== user.perfil))) {
      return res.status(400).json({ error: 'Você não pode desativar ou rebaixar sua própria conta logada.' });
    }

    if (dados.login !== undefined || dados.email !== undefined) {
      const nextLogin = (dados.login !== undefined ? String(dados.login) : user.login).toLowerCase().trim();
      const nextEmail = (dados.email !== undefined ? String(dados.email) : user.email || '').toLowerCase().trim();
      const conflito = usuarios.find(
        (u) =>
          u.id !== id &&
          ((nextLogin && u.login && u.login.toLowerCase().trim() === nextLogin) ||
            (nextEmail && u.email && u.email.toLowerCase().trim() === nextEmail))
      );
      if (conflito) {
        return res.status(400).json({ error: 'Já existe outro usuário utilizando este login ou e-mail.' });
      }
    }

    if (dados.ativo !== undefined && Boolean(dados.ativo) && !user.ativo && user.perfil !== 'SUPER_ADMIN') {
      const erroLimite = validarLimiteUsuariosAtivos(user.empresaId || empId);
      if (erroLimite) {
        return res.status(400).json({ error: erroLimite });
      }
    }

    if (dados.nome !== undefined) user.nome = String(dados.nome).trim();
    if (dados.login !== undefined) user.login = String(dados.login).toLowerCase().trim();
    if (dados.email !== undefined) user.email = String(dados.email).toLowerCase().trim();
    if (dados.telefone !== undefined) user.telefone = String(dados.telefone).trim();
    if (dados.cargo !== undefined) user.cargo = dados.cargo;
    if (dados.perfil !== undefined) user.perfil = dados.perfil;
    if (dados.ativo !== undefined) user.ativo = Boolean(dados.ativo);

    const novaSenha = dados.senha !== undefined ? String(dados.senha).trim() : '';
    const novoPin = dados.pinAcesso !== undefined ? String(dados.pinAcesso).trim() : '';

    if (novaSenha !== '' && novaSenha !== '••••') {
      if (novaSenha.length < 6) {
        return res.status(400).json({ error: 'A senha deve conter pelo menos 6 caracteres.' });
      }
      user.senha = hashSenha(novaSenha);
      user.tokenVersion = (user.tokenVersion || 1) + 1;
    }
    if (dados.ativo === false) {
      user.tokenVersion = (user.tokenVersion || 1) + 1;
    }
    if (novoPin !== '' && novoPin !== '••••') {
      user.pinAcesso = normalizarPinAcesso(novoPin);
    }

    if (dados.entregadorIdVinculado !== undefined) {
      user.entregadorIdVinculado = dados.entregadorIdVinculado;
      if (dados.entregadorIdVinculado) {
        const entVinculado = entregadores.find(
          (e) => e.id === dados.entregadorIdVinculado && belongsToTenant(e.empresaId, user.empresaId || empId)
        );
        if (entVinculado) {
          entVinculado.usuarioIdVinculado = user.id;
          const colabDoUser = colaboradores.find((c) => c.usuarioIdVinculado === user.id);
          if (colabDoUser && !entVinculado.colaboradorId) {
            entVinculado.colaboradorId = colabDoUser.id;
          }
          const sbSync = getSupabase();
          if (sbSync) {
            await sbSync.from('entregadores').update(mapEntregadorToDb(entVinculado)).eq('id', entVinculado.id).then(() => {}, () => {});
          }
        }
      }
    }
    if (dados.permissoes !== undefined) {
      user.permissoes = { ...user.permissoes, ...dados.permissoes };
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('usuarios')
          .update({
            nome: user.nome,
            login: user.login,
            email: user.email,
            telefone: user.telefone,
            cargo: user.cargo,
            perfil: user.perfil,
            ativo: user.ativo,
            senha: user.senha,
            pin_acesso: user.pinAcesso,
            token_version: user.tokenVersion || 1,
            entregador_id_vinculado: user.entregadorIdVinculado || null,
            permissoes: user.permissoes,
          })
          .eq('id', id);

        if (novaSenha !== '' && novaSenha !== '••••' && novaSenha.length >= 6) {
          await syncSupabaseAuthUser(user.email || user.login, novaSenha, {
            nome: user.nome,
            empresaId: user.empresaId,
            perfil: user.perfil,
          });
        }
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro ao atualizar usuario:', err?.message || err);
    }

    res.json(sanitizeUsuario(user));
  });

  app.put('/api/usuarios/:id/alterar-senha', async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const user = usuarios.find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });

    if (!canManageUsers(req) && req.user?.id !== id) {
      return res.status(403).json({ error: 'Você não possui permissão para alterar a senha de outro usuário.' });
    }
    if (user.perfil === 'SUPER_ADMIN' && !req.isSuperAdmin) {
      return res.status(403).json({ error: 'Acesso negado: você não pode alterar a senha do Super Admin.' });
    }
    if (!req.isSuperAdmin && (user.empresaId || 'emp1') !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este usuário pertence a outra empresa.' });
    }

    const novaSenha = String(req.body?.novaSenha ?? req.body?.senha ?? '').trim();
    if (novaSenha.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve conter pelo menos 6 caracteres.' });
    }

    user.senha = hashSenha(novaSenha);
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    if (req.body?.pinAcesso !== undefined) {
      user.pinAcesso = normalizarPinAcesso(req.body.pinAcesso, user.pinAcesso || '');
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase
          .from('usuarios')
          .update({
            senha: user.senha,
            pin_acesso: user.pinAcesso,
            token_version: user.tokenVersion,
          })
          .eq('id', id);

        await syncSupabaseAuthUser(user.email || user.login, novaSenha, {
          nome: user.nome,
          empresaId: user.empresaId,
          perfil: user.perfil,
        });
      }
    } catch (err: any) {
      console.warn('[Supabase Alterar Senha] Erro:', err?.message || err);
    }

    res.json({ sucesso: true, mensagem: `Senha de ${user.nome} atualizada com sucesso!` });
  });

  app.put('/api/usuarios/:id/toggle-ativo', async (req: any, res) => {
    if (!canManageUsers(req)) {
      return res.status(403).json({ error: 'Você não possui permissão para gerenciar usuários.' });
    }

    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const user = usuarios.find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });

    if (user.perfil === 'SUPER_ADMIN' && !req.isSuperAdmin) {
      return res.status(403).json({ error: 'Acesso negado: você não pode alterar o status do Super Admin.' });
    }
    if (!req.isSuperAdmin && (user.empresaId || 'emp1') !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este usuário pertence a outra empresa.' });
    }
    if (user.id === req.user?.id) {
      return res.status(400).json({ error: 'Você não pode desativar sua própria conta logada.' });
    }
    if (user.ativo && user.perfil === 'ADMIN' && user.empresaId) {
      const outrosAdmins = usuarios.filter(
        (u) => u.id !== user.id && u.empresaId === user.empresaId && u.perfil === 'ADMIN' && u.ativo
      );
      if (outrosAdmins.length === 0) {
        return res.status(400).json({ error: 'Não é possível desativar o único Administrador ativo da empresa.' });
      }
    }

    if (!user.ativo && user.perfil !== 'SUPER_ADMIN') {
      const erroLimite = validarLimiteUsuariosAtivos(user.empresaId || empId);
      if (erroLimite) {
        return res.status(400).json({ error: erroLimite });
      }
    }

    user.ativo = !user.ativo;
    if (!user.ativo) {
      user.tokenVersion = (user.tokenVersion || 1) + 1;
    }

    // Ao inativar um colaborador, libera automaticamente suas vagas ocupadas nos cargos
    const encerradosPorInativacao: UserRoleAssignment[] = [];
    if (!user.ativo) {
      const nowIso = new Date().toISOString();
      for (const a of userRoleAssignments) {
        if (a.userId === user.id && a.endDate == null) {
          a.endDate = nowIso;
          a.notes = a.notes
            ? `${a.notes} | Vaga liberada por inativação do colaborador`
            : 'Vaga liberada por inativação do colaborador';
          encerradosPorInativacao.push(a);
        }
      }
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('usuarios').update({
          ativo: user.ativo,
          token_version: user.tokenVersion || 1,
        }).eq('id', id);
        for (const enc of encerradosPorInativacao) {
          await supabase
            .from('user_role_assignments')
            .update({ end_date: enc.endDate, notes: enc.notes || null })
            .eq('id', enc.id);
        }
      }
    } catch (err: any) {
      console.warn('[Supabase Sync] Erro ao alternar status do usuario:', err?.message || err);
    }

    res.json(sanitizeUsuario(user));
  });

  app.delete('/api/usuarios/:id', async (req: any, res) => {
    if (!canManageUsers(req)) {
      return res.status(403).json({ error: 'Você não possui permissão para excluir usuários.' });
    }

    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = usuarios.findIndex((u) => u.id === id);
    if (index === -1) return res.status(404).json({ error: 'Usuário não encontrado' });

    const target = usuarios[index];
    if (target.perfil === 'SUPER_ADMIN' && !req.isSuperAdmin) {
      return res.status(403).json({ error: 'Acesso negado: você não pode excluir o Super Admin.' });
    }
    if (!req.isSuperAdmin && (target.empresaId || 'emp1') !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este usuário pertence a outra empresa.' });
    }
    if (target.id === req.user?.id) {
      return res.status(400).json({ error: 'Você não pode excluir sua própria conta logada.' });
    }
    if (target.perfil === 'ADMIN' && target.empresaId) {
      const outrosAdmins = usuarios.filter(
        (u) => u.id !== target.id && u.empresaId === target.empresaId && u.perfil === 'ADMIN' && u.ativo
      );
      if (outrosAdmins.length === 0) {
        return res.status(400).json({ error: 'Não é possível excluir o único Administrador ativo da empresa.' });
      }
    }

    const [removido] = usuarios.splice(index, 1);
    const nowIso = new Date().toISOString();
    const assignmentsEncerrados: UserRoleAssignment[] = [];
    for (const a of userRoleAssignments) {
      if (a.userId === id && a.endDate == null) {
        a.endDate = nowIso;
        a.notes = a.notes ? `${a.notes} | Usuário excluído` : 'Usuário excluído';
        assignmentsEncerrados.push(a);
      }
    }
    const colabsDesvinculados: Colaborador[] = [];
    for (const c of colaboradores) {
      if (c.usuarioIdVinculado === id) {
        c.usuarioIdVinculado = '';
        colabsDesvinculados.push(c);
      }
    }
    const entsDesvinculados: Entregador[] = [];
    for (const e of entregadores) {
      if (e.usuarioIdVinculado === id) {
        e.usuarioIdVinculado = undefined;
        entsDesvinculados.push(e);
      }
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        for (const a of assignmentsEncerrados) {
          await supabase.from('user_role_assignments').update({ end_date: a.endDate, notes: a.notes || null }).eq('id', a.id);
        }
        for (const c of colabsDesvinculados) {
          await supabase.from('colaboradores').update({ usuario_id_vinculado: null }).eq('id', c.id);
        }
        for (const e of entsDesvinculados) {
          await supabase.from('entregadores').update({ usuario_id_vinculado: null }).eq('id', e.id);
        }
        await supabase.from('usuarios').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true, usuario: sanitizeUsuario(removido) });
  });

  app.post('/api/usuarios/login-pin', async (req: any, res) => {
    const { pin } = req.body;
    const empId = getTargetEmpresaId(req);
    if (!pin) return res.status(400).json({ error: 'PIN não informado' });
    if (!empId) return res.status(400).json({ error: 'Contexto de empresa não informado para login por PIN.' });

    await getFreshUsuarios();
    const user = usuarios.find(
      (u) =>
        u.ativo &&
        u.perfil !== 'SUPER_ADMIN' &&
        (u.empresaId || 'emp1') === empId &&
        u.pinAcesso === String(pin).trim()
    );
    if (!user) {
      return res.status(401).json({ error: 'PIN inválido ou usuário inativo nesta empresa.' });
    }

    user.ultimoAcesso = new Date().toISOString();
    const tokenJwt = gerarTokenJwt({
      userId: user.id,
      empresaId: user.empresaId,
      perfil: user.perfil,
      login: user.login,
      tokenVersion: user.tokenVersion || 1,
    });
    res.json({ sucesso: true, usuario: enrichUsuarioWithRoles(sanitizeUsuario(user)), token: tokenJwt });
  });

  // 5.1 Cargos (Roles) & Ocupação Temporal (User Role Assignments / Handover)
  function getActiveTitularAssignmentsForRole(roleId: string): UserRoleAssignment[] {
    const nowMs = Date.now();
    return userRoleAssignments.filter((a) => {
      if (a.roleId !== roleId || a.assignmentType !== 'titular') return false;
      const startMs = new Date(a.startDate).getTime();
      const endMs = a.endDate ? new Date(a.endDate).getTime() : Infinity;
      if (!(startMs <= nowMs && nowMs <= endMs)) return false;
      const usr = usuarios.find((u) => u.id === a.userId);
      return Boolean(usr && usr.ativo);
    });
  }

  async function ensureRoleExists(
    empresaId: string,
    rawName: string,
    department = 'Geral',
    permissions: Partial<PermissoesUsuario> = {},
    minVagas = 1
  ): Promise<Role> {
    const cleanName = rawName.trim();
    let role = roles.find(
      (r) => r.empresaId === empresaId && r.name.toLowerCase() === cleanName.toLowerCase()
    );
    const sb = getSupabase();
    if (!role) {
      role = {
        id: `role_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId,
        name: cleanName,
        department,
        quantidadeVagas: Math.max(1, minVagas),
        permissions: { ...permissions },
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      roles.push(role);
      if (sb) {
        await sb.from('roles').insert([{
          id: role.id,
          empresa_id: role.empresaId,
          name: role.name,
          department: role.department,
          quantidade_vagas: role.quantidadeVagas,
          permissions: role.permissions,
          is_active: role.isActive,
          created_at: role.createdAt,
        }]).then(() => {}, () => {});
      }
    } else if (role.quantidadeVagas < minVagas) {
      role.quantidadeVagas = minVagas;
      if (sb) {
        await sb.from('roles').update({ quantidade_vagas: role.quantidadeVagas }).eq('id', role.id).then(() => {}, () => {});
      }
    }
    return role;
  }

  app.get('/api/roles', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    try {
    const empId = getTargetEmpresaId(req);
    await Promise.all([
      getFreshUsuarios(),
      getFreshColaboradores(),
      getFreshRoles(),
      getFreshUserRoleAssignments(),
    ]);

    const sb = getSupabase();

    {
      // 1. Garante que todo cargo atribuído em Colaboradores (RH) ativos exista na tabela de Cargos (roles)
      const targetColabs = colaboradores.filter((c) => {
        const cargoNome = String(c.cargo || '').trim();
        return (!empId || (c.empresaId || 'emp1') === empId) && c.status === 'ATIVO' && Boolean(cargoNome);
      });
      for (const c of targetColabs) {
        const colabEmp = c.empresaId || empId || 'emp1';
        const cleanCargo = String(c.cargo || '').trim();
        const ativosMesmoCargo = targetColabs.filter(
          (x) => (x.empresaId || empId || 'emp1') === colabEmp && String(x.cargo || '').trim().toLowerCase() === cleanCargo.toLowerCase()
        ).length;
        const linkedUser = c.usuarioIdVinculado ? usuarios.find((u) => u.id === c.usuarioIdVinculado) : undefined;
        await ensureRoleExists(
          colabEmp,
          cleanCargo,
          linkedUser ? inferirDepartamentoPorPerfil(linkedUser.perfil) : 'Operações',
          linkedUser?.permissoes || {},
          Math.max(1, ativosMesmoCargo)
        );
      }

      // 2. Garante que todos os usuários ativos da empresa possuam cargo/ocupação inicial (backfill incremental)
      const targetUsers = usuarios.filter((u) => u.ativo && u.empresaId && (!empId || u.empresaId === empId));
      for (const u of targetUsers) {
        const jaTemVinculo = userRoleAssignments.some(
          (a) => a.userId === u.id && a.endDate == null
        );
        if (jaTemVinculo) continue;

        const roleName = (u.cargo || '').trim() || u.perfil;
        const role = await ensureRoleExists(
          u.empresaId!,
          roleName,
          inferirDepartamentoPorPerfil(u.perfil),
          u.permissoes || {},
          1
        );
        const ocupadasAtuais = getActiveTitularAssignmentsForRole(role.id).length;
        if (ocupadasAtuais >= role.quantidadeVagas) {
          role.quantidadeVagas = ocupadasAtuais + 1;
          if (sb) {
            await sb.from('roles').update({ quantidade_vagas: role.quantidadeVagas }).eq('id', role.id).then(() => {}, () => {});
          }
        }

        const novoVinculo: UserRoleAssignment = {
          id: `ura_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresaId: u.empresaId!,
          roleId: role.id,
          userId: u.id,
          startDate: u.criadoEm || new Date().toISOString(),
          endDate: null,
          assignmentType: 'titular',
          notes: 'Vínculo automático de colaborador ativo',
          createdAt: new Date().toISOString(),
        };
        userRoleAssignments.push(novoVinculo);
        if (sb) {
          await sb.from('user_role_assignments').insert([{
            id: novoVinculo.id,
            empresa_id: novoVinculo.empresaId,
            role_id: novoVinculo.roleId,
            user_id: novoVinculo.userId,
            start_date: novoVinculo.startDate,
            end_date: null,
            assignment_type: novoVinculo.assignmentType,
            notes: novoVinculo.notes,
            created_at: novoVinculo.createdAt,
          }]).then(() => {}, () => {});
        }
      }
    }

    const now = new Date();
    const lista = roles
      .filter((r) => !empId || r.empresaId === empId)
      .map((r) => {
        const currentHolder = getRoleHolderAtDate(r.id, now, r.empresaId);
        const activeHolders = userRoleAssignments
          .filter((a) => {
            if (a.roleId !== r.id) return false;
            const startMs = new Date(a.startDate).getTime();
            const endMs = a.endDate ? new Date(a.endDate).getTime() : Infinity;
            if (!(startMs <= now.getTime() && now.getTime() <= endMs)) return false;
            const usr = usuarios.find((u) => u.id === a.userId);
            return Boolean(usr && usr.ativo);
          })
          .map((a) => {
            const u = usuarios.find((usr) => usr.id === a.userId);
            return {
              assignmentId: a.id,
              roleId: a.roleId,
              roleName: r.name,
              userId: a.userId,
              userName: u?.nome || 'Colaborador',
              assignmentType: a.assignmentType,
              startDate: a.startDate,
              endDate: a.endDate ?? null,
            };
          });

        // Inclui colaboradores ativos (RH) atribuídos a este cargo que ainda não tenham assignment direto neste role
        const holderUserIds = new Set(activeHolders.map((h) => h.userId));
        const colabsNoCargo = colaboradores.filter(
          (c) =>
            c.status === 'ATIVO' &&
            (c.empresaId || 'emp1') === r.empresaId &&
            (c.cargo || '').trim().toLowerCase() === r.name.toLowerCase() &&
            (!c.usuarioIdVinculado || !holderUserIds.has(c.usuarioIdVinculado))
        );
        for (const c of colabsNoCargo) {
          activeHolders.push({
            assignmentId: `colab_${c.id}`,
            roleId: r.id,
            roleName: r.name,
            userId: c.usuarioIdVinculado || c.id,
            userName: c.nome,
            assignmentType: 'titular',
            startDate: c.dataAdmissao || c.criadoEm || now.toISOString(),
            endDate: null,
          });
        }

        const quantidadeVagas = Math.max(1, Number(r.quantidadeVagas || 1));
        const vagasOcupadas = activeHolders.filter((h) => h.assignmentType === 'titular').length;
        const vagasDisponiveis = Math.max(0, quantidadeVagas - vagasOcupadas);
        return {
          ...r,
          quantidadeVagas,
          vagasOcupadas,
          vagasDisponiveis,
          currentHolder,
          activeHolders,
        };
      });
    res.json(lista);
    } catch (err: any) {
      console.error('[Cargos] Falha ao listar:', err);
      res.status(500).json({ error: err?.message || 'Erro ao carregar cargos.' });
    }
  });

  app.post('/api/roles', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const empId = getTargetEmpresaId(req) || 'emp1';
    const { name, department, quantidadeVagas = 1, permissions, realizaEntregas, atuaNaProducao, isActive = true } = req.body || {};
    const nomeLimpo = String(name || '').trim();
    if (!nomeLimpo) {
      return res.status(400).json({ error: 'Informe o nome do cargo.' });
    }
    const vagasNum = Math.max(1, Math.floor(Number(quantidadeVagas) || 1));

    const duplicado = roles.find(
      (r) => r.empresaId === empId && r.name.toLowerCase() === nomeLimpo.toLowerCase()
    );
    if (duplicado) {
      return res.status(409).json({ error: 'Já existe um cargo com este nome nesta empresa.' });
    }

    const novoRole: Role = {
      id: `role_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      empresaId: empId,
      name: nomeLimpo,
      department: String(department || 'Geral').trim(),
      quantidadeVagas: vagasNum,
      permissions: permissions || {},
      realizaEntregas: typeof realizaEntregas === 'boolean' ? realizaEntregas : ehCargoDeEntrega(nomeLimpo),
      atuaNaProducao: Boolean(atuaNaProducao),
      isActive: Boolean(isActive),
      createdAt: new Date().toISOString(),
    };
    roles.push(novoRole);

    try {
      const supabase = getSupabase();
      if (supabase) {
        const insertPayload: any = {
          id: novoRole.id,
          empresa_id: novoRole.empresaId,
          name: novoRole.name,
          department: novoRole.department,
          quantidade_vagas: novoRole.quantidadeVagas,
          permissions: novoRole.permissions,
          realiza_entregas: novoRole.realizaEntregas,
          atua_na_producao: novoRole.atuaNaProducao,
          is_active: novoRole.isActive,
          created_at: novoRole.createdAt,
        };
        const ins = await supabase.from('roles').insert([insertPayload]);
        if (ins?.error && /realiza_entregas|atua_na_producao/.test(String(ins.error.message || ''))) {
          delete insertPayload.realiza_entregas;
          delete insertPayload.atua_na_producao;
          await supabase.from('roles').insert([insertPayload]);
        }
      }
    } catch (err: any) {
      console.warn('[Supabase Role Insert] Erro:', err?.message || err);
    }

    res.status(201).json({
      ...novoRole,
      vagasOcupadas: 0,
      vagasDisponiveis: novoRole.quantidadeVagas,
      currentHolder: null,
      activeHolders: [],
    });
  });

  app.put('/api/roles/:id', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const role = roles.find((r) => r.id === id && (!empId || r.empresaId === empId));
    if (!role) return res.status(404).json({ error: 'Cargo não encontrado.' });

    const oldName = role.name;
    const oldRealizaEntregas = Boolean(role.realizaEntregas);
    const { name, department, quantidadeVagas, permissions, realizaEntregas, atuaNaProducao, isActive } = req.body || {};
    let nomeAlterado = false;
    if (name !== undefined) {
      const nomeLimpo = String(name).trim();
      if (!nomeLimpo) return res.status(400).json({ error: 'Nome do cargo inválido.' });
      const duplicado = roles.find(
        (r) => r.id !== id && r.empresaId === role.empresaId && r.name.toLowerCase() === nomeLimpo.toLowerCase()
      );
      if (duplicado) return res.status(409).json({ error: 'Já existe outro cargo com este nome.' });
      if (nomeLimpo !== oldName) {
        nomeAlterado = true;
      }
      role.name = nomeLimpo;
    }
    if (quantidadeVagas !== undefined) {
      const vagasNum = Math.max(1, Math.floor(Number(quantidadeVagas) || 1));
      const ocupadas = getActiveTitularAssignmentsForRole(role.id).length;
      if (vagasNum < ocupadas) {
        return res.status(400).json({
          error: `Não é possível reduzir para ${vagasNum} vaga(s) porque há ${ocupadas} colaborador(es) ativo(s) ocupando este cargo.`,
        });
      }
      role.quantidadeVagas = vagasNum;
    }
    const realizaEntregasAlterado =
      realizaEntregas !== undefined && Boolean(realizaEntregas) !== oldRealizaEntregas;
    if (realizaEntregasAlterado && !Boolean(realizaEntregas)) {
      await Promise.all([getFreshColaboradores(), getFreshEntregadores(), getFreshTurnos(), getFreshPedidos()]);
      const colabsDoCargo = colaboradores.filter(
        (c) =>
          (c.empresaId || 'emp1') === role.empresaId &&
          (c.cargo || '').trim().toLowerCase() === oldName.toLowerCase()
      );
      for (const c of colabsDoCargo) {
        const entVinculado = entregadores.find(
          (e) => belongsToTenant(e.empresaId, role.empresaId) && e.colaboradorId === c.id
        );
        if (entVinculado) {
          const bloqueio = entregadorEmOperacaoAtiva(entVinculado.id, role.empresaId);
          if (bloqueio) {
            return res.status(400).json({
              error: `Não é possível desativar entregas nesta função porque "${c.nome}" ${bloqueio}.`,
            });
          }
        }
      }
    }

    if (department !== undefined) role.department = String(department).trim();
    if (permissions !== undefined) role.permissions = permissions;
    if (realizaEntregas !== undefined) role.realizaEntregas = Boolean(realizaEntregas);
    if (atuaNaProducao !== undefined) role.atuaNaProducao = Boolean(atuaNaProducao);
    if (isActive !== undefined) role.isActive = Boolean(isActive);

    try {
      const supabase = getSupabase();
      if (supabase) {
        const updatePayload: any = {
          name: role.name,
          department: role.department,
          quantidade_vagas: role.quantidadeVagas,
          permissions: role.permissions,
          realiza_entregas: role.realizaEntregas,
          atua_na_producao: role.atuaNaProducao,
          is_active: role.isActive,
        };
        const upd = await supabase.from('roles').update(updatePayload).eq('id', role.id);
        if (upd?.error && /realiza_entregas|atua_na_producao/.test(String(upd.error.message || ''))) {
          delete updatePayload.realiza_entregas;
          delete updatePayload.atua_na_producao;
          await supabase.from('roles').update(updatePayload).eq('id', role.id);
        }
      }

      // Propaga o novo nome do cargo para usuários, colaboradores e OPs vinculadas
      if (nomeAlterado) {
        const activeUserIds = new Set(
          getActiveTitularAssignmentsForRole(role.id).map((a) => a.userId)
        );
        for (const u of usuarios) {
          if (
            u.empresaId === role.empresaId &&
            (activeUserIds.has(u.id) || (u.cargo || '').trim().toLowerCase() === oldName.toLowerCase())
          ) {
            u.cargo = role.name;
            if (supabase) {
              await supabase.from('usuarios').update({ cargo: role.name }).eq('id', u.id).then(() => {}, () => {});
            }
          }
        }
        for (const c of colaboradores) {
          if (
            (c.empresaId || 'emp1') === role.empresaId &&
            ((c.cargo || '').trim().toLowerCase() === oldName.toLowerCase() ||
              (c.usuarioIdVinculado && activeUserIds.has(c.usuarioIdVinculado)))
          ) {
            c.cargo = role.name;
            if (supabase) {
              await supabase.from('colaboradores').update({ cargo: role.name }).eq('id', c.id).then(() => {}, () => {});
            }
          }
        }
        for (const op of ordensProducao) {
          if (op.empresaId === role.empresaId && op.roleId === role.id) {
            op.roleName = role.name;
          }
        }
      }

      if (realizaEntregasAlterado) {
        await Promise.all([getFreshColaboradores(), getFreshEntregadores()]);
        const colabsDoCargo = colaboradores.filter(
          (c) =>
            (c.empresaId || 'emp1') === role.empresaId &&
            (c.cargo || '').trim().toLowerCase() === role.name.toLowerCase()
        );
        for (const c of colabsDoCargo) {
          c.atuaComoEntregador = Boolean(role.realizaEntregas);
          await persistirColaboradorDb(supabase, c, 'update').catch(() => {});
          await sincronizarColaboradorComEntregador(c, role.empresaId);
        }
      }
    } catch (err: any) {
      console.warn('[Supabase Role Update] Erro:', err?.message || err);
    }

    const vagasOcupadas = getActiveTitularAssignmentsForRole(role.id).length;
    res.json({
      ...role,
      vagasOcupadas,
      vagasDisponiveis: Math.max(0, role.quantidadeVagas - vagasOcupadas),
      currentHolder: getRoleHolderAtDate(role.id, new Date(), role.empresaId),
    });
  });

  app.delete('/api/roles/:id', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshRoles(), getFreshUserRoleAssignments(), getFreshUsuarios()]);

    const idx = roles.findIndex((r) => r.id === id && (!empId || r.empresaId === empId));
    if (idx === -1) return res.status(404).json({ error: 'Cargo não encontrado.' });

    const role = roles[idx];
    const ocupadas = getActiveTitularAssignmentsForRole(role.id).length;
    if (ocupadas > 0) {
      return res.status(400).json({
        error: `Não é possível excluir o cargo "${role.name}" enquanto houver ${ocupadas} colaborador(es) ativo(s) ocupando a vaga. Libere ou transfira as vagas antes.`,
      });
    }

    roles.splice(idx, 1);
    for (let i = userRoleAssignments.length - 1; i >= 0; i--) {
      if (userRoleAssignments[i].roleId === role.id) {
        userRoleAssignments.splice(i, 1);
      }
    }

    try {
      const sb = getSupabase();
      if (sb) {
        await sb.from('user_role_assignments').delete().eq('role_id', role.id);
        await sb.from('roles').delete().eq('id', role.id);
      }
    } catch (err: any) {
      console.warn('[Supabase Role Delete] Erro:', err?.message || err);
    }

    res.json({ sucesso: true, role });
  });

  app.get('/api/roles/:id/assignments', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshRoles(), getFreshUserRoleAssignments(), getFreshUsuarios()]);
    const role = roles.find((r) => r.id === id && (!empId || r.empresaId === empId));
    if (!role) return res.status(404).json({ error: 'Cargo não encontrado.' });

    const timeline = userRoleAssignments
      .filter((a) => a.roleId === role.id)
      .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())
      .map((a) => {
        const u = usuarios.find((usr) => usr.id === a.userId);
        const creator = a.createdByUserId ? usuarios.find((usr) => usr.id === a.createdByUserId) : undefined;
        return {
          ...a,
          userName: u?.nome || 'Usuário removido',
          userLogin: u?.login,
          userAtivo: u?.ativo ?? false,
          roleName: role.name,
          roleDepartment: role.department,
          createdByUserName: creator?.nome,
        };
      });

    res.json({ role, timeline });
  });

  app.get('/api/roles/:id/holder', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const targetDate = req.query.date ? String(req.query.date) : new Date().toISOString();
    await Promise.all([getFreshRoles(), getFreshUserRoleAssignments(), getFreshUsuarios()]);
    const role = roles.find((r) => r.id === id && (!empId || r.empresaId === empId));
    if (!role) return res.status(404).json({ error: 'Cargo não encontrado.' });

    const holder = getRoleHolderAtDate(role.id, targetDate, role.empresaId);
    res.json({ roleId: role.id, roleName: role.name, targetDate, holder });
  });

  app.post('/api/roles/:id/transferir', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const {
      newUserId,
      transitionDate,
      mode = 'imediato',
      transitionEndDate,
      assignmentType = 'titular',
      targetAssignmentId,
      releasePreviousRole = false,
      notes,
    } = req.body || {};

    await Promise.all([getFreshUsuarios(), getFreshColaboradores(), getFreshRoles(), getFreshUserRoleAssignments()]);
    const role = roles.find((r) => r.id === id && (!empId || r.empresaId === empId));
    if (!role) return res.status(404).json({ error: 'Cargo não encontrado.' });

    const novoUsuario = usuarios.find((u) => u.id === newUserId && u.empresaId === role.empresaId);
    if (!novoUsuario) {
      return res.status(404).json({ error: 'Novo ocupante não encontrado nesta empresa.' });
    }
    if (!novoUsuario.ativo) {
      return res.status(400).json({ error: 'Não é possível atribuir um cargo a um usuário inativo.' });
    }

    const startIso = transitionDate ? new Date(transitionDate).toISOString() : new Date().toISOString();
    const startMs = new Date(startIso).getTime();
    if (!Number.isFinite(startMs)) {
      return res.status(400).json({ error: 'Data de transição inválida.' });
    }

    let endIso: string | null = null;
    if (transitionEndDate) {
      const endMs = new Date(transitionEndDate).getTime();
      if (!Number.isFinite(endMs) || endMs < startMs) {
        return res.status(400).json({ error: 'A data final não pode ser anterior à data de início da transição.' });
      }
      endIso = new Date(endMs).toISOString();
    }

    const effectiveType: AssignmentType =
      mode === 'transicao' ? 'transicao' : (['titular', 'interino', 'transicao'].includes(assignmentType) ? assignmentType : 'titular');

    const activeTitulares = getActiveTitularAssignmentsForRole(role.id);
    if (
      effectiveType === 'titular' &&
      activeTitulares.some((a) => a.userId === novoUsuario.id && a.id !== targetAssignmentId)
    ) {
      return res.status(400).json({
        error: `${novoUsuario.nome} já ocupa uma vaga titular ativa neste cargo.`,
      });
    }

    const encerrados: UserRoleAssignment[] = [];
    if (effectiveType === 'titular') {
      const maxVagas = Math.max(1, Number(role.quantidadeVagas || 1));

      if (mode === 'atribuir') {
        if (activeTitulares.length >= maxVagas) {
          return res.status(400).json({
            error: `Todas as ${maxVagas} vaga(s) do cargo "${role.name}" estão ocupadas (${activeTitulares.length}/${maxVagas}). Inative o ocupante atual, mova-o para outro cargo ou aumente o número de vagas.`,
          });
        }
      } else if (targetAssignmentId) {
        if (String(targetAssignmentId).startsWith('colab_')) {
          const colabIdAlvo = String(targetAssignmentId).slice('colab_'.length);
          const colabAlvo = colaboradores.find(
            (c) => c.id === colabIdAlvo && belongsToTenant(c.empresaId, role.empresaId)
          );
          if (!colabAlvo) {
            return res.status(404).json({ error: 'Ocupação de colaborador alvo não encontrada.' });
          }
          if (colabAlvo.usuarioIdVinculado) {
            const realExistente = userRoleAssignments.find(
              (a) => a.userId === colabAlvo.usuarioIdVinculado && a.roleId === role.id && a.endDate == null
            );
            if (realExistente) {
              realExistente.endDate = startIso;
              encerrados.push(realExistente);
            } else {
              const materializado: UserRoleAssignment = {
                id: `ura_${Date.now()}_mat_${Math.random().toString(36).slice(2, 5)}`,
                empresaId: role.empresaId,
                roleId: role.id,
                userId: colabAlvo.usuarioIdVinculado,
                startDate: colabAlvo.dataAdmissao || colabAlvo.criadoEm || startIso,
                endDate: startIso,
                assignmentType: 'titular',
                notes: 'Materializado e encerrado na transferência de cargo',
                createdAt: new Date().toISOString(),
              };
              userRoleAssignments.push(materializado);
              const sbMat = getSupabase();
              if (sbMat) {
                await sbMat.from('user_role_assignments').insert([{
                  id: materializado.id,
                  empresa_id: materializado.empresaId,
                  role_id: materializado.roleId,
                  user_id: materializado.userId,
                  start_date: materializado.startDate,
                  end_date: materializado.endDate,
                  assignment_type: materializado.assignmentType,
                  notes: materializado.notes,
                  created_at: materializado.createdAt,
                }]).then(() => {}, () => {});
              }
            }
          }
          colabAlvo.cargo = '';
          const sbColab = getSupabase();
          if (sbColab) {
            await sbColab.from('colaboradores').update({ cargo: '' }).eq('id', colabAlvo.id).then(() => {}, () => {});
          }
        } else {
          const alvo = activeTitulares.find((a) => a.id === targetAssignmentId);
          if (!alvo) {
            return res.status(404).json({ error: 'Ocupação alvo para substituição não encontrada.' });
          }
          if (new Date(alvo.startDate).getTime() > startMs) {
            return res.status(400).json({
              error: `A data de transição não pode ser anterior ao início da ocupação atual (${alvo.startDate}).`,
            });
          }
          alvo.endDate = startIso;
          encerrados.push(alvo);
        }
      } else if (activeTitulares.length >= maxVagas) {
        if (activeTitulares.length === 1) {
          const alvo = activeTitulares[0];
          if (new Date(alvo.startDate).getTime() > startMs) {
            return res.status(400).json({
              error: `A data de transição não pode ser anterior ao início da ocupação atual (${alvo.startDate}).`,
            });
          }
          alvo.endDate = startIso;
          encerrados.push(alvo);
        } else {
          return res.status(400).json({
            error: `Este cargo possui ${activeTitulares.length}/${maxVagas} vagas ocupadas. Selecione qual ocupante será substituído ou libere uma vaga antes.`,
          });
        }
      }
    }

    // Se solicitado, libera a vaga anterior do colaborador em outro cargo
    if (releasePreviousRole) {
      for (const a of userRoleAssignments) {
        if (a.userId === novoUsuario.id && a.roleId !== role.id && a.endDate == null) {
          a.endDate = startIso;
          a.notes = a.notes
            ? `${a.notes} | Movido para ${role.name}`
            : `Movido para ${role.name}`;
          encerrados.push(a);
        }
      }
    }

    const novoVinculo: UserRoleAssignment = {
      id: `ura_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      empresaId: role.empresaId,
      roleId: role.id,
      userId: novoUsuario.id,
      startDate: startIso,
      endDate: endIso,
      assignmentType: effectiveType,
      notes: notes ? String(notes).trim() : (mode === 'transicao' ? 'Período de transição / passagem de bastão' : 'Transferência de cargo'),
      createdByUserId: req.user?.id,
      createdAt: new Date().toISOString(),
    };
    userRoleAssignments.push(novoVinculo);

    try {
      const supabase = getSupabase();
      if (supabase) {
        for (const enc of encerrados) {
          await supabase
            .from('user_role_assignments')
            .update({ end_date: enc.endDate })
            .eq('id', enc.id);
        }
        await supabase.from('user_role_assignments').insert([{
          id: novoVinculo.id,
          empresa_id: novoVinculo.empresaId,
          role_id: novoVinculo.roleId,
          user_id: novoVinculo.userId,
          start_date: novoVinculo.startDate,
          end_date: novoVinculo.endDate,
          assignment_type: novoVinculo.assignmentType,
          notes: novoVinculo.notes || null,
          created_by_user_id: novoVinculo.createdByUserId || null,
          created_at: novoVinculo.createdAt,
        }]);
      }
    } catch (err: any) {
      console.warn('[Supabase Handover] Erro:', err?.message || err);
    }

    novoUsuario.cargo = role.name;
    const colabVinculado = colaboradores.find(
      (c) => c.usuarioIdVinculado === novoUsuario.id && (c.empresaId || 'emp1') === role.empresaId
    );
    if (colabVinculado) colabVinculado.cargo = role.name;
    try {
      const sbCargo = getSupabase();
      if (sbCargo) {
        await sbCargo.from('usuarios').update({ cargo: role.name }).eq('id', novoUsuario.id);
        if (colabVinculado) {
          await sbCargo.from('colaboradores').update({ cargo: role.name }).eq('id', colabVinculado.id);
        }
      }
    } catch (err: any) {
      console.warn('[Cargo] Erro ao alinhar função do colaborador:', err?.message || err);
    }

    res.status(201).json({
      sucesso: true,
      assignment: {
        ...novoVinculo,
        userName: novoUsuario.nome,
        roleName: role.name,
      },
      encerradosIds: encerrados.map((e) => e.id),
    });
  });

  app.post('/api/roles/:id/assignments/:assignmentId/encerrar', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const { id, assignmentId } = req.params;
    const { endDate, notes } = req.body || {};
    const empId = getTargetEmpresaId(req);

    await Promise.all([getFreshRoles(), getFreshUserRoleAssignments(), getFreshColaboradores(), getFreshUsuarios()]);
    const role = roles.find((r) => r.id === id && (!empId || r.empresaId === empId));
    if (!role) return res.status(404).json({ error: 'Cargo não encontrado.' });

    let assignment = userRoleAssignments.find(
      (a) => a.id === assignmentId && a.roleId === id && (!empId || a.empresaId === empId)
    );
    const endIso = endDate ? new Date(endDate).toISOString() : new Date().toISOString();

    if (!assignment && String(assignmentId).startsWith('colab_')) {
      const colabIdAlvo = String(assignmentId).slice('colab_'.length);
      const colab = colaboradores.find(
        (c) => c.id === colabIdAlvo && belongsToTenant(c.empresaId, role.empresaId)
      );
      if (!colab) return res.status(404).json({ error: 'Vínculo de ocupação não encontrado.' });

      const startDateColab = colab.dataAdmissao || colab.criadoEm || endIso;
      if (new Date(endIso).getTime() < new Date(startDateColab).getTime()) {
        return res.status(400).json({ error: 'A data de encerramento não pode ser anterior à data de início.' });
      }

      const sb = getSupabase();
      colab.cargo = '';
      if (sb) {
        await sb.from('colaboradores').update({ cargo: '' }).eq('id', colab.id).then(() => {}, () => {});
      }
      if (colab.usuarioIdVinculado) {
        const usr = usuarios.find((u) => u.id === colab.usuarioIdVinculado);
        if (usr && (usr.cargo || '').trim().toLowerCase() === role.name.toLowerCase()) {
          usr.cargo = '';
          if (sb) await sb.from('usuarios').update({ cargo: '' }).eq('id', usr.id).then(() => {}, () => {});
        }
        assignment = {
          id: `ura_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresaId: role.empresaId,
          roleId: role.id,
          userId: colab.usuarioIdVinculado,
          startDate: new Date(startDateColab).toISOString(),
          endDate: endIso,
          assignmentType: 'titular',
          notes: notes ? `Encerrado: ${String(notes)}` : 'Ocupação de RH encerrada',
          createdByUserId: req.user?.id,
          createdAt: new Date().toISOString(),
        };
        userRoleAssignments.push(assignment);
        if (sb) {
          await sb.from('user_role_assignments').insert([{
            id: assignment.id,
            empresa_id: assignment.empresaId,
            role_id: assignment.roleId,
            user_id: assignment.userId,
            start_date: assignment.startDate,
            end_date: assignment.endDate,
            assignment_type: assignment.assignmentType,
            notes: assignment.notes || null,
            created_by_user_id: assignment.createdByUserId || null,
            created_at: assignment.createdAt,
          }]);
        }
        return res.json({ sucesso: true, assignment });
      }

      return res.json({
        sucesso: true,
        assignment: {
          id: assignmentId,
          empresaId: role.empresaId,
          roleId: role.id,
          userId: colab.id,
          startDate: startDateColab,
          endDate: endIso,
          assignmentType: 'titular',
        },
      });
    }

    if (!assignment) return res.status(404).json({ error: 'Vínculo de ocupação não encontrado.' });

    if (new Date(endIso).getTime() < new Date(assignment.startDate).getTime()) {
      return res.status(400).json({ error: 'A data de encerramento não pode ser anterior à data de início.' });
    }

    assignment.endDate = endIso;
    if (notes) {
      assignment.notes = assignment.notes ? `${assignment.notes} | Encerrado: ${notes}` : String(notes);
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('user_role_assignments').update({
          end_date: assignment.endDate,
          notes: assignment.notes || null,
        }).eq('id', assignment.id);
      }
    } catch (err: any) {
      console.warn('[Supabase Encerrar Assignment] Erro:', err?.message || err);
    }

    res.json({ sucesso: true, assignment });
  });

  // 6. Pedidos
  app.get('/api/pedidos', async (req: any, res) => {
    const pList = await getFreshPedidos();
    const empId = getTargetEmpresaId(req);
    const status = req.query.status as string;
    const entregadorId = req.query.entregadorId as string;

    let resultado = empId ? pList.filter((p) => (p.empresaId || 'emp1') === empId) : [...pList];

    const perms = req.effectivePermissions || {};
    const isEntregadorPuro =
      !req.isSuperAdmin &&
      req.user?.perfil === 'ENTREGADOR' &&
      !perms.emitirPedidos &&
      !perms.editarPedidos &&
      !perms.despacharPedidos &&
      !perms.verDashboardGerencial;
    if (isEntregadorPuro) {
      const driverRef = req.user?.entregadorIdVinculado || req.user?.id;
      resultado = resultado.filter((p) => p.entregadorId === driverRef);
    }

    if (status) {
      resultado = resultado.filter((p) => p.status === status);
    }
    if (entregadorId) {
      resultado = resultado.filter((p) => p.entregadorId === entregadorId);
    }

    res.json(resultado);
  });

  // 6.1 Obter Detalhes de um Pedido Específico
  app.get('/api/pedidos/:id', async (req: any, res) => {
    const { id } = req.params;
    const pList = await getFreshPedidos();
    const empId = getTargetEmpresaId(req);
    const pedido = pList.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const perms = req.effectivePermissions || {};
    const isEntregadorPuro =
      !req.isSuperAdmin &&
      req.user?.perfil === 'ENTREGADOR' &&
      !perms.emitirPedidos &&
      !perms.editarPedidos &&
      !perms.despacharPedidos &&
      !perms.verDashboardGerencial;
    if (isEntregadorPuro) {
      const driverRef = req.user?.entregadorIdVinculado || req.user?.id;
      if (pedido.entregadorId !== driverRef) {
        return res.status(403).json({ error: 'Acesso negado: este pedido não pertence à sua rota.' });
      }
    }
    res.json(pedido);
  });

  // 6.2 Gerência: Atualizar e Corrigir Pedido (Edição pelo Gerente)
  app.put('/api/pedidos/:id', requirePermission('editarPedidos', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const pedidoEmpId = pedido.empresaId || empId || 'emp1';

    const {
      cliente,
      clienteId,
      itens,
      taxaEntrega,
      desconto,
      formaPagamentoPrevista,
      pagamentosPrevistos,
      formaPagamentoRealizada,
      pagamentosRealizados,
      trocoPara,
      valorRecebido,
      observacoes,
      tipoEntrega,
      dataHoraEntregaAgendada,
      previsaoMinutos,
      status,
      entregadorId,
      motivoAjuste,
    } = req.body;

    const statusAnterior = pedido.status;
    const totalAnterior = Number(pedido.total || 0);
    const entregadorAnteriorId = pedido.entregadorId;
    const itensAnteriores = [...(pedido.itens || [])];
    const pagamentosAnteriores = pedido.pagamentosRealizados
      ? [...pedido.pagamentosRealizados]
      : [{ forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista, valor: totalAnterior }];

    // Atualiza cliente se fornecido (respeitando tenant)
    if (cliente) {
      pedido.cliente = { ...pedido.cliente, ...cliente };
      pedido.clienteId = cliente.id || pedido.clienteId;
      const cliIndex = clientes.findIndex((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedidoEmpId));
      if (cliIndex !== -1) {
        clientes[cliIndex] = { ...clientes[cliIndex], ...cliente };
      }
    } else if (clienteId) {
      const cli = clientes.find((c) => c.id === clienteId && belongsToTenant(c.empresaId, pedidoEmpId));
      if (cli) {
        pedido.clienteId = cli.id;
        pedido.cliente = cli;
      }
    }

    if (entregadorId && (status === 'EM_ROTA' || (!status && pedido.status === 'EM_ROTA'))) {
      await getFreshTurnos();
      const turnoAtivo = turnos.find(
        (t) =>
          t.entregadorId === entregadorId &&
          t.status === 'EM_ANDAMENTO' &&
          belongsToTenant(t.empresaId, pedidoEmpId)
      );
      if (!turnoAtivo) {
        return res.status(400).json({
          error: `O entregador selecionado não possui um turno aberto no momento. O operador/caixa só pode despachar pedidos para entregadores com turno ativo em andamento.`,
        });
      }
    }

    // Se itens foram alterados, recalcula e ajusta deltas de estoque se já houver baixa
    let itensAlterados = false;
    if (Array.isArray(itens)) {
      const empCfgEdit = empresas.find((e) => e.id === pedidoEmpId);
      const bloquearEdit = empCfgEdit?.configuracoes?.bloquearVendaSemEstoque !== false;
      if (bloquearEdit) {
        const itensNovosNorm = itens.map((item: any) => ({
          produtoId: item.produtoId,
          quantidade: Number(item.quantidade) || 1,
          nomeProduto: item.nomeProduto,
        }));
        const itensCheck = filtrarProdutosNaoSobEncomenda(
          produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
          itensNovosNorm
        );

        if (pedido.status === 'PENDENTE' || pedido.status === 'DEVOLVIDO_CORRECAO') {
          const checkEdit = validarDisponibilidadeItens(
            itensCheck,
            produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
            montarFonteCompromisso({
              empId: pedidoEmpId,
              pedidos,
              ordensProducao,
              ordensProducaoInsumos,
              belongsToTenant,
              extras: { excluirPedidoId: pedido.id },
            })
          );
          if (!checkEdit.ok) {
            return res.status(409).json({
              error: `Estoque insuficiente para o ajuste: ${checkEdit.erros.join(' ')}`,
              codigo: 'ESTOQUE_INSUFICIENTE',
              detalhes: checkEdit.detalhes,
            });
          }
        } else if (pedido.status === 'EM_ROTA') {
          const demandaExtra = new Map<string, { quantidade: number; nome?: string }>();
          for (const item of itensCheck) {
            const atual = demandaExtra.get(item.produtoId) || { quantidade: 0, nome: item.nomeProduto };
            atual.quantidade += item.quantidade;
            if (item.nomeProduto) atual.nome = item.nomeProduto;
            demandaExtra.set(item.produtoId, atual);
          }
          for (const it of pedido.itens || []) {
            const atual = demandaExtra.get(it.produtoId);
            if (!atual) continue;
            atual.quantidade -= Math.max(0, Number(it.quantidade) || 0);
          }
          const extras = Array.from(demandaExtra.entries())
            .filter(([, v]) => v.quantidade > 0)
            .map(([produtoId, v]) => ({ produtoId, quantidade: v.quantidade, nomeProduto: v.nome }));
          if (extras.length > 0) {
            const checkExtra = validarDisponibilidadeItens(
              extras,
              produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
              montarFonteCompromisso({
                empId: pedidoEmpId,
                pedidos,
                ordensProducao,
                ordensProducaoInsumos,
                belongsToTenant,
              })
            );
            if (!checkExtra.ok) {
              return res.status(409).json({
                error: `Estoque insuficiente para aumentar itens em rota: ${checkExtra.erros.join(' ')}`,
                codigo: 'ESTOQUE_INSUFICIENTE',
                detalhes: checkExtra.detalhes,
              });
            }
          }
        }
      }

      itensAlterados = true;
      let subtotal = 0;
      const itensProcessados: ItemPedido[] = itens.map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId && belongsToTenant(p.empresaId, pedidoEmpId));
        const precoFallback =
          item.tipoVenda === 'COMPLETO' && prod?.permiteVendaCasco
            ? prod.precoCompleto
            : prod?.precoRecarga || 0;
        const precoUnit = typeof item.precoUnitario === 'number' ? item.precoUnitario : precoFallback;
        const qtd = Number(item.quantidade) || 1;
        const itemSubtotal = Number((precoUnit * qtd).toFixed(2));
        subtotal += itemSubtotal;

        const precisaCasco = item.tipoVenda === 'RECARGA' && prod && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: item.id || `it_${Date.now()}_${idx}`,
          produtoId: item.produtoId,
          codigoProduto: prod?.codigo || item.codigoProduto,
          nomeProduto: item.nomeProduto || prod?.nome || 'Item',
          categoria: item.categoria || prod?.categoria || 'OUTROS',
          tipoVasilhame: item.tipoVasilhame || prod?.tipoVasilhame || 'NENHUM',
          tipoVenda: item.tipoVenda || 'RECARGA',
          quantidade: qtd,
          precoUnitario: precoUnit,
          subtotal: itemSubtotal,
          vasilhamesRecolhidosEsperados: precisaCasco ? qtd : 0,
          vasilhamesRecolhidosReais: item.vasilhamesRecolhidosReais ?? 0,
          vasilhamesPendentes: item.vasilhamesPendentes ?? 0,
        };
      });

      pedido.itens = itensProcessados;
      pedido.subtotal = Number(subtotal.toFixed(2));
    }

    if (typeof taxaEntrega === 'number') pedido.taxaEntrega = Math.max(0, taxaEntrega);
    if (typeof desconto === 'number') pedido.desconto = Math.max(0, desconto);
    pedido.total = Number(Math.max(0, pedido.subtotal + pedido.taxaEntrega - pedido.desconto).toFixed(2));

    if (formaPagamentoPrevista) pedido.formaPagamentoPrevista = formaPagamentoPrevista;
    if (pagamentosPrevistos !== undefined) pedido.pagamentosPrevistos = pagamentosPrevistos;
    if (formaPagamentoRealizada) pedido.formaPagamentoRealizada = formaPagamentoRealizada;
    if (pagamentosRealizados !== undefined) pedido.pagamentosRealizados = pagamentosRealizados;
    if (trocoPara !== undefined) pedido.trocoPara = trocoPara ? Number(trocoPara) : undefined;
    if (valorRecebido !== undefined) pedido.valorRecebido = valorRecebido ? Number(valorRecebido) : undefined;
    if (observacoes !== undefined) pedido.observacoes = observacoes;
    if (tipoEntrega !== undefined) pedido.tipoEntrega = tipoEntrega;
    if (pedido.tipoEntrega === 'RETIRADA_BALCAO') {
      pedido.taxaEntrega = 0;
      pedido.total = Number(Math.max(0, pedido.subtotal - pedido.desconto).toFixed(2));
    }
    if (dataHoraEntregaAgendada !== undefined) pedido.dataHoraEntregaAgendada = dataHoraEntregaAgendada;
    if (previsaoMinutos !== undefined) pedido.previsaoMinutos = previsaoMinutos;

    const proximoStatus = status || statusAnterior;

    // Ajusta delta de estoque se itens mudaram em um pedido que já baixou estoque (e não está sendo cancelado agora)
    const jaBaixouEstoqueAntes =
      statusAnterior === 'EM_ROTA' || statusAnterior === 'ENTREGUE' || statusAnterior === 'CONCLUIDO';
    if (itensAlterados && jaBaixouEstoqueAntes && proximoStatus !== 'CANCELADO') {
      const antPorProd = new Map<string, number>();
      itensAnteriores.forEach((it) => {
        antPorProd.set(it.produtoId, (antPorProd.get(it.produtoId) || 0) + Number(it.quantidade || 0));
      });
      const novPorProd = new Map<string, number>();
      pedido.itens.forEach((it) => {
        novPorProd.set(it.produtoId, (novPorProd.get(it.produtoId) || 0) + Number(it.quantidade || 0));
      });
      const todosProdIds = new Set([...antPorProd.keys(), ...novPorProd.keys()]);
      for (const prodId of todosProdIds) {
        const diff = (novPorProd.get(prodId) || 0) - (antPorProd.get(prodId) || 0);
        if (diff !== 0) {
          await registrarMovimentacaoEstoque({
            produtoId: prodId,
            empresaId: pedidoEmpId,
            tipoMovimentacao: 'AJUSTE_MANUAL',
            deltaCheio: -diff,
            deltaVazio: 0,
            pedidoId: pedido.id,
            pedidoCodigo: pedido.codigo,
            usuarioResponsavel: (req as any).user?.nome || 'Gerente / Edição',
            motivo: `Ajuste de itens na edição do pedido ${pedido.codigo} (${diff > 0 ? `+${diff}` : diff})`,
          });
        }
      }
    }

    // Ajusta delta de fiado se pedido já entregue/concluído teve alteração de total ou pagamentos
    const jaLiquidadoAntes = statusAnterior === 'ENTREGUE' || statusAnterior === 'CONCLUIDO';
    if (jaLiquidadoAntes && proximoStatus !== 'CANCELADO') {
      const fiadoAntes = valorFiadoDePagamentos(
        pagamentosAnteriores,
        pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista,
        totalAnterior
      );
      const pagamentosNovos = pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
        ? pedido.pagamentosRealizados
        : [{ forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista, valor: pedido.total }];
      const fiadoDepois = valorFiadoDePagamentos(
        pagamentosNovos,
        pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista,
        pedido.total
      );
      const deltaFiado = Number((fiadoDepois - fiadoAntes).toFixed(2));
      if (deltaFiado !== 0) {
        const cliObj = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedidoEmpId));
        if (cliObj) {
          cliObj.saldoDevedor = Number(Math.max(0, (cliObj.saldoDevedor || 0) + deltaFiado).toFixed(2));
          pedido.cliente.saldoDevedor = cliObj.saldoDevedor;
          await persistirFinanceiroCliente(cliObj);
        }
      }
    }

    if (status && status !== statusAnterior) {
      pedido.status = status;
      if (status === 'EM_ROTA' && !pedido.despachadoEm) {
        pedido.despachadoEm = new Date().toISOString();
      } else if (status === 'ENTREGUE' && !pedido.entregueEm) {
        pedido.entregueEm = new Date().toISOString();
      } else if (status === 'CONCLUIDO' && !pedido.concluidoEm) {
        pedido.concluidoEm = new Date().toISOString();
      } else if (status === 'CANCELADO') {
        await reverterEfeitosPedidoAoCancelar(
          pedido,
          statusAnterior,
          (req as any).user?.nome || 'Gerente / Edição'
        );
      }
    }

    if (entregadorId !== undefined) {
      if (!entregadorId || entregadorId === '') {
        pedido.entregadorId = undefined;
        pedido.entregadorNome = undefined;
      } else {
        const ent = entregadores.find((e) => e.id === entregadorId && belongsToTenant(e.empresaId, pedidoEmpId));
        if (ent) {
          pedido.entregadorId = ent.id;
          pedido.entregadorNome = `${ent.nome} (${ent.veiculo})`;
        }
      }
    }

    sincronizarContagemEntregadores([entregadorAnteriorId, pedido.entregadorId]);
    pedido.versao += 1;

    await registrarEventoPedido({
      empresaId: pedidoEmpId,
      pedidoId: pedido.id,
      tipo: statusAnterior !== pedido.status ? `STATUS_${pedido.status}` : 'EDICAO_GERENCIAL',
      descricao: motivoAjuste
        ? `Edição gerencial: ${motivoAjuste}`
        : `Pedido atualizado (${statusAnterior} -> ${pedido.status})`,
      usuarioId: (req as any).user?.id,
      usuarioNome: (req as any).user?.nome || 'Gerência',
      metadata: {
        statusAnterior,
        statusNovo: pedido.status,
        totalAnterior,
        totalNovo: pedido.total,
        itensAlterados,
      },
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          status: pedido.status,
          entregador_id: pedido.entregadorId || null,
          entregador_nome: pedido.entregadorNome || null,
          subtotal: pedido.subtotal,
          taxa_entrega: pedido.taxaEntrega,
          desconto: pedido.desconto,
          total: pedido.total,
          tipo_entrega: pedido.tipoEntrega || 'IMEDIATA',
          data_hora_entrega_agendada: pedido.dataHoraEntregaAgendada || null,
          forma_pagamento_prevista: pedido.formaPagamentoPrevista,
          pagamentos_previstos: pedido.pagamentosPrevistos || [],
          forma_pagamento_realizada: pedido.formaPagamentoRealizada || null,
          pagamentos_realizados: pedido.pagamentosRealizados || null,
          valor_recebido: pedido.valorRecebido ?? null,
          troco_para: pedido.trocoPara || null,
          despachado_em: pedido.despachadoEm || null,
          entregue_em: pedido.entregueEm || null,
          concluido_em: pedido.concluidoEm || null,
          observacoes: pedido.observacoes || '',
          itens: pedido.itens,
          versao: pedido.versao,
        }).eq('id', pedido.id);

        if (itensAlterados) {
          await supabase.from('itens_pedido').delete().eq('pedido_id', pedido.id);
          if (pedido.itens.length > 0) {
            await supabase.from('itens_pedido').upsert(
              pedido.itens.map((it) => ({
                id: it.id,
                pedido_id: pedido.id,
                produto_id: it.produtoId,
                nome_produto: it.nomeProduto,
                categoria: it.categoria,
                tipo_vasilhame: it.tipoVasilhame,
                tipo_venda: it.tipoVenda,
                quantidade: it.quantidade,
                preco_unitario: it.precoUnitario,
                subtotal: it.subtotal,
                vasilhames_recolhidos_esperados: it.vasilhamesRecolhidosEsperados,
                vasilhames_recolhidos_reais: it.vasilhamesRecolhidosReais ?? 0,
              }))
            );
          }
        }
      }
    } catch (e) {}
    res.json({ sucesso: true, pedido });
  });

  // 6.3 Cancelar Pedido (com estorno de estoque e persistência)
  app.post('/api/pedidos/:id/cancelar', requirePermission('cancelarPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const { motivo } = req.body;
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    if (pedido.status === 'CANCELADO') {
      return res.status(400).json({ error: 'Este pedido já está cancelado.' });
    }

    const statusAnterior = pedido.status;
    pedido.status = 'CANCELADO';
    pedido.versao += 1;

    await reverterEfeitosPedidoAoCancelar(
      pedido,
      statusAnterior,
      (req as any).user?.nome || 'Gerente / Balcão'
    );
    sincronizarContagemEntregadores([pedido.entregadorId]);

    await registrarEventoPedido({
      empresaId: pedido.empresaId || empId || 'emp1',
      pedidoId: pedido.id,
      tipo: 'CANCELAMENTO',
      descricao: motivo || 'Cancelado pelo gerente',
      usuarioId: (req as any).user?.id,
      usuarioNome: (req as any).user?.nome || 'Gerente / Balcão',
      metadata: { statusAnterior },
    });

    if (pedido.entregadorId) {
      await dispararNotificacaoPush({
        entregadorId: pedido.entregadorId,
        titulo: `⚠️ Pedido ${pedido.codigo} Cancelado`,
        corpo: `O gerente cancelou o pedido de ${pedido.cliente.nome}. Não prossiga com a entrega.`,
        tipo: 'CANCELAMENTO',
        pedidoId: pedido.id,
        pedidoCodigo: pedido.codigo,
        prioridade: 'ALTA',
      });
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          status: pedido.status,
          versao: pedido.versao,
          observacoes: pedido.observacoes || '',
          cashback_ganho: pedido.cashbackGanho ?? 0,
        }).eq('id', pedido.id);
      }
    } catch (e: any) {
      console.warn('[Supabase Cancelar] Erro:', e?.message || e);
    }

    res.json({ sucesso: true, pedido });
  });

  // 6.4 Reabrir Pedido Cancelado (com persistência)
  app.post('/api/pedidos/:id/reabrir', requirePermission('editarPedidos', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    if (pedido.status !== 'CANCELADO' && pedido.status !== 'DEVOLVIDO_CORRECAO') {
      return res.status(400).json({ error: 'Apenas pedidos cancelados ou devolvidos podem ser reabertos.' });
    }

    const statusAnterior = pedido.status;
    pedido.status = 'PENDENTE';
    pedido.entregadorId = undefined;
    pedido.entregadorNome = undefined;
    pedido.devolvidoParaCorrecao = false;
    pedido.despachadoEm = undefined;
    pedido.entregueEm = undefined;
    pedido.concluidoEm = undefined;
    pedido.versao += 1;

    await registrarEventoPedido({
      empresaId: pedido.empresaId || empId || 'emp1',
      pedidoId: pedido.id,
      tipo: 'REABERTURA',
      descricao: `Pedido reaberto de ${statusAnterior} para PENDENTE`,
      usuarioId: (req as any).user?.id,
      usuarioNome: (req as any).user?.nome || 'Gerente',
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          status: pedido.status,
          entregador_id: null,
          entregador_nome: null,
          devolvido_para_correcao: false,
          despachado_em: null,
          entregue_em: null,
          concluido_em: null,
          versao: pedido.versao,
        }).eq('id', pedido.id);
      }
    } catch (e: any) {
      console.warn('[Supabase Reabrir] Erro:', e?.message || e);
    }

    res.json({ sucesso: true, pedido });
  });

  // 6.5 Excluir Pedido
  app.delete('/api/pedidos/:id', requirePermission('cancelarPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = pedidos.findIndex((p) => p.id === id);
    if (index === -1) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedidos[index].empresaId && pedidos[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }

    const alvo = pedidos[index];
    const statusAnterior = alvo.status;
    if (statusAnterior !== 'CANCELADO') {
      await reverterEfeitosPedidoAoCancelar(
        alvo,
        statusAnterior,
        (req as any).user?.nome || 'Exclusão de Pedido'
      );
    }
    const [removido] = pedidos.splice(index, 1);
    sincronizarContagemEntregadores([removido.entregadorId]);
    await registrarAuditLog({
      empresaId: removido.empresaId || empId || 'emp1',
      usuarioId: (req as any).user?.id,
      usuarioNome: (req as any).user?.nome,
      acao: 'EXCLUIR_PEDIDO',
      entidade: 'pedidos',
      entidadeId: removido.id,
      detalhes: { codigo: removido.codigo, statusAnterior, total: removido.total },
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('itens_pedido').delete().eq('pedido_id', id);
        await supabase.from('pedidos').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true, pedido: removido });
  });

  // 7. PDV: Criar Novo Pedido
  app.post('/api/pdv/pedidos', requirePermission('emitirPedidos'), async (req, res) => {
    try {
      const empId = getTargetEmpresaId(req) || req.body.empresaId || 'emp1';

      // Validação de cota mensal de pedidos do plano da empresa
      const empAtual = empresas.find((e) => e.id === empId);
      if (empAtual && !empresaPodeVender(empAtual.status)) {
        return res.status(403).json({
          error: `Empresa ${empAtual.status}. Novos pedidos ficam suspensos até a situação voltar para ATIVO.`,
        });
      }
      if (empAtual && empAtual.limitePedidosMes > 0) {
        const mesAtual = new Date().toISOString().slice(0, 7);
        const qtdPedidosMes = pedidos.filter(
          (p) =>
            belongsToTenant(p.empresaId, empId) &&
            p.status !== 'CANCELADO' &&
            String(p.criadoEm || '').startsWith(mesAtual)
        ).length;
        if (qtdPedidosMes >= empAtual.limitePedidosMes) {
          return res.status(403).json({
            error: `Limite mensal de pedidos do plano (${empAtual.limitePedidosMes}) atingido para esta empresa.`,
          });
        }
      }

      const {
        clienteId,
        clienteNovo,
        itens,
        taxaEntrega: taxaRecebida,
        formaPagamentoPrevista,
        pagamentosPrevistos,
        trocoPara,
        observacoes,
        tipoEntrega = 'IMEDIATA',
        dataHoraEntregaAgendada,
        previsaoMinutos,
        desconto = 0,
        cupomCodigo,
        descontoCupom,
        descontoCashbackUsado,
        cashbackUsado,
        caixaBalcaoId,
        origemCanal = 'PDV',
        emitidoPorId,
        emitidoPorNome,
        emitidoPorPerfil,
      } = req.body;

      let cliente = clientes.find((c) => c.id === clienteId && belongsToTenant(c.empresaId, empId));
      if (!cliente && clienteNovo) {
        const bairro = bairros.find((b) => b.id === clienteNovo.bairroId && belongsToTenant(b.empresaId, empId)) || bairros.find((b) => belongsToTenant(b.empresaId, empId)) || bairros[0];
        cliente = {
          id: `c_${Date.now()}`,
          empresaId: empId,
          nome: clienteNovo.nome,
          telefone: clienteNovo.telefone,
          endereco: clienteNovo.endereco,
          numero: clienteNovo.numero,
          complemento: clienteNovo.complemento || '',
          bairroId: bairro ? bairro.id : 'b1',
          bairroNome: bairro ? bairro.nome : 'Centro',
          referencia: clienteNovo.referencia || '',
          lat: clienteNovo.lat || -23.55052 + (Math.random() - 0.5) * 0.02,
          lng: clienteNovo.lng || -46.633308 + (Math.random() - 0.5) * 0.02,
          saldoDevedor: 0,
          saldoCashback: 0,
          pontosFidelidade: 0,
          totalPedidos: 1,
          vasilhamesPendentes: { P13: 0, P20L: 0, P45: 0 },
          vasilhamesComCliente: { P13: 0, P20L: 0, P45: 0 },
        };
        clientes.push(cliente);

        try {
          const supabase = getSupabase();
          if (supabase) {
            await supabase.from('clientes').upsert([{
              id: cliente.id,
              empresa_id: cliente.empresaId,
              nome: cliente.nome,
              telefone: cliente.telefone,
              endereco: cliente.endereco,
              numero: cliente.numero,
              complemento: cliente.complemento,
              bairro_id: cliente.bairroId,
              bairro_nome: cliente.bairroNome,
              cidade: empAtual?.cidade || 'São Paulo',
              estado: empAtual?.estado || 'SP',
              referencia: cliente.referencia,
              lat: cliente.lat,
              lng: cliente.lng,
              total_pedidos: cliente.totalPedidos,
              status: 'ATIVO'
            }]);
          }
        } catch (e) {}
      } else if (cliente) {
        cliente.totalPedidos = (cliente.totalPedidos || 0) + 1;
      }

      if (!cliente) {
        return res.status(400).json({ error: 'Cliente inválido ou não informado' });
      }

      const bairro =
        bairros.find((b) => b.id === cliente.bairroId && belongsToTenant(b.empresaId, empId)) ||
        bairros.find((b) => belongsToTenant(b.empresaId, empId)) ||
        bairros[0];
      const isRetiradaBalcao = tipoEntrega === 'RETIRADA_BALCAO' || Boolean(req.body.vendaBalcaoDireta);
      const taxaEntrega = isRetiradaBalcao
        ? 0
        : (typeof taxaRecebida === 'number'
            ? Math.max(0, taxaRecebida)
            : (taxaRecebida !== undefined && taxaRecebida !== null
                ? Math.max(0, Number(taxaRecebida) || 0)
                : 0));

      const qtdPorProduto = quantidadesTotaisPorProduto(itens || []);
      for (const item of itens || []) {
        const prodCheck = produtos.find((p) => p.id === item.produtoId && belongsToTenant(p.empresaId, empId));
        if (!prodCheck) {
          return res.status(400).json({ error: `Produto inválido ou não pertence à empresa (${item.produtoId}).` });
        }
      }

      // Estoque disponível = físico − pedidos em emissão − reservas de carrinho − insumos de OP
      const bloquearSemEstoque = empAtual?.configuracoes?.bloquearVendaSemEstoque !== false;
      const sessionReserva = String(req.body.reservaSessionId || req.headers['x-pdv-session'] || '').trim();
      if (bloquearSemEstoque) {
        const itensCheck = filtrarProdutosNaoSobEncomenda(
          produtos.filter((p) => belongsToTenant(p.empresaId, empId)),
          Array.from(qtdPorProduto.entries()).map(([produtoId, quantidade]) => ({
            produtoId,
            quantidade,
          }))
        );
        const checkEstoque = validarDisponibilidadeItens(
          itensCheck,
          produtos.filter((p) => belongsToTenant(p.empresaId, empId)),
          montarFonteCompromisso({
            empId,
            pedidos,
            ordensProducao,
            ordensProducaoInsumos,
            belongsToTenant,
            extras: { excluirReservaSessionId: sessionReserva || null },
          })
        );
        if (!checkEstoque.ok) {
          return res.status(409).json({
            error: `Estoque insuficiente para concluir a venda: ${checkEstoque.erros.join(' ')}`,
            codigo: 'ESTOQUE_INSUFICIENTE',
            detalhes: checkEstoque.detalhes,
          });
        }
      }

      const fusoPedido = fusoDaEmpresa(empAtual);
      const hojePedido = new Date().toLocaleDateString('en-CA', { timeZone: fusoPedido });
      for (const [produtoId, quantidadePedido] of qtdPorProduto) {
        const motivoLimite = motivoLimiteVenda({
          limites: empAtual?.configuracoes?.limitesVenda,
          produtoId,
          quantidadePedido,
          quantidadeNoDia: quantidadeVendidaNoDia(pedidos, cliente.id, produtoId, fusoPedido),
          clienteId: cliente.id,
        });
        if (motivoLimite) {
          const nomeProduto = produtos.find((p) => p.id === produtoId && belongsToTenant(p.empresaId, empId))?.nome || 'Produto';
          return res.status(400).json({ error: `${nomeProduto}: ${motivoLimite}` });
        }
      }

      let subtotal = 0;
      const itensProcessados: ItemPedido[] = (itens || []).map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId && belongsToTenant(p.empresaId, empId));
        const precoBase =
          item.tipoVenda === 'COMPLETO' && prod?.permiteVendaCasco
            ? prod.precoCompleto
            : prod?.precoRecarga || 0;
        const qtdTotalProd = qtdPorProduto.get(item.produtoId) || Number(item.quantidade) || 0;
        const precoUnit = aplicarPromocao(
          precoBase,
          item.produtoId,
          Number(item.quantidade) || 0,
          empAtual?.configuracoes?.promocoes,
          hojePedido,
          {
            precoLiquido: prod?.precoRecarga,
            quantidadeTotalProduto: qtdTotalProd,
          }
        ).preco;
        const itemSubtotal = Number((precoUnit * Number(item.quantidade || 0)).toFixed(2));
        subtotal += itemSubtotal;

        const precisaCasco = item.tipoVenda === 'RECARGA' && prod && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: `it_${Date.now()}_${idx}`,
          produtoId: item.produtoId,
          codigoProduto: prod?.codigo,
          nomeProduto: prod?.nome || 'Item',
          categoria: prod?.categoria || 'OUTROS',
          tipoVasilhame: prod?.tipoVasilhame || 'NENHUM',
          tipoVenda: item.tipoVenda,
          quantidade: Number(item.quantidade) || 1,
          precoUnitario: precoUnit,
          subtotal: itemSubtotal,
          vasilhamesRecolhidosEsperados: precisaCasco ? Number(item.quantidade || 0) : 0,
          vasilhamesRecolhidosReais: isRetiradaBalcao && precisaCasco ? Number(item.quantidade || 0) : 0,
        };
      });
      subtotal = Number(subtotal.toFixed(2));

      // Aplicação de Cupom de Desconto
      const descontoManual = Math.max(0, Number(desconto) || 0);
      let descontoCupomFinal = Math.max(0, Number(descontoCupom) || 0);
      let cupomAplicadoObj: CupomDesconto | undefined;
      const codigoCupomLimpo = cupomCodigo ? String(cupomCodigo).trim().toUpperCase() : '';
      if (codigoCupomLimpo) {
        cupomAplicadoObj = cuponsDesconto.find(
          (c) => belongsToTenant(c.empresaId, empId) && c.codigo.toUpperCase() === codigoCupomLimpo
        );
        if (!cupomAplicadoObj || !cupomAplicadoObj.ativo) {
          return res.status(400).json({ error: `Cupom "${codigoCupomLimpo}" inválido ou inativo.` });
        }
        if (cupomAplicadoObj.validoAte && cupomAplicadoObj.validoAte < hojePedido) {
          return res.status(400).json({ error: `Cupom "${codigoCupomLimpo}" expirado em ${cupomAplicadoObj.validoAte}.` });
        }
        if (cupomAplicadoObj.limiteUsos != null && cupomAplicadoObj.usosAtuais >= cupomAplicadoObj.limiteUsos) {
          return res.status(400).json({ error: `Cupom "${codigoCupomLimpo}" atingiu o limite de usos.` });
        }
        if (subtotal < Number(cupomAplicadoObj.pedidoMinimo || 0)) {
          return res.status(400).json({
            error: `Cupom "${codigoCupomLimpo}" exige pedido mínimo de R$ ${Number(cupomAplicadoObj.pedidoMinimo || 0).toFixed(2)}.`,
          });
        }
        descontoCupomFinal =
          cupomAplicadoObj.tipo === 'PERCENTUAL'
            ? Number(((subtotal * Number(cupomAplicadoObj.valor || 0)) / 100).toFixed(2))
            : Number(Math.min(subtotal, Number(cupomAplicadoObj.valor || 0)).toFixed(2));
      }

      // Resgate de Cashback do cliente
      const cashbackSolicitado = Math.max(0, Number(descontoCashbackUsado ?? cashbackUsado ?? 0) || 0);
      const saldoCashbackCliente = Math.max(0, Number(cliente.saldoCashback || 0));
      const tetoCashback = Math.max(0, subtotal + taxaEntrega - descontoManual - descontoCupomFinal);
      const cashbackUsadoFinal = Number(Math.min(cashbackSolicitado, saldoCashbackCliente, tetoCashback).toFixed(2));
      const descontoTotal = Number((descontoManual + descontoCupomFinal + cashbackUsadoFinal).toFixed(2));

      const total = Number(Math.max(0, subtotal + taxaEntrega - descontoTotal).toFixed(2));
      const formaPrincipalResolvidaPrevia =
        formaPagamentoPrevista || (pagamentosPrevistos && pagamentosPrevistos[0]?.forma) || 'DINHEIRO';
      const pagamentosParaFiado =
        pagamentosPrevistos && pagamentosPrevistos.length > 0
          ? pagamentosPrevistos
          : [{ forma: formaPrincipalResolvidaPrevia, valor: total }];
      const valorFiadoNovo = valorFiadoDePagamentos(pagamentosParaFiado, formaPrincipalResolvidaPrevia, total);
      const recusaFiado = motivoRecusaFiado(empId, cliente, valorFiadoNovo);
      if (recusaFiado) {
        return res.status(400).json({ error: recusaFiado });
      }

      const prazoBairro = Number(bairro?.tempoMedioMin || 0);
      const prazoPedido = isRetiradaBalcao
        ? undefined
        : Number(previsaoMinutos) > 0
          ? Number(previsaoMinutos)
          : prazoBairro > 0
            ? prazoBairro
            : 40;
      const codigoPedido = await gerarProximoCodigoPedido(empId);
      const agoraIso = new Date().toISOString();
      const formaPrincipalResolvida = formaPagamentoPrevista || (pagamentosPrevistos && pagamentosPrevistos[0]?.forma) || 'DINHEIRO';
      const pagamentosListaResolvida =
        pagamentosPrevistos && pagamentosPrevistos.length > 0
          ? pagamentosPrevistos
          : [{ forma: formaPrincipalResolvida, valor: total }];
      const rastreioToken = crypto.randomBytes(12).toString('hex');
      const caixaBalcaoAtivo = isRetiradaBalcao
        ? caixaBalcaoId || caixasBalcao.find((c) => belongsToTenant(c.empresaId, empId) && c.status === 'ABERTO')?.id
        : undefined;

      const pedidoId = `ped_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      const usaPixPedido =
        formaPrincipalResolvida === 'PIX' ||
        pagamentosListaResolvida.some((pg: any) => pg.forma === 'PIX');
      const empPix = empresas.find((e) => e.id === empId);
      const chavePixPedido = empPix?.chavePix || empPix?.configuracoes?.chavePix;
      let pixTxidAuto: string | undefined;
      let pixCopiaColaAuto: string | undefined;
      let pixStatusAuto: 'PENDENTE' | 'PAGO' | undefined;
      if (usaPixPedido && chavePixPedido && total > 0) {
        const valorPix =
          pagamentosListaResolvida
            .filter((pg: any) => pg.forma === 'PIX')
            .reduce((acc: number, pg: any) => acc + (Number(pg.valor) || 0), 0) || total;
        pixTxidAuto = sanitizarTxid(`${codigoPedido}${Date.now().toString().slice(-4)}`);
        pixCopiaColaAuto = gerarPixCopiaCola({
          chavePix: chavePixPedido,
          nomeRecebedor: empPix?.nomeRecebedorPix || empPix?.configuracoes?.nomeRecebedorPix || empPix?.nomeFantasia,
          cidade: empPix?.cidadePix || empPix?.configuracoes?.cidadePix || empPix?.cidade,
          valor: valorPix,
          txid: pixTxidAuto,
          descricao: `Pedido ${codigoPedido}`,
        });
        pixStatusAuto = 'PENDENTE';
      }

      // Abate Vale-Gás Pré-Pago (comodatos_vasilhames) se utilizado
      const usaValePrePago =
        formaPrincipalResolvida === 'VALE_PRE_PAGO' ||
        pagamentosListaResolvida.some((pg: any) => pg.forma === 'VALE_PRE_PAGO');
      const comodatosAtualizados: ComodatoVasilhame[] = [];
      if (usaValePrePago) {
        const valesAtivosCliente = comodatosVasilhames.filter(
          (c) =>
            belongsToTenant(c.empresaId, empId) &&
            c.clienteId === cliente.id &&
            c.tipoRegistro === 'VALE_GAS_PRE_PAGO' &&
            c.status === 'ATIVO' &&
            Number(c.quantidadeSaldo || 0) > 0
        );
        if (valesAtivosCliente.length > 0) {
          for (const it of itensProcessados) {
            let restanteAbater = Number(it.quantidade) || 0;
            const valesCompativeis = valesAtivosCliente.filter(
              (v) =>
                v.quantidadeSaldo > 0 &&
                (v.produtoId ? v.produtoId === it.produtoId : v.tipoVasilhame === it.tipoVasilhame || v.tipoVasilhame === 'NENHUM')
            );
            const saldoDisponivelItem = valesCompativeis.reduce((acc, v) => acc + Number(v.quantidadeSaldo || 0), 0);
            if (valesCompativeis.length > 0 && saldoDisponivelItem < restanteAbater) {
              return res.status(400).json({
                error: `Saldo de Vale-Gás Pré-Pago insuficiente para ${it.nomeProduto} (saldo: ${saldoDisponivelItem}, solicitado: ${restanteAbater}).`,
              });
            }
            for (const vale of valesCompativeis) {
              if (restanteAbater <= 0) break;
              const abater = Math.min(vale.quantidadeSaldo, restanteAbater);
              vale.quantidadeSaldo -= abater;
              restanteAbater -= abater;
              vale.atualizadoEm = agoraIso;
              if (vale.quantidadeSaldo <= 0) vale.status = 'ENCERRADO';
              comodatosAtualizados.push(vale);
            }
          }
        }
      }

      if (cupomAplicadoObj) {
        cupomAplicadoObj.usosAtuais = (cupomAplicadoObj.usosAtuais || 0) + 1;
      }
      if (cashbackUsadoFinal > 0) {
        cliente.saldoCashback = Number(Math.max(0, (cliente.saldoCashback || 0) - cashbackUsadoFinal).toFixed(2));
        await registrarExtratoCashbackDb({
          empresaId: empId,
          clienteId: cliente.id,
          pedidoId,
          tipo: 'DEBITO',
          valor: cashbackUsadoFinal,
          saldoApos: cliente.saldoCashback || 0,
          descricao: `Resgate de cashback no pedido ${codigoPedido}`,
        });
      }

      const novoPedido: Pedido = {
        id: pedidoId,
        empresaId: empId,
        codigo: codigoPedido,
        clienteId: cliente.id,
        cliente,
        status: isRetiradaBalcao ? 'CONCLUIDO' : 'PENDENTE',
        itens: itensProcessados,
        subtotal,
        taxaEntrega,
        desconto: descontoTotal,
        cupomCodigo: cupomAplicadoObj?.codigo || (codigoCupomLimpo || undefined),
        descontoCupom: descontoCupomFinal > 0 ? descontoCupomFinal : undefined,
        descontoCashbackUsado: cashbackUsadoFinal > 0 ? cashbackUsadoFinal : undefined,
        total,
        formaPagamentoPrevista: formaPrincipalResolvida,
        pagamentosPrevistos: pagamentosPrevistos && pagamentosPrevistos.length > 0 ? pagamentosPrevistos : undefined,
        ...(isRetiradaBalcao
          ? {
              formaPagamentoRealizada: formaPrincipalResolvida,
              pagamentosRealizados: pagamentosListaResolvida,
              valorRecebido: total,
              entregueEm: agoraIso,
              concluidoEm: agoraIso,
              caixaBalcaoId: caixaBalcaoAtivo,
            }
          : {}),
        trocoPara: trocoPara ? Number(trocoPara) : undefined,
        observacoes,
        tipoEntrega: isRetiradaBalcao ? 'RETIRADA_BALCAO' : tipoEntrega,
        dataHoraEntregaAgendada,
        previsaoMinutos: prazoPedido,
        rastreioToken,
        pixTxid: pixTxidAuto,
        pixCopiaCola: pixCopiaColaAuto,
        pixStatus: pixStatusAuto,
        origemCanal,
        emitidoPorId: (req as any).user?.id || emitidoPorId || 'u3',
        emitidoPorNome: (req as any).user?.nome || emitidoPorNome || 'Atendente PDV',
        emitidoPorPerfil: (req as any).user?.perfil || emitidoPorPerfil || 'ATENDENTE_PDV',
        criadoEm: agoraIso,
        sincronizado: true,
        versao: 1,
      };

      // Captura estoque antes da baixa do balcão para cálculo correto da OP automática
      const estoqueAntesPorProduto = new Map<string, number>();
      for (const it of itensProcessados) {
        if (!estoqueAntesPorProduto.has(it.produtoId)) {
          const pRef = produtos.find((p) => p.id === it.produtoId && belongsToTenant(p.empresaId, empId));
          if (pRef) estoqueAntesPorProduto.set(it.produtoId, Number(pRef.estoqueCheio ?? pRef.estoqueAtual ?? 0));
        }
      }

      if (isRetiradaBalcao) {
        // Baixa estoque imediatamente no balcão (cheio sai, vazio entra quando for recarga de casco)
        for (const it of itensProcessados) {
          const retornaCascoVazio = it.tipoVenda === 'RECARGA' && it.tipoVasilhame !== 'NENHUM';
          await registrarMovimentacaoEstoque({
            produtoId: it.produtoId,
            empresaId: empId,
            tipoMovimentacao: 'SAIDA_VENDA',
            deltaCheio: -it.quantidade,
            deltaVazio: retornaCascoVazio ? it.quantidade : 0,
            pedidoId: novoPedido.id,
            pedidoCodigo: novoPedido.codigo,
            usuarioResponsavel: novoPedido.emitidoPorNome,
            motivo: `Venda Balcão / Retirada (${novoPedido.codigo})`,
          });

          // Venda COMPLETO no balcão acrescenta vasilhame em posse do cliente
          if (it.tipoVenda === 'COMPLETO') {
            const chave = chaveCasco(it.tipoVasilhame);
            if (chave) {
              cliente.vasilhamesComCliente = normalizarSaldoCasco(cliente.vasilhamesComCliente);
              cliente.vasilhamesComCliente[chave] = (cliente.vasilhamesComCliente[chave] || 0) + it.quantidade;
            }
          }
        }

        // Lança fiado no saldo devedor do cliente se aplicável
        const valorFiado = pagamentosListaResolvida
          .filter((p: any) => p.forma === 'A_PRAZO_FIADO')
          .reduce((acc: number, p: any) => acc + (Number(p.valor) || 0), 0);
        if (valorFiado > 0) {
          cliente.saldoDevedor = Number(((cliente.saldoDevedor || 0) + valorFiado).toFixed(2));
        }
        aplicarCashbackNoPedido(novoPedido);
      }

      // Persiste total_pedidos, saldoDevedor, saldoCashback e vasilhames do cliente no Supabase
      await persistirFinanceiroCliente(cliente);

      // Gera OP automática vinculada ao pedido conforme regras configuradas na empresa
      const opsCriadas = await gerarOpsAutomaticasParaPedido({
        pedido: novoPedido,
        empId,
        origemLabel: 'PDV',
        estoqueAntesPorProduto,
        persistirSupabase: false,
      });

      pedidos.unshift(novoPedido);
      await registrarEventoPedido({
        empresaId: empId,
        pedidoId: novoPedido.id,
        tipo: 'CRIACAO',
        descricao: isRetiradaBalcao
          ? `Venda balcão ${novoPedido.codigo} concluída (R$ ${novoPedido.total.toFixed(2)})`
          : `Pedido ${novoPedido.codigo} criado via ${origemCanal} (R$ ${novoPedido.total.toFixed(2)})`,
        usuarioId: novoPedido.emitidoPorId,
        usuarioNome: novoPedido.emitidoPorNome,
        metadata: {
          formaPagamentoPrevista: novoPedido.formaPagamentoPrevista,
          cupomCodigo: novoPedido.cupomCodigo || null,
          cashbackUsado: cashbackUsadoFinal,
          opsGeradas: opsCriadas.map((o) => o.numeroOp),
        },
      });

      try {
        const supabase = getSupabase();
        if (supabase) {
          const { error: sbErr } = await supabase.from('pedidos').upsert([{
            id: novoPedido.id,
            empresa_id: novoPedido.empresaId,
            codigo: novoPedido.codigo,
            numero_pedido: novoPedido.codigo,
            cliente_id: novoPedido.clienteId,
            status: novoPedido.status,
            subtotal: novoPedido.subtotal,
            taxa_entrega: novoPedido.taxaEntrega,
            desconto: novoPedido.desconto,
            cupom_codigo: novoPedido.cupomCodigo || null,
            desconto_cupom: novoPedido.descontoCupom ?? 0,
            desconto_cashback_usado: novoPedido.descontoCashbackUsado ?? 0,
            cashback_ganho: novoPedido.cashbackGanho ?? 0,
            total: novoPedido.total,
            forma_pagamento: novoPedido.formaPagamentoPrevista,
            forma_pagamento_prevista: novoPedido.formaPagamentoPrevista,
            pagamentos_previstos: novoPedido.pagamentosPrevistos || [],
            forma_pagamento_realizada: novoPedido.formaPagamentoRealizada || null,
            pagamentos_realizados: novoPedido.pagamentosRealizados || null,
            valor_recebido: novoPedido.valorRecebido ?? null,
            entregue_em: novoPedido.entregueEm || null,
            concluido_em: novoPedido.concluidoEm || null,
            caixa_balcao_id: novoPedido.caixaBalcaoId || null,
            rastreio_token: novoPedido.rastreioToken,
            pix_txid: novoPedido.pixTxid || null,
            pix_copia_cola: novoPedido.pixCopiaCola || null,
            pix_status: novoPedido.pixStatus || null,
            origem_canal: novoPedido.origemCanal || 'PDV',
            troco_para: novoPedido.trocoPara || null,
            observacoes: novoPedido.observacoes || '',
            emitido_por_id: novoPedido.emitidoPorId || null,
            emitido_por_nome: novoPedido.emitidoPorNome || null,
            emitido_por_perfil: novoPedido.emitidoPorPerfil || null,
            tipo_entrega: novoPedido.tipoEntrega || 'IMEDIATA',
            data_hora_entrega_agendada: novoPedido.dataHoraEntregaAgendada || null,
            tempo_estimado_min: novoPedido.previsaoMinutos || 30,
            criado_em: novoPedido.criadoEm,
            sincronizado: true,
            versao: novoPedido.versao,
            itens: novoPedido.itens,
          }]);

          if (sbErr) {
            console.warn('[Supabase Sync] Erro pedido:', sbErr.message);
            novoPedido.sincronizado = false;
          } else {
            novoPedido.sincronizado = true;
          }

          if (itensProcessados.length > 0) {
            const rowsItens = itensProcessados.map((it) => ({
              id: it.id,
              pedido_id: novoPedido.id,
              produto_id: it.produtoId,
              nome_produto: it.nomeProduto,
              categoria: it.categoria,
              tipo_vasilhame: it.tipoVasilhame,
              tipo_venda: it.tipoVenda,
              quantidade: it.quantidade,
              preco_unitario: it.precoUnitario,
              subtotal: it.subtotal,
              vasilhames_recolhidos_esperados: it.vasilhamesRecolhidosEsperados,
              vasilhames_recolhidos_reais: it.vasilhamesRecolhidosReais
            }));
            try {
              const { error: errItens } = await supabase.from('itens_pedido').upsert(rowsItens);
              if (errItens) console.warn('[Supabase Sync] Erro itens_pedido:', errItens.message);
            } catch (e: any) {
              console.warn('[Supabase Sync] Erro itens_pedido:', e);
            }
          }

          if (cupomAplicadoObj) {
            await supabase.from('cupons_desconto').update({ usos_atuais: cupomAplicadoObj.usosAtuais }).eq('id', cupomAplicadoObj.id);
          }

          for (const vale of comodatosAtualizados) {
            await supabase.from('comodatos_vasilhames').update({
              quantidade_saldo: vale.quantidadeSaldo,
              status: vale.status,
              atualizado_em: vale.atualizadoEm,
            }).eq('id', vale.id);
          }

          for (const op of opsCriadas) {
            await supabase.from('ordens_producao').insert([{
              id: op.id,
              empresa_id: op.empresaId,
              numero_op: op.numeroOp,
              pedido_id: op.pedidoId || null,
              cliente_id: op.clienteId || null,
              cliente_nome: op.clienteNome || null,
              produto_id: op.produtoId,
              produto_nome: op.produtoNome,
              quantidade_planejada: op.quantidadePlanejada,
              quantidade_produzida: 0,
              unidade_medida: op.unidadeMedida,
              data_previsao_entrega: op.dataPrevisaoEntrega || null,
              status: op.status,
              tipo_origem: op.tipoOrigem,
              responsavel_nome: op.responsavelNome || null,
              created_by_user_id: op.createdByUserId || null,
              observacoes: op.observacoes || '',
              criado_em: op.criadoEm,
            }]);
            const insList = ordensProducaoInsumos.filter((i) => i.ordemProducaoId === op.id);
            if (insList.length > 0) {
              await supabase.from('ordens_producao_insumos').insert(insList.map((ins) => ({
                id: ins.id,
                empresa_id: op.empresaId,
                ordem_producao_id: ins.ordemProducaoId,
                insumo_id: ins.insumoId,
                insumo_nome: ins.insumoNome,
                quantidade_necessaria: ins.quantidadeNecessaria,
                quantidade_utilizada: 0,
                unidade_medida: ins.unidadeMedida,
                baixado: false,
              })));
            }
          }
        }
      } catch (err: any) {
        console.warn('[Supabase Sync] Erro pedido:', err?.message || err);
        novoPedido.sincronizado = false;
      }

      // Libera reserva temporária desta sessão (já virou pedido em emissão ou baixa de balcão)
      if (sessionReserva) {
        liberarReservaCarrinhoSessao(empId, sessionReserva, belongsToTenant);
      }

      res.status(201).json(novoPedido);
    } catch (error: any) {
      console.error('Erro ao criar pedido:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // 7.1 Devolução do Pedido pelo Entregador para Correção pelo Emitente
  app.post('/api/entregador/devolver-pedido', requireModule('delivery_rotas'), requirePermission('devolverPedidos', 'despacharPedidos'), async (req, res) => {
    const { pedidoId, entregadorId, motivoDevolucao, observacao } = req.body;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === pedidoId);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    if (pedido.status !== 'EM_ROTA') {
      return res.status(400).json({
        error: `Somente pedidos EM_ROTA podem ser devolvidos pela rota (status atual: ${pedido.status}).`,
      });
    }

    const pedidoEmpId = pedido.empresaId || empId || 'emp1';
    const entregador = entregadores.find((e) => e.id === entregadorId && belongsToTenant(e.empresaId, pedidoEmpId)) || {
      id: entregadorId || pedido.entregadorId || 'e1',
      nome: (req as any).user?.nome || 'Entregador',
      veiculo: 'Moto',
    };

    // Estorna itens de volta ao estoque da base com registro no Ledger
    for (const item of pedido.itens) {
      await registrarMovimentacaoEstoque({
        produtoId: item.produtoId,
        empresaId: pedidoEmpId,
        tipoMovimentacao: 'RETORNO_ROTA',
        deltaCheio: item.quantidade,
        deltaVazio: 0,
        pedidoId: pedido.id,
        pedidoCodigo: pedido.codigo,
        entregadorId: entregador.id,
        entregadorNome: entregador.nome,
        usuarioResponsavel: entregador.nome,
        motivo: `Devolução para correção do pedido ${pedido.codigo}: ${motivoDevolucao || 'Sem motivo'}`,
      });
    }

    pedido.status = 'DEVOLVIDO_CORRECAO';
    pedido.devolvidoParaCorrecao = true;
    pedido.motivoDevolucao = motivoDevolucao || 'Pedido devolvido pelo entregador para correção.';
    pedido.devolvidoEm = new Date().toISOString();
    pedido.devolvidoPorId = entregador.id;
    pedido.devolvidoPorNome = entregador.nome;
    pedido.versao += 1;

    await registrarEventoPedido({
      empresaId: pedidoEmpId,
      pedidoId: pedido.id,
      tipo: 'DEVOLUCAO_ROTA',
      descricao: `${pedido.motivoDevolucao}${observacao ? ` | Obs: ${observacao}` : ''}`,
      usuarioId: (req as any).user?.id || entregador.id,
      usuarioNome: entregador.nome,
    });

    // Atualiza contagem do entregador (apenas EM_ROTA)
    sincronizarContagemEntregadores([entregador.id, pedido.entregadorId]);
    const entObj = entregadores.find((e) => e.id === entregador.id && belongsToTenant(e.empresaId, pedidoEmpId));

    try {
      const supabase = getSupabase();
      if (supabase) {
        const promises: Promise<any>[] = [
          supabase.from('pedidos').update({
            status: pedido.status,
            devolvido_para_correcao: pedido.devolvidoParaCorrecao,
            motivo_devolucao: pedido.motivoDevolucao,
            devolvido_em: pedido.devolvidoEm,
            devolvido_por_id: pedido.devolvidoPorId,
            devolvido_por_nome: pedido.devolvidoPorNome,
            observacoes: pedido.observacoes,
            versao: pedido.versao,
          }).eq('id', pedido.id)
        ];

        if (entObj) {
          promises.push(
            supabase.from('entregadores').update({
              pedidos_ativos_count: entObj.pedidosAtivosCount,
              status: entObj.status,
            }).eq('id', entObj.id)
          );
        }

        await Promise.allSettled(promises);
      }
    } catch (e: any) {
      console.warn('[Supabase Devolver] Erro:', e?.message || e);
    }

    res.json({
      sucesso: true,
      mensagem: `Pedido ${pedido.codigo} devolvido com sucesso para correção pelo emitente.`,
      pedido,
    });
  });

  // 7.2 Correção e Reenvio do Pedido pelo Emitente / PDV / Gerente
  app.post('/api/pedidos/:id/corrigir-reenviar', requirePermission('editarPedidos', 'emitirPedidos'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const pedidoEmpId = pedido.empresaId || empId || 'emp1';
    const empPedido = empresas.find((e) => e.id === pedidoEmpId);

    const {
      cliente,
      itens,
      taxaEntrega,
      desconto,
      formaPagamentoPrevista,
      trocoPara,
      observacoes,
      despacharDireto,
      entregadorId,
      corrigidoPorNome,
    } = req.body;

    if (despacharDireto && entregadorId) {
      await getFreshTurnos();
      const turnoAtivo = turnos.find(
        (t) => t.entregadorId === entregadorId && t.status === 'EM_ANDAMENTO' && belongsToTenant(t.empresaId, pedidoEmpId)
      );
      if (!turnoAtivo) {
        return res.status(400).json({
          error: 'O entregador selecionado não possui um turno aberto no momento para despacho imediato.',
        });
      }
    }

    if (cliente) {
      pedido.cliente = { ...pedido.cliente, ...cliente };
      const cliIdx = clientes.findIndex((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedidoEmpId));
      if (cliIdx !== -1) {
        clientes[cliIdx] = { ...clientes[cliIdx], ...cliente };
      }
    }

    if (Array.isArray(itens)) {
      if (empPedido?.configuracoes?.bloquearVendaSemEstoque !== false) {
        const checkCorrigir = validarDisponibilidadeItens(
          filtrarProdutosNaoSobEncomenda(
            produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
            itens.map((item: any) => ({
              produtoId: item.produtoId,
              quantidade: Number(item.quantidade) || 1,
              nomeProduto: item.nomeProduto,
            }))
          ),
          produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
          montarFonteCompromisso({
            empId: pedidoEmpId,
            pedidos,
            ordensProducao,
            ordensProducaoInsumos,
            belongsToTenant,
            extras: { excluirPedidoId: pedido.id },
          })
        );
        if (!checkCorrigir.ok) {
          return res.status(409).json({
            error: `Estoque insuficiente na correção: ${checkCorrigir.erros.join(' ')}`,
            codigo: 'ESTOQUE_INSUFICIENTE',
            detalhes: checkCorrigir.detalhes,
          });
        }
      }

      let subtotal = 0;
      pedido.itens = itens.map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId && belongsToTenant(p.empresaId, pedidoEmpId));
        const precoFallback =
          item.tipoVenda === 'COMPLETO' && prod?.permiteVendaCasco
            ? prod.precoCompleto
            : prod?.precoRecarga || 0;
        const precoUnit = typeof item.precoUnitario === 'number' ? item.precoUnitario : precoFallback;
        const qtd = Number(item.quantidade) || 1;
        const itemSubtotal = Number((precoUnit * qtd).toFixed(2));
        subtotal += itemSubtotal;
        const precisaCasco = item.tipoVenda === 'RECARGA' && prod && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: item.id || `it_${Date.now()}_${idx}`,
          produtoId: item.produtoId,
          codigoProduto: prod?.codigo || item.codigoProduto,
          nomeProduto: item.nomeProduto || prod?.nome || 'Item',
          categoria: item.categoria || prod?.categoria || 'OUTROS',
          tipoVasilhame: item.tipoVasilhame || prod?.tipoVasilhame || 'NENHUM',
          tipoVenda: item.tipoVenda || 'RECARGA',
          quantidade: qtd,
          precoUnitario: precoUnit,
          subtotal: itemSubtotal,
          vasilhamesRecolhidosEsperados: precisaCasco ? qtd : 0,
          vasilhamesRecolhidosReais: 0,
        };
      });
      pedido.subtotal = Number(subtotal.toFixed(2));
    }

    if (typeof taxaEntrega === 'number') pedido.taxaEntrega = Math.max(0, taxaEntrega);
    if (typeof desconto === 'number') pedido.desconto = Math.max(0, desconto);
    pedido.total = Number(Math.max(0, pedido.subtotal + pedido.taxaEntrega - pedido.desconto).toFixed(2));

    if (formaPagamentoPrevista) pedido.formaPagamentoPrevista = formaPagamentoPrevista;
    if (trocoPara !== undefined) pedido.trocoPara = trocoPara ? Number(trocoPara) : undefined;
    if (observacoes !== undefined) pedido.observacoes = observacoes;

    pedido.devolvidoParaCorrecao = false;
    pedido.versao += 1;

    let entDespacho: Entregador | undefined;
    if (despacharDireto && entregadorId) {
      entDespacho = entregadores.find((e) => e.id === entregadorId && belongsToTenant(e.empresaId, pedidoEmpId));
      if (entDespacho) {
        if (empPedido?.configuracoes?.bloquearVendaSemEstoque !== false) {
          const checkReenvio = validarDisponibilidadeItens(
            filtrarProdutosNaoSobEncomenda(
              produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
              (pedido.itens || []).map((it) => ({
                produtoId: it.produtoId,
                quantidade: Number(it.quantidade) || 0,
                nomeProduto: it.nomeProduto,
              }))
            ),
            produtos.filter((p) => belongsToTenant(p.empresaId, pedidoEmpId)),
            montarFonteCompromisso({
              empId: pedidoEmpId,
              pedidos,
              ordensProducao,
              ordensProducaoInsumos,
              belongsToTenant,
              extras: { excluirPedidoId: pedido.id },
            })
          );
          if (!checkReenvio.ok) {
            return res.status(409).json({
              error: `Estoque insuficiente para o reenvio: ${checkReenvio.erros.join(' ')}`,
              codigo: 'ESTOQUE_INSUFICIENTE',
              detalhes: checkReenvio.detalhes,
            });
          }
        }
        pedido.entregadorId = entDespacho.id;
        pedido.entregadorNome = `${entDespacho.nome} (${entDespacho.veiculo})`;
        pedido.status = 'EM_ROTA';
        pedido.despachadoEm = new Date().toISOString();
        for (const it of pedido.itens) {
          await registrarMovimentacaoEstoque({
            produtoId: it.produtoId,
            empresaId: pedidoEmpId,
            tipoMovimentacao: 'DESPACHO_ROTA',
            deltaCheio: -it.quantidade,
            deltaVazio: 0,
            pedidoId: pedido.id,
            pedidoCodigo: pedido.codigo,
            entregadorId: entDespacho.id,
            entregadorNome: entDespacho.nome,
            usuarioResponsavel: corrigidoPorNome || (req as any).user?.nome || 'Atendente',
            motivo: `Reenvio após correção do pedido ${pedido.codigo}`,
          });
        }
        sincronizarContagemEntregadores([entDespacho.id]);
      } else {
        pedido.status = 'PENDENTE';
        pedido.entregadorId = undefined;
        pedido.entregadorNome = undefined;
      }
    } else {
      pedido.status = 'PENDENTE';
      pedido.entregadorId = undefined;
      pedido.entregadorNome = undefined;
    }

    await registrarEventoPedido({
      empresaId: pedidoEmpId,
      pedidoId: pedido.id,
      tipo: 'CORRECAO_REENVIO',
      descricao: `Pedido corrigido por ${corrigidoPorNome || (req as any).user?.nome || 'Atendente'} (${pedido.status})`,
      usuarioId: (req as any).user?.id,
      usuarioNome: corrigidoPorNome || (req as any).user?.nome || 'Atendente',
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          status: pedido.status,
          entregador_id: pedido.entregadorId || null,
          entregador_nome: pedido.entregadorNome || null,
          subtotal: pedido.subtotal,
          taxa_entrega: pedido.taxaEntrega,
          desconto: pedido.desconto,
          total: pedido.total,
          forma_pagamento_prevista: pedido.formaPagamentoPrevista,
          troco_para: pedido.trocoPara,
          observacoes: pedido.observacoes,
          devolvido_para_correcao: false,
          despachado_em: pedido.despachadoEm || null,
          itens: pedido.itens,
          versao: pedido.versao,
        }).eq('id', pedido.id);

        if (Array.isArray(itens)) {
          await supabase.from('itens_pedido').delete().eq('pedido_id', pedido.id);
          if (pedido.itens.length > 0) {
            await supabase.from('itens_pedido').upsert(
              pedido.itens.map((it) => ({
                id: it.id,
                pedido_id: pedido.id,
                produto_id: it.produtoId,
                nome_produto: it.nomeProduto,
                categoria: it.categoria,
                tipo_vasilhame: it.tipoVasilhame,
                tipo_venda: it.tipoVenda,
                quantidade: it.quantidade,
                preco_unitario: it.precoUnitario,
                subtotal: it.subtotal,
                vasilhames_recolhidos_esperados: it.vasilhamesRecolhidosEsperados,
                vasilhames_recolhidos_reais: 0,
              }))
            );
          }
        }
      }
    } catch (e: any) {
      console.warn('[Supabase Corrigir] Erro:', e?.message || e);
    }

    if (pedido.status === 'EM_ROTA' && pedido.entregadorId) {
      await dispararNotificacaoPush({
        entregadorId: pedido.entregadorId,
        titulo: `🔔 Pedido ${pedido.codigo} Reenviado!`,
        corpo: `${pedido.cliente.nome} • ${pedido.cliente.endereco}, ${pedido.cliente.numero} (${pedido.cliente.bairroNome}) • Total: R$ ${pedido.total.toFixed(2)}`,
        tipo: 'NOVO_PEDIDO',
        pedidoId: pedido.id,
        pedidoCodigo: pedido.codigo,
        valorTotal: pedido.total,
        bairroNome: pedido.cliente.bairroNome,
        endereco: pedido.cliente.endereco,
        prioridade: 'ALTA',
        canal: 'SUPABASE_REALTIME',
      });
    }

    res.json({ sucesso: true, mensagem: 'Pedido corrigido com sucesso!', pedido });
  });

  // 8. Despacho: Atribuir Pedidos ao Entregador e Mudar para "EM_ROTA"
  app.post('/api/despacho/atribuir', requireModule('delivery_rotas'), requirePermission('despacharPedidos'), async (req, res) => {
    const { pedidosIds, pedidoId, entregadorId, despachadoPor } = req.body;
    const targetIds: string[] = Array.isArray(pedidosIds)
      ? pedidosIds
      : (pedidoId ? [String(pedidoId)] : []);

    if (targetIds.length === 0) {
      return res.status(400).json({ error: 'Nenhum pedido informado para despacho.' });
    }

    const empId = getTargetEmpresaId(req);
    const entregador = entregadores.find((e) => e.id === entregadorId && (!empId || belongsToTenant(e.empresaId, empId)));

    if (!entregador) {
      return res.status(404).json({ error: 'Entregador não encontrado' });
    }
    const tenantId = empId || entregador.empresaId || 'emp1';

    const empDespacho = empresas.find((e) => e.id === tenantId);
    const temFrotaDespacho = empresaPossuiModulo(empDespacho, 'frota_jornadas');

    // Regra: Quando o módulo frota_jornadas está ativo, o entregador precisa estar com turno aberto e vínculo RH ativo!
    await Promise.all([getFreshTurnos(), getFreshColaboradores(), getFreshUsuarios(), getFreshRoles()]);
    if (temFrotaDespacho) {
      await vincularEntregadoresAoRh(tenantId);
      const aptidaoRh = avaliarAptidaoRhEntregador({
        ent: entregador,
        colaboradores: colaboradores.filter((c) => belongsToTenant(c.empresaId, tenantId)),
        usuarios,
        roles,
        exigirCnh: false,
      });
      if (!aptidaoRh.apto) {
        return res.status(400).json({
          error: aptidaoRh.motivo || `O entregador "${entregador.nome}" não está apto no RH para receber despachos.`,
        });
      }
    }
    const turnoAtivo = turnos.find(
      (t) =>
        t.entregadorId === entregador.id &&
        t.status === 'EM_ANDAMENTO' &&
        belongsToTenant(t.empresaId, tenantId)
    );
    if (temFrotaDespacho && !turnoAtivo) {
      return res.status(400).json({
        error: `O entregador "${entregador.nome}" não possui um turno aberto no momento. O atendente de caixa só pode escolher e despachar pedidos para entregadores que estiverem com turno aberto.`,
      });
    }

    const antecedencia = minutosAntecedenciaAgenda(empDespacho);
    const selecionados = pedidos.filter(
      (p) => targetIds.includes(p.id) && belongsToTenant(p.empresaId, tenantId)
    );
    if (selecionados.length === 0) {
      return res.status(404).json({ error: 'Nenhum pedido válido encontrado para despacho.' });
    }

    const invalidosStatus = selecionados.filter(
      (p) => p.status !== 'PENDENTE' && p.status !== 'DEVOLVIDO_CORRECAO' && p.status !== 'EM_ROTA'
    );
    if (invalidosStatus.length > 0) {
      return res.status(400).json({
        error: `Pedido ${invalidosStatus[0].codigo} não pode ser despachado no status ${invalidosStatus[0].status}.`,
      });
    }

    const foraDaJanela = selecionados.filter((p) => !pedidoDentroDaJanela(p, Date.now(), antecedencia));
    if (foraDaJanela.length > 0) {
      return res.status(400).json({
        error: `Pedido ${foraDaJanela[0].codigo} ainda está fora da janela de despacho (${antecedencia} min antes do horário agendado).`,
      });
    }

    // Antes de despachar, garante estoque físico suficiente para pedidos que ainda vão baixar estoque.
    if (empDespacho?.configuracoes?.bloquearVendaSemEstoque !== false) {
      const aBaixar = selecionados.filter(
        (p) => p.status === 'PENDENTE' || p.status === 'DEVOLVIDO_CORRECAO'
      );
      if (aBaixar.length > 0) {
        const itensDespacho = filtrarProdutosNaoSobEncomenda(
          produtos.filter((p) => belongsToTenant(p.empresaId, tenantId)),
          aBaixar.flatMap((p) =>
            (p.itens || []).map((it) => ({
              produtoId: it.produtoId,
              quantidade: Number(it.quantidade) || 0,
              nomeProduto: it.nomeProduto,
            }))
          )
        );
        const demanda = new Map<string, { qtd: number; nome: string }>();
        for (const it of itensDespacho) {
          const cur = demanda.get(it.produtoId) || { qtd: 0, nome: it.nomeProduto || it.produtoId };
          cur.qtd += it.quantidade;
          if (it.nomeProduto) cur.nome = it.nomeProduto;
          demanda.set(it.produtoId, cur);
        }
        const errosFisico: string[] = [];
        for (const [produtoId, info] of demanda.entries()) {
          const prod = produtos.find((p) => p.id === produtoId && belongsToTenant(p.empresaId, tenantId));
          const fisico = Math.max(0, Number(prod?.estoqueCheio ?? prod?.estoqueAtual) || 0);
          if (info.qtd > fisico) {
            errosFisico.push(`"${info.nome}": necessário ${info.qtd}, físico ${fisico}.`);
          }
        }
        if (errosFisico.length > 0) {
          return res.status(409).json({
            error: `Estoque físico insuficiente para despachar: ${errosFisico.join(' ')}`,
            codigo: 'ESTOQUE_INSUFICIENTE',
          });
        }
      }
    }

    // Capacidade considera apenas pedidos atualmente EM_ROTA (não ENTREGUE já deixados no cliente)
    const cargaAberta = pedidos
      .filter(
        (p) =>
          p.entregadorId === entregador.id &&
          p.status === 'EM_ROTA' &&
          !targetIds.includes(p.id) &&
          belongsToTenant(p.empresaId, tenantId)
      )
      .reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), { P13: 0, P20L: 0, P45: 0 });
    const cargaNova = selecionados.reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), cargaAberta);
    const avisoCapacidade = excessoDeCapacidade(cargaNova, entregador);
    if (avisoCapacidade && empDespacho?.configuracoes?.bloquearDespachoAcimaCapacidade) {
      return res.status(400).json({ error: avisoCapacidade });
    }

    const pedidosAtualizados: Pedido[] = [];

    for (const p of selecionados) {
      const statusAnterior = p.status;
      p.entregadorId = entregador.id;
      p.entregadorNome = `${entregador.nome} (${entregador.veiculo})`;
      // Pedido atribuído permanece PENDENTE até o entregador aceitar/assumir no app
      p.status = 'PENDENTE';
      p.etapaRota = 'AGUARDANDO_ACEITE';
      p.despachadoEm = new Date().toISOString();
      p.despachadoPor = despachadoPor || (req as any).user?.nome || 'Gerência';
      p.devolvidoParaCorrecao = false;
      p.versao += 1;

      await registrarEventoPedido({
        empresaId: p.empresaId || tenantId,
        pedidoId: p.id,
        tipo: 'ATRIBUICAO_ENTREGADOR',
        descricao: `Atribuído para ${entregador.nome} por ${p.despachadoPor} (aguardando aceite do entregador)`,
        usuarioId: (req as any).user?.id,
        usuarioNome: p.despachadoPor,
        metadata: { entregadorId: entregador.id, statusAnterior },
      });

      pedidosAtualizados.push(p);
    }

    sincronizarContagemEntregadores([entregador.id]);

    try {
      const supabase = getSupabase();
      if (supabase && pedidosAtualizados.length > 0) {
        const promises: Promise<any>[] = [];

        for (const p of pedidosAtualizados) {
          promises.push(
            supabase.from('pedidos').update({
              entregador_id: p.entregadorId,
              entregador_nome: p.entregadorNome,
              status: p.status,
              etapa_rota: p.etapaRota,
              despachado_em: p.despachadoEm,
              despachado_por: p.despachadoPor,
              devolvido_para_correcao: p.devolvidoParaCorrecao,
              versao: p.versao,
            }).eq('id', p.id)
          );
        }

        promises.push(
          supabase.from('entregadores').update({
            status: entregador.status,
            pedidos_ativos_count: entregador.pedidosAtivosCount,
          }).eq('id', entregador.id)
        );

        await Promise.allSettled(promises);
      }
    } catch (e: any) {
      console.warn('[Supabase Despacho] Erro:', e?.message || e);
    }

    // Dispara Notificação Push para o Celular do Entregador (Supabase Realtime / Web Push)
    let notificacoesGeradas: NotificacaoPush[] = [];
    if (pedidosAtualizados.length > 0) {
      const primeiro = pedidosAtualizados[0];
      const bairrosUnicos = Array.from(new Set(pedidosAtualizados.map((p) => p.cliente.bairroNome))).join(', ');
      const totalValor = pedidosAtualizados.reduce((acc, p) => acc + p.total, 0);
      const resumoItens = pedidosAtualizados
        .flatMap((p) => p.itens.map((i) => `${i.quantidade}x ${i.nomeProduto}`))
        .slice(0, 3)
        .join(', ');

      const titulo =
        pedidosAtualizados.length === 1
          ? `🔔 Novo Pedido ${primeiro.codigo} Atribuído!`
          : `🔔 ${pedidosAtualizados.length} Novos Pedidos na sua Rota!`;

      const corpo =
        pedidosAtualizados.length === 1
          ? `${primeiro.cliente.nome} • ${primeiro.cliente.endereco}, ${primeiro.cliente.numero} (${primeiro.cliente.bairroNome}) • Total: R$ ${primeiro.total.toFixed(2)}`
          : `Total: R$ ${totalValor.toFixed(2)} • Bairros: ${bairrosUnicos} • ${resumoItens}...`;

      const notif = await dispararNotificacaoPush({
        entregadorId: entregador.id,
        titulo,
        corpo,
        tipo: 'NOVO_PEDIDO',
        pedidoId: primeiro.id,
        pedidoCodigo: primeiro.codigo,
        valorTotal: totalValor,
        bairroNome: bairrosUnicos,
        endereco: primeiro.cliente.endereco,
        itensResumo: resumoItens,
        prioridade: 'ALTA',
        canal: 'SUPABASE_REALTIME',
      });
      notificacoesGeradas.push(notif);
    }

    res.json({
      sucesso: true,
      mensagem: `${pedidosAtualizados.length} pedidos despachados para ${entregador.nome}`,
      pedidos: pedidosAtualizados,
      entregador,
      pushNotificacoes: notificacoesGeradas,
      avisoCapacidade: avisoCapacidade || null,
    });
  });

  // --------------------------------------------------------------------------
  // ROTAS DE NOTIFICAÇÕES PUSH (SUPABASE & WEB PUSH)
  // --------------------------------------------------------------------------

  // Obter Chave Pública VAPID para Inscrição no PWA (W3C Web Push)
  app.get('/api/push/vapid-public-key', (req, res) => {
    res.json({
      publicKey: vapidKeys.publicKey,
      servidorPronto: Boolean(vapidKeys.publicKey),
    });
  });

  // Registrar Token de Notificação / Subscrição do Dispositivo
  app.post('/api/push/inscrever', requireModule('app_entregador_gps'), async (req, res) => {
    const empId = getTargetEmpresaId(req);
    const { entregadorId, endpoint, p256dh, authKey, plataforma, userAgent } = req.body;
    if (!entregadorId || !endpoint) {
      return res.status(400).json({ error: 'entregadorId e endpoint são obrigatórios' });
    }
    const ent = entregadores.find((e) => e.id === entregadorId);
    if (ent && !belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    // Remove subscrição anterior duplicada se houver
    pushSubscriptions = pushSubscriptions.filter((s) => s.endpoint !== endpoint);

    const empSub = ent?.empresaId || empId || 'emp1';
    const novaSub: PushSubscriptionData = {
      id: `sub_${Date.now()}`,
      empresaId: empSub,
      entregadorId,
      endpoint,
      p256dh,
      authKey,
      userAgent: userAgent || '',
      plataforma: plataforma || 'WEB',
      ativo: true,
      criadoEm: new Date().toISOString(),
    };

    pushSubscriptions.push(novaSub);

    // Tenta persistir no Supabase
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('push_subscriptions').upsert([
          {
            id: novaSub.id,
            empresa_id: empSub,
            entregador_id: entregadorId,
            endpoint,
            p256dh,
            auth_key: authKey,
            user_agent: userAgent,
            plataforma: plataforma || 'WEB',
            ativo: true,
            atualizado_em: new Date().toISOString(),
          },
        ]);
      }
    } catch (e) {
      // Ignora erro em modo offline/demo
    }

    console.log(`[Push] Dispositivo registrado com sucesso para entregador ${entregadorId}`);
    res.json({ sucesso: true, subscription: novaSub });
  });
// Obter Histórico de Notificações Push do Entregador
  app.get('/api/push/historico/:entregadorId', requireModule('app_entregador_gps'), (req, res) => {
    const { entregadorId } = req.params;
    const empId = getTargetEmpresaId(req);
    const ent = entregadores.find((e) => e.id === entregadorId);
    if (ent && !belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    const historico = pushNotificationsLog.filter((n) => n.entregadorId === entregadorId);
    res.json(historico);
  });

  // Marcar Notificação como Lida
  app.post('/api/push/marcar-lida/:id', requireModule('app_entregador_gps'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const notif = pushNotificationsLog.find((n) => n.id === id);
    if (notif) {
      const ent = entregadores.find((e) => e.id === notif.entregadorId);
      if (ent && !belongsToTenant(ent.empresaId, empId)) {
        return res.status(403).json({ error: 'Acesso negado: notificação pertence a outra empresa.' });
      }
      notif.lida = true;
      try {
        const supabase = getSupabase();
        if (supabase) {
          await supabase.from('notificacoes_push').update({ lida: true }).eq('id', id);
        }
      } catch (e) {}
    }
    res.json({ sucesso: true });
  });

  // Stream Server-Sent Events (SSE) para Notificações em Tempo Real no Navegador
  app.get('/api/push/stream', requireModule('app_entregador_gps'), (req, res) => {
    const entregadorId = req.query.entregadorId as string;
    const empresaId = getTargetEmpresaId(req) || undefined;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Mensagem de boas-vindas na conexão
    res.write(`data: ${JSON.stringify({ tipo: 'CONECTADO', timestamp: new Date().toISOString() })}\n\n`);

    const client = { entregadorId, empresaId, res };
    pushSSEClients.push(client);

    req.on('close', () => {
      const idx = pushSSEClients.indexOf(client);
      if (idx !== -1) pushSSEClients.splice(idx, 1);
    });
  });

  // 9. ROTA DE CARGA OFFLINE PARA O ENTREGADOR
  // Essa rota é chamada via Wi-Fi na base ou quando o entregador conecta.
  // Retorna os dados completos necessários para o app funcionar 100% offline.
  app.get('/api/entregador/:id/carga', requireModule('app_entregador_gps'), (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const entregador = entregadores.find((e) => e.id === id);

    if (!entregador) {
      return res.status(404).json({ error: 'Entregador não encontrado' });
    }
    if (!belongsToTenant(entregador.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (!isAuthorizedForEntregador(req, id)) {
      return res.status(403).json({ error: 'Acesso negado: carga permitida apenas para seu vínculo de entregador.' });
    }

    const entEmpId = entregador.empresaId || empId || 'emp1';
    entregador.ultimaSincronizacao = new Date().toISOString();

    // Filtra pedidos atribuídos (PENDENTE aguardando aceite), em rota, já entregues ou concluídos no turno ativo
    const pedidosCarga = pedidos.filter(
      (p) =>
        belongsToTenant(p.empresaId, entEmpId) &&
        p.entregadorId === id &&
        (p.status === 'PENDENTE' || p.status === 'EM_ROTA' || p.status === 'ENTREGUE' || p.status === 'CONCLUIDO')
    );

    const payload = {
      entregador: {
        id: entregador.id,
        nome: entregador.nome,
        veiculo: entregador.veiculo,
        placa: entregador.placa,
      },
      pedidos: pedidosCarga,
      catalogoResumido: produtos
        .filter((p) => belongsToTenant(p.empresaId, entEmpId))
        .map((p) => ({
          id: p.id,
          nome: p.nome,
          tipoVasilhame: p.tipoVasilhame,
          precoRecarga: p.precoRecarga,
          precoCompleto: p.precoCompleto,
        })),
      timestampGeracao: new Date().toISOString(),
      versaoApi: '1.0.0',
    };

    res.json(payload);
  });

  // 10. ROTA DE SINCRONIZAÇÃO DE BAIXAS OFFLINE
  // Recebe um array de ações executadas offline pelo entregador na rua.
  // Garante idempotência e atualiza pedidos, pagamentos e vasilhames recolhidos.
  app.post('/api/entregador/sincronizar-baixas', requireModule('app_entregador_gps'), async (req, res) => {
    const empId = getTargetEmpresaId(req);
    const { entregadorId, itensSincronizacao } = req.body as {
      entregadorId: string;
      itensSincronizacao: SyncQueueItem[];
    };

    if (!Array.isArray(itensSincronizacao)) {
      return res.status(400).json({ error: 'Formato inválido de itens de sincronização' });
    }

    const entregador = entregadores.find((e) => e.id === entregadorId);
    if (entregador && !belongsToTenant(entregador.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (entregador) {
      entregador.ultimaSincronizacao = new Date().toISOString();
    }

    const processados: Array<{ id: string; pedidoId: string; status: string; erro?: string }> = [];

    // Função auxiliar central de baixa de pedido com recolhimento de cascos
    function executarBaixaInterna(
      pedido: Pedido,
      payload: any,
      timestampOffline: string,
      origemOffline = false
    ) {
      aplicarAjusteItensEGpsNaBaixa(pedido, payload);

      pedido.status = 'ENTREGUE';
      pedido.formaPagamentoRealizada = payload.formaPagamentoRealizada;
      if (payload.pagamentosRealizados && payload.pagamentosRealizados.length > 0) {
        pedido.pagamentosRealizados = payload.pagamentosRealizados;
      }
      pedido.valorRecebido = Number(payload.valorRecebido) || pedido.total;
      pedido.entregueEm = timestampOffline;
      pedido.origemOffline = origemOffline;
      pedido.sincronizado = true;
      pedido.versao += 1;
      aplicarCashbackNoPedido(pedido);

      if (payload.observacaoEntrega) {
        pedido.observacoes = (pedido.observacoes ? `${pedido.observacoes} | ` : '') + payload.observacaoEntrega;
      }

      // Se houve pagamento A_PRAZO_FIADO na baixa offline, registra débito no saldo devedor do cliente
      const pagamentosProcessadosOffline =
        pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
          ? pedido.pagamentosRealizados
          : [{ forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista, valor: pedido.valorRecebido || pedido.total }];

      const valorFiadoOffline = pagamentosProcessadosOffline
        .filter((pg) => pg.forma === 'A_PRAZO_FIADO')
        .reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0);

      const pedidoEmpId = pedido.empresaId || empId || 'emp1';
      if (valorFiadoOffline > 0 && pedido.clienteId) {
        const cliAlvo = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedidoEmpId));
        if (cliAlvo) {
          cliAlvo.saldoDevedor = (cliAlvo.saldoDevedor || 0) + valorFiadoOffline;
          if (pedido.cliente) {
            pedido.cliente.saldoDevedor = cliAlvo.saldoDevedor;
          }
          try {
            const supabase = getSupabase();
            if (supabase) {
              supabase.from('clientes').update({ saldo_devedor: cliAlvo.saldoDevedor }).eq('id', cliAlvo.id).then();
            }
          } catch (e) {}
        }
      }

      // Dinâmica de Recolhimento de Cascos / Vasilhames Detalhados
      if (payload.cascosDetalhados && Array.isArray(payload.cascosDetalhados) && payload.cascosDetalhados.length > 0) {
        pedido.cascosRecolhidos = payload.cascosDetalhados;
        pedido.totalCascosRecolhidos = payload.cascosDetalhados.reduce(
          (acc: number, c: CascoItemRecolhimento) => acc + (Number(c.quantidadeRecolhida) || 0),
          0
        );
        pedido.totalCascosPendentes = payload.cascosDetalhados.reduce(
          (acc: number, c: CascoItemRecolhimento) => acc + (Number(c.quantidadePendente) || 0),
          0
        );
        pedido.valeCascoGerado = (pedido.totalCascosPendentes || 0) > 0;

        // Atualizar itens do pedido
        pedido.itens.forEach((it) => {
          const match = payload.cascosDetalhados.find(
            (c: CascoItemRecolhimento) => c.itemId === it.id || c.produtoId === it.produtoId
          );
          if (match) {
            it.vasilhamesRecolhidosReais = Number(match.quantidadeRecolhida) || 0;
            it.vasilhamesPendentes = Number(match.quantidadePendente) || 0;
          }
        });

        // Registrar entrada de cascos vazios no estoque da base e ledger
        payload.cascosDetalhados.forEach((c: CascoItemRecolhimento) => {
          const qtdRecolhida = Number(c.quantidadeRecolhida) || 0;
          const qtdPendente = Number(c.quantidadePendente) || 0;

          if (qtdRecolhida > 0) {
            const prodAlvo = produtos.find(
              (pr) =>
                belongsToTenant(pr.empresaId, pedido.empresaId || empId) &&
                (pr.id === c.produtoId || (c.tipoVasilhame !== 'NENHUM' && pr.tipoVasilhame === c.tipoVasilhame))
            );
            if (prodAlvo) {
              registrarMovimentacaoEstoque({
                produtoId: prodAlvo.id,
                tipoMovimentacao: 'RETORNO_ROTA',
                deltaCheio: 0,
                deltaVazio: qtdRecolhida,
                pedidoId: pedido.id,
                pedidoCodigo: pedido.codigo,
                entregadorId: pedido.entregadorId,
                entregadorNome: pedido.entregadorNome,
                motivo: `Recolhimento de ${qtdRecolhida}x ${c.nomeCasco} no pedido ${pedido.codigo} (Estado: ${c.estadoCasco || 'PERFEITO'}${c.marcaCasco ? ` - Marca: ${c.marcaCasco}` : ''})`,
              });
            }
          }

          // Se gerou pendência (Vale-Casco), registra débito na ficha do cliente
          if (qtdPendente > 0 && pedido.cliente) {
            if (!pedido.cliente.vasilhamesPendentes) {
              pedido.cliente.vasilhamesPendentes = { P13: 0, P20L: 0 };
            }
            if (c.tipoVasilhame === 'P13' || c.nomeCasco.toUpperCase().includes('P13') || c.nomeCasco.toUpperCase().includes('13KG')) {
              pedido.cliente.vasilhamesPendentes.P13 = (pedido.cliente.vasilhamesPendentes.P13 || 0) + qtdPendente;
            } else if (c.tipoVasilhame === 'P20L' || c.nomeCasco.toUpperCase().includes('20L') || c.nomeCasco.toUpperCase().includes('GALÃO')) {
              pedido.cliente.vasilhamesPendentes.P20L = (pedido.cliente.vasilhamesPendentes.P20L || 0) + qtdPendente;
            }

            const cliNaMemoria = clientes.find((cli) => cli.id === pedido.clienteId && belongsToTenant(cli.empresaId, pedidoEmpId));
            if (cliNaMemoria) {
              cliNaMemoria.vasilhamesPendentes = { ...pedido.cliente.vasilhamesPendentes };
              persistirFinanceiroCliente(cliNaMemoria);
            }
          }
        });
      } else {
        // Fallback legado com P13 / P20L
        const p13Rec = payload.vasilhamesRecolhidos?.P13 || 0;
        const p20Rec = payload.vasilhamesRecolhidos?.P20L || 0;
        const p13Pend = payload.vasilhamesPendentes?.P13 || 0;
        const p20Pend = payload.vasilhamesPendentes?.P20L || 0;

        pedido.totalCascosRecolhidos = p13Rec + p20Rec;
        pedido.totalCascosPendentes = p13Pend + p20Pend;
        pedido.valeCascoGerado = (pedido.totalCascosPendentes || 0) > 0;

        pedido.itens.forEach((it) => {
          if (it.tipoVasilhame === 'P13') {
            it.vasilhamesRecolhidosReais = p13Rec;
            it.vasilhamesPendentes = p13Pend;
          } else if (it.tipoVasilhame === 'P20L') {
            it.vasilhamesRecolhidosReais = p20Rec;
            it.vasilhamesPendentes = p20Pend;
          }
        });

        if (p13Rec > 0) {
          const prodP13 = produtos.find(
            (pr) => pr.tipoVasilhame === 'P13' && belongsToTenant(pr.empresaId, pedido.empresaId || empId)
          );
          if (prodP13) {
            registrarMovimentacaoEstoque({
              produtoId: prodP13.id,
              tipoMovimentacao: 'RETORNO_ROTA',
              deltaCheio: 0,
              deltaVazio: p13Rec,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: pedido.entregadorId,
              entregadorNome: pedido.entregadorNome,
              motivo: `Recolhimento de ${p13Rec}x Casco P13 no pedido ${pedido.codigo}`,
            });
          }
        }
        if (p20Rec > 0) {
          const prodP20 = produtos.find(
            (pr) => pr.tipoVasilhame === 'P20L' && belongsToTenant(pr.empresaId, pedido.empresaId || empId)
          );
          if (prodP20) {
            registrarMovimentacaoEstoque({
              produtoId: prodP20.id,
              tipoMovimentacao: 'RETORNO_ROTA',
              deltaCheio: 0,
              deltaVazio: p20Rec,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: pedido.entregadorId,
              entregadorNome: pedido.entregadorNome,
              motivo: `Recolhimento de ${p20Rec}x Casco Galão 20L no pedido ${pedido.codigo}`,
            });
          }
        }

        if (pedido.cliente && (p13Pend > 0 || p20Pend > 0)) {
          if (!pedido.cliente.vasilhamesPendentes) {
            pedido.cliente.vasilhamesPendentes = { P13: 0, P20L: 0 };
          }
          pedido.cliente.vasilhamesPendentes.P13 += p13Pend;
          pedido.cliente.vasilhamesPendentes.P20L += p20Pend;
          const cliNaMemoria = clientes.find(
            (cli) => cli.id === pedido.clienteId && belongsToTenant(cli.empresaId, pedido.empresaId || empId)
          );
          if (cliNaMemoria) {
            cliNaMemoria.vasilhamesPendentes = { ...pedido.cliente.vasilhamesPendentes };
            persistirFinanceiroCliente(cliNaMemoria);
          }
        }
      }

      // Atualiza contador de entregas do entregador
      if (entregador) {
        entregador.totalEntregasHoje = (entregador.totalEntregasHoje || 0) + 1;
      }

      // Persiste no Supabase com resiliência
      try {
        const supabase = getSupabase();
        if (supabase) {
          supabase
            .from('pedidos')
            .update({
              status: pedido.status,
              entregue_em: pedido.entregueEm,
              sincronizado: true,
              versao: pedido.versao,
              observacoes: pedido.observacoes,
              subtotal: pedido.subtotal,
              total: pedido.total,
              itens: pedido.itens,
              forma_pagamento_realizada: pedido.formaPagamentoRealizada,
              pagamentos_realizados: pedido.pagamentosRealizados || [],
              valor_recebido: pedido.valorRecebido,
            })
            .eq('id', pedido.id)
            .then(({ error }) => {
              if (error) console.warn('[Supabase] Erro ao sincronizar baixa:', error);
            });

          if (pedido.cliente && pedido.cliente.vasilhamesPendentes) {
            supabase
              .from('clientes')
              .update({
                vasilhames_pendentes: pedido.cliente.vasilhamesPendentes,
              })
              .eq('id', pedido.cliente.id)
              .then();
          }
        }
      } catch (e) {
        console.warn('[Supabase] Fallback ao DB offline', e);
      }
    }

    for (const syncItem of itensSincronizacao) {
      // 1. Verificar idempotência
      const jaProcessado = syncAuditLog.some((log) => log.idempotencyKey === syncItem.idempotencyKey);
      if (jaProcessado) {
        processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
        continue;
      }

      const pedido = pedidos.find((p) => p.id === syncItem.pedidoId);
      if (!pedido) {
        processados.push({
          id: syncItem.id,
          pedidoId: syncItem.pedidoId,
          status: 'ERRO',
          erro: 'Pedido não encontrado no banco de dados',
        });
        continue;
      }
      if (!belongsToTenant(pedido.empresaId, empId)) {
        processados.push({
          id: syncItem.id,
          pedidoId: syncItem.pedidoId,
          status: 'ERRO',
          erro: 'Acesso negado: pedido pertence a outra empresa',
        });
        continue;
      }

      if (syncItem.tipoAcao === 'DEVOLVER_PEDIDO') {
        const entDev = entregadores.find(
          (e) => e.id === (syncItem.entregadorId || pedido.entregadorId) && belongsToTenant(e.empresaId, pedido.empresaId || empId)
        );
        pedido.itens.forEach((item) => {
          const prod = produtos.find(
            (pr) => pr.id === item.produtoId && belongsToTenant(pr.empresaId, pedido.empresaId || empId)
          );
          if (prod) {
            registrarMovimentacaoEstoque({
              produtoId: prod.id,
              tipoMovimentacao: 'RETORNO_ROTA',
              deltaCheio: item.quantidade,
              deltaVazio: 0,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: entDev?.id || syncItem.entregadorId,
              entregadorNome: entDev?.nome || 'Entregador',
              usuarioResponsavel: entDev?.nome || 'Entregador (Offline)',
              motivo: `Devolução offline (${pedido.codigo}): ${syncItem.payload?.motivoDevolucao || 'Sem motivo'}`,
            });
          }
        });

        pedido.status = 'DEVOLVIDO_CORRECAO';
        pedido.devolvidoParaCorrecao = true;
        pedido.motivoDevolucao = syncItem.payload?.motivoDevolucao || 'Devolvido offline pelo entregador';
        pedido.observacaoDevolucao = syncItem.payload?.observacaoDevolucao;
        pedido.devolvidoEm = syncItem.timestampOffline;
        pedido.sincronizado = true;
        pedido.versao += 1;
        const notaDev = `\n[DEVOLVIDO OFFLINE]: ${pedido.motivoDevolucao}${pedido.observacaoDevolucao ? ` — ${pedido.observacaoDevolucao}` : ''}`;
        pedido.observacoes = (pedido.observacoes || '') + notaDev;

        sincronizarContagemEntregadores([pedido.entregadorId, syncItem.entregadorId]);

        try {
          const supabase = getSupabase();
          if (supabase) {
            supabase
              .from('pedidos')
              .update({
                status: pedido.status,
                versao: pedido.versao,
                observacoes: pedido.observacoes,
              })
              .eq('id', pedido.id)
              .then();
          }
        } catch {}

        syncAuditLog.push({
          id: syncItem.id,
          idempotencyKey: syncItem.idempotencyKey,
          entregadorId: syncItem.entregadorId,
          pedidoId: syncItem.pedidoId,
          timestampOffline: syncItem.timestampOffline,
          timestampServidor: new Date().toISOString(),
        });

        processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
        continue;
      }

      if (pedido.status !== 'EM_ROTA') {
        processados.push({
          id: syncItem.id,
          pedidoId: syncItem.pedidoId,
          status: 'ERRO',
          erro: `Somente pedidos EM_ROTA podem receber baixa (status atual: ${pedido.status})`,
        });
        continue;
      }

      // Executa a baixa com dinâmica de vasilhames, itens parciais e GPS
      executarBaixaInterna(pedido, syncItem.payload, syncItem.timestampOffline, true);

      // Registrar no log de auditoria
      syncAuditLog.push({
        id: syncItem.id,
        idempotencyKey: syncItem.idempotencyKey,
        entregadorId: syncItem.entregadorId,
        pedidoId: syncItem.pedidoId,
        timestampOffline: syncItem.timestampOffline,
        timestampServidor: new Date().toISOString(),
      });

      processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
    }

    res.json({
      sucesso: true,
      timestampServidor: new Date().toISOString(),
      processados,
    });
  });

  // 10.1 BAIXA DIRETA DE PEDIDO (Via Hub / Kanban Desktop ou Web)
  app.post('/api/pedidos/:id/baixa', async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    if (pedido.status !== 'EM_ROTA') {
      return res.status(400).json({
        error: `Somente pedidos EM_ROTA podem receber baixa. Status atual: ${pedido.status}.`,
      });
    }

    const payload = req.body;
    const agoraIso = new Date().toISOString();

    aplicarAjusteItensEGpsNaBaixa(pedido, payload);

    pedido.status = 'ENTREGUE';
    if (payload.formaPagamentoRealizada) pedido.formaPagamentoRealizada = payload.formaPagamentoRealizada;
    if (payload.pagamentosRealizados && payload.pagamentosRealizados.length > 0) {
      pedido.pagamentosRealizados = payload.pagamentosRealizados;
    }
    if (payload.valorRecebido !== undefined) pedido.valorRecebido = Number(payload.valorRecebido);
    pedido.entregueEm = agoraIso;
    pedido.sincronizado = true;
    pedido.versao += 1;
    aplicarCashbackNoPedido(pedido);

    if (payload.observacaoEntrega) {
      pedido.observacoes = (pedido.observacoes ? `${pedido.observacoes} | ` : '') + payload.observacaoEntrega;
    }

    // Se houve pagamento A_PRAZO_FIADO, registra débito imediato no saldo devedor do cliente
    const pagamentosProcessados =
      pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
        ? pedido.pagamentosRealizados
        : [{ forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista, valor: Number(pedido.total) || 0 }];

    const valorFiado = pagamentosProcessados
      .filter((pg) => pg.forma === 'A_PRAZO_FIADO')
      .reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0);

    const pedidoEmpId = pedido.empresaId || empId || 'emp1';
    if (valorFiado > 0 && pedido.clienteId) {
      const cliAlvo = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedidoEmpId));
      if (cliAlvo) {
        cliAlvo.saldoDevedor = (cliAlvo.saldoDevedor || 0) + valorFiado;
        try {
          const supabase = getSupabase();
          if (supabase) {
            supabase.from('clientes').update({ saldo_devedor: cliAlvo.saldoDevedor }).eq('id', cliAlvo.id).then();
          }
        } catch (e) {}
      }
    }

    // Atualiza contagem de pedidos ativos em trânsito do entregador
    if (pedido.entregadorId) {
      const entObj = entregadores.find((e) => e.id === pedido.entregadorId && belongsToTenant(e.empresaId, pedidoEmpId));
      if (entObj) {
        entObj.pedidosAtivosCount = pedidos.filter(
          (p) => p.entregadorId === entObj.id && p.status === 'EM_ROTA'
        ).length;
      }
    }

    // Processa cascos
    if (payload.cascosDetalhados && Array.isArray(payload.cascosDetalhados) && payload.cascosDetalhados.length > 0) {
      pedido.cascosRecolhidos = payload.cascosDetalhados;
      pedido.totalCascosRecolhidos = payload.cascosDetalhados.reduce(
        (acc: number, c: CascoItemRecolhimento) => acc + (Number(c.quantidadeRecolhida) || 0),
        0
      );
      pedido.totalCascosPendentes = payload.cascosDetalhados.reduce(
        (acc: number, c: CascoItemRecolhimento) => acc + (Number(c.quantidadePendente) || 0),
        0
      );
      pedido.valeCascoGerado = (pedido.totalCascosPendentes || 0) > 0;

      pedido.itens.forEach((it) => {
        const match = payload.cascosDetalhados.find(
          (c: CascoItemRecolhimento) => c.itemId === it.id || c.produtoId === it.produtoId
        );
        if (match) {
          it.vasilhamesRecolhidosReais = Number(match.quantidadeRecolhida) || 0;
          it.vasilhamesPendentes = Number(match.quantidadePendente) || 0;
        }
      });

      payload.cascosDetalhados.forEach((c: CascoItemRecolhimento) => {
        const qtdRecolhida = Number(c.quantidadeRecolhida) || 0;
        const qtdPendente = Number(c.quantidadePendente) || 0;

        if (qtdRecolhida > 0) {
          const prodAlvo = produtos.find(
            (pr) =>
              belongsToTenant(pr.empresaId, pedidoEmpId) &&
              (pr.id === c.produtoId || (c.tipoVasilhame !== 'NENHUM' && pr.tipoVasilhame === c.tipoVasilhame))
          );
          if (prodAlvo) {
            registrarMovimentacaoEstoque({
              produtoId: prodAlvo.id,
              tipoMovimentacao: 'RETORNO_ROTA',
              deltaCheio: 0,
              deltaVazio: qtdRecolhida,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: pedido.entregadorId,
              entregadorNome: pedido.entregadorNome,
              motivo: `Recolhimento de ${qtdRecolhida}x ${c.nomeCasco} no pedido ${pedido.codigo} (Estado: ${c.estadoCasco || 'PERFEITO'})`,
            });
          }
        }

        if (qtdPendente > 0 && pedido.cliente) {
          if (!pedido.cliente.vasilhamesPendentes) {
            pedido.cliente.vasilhamesPendentes = { P13: 0, P20L: 0 };
          }
          if (c.tipoVasilhame === 'P13' || c.nomeCasco.toUpperCase().includes('P13') || c.nomeCasco.toUpperCase().includes('13KG')) {
            pedido.cliente.vasilhamesPendentes.P13 = (pedido.cliente.vasilhamesPendentes.P13 || 0) + qtdPendente;
          } else if (c.tipoVasilhame === 'P20L' || c.nomeCasco.toUpperCase().includes('20L') || c.nomeCasco.toUpperCase().includes('GALÃO')) {
            pedido.cliente.vasilhamesPendentes.P20L = (pedido.cliente.vasilhamesPendentes.P20L || 0) + qtdPendente;
          }

          const cliNaMemoria = clientes.find((cli) => cli.id === pedido.clienteId && belongsToTenant(cli.empresaId, pedidoEmpId));
          if (cliNaMemoria) {
            cliNaMemoria.vasilhamesPendentes = { ...pedido.cliente.vasilhamesPendentes };
            persistirFinanceiroCliente(cliNaMemoria);
          }
        }
      });
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        const promises: Promise<any>[] = [
          supabase.from('pedidos').update({
            status: pedido.status,
            entregue_em: pedido.entregueEm,
            sincronizado: true,
            versao: pedido.versao,
            observacoes: pedido.observacoes,
            forma_pagamento_realizada: pedido.formaPagamentoRealizada,
            pagamentos_realizados: pedido.pagamentosRealizados || [],
            valor_recebido: pedido.valorRecebido,
          }).eq('id', pedido.id)
        ];

        if (pedido.cliente && pedido.cliente.vasilhamesPendentes) {
          promises.push(
            supabase.from('clientes').update({
              vasilhames_pendentes: pedido.cliente.vasilhamesPendentes,
            }).eq('id', pedido.cliente.id)
          );
        }

        await Promise.allSettled(promises);
      }
    } catch(e: any) {
      console.warn('[Supabase Baixa] Erro:', e?.message || e);
    }

    res.json({
      sucesso: true,
      mensagem: `Baixa do pedido ${pedido.codigo} concluída com sucesso!`,
      pedido,
    });
  });

  // 10.1.1 ESTORNAR BAIXA DE PEDIDO (Reabrir para EM_ROTA caso haja correção necessária)
  app.post('/api/pedidos/:id/estornar-baixa', async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    if (pedido.status !== 'ENTREGUE') {
      return res.status(400).json({ error: 'Apenas pedidos com status ENTREGUE podem ter a baixa estornada.' });
    }

    // Se houve débito em fiado, estorna da conta do cliente
    const pagamentos =
      pedido.pagamentosRealizados && pedido.pagamentosRealizados.length > 0
        ? pedido.pagamentosRealizados
        : [{ forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista, valor: pedido.valorRecebido || pedido.total }];

    const valorFiado = pagamentos
      .filter((pg) => pg.forma === 'A_PRAZO_FIADO')
      .reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0);

    const estEmpId = pedido.empresaId || empId || 'emp1';
    const cliAlvo = pedido.clienteId
      ? clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, estEmpId))
      : undefined;

    if (cliAlvo) {
      if (valorFiado > 0) {
        cliAlvo.saldoDevedor = Math.max(0, Number(((cliAlvo.saldoDevedor || 0) - valorFiado).toFixed(2)));
      }
      if (pedido.valeCascoGerado && cliAlvo.vasilhamesPendentes) {
        pedido.itens.forEach((it) => {
          const pend = Number(it.vasilhamesPendentes || 0);
          if (pend > 0) {
            if (it.tipoVasilhame === 'P13') {
              cliAlvo.vasilhamesPendentes.P13 = Math.max(0, (cliAlvo.vasilhamesPendentes.P13 || 0) - pend);
            } else if (it.tipoVasilhame === 'P20L') {
              cliAlvo.vasilhamesPendentes.P20L = Math.max(0, (cliAlvo.vasilhamesPendentes.P20L || 0) - pend);
            } else if (it.tipoVasilhame === 'P45') {
              cliAlvo.vasilhamesPendentes.P45 = Math.max(0, (cliAlvo.vasilhamesPendentes.P45 || 0) - pend);
            }
          }
        });
        cliAlvo.vasilhamesComCliente = { ...cliAlvo.vasilhamesPendentes };
      }
      if (pedido.cliente) {
        pedido.cliente.saldoDevedor = cliAlvo.saldoDevedor;
        pedido.cliente.vasilhamesPendentes = { ...cliAlvo.vasilhamesPendentes };
        pedido.cliente.vasilhamesComCliente = { ...cliAlvo.vasilhamesPendentes };
      }
      persistirFinanceiroCliente(cliAlvo);
    }

    // Reverte entrada de cascos vazios registrada na baixa estornada
    pedido.itens.forEach((it) => {
      const qtdRecolhida = Number(it.vasilhamesRecolhidosReais || 0);
      if (qtdRecolhida > 0) {
        registrarMovimentacaoEstoque({
          produtoId: it.produtoId,
          tipoMovimentacao: 'AJUSTE_MANUAL',
          deltaCheio: 0,
          deltaVazio: -qtdRecolhida,
          pedidoId: pedido.id,
          pedidoCodigo: pedido.codigo,
          entregadorId: pedido.entregadorId,
          entregadorNome: pedido.entregadorNome,
          usuarioResponsavel: (req as any).user?.nome || 'Estorno',
          motivo: `Estorno de ${qtdRecolhida}x casco(s) vazio(s) do pedido ${pedido.codigo}`,
        });
      }
      it.vasilhamesRecolhidosReais = 0;
      it.vasilhamesPendentes = 0;
    });

    pedido.status = 'EM_ROTA';
    pedido.entregueEm = undefined;
    pedido.formaPagamentoRealizada = undefined;
    pedido.pagamentosRealizados = undefined;
    pedido.valorRecebido = undefined;
    pedido.cascosRecolhidos = undefined;
    pedido.totalCascosRecolhidos = 0;
    pedido.totalCascosPendentes = 0;
    pedido.valeCascoGerado = false;
    pedido.versao += 1;
    pedido.observacoes = (pedido.observacoes ? `${pedido.observacoes} | ` : '') + `[BAIXA ESTORNADA EM ${new Date().toLocaleTimeString()}]: Reaberto para conferência em rota.`;

    if (pedido.entregadorId) {
      const entObj = entregadores.find((e) => e.id === pedido.entregadorId);
      if (entObj) {
        entObj.pedidosAtivosCount = pedidos.filter(
          (p) => p.entregadorId === entObj.id && p.status === 'EM_ROTA'
        ).length;
      }
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          status: 'EM_ROTA',
          entregue_em: null,
          forma_pagamento_realizada: null,
          pagamentos_realizados: null,
          valor_recebido: null,
          versao: pedido.versao,
          observacoes: pedido.observacoes,
        }).eq('id', pedido.id);
      }
    } catch (e: any) {
      console.warn('[Supabase Estornar Baixa] Erro:', e?.message || e);
    }

    res.json({ sucesso: true, mensagem: `Baixa do pedido ${pedido.codigo} estornada com sucesso! O pedido voltou para Em Rota.`, pedido });
  });

  // 10.2 CONSULTAR CLIENTES COM VALES-CASCO PENDENTES
  app.get('/api/vasilhames/pendencias-clientes', requireModule('vasilhames'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const cliLista = empId ? clientes.filter((c) => (c.empresaId || 'emp1') === empId) : clientes;

    const pendentes: Array<{
      clienteId: string;
      clienteNome: string;
      telefone: string;
      endereco: string;
      tipoVasilhame: 'P13' | 'P20L';
      quantidadePendente: number;
      pedidosAfetados: string[];
      dataUltimaOcorrencia: string;
    }> = [];

    cliLista.forEach((c) => {
      const p13Pend = Number(c.vasilhamesPendentes?.P13 || 0);
      const p20Pend = Number(c.vasilhamesPendentes?.P20L || 0);
      if (p13Pend <= 0 && p20Pend <= 0) return;

      const pedidosComVale = pedidos.filter(
        (p) => p.clienteId === c.id && p.valeCascoGerado && (!empId || (p.empresaId || 'emp1') === empId)
      );
      const codigosPedidos = pedidosComVale.map((p) => p.codigo);
      const dataUltima =
        pedidosComVale[0]?.entregueEm || pedidosComVale[0]?.criadoEm || new Date().toISOString();
      const enderecoFmt = `${c.endereco}${c.numero ? `, ${c.numero}` : ''}${c.bairroNome ? ` (${c.bairroNome})` : ''}`;

      if (p13Pend > 0) {
        pendentes.push({
          clienteId: c.id,
          clienteNome: c.nome,
          telefone: c.telefone,
          endereco: enderecoFmt,
          tipoVasilhame: 'P13',
          quantidadePendente: p13Pend,
          pedidosAfetados: codigosPedidos,
          dataUltimaOcorrencia: dataUltima,
        });
      }

      if (p20Pend > 0) {
        pendentes.push({
          clienteId: c.id,
          clienteNome: c.nome,
          telefone: c.telefone,
          endereco: enderecoFmt,
          tipoVasilhame: 'P20L',
          quantidadePendente: p20Pend,
          pedidosAfetados: codigosPedidos,
          dataUltimaOcorrencia: dataUltima,
        });
      }
    });

    res.json(pendentes);
  });

  // 10.3 LIQUIDAR / DEVOLVER VALE-CASCO DE CLIENTE NA BASE
  app.post('/api/vasilhames/liquidar-pendencia-cliente', requireModule('vasilhames'), requirePermission('ajustarEstoque', 'acessarCadastros'), (req, res) => {
    const {
      clienteId,
      tipoVasilhame,
      quantidadeDevolvida,
      quantidade,
      motivo,
      observacao,
      usuarioResponsavel,
    } = req.body;
    const empId = getTargetEmpresaId(req);
    const cli = clientes.find((c) => c.id === clienteId && (!empId || (c.empresaId || 'emp1') === empId));
    if (!cli) return res.status(404).json({ error: 'Cliente não encontrado' });

    const qtd = Number(quantidadeDevolvida ?? quantidade) || 1;
    const obsTexto = motivo || observacao || 'Devolução física de casco na base';
    const responsavel = usuarioResponsavel || (req as any).user?.nome || 'Operador de Base';
    const cliEmpId = cli.empresaId || empId || 'emp1';

    if (tipoVasilhame === 'P13') {
      cli.vasilhamesPendentes.P13 = Math.max(0, (cli.vasilhamesPendentes.P13 || 0) - qtd);
      const prodP13 = produtos.find((p) => p.tipoVasilhame === 'P13' && (p.empresaId || 'emp1') === cliEmpId) || produtos.find((p) => p.tipoVasilhame === 'P13');
      if (prodP13) {
        registrarMovimentacaoEstoque({
          produtoId: prodP13.id,
          tipoMovimentacao: 'ENTRADA',
          deltaCheio: 0,
          deltaVazio: qtd,
          usuarioResponsavel: responsavel,
          motivo: `Devolução de vale-casco P13 na base pelo cliente ${cli.nome} (${obsTexto})`,
        });
      }
    } else if (tipoVasilhame === 'P20L') {
      cli.vasilhamesPendentes.P20L = Math.max(0, (cli.vasilhamesPendentes.P20L || 0) - qtd);
      const prodP20 = produtos.find((p) => p.tipoVasilhame === 'P20L' && (p.empresaId || 'emp1') === cliEmpId) || produtos.find((p) => p.tipoVasilhame === 'P20L');
      if (prodP20) {
        registrarMovimentacaoEstoque({
          produtoId: prodP20.id,
          tipoMovimentacao: 'ENTRADA',
          deltaCheio: 0,
          deltaVazio: qtd,
          usuarioResponsavel: responsavel,
          motivo: `Devolução de vale-casco 20L na base pelo cliente ${cli.nome} (${obsTexto})`,
        });
      }
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        supabase.from('clientes').update({
          vasilhames_pendentes: cli.vasilhamesPendentes,
        }).eq('id', cli.id).then();
      }
    } catch(e) {}

    res.json({ sucesso: true, mensagem: `Devolução de ${qtd}x vasilhame ${tipoVasilhame} registrada com sucesso!`, cliente: cli });
  });

  // 11. Fechamento e Acerto de Caixa do Entregador
  app.post('/api/acerto/fechamento', requireModule('acerto_financeiro'), requirePermission('realizarAcertoCaixa'), async (req, res) => {
    const {
      entregadorId,
      pedidosIds = [],
      totalDinheiroInformado,
      observacoes,
      cascosP13Recolhidos,
      cascosP20LRecolhidos,
      cascosP45Recolhidos,
      justificativaDivergencia,
      acertoParcial,
      encerrarTurno,
      kmFinal,
      forcarFechamentoComEmRota,
    } = req.body;
    const empId = getTargetEmpresaId(req);
    const idsPedidos: string[] = Array.isArray(pedidosIds) ? pedidosIds : [];

    await Promise.all([getFreshPedidos(), getFreshTurnos(), getFreshEntregadores(), getFreshVeiculos()]);

    const entregador = entregadores.find((e) => e.id === entregadorId && (!empId || (e.empresaId || 'emp1') === empId));
    if (!entregador) return res.status(404).json({ error: 'Entregador não encontrado' });

    const deveEncerrarTurno = Boolean(encerrarTurno) && !acertoParcial;
    if (idsPedidos.length === 0 && !deveEncerrarTurno) {
      return res.status(400).json({ error: 'Selecione pedidos para acerto/sangria ou marque o encerramento do turno.' });
    }

    const pedidosFechamento = pedidos.filter(
      (p) =>
        idsPedidos.includes(p.id) &&
        (!empId || (p.empresaId || 'emp1') === empId) &&
        p.status === 'ENTREGUE'
    );

    if (idsPedidos.length > 0 && pedidosFechamento.length === 0) {
      return res.status(400).json({
        error: 'Nenhum dos pedidos informados está com status ENTREGUE aguardando acerto.',
      });
    }

    let totalDinheiroEsperado = 0;
    let totalPix = 0;
    let totalCartao = 0;
    let totalCartaoDebito = 0;
    let totalCartaoCredito = 0;
    let totalFiado = 0;
    let cascosP13Calculados = 0;
    let cascosP20LCalculados = 0;

    pedidosFechamento.forEach((p) => {
      p.status = 'CONCLUIDO';
      p.concluidoEm = new Date().toISOString();

      const totais = extrairTotaisPagamentoPedido(p);
      totalDinheiroEsperado += totais.dinheiro;
      totalPix += totais.pix;
      totalCartao += totais.cartao;
      totalFiado += totais.fiado;

      const pagamentos: PagamentoItem[] =
        p.pagamentosRealizados && p.pagamentosRealizados.length > 0
          ? p.pagamentosRealizados
          : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
            ? p.pagamentosPrevistos
            : [
                {
                  forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO',
                  valor: Number(p.total) || 0,
                },
              ];
      pagamentos.forEach((pg) => {
        if (pg.forma === 'CARTAO_DEBITO') totalCartaoDebito += Number(pg.valor) || 0;
        else if (pg.forma === 'CARTAO_CREDITO') totalCartaoCredito += Number(pg.valor) || 0;
      });

      p.itens.forEach((it) => {
        if (it.tipoVasilhame === 'P13') {
          cascosP13Calculados += it.vasilhamesRecolhidosReais || 0;
        } else if (it.tipoVasilhame === 'P20L') {
          cascosP20LCalculados += it.vasilhamesRecolhidosReais || 0;
        }
      });
    });

    // Ajuste de cascos físicos na base apenas via registrarMovimentacaoEstoque (sem dupla contagem) e com match por produtoId
    const p13ItemId = pedidosFechamento
      .flatMap((p) => p.itens)
      .find((it) => it.tipoVasilhame === 'P13')?.produtoId;
    const p13Prod =
      (p13ItemId && produtos.find((pr) => pr.id === p13ItemId && (!empId || (pr.empresaId || 'emp1') === empId))) ||
      produtos.find((pr) => pr.tipoVasilhame === 'P13' && (!empId || (pr.empresaId || 'emp1') === empId));
    const p13Informado = cascosP13Recolhidos !== undefined && cascosP13Recolhidos !== null ? Number(cascosP13Recolhidos) : cascosP13Calculados;
    const diffP13 = p13Informado - cascosP13Calculados;
    if (p13Prod && diffP13 !== 0) {
      registrarMovimentacaoEstoque({
        produtoId: p13Prod.id,
        tipoMovimentacao: 'AJUSTE_MANUAL',
        deltaCheio: 0,
        deltaVazio: diffP13,
        motivo: `Ajuste de conferência física no fechamento de caixa (${diffP13 > 0 ? '+' : ''}${diffP13} P13)`,
        usuarioResponsavel: (req as any).user?.nome || 'Conferência de Caixa',
      });
    }

    const p20ItemId = pedidosFechamento
      .flatMap((p) => p.itens)
      .find((it) => it.tipoVasilhame === 'P20L')?.produtoId;
    const p20Prod =
      (p20ItemId && produtos.find((pr) => pr.id === p20ItemId && (!empId || (pr.empresaId || 'emp1') === empId))) ||
      produtos.find((pr) => pr.tipoVasilhame === 'P20L' && (!empId || (pr.empresaId || 'emp1') === empId));
    const p20Informado = cascosP20LRecolhidos !== undefined && cascosP20LRecolhidos !== null ? Number(cascosP20LRecolhidos) : cascosP20LCalculados;
    const diffP20 = p20Informado - cascosP20LCalculados;
    if (p20Prod && diffP20 !== 0) {
      registrarMovimentacaoEstoque({
        produtoId: p20Prod.id,
        tipoMovimentacao: 'AJUSTE_MANUAL',
        deltaCheio: 0,
        deltaVazio: diffP20,
        motivo: `Ajuste de conferência física no fechamento de caixa (${diffP20 > 0 ? '+' : ''}${diffP20} P20L)`,
        usuarioResponsavel: (req as any).user?.nome || 'Conferência de Caixa',
      });
    }

    const turnoAtivo = turnos.find(
      (t) =>
        t.entregadorId === entregador.id &&
        t.status === 'EM_ANDAMENTO' &&
        (!empId || (t.empresaId || 'emp1') === empId)
    );

    if (deveEncerrarTurno && !turnoAtivo) {
      return res.status(400).json({ error: 'Não há turno aberto para encerrar neste acerto.' });
    }

    if (deveEncerrarTurno && turnoAtivo) {
      const empTurno = empresas.find((e) => e.id === (turnoAtivo.empresaId || empId || 'emp1'));
      const permiteForcarEmRota =
        empTurno?.configuracoes?.fechamentoTurnoComEmRota === 'PERMITIR_COM_CONFIRMACAO' &&
        Boolean(forcarFechamentoComEmRota);
      const pedidosEmRotaTurno = pedidos.filter(
        (p) =>
          (!empId || (p.empresaId || 'emp1') === empId) &&
          p.entregadorId === turnoAtivo.entregadorId &&
          p.status === 'EM_ROTA'
      );
      if (pedidosEmRotaTurno.length > 0 && !permiteForcarEmRota) {
        const codigos = pedidosEmRotaTurno.slice(0, 3).map((p) => p.codigo).join(', ');
        return res.status(400).json({
          error: `Não é possível encerrar o turno: o entregador ainda possui ${pedidosEmRotaTurno.length} pedido(s) EM ROTA (${codigos}). Dê baixa ou devolva ao Kanban antes de fechar.`,
        });
      }
    }

    const dinheiroLote = Number(totalDinheiroEsperado.toFixed(2));
    const trocoJaPrestadoNoTurno = Boolean(turnoAtivo && (turnoAtivo as any).trocoInicialPrestado);
    const trocoInicialTurno =
      turnoAtivo && !acertoParcial && !trocoJaPrestadoNoTurno
        ? Number(turnoAtivo.trocoInicial || 0)
        : 0;
    if (turnoAtivo && trocoInicialTurno > 0) {
      (turnoAtivo as any).trocoInicialPrestado = true;
    }
    const totalDinheiroEsperadoComTroco = Number((dinheiroLote + trocoInicialTurno).toFixed(2));
    const diferenca = Number(((Number(totalDinheiroInformado) || 0) - totalDinheiroEsperadoComTroco).toFixed(2));

    // Sangria: acumula dinheiro já recolhido para o fechamento não recontabilizar
    if (turnoAtivo && acertoParcial && dinheiroLote > 0) {
      turnoAtivo.totalDinheiroSangrado = Number(
        (Number(turnoAtivo.totalDinheiroSangrado || 0) + dinheiroLote).toFixed(2)
      );
      const notaSangria = `[SANGRIA ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}] R$ ${dinheiroLote.toFixed(2)} (${pedidosFechamento.length} pedido(s))`;
      turnoAtivo.observacoes = turnoAtivo.observacoes
        ? `${turnoAtivo.observacoes} | ${notaSangria}`
        : notaSangria;
    }

    // Atualiza status e contagem ativa real do entregador (suporta Sangria Parcial com pedidos EM_ROTA)
    entregador.pedidosAtivosCount = pedidos.filter(
      (p) => (!empId || (p.empresaId || 'emp1') === empId) && p.entregadorId === entregador.id && p.status === 'EM_ROTA'
    ).length;
    if (entregador.status !== 'FOLGA') {
      entregador.status = entregador.pedidosAtivosCount > 0 ? 'EM_ROTA' : 'DISPONIVEL';
    }
    entregador.totalEntregasHoje += pedidosFechamento.length;

    const obsFechamento = acertoParcial
      ? `${observacoes ? `${observacoes} | ` : ''}Sangria parcial (turno permanece aberto)`
      : observacoes;

    const fechamento: FechamentoCaixaEntregador = {
      id: `fech_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      empresaId: empId || entregador.empresaId || 'emp1',
      entregadorId: entregador.id,
      entregadorNome: entregador.nome,
      data: new Date().toISOString(),
      pedidosIds: pedidosFechamento.map((p) => p.id),
      totalDinheiroEsperado: totalDinheiroEsperadoComTroco,
      totalDinheiroInformado: Number(totalDinheiroInformado) || 0,
      totalPix,
      totalCartao,
      totalCartaoDebito,
      totalCartaoCredito,
      totalFiado,
      diferenca,
      cascosP13Recolhidos: p13Informado,
      cascosP20LRecolhidos: p20Informado,
      cascosP45Recolhidos: Number(cascosP45Recolhidos) || 0,
      cascosP13Pendentes: 0,
      cascosP20LPendentes: 0,
      cascosP45Pendentes: 0,
      status: 'CONCLUIDO',
      observacoes: obsFechamento,
      justificativaDivergencia,
    };

    fechamentos.push(fechamento);

    let turnoFechado: TurnoEntregador | null = null;
    if (turnoAtivo && deveEncerrarTurno) {
      const entRef = entregadores.find((e) => e.id === turnoAtivo.entregadorId);
      const vecRef = veiculos.find((v) => v.id === turnoAtivo.veiculoId);
      aplicarFechamentoNoTurno({
        turno: turnoAtivo,
        empId: empId || turnoAtivo.empresaId || 'emp1',
        kmFinal,
        totalDinheiroInformado: fechamento.totalDinheiroInformado,
        totalDinheiroEsperadoConferencia: fechamento.totalDinheiroEsperado,
        diferencaConferencia: fechamento.diferenca,
        cascosP13Recolhidos: p13Informado,
        cascosP20LRecolhidos: p20Informado,
        observacoes,
        fechamentoCaixaId: fechamento.id,
      });
      await persistirTurnoELiberarRecursos(turnoAtivo, entRef, vecRef);
      turnoFechado = turnoAtivo;
    } else if (turnoAtivo && acertoParcial) {
      try {
        const supabase = getSupabase();
        if (supabase) {
          await supabase.from('turnos_entregador').update(mapTurnoToDb(turnoAtivo)).eq('id', turnoAtivo.id);
        }
      } catch (e: any) {
        console.warn('[Supabase Sangria Turno] Erro:', e?.message || e);
      }
    }

    // Tenta persistir no Supabase
    try {
      const supabase = getSupabase();
      if (supabase) {
        const fechamentoDb = {
          id: fechamento.id,
          empresa_id: fechamento.empresaId,
          entregador_id: fechamento.entregadorId,
          entregador_nome: fechamento.entregadorNome,
          data_inicio: fechamento.data,
          data_fim: fechamento.data,
          pedidos_ids: fechamento.pedidosIds,
          total_entregas: fechamento.pedidosIds.length,
          total_dinheiro_esperado: fechamento.totalDinheiroEsperado,
          total_dinheiro_informado: fechamento.totalDinheiroInformado,
          total_pix: fechamento.totalPix,
          total_cartao: fechamento.totalCartao,
          total_cartao_debito: fechamento.totalCartaoDebito || 0,
          total_cartao_credito: fechamento.totalCartaoCredito || 0,
          total_fiado: fechamento.totalFiado || 0,
          diferenca_dinheiro: fechamento.diferenca,
          cascos_p13_recolhidos: fechamento.cascosP13Recolhidos,
          cascos_p20l_recolhidos: fechamento.cascosP20LRecolhidos,
          cascos_p45_recolhidos: fechamento.cascosP45Recolhidos || 0,
          cascos_p13_pendentes: 0,
          cascos_p20l_pendentes: 0,
          cascos_p45_pendentes: 0,
          status: fechamento.status,
          observacoes: fechamento.observacoes,
          justificativa_divergencia: fechamento.justificativaDivergencia || null,
          criado_em: fechamento.data,
        };
        await supabase.from('fechamentos_caixa').insert([fechamentoDb]);

        const fechamentoPromises: Promise<any>[] = [];

        for (const p of pedidosFechamento) {
          fechamentoPromises.push(
            supabase.from('pedidos').update({
              status: 'CONCLUIDO',
              concluido_em: p.concluidoEm,
            }).eq('id', p.id)
          );
        }

        fechamentoPromises.push(
          supabase.from('entregadores').update({
            status: entregador.status,
            pedidos_ativos_count: entregador.pedidosAtivosCount,
            total_entregas_hoje: entregador.totalEntregasHoje,
          }).eq('id', entregador.id)
        );

        if (p13Prod) {
          fechamentoPromises.push(
            supabase.from('produtos').update({ estoque_vazio: p13Prod.estoqueVazio }).eq('id', p13Prod.id)
          );
        }
        if (p20Prod) {
          fechamentoPromises.push(
            supabase.from('produtos').update({ estoque_vazio: p20Prod.estoqueVazio }).eq('id', p20Prod.id)
          );
        }
        if (turnoAtivo && trocoInicialTurno > 0) {
          fechamentoPromises.push(
            supabase.from('turnos_entregador').update({ troco_inicial_prestado: true }).eq('id', turnoAtivo.id)
          );
        }

        await Promise.allSettled(fechamentoPromises);
      }
    } catch (e: any) {
      console.warn('[Supabase Fechamento] Erro:', e?.message || e);
    }

    res.json({
      sucesso: true,
      fechamento,
      entregador,
      turno: turnoFechado,
      turnoAtualizado: turnoAtivo && !turnoFechado ? turnoAtivo : undefined,
    });
  });

  // Histórico de Fechamentos de Caixa Realizados
  app.get('/api/acerto/fechamentos', requireModule('acerto_financeiro'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const { entregadorId } = req.query as { entregadorId?: string };
    let lista = empId ? fechamentos.filter((f) => (f.empresaId || 'emp1') === empId) : [...fechamentos];
    if (entregadorId) {
      lista = lista.filter((f) => f.entregadorId === entregadorId);
    }
    res.json(lista);
  });

  app.get('/api/acerto/historico', requireModule('acerto_financeiro'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const lista = empId ? fechamentos.filter((f) => (f.empresaId || 'emp1') === empId) : fechamentos;
    res.json(lista);
  });

  // (Rotas de comodatos e cupons registradas em estoqueFinRoutes.ts e pdvCatalogoRoutes.ts)
  // 12. Balanço Geral de Vasilhames (Cheios, Vazios, Em Trânsito, Pendentes c/ Clientes)
  app.get('/api/vasilhames/balanco', requireModule('vasilhames'), (req, res) => {
    const empId = getTargetEmpresaId(req);
    const pedidosEmRota = pedidos.filter((p) => (!empId || (p.empresaId || 'emp1') === empId) && p.status === 'EM_ROTA');

    let transitoP13 = 0;
    let transitoP20L = 0;
    pedidosEmRota.forEach((p) => {
      p.itens.forEach((it) => {
        if (it.tipoVasilhame === 'P13') transitoP13 += it.quantidade;
        if (it.tipoVasilhame === 'P20L') transitoP20L += it.quantidade;
      });
    });

    let pendentesP13Clientes = 0;
    let pendentesP20LClientes = 0;
    const clientesEmpresa = empId ? clientes.filter((c) => (c.empresaId || 'emp1') === empId) : clientes;
    clientesEmpresa.forEach((c) => {
      pendentesP13Clientes += c.vasilhamesPendentes?.P13 || 0;
      pendentesP20LClientes += c.vasilhamesPendentes?.P20L || 0;
    });

    const p13Prod = produtos.find((p) => (!empId || (p.empresaId || 'emp1') === empId) && p.tipoVasilhame === 'P13');
    const p20Prod = produtos.find((p) => (!empId || (p.empresaId || 'emp1') === empId) && p.tipoVasilhame === 'P20L');

    res.json({
      p13: {
        tipo: 'P13 (Botijão de Gás 13kg)',
        baseCheios: p13Prod?.estoqueCheio || 0,
        baseVazios: p13Prod?.estoqueVazio || 0,
        emTransitoEntregadores: transitoP13,
        pendenteClientes: pendentesP13Clientes,
        totalPatrimonio:
          (p13Prod?.estoqueCheio || 0) +
          (p13Prod?.estoqueVazio || 0) +
          transitoP13 +
          pendentesP13Clientes,
      },
      p20l: {
        tipo: 'P20L (Galão de Água 20L)',
        baseCheios: p20Prod?.estoqueCheio || 0,
        baseVazios: p20Prod?.estoqueVazio || 0,
        emTransitoEntregadores: transitoP20L,
        pendenteClientes: pendentesP20LClientes,
        totalPatrimonio:
          (p20Prod?.estoqueCheio || 0) +
          (p20Prod?.estoqueVazio || 0) +
          transitoP20L +
          pendentesP20LClientes,
      },
    });
  });

  // 13. Download / Exibição do Script SQL (restrito ao Super Admin)
  app.get('/api/schema/sql', requireSuperAdmin, (req, res) => {
    res.type('text/plain').send(SQL_SCHEMA_POSTGRESQL + '\n\n' + SQL_TRIGGER_ESTOQUE);
  });

  // 14. Registro das Rotas Modulares (SaaS/Auth, PDV/Catálogo, Logística/Frota, Estoque/Financeiro)
  const serverRouteContext: ServerRouteContext = {
    getSupabase,
    ensureInitialSync,
    getState: () => ({
      empresas,
      bairros,
      produtos,
      clientes,
      entregadores,
      colaboradores,
      veiculos,
      turnos,
      usuarios,
      pedidos,
      fechamentos,
      solicitacoesUpgrade,
      billingEventos,
      recebimentosFiado,
      produtosEstruturas,
      ordensProducao,
      ordensProducaoInsumos,
      roles,
      userRoleAssignments,
      movimentacoesEstoque,
      historicoLocalizacoes,
      pushSubscriptions,
      pushNotificationsLog,
      caixasBalcao,
      comprasEstoque,
      contasPagar,
      cuponsDesconto,
      comodatosVasilhames,
      frotaAbastecimentos,
      frotaManutencoes,
      faturasSaas,
      pedidosEventos,
      auditLogs,
    }),
    getTargetEmpresaId,
    belongsToTenant,
    requireModule,
    requirePermission,
    requireSuperAdmin,
    gerarTokenJwt,
    verificarTokenJwt,
    hashSenha,
    verificarSenha,
    gerarProximoCodigoPedido,
    gerarProximoNumeroOp,
    gerarOpsAutomaticasParaPedido,
    registrarMovimentacaoEstoque,
    registrarEventoPedido,
    registrarAuditLog,
    dispararNotificacaoPush,
    getFreshEmpresas,
    getFreshProdutos,
    getFreshClientes,
    getFreshPedidos,
    getFreshUsuarios,
    getFreshEntregadores,
    getFreshTurnos,
    getFreshVeiculos,
    enrichUsuarioWithRoles,
    sincronizarEmpresaModulosSupabase,
    sanitizarUsuarioSaida: (u: Usuario) => sanitizeUsuario(u) as Usuario,
    syncSupabaseAuthUser,
  };

  registerSaasAuthSecurityRoutes(app, serverRouteContext);
  registerPdvCatalogoRoutes(app, serverRouteContext);
  registerLogisticaFrotaRoutes(app, serverRouteContext);
  registerEstoqueFinProducaoRoutes(app, serverRouteContext);
  registerEstoqueCompromissoRoutes(app, serverRouteContext);


  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled API Error:', err);
    if (err.type === 'entity.too.large' || err.status === 413) {
      return res.status(413).json({
        error: 'Payload Too Large',
        message: 'O corpo da requisição excede o limite permitido (1MB para rotas normais / 20MB para OCR).'
      });
    }
    const statusCode = err.status || 500;
    res.status(statusCode).json({
      error: 'Internal Server Error',
      message: process.env.NODE_ENV === 'production' ? 'Ocorreu um erro interno no servidor.' : err.message
    });
  });

  // Fallback 404 para rotas de API não encontradas (impede que o Vite retorne HTML em chamadas /api/*)
  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'Rota de API não encontrada', path: req.originalUrl });
  });

  // --------------------------------------------------------------------------
  // VITE & STATIC SPA MIDDLEWARE
  // --------------------------------------------------------------------------
  if (!process.env.VERCEL) {
    (async () => {
      if (process.env.NODE_ENV !== 'production') {
        const { createServer } = await import('v' + 'ite');
        const vite = await createServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      } else {
        const distPath = path.join(process.cwd(), 'dist');
        app.use(express.static(distPath));
        app.get('*', (req, res) => {
          res.sendFile(path.join(distPath, 'index.html'));
        });
      }
      // Sem host explícito: Node faz dual-stack (:: + IPv4) quando IPv6 existe.
      // Bind só em 0.0.0.0 quebrava browsers que resolvem localhost -> ::1
      // (ERR_CONNECTION_REFUSED na tela de login /api/*).
      app.listen(PORT, async () => {
        await syncFromSupabase();
        console.log(`🚀 Disk Entrega Server rodando em http://localhost:${PORT}`);
      });
    })();
  }
export default app;
