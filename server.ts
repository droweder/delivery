import 'dotenv/config';
import crypto from 'crypto';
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
import { gerarBrCodePix } from './src/lib/pixBrcode.js';
import { encontrarColaboradorDoEntregador } from './src/lib/vinculoRh.js';
import {
  BairroTaxa,
  CaixaBalcao,
  Cliente,
  Colaborador,
  Empresa,
  Entregador,
  FechamentoCaixaEntregador,
  FormaPagamento,
  ItemPedido,
  MovimentacaoCaixaBalcao,
  MovimentacaoEstoque,
  NotificacaoPush,
  PagamentoItem,
  Pedido,
  Produto,
  PushSubscriptionData,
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
  avaliarNovoFiado,
  calcularCashback,
  cargaDeItens,
  diasBloqueioFiado,
  diasDividaFiado,
  empresaPodeVender,
  excessoDeCapacidade,
  minutosAntecedenciaAgenda,
  normalizarPedidoRecorrente,
  pedidoDentroDaJanela,
  somarCarga,
  unificarSaldoCasco,
  valorFiadoDePagamentos,
} from './src/lib/operacaoRegras.js';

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
let caixasBalcao: CaixaBalcao[] = [];
let solicitacoesUpgrade: SolicitacaoUpgrade[] = [];
let billingEventos: BillingEvento[] = [];
let recebimentosFiado: Array<{
  id: string;
  empresaId: string;
  clienteId: string;
  clienteNome: string;
  valorAbatido: number;
  saldoAnterior: number;
  saldoAtual: number;
  formaPagamento: FormaPagamento;
  usuarioResponsavel: string;
  caixaBalcaoId?: string;
  criadoEm: string;
}> = [];
let produtosEstruturas: ItemEstruturaProduto[] = [];
let ordensProducao: OrdemProducao[] = [];
let ordensProducaoInsumos: InsumoOrdemProducao[] = [];
let roles: Role[] = [];
let userRoleAssignments: UserRoleAssignment[] = [];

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
    realizarAcertoCaixa: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    importarErp: true,
  },
  GERENTE: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    realizarAcertoCaixa: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: false,
    importarErp: true,
  },
  ATENDENTE_PDV: {
    emitirPedidos: true,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: true,
    devolverPedidos: false,
    realizarAcertoCaixa: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: true,
    gerenciarUsuarios: false,
    importarErp: false,
  },
  ENTREGADOR: {
    emitirPedidos: false,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: false,
    devolverPedidos: true,
    realizarAcertoCaixa: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    importarErp: false,
  },
  SUPER_ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    realizarAcertoCaixa: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    importarErp: true,
  },
};

// Helper para Registrar Movimentações de Estoque e Vasilhames (Atômico)
function registrarMovimentacaoEstoque(dados: {
  produtoId: string;
  tipoMovimentacao: TipoMovimentacaoEstoque;
  deltaCheio: number; // positivo aumenta, negativo reduz
  deltaVazio: number; // positivo aumenta, negativo reduz
  pedidoId?: string;
  pedidoCodigo?: string;
  entregadorId?: string;
  entregadorNome?: string;
  usuarioResponsavel?: string;
  motivo?: string;
}): MovimentacaoEstoque | null {
  const prod = produtos.find((p) => p.id === dados.produtoId);
  if (!prod) return null;

  const estoqueCheioAnterior = prod.estoqueCheio;
  const estoqueVazioAnterior = prod.estoqueVazio;

  prod.estoqueCheio = Math.max(0, prod.estoqueCheio + dados.deltaCheio);
  prod.estoqueAtual = prod.estoqueCheio;
  prod.estoqueVazio = Math.max(0, prod.estoqueVazio + dados.deltaVazio);

  const mov: MovimentacaoEstoque = {
    id: `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    empresaId: prod.empresaId || 'emp1',
    produtoId: prod.id,
    produtoNome: prod.nome,
    tipoVasilhame: prod.tipoVasilhame,
    tipoMovimentacao: dados.tipoMovimentacao,
    quantidadeCheio: Math.abs(dados.deltaCheio),
    quantidadeVazio: Math.abs(dados.deltaVazio),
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

  // Tenta sincronizar com Supabase se configurado
  try {
    const supabase = getSupabase();
    if (supabase) {
      const movDb = {
        id: mov.id,
        empresa_id: prod.empresaId || 'emp1',
        produto_id: prod.id,
        produto_nome: prod.nome,
        tipo_vasilhame: prod.tipoVasilhame,
        tipo_movimentacao: dados.tipoMovimentacao,
        quantidade: Math.abs(dados.deltaCheio) || Math.abs(dados.deltaVazio),
        quantidade_cheio: Math.abs(dados.deltaCheio),
        quantidade_vazio: Math.abs(dados.deltaVazio),
        estoque_anterior: estoqueCheioAnterior,
        estoque_atual: prod.estoqueCheio,
        estoque_cheio_anterior: estoqueCheioAnterior,
        estoque_cheio_atual: prod.estoqueCheio,
        estoque_vazio_anterior: estoqueVazioAnterior,
        estoque_vazio_atual: prod.estoqueVazio,
        pedido_id: dados.pedidoId,
        pedido_codigo: dados.pedidoCodigo,
        entregador_id: dados.entregadorId,
        entregador_nome: dados.entregadorNome,
        usuario_responsavel: dados.usuarioResponsavel || 'Sistema',
        motivo: dados.motivo,
        timestamp: mov.timestamp,
      };
      Promise.resolve(supabase.from('movimentacoes_estoque').insert([movDb])).catch(() => {});
      Promise.resolve(
        supabase
          .from('produtos')
          .update({
            estoque_cheio: prod.estoqueCheio,
            estoque_vazio: prod.estoqueVazio,
            estoque_atual: prod.estoqueCheio,
            atualizado_em: new Date().toISOString(),
          })
          .eq('id', prod.id)
      ).catch(() => {});
    }
  } catch (e) {}

  return mov;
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

function reverterEfeitosPedidoAoCancelar(
  pedido: Pedido,
  statusAnterior: StatusPedido,
  responsavel: string
) {
  if (
    statusAnterior !== 'EM_ROTA' &&
    statusAnterior !== 'ENTREGUE' &&
    statusAnterior !== 'CONCLUIDO'
  ) {
    return;
  }

  const jaBaixouEntrega = statusAnterior === 'ENTREGUE' || statusAnterior === 'CONCLUIDO';

  // 1. Estorna estoque cheio (e descontos de vazio recolhido caso já tivesse dado baixa)
  pedido.itens.forEach((it) => {
    const vaziosRecolhidos = jaBaixouEntrega ? Number(it.vasilhamesRecolhidosReais || 0) : 0;
    registrarMovimentacaoEstoque({
      produtoId: it.produtoId,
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
  });

  // 2. Se já tinha concluído/entregue, estorna Fiado e Vale-Casco lançados no cliente
  if (jaBaixouEntrega) {
    const cli = clientes.find((c) => c.id === pedido.clienteId);
    if (cli) {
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
      }

      if (pedido.valeCascoGerado && cli.vasilhamesPendentes) {
        pedido.itens.forEach((it) => {
          const pend = Number(it.vasilhamesPendentes || 0);
          if (pend > 0) {
            if (it.tipoVasilhame === 'P13') {
              cli.vasilhamesPendentes.P13 = Math.max(0, (cli.vasilhamesPendentes.P13 || 0) - pend);
            } else if (it.tipoVasilhame === 'P20L') {
              cli.vasilhamesPendentes.P20L = Math.max(0, (cli.vasilhamesPendentes.P20L || 0) - pend);
            } else if (it.tipoVasilhame === 'P45') {
              cli.vasilhamesPendentes.P45 = Math.max(0, (cli.vasilhamesPendentes.P45 || 0) - pend);
            }
          }
        });
        cli.vasilhamesComCliente = { ...cli.vasilhamesPendentes };
      }

      if (pedido.cliente) {
        pedido.cliente.saldoDevedor = cli.saldoDevedor;
        pedido.cliente.vasilhamesPendentes = { ...cli.vasilhamesPendentes };
        pedido.cliente.vasilhamesComCliente = { ...cli.vasilhamesPendentes };
      }

      persistirFinanceiroCliente(cli);
    }
  }
}

function aplicarAjusteItensEGpsNaBaixa(pedido: Pedido, payload: any) {
  if (!payload) return;

  if (Array.isArray(payload.itensEntregues) && payload.itensEntregues.length > 0) {
    const itensOriginais = [...pedido.itens];
    const novosItens: ItemPedido[] = [];

    itensOriginais.forEach((orig) => {
      const match = payload.itensEntregues.find(
        (it: any) => (it.id && it.id === orig.id) || it.produtoId === orig.produtoId
      );
      const qtdEntregue = match ? Math.max(0, Number(match.quantidade) || 0) : 0;

      if (qtdEntregue < orig.quantidade) {
        const diffRetorno = orig.quantidade - qtdEntregue;
        registrarMovimentacaoEstoque({
          produtoId: orig.produtoId,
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
        registrarMovimentacaoEstoque({
          produtoId: orig.produtoId,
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
    });

    if (novosItens.length > 0) {
      pedido.itens = novosItens;
      pedido.subtotal = Number(
        novosItens.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0).toFixed(2)
      );
      pedido.total = Number(
        Math.max(0, pedido.subtotal + (pedido.taxaEntrega || 0) - (pedido.desconto || 0)).toFixed(2)
      );
      const notaParcial = `[ENTREGA PARCIAL NA PORTA: ${novosItens
        .map((it) => `${it.quantidade}x ${it.nomeProduto}`)
        .join(', ')}]`;
      pedido.observacoes = (pedido.observacoes ? `${pedido.observacoes} | ` : '') + notaParcial;
    }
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
    const cli = clientes.find((c) => c.id === pedido.clienteId);
    if (cli) {
      cli.lat = payload.latConfirmacao;
      cli.lng = payload.lngConfirmacao;
      const supabase = getSupabase();
      if (supabase) {
        Promise.resolve(
          supabase
            .from('clientes')
            .update({ lat: cli.lat, lng: cli.lng })
            .eq('id', cli.id)
        ).catch(() => {});
      }
    }
  }
}


// Supabase Lazy Client
let supabaseClient: any = null;

// --------------------------------------------------------------------------
// JWT AUTH & MULTI-TENANT ISOLATION UTILITIES
// --------------------------------------------------------------------------
const JWT_SECRET = (() => {
  const envSecret = process.env.JWT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (envSecret && envSecret.trim()) return envSecret.trim();
  console.warn('[Security] JWT_SECRET não definido — usando segredo efêmero em memória para esta instância.');
  return crypto.randomBytes(32).toString('hex');
})();

export interface JwtTokenPayload {
  userId: string;
  empresaId?: string;
  perfil: string;
  login: string;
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
      normalizedPath === '/health' ||
      normalizedPath === '/push/vapid-public-key' ||
      normalizedPath === '/billing/webhook' ||
      normalizedPath.startsWith('/public/rastreio/');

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
    if (!payload) {
      return res.status(401).json({ error: 'Token de autenticação inválido ou expirado.' });
    }

    let user = usuarios.find((u) => u.id === payload.userId && u.ativo);
    if (!user) {
      await getFreshUsuarios();
      user = usuarios.find((u) => u.id === payload.userId && u.ativo);
    }
    if (!user && payload.userId === 'super_admin_master') {
      user = usuarios.find(
        (u) =>
          u.perfil === 'SUPER_ADMIN' &&
          u.ativo &&
          (!payload.login || u.login?.toLowerCase() === String(payload.login).toLowerCase())
      );
    }
    if (!user) {
      return res.status(401).json({ error: 'Usuário associado à sessão não encontrado ou inativo.' });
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
      if (emp && (emp.status === 'BLOQUEADO' || emp.status === 'PENDENTE')) {
        return res.status(403).json({
          error:
            emp.status === 'PENDENTE'
              ? 'O cadastro desta empresa ainda está pendente de liberação.'
              : 'O acesso desta empresa está temporariamente bloqueado. Entre em contato com o suporte.',
        });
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
          error: `Nenhum dos módulos requeridos (${modulos.join(', ')}) está habilitado no plano desta empresa.`,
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
  const precoCompleto = Number(r.preco_completo ?? r.precoCompleto ?? (r.tipo_vasilhame && r.tipo_vasilhame !== 'NENHUM' ? precoRecarga * 2.5 : precoRecarga));
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    codigo: r.codigo || `PROD-${r.id}`,
    nome: r.nome || 'Produto',
    marca: r.marca || 'Conveniência',
    tipoItem: r.tipo_item || r.tipoItem || (r.tipo_vasilhame && r.tipo_vasilhame !== 'NENHUM' ? 'PRODUTO_FINAL' : (r.categoria === 'INSUMOS' ? 'INSUMO_MATERIA_PRIMA' : 'PRODUTO_FINAL')),
    unidadeMedida: r.unidade_medida || r.unidadeMedida || 'UN',
    categoria: r.categoria || 'GAS',
    tipoVasilhame: r.tipo_vasilhame || r.tipoVasilhame || 'NENHUM',
    precoRecarga,
    precoCompleto,
    precoCusto: Number(r.preco_custo ?? r.precoCusto ?? 0),
    estoqueAtual: Number(r.estoque_atual ?? r.estoqueAtual ?? r.estoque_cheio ?? r.estoqueCheio ?? 0),
    estoqueCheio: Number(r.estoque_cheio ?? r.estoqueCheio ?? r.estoque_atual ?? 0),
    estoqueVazio: Number(r.estoque_vazio ?? r.estoqueVazio ?? 0),
    estoqueMinimo: Number(r.estoque_minimo ?? r.estoqueMinimo ?? 5),
    imagemUrl: r.imagem_url || r.imagemUrl,
    permiteVendaCasco: r.permite_venda_casco ?? r.permiteVendaCasco ?? (r.tipo_vasilhame && r.tipo_vasilhame !== 'NENHUM'),
    maisUtilizado: Boolean(r.mais_utilizado ?? r.maisUtilizado ?? false),
    vendasCount: Number(r.vendas_count ?? r.vendasCount ?? 0),
  };
}

function mapProdutoEstruturaFromDb(r: any): ItemEstruturaProduto {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    produtoPaiId: r.produto_pai_id || r.produtoPaiId,
    insumoId: r.insumo_id || r.insumoId,
    quantidadeNecessaria: Number(r.quantidade_necessaria ?? r.quantidadeNecessaria ?? 1),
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
    responsavelId: r.responsavel_id || r.responsavelId,
    responsavelNome: r.responsavel_nome || r.responsavelNome,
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
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    nome: r.nome || 'Cliente',
    telefone: r.telefone || '',
    cpfCnpj: r.cpf_cnpj || r.cpfCnpj || '',
    email: r.email || '',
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
    vasilhamesPendentes: unificarSaldoCasco(r.vasilhames_com_cliente || r.vasilhamesComCliente, r.vasilhames_pendentes || r.vasilhamesPendentes),
    vasilhamesComCliente: unificarSaldoCasco(r.vasilhames_com_cliente || r.vasilhamesComCliente, r.vasilhames_pendentes || r.vasilhamesPendentes),
    pedidoRecorrente: normalizarPedidoRecorrente(r.pedido_recorrente || r.pedidoRecorrente),
  };
}

function espelharSaldoCasco(cli: Cliente) {
  const saldo = unificarSaldoCasco(cli.vasilhamesComCliente, cli.vasilhamesPendentes);
  cli.vasilhamesPendentes = saldo;
  cli.vasilhamesComCliente = saldo;
  return saldo;
}

function persistirFinanceiroCliente(cli: Cliente) {
  const saldo = espelharSaldoCasco(cli);
  const supabase = getSupabase();
  if (!supabase) return;
  const patch: Record<string, unknown> = {
    saldo_devedor: cli.saldoDevedor || 0,
    saldo_cashback: cli.saldoCashback || 0,
    pontos_fidelidade: cli.pontosFidelidade || 0,
    vasilhames_pendentes: saldo,
    vasilhames_com_cliente: saldo,
  };
  if (cli.limiteCredito !== undefined) patch.limite_credito = cli.limiteCredito;
  supabase
    .from('clientes')
    .update(patch)
    .eq('id', cli.id)
    .then(({ error }) => {
      if (error && /limite_credito/i.test(error.message || '')) {
        delete patch.limite_credito;
        supabase.from('clientes').update(patch).eq('id', cli.id).then();
      }
    });
}

function aplicarCashbackNoPedido(pedido: Pedido) {
  if ((pedido.cashbackGanho && pedido.cashbackGanho > 0) || (pedido.observacoes || '').includes('[CASHBACK')) return;
  const emp = empresas.find((e) => e.id === (pedido.empresaId || 'emp1'));
  const valor = calcularCashback(pedido.total, emp?.configuracoes?.percentualCashback);
  if (valor <= 0) return;
  pedido.cashbackGanho = valor;
  pedido.observacoes = `${pedido.observacoes || ''} [CASHBACK R$ ${valor.toFixed(2)}]`.trim();
  const cli = clientes.find((c) => c.id === pedido.clienteId && belongsToTenant(c.empresaId, pedido.empresaId));
  if (!cli) return;
  cli.saldoCashback = Number(((cli.saldoCashback || 0) + valor).toFixed(2));
  cli.pontosFidelidade = (cli.pontosFidelidade || 0) + Math.max(1, Math.round(valor));
  if (pedido.cliente) {
    pedido.cliente.saldoCashback = cli.saldoCashback;
    pedido.cliente.pontosFidelidade = cli.pontosFidelidade;
  }
  persistirFinanceiroCliente(cli);
}

function motivoRecusaFiado(empId: string | undefined, cliente: Cliente, valorNovo: number): string | null {
  if (valorNovo <= 0.009) return null;
  const emp = empresas.find((e) => e.id === (empId || cliente.empresaId || 'emp1'));
  const dias = diasDividaFiado(pedidos, cliente.id, Number(cliente.saldoDevedor || 0));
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
    latAtual: r.lat_atual !== undefined && r.lat_atual !== null ? Number(r.lat_atual) : (r.lat !== undefined && r.lat !== null ? Number(r.lat) : undefined),
    lngAtual: r.lng_atual !== undefined && r.lng_atual !== null ? Number(r.lng_atual) : (r.lng !== undefined && r.lng !== null ? Number(r.lng) : undefined),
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
    itens: Array.isArray(r.itens) && r.itens.length > 0
      ? r.itens
      : Array.isArray(r.itens_pedido)
      ? r.itens_pedido.map((it: any) => ({
          id: it.id,
          pedidoId: it.pedido_id || r.id,
          produtoId: it.produto_id,
          nomeProduto: it.nome_produto || it.produto_nome || 'Produto',
          categoria: it.categoria || 'OUTROS',
          tipoVasilhame: it.tipo_vasilhame || 'NENHUM',
          quantidade: Number(it.quantidade || 1),
          tipoVenda: it.tipo_venda || 'RECARGA',
          precoUnitario: Number(it.preco_unitario || 0),
          subtotal: Number(it.subtotal || 0),
          vasilhamesRecolhidosEsperados: Number(it.vasilhames_recolhidos_esperados || 0),
          vasilhamesRecolhidosReais: Number(it.vasilhames_recolhidos_reais || 0),
          vasilhamesPendentes: Number(it.vasilhames_pendentes || 0),
        }))
      : [],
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
    cascosRecolhidos: r.cascos_recolhidos || r.cascosRecolhidos,
    totalCascosRecolhidos: r.total_cascos_recolhidos != null ? Number(r.total_cascos_recolhidos) : r.totalCascosRecolhidos,
    totalCascosPendentes: r.total_cascos_pendentes != null ? Number(r.total_cascos_pendentes) : r.totalCascosPendentes,
    valeCascoGerado: Boolean(r.vale_casco_gerado ?? r.valeCascoGerado),
    rastreioToken: r.rastreio_token || r.rastreioToken,
    ordemRota: r.ordem_rota != null ? Number(r.ordem_rota) : r.ordemRota,
    etapaRota: r.etapa_rota || r.etapaRota,
    aceitoEntregadorEm: r.aceito_entregador_em || r.aceitoEntregadorEm,
    chegadaClienteEm: r.chegada_cliente_em || r.chegadaClienteEm,
    pixTxid: r.pix_txid || r.pixTxid,
    pixCopiaCola: r.pix_copia_cola || r.pixCopiaCola,
    pixStatus: r.pix_status || r.pixStatus,
    caixaBalcaoId: r.caixa_balcao_id || r.caixaBalcaoId,
    origemOffline: Boolean(r.origem_offline ?? r.origemOffline),
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
    despachadoEm: r.despachado_em || r.despachadoEm,
    entregueEm: r.entregue_em || r.entregueEm,
    concluidoEm: r.concluido_em || r.concluidoEm,
    sincronizado: r.sincronizado !== undefined ? Boolean(r.sincronizado) : true,
    versao: Number(r.versao || 1),
  };
}

function mapUsuarioFromDb(r: any): Usuario {
  return {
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
      realizarAcertoCaixa: false,
      ajustarEstoque: false,
      verDashboardGerencial: false,
      acessarCadastros: false,
      gerenciarUsuarios: false,
      importarErp: false,
    },
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
    ultimoAcesso: r.ultimo_acesso || r.ultimoAcesso,
  };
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
    totalDinheiroEsperadoComTroco: r.total_dinheiro_esperado_com_troco ? Number(r.total_dinheiro_esperado_com_troco) : undefined,
    totalDinheiroInformado: r.total_dinheiro_informado ? Number(r.total_dinheiro_informado) : undefined,
    diferencaDinheiro: r.diferenca_dinheiro ? Number(r.diferenca_dinheiro) : undefined,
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
    entregadorId: r.entregador_id || r.entregadorId,
    entregadorNome: r.entregador_nome || r.entregadorNome || 'Entregador',
    data: r.data_inicio || r.criado_em || r.data || new Date().toISOString(),
    pedidosIds: Array.isArray(r.pedidos_ids) ? r.pedidos_ids : [],
    totalDinheiroEsperado: Number(r.total_dinheiro_esperado ?? r.totalDinheiroEsperado ?? 0),
    totalDinheiroInformado: Number(r.total_dinheiro_informado ?? r.totalDinheiroInformado ?? 0),
    totalPix: Number(r.total_pix ?? r.totalPix ?? 0),
    totalCartao: Number(r.total_cartao ?? r.totalCartao ?? 0),
    diferenca: Number(r.diferenca_dinheiro ?? r.diferenca ?? 0),
    cascosP13Recolhidos: Number(r.cascos_p13_recolhidos ?? r.cascosP13Recolhidos ?? 0),
    cascosP20LRecolhidos: Number(r.cascos_p20l_recolhidos ?? r.cascosP20LRecolhidos ?? 0),
    cascosP13Pendentes: Number(r.cascos_p13_pendentes ?? r.cascosP13Pendentes ?? 0),
    cascosP20LPendentes: Number(r.cascos_p20l_pendentes ?? r.cascosP20LPendentes ?? 0),
    status: r.status || 'CONCLUIDO',
    observacoes: r.observacoes,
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

function mapCaixaBalcaoFromDb(r: any): CaixaBalcao {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    operadorId: r.operador_id || r.operadorId,
    operadorNome: r.operador_nome || r.operadorNome || 'Operador',
    status: r.status || 'ABERTO',
    saldoInicial: Number(r.saldo_inicial ?? r.saldoInicial ?? 0),
    totalSuprimentos: Number(r.total_suprimentos ?? r.totalSuprimentos ?? 0),
    totalSangrias: Number(r.total_sangrias ?? r.totalSangrias ?? 0),
    totalDinheiroVendas: Number(r.total_dinheiro_vendas ?? r.totalDinheiroVendas ?? 0),
    totalPixVendas: Number(r.total_pix_vendas ?? r.totalPixVendas ?? 0),
    totalCartaoVendas: Number(r.total_cartao_vendas ?? r.totalCartaoVendas ?? 0),
    totalCartaoDebitoVendas: Number(r.total_cartao_debito_vendas ?? r.totalCartaoDebitoVendas ?? 0),
    totalCartaoCreditoVendas: Number(r.total_cartao_credito_vendas ?? r.totalCartaoCreditoVendas ?? 0),
    totalFiadoRecebido: Number(r.total_fiado_recebido ?? r.totalFiadoRecebido ?? 0),
    saldoEsperadoDinheiro: Number(r.saldo_esperado_dinheiro ?? r.saldoEsperadoDinheiro ?? 0),
    saldoInformadoDinheiro: r.saldo_informado_dinheiro != null ? Number(r.saldo_informado_dinheiro) : undefined,
    diferencaDinheiro: r.diferenca_dinheiro != null ? Number(r.diferenca_dinheiro) : undefined,
    totalPixInformado: r.total_pix_informado != null ? Number(r.total_pix_informado) : undefined,
    totalCartaoDebitoInformado: r.total_cartao_debito_informado != null ? Number(r.total_cartao_debito_informado) : undefined,
    totalCartaoCreditoInformado: r.total_cartao_credito_informado != null ? Number(r.total_cartao_credito_informado) : undefined,
    totalFiadoInformado: r.total_fiado_informado != null ? Number(r.total_fiado_informado) : undefined,
    diferencaPix: r.diferenca_pix != null ? Number(r.diferenca_pix) : undefined,
    diferencaCartaoDebito: r.diferenca_cartao_debito != null ? Number(r.diferenca_cartao_debito) : undefined,
    diferencaCartaoCredito: r.diferenca_cartao_credito != null ? Number(r.diferenca_cartao_credito) : undefined,
    diferencaFiado: r.diferenca_fiado != null ? Number(r.diferenca_fiado) : undefined,
    diferencaTotal: r.diferenca_total != null ? Number(r.diferenca_total) : undefined,
    justificativaDivergencia: r.justificativa_divergencia || undefined,
    movimentacoes: Array.isArray(r.movimentacoes) ? r.movimentacoes : [],
    abertoEm: r.aberto_em || r.abertoEm || new Date().toISOString(),
    fechadoEm: r.fechado_em || r.fechadoEm || undefined,
    fechadoPorNome: r.fechado_por_nome || r.fechadoPorNome || undefined,
    observacoes: r.observacoes || undefined,
  };
}

function mapCaixaBalcaoToDb(c: CaixaBalcao) {
  return {
    id: c.id,
    empresa_id: c.empresaId,
    operador_id: c.operadorId || null,
    operador_nome: c.operadorNome || 'Operador',
    status: c.status,
    saldo_inicial: c.saldoInicial,
    total_suprimentos: c.totalSuprimentos,
    total_sangrias: c.totalSangrias,
    total_dinheiro_vendas: c.totalDinheiroVendas,
    total_pix_vendas: c.totalPixVendas,
    total_cartao_vendas: c.totalCartaoVendas,
    total_cartao_debito_vendas: c.totalCartaoDebitoVendas,
    total_cartao_credito_vendas: c.totalCartaoCreditoVendas,
    total_fiado_recebido: c.totalFiadoRecebido,
    saldo_esperado_dinheiro: c.saldoEsperadoDinheiro,
    saldo_informado_dinheiro: c.saldoInformadoDinheiro ?? null,
    diferenca_dinheiro: c.diferencaDinheiro ?? null,
    total_pix_informado: c.totalPixInformado ?? null,
    total_cartao_debito_informado: c.totalCartaoDebitoInformado ?? null,
    total_cartao_credito_informado: c.totalCartaoCreditoInformado ?? null,
    total_fiado_informado: c.totalFiadoInformado ?? null,
    diferenca_pix: c.diferencaPix ?? null,
    diferenca_cartao_debito: c.diferencaCartaoDebito ?? null,
    diferenca_cartao_credito: c.diferencaCartaoCredito ?? null,
    diferenca_fiado: c.diferencaFiado ?? null,
    diferenca_total: c.diferencaTotal ?? null,
    justificativa_divergencia: c.justificativaDivergencia || null,
    movimentacoes: c.movimentacoes || [],
    aberto_em: c.abertoEm,
    fechado_em: c.fechadoEm || null,
    fechado_por_nome: c.fechadoPorNome || null,
    observacoes: c.observacoes || null,
  };
}

async function getFreshCaixasBalcao(): Promise<CaixaBalcao[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('caixas_balcao').select('*').order('aberto_em', { ascending: false }).limit(200);
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapCaixaBalcaoFromDb);
        caixasBalcao.splice(0, caixasBalcao.length, ...mapped);
      }
    } catch {}
  }
  return caixasBalcao;
}

async function getFreshRecebimentosFiado() {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('recebimentos_fiado').select('*').order('criado_em', { ascending: false }).limit(500);
      if (!error && Array.isArray(data)) {
        const mapped = data.map((r: any) => ({
          id: r.id,
          empresaId: r.empresa_id || 'emp1',
          clienteId: r.cliente_id,
          clienteNome: r.cliente_nome,
          valorAbatido: Number(r.valor_abatido || r.valor || 0),
          saldoAnterior: Number(r.saldo_anterior || 0),
          saldoAtual: Number(r.saldo_atual || 0),
          formaPagamento: (r.forma_pagamento || 'DINHEIRO') as FormaPagamento,
          usuarioResponsavel: r.usuario_responsavel || r.usuario_nome || 'Atendente',
          caixaBalcaoId: r.caixa_balcao_id || undefined,
          criadoEm: r.criado_em,
        }));
        recebimentosFiado.splice(0, recebimentosFiado.length, ...mapped);
      }
    } catch {}
  }
  return recebimentosFiado;
}

function recalcularResumoCaixaBalcao(caixa: CaixaBalcao): CaixaBalcao {
  const movs = Array.isArray(caixa.movimentacoes) ? caixa.movimentacoes : [];
  const totalSuprimentos = movs
    .filter((m) => m.tipo === 'SUPRIMENTO')
    .reduce((acc, m) => acc + (Number(m.valor) || 0), 0);
  const totalSangrias = movs
    .filter((m) => m.tipo === 'SANGRIA')
    .reduce((acc, m) => acc + (Number(m.valor) || 0), 0);

  const aberturaMs = new Date(caixa.abertoEm).getTime();
  const fechamentoMs = caixa.fechadoEm ? new Date(caixa.fechadoEm).getTime() : Date.now() + 60_000;

  let totalDinheiroVendas = 0;
  let totalPixVendas = 0;
  let totalCartaoDebitoVendas = 0;
  let totalCartaoCreditoVendas = 0;
  let totalFiadoVendas = 0;

  pedidos
    .filter((p) => {
      if ((p.empresaId || 'emp1') !== caixa.empresaId) return false;
      if (p.status === 'CANCELADO') return false;
      if (p.caixaBalcaoId) return p.caixaBalcaoId === caixa.id;
      if (p.tipoEntrega !== 'RETIRADA_BALCAO') return false;
      const t = new Date(p.criadoEm).getTime();
      return t >= aberturaMs && t <= fechamentoMs;
    })
    .forEach((p) => {
      const pgs: PagamentoItem[] =
        p.pagamentosRealizados && p.pagamentosRealizados.length > 0
          ? p.pagamentosRealizados
          : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
          ? p.pagamentosPrevistos
          : [{ forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista, valor: p.valorRecebido ?? p.total }];
      pgs.forEach((pg) => {
        const v = Number(pg.valor) || 0;
        if (pg.forma === 'DINHEIRO') totalDinheiroVendas += v;
        else if (pg.forma === 'PIX') totalPixVendas += v;
        else if (pg.forma === 'CARTAO_DEBITO') totalCartaoDebitoVendas += v;
        else if (pg.forma === 'CARTAO_CREDITO') totalCartaoCreditoVendas += v;
        else if (pg.forma === 'A_PRAZO_FIADO') totalFiadoVendas += v;
      });
    });

  let totalFiadoRecebidoDinheiro = 0;
  let totalFiadoRecebido = 0;
  recebimentosFiado
    .filter((r) => {
      if ((r.empresaId || 'emp1') !== caixa.empresaId) return false;
      if (r.caixaBalcaoId) return r.caixaBalcaoId === caixa.id;
      const t = new Date(r.criadoEm).getTime();
      return t >= aberturaMs && t <= fechamentoMs;
    })
    .forEach((r) => {
      const v = Number(r.valorAbatido) || 0;
      totalFiadoRecebido += v;
      if (r.formaPagamento === 'DINHEIRO') totalFiadoRecebidoDinheiro += v;
      else if (r.formaPagamento === 'PIX') totalPixVendas += v;
      else if (r.formaPagamento === 'CARTAO_DEBITO') totalCartaoDebitoVendas += v;
      else if (r.formaPagamento === 'CARTAO_CREDITO') totalCartaoCreditoVendas += v;
    });

  const totalCartaoVendas = totalCartaoDebitoVendas + totalCartaoCreditoVendas;
  const saldoEsperadoDinheiro = Number(
    (caixa.saldoInicial + totalSuprimentos - totalSangrias + totalDinheiroVendas + totalFiadoRecebidoDinheiro).toFixed(2)
  );

  return {
    ...caixa,
    totalSuprimentos: Number(totalSuprimentos.toFixed(2)),
    totalSangrias: Number(totalSangrias.toFixed(2)),
    totalDinheiroVendas: Number(totalDinheiroVendas.toFixed(2)),
    totalPixVendas: Number(totalPixVendas.toFixed(2)),
    totalCartaoDebitoVendas: Number(totalCartaoDebitoVendas.toFixed(2)),
    totalCartaoCreditoVendas: Number(totalCartaoCreditoVendas.toFixed(2)),
    totalCartaoVendas: Number(totalCartaoVendas.toFixed(2)),
    totalFiadoRecebido: Number((totalFiadoRecebido > 0 ? totalFiadoRecebido : totalFiadoVendas).toFixed(2)),
    saldoEsperadoDinheiro,
  };
}

function gerarPixParaPedido(pedido: Pedido, emp?: Empresa | null) {
  const chavePix = emp?.configuracoes?.chavePix?.trim();
  if (!chavePix) return null;
  const valorPix =
    pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0
      ? pedido.pagamentosPrevistos
          .filter((pg) => pg.forma === 'PIX')
          .reduce((acc, pg) => acc + (Number(pg.valor) || 0), 0)
      : pedido.formaPagamentoPrevista === 'PIX'
      ? Number(pedido.total || 0)
      : Number(pedido.total || 0);
  const valorCobrar = valorPix > 0 ? valorPix : Number(pedido.total || 0);
  const txid = `MD${String(pedido.codigo || pedido.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`;
  const copiaCola = gerarBrCodePix({
    chavePix,
    nomeRecebedor: emp?.configuracoes?.nomeRecebedorPix || emp?.nomeFantasia || 'MoveDelivery',
    cidadeRecebedor: emp?.configuracoes?.cidadePix || emp?.cidade || 'Sao Paulo',
    valor: valorCobrar,
    txid,
    descricao: `Pedido ${pedido.codigo}`,
  });
  return { txid, copiaCola, valor: valorCobrar };
}

function mapMovimentacaoFromDb(r: any): MovimentacaoEstoque {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    produtoId: r.produto_id || r.produtoId,
    produtoNome: r.produto_nome || r.produtoNome || 'Produto',
    tipoVasilhame: r.tipo_vasilhame || r.tipoVasilhame || 'NENHUM',
    tipoMovimentacao: r.tipo_movimentacao || r.tipoMovimentacao || 'AJUSTE_MANUAL',
    quantidadeCheio: Number(r.quantidade_cheio ?? r.quantidadeCheio ?? 0),
    quantidadeVazio: Number(r.quantidade_vazio ?? r.quantidadeVazio ?? 0),
    estoqueCheioAnterior: Number(r.estoque_cheio_anterior ?? r.estoqueCheioAnterior ?? r.estoque_anterior ?? 0),
    estoqueCheioAtual: Number(r.estoque_cheio_atual ?? r.estoqueCheioAtual ?? r.estoque_atual ?? 0),
    estoqueVazioAnterior: Number(r.estoque_vazio_anterior ?? r.estoqueVazioAnterior ?? 0),
    estoqueVazioAtual: Number(r.estoque_vazio_atual ?? r.estoqueVazioAtual ?? 0),
    pedidoId: r.pedido_id || r.pedidoId,
    pedidoCodigo: r.pedido_codigo || r.pedidoCodigo,
    entregadorId: r.entregador_id || r.entregadorId,
    entregadorNome: r.entregador_nome || r.entregadorNome,
    usuarioResponsavel: r.usuario_responsavel || r.usuarioResponsavel || 'Sistema',
    motivo: r.motivo,
    timestamp: r.timestamp || r.criado_em || new Date().toISOString(),
  };
}

async function syncFromSupabase() {
  const supabase = getSupabase();
  if (!supabase) return { success: false, error: 'Supabase não configurado ou chaves ausentes' };
  try {
    console.log('[Supabase] Sincronizando dados do schema delivery com isolamento multi-tenant...');
    const tables = [
      { name: 'empresas', ref: empresas, mapper: mapEmpresaFromDb },
      { name: 'bairros_taxas', ref: bairros, mapper: mapBairroFromDb },
      { name: 'produtos', ref: produtos, mapper: mapProdutoFromDb },
      { name: 'clientes', ref: clientes, mapper: mapClienteFromDb },
      { name: 'entregadores', ref: entregadores, mapper: mapEntregadorFromDb },
      { name: 'pedidos', ref: pedidos, mapper: mapPedidoFromDb },
      { name: 'usuarios', ref: usuarios, mapper: mapUsuarioFromDb },
      { name: 'veiculos', ref: veiculos, mapper: mapVeiculoFromDb },
      { name: 'colaboradores', ref: colaboradores, mapper: mapColaboradorFromDb },
      { name: 'turnos_entregador', ref: turnos, mapper: mapTurnoFromDb },
      { name: 'fechamentos_caixa', ref: fechamentos, mapper: mapFechamentoFromDb },
      { name: 'caixas_balcao', ref: caixasBalcao, mapper: mapCaixaBalcaoFromDb },
      { name: 'movimentacoes_estoque', ref: movimentacoesEstoque, mapper: mapMovimentacaoFromDb },
      { name: 'produtos_estruturas', ref: produtosEstruturas, mapper: mapProdutoEstruturaFromDb },
      { name: 'ordens_producao', ref: ordensProducao, mapper: mapOrdemProducaoFromDb },
      { name: 'ordens_producao_insumos', ref: ordensProducaoInsumos, mapper: mapOrdemProducaoInsumoFromDb }
    ];
    const details: Record<string, any> = {};
    let hasError = false;
    let errorMessage = '';

    const summary: string[] = [];
    for (const t of tables) {
      try {
        const { data, error } = await supabase.from(t.name).select('*');
        if (error) {
          details[t.name] = { status: 'erro', message: error.message, code: error.code };
          if (['bairros_taxas', 'produtos', 'clientes', 'pedidos'].includes(t.name)) {
            hasError = true;
            errorMessage = error.message;
          }
        } else if (data) {
          details[t.name] = { status: 'ok', count: data.length };
          if (data.length > 0) {
            const mapped = t.mapper ? data.map(t.mapper) : data;
            t.ref.splice(0, t.ref.length, ...mapped);
            summary.push(`${data.length} ${t.name}`);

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
      timestamp: new Date().toISOString()
    };
  } catch (err: any) {
    console.error('[Supabase] Erro na sincronizacao:', err);
    return { success: false, error: err.message };
  }
}

let supabaseServiceRoleWarningShown = false;
let supabaseKeyRoleStatus: 'service_role' | 'anon' | 'missing' | 'unknown' = 'unknown';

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
      auth: { persistSession: false, autoRefreshToken: false },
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
    auth: { persistSession: false, autoRefreshToken: false },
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
      if (!error && data && data.length > 0) {
        const mapped = data.map(mapUsuarioFromDb);
        usuarios.splice(0, usuarios.length, ...mapped);
      }
    } catch (e) {}
  }
  return usuarios;
}

function mapRoleFromDb(r: any): Role {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || 'emp1',
    name: r.name || r.nome || '',
    department: r.department || r.departamento || 'Geral',
    quantidadeVagas: Math.max(1, Number(r.quantidade_vagas ?? r.quantidadeVagas ?? 1) || 1),
    permissions: r.permissions || r.permissoes || {},
    isActive: r.is_active !== undefined ? Boolean(r.is_active) : r.isActive !== undefined ? Boolean(r.isActive) : true,
    createdAt: r.created_at || r.createdAt || new Date().toISOString(),
  };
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
      if (!error && data && data.length > 0) {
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
      if (!error && data && data.length > 0) {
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
  const base: PermissoesUsuario = {
    emitirPedidos: false,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: false,
    devolverPedidos: false,
    realizarAcertoCaixa: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    importarErp: false,
    ...(user?.permissoes || {}),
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

async function getFreshMovimentacoesEstoque(): Promise<MovimentacaoEstoque[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('movimentacoes_estoque').select('*').order('timestamp', { ascending: false }).limit(500);
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapMovimentacaoFromDb);
        movimentacoesEstoque.splice(0, movimentacoesEstoque.length, ...mapped);
      }
    } catch (e) {}
  }
  return movimentacoesEstoque;
}

async function getFreshFechamentos(): Promise<FechamentoCaixaEntregador[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('fechamentos_caixa').select('*').order('criado_em', { ascending: false }).limit(500);
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapFechamentoFromDb);
        fechamentos.splice(0, fechamentos.length, ...mapped);
      }
    } catch (e) {}
  }
  return fechamentos;
}

async function getFreshOrdensProducao(): Promise<OrdemProducao[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const [opsRes, insRes] = await Promise.all([
        sb.from('ordens_producao').select('*').order('criado_em', { ascending: false }),
        sb.from('ordens_producao_insumos').select('*'),
      ]);
      if (!opsRes.error && Array.isArray(opsRes.data)) {
        const mappedOps = opsRes.data.map(mapOrdemProducaoFromDb);
        ordensProducao.splice(0, ordensProducao.length, ...mappedOps);
      }
      if (!insRes.error && Array.isArray(insRes.data)) {
        const mappedIns = insRes.data.map(mapOrdemProducaoInsumoFromDb);
        ordensProducaoInsumos.splice(0, ordensProducaoInsumos.length, ...mappedIns);
      }
    } catch (e) {}
  }
  return ordensProducao;
}

async function getFreshProdutosEstruturas(): Promise<ItemEstruturaProduto[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('produtos_estruturas').select('*');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapProdutoEstruturaFromDb);
        produtosEstruturas.splice(0, produtosEstruturas.length, ...mapped);
      }
    } catch (e) {}
  }
  return produtosEstruturas;
}

let hydrationPromise: Promise<any> | null = null;
let hydratedOnce = false;
let lastHydratedAt = 0;

async function ensureHydratedFromSupabase() {
  const sb = getSupabase();
  if (!sb) return;
  const now = Date.now();
  const isStaleVercel = Boolean(process.env.VERCEL) && now - lastHydratedAt > 15000;
  if (hydratedOnce && !isStaleVercel) return;
  if (!hydrationPromise) {
    hydrationPromise = syncFromSupabase()
      .then((r) => {
        hydratedOnce = true;
        lastHydratedAt = Date.now();
        return r;
      })
      .finally(() => {
        hydrationPromise = null;
      });
  }
  await hydrationPromise;
}

async function getFreshPedidos(): Promise<Pedido[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('pedidos').select('*, itens_pedido(*)').order('criado_em', { ascending: false });
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapPedidoFromDb);
        // Preserva pedidos criados localmente que ainda não foram gravados no Supabase
        const idsDb = new Set(mapped.map((p) => p.id));
        const pedidosLocaisNaoNoDb = pedidos.filter((p) => !idsDb.has(p.id));
        
        // Para pedidos em ambos, preserva o estado local se tiver status mais avançado ou versão maior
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
let vapidKeys = {
  publicKey: process.env.VAPID_PUBLIC_KEY || '',
  privateKey: process.env.VAPID_PRIVATE_KEY || '',
};

if (!vapidKeys.publicKey || !vapidKeys.privateKey) {
  try {
    const generated = webpush.generateVAPIDKeys();
    vapidKeys = generated;
    console.log('[Web Push / Supabase] Chaves VAPID geradas automaticamente para Web Push W3C.');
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
        pedido_id: notificacao.pedidoId,
        pedido_codigo: notificacao.pedidoCodigo,
        titulo: notificacao.titulo,
        corpo: notificacao.corpo,
        tipo: notificacao.tipo,
        prioridade: notificacao.prioridade,
        canal: notificacao.canal,
        valor_total: notificacao.valorTotal,
        bairro_nome: notificacao.bairroNome,
        endereco: notificacao.endereco,
        itens_resumo: notificacao.itensResumo,
        lida: notificacao.lida,
        payload_json: notificacao.acoes,
        timestamp: notificacao.timestamp,
      };
      Promise.resolve(supabase.from('notificacoes_push').insert([notifDb])).catch(() => {});
    }
  } catch (e) {
    // Modo fallback
  }

  // 2. Disparo Web Push Real (W3C Push via VAPID para os navegadores do entregador)
  const subsDoEntregador = pushSubscriptions.filter((s) => s.entregadorId === dados.entregadorId && s.ativo);
  const payloadPush = JSON.stringify({
    title: notificacao.titulo,
    body: notificacao.corpo,
    pedidoId: notificacao.pedidoId,
    pedidoCodigo: notificacao.pedidoCodigo,
    prioridade: notificacao.prioridade,
    url: `/entregador?pedido=${notificacao.pedidoId || ''}`,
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

let orderCounter = 1045;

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

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Suporte a proxy reverso (Vercel / Nginx) para express-rate-limit e req.protocol
app.set('trust proxy', 1);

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
});
app.use('/api/auth/login', authLimiter);
app.use('/api/usuarios/login-pin', authLimiter);

const ocrLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: 'Limite de requisições de OCR excedido. Tente novamente mais tarde.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/ocr', ocrLimiter);

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minuto
  max: 300, // 300 requisições por minuto por IP
  message: { error: 'Muitas requisições. Aguarde um instante.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

// Hidratação automática em cold starts serverless (Vercel) e antes de autenticação/rotas
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  try {
    await ensureHydratedFromSupabase();
  } catch {}
  next();
});

// Middleware Global de Autenticação JWT e Isolamento Multi-Tenant
app.use('/api', authMiddleware);

// Gemini GenAI Client Setup
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// --------------------------------------------------------------------------
// API ROUTES
// --------------------------------------------------------------------------

// OCR Document Parsing Endpoints (Gemini AI Vision)
app.post('/api/ocr/veiculo', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
  try {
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

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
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

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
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
      ? [...contratados, ...modulosDesejados]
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

  // 1.1 Multi-Tenant Empresas (Super Admin)
  app.get('/api/empresas', async (req: any, res) => {
    const emps = await getFreshEmpresas();
    if (req.isSuperAdmin) {
      return res.json(emps);
    }
    const ownEmpId = req.empresaId;
    res.json(ownEmpId ? emps.filter((e) => e.id === ownEmpId) : []);
  });

  app.get('/api/empresas/:id', async (req: any, res) => {
    const { id } = req.params;
    if (!req.isSuperAdmin && req.empresaId !== id) {
      return res.status(403).json({ error: 'Acesso negado: você só pode consultar os dados da sua empresa.' });
    }
    const emps = await getFreshEmpresas();
    const emp = emps.find((e) => e.id === id);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada' });
    res.json(emp);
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
    if (req.isSuperAdmin) {
      if (dados.plano !== undefined) emp.plano = dados.plano;
      if (dados.status !== undefined) emp.status = dados.status;
      if (dados.limiteUsuarios !== undefined) emp.limiteUsuarios = Number(dados.limiteUsuarios);
      if (dados.limitePedidosMes !== undefined) emp.limitePedidosMes = Number(dados.limitePedidosMes);
      if (dados.valorMensalidade !== undefined) emp.valorMensalidade = Number(dados.valorMensalidade);
      if (dados.observacoes !== undefined) emp.observacoes = dados.observacoes;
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
            ...(cfg.chavePix !== undefined ? { chavePix: String(cfg.chavePix || '').trim() } : {}),
            ...(cfg.nomeRecebedorPix !== undefined ? { nomeRecebedorPix: String(cfg.nomeRecebedorPix || '').trim() } : {}),
            ...(cfg.cidadePix !== undefined ? { cidadePix: String(cfg.cidadePix || '').trim() } : {}),
          };
      emp.configuracoes = { ...emp.configuracoes, ...cfgSegura };
    }
    emp.ultimoAcesso = new Date().toISOString();

    // Atualização opcional do Administrador Master da Empresa existente
    let usuarioAdminAtualizado: Usuario | null = null;
    let credenciaisGeradas: any = null;
    const adminData = dados.adminData || dados.adminInicial || dados.adminAtual;

    if (adminData) {
      let adminUsr = usuarios.find((u) => u.empresaId === emp.id && (u.perfil === 'ADMIN' || u.perfil === 'GERENTE'));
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

    let admin = usuarios.find((u) => u.empresaId === id && (u.perfil === 'ADMIN' || u.perfil === 'GERENTE'));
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
    let admin = usuarios.find((u) => u.empresaId === id && (u.perfil === 'ADMIN' || u.perfil === 'GERENTE'));

    const novaSenhaPlana = senha?.trim() || Math.random().toString(36).slice(-8) + '!';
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
    const tipo = String(req.params.tipo || 'motos').toLowerCase().trim();
    if (!['motos', 'carros', 'caminhoes'].includes(tipo)) {
      return res.status(400).json({ sucesso: false, mensagem: 'Tipo FIPE inválido. Use motos, carros ou caminhoes.' });
    }
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/fipe/marcas/v1/${encodeURIComponent(tipo)}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
        signal: AbortSignal.timeout(8000),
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
    const codigoFipe = String(req.params.codigoFipe || '').trim();
    if (!/^[0-9]{1,7}-?[0-9]$/.test(codigoFipe)) {
      return res.status(400).json({ sucesso: false, mensagem: 'Código FIPE inválido.' });
    }
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/fipe/preco/v1/${encodeURIComponent(codigoFipe)}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
        signal: AbortSignal.timeout(8000),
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
    const ano = String(req.params.ano || new Date().getFullYear()).trim();
    const anoNum = Number(ano);
    if (!/^\d{4}$/.test(ano) || anoNum < 1900 || anoNum > 2100) {
      return res.status(400).json({ sucesso: false, mensagem: 'Ano inválido. Informe 4 dígitos entre 1900 e 2100.' });
    }
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/feriados/v1/${ano}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
        signal: AbortSignal.timeout(8000),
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
        signal: AbortSignal.timeout(8000),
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
    const uf = String(req.params.uf || '').toUpperCase().trim();
    if (!/^[A-Z]{2}$/.test(uf)) {
      return res.status(400).json({ sucesso: false, mensagem: 'UF inválida. Informe a sigla de 2 letras.' });
    }
    try {
      const resp = await fetch(`https://brasilapi.com.br/api/ibge/municipios/v1/${uf}`, {
        headers: { 'User-Agent': 'DeliverySaas-App/1.0' },
        signal: AbortSignal.timeout(8000),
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

  // 1.2 Status de Integração Supabase & Servidor (Restrito a Admin / Super Admin)
  app.get('/api/status/supabase', async (req: any, res) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito a administradores.' });
    }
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
      serviceRoleAtivo: supabaseKeyRoleStatus === 'service_role',
      chaveRole: supabaseKeyRoleStatus,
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

  // 1.2.1 Sincronização Manual / Re-sincronização do Supabase (Restrito a Super Admin)
  app.get('/api/supabase/sync', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode acionar a ressincronização global.' });
    }
    const result = await syncFromSupabase();
    res.json(result);
  });

  app.post('/api/supabase/sync', async (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Apenas o Super Admin pode acionar a ressincronização global.' });
    }
    const result = await syncFromSupabase();
    res.json(result);
  });

  // 1.3 Autenticação Unificada (Supabase Ready + Local Fallback com Validação Rigorosa)
  app.post('/api/auth/login', async (req, res) => {
    const { login, senha, pin } = req.body;
    const loginFormatado = String(login || '').toLowerCase().trim();
    const senhaOuPin = String(senha || pin || '').trim();

    if (!loginFormatado || !senhaOuPin) {
      return res.status(400).json({ error: 'Informe seu login/e-mail/CNPJ e senha para autenticar.' });
    }

    try {
      await Promise.all([getFreshUsuarios(), getFreshEmpresas(), getFreshRoles(), getFreshUserRoleAssignments()]);

      const validarStatusUsuarioEEmpresa = (usr: Usuario): string | null => {
        if (!usr.ativo) {
          return 'Sua conta de usuário está desativada. Contate o administrador.';
        }
        if (usr.perfil !== 'SUPER_ADMIN' && usr.empresaId) {
          const empUser = empresas.find((e) => e.id === usr.empresaId);
          if (empUser?.status === 'BLOQUEADO') {
            return 'O acesso desta empresa está bloqueado. Contate o administrador da plataforma.';
          }
          if (empUser?.status === 'PENDENTE') {
            return 'O cadastro desta empresa ainda está pendente de liberação.';
          }
        }
        return null;
      };

      const supabaseAuth = getSupabaseAuthClient();
      if (supabaseAuth && loginFormatado.includes('@') && senhaOuPin) {
        // Tenta autenticação real no Supabase Auth usando client efêmero para não sobrescrever a sessão service_role do servidor
        const { data, error } = await supabaseAuth.auth.signInWithPassword({
          email: loginFormatado,
          password: senhaOuPin,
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

      // Fallback em memória / Banco delivery.usuarios
      let usuarioLocal: Usuario | undefined = usuarios.find(
        (u) =>
          (u.login && u.login.toLowerCase().trim() === loginFormatado) ||
          (u.email && u.email.toLowerCase().trim() === loginFormatado)
      );

      // Se não achou por login ou e-mail direto, tenta associar pela empresa (apenas CNPJ exato de 14 dígitos ou e-mail exato da empresa)
      if (!usuarioLocal) {
        const cleanLoginDigitos = loginFormatado.replace(/\D/g, '');
        const empMatch = empresas.find((e) => {
          const cleanCnpj = (e.cnpj || '').replace(/\D/g, '');
          return (
            (cleanLoginDigitos.length === 14 && cleanCnpj === cleanLoginDigitos) ||
            (e.email && e.email.toLowerCase().trim() === loginFormatado)
          );
        });

        if (empMatch) {
          usuarioLocal = usuarios.find(
            (u) => u.empresaId === empMatch.id && u.ativo && (u.perfil === 'ADMIN' || u.perfil === 'GERENTE')
          );
        }
      }

      if (usuarioLocal) {
        const bloqueioMsg = validarStatusUsuarioEEmpresa(usuarioLocal);
        if (bloqueioMsg) {
          return res.status(403).json({ error: bloqueioMsg });
        }

        const possuiSenhaConfigurada = Boolean(usuarioLocal.senha && usuarioLocal.senha.trim());
        const senhaValida = possuiSenhaConfigurada ? verificarSenha(senhaOuPin, usuarioLocal.senha) : false;
        // Só aceita PIN legado se o usuário não possuir senha configurada e não for SUPER_ADMIN
        const pinValido =
          !possuiSenhaConfigurada &&
          usuarioLocal.perfil !== 'SUPER_ADMIN' &&
          Boolean(usuarioLocal.pinAcesso && usuarioLocal.pinAcesso.trim() === senhaOuPin);

        if (!pinValido && !senhaValida) {
          return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu login, senha ou PIN.' });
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

  app.post('/api/auth/esqueci-senha', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Informe um e-mail válido para recuperação.' });
    }

    try {
      const supabaseAuth = getSupabaseAuthClient();
      if (!supabaseAuth) {
        return res.json({
          sucesso: true,
          mensagem: `Solicitação registrada para ${email}. Caso o serviço de e-mail não esteja ativo, peça ao administrador da sua empresa (ou Super Admin) para redefinir sua senha pelo painel de Acessos & Equipe.`,
        });
      }

      const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
      const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, {
        redirectTo: `${appUrl}/`,
      });

      if (error) {
        return res.json({
          sucesso: true,
          mensagem: `Solicitação recebida para ${email}. Se não receber o e-mail em instantes, solicite a redefinição direta ao administrador da sua empresa no módulo Acessos & Equipe.`,
        });
      }

      res.json({
        sucesso: true,
        mensagem: `Um link seguro de redefinição de senha foi enviado para ${email}. Verifique sua caixa de entrada e spam.`,
      });
    } catch (err: any) {
      console.error('[Auth] Reset password error:', err);
      res.status(500).json({ error: 'Erro interno ao processar recuperação de senha.' });
    }
  });

  // 2. Bairros e Taxas de Entrega
  app.get('/api/bairros', requireModule('delivery_rotas'), async (req, res) => {
    const bList = await getFreshBairros();
    const empId = getTargetEmpresaId(req);
    const resultado = empId ? bList.filter((b) => (b.empresaId || 'emp1') === empId) : bList;
    res.json(resultado);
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
  app.get('/api/produtos', async (req, res) => {
    const pList = await getFreshProdutos();
    const empId = getTargetEmpresaId(req);
    const resultado = empId ? pList.filter((p) => (p.empresaId || 'emp1') === empId) : pList;
    res.json(resultado);
  });

  app.post('/api/produtos', requirePermission('acessarCadastros', 'ajustarEstoque'), async (req, res) => {
    const dados = req.body;
    if (!dados.nome) {
      return res.status(400).json({ error: 'Nome do produto é obrigatório' });
    }
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';

    const novoProduto: Produto = {
      id: dados.id || `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      empresaId: empId,
      codigo: dados.codigo || `PROD-${Math.floor(1000 + Math.random() * 9000)}`,
      nome: dados.nome,
      marca: dados.marca || 'Genérica',
      unidadeMedida: dados.unidadeMedida || 'UN',
      categoria: dados.categoria || 'CONVENIENCIA',
      tipoItem: dados.tipoItem || 'REVENDA',
      tipoVasilhame: dados.tipoVasilhame || 'NENHUM',
      precoCusto: Number(dados.precoCusto) || 0,
      precoRecarga:
        typeof dados.precoRecarga === 'number'
          ? dados.precoRecarga
          : typeof dados.precoVenda === 'number'
            ? dados.precoVenda
            : Number(dados.preco) || 0,
      precoCompleto:
        typeof dados.precoCompleto === 'number'
          ? dados.precoCompleto
          : typeof dados.precoRecarga === 'number'
          ? dados.precoRecarga
          : typeof dados.precoVenda === 'number'
          ? dados.precoVenda
          : Number(dados.preco) || 0,
      estoqueCheio: Number(dados.estoqueCheio) || 0,
      estoqueVazio: Number(dados.estoqueVazio) || 0,
      estoqueMinimo: Number(dados.estoqueMinimo) || 5,
      permiteVendaCasco: dados.permiteVendaCasco ?? (dados.tipoVasilhame && dados.tipoVasilhame !== 'NENHUM'),
      maisUtilizado: Boolean(dados.maisUtilizado),
      vendasCount: Number(dados.vendasCount) || 0,
    };

    produtos.push(novoProduto);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('produtos').upsert([{
          id: novoProduto.id,
          empresa_id: novoProduto.empresaId,
          codigo: novoProduto.codigo,
          nome: novoProduto.nome,
          marca: novoProduto.marca,
          unidade_medida: novoProduto.unidadeMedida,
          categoria: novoProduto.categoria,
          tipo_item: novoProduto.tipoItem,
          tipo_vasilhame: novoProduto.tipoVasilhame,
          preco_custo: novoProduto.precoCusto,
          preco_recarga: novoProduto.precoRecarga,
          preco_completo: novoProduto.precoCompleto,
          estoque_cheio: novoProduto.estoqueCheio,
          estoque_atual: novoProduto.estoqueCheio,
          estoque_vazio: novoProduto.estoqueVazio,
          estoque_minimo: novoProduto.estoqueMinimo,
          permite_venda_casco: novoProduto.permiteVendaCasco,
          mais_utilizado: novoProduto.maisUtilizado,
          vendas_count: novoProduto.vendasCount,
          ativo: true
        }]);
        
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
    if (dados.codigo !== undefined) prod.codigo = dados.codigo;
    if (dados.marca !== undefined) prod.marca = dados.marca;
    if (dados.unidadeMedida !== undefined) prod.unidadeMedida = dados.unidadeMedida;
    if (dados.categoria !== undefined) prod.categoria = dados.categoria;
    if (dados.tipoItem !== undefined) prod.tipoItem = dados.tipoItem;
    if (dados.tipoVasilhame !== undefined) prod.tipoVasilhame = dados.tipoVasilhame;
    if (dados.precoCusto !== undefined) prod.precoCusto = Number(dados.precoCusto);
    if (dados.precoRecarga !== undefined) prod.precoRecarga = Number(dados.precoRecarga);
    if (dados.precoCompleto !== undefined) prod.precoCompleto = Number(dados.precoCompleto);
    if (dados.estoqueCheio !== undefined) prod.estoqueCheio = Math.max(0, Number(dados.estoqueCheio));
    if (dados.estoqueVazio !== undefined) prod.estoqueVazio = Math.max(0, Number(dados.estoqueVazio));
    if (dados.estoqueMinimo !== undefined) prod.estoqueMinimo = Math.max(0, Number(dados.estoqueMinimo));
    if (dados.permiteVendaCasco !== undefined) prod.permiteVendaCasco = Boolean(dados.permiteVendaCasco);
    if (dados.maisUtilizado !== undefined) prod.maisUtilizado = Boolean(dados.maisUtilizado);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('produtos').update({
          nome: prod.nome,
          codigo: prod.codigo,
          marca: prod.marca,
          unidade_medida: prod.unidadeMedida,
          categoria: prod.categoria,
          tipo_item: prod.tipoItem,
          tipo_vasilhame: prod.tipoVasilhame,
          preco_custo: prod.precoCusto,
          preco_recarga: prod.precoRecarga,
          preco_completo: prod.precoCompleto,
          estoque_cheio: prod.estoqueCheio,
          estoque_atual: prod.estoqueCheio,
          estoque_vazio: prod.estoqueVazio,
          estoque_minimo: prod.estoqueMinimo,
          permite_venda_casco: prod.permiteVendaCasco,
          mais_utilizado: prod.maisUtilizado,
        }).eq('id', id);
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
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('produtos').update({ mais_utilizado: prod.maisUtilizado }).eq('id', id);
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
    const afetados: Produto[] = [];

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
          : item.permiteVendaCasco || item.tipoVasilhame === 'P13' || item.tipoVasilhame === 'P20L'
          ? precoRecarga * 2.5
          : precoRecarga;

      const categoria = item.categoria || 'CONVENIENCIA';
      const tipoVasilhame = item.tipoVasilhame || 'NENHUM';
      const unidadeMedida = item.unidadeMedida || 'UN';
      const marca = item.marca || 'Conveniência';

      if (prodExistente) {
        prodExistente.nome = nomeLimpo;
        if (item.marca) prodExistente.marca = marca;
        if (item.unidadeMedida) prodExistente.unidadeMedida = unidadeMedida;
        if (item.categoria) prodExistente.categoria = categoria;
        if (item.tipoVasilhame) prodExistente.tipoVasilhame = tipoVasilhame;
        prodExistente.precoRecarga = precoRecarga;
        prodExistente.precoCompleto = precoCompleto;
        if (typeof item.estoqueCheio === 'number') {
          prodExistente.estoqueCheio = item.estoqueCheio;
          prodExistente.estoqueAtual = item.estoqueCheio;
        }
        if (typeof item.estoqueVazio === 'number') prodExistente.estoqueVazio = item.estoqueVazio;
        if (typeof item.estoqueMinimo === 'number') prodExistente.estoqueMinimo = item.estoqueMinimo;
        if (typeof item.maisUtilizado === 'boolean') prodExistente.maisUtilizado = item.maisUtilizado;
        afetados.push(prodExistente);
        atualizados++;
      } else {
        const estoqueInicial = Number(item.estoqueCheio ?? item.estoque ?? 20);
        const novoProduto: Produto = {
          id: `prod_erp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          empresaId: empId,
          codigo: codigoLimpo || `ERP-${Math.floor(10000 + Math.random() * 90000)}`,
          nome: nomeLimpo,
          marca,
          unidadeMedida,
          categoria,
          tipoVasilhame,
          precoRecarga,
          precoCompleto,
          estoqueAtual: estoqueInicial,
          estoqueCheio: estoqueInicial,
          estoqueVazio: Number(item.estoqueVazio ?? 0),
          estoqueMinimo: Number(item.estoqueMinimo ?? 5),
          permiteVendaCasco: item.permiteVendaCasco ?? (tipoVasilhame !== 'NENHUM'),
          maisUtilizado: Boolean(item.maisUtilizado),
          vendasCount: 0,
        };
        produtos.push(novoProduto);
        afetados.push(novoProduto);
        adicionados++;
      }
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        if (modoSubstituir) {
          await supabase.from('produtos').delete().eq('empresa_id', empId);
        }
        if (afetados.length > 0) {
          await supabase.from('produtos').upsert(
            afetados.map((p) => ({
              id: p.id,
              empresa_id: p.empresaId || empId,
              codigo: p.codigo,
              nome: p.nome,
              marca: p.marca,
              unidade_medida: p.unidadeMedida,
              categoria: p.categoria,
              tipo_item: p.tipoItem || 'REVENDA',
              tipo_vasilhame: p.tipoVasilhame,
              preco_custo: p.precoCusto || 0,
              preco_recarga: p.precoRecarga,
              preco_completo: p.precoCompleto,
              estoque_cheio: p.estoqueCheio,
              estoque_atual: p.estoqueCheio,
              estoque_vazio: p.estoqueVazio,
              estoque_minimo: p.estoqueMinimo,
              permite_venda_casco: Boolean(p.permiteVendaCasco),
              mais_utilizado: Boolean(p.maisUtilizado),
              vendas_count: p.vendasCount || 0,
              ativo: true,
            }))
          );
        }
      }
    } catch (err: any) {
      console.warn('[Supabase Importação ERP] Erro:', err?.message || err);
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

  app.put('/api/produtos/:id/estoque', requireAnyModule('estoque', 'vasilhames'), requirePermission('ajustarEstoque'), (req, res) => {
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

    registrarMovimentacaoEstoque({
      produtoId: prod.id,
      tipoMovimentacao: 'AJUSTE_MANUAL',
      deltaCheio,
      deltaVazio,
      usuarioResponsavel: usuarioResponsavel || 'Gerência',
      motivo: motivo || 'Ajuste direto no painel de produtos',
    });

    res.json(prod);
  });

  // 3.1 Histórico & Ledger de Movimentações de Estoque e Vasilhames
  // 3.1 Histórico & Ledger de Movimentações de Estoque e Vasilhames
  app.get('/api/estoque/movimentacoes', requireAnyModule('estoque', 'vasilhames'), async (req, res) => {
    await getFreshMovimentacoesEstoque();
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
  // 3.2 Ajuste Manual / Entrada de Carga de Vasilhames & Gás
  app.post('/api/estoque/ajustar', requireAnyModule('estoque', 'vasilhames'), requirePermission('ajustarEstoque'), (req, res) => {
    const { produtoId, tipoMovimentacao, quantidadeCheio, quantidadeVazio, motivo, usuarioResponsavel } = req.body;
    const empId = getTargetEmpresaId(req);
    const prod = produtos.find((p) => p.id === produtoId);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });
    if (empId && prod.empresaId && prod.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este produto pertence a outra empresa.' });
    }

    const qtdCheio = Number(quantidadeCheio) || 0;
    const qtdVazio = Number(quantidadeVazio) || 0;

    let deltaCheio = qtdCheio;
    let deltaVazio = qtdVazio;
    if (tipoMovimentacao === 'ENTRADA') {
      deltaCheio = qtdCheio;
      deltaVazio = -qtdVazio;
    } else if (tipoMovimentacao === 'DEVOLUCAO_AVARIA' || tipoMovimentacao === 'PERDA' || tipoMovimentacao === 'SAIDA') {
      deltaCheio = -Math.abs(qtdCheio);
      deltaVazio = -Math.abs(qtdVazio);
    }

    const mov = registrarMovimentacaoEstoque({
      produtoId: prod.id,
      tipoMovimentacao: tipoMovimentacao || 'AJUSTE_MANUAL',
      deltaCheio,
      deltaVazio,
      usuarioResponsavel: usuarioResponsavel || 'Gerência',
      motivo: motivo || 'Ajuste manual de estoque',
    });

    res.json({ sucesso: true, produto: prod, movimentacao: mov });
  });

  // 3.3 Ficha Técnica / Estrutura de Produtos (BOM)
  app.get('/api/produtos/:id/estrutura', requireModule('producao'), async (req, res) => {
    await getFreshProdutosEstruturas();
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const itens = produtosEstruturas.filter(
      (e) => e.produtoPaiId === id && (!empId || (e.empresaId || 'emp1') === empId)
    ).map((it) => {
      const ins = produtos.find((p) => p.id === it.insumoId);
      return {
        ...it,
        insumoNome: ins ? ins.nome : it.insumoNome || 'Insumo',
        custoEstimado: ins ? (ins.precoCusto || ins.precoRecarga || 0) * it.quantidadeNecessaria : it.custoEstimado
      };
    });
    res.json(itens);
  });

  app.post('/api/produtos/:id/estrutura', requireModule('producao'), requirePermission('ajustarEstoque', 'acessarCadastros'), async (req, res) => {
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

    const novosItens: ItemEstruturaProduto[] = itens.map((it: any, idx: number) => ({
      id: it.id || `est_${id}_${Date.now()}_${idx}`,
      empresaId: empId,
      produtoPaiId: id,
      insumoId: it.insumoId,
      quantidadeNecessaria: Number(it.quantidadeNecessaria) || 1,
      unidadeMedida: it.unidadeMedida || 'UN',
      custoEstimado: Number(it.custoEstimado) || 0,
      criadoEm: new Date().toISOString()
    }));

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
  let opCounter = 2000;
  async function gerarProximoNumeroOp(empresaId?: string): Promise<string> {
    await getFreshOrdensProducao();
    let maior = opCounter;
    for (const op of ordensProducao) {
      if (empresaId && (op.empresaId || 'emp1') !== empresaId) continue;
      const m = String(op.numeroOp || '').match(/\d+/);
      if (m) {
        const n = parseInt(m[0], 10);
        if (n >= maior && n < 1000000) maior = n;
      }
    }
    opCounter = maior + 1;
    return `#OP-${opCounter}`;
  }

  app.get('/api/producao/ordens', requireModule('producao'), async (req, res) => {
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshOrdensProducao(), getFreshRoles(), getFreshUserRoleAssignments(), getFreshUsuarios()]);
    const lista = empId ? ordensProducao.filter((op) => (op.empresaId || 'emp1') === empId) : [...ordensProducao];
    const enriquecidas = lista.map((op) => {
      const role = op.roleId ? roles.find((r) => r.id === op.roleId) : undefined;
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

  app.post('/api/producao/ordens', requireModule('producao'), requirePermission('ajustarEstoque', 'acessarCadastros'), async (req: any, res) => {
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

      const selectedRole = roleId ? roles.find((r) => r.id === roleId && r.empresaId === empId) : undefined;
      const holder = selectedRole ? getRoleHolderAtDate(selectedRole.id, new Date(), empId) : null;

      const numeroOp = await gerarProximoNumeroOp(empId);
      const opId = `op_${Date.now()}`;
      const qtdPlan = Number(quantidadePlanejada) || 1;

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
        unidadeMedida,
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
        observacoes: observacoes || '',
        criadoEm: new Date().toISOString()
      };

      // Explosão de insumos com base na Ficha Técnica do produto
      const receitas = produtosEstruturas.filter((e) => e.produtoPaiId === prod.id);
      const insumosOp: InsumoOrdemProducao[] = receitas.map((r, idx) => {
        const insumoProd = produtos.find((p) => p.id === r.insumoId);
        return {
          id: `op_ins_${opId}_${idx}`,
          ordemProducaoId: opId,
          insumoId: r.insumoId,
          insumoNome: insumoProd ? insumoProd.nome : 'Ingrediente',
          quantidadeNecessaria: r.quantidadeNecessaria * qtdPlan,
          quantidadeUtilizada: 0,
          unidadeMedida: r.unidadeMedida,
          baixado: false
        };
      });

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

  app.put('/api/producao/ordens/:id/status', requireModule('producao'), requirePermission('ajustarEstoque', 'acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const { status, quantidadeProduzida } = req.body;
    const empId = getTargetEmpresaId(req);
    const op = ordensProducao.find((o) => o.id === id && (!empId || (o.empresaId || 'emp1') === empId));

    if (!op) return res.status(404).json({ error: 'Ordem de Produção não encontrada' });
    if (op.status === 'CONCLUIDA' || op.status === 'CANCELADA') {
      return res.status(400).json({ error: `Ordem ${op.numeroOp} já está ${op.status} e não pode ser reprocessada.` });
    }

    op.status = status;
    op.executedByUserId = (req as any).user?.id || op.executedByUserId;
    if (status === 'EM_PREPARO' && !op.iniciadoEm) {
      op.iniciadoEm = new Date().toISOString();
    }

    if (status === 'CONCLUIDA') {
      op.concluidoEm = new Date().toISOString();
      op.quantidadeProduzida = Number(quantidadeProduzida) || op.quantidadePlanejada;

      // 1. Dá baixa automática nos insumos e registra movimentação de consumo
      const insumos = ordensProducaoInsumos.filter((ins) => ins.ordemProducaoId === op.id);
      for (const ins of insumos) {
        if (!ins.baixado) {
          ins.baixado = true;
          ins.quantidadeUtilizada = ins.quantidadeNecessaria;
          const insProd = produtos.find((p) => p.id === ins.insumoId);
          if (insProd) {
            registrarMovimentacaoEstoque({
              produtoId: insProd.id,
              tipoMovimentacao: 'CONSUMO_PRODUCAO',
              deltaCheio: -ins.quantidadeNecessaria,
              deltaVazio: 0,
              motivo: `Consumo na OP ${op.numeroOp} (${op.produtoNome})`,
              usuarioResponsavel: (req as any).user?.nome || 'Produção'
            });
          }
        }
      }

      // 2. Incrementa estoque do produto final acabado
      const prodFinal = produtos.find((p) => p.id === op.produtoId);
      if (prodFinal) {
        const qtdFinal = op.quantidadeProduzida;
        registrarMovimentacaoEstoque({
          produtoId: prodFinal.id,
          tipoMovimentacao: 'ENTRADA',
          deltaCheio: qtdFinal,
          deltaVazio: 0,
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
          await supabase.from('ordens_producao_insumos').update({
            baixado: true
          }).eq('ordem_producao_id', op.id);
        }
      }
    } catch (e: any) {
      console.warn('[Supabase OP Update] Erro:', e?.message || e);
    }

    res.json({
      sucesso: true,
      ordem: {
        ...op,
        insumos: ordensProducaoInsumos.filter((ins) => ins.ordemProducaoId === op.id)
      }
    });
  });

  app.delete('/api/producao/ordens/:id', requireModule('producao'), requirePermission('ajustarEstoque', 'acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = ordensProducao.findIndex((o) => o.id === id && (!empId || (o.empresaId || 'emp1') === empId));
    if (index === -1) return res.status(404).json({ error: 'Ordem de Produção não encontrada' });

    ordensProducao.splice(index, 1);
    ordensProducaoInsumos = ordensProducaoInsumos.filter((ins) => ins.ordemProducaoId !== id);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('ordens_producao_insumos').delete().eq('ordem_producao_id', id);
        await supabase.from('ordens_producao').delete().eq('id', id);
      }
    } catch (e: any) {}

    res.json({ sucesso: true });
  });

  // 3.5 Movimentação de Estoque Geral (Entrada/Saída/Perda/Ajuste)
  app.post('/api/estoque/movimentar', requireModule('estoque'), requirePermission('ajustarEstoque'), async (req, res) => {
    const { produtoId, tipoMovimentacao, quantidade, motivo, usuarioResponsavel } = req.body;
    const empId = getTargetEmpresaId(req);
    const prod = produtos.find((p) => p.id === produtoId && (!empId || (p.empresaId || 'emp1') === empId));
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });

    const qtd = Number(quantidade) || 0;
    if (qtd <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero' });

    const delta = (tipoMovimentacao === 'ENTRADA' || tipoMovimentacao === 'DEVOLUCAO') ? qtd : -qtd;
    const ant = prod.estoqueAtual ?? prod.estoqueCheio ?? 0;
    prod.estoqueAtual = Math.max(0, ant + delta);
    prod.estoqueCheio = Math.max(0, (prod.estoqueCheio || 0) + delta);

    const mov = registrarMovimentacaoEstoque({
      produtoId: prod.id,
      tipoMovimentacao: tipoMovimentacao || 'AJUSTE_MANUAL',
      deltaCheio: delta,
      deltaVazio: 0,
      usuarioResponsavel: usuarioResponsavel || (req as any).user?.nome || 'Operador',
      motivo: motivo || 'Movimentação avulsa de estoque'
    });

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('produtos').update({
          estoque_atual: prod.estoqueAtual,
          estoque_cheio: prod.estoqueCheio
        }).eq('id', prod.id);
      }
    } catch (e) {}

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
    const bairro = bairros.find((b) => b.id === dados.bairroId) || bairros[0];
    const novoCliente: Cliente = {
      id: dados.id || `c_${Date.now()}`,
      empresaId: empId,
      nome: dados.nome,
      telefone: String(dados.telefone || '').trim() || '(00) 00000-0000',
      cpfCnpj: dados.cpfCnpj || '',
      email: dados.email || '',
      cep: dados.cep || '',
      endereco: String(dados.endereco || '').trim() || 'Não informado',
      numero: String(dados.numero || '').trim() || 'S/N',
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
          endereco: novoCliente.endereco,
          numero: novoCliente.numero,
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
    if (dados.endereco !== undefined) cliente.endereco = dados.endereco;
    if (dados.numero !== undefined) cliente.numero = dados.numero;
    if (dados.complemento !== undefined) cliente.complemento = dados.complemento;
    if (dados.cidade !== undefined) cliente.cidade = dados.cidade;
    if (dados.estado !== undefined) cliente.estado = dados.estado;
    if (dados.bairroId !== undefined) {
      const b = bairros.find((bx) => bx.id === dados.bairroId);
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

  app.post('/api/clientes/:id/liquidar-fiado', requirePermission('emitirPedidos', 'realizarAcertoCaixa', 'verDashboardGerencial'), async (req, res) => {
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
    cliente.saldoDevedor = novoSaldo;

    // Atualiza referência do cliente dentro dos pedidos em memória
    pedidos.forEach((p) => {
      if (p.clienteId === cliente.id && p.cliente) {
        p.cliente.saldoDevedor = novoSaldo;
      }
    });

    const caixaAtivoFiado = caixasBalcao.find(
      (c) => (c.empresaId || 'emp1') === (cliente.empresaId || empId || 'emp1') && c.status === 'ABERTO'
    );
    const recebimento = {
      id: `rec_fiado_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      empresaId: cliente.empresaId || empId || 'emp1',
      clienteId: cliente.id,
      clienteNome: cliente.nome,
      valorAbatido,
      saldoAnterior,
      saldoAtual: novoSaldo,
      formaPagamento,
      usuarioResponsavel,
      caixaBalcaoId: caixaAtivoFiado?.id,
      criadoEm: new Date().toISOString(),
    };
    recebimentosFiado.unshift(recebimento);
    if (recebimentosFiado.length > 500) recebimentosFiado.pop();

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('clientes').update({ saldo_devedor: novoSaldo }).eq('id', cliente.id);
        const { error: errRec } = await supabase.from('recebimentos_fiado').insert([
          {
            id: recebimento.id,
            empresa_id: recebimento.empresaId,
            cliente_id: recebimento.clienteId,
            cliente_nome: recebimento.clienteNome,
            valor: recebimento.valorAbatido,
            valor_abatido: recebimento.valorAbatido,
            saldo_anterior: recebimento.saldoAnterior,
            saldo_atual: recebimento.saldoAtual,
            forma_pagamento: recebimento.formaPagamento,
            usuario_id: (req as any).user?.id || null,
            usuario_nome: recebimento.usuarioResponsavel,
            usuario_responsavel: recebimento.usuarioResponsavel,
            caixa_balcao_id: recebimento.caixaBalcaoId || null,
            observacao: req.body?.observacao || null,
            criado_em: recebimento.criadoEm,
          },
        ]);
        if (errRec) console.warn('[Supabase Liquidar Fiado] Erro insert:', errRec.message);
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

  app.get('/api/financeiro/recebimentos-fiado', requirePermission('realizarAcertoCaixa', 'verDashboardGerencial', 'emitirPedidos'), async (req, res) => {
    const empId = getTargetEmpresaId(req);
    try {
      const supabase = getSupabase();
      if (supabase) {
        let q = supabase.from('recebimentos_fiado').select('*').order('criado_em', { ascending: false }).limit(500);
        if (empId) q = q.eq('empresa_id', empId);
        const { data, error } = await q;
        if (!error && Array.isArray(data)) {
          const mapped = data.map((r: any) => ({
            id: r.id,
            empresaId: r.empresa_id || 'emp1',
            clienteId: r.cliente_id,
            clienteNome: r.cliente_nome,
            valorAbatido: Number(r.valor_abatido || r.valor || 0),
            saldoAnterior: Number(r.saldo_anterior || 0),
            saldoAtual: Number(r.saldo_atual || 0),
            formaPagamento: r.forma_pagamento || 'DINHEIRO',
            usuarioResponsavel: r.usuario_responsavel || r.usuario_nome || 'Atendente',
            criadoEm: r.criado_em,
          }));
          const idsDb = new Set(mapped.map((m) => m.id));
          const pendentesMemoria = recebimentosFiado.filter(
            (r) => !idsDb.has(r.id) && (!empId || (r.empresaId || 'emp1') === empId)
          );
          return res.json([...pendentesMemoria, ...mapped]);
        }
      }
    } catch {}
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
    // Recalcular contador de pedidos ativos
    lista.forEach((ent) => {
      ent.pedidosAtivosCount = pList.filter(
        (p) => (!empId || (p.empresaId || 'emp1') === empId) && p.entregadorId === ent.id && (p.status === 'EM_ROTA' || p.status === 'ENTREGUE')
      ).length;
    });
    res.json(lista);
  });

  app.post('/api/entregadores', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const dados = req.body;
    if (!dados.nome) return res.status(400).json({ error: 'Nome do entregador é obrigatório' });
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';

    const novoEntregador: Entregador = {
      id: dados.id || `e_${Date.now()}`,
      empresaId: empId,
      nome: dados.nome,
      telefone: dados.telefone || '(11) 90000-0000',
      veiculo: dados.veiculo || 'Moto (Padrão)',
      placa: (dados.placa || 'ABC-1234').toUpperCase(),
      capacidadeP13: Number(dados.capacidadeP13) > 0 ? Number(dados.capacidadeP13) : undefined,
      capacidadeP20l: Number(dados.capacidadeP20l) > 0 ? Number(dados.capacidadeP20l) : undefined,
      capacidadeP45: Number(dados.capacidadeP45) > 0 ? Number(dados.capacidadeP45) : undefined,
      cpf: dados.cpf,
      rg: dados.rg,
      cnh: dados.cnh,
      categoriaCnh: dados.categoriaCnh,
      validadeCnh: dados.validadeCnh,
      colaboradorId: dados.colaboradorId,
      usuarioIdVinculado: dados.usuarioIdVinculado,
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
          ativo: true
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
    const ent = entregadores.find((e) => e.id === id);
    if (!ent) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (empId && ent.empresaId && ent.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    const dados = req.body;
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
  app.post('/api/entregadores/:id/localizacao', requireModule('app_entregador_gps'), async (req: any, res) => {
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

    const agoraIso = new Date().toISOString();
    ent.latAtual = Number(lat);
    ent.lngAtual = Number(lng);
    ent.ultimaAtualizacaoGps = agoraIso;
    if (bateriaNivel !== undefined && !isNaN(Number(bateriaNivel))) {
      ent.bateriaNivel = Math.min(100, Math.max(0, Number(bateriaNivel)));
    }

    const novoPonto: PontoLocalizacaoHistorico = {
      id: `pos_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      empresaId: ent.empresaId || 'emp1',
      entregadorId: ent.id,
      entregadorNome: ent.nome,
      lat: Number(lat),
      lng: Number(lng),
      velocidadeKmh: velocidadeKmh !== undefined ? Number(velocidadeKmh) : 0,
      bateriaNivel: ent.bateriaNivel,
      precisaoMetros: precisaoMetros !== undefined ? Number(precisaoMetros) : 10,
      pedidoIdEmAndamento: pedidoIdEmAndamento || undefined,
      pedidoCodigoEmAndamento: pedidoCodigoEmAndamento || undefined,
      statusEntregador: ent.status,
      timestamp: agoraIso,
    };

    historicoLocalizacoes.push(novoPonto);
    if (historicoLocalizacoes.length > 5000) {
      historicoLocalizacoes.shift();
    }

    // Persiste no Supabase se configurado
    try {
      const supabase = getSupabase();
      if (supabase) {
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

        Promise.resolve(
          supabase
            .from('entregadores')
            .update({
              lat: ent.latAtual,
              lng: ent.lngAtual,
              ultima_localizacao: agoraIso,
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

  // Obter Histórico de Trajeto de um Entregador (com filtro de data)
  app.get('/api/entregadores/:id/historico-localizacao', requireModule('app_entregador_gps'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const { data: filtroData, limite } = req.query;
    const limitNum = limite ? Math.min(1000, Number(limite)) : 500;

    const ent = entregadores.find((e) => e.id === id);
    if (ent && !belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (!isAuthorizedForEntregador(req, id)) {
      return res.status(403).json({ error: 'Acesso negado ao histórico deste entregador.' });
    }

    let pontos = historicoLocalizacoes.filter(
      (p) => p.entregadorId === id && belongsToTenant(p.empresaId, empId)
    );

    if (filtroData && typeof filtroData === 'string') {
      pontos = pontos.filter((p) => p.timestamp.startsWith(filtroData));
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

        if (filtroData && typeof filtroData === 'string') {
          query = query.gte('timestamp', `${filtroData}T00:00:00.000Z`).lte('timestamp', `${filtroData}T23:59:59.999Z`);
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
      filtroData: filtroData || null,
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
        .filter((p) => p.entregadorId === ent.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const ultimoPonto = ultimosPontos[0] || null;

      // Pega pedidos em rota com este entregador
      const pedidosDoEntregador = pedidos.filter(
        (p) => p.entregadorId === ent.id && (p.status === 'EM_ROTA' || p.status === 'PENDENTE')
      );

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
        latAtual: ent.latAtual ?? -23.55052,
        lngAtual: ent.lngAtual ?? -46.633308,
        ultimaAtualizacaoGps: ent.ultimaAtualizacaoGps || new Date().toISOString(),
        velocidadeAtualKmh: ultimoPonto?.velocidadeKmh ?? 0,
        precisaoMetros: ultimoPonto?.precisaoMetros ?? 10,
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
  app.delete('/api/entregadores/:id/historico-localizacao', requireModule('app_entregador_gps'), requirePermission('despacharPedidos', 'verDashboardGerencial', 'acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const ent = entregadores.find((e) => e.id === id);
    if (!ent) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (!belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    historicoLocalizacoes = historicoLocalizacoes.filter(
      (p) => !(p.entregadorId === id && belongsToTenant(p.empresaId, empId))
    );
    try {
      const supabase = getSupabase();
      if (supabase) {
        let q = supabase.from('historico_localizacoes').delete().eq('entregador_id', id);
        if (empId) q = q.eq('empresa_id', empId);
        await q;
      }
    } catch (err: any) {
      console.warn('[Supabase Delete Historico GPS] Erro:', err?.message || err);
    }
    res.json({ sucesso: true, mensagem: 'Histórico de localizações limpo com sucesso' });
  });

  app.delete('/api/entregadores/:id', requireModule('delivery_rotas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const index = entregadores.findIndex((e) => e.id === id);
    if (index === -1) return res.status(404).json({ error: 'Entregador não encontrado' });
    if (empId && entregadores[index].empresaId && entregadores[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }

    const [removido] = entregadores.splice(index, 1);
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('entregadores').delete().eq('id', id);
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

    if ((user.cargo || '').trim() !== cargo) {
      user.cargo = cargo;
      if (sb) {
        await sb.from('usuarios').update({ cargo }).eq('id', user.id).then(() => {}, () => {});
      }
    }

    const role = await ensureRoleExists(
      empId,
      cargo,
      inferirDepartamentoPorPerfil(user.perfil),
      user.permissoes || {},
      1
    );

    const nowIso = new Date().toISOString();
    const encerrados = userRoleAssignments.filter(
      (a) => a.userId === user.id && !a.endDate && a.roleId !== role.id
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
          cargo:
            u.cargo ||
            (u.perfil === 'ADMIN'
              ? 'Administrador'
              : u.perfil === 'GERENTE'
              ? 'Gerente'
              : u.perfil === 'ENTREGADOR'
              ? 'Entregador de Rota'
              : 'Atendente PDV'),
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
        if (supabase) {
          await supabase.from('colaboradores').upsert(novosParaPersistir.map(mapColaboradorToDb));
        }
      } catch (err: any) {
        console.warn('[Supabase] Erro ao sincronizar colaboradores a partir de usuários:', err?.message || err);
      }
    }
  }

  app.get('/api/colaboradores', requireModule('frota_jornadas'), async (req, res) => {
    await getFreshColaboradores();
    const empId = getTargetEmpresaId(req);
    await sincronizarUsuariosParaColaboradores(empId);
    const lista = empId ? colaboradores.filter((c) => (c.empresaId || 'emp1') === empId) : colaboradores;
    res.json(lista);
  });

  app.post('/api/colaboradores', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
    const dados = req.body;
    if (!dados.nome) {
      return res.status(400).json({ error: 'Nome do colaborador é obrigatório' });
    }
    const empId = getTargetEmpresaId(req) || dados.empresaId || 'emp1';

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
      dataAdmissao: dados.dataAdmissao || new Date().toISOString().split('T')[0],
      dataDemissao: dados.dataDemissao || '',
      cargo: dados.cargo || 'Entregador de Rota',
      usuarioIdVinculado: dados.usuarioIdVinculado || '',
      status: dados.status || 'ATIVO',
      observacoes: dados.observacoes || '',
      criadoEm: new Date().toISOString(),
    };

    colaboradores.push(novoColab);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('colaboradores').upsert(mapColaboradorToDb(novoColab));
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao salvar colaborador:', err.message);
    }

    // Se o colaborador for Entregador/Motorista e não existir na lista de entregadores, sincroniza
    const ehEntregador = novoColab.cargo.toLowerCase().includes('entregador') || novoColab.cargo.toLowerCase().includes('motorista');
    if (ehEntregador) {
      let ent = entregadores.find((e) => e.colaboradorId === novoColab.id || e.nome.toLowerCase() === novoColab.nome.toLowerCase());
      if (!ent) {
        ent = {
          id: `e_${Date.now()}`,
          empresaId: empId,
          nome: novoColab.nome,
          telefone: novoColab.telefone || '(11) 90000-0000',
          veiculo: 'Moto/Veículo a Selecionar',
          placa: 'A SELECIONAR',
          status: 'DISPONIVEL',
          pedidosAtivosCount: 0,
          bateriaNivel: 100,
          ultimaSincronizacao: new Date().toISOString(),
          totalEntregasHoje: 0,
          cpf: novoColab.cpf,
          rg: novoColab.rg,
          cnh: novoColab.cnh,
          categoriaCnh: novoColab.categoriaCnh,
          validadeCnh: novoColab.validadeCnh,
          colaboradorId: novoColab.id,
          usuarioIdVinculado: novoColab.usuarioIdVinculado,
        };
        entregadores.push(ent);
        try {
          const supabase = getSupabase();
          if (supabase) {
            await supabase.from('entregadores').upsert(mapEntregadorToDb(ent));
          }
        } catch (err: any) {
          console.warn('[Supabase] Erro ao sincronizar entregador do colaborador:', err.message);
        }
      }
    }

    if (novoColab.cargo && novoColab.cargo.trim()) {
      await Promise.all([getFreshRoles(), getFreshUserRoleAssignments()]);
      await sincronizarFuncaoColaboradorNoUsuario(novoColab);
    }

    res.status(201).json(novoColab);
  });

  app.put('/api/colaboradores/:id', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const colab = colaboradores.find((c) => c.id === id);
    if (!colab) return res.status(404).json({ error: 'Colaborador não encontrado' });
    if (empId && colab.empresaId && colab.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: colaborador de outra empresa.' });
    }

    const dados = req.body;
    if (dados.nome !== undefined) colab.nome = dados.nome;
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
    if (dados.cargo !== undefined) colab.cargo = dados.cargo;
    if (dados.usuarioIdVinculado !== undefined) colab.usuarioIdVinculado = dados.usuarioIdVinculado;
    if (dados.status !== undefined) colab.status = dados.status;
    if (dados.observacoes !== undefined) colab.observacoes = dados.observacoes;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('colaboradores').update(mapColaboradorToDb(colab)).eq('id', id);
      }
    } catch (err: any) {
      console.warn('[Supabase] Erro ao atualizar colaborador:', err.message);
    }

    if (colab.cargo && colab.cargo.trim()) {
      await Promise.all([getFreshRoles(), getFreshUserRoleAssignments()]);
      await sincronizarFuncaoColaboradorNoUsuario(colab);
    }

    // Atualiza também no perfil do entregador vinculado se existir
    const ent = entregadores.find((e) => e.colaboradorId === colab.id);
    if (ent) {
      ent.nome = colab.nome;
      ent.telefone = colab.telefone || ent.telefone;
      ent.cpf = colab.cpf;
      ent.cnh = colab.cnh;
      ent.categoriaCnh = colab.categoriaCnh;
      ent.validadeCnh = colab.validadeCnh;
      ent.usuarioIdVinculado = colab.usuarioIdVinculado;
      try {
        const supabase = getSupabase();
        if (supabase) {
          await supabase.from('entregadores').update(mapEntregadorToDb(ent)).eq('id', ent.id);
        }
      } catch (err: any) {}
    }

    res.json(colab);
  });

  app.delete('/api/colaboradores/:id', requireModule('frota_jornadas'), requirePermission('acessarCadastros'), async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const excluirUsuario =
      String(req.query?.excluirUsuario || '').toLowerCase() === 'true' ||
      Boolean(req.body?.excluirUsuario);

    await getFreshColaboradores();
    const index = colaboradores.findIndex((c) => c.id === id);
    if (index === -1) return res.status(404).json({ error: 'Colaborador não encontrado' });
    if (empId && colaboradores[index].empresaId && colaboradores[index].empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: colaborador de outra empresa.' });
    }

    const [removido] = colaboradores.splice(index, 1);

    // Desvincula entregador associado, se houver
    for (const ent of entregadores) {
      if (ent.colaboradorId === id) {
        ent.colaboradorId = undefined;
      }
    }

    const sb = getSupabase();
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
    // 1. Localiza colaborador associado no cadastro de RH (id, usuário, CPF, telefone ou nome operacional)
    const colab = encontrarColaboradorDoEntregador(
      ent,
      empId ? colaboradores.filter((c) => (c.empresaId || 'emp1') === empId) : colaboradores,
      usuarios
    );

    if (!colab) {
      return {
        valido: false,
        motivo: `O entregador "${ent.nome}" não possui cadastro de colaborador ativo associado no módulo de RH. Cadastre o colaborador antes de iniciar turno.`,
      };
    }

    // 2. O colaborador TEM que ser ATIVO
    if (colab.status !== 'ATIVO') {
      return {
        valido: false,
        motivo: `O colaborador "${colab.nome}" não está ativo (Status: "${colab.status}"). Somente colaboradores com status ATIVO podem abrir ou operar turno de entregas.`,
      };
    }

    // 3. Checar data de demissão
    if (colab.dataDemissao) {
      const hoje = new Date().toISOString().slice(0, 10);
      if (colab.dataDemissao <= hoje) {
        return {
          valido: false,
          motivo: `O colaborador "${colab.nome}" possui data de demissão/desligamento registrada (${colab.dataDemissao}). Não é permitido operar turno.`,
        };
      }
    }

    // 4. Habilitado de acordo com o Cargo
    const cargoNome = (colab.cargo || '').trim().toLowerCase();
    const cargosEntrega = ['entregador', 'motorista', 'motoboy', 'freteiro', 'condutor', 'piloto', 'transporte'];
    const ehCargoEntrega = cargosEntrega.some((ce) => cargoNome.includes(ce));

    // Se houver registro do cargo na tabela de cargos, valida se o cargo está ativo
    const roleColab = roles.find(
      (r) =>
        (r.name.trim().toLowerCase() === cargoNome || r.id === (colab as any).roleId) &&
        (!empId || r.empresaId === empId)
    );
    if (roleColab && roleColab.isActive === false) {
      return {
        valido: false,
        motivo: `O cargo "${roleColab.name}" associado ao colaborador está inativo no sistema.`,
      };
    }

    if (!ehCargoEntrega && cargoNome) {
      // Se não for nominalmente cargo de transporte, verifica permissões de entregas
      const temPermissaoEntrega = roleColab?.permissions?.despacharPedidos || roleColab?.permissions?.realizarAcertoCaixa;
      if (!temPermissaoEntrega) {
        return {
          valido: false,
          motivo: `O cargo do colaborador "${colab.nome}" (${colab.cargo}) não está habilitado para operações de entregas e transporte.`,
        };
      }
    }

    // 5. CNH e Habilitação de acordo com o Veículo
    if (vec) {
      const tipoVec = (vec.tipo || '').toUpperCase();
      const modeloVec = (vec.modelo || '').toLowerCase();
      const isBicicleta = tipoVec === 'BICICLETA' || modeloVec.includes('bike') || modeloVec.includes('bicicleta');

      // Veículos motorizados exigem CNH válida
      if (!isBicicleta) {
        const cnhNum = (colab.cnh || ent.cnh || '').trim();
        if (!cnhNum) {
          return {
            valido: false,
            motivo: `O colaborador "${colab.nome}" não possui número de CNH cadastrado. É obrigatório apresentar CNH válida para conduzir o veículo ${vec.modelo} (${vec.placa}).`,
          };
        }

        const validadeCnh = (colab.validadeCnh || ent.validadeCnh || '').trim();
        if (!validadeCnh) {
          return {
            valido: false,
            motivo: `O colaborador "${colab.nome}" não possui data de validade da CNH informada no cadastro de RH.`,
          };
        }

        const hojeStr = new Date().toISOString().slice(0, 10);
        if (validadeCnh < hojeStr) {
          const [ano, mes, dia] = validadeCnh.split('-');
          const validadeFmt = dia && mes && ano ? `${dia}/${mes}/${ano}` : validadeCnh;
          return {
            valido: false,
            motivo: `A CNH do colaborador "${colab.nome}" está vencida desde ${validadeFmt}. Não é permitido operar turno com habilitação vencida.`,
          };
        }

        // Categoria da CNH
        const cat = (colab.categoriaCnh || ent.categoriaCnh || '').toUpperCase().trim();
        const isMoto =
          tipoVec === 'MOTO' ||
          modeloVec.includes('moto') ||
          modeloVec.includes('fan') ||
          modeloVec.includes('titan') ||
          modeloVec.includes('cg') ||
          modeloVec.includes('fazer') ||
          modeloVec.includes('bros') ||
          modeloVec.includes('factor') ||
          modeloVec.includes('pcx') ||
          modeloVec.includes('nmax') ||
          modeloVec.includes('pop') ||
          modeloVec.includes('biz');

        if (isMoto) {
          if (!cat.includes('A')) {
            return {
              valido: false,
              motivo: `A CNH do colaborador "${colab.nome}" (Categoria "${cat || 'Não informada'}") não possui habilitação Categoria A exigida para pilotar motocicleta.`,
            };
          }
        } else {
          // Veículo de 4 rodas (carro, utilitário, caminhão)
          const categoriasQuatroRodas = ['B', 'C', 'D', 'E'];
          const temCategoriaQuatroRodas = categoriasQuatroRodas.some((c) => cat.includes(c));
          if (!temCategoriaQuatroRodas) {
            return {
              valido: false,
              motivo: `A CNH do colaborador "${colab.nome}" (Categoria "${cat || 'Não informada'}") não possui habilitação para veículos de 4 rodas (exige Categoria B ou superior).`,
            };
          }
        }
      }
    }

    return { valido: true };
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

  app.post('/api/turnos/abrir', requireModule('frota_jornadas'), requirePermission('realizarAcertoCaixa', 'despacharPedidos', 'acessarCadastros'), async (req, res) => {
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
    const veiculoEmUso = turnos.find((t) => t.veiculoId === vec.id && t.status === 'EM_ANDAMENTO');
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

  app.post('/api/turnos/fechar', requireModule('frota_jornadas'), requirePermission('realizarAcertoCaixa', 'despacharPedidos', 'acessarCadastros'), async (req, res) => {
    const { turnoId, entregadorId, kmFinal, totalDinheiroInformado, cascosP13Recolhidos, cascosP20LRecolhidos, trocoInicialPrestado, observacoes } = req.body;
    const empId = getTargetEmpresaId(req) || 'emp1';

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

    const ent = entregadores.find((e) => e.id === turno.entregadorId);
    const vec = veiculos.find((v) => v.id === turno.veiculoId);

    const kmFinalNum = Number(kmFinal) || turno.kmInicial;
    const kmRodados = Math.max(0, kmFinalNum - turno.kmInicial);

    // Calcular entregas realizadas no turno (considera data da entrega/conclusão/despacho)
    const aberturaMs = new Date(turno!.dataHoraAbertura).getTime();
    const pedidosDoTurno = pedidos.filter(
      (p) =>
        belongsToTenant(p.empresaId, turno!.empresaId || empId) &&
        p.entregadorId === turno!.entregadorId &&
        (p.status === 'ENTREGUE' || p.status === 'CONCLUIDO') &&
        new Date(p.entregueEm || p.concluidoEm || p.despachadoEm || p.criadoEm || Date.now()).getTime() >= aberturaMs
    );

    let totalDinheiroVendas = 0;
    let totalPixVendas = 0;
    let totalCartaoVendas = 0;
    let totalPrazoVendas = 0;

    pedidosDoTurno.forEach((p) => {
      if (p.pagamentosRealizados && p.pagamentosRealizados.length > 0) {
        p.pagamentosRealizados.forEach((pg) => {
          const v = Number(pg.valor) || 0;
          if (pg.forma === 'DINHEIRO') totalDinheiroVendas += v;
          else if (pg.forma === 'PIX') totalPixVendas += v;
          else if (pg.forma === 'CARTAO_DEBITO' || pg.forma === 'CARTAO_CREDITO') totalCartaoVendas += v;
          else if (pg.forma === 'A_PRAZO_FIADO') totalPrazoVendas += v;
        });
      } else {
        const forma = p.formaPagamentoRealizada || p.formaPagamentoPrevista;
        const valor = p.valorRecebido ?? p.total;

        if (forma === 'DINHEIRO') totalDinheiroVendas += valor;
        else if (forma === 'PIX') totalPixVendas += valor;
        else if (forma === 'CARTAO_DEBITO' || forma === 'CARTAO_CREDITO') totalCartaoVendas += valor;
        else if (forma === 'A_PRAZO_FIADO') totalPrazoVendas += valor;
      }
    });

    const totalDinheiroEsperadoComTroco = turno.trocoInicial + totalDinheiroVendas;
    const dinheiroInformadoNum = totalDinheiroInformado !== undefined ? Number(totalDinheiroInformado) : totalDinheiroEsperadoComTroco;
    const diferencaDinheiro = dinheiroInformadoNum - totalDinheiroEsperadoComTroco;

    turno.dataHoraFechamento = new Date().toISOString();
    turno.kmFinal = kmFinalNum;
    turno.kmRodados = kmRodados;
    turno.totalEntregasRealizadas = pedidosDoTurno.length;
    turno.totalDinheiroVendas = totalDinheiroVendas;
    turno.totalPixVendas = totalPixVendas;
    turno.totalCartaoVendas = totalCartaoVendas;
    turno.totalPrazoVendas = totalPrazoVendas;
    turno.totalDinheiroEsperadoComTroco = totalDinheiroEsperadoComTroco;
    turno.totalDinheiroInformado = dinheiroInformadoNum;
    turno.diferencaDinheiro = diferencaDinheiro;
    turno.cascosP13Recolhidos = cascosP13Recolhidos ? Number(cascosP13Recolhidos) : 0;
    turno.cascosP20LRecolhidos = cascosP20LRecolhidos ? Number(cascosP20LRecolhidos) : 0;
    if (trocoInicialPrestado !== undefined) {
      (turno as any).trocoInicialPrestado = Boolean(trocoInicialPrestado);
    }
    turno.status = 'FECHADO';
    if (observacoes) turno.observacoes = (turno.observacoes ? `${turno.observacoes} | ` : '') + observacoes;

    // Atualiza odômetro e status do veículo
    if (vec) {
      vec.kmAtual = Math.max(vec.kmAtual, kmFinalNum);
      vec.status = 'DISPONIVEL';
    }

    // Libera o entregador
    if (ent) {
      ent.trocoInicialAtual = undefined;
      ent.kmInicialAtual = undefined;
      ent.turnoAtivoId = undefined;
      ent.veiculoIdAtual = undefined;
    }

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

    res.json({
      sucesso: true,
      mensagem: `Turno encerrado. Quilometragem percorrida: ${kmRodados} km. Diferença de caixa: R$ ${diferencaDinheiro.toFixed(2)}`,
      turno,
    });
  });

  // 5.3.1 Transferência e Assunção de Turno / Caixa / Rota Sem Conferência Prévia
  app.post(['/api/turnos/transferir', '/api/turnos/assumir'], requireModule('frota_jornadas'), requirePermission('realizarAcertoCaixa', 'despacharPedidos', 'acessarCadastros'), async (req, res) => {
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
  app.get('/api/usuarios', async (req: any, res) => {
    const uList = await getFreshUsuarios();
    const empId = getTargetEmpresaId(req);
    await Promise.all([getFreshColaboradores(), getFreshRoles(), getFreshUserRoleAssignments()]);
    const colabsDaEmpresa = colaboradores.filter(
      (c) => c.usuarioIdVinculado && (!empId || (c.empresaId || 'emp1') === empId)
    );
    for (const colab of colabsDaEmpresa) {
      await sincronizarFuncaoColaboradorNoUsuario(colab);
    }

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

    res.json(lista.map(sanitizeUsuarioParaListagem));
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
    const senhaPlana =
      rawSenha && rawSenha !== '••••'
        ? rawSenha
        : rawPin && rawPin !== '••••'
        ? rawPin
        : '123456';
    const pinFinal = normalizarPinAcesso(
      rawPin && rawPin !== '••••' ? rawPin : rawSenha.length <= 6 ? rawSenha : ''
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
      user.senha = hashSenha(novaSenha);
    }
    if (novoPin !== '' && novoPin !== '••••') {
      user.pinAcesso = normalizarPinAcesso(novoPin);
    }

    if (dados.entregadorIdVinculado !== undefined) user.entregadorIdVinculado = dados.entregadorIdVinculado;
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
    if (novaSenha.length < 4) {
      return res.status(400).json({ error: 'A nova senha deve conter pelo menos 4 caracteres.' });
    }

    user.senha = hashSenha(novaSenha);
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
          })
          .eq('id', id);

        if (novaSenha.length >= 6) {
          await syncSupabaseAuthUser(user.email || user.login, novaSenha, {
            nome: user.nome,
            empresaId: user.empresaId,
            perfil: user.perfil,
          });
        }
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
        await supabase.from('usuarios').update({ ativo: user.ativo }).eq('id', id);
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
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('usuarios').delete().eq('id', id);
      }
    } catch (err: any) {}
    res.json({ sucesso: true, usuario: sanitizeUsuario(removido) });
  });

  app.post('/api/usuarios/login-pin', async (req: any, res) => {
    if (!canManageUsers(req)) {
      return res.status(403).json({ error: 'Acesso negado: apenas administradores podem realizar troca rápida de operador por PIN.' });
    }
    const { pin } = req.body;
    const empId = getTargetEmpresaId(req);
    if (!pin) return res.status(400).json({ error: 'PIN não informado' });
    if (!empId) return res.status(400).json({ error: 'Contexto de empresa não informado para login por PIN.' });

    await getFreshUsuarios();
    const user = usuarios.find(
      (u) =>
        u.ativo &&
        u.perfil !== 'SUPER_ADMIN' &&
        u.perfil !== 'ADMIN' &&
        (u.empresaId || 'emp1') === empId &&
        u.pinAcesso === String(pin).trim()
    );
    if (!user) {
      return res.status(401).json({ error: 'PIN inválido ou usuário operador inativo nesta empresa.' });
    }

    user.ultimoAcesso = new Date().toISOString();
    const tokenJwt = gerarTokenJwt({
      userId: user.id,
      empresaId: user.empresaId,
      perfil: user.perfil,
      login: user.login,
    });
    res.json({ sucesso: true, usuario: enrichUsuarioWithRoles(sanitizeUsuario(user)), token: tokenJwt });
  });

  // 5.1 Cargos (Roles) & Ocupação Temporal (User Role Assignments / Handover)
  const cargosInicializadosPorEmpresa = new Set<string>();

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

  app.get('/api/roles', async (req: any, res) => {
    const empId = getTargetEmpresaId(req);
    await Promise.all([
      getFreshUsuarios(),
      getFreshColaboradores(),
      getFreshRoles(),
      getFreshUserRoleAssignments(),
    ]);

    const sb = getSupabase();
    const syncKey = empId || '__ALL__';

    if (!cargosInicializadosPorEmpresa.has(syncKey)) {
      cargosInicializadosPorEmpresa.add(syncKey);

      // 1. Garante que todo cargo atribuído em Colaboradores (RH) ativos exista na tabela de Cargos (roles)
      const targetColabs = colaboradores.filter(
        (c) => (!empId || (c.empresaId || 'emp1') === empId) && c.status === 'ATIVO' && Boolean(c.cargo && c.cargo.trim())
      );
      for (const c of targetColabs) {
        const colabEmp = c.empresaId || empId || 'emp1';
        const cleanCargo = c.cargo.trim();
        const ativosMesmoCargo = targetColabs.filter(
          (x) => (x.empresaId || empId || 'emp1') === colabEmp && x.cargo.trim().toLowerCase() === cleanCargo.toLowerCase()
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
  });

  app.post('/api/roles', requirePermission('gerenciarUsuarios'), async (req: any, res) => {
    const empId = getTargetEmpresaId(req) || 'emp1';
    const { name, department, quantidadeVagas = 1, permissions, isActive = true } = req.body || {};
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
      isActive: Boolean(isActive),
      createdAt: new Date().toISOString(),
    };
    roles.push(novoRole);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('roles').insert([{
          id: novoRole.id,
          empresa_id: novoRole.empresaId,
          name: novoRole.name,
          department: novoRole.department,
          quantidade_vagas: novoRole.quantidadeVagas,
          permissions: novoRole.permissions,
          is_active: novoRole.isActive,
          created_at: novoRole.createdAt,
        }]);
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
    const { name, department, quantidadeVagas, permissions, isActive } = req.body || {};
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
    if (department !== undefined) role.department = String(department).trim();
    if (permissions !== undefined) role.permissions = permissions;
    if (isActive !== undefined) role.isActive = Boolean(isActive);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('roles').update({
          name: role.name,
          department: role.department,
          quantidade_vagas: role.quantidadeVagas,
          permissions: role.permissions,
          is_active: role.isActive,
        }).eq('id', role.id);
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

  app.get('/api/roles/:id/assignments', async (req: any, res) => {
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

  app.get('/api/roles/:id/holder', async (req: any, res) => {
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

    const assignment = userRoleAssignments.find(
      (a) => a.id === assignmentId && a.roleId === id && (!empId || a.empresaId === empId)
    );
    if (!assignment) return res.status(404).json({ error: 'Vínculo de ocupação não encontrado.' });

    const endIso = endDate ? new Date(endDate).toISOString() : new Date().toISOString();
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
  app.get('/api/pedidos', async (req, res) => {
    const pList = await getFreshPedidos();
    const empId = getTargetEmpresaId(req);
    const status = req.query.status as string;
    const entregadorId = req.query.entregadorId as string;

    let resultado = empId ? pList.filter((p) => (p.empresaId || 'emp1') === empId) : [...pList];
    if (status) {
      resultado = resultado.filter((p) => p.status === status);
    }
    if (entregadorId) {
      resultado = resultado.filter((p) => p.entregadorId === entregadorId);
    }

    res.json(resultado);
  });

  // 6.1 Obter Detalhes de um Pedido Específico
  app.get('/api/pedidos/:id', async (req, res) => {
    const { id } = req.params;
    const pList = await getFreshPedidos();
    const empId = getTargetEmpresaId(req);
    const pedido = pList.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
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

    // Atualiza cliente se fornecido
    if (cliente) {
      pedido.cliente = { ...pedido.cliente, ...cliente };
      pedido.clienteId = cliente.id || pedido.clienteId;
      const cliIndex = clientes.findIndex((c) => c.id === pedido.clienteId);
      if (cliIndex !== -1) {
        clientes[cliIndex] = { ...clientes[cliIndex], ...cliente };
      }
    } else if (clienteId) {
      const cli = clientes.find((c) => c.id === clienteId);
      if (cli) {
        pedido.clienteId = cli.id;
        pedido.cliente = cli;
      }
    }

    // Se itens foram alterados, recalcula
    if (Array.isArray(itens)) {
      let subtotal = 0;
      const itensProcessados: ItemPedido[] = itens.map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId);
        const precoUnit = typeof item.precoUnitario === 'number' ? item.precoUnitario : (prod?.precoRecarga || 0);
        const qtd = Number(item.quantidade) || 1;
        const itemSubtotal = precoUnit * qtd;
        subtotal += itemSubtotal;

        const precisaCasco = item.tipoVenda === 'RECARGA' && prod && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: item.id || `it_${Date.now()}_${idx}`,
          produtoId: item.produtoId,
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
      pedido.subtotal = subtotal;
    }

    if (typeof taxaEntrega === 'number') pedido.taxaEntrega = Math.max(0, taxaEntrega);
    if (typeof desconto === 'number') pedido.desconto = Math.max(0, desconto);
    pedido.total = Math.max(0, pedido.subtotal + pedido.taxaEntrega - pedido.desconto);

    if (formaPagamentoPrevista) pedido.formaPagamentoPrevista = formaPagamentoPrevista;
    if (pagamentosPrevistos !== undefined) pedido.pagamentosPrevistos = pagamentosPrevistos;
    if (formaPagamentoRealizada) pedido.formaPagamentoRealizada = formaPagamentoRealizada;
    if (pagamentosRealizados !== undefined) pedido.pagamentosRealizados = pagamentosRealizados;
    if (trocoPara !== undefined) {
      pedido.trocoPara = pedido.formaPagamentoPrevista === 'DINHEIRO' && trocoPara ? Number(trocoPara) : undefined;
    }
    if (valorRecebido !== undefined) pedido.valorRecebido = valorRecebido ? Number(valorRecebido) : undefined;
    if (observacoes !== undefined) pedido.observacoes = observacoes;
    if (tipoEntrega !== undefined) pedido.tipoEntrega = tipoEntrega;
    if (pedido.tipoEntrega === 'RETIRADA_BALCAO') {
      pedido.taxaEntrega = 0;
      pedido.total = Math.max(0, pedido.subtotal - pedido.desconto);
    }
    if (dataHoraEntregaAgendada !== undefined) pedido.dataHoraEntregaAgendada = dataHoraEntregaAgendada;
    if (previsaoMinutos !== undefined) pedido.previsaoMinutos = previsaoMinutos;

    // Atualização de status e entregador
    const statusAnterior = pedido.status;
    const entregadorAnteriorId = pedido.entregadorId;

    const empEditId = getTargetEmpresaId(req) || pedido.empresaId || 'emp1';
    const empEdit = empresas.find((e) => e.id === empEditId);
    const exigeTurnoAtivo = empresaPossuiModulo(empEdit, 'frota_jornadas');
    if (exigeTurnoAtivo && entregadorId && (status === 'EM_ROTA' || pedido.status === 'EM_ROTA')) {
      await getFreshTurnos();
      const turnoAtivo = turnos.find((t) => t.entregadorId === entregadorId && t.status === 'EM_ANDAMENTO');
      if (!turnoAtivo) {
        return res.status(400).json({
          error: `O entregador selecionado não possui um turno aberto no momento. O operador/caixa só pode despachar pedidos para entregadores com turno ativo em andamento.`,
        });
      }
    }

    if (status && status !== pedido.status) {
      if (
        (status === 'ENTREGUE' || status === 'CONCLUIDO') ||
        (statusAnterior === 'ENTREGUE' || statusAnterior === 'CONCLUIDO')
      ) {
        return res.status(400).json({
          error: 'Transições envolvendo ENTREGUE/CONCLUÍDO devem ser feitas pelos fluxos de Baixa, Estorno ou Acerto de Caixa.',
        });
      }
      if (status === 'CANCELADO') {
        pedido.status = 'CANCELADO';
        reverterEfeitosPedidoAoCancelar(
          pedido,
          statusAnterior,
          (req as any).user?.nome || 'Gerente / Edição'
        );
      } else {
        if (status === 'EM_ROTA' && (statusAnterior === 'PENDENTE' || statusAnterior === 'DEVOLVIDO_CORRECAO')) {
          pedido.itens.forEach((it) => {
            registrarMovimentacaoEstoque({
              produtoId: it.produtoId,
              tipoMovimentacao: 'DESPACHO_ROTA',
              deltaCheio: -it.quantidade,
              deltaVazio: 0,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: entregadorId || pedido.entregadorId,
              usuarioResponsavel: (req as any).user?.nome || 'Gerente / Edição',
              motivo: `Despacho via edição do pedido ${pedido.codigo}`,
            });
          });
          if (!pedido.despachadoEm) pedido.despachadoEm = new Date().toISOString();
        } else if (status === 'PENDENTE' && statusAnterior === 'EM_ROTA') {
          pedido.itens.forEach((it) => {
            registrarMovimentacaoEstoque({
              produtoId: it.produtoId,
              tipoMovimentacao: 'RETORNO_ROTA',
              deltaCheio: it.quantidade,
              deltaVazio: 0,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: pedido.entregadorId,
              usuarioResponsavel: (req as any).user?.nome || 'Gerente / Edição',
              motivo: `Retorno para base via edição do pedido ${pedido.codigo}`,
            });
          });
        }
        pedido.status = status;
      }
    }

    if (entregadorId !== undefined) {
      if (!entregadorId || entregadorId === '') {
        pedido.entregadorId = undefined;
        pedido.entregadorNome = undefined;
      } else {
        const ent = entregadores.find((e) => e.id === entregadorId);
        if (ent) {
          pedido.entregadorId = ent.id;
          pedido.entregadorNome = `${ent.nome} (${ent.veiculo})`;
        }
      }
    }

    sincronizarContagemEntregadores([entregadorAnteriorId, pedido.entregadorId]);

    pedido.versao += 1;

    if (motivoAjuste) {
      const dataHoraStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const registroAudit = `\n[Ajuste Gerencial ${dataHoraStr}]: ${motivoAjuste}`;
      pedido.observacoes = (pedido.observacoes || '') + registroAudit;
    }

    console.log(`[Gerência] Pedido ${pedido.codigo} atualizado pelo gerente.`);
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
            itens: pedido.itens,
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
            observacoes: pedido.observacoes,
            versao: pedido.versao,
         }).eq('id', pedido.id);
      }
    } catch(e) {}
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

    const statusAnterior = pedido.status;
    pedido.status = 'CANCELADO';
    pedido.versao += 1;

    reverterEfeitosPedidoAoCancelar(
      pedido,
      statusAnterior,
      (req as any).user?.nome || 'Gerente / Balcão'
    );
    sincronizarContagemEntregadores([pedido.entregadorId]);

    const registroCancel = `\n[CANCELADO GERENTE ${new Date().toLocaleTimeString()}]: ${motivo || 'Cancelado pelo gerente'}`;
    pedido.observacoes = (pedido.observacoes || '') + registroCancel;

    if (pedido.entregadorId) {
      dispararNotificacaoPush({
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
          observacoes: pedido.observacoes,
        }).eq('id', pedido.id);
      }
    } catch(e: any) {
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
    if (pedido.status !== 'CANCELADO') {
      return res.status(400).json({ error: 'Apenas pedidos cancelados podem ser reabertos.' });
    }

    pedido.status = 'PENDENTE';
    pedido.entregadorId = undefined;
    pedido.entregadorNome = undefined;
    pedido.versao += 1;
    pedido.observacoes = (pedido.observacoes || '') + `\n[REABERTO GERENTE ${new Date().toLocaleTimeString()}]`;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          status: pedido.status,
          entregador_id: null,
          entregador_nome: null,
          despachado_em: null,
          entregue_em: null,
          concluido_em: null,
          versao: pedido.versao,
          observacoes: pedido.observacoes,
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

    const [removido] = pedidos.splice(index, 1);
    try {
      const supabase = getSupabase();
      if (supabase) {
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
        emitidoPorId,
        emitidoPorNome,
        emitidoPorPerfil,
      } = req.body;

      let cliente = clientes.find((c) => c.id === clienteId && belongsToTenant(c.empresaId, empId));
      if (!cliente && clienteNovo) {
        const bairro = bairros.find((b) => b.id === clienteNovo.bairroId && (b.empresaId || 'emp1') === empId) || bairros.find((b) => (b.empresaId || 'emp1') === empId) || bairros[0];
        cliente = {
          id: `c_${Date.now()}`,
          empresaId: empId,
          nome: clienteNovo.nome,
          telefone: String(clienteNovo.telefone || '').trim() || '(00) 00000-0000',
          cpfCnpj: clienteNovo.cpfCnpj || '',
          email: clienteNovo.email || '',
          cep: clienteNovo.cep || '',
          endereco: String(clienteNovo.endereco || '').trim() || 'Não informado',
          numero: String(clienteNovo.numero || '').trim() || 'S/N',
          complemento: clienteNovo.complemento || '',
          bairroId: bairro ? bairro.id : 'b1',
          bairroNome: bairro ? bairro.nome : 'Centro',
          cidade: clienteNovo.cidade || empAtual?.cidade || 'São Paulo',
          estado: clienteNovo.estado || empAtual?.estado || 'SP',
          referencia: clienteNovo.referencia || '',
          lat: clienteNovo.lat || -23.55052 + (Math.random() - 0.5) * 0.02,
          lng: clienteNovo.lng || -46.633308 + (Math.random() - 0.5) * 0.02,
          saldoDevedor: 0,
          limiteCredito: clienteNovo.limiteCredito ?? null,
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
              cpf_cnpj: cliente.cpfCnpj || null,
              email: cliente.email || null,
              cep: cliente.cep || null,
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
              vasilhames_pendentes: cliente.vasilhamesPendentes,
              vasilhames_com_cliente: cliente.vasilhamesComCliente,
              limite_credito: cliente.limiteCredito,
              status: 'ATIVO'
            }]);
          }
        } catch (e) {}
      } else if (cliente) {
        cliente.totalPedidos += 1;
        const supabase = getSupabase();
        if (supabase) {
          Promise.resolve(
            supabase.from('clientes').update({ total_pedidos: cliente.totalPedidos }).eq('id', cliente.id)
          ).catch(() => {});
        }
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

      for (const item of itens || []) {
        const prodCheck = produtos.find((p) => p.id === item.produtoId && belongsToTenant(p.empresaId, empId));
        if (!prodCheck) {
          return res.status(400).json({ error: `Produto inválido ou não pertence à empresa (${item.produtoId}).` });
        }
      }

      let subtotal = 0;
      const itensProcessados: ItemPedido[] = (itens || []).map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId && belongsToTenant(p.empresaId, empId));
        const precoUnit =
          item.tipoVenda === 'COMPLETO' && prod?.permiteVendaCasco
            ? prod.precoCompleto
            : prod?.precoRecarga || 0;
        const itemSubtotal = precoUnit * item.quantidade;
        subtotal += itemSubtotal;

        const precisaCasco = item.tipoVenda === 'RECARGA' && prod && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: `it_${Date.now()}_${idx}`,
          produtoId: item.produtoId,
          nomeProduto: prod?.nome || 'Item',
          categoria: prod?.categoria || 'OUTROS',
          tipoVasilhame: prod?.tipoVasilhame || 'NENHUM',
          tipoVenda: item.tipoVenda,
          quantidade: item.quantidade,
          precoUnitario: precoUnit,
          subtotal: itemSubtotal,
          vasilhamesRecolhidosEsperados: precisaCasco ? item.quantidade : 0,
          vasilhamesRecolhidosReais: isRetiradaBalcao && precisaCasco ? item.quantidade : 0,
        };
      });

      const descontoSeguro = Math.max(0, Number(desconto) || 0);
      const total = Math.max(0, subtotal + taxaEntrega - descontoSeguro);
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

      const caixaAtivoPedido = isRetiradaBalcao
        ? caixasBalcao.find((c) => (c.empresaId || 'emp1') === empId && c.status === 'ABERTO')
        : undefined;
      const rastreioTokenNovo = !isRetiradaBalcao ? crypto.randomBytes(8).toString('hex') : undefined;

      const novoPedido: Pedido = {
        id: `ped_${Date.now()}`,
        empresaId: empId,
        codigo: codigoPedido,
        clienteId: cliente.id,
        cliente,
        status: isRetiradaBalcao ? 'CONCLUIDO' : 'PENDENTE',
        itens: itensProcessados,
        subtotal,
        taxaEntrega,
        desconto,
        total,
        formaPagamentoPrevista: formaPrincipalResolvida,
        pagamentosPrevistos: pagamentosPrevistos && pagamentosPrevistos.length > 0 ? pagamentosPrevistos : undefined,
        ...(isRetiradaBalcao
          ? {
              formaPagamentoRealizada: formaPrincipalResolvida,
              pagamentosRealizados: pagamentosListaResolvida,
              valorRecebido: total,
              entregueEm: agoraIso,
            }
          : {}),
        trocoPara: trocoPara ? Number(trocoPara) : undefined,
        observacoes,
        tipoEntrega: isRetiradaBalcao ? 'RETIRADA_BALCAO' : tipoEntrega,
        dataHoraEntregaAgendada,
        previsaoMinutos: prazoPedido,
        emitidoPorId: (req as any).user?.id || emitidoPorId || 'u3',
        emitidoPorNome: (req as any).user?.nome || emitidoPorNome || 'Atendente PDV',
        emitidoPorPerfil: (req as any).user?.perfil || emitidoPorPerfil || 'ATENDENTE_PDV',
        rastreioToken: rastreioTokenNovo,
        etapaRota: isRetiradaBalcao ? 'ENTREGUE' : 'AGUARDANDO',
        caixaBalcaoId: caixaAtivoPedido?.id,
        criadoEm: agoraIso,
        sincronizado: true,
        versao: 1,
      };

      const possuiPix =
        formaPrincipalResolvida === 'PIX' ||
        pagamentosListaResolvida.some((pg: any) => pg.forma === 'PIX');
      if (possuiPix) {
        const pixGerado = gerarPixParaPedido(novoPedido, empAtual);
        if (pixGerado) {
          novoPedido.pixTxid = pixGerado.txid;
          novoPedido.pixCopiaCola = pixGerado.copiaCola;
          novoPedido.pixStatus = 'AGUARDANDO';
        }
      }

      if (isRetiradaBalcao) {
        // Baixa estoque imediatamente no balcão (cheio sai, vazio entra quando for recarga de casco)
        itensProcessados.forEach((it) => {
          const retornaCascoVazio = it.tipoVenda === 'RECARGA' && it.tipoVasilhame !== 'NENHUM';
          registrarMovimentacaoEstoque({
            produtoId: it.produtoId,
            tipoMovimentacao: 'SAIDA_VENDA',
            deltaCheio: -it.quantidade,
            deltaVazio: retornaCascoVazio ? it.quantidade : 0,
            pedidoId: novoPedido.id,
            pedidoCodigo: novoPedido.codigo,
            usuarioResponsavel: novoPedido.emitidoPorNome,
            motivo: `Venda Balcão / Retirada (${novoPedido.codigo})`,
          });
        });

        // Lança fiado no saldo devedor do cliente se aplicável
        const valorFiado = pagamentosListaResolvida
          .filter((p: any) => p.forma === 'A_PRAZO_FIADO')
          .reduce((acc: number, p: any) => acc + (Number(p.valor) || 0), 0);
        if (valorFiado > 0) {
          cliente.saldoDevedor = Number(((cliente.saldoDevedor || 0) + valorFiado).toFixed(2));
          persistirFinanceiroCliente(cliente);
        }
        aplicarCashbackNoPedido(novoPedido);
      }

      pedidos.unshift(novoPedido);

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
            total: novoPedido.total,
            forma_pagamento: novoPedido.formaPagamentoPrevista,
            forma_pagamento_prevista: novoPedido.formaPagamentoPrevista,
            pagamentos_previstos: novoPedido.pagamentosPrevistos || [],
            forma_pagamento_realizada: novoPedido.formaPagamentoRealizada || null,
            pagamentos_realizados: novoPedido.pagamentosRealizados || null,
            valor_recebido: novoPedido.valorRecebido ?? null,
            entregue_em: novoPedido.entregueEm || null,
            troco_para: novoPedido.trocoPara || null,
            observacoes: novoPedido.observacoes || '',
            emitido_por_id: novoPedido.emitidoPorId || null,
            emitido_por_nome: novoPedido.emitidoPorNome || null,
            emitido_por_perfil: novoPedido.emitidoPorPerfil || null,
            tipo_entrega: novoPedido.tipoEntrega || 'IMEDIATA',
            data_hora_entrega_agendada: novoPedido.dataHoraEntregaAgendada || null,
            tempo_estimado_min: novoPedido.previsaoMinutos || 30,
            rastreio_token: novoPedido.rastreioToken || null,
            etapa_rota: novoPedido.etapaRota || null,
            pix_txid: novoPedido.pixTxid || null,
            pix_copia_cola: novoPedido.pixCopiaCola || null,
            pix_status: novoPedido.pixStatus || null,
            caixa_balcao_id: novoPedido.caixaBalcaoId || null,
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
        }
      } catch (err: any) {
        console.warn('[Supabase Sync] Erro pedido:', err?.message || err);
        novoPedido.sincronizado = false;
      }

      res.status(201).json(novoPedido);
    } catch (error: any) {
      console.error('Erro ao criar pedido:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // 7.1 Devolução do Pedido pelo Entregador para Correção pelo Emitente
  app.post('/api/entregador/devolver-pedido', async (req: any, res) => {
    const { pedidoId, entregadorId, motivoDevolucao, observacao } = req.body;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === pedidoId);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const permsDevolucao = req.effectivePermissions || resolveEffectivePermissions(req.user);
    const podeDevolver =
      req.isSuperAdmin ||
      req.user?.perfil === 'ADMIN' ||
      permsDevolucao.devolverPedidos ||
      permsDevolucao.despacharPedidos ||
      permsDevolucao.editarPedidos ||
      isAuthorizedForEntregador(req, pedido.entregadorId || entregadorId);
    if (!podeDevolver) {
      return res.status(403).json({ error: 'Você não possui permissão para devolver este pedido.' });
    }
    if (pedido.status !== 'EM_ROTA') {
      return res.status(400).json({ error: `Apenas pedidos EM ROTA podem ser devolvidos (status atual: ${pedido.status}).` });
    }

    const entregador = entregadores.find((e) => e.id === entregadorId) || {
      id: entregadorId || 'e1',
      nome: 'Entregador',
      veiculo: 'Moto',
    };

    // Estorna itens de volta ao estoque da base com registro no Ledger
    pedido.itens.forEach((item) => {
      const prod = produtos.find((pr) => pr.id === item.produtoId);
      if (prod) {
        registrarMovimentacaoEstoque({
          produtoId: prod.id,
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
    });

    pedido.status = 'DEVOLVIDO_CORRECAO';
    pedido.devolvidoParaCorrecao = true;
    pedido.motivoDevolucao = motivoDevolucao || 'Pedido devolvido pelo entregador para correção.';
    pedido.devolvidoEm = new Date().toISOString();
    pedido.devolvidoPorId = entregador.id;
    pedido.devolvidoPorNome = entregador.nome;
    pedido.versao += 1;

    const dataHoraStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const registroDevolucao = `\n[DEVOLVIDO P/ CORREÇÃO ${dataHoraStr} por ${entregador.nome}]: Motivo: ${pedido.motivoDevolucao}${
      observacao ? ` • Obs: ${observacao}` : ''
    }`;
    pedido.observacoes = (pedido.observacoes || '') + registroDevolucao;

    // Atualiza contagem do entregador
    const entObj = entregadores.find((e) => e.id === entregador.id);
    if (entObj) {
      entObj.pedidosAtivosCount = pedidos.filter(
        (p) => p.entregadorId === entObj.id && (p.status === 'EM_ROTA' || p.status === 'ENTREGUE')
      ).length;
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        const promises: Promise<any>[] = [
          supabase.from('pedidos').update({
            status: pedido.status,
            devolvido_para_correcao: pedido.devolvidoParaCorrecao,
            motivo_devolucao: pedido.motivoDevolucao,
            observacao_devolucao: observacao || null,
            devolvido_em: pedido.devolvidoEm,
            devolvido_por_id: pedido.devolvidoPorId,
            devolvido_por_nome: pedido.devolvidoPorNome,
            observacoes: pedido.observacoes,
            versao: pedido.versao,
          }).eq('id', pedido.id)
        ];

        // Atualiza estoque devolvido
        pedido.itens.forEach((item) => {
          const prod = produtos.find((pr) => pr.id === item.produtoId);
          if (prod) {
            promises.push(
              supabase.from('produtos').update({
                estoque_cheio: prod.estoqueCheio,
                estoque_atual: prod.estoqueCheio,
              }).eq('id', prod.id)
            );
          }
        });

        if (entObj) {
          promises.push(
            supabase.from('entregadores').update({ pedidos_ativos_count: entObj.pedidosAtivosCount }).eq('id', entObj.id)
          );
        }

        await Promise.allSettled(promises);
      }
    } catch(e: any) {
      console.warn('[Supabase Devolver] Erro:', e?.message || e);
    }

    console.log(`[Devolução] Pedido ${pedido.codigo} devolvido por ${entregador.nome}: ${motivoDevolucao}`);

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
    if (pedido.status !== 'DEVOLVIDO_CORRECAO' && !pedido.devolvidoParaCorrecao) {
      return res.status(400).json({ error: `Apenas pedidos devolvidos para correção podem ser reenviados (status atual: ${pedido.status}).` });
    }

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

    if (cliente) {
      pedido.cliente = { ...pedido.cliente, ...cliente };
      const cliIdx = clientes.findIndex((c) => c.id === pedido.clienteId);
      if (cliIdx !== -1) {
        clientes[cliIdx] = { ...clientes[cliIdx], ...cliente };
      }
    }

    if (Array.isArray(itens)) {
      let subtotal = 0;
      pedido.itens = itens.map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId);
        const precoUnit = typeof item.precoUnitario === 'number' ? item.precoUnitario : (prod?.precoRecarga || 0);
        const qtd = Number(item.quantidade) || 1;
        const itemSubtotal = precoUnit * qtd;
        subtotal += itemSubtotal;
        const precisaCasco = item.tipoVenda === 'RECARGA' && prod && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: item.id || `it_${Date.now()}_${idx}`,
          produtoId: item.produtoId,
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
      pedido.subtotal = subtotal;
    }

    if (typeof taxaEntrega === 'number') pedido.taxaEntrega = Math.max(0, taxaEntrega);
    if (typeof desconto === 'number') pedido.desconto = Math.max(0, desconto);
    pedido.total = Math.max(0, pedido.subtotal + pedido.taxaEntrega - pedido.desconto);

    if (formaPagamentoPrevista) pedido.formaPagamentoPrevista = formaPagamentoPrevista;
    if (trocoPara !== undefined) pedido.trocoPara = trocoPara ? Number(trocoPara) : undefined;
    if (observacoes !== undefined) pedido.observacoes = observacoes;

    pedido.devolvidoParaCorrecao = false;
    pedido.versao += 1;

    const dataHoraStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const logCorrecao = `\n[CORRIGIDO PELO EMITENTE ${dataHoraStr} (${corrigidoPorNome || 'Atendente'})]: Dados ajustados e liberados.`;
    pedido.observacoes = (pedido.observacoes || '') + logCorrecao;

    if (despacharDireto && entregadorId) {
      const empReenvio = empresas.find((e) => e.id === (pedido.empresaId || empId || 'emp1'));
      const exigeTurnoReenvio = empresaPossuiModulo(empReenvio, 'frota_jornadas');
      if (exigeTurnoReenvio) {
        await getFreshTurnos();
        const temTurno = turnos.some((t) => t.entregadorId === entregadorId && t.status === 'EM_ANDAMENTO');
        if (!temTurno) {
          return res.status(400).json({ error: 'O entregador selecionado não possui turno aberto para despacho direto.' });
        }
      }
      const ent = entregadores.find((e) => e.id === entregadorId);
      if (ent) {
        pedido.entregadorId = ent.id;
        pedido.entregadorNome = `${ent.nome} (${ent.veiculo})`;
        pedido.status = 'EM_ROTA';
        pedido.despachadoEm = new Date().toISOString();
        pedido.itens.forEach((it) => {
          registrarMovimentacaoEstoque({
            produtoId: it.produtoId,
            tipoMovimentacao: 'DESPACHO_ROTA',
            deltaCheio: -it.quantidade,
            deltaVazio: 0,
            pedidoId: pedido.id,
            pedidoCodigo: pedido.codigo,
            entregadorId: ent.id,
            entregadorNome: ent.nome,
            usuarioResponsavel: corrigidoPorNome || 'Atendente',
            motivo: `Reenvio direto em rota do pedido ${pedido.codigo}`,
          });
        });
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

    try {
      const supabase = getSupabase();
      if (supabase) {
        const promises: Promise<any>[] = [
          supabase.from('pedidos').update({
            status: pedido.status,
            entregador_id: pedido.entregadorId || null,
            subtotal: pedido.subtotal,
            taxa_entrega: pedido.taxaEntrega,
            desconto: pedido.desconto,
            total: pedido.total,
            forma_pagamento_prevista: pedido.formaPagamentoPrevista,
            troco_para: pedido.trocoPara,
            observacoes: pedido.observacoes,
            devolvido_para_correcao: false,
            despachado_em: pedido.despachadoEm || null,
            versao: pedido.versao,
          }).eq('id', pedido.id)
        ];

        if (pedido.status === 'EM_ROTA') {
          pedido.itens.forEach((it) => {
            const pr = produtos.find((p) => p.id === it.produtoId);
            if (pr) {
              promises.push(supabase.from('produtos').update({ estoque_cheio: pr.estoqueCheio }).eq('id', pr.id));
            }
          });
        }

        await Promise.allSettled(promises);
      }
    } catch (e: any) {
      console.warn('[Supabase Corrigir] Erro:', e?.message || e);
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
    const entregador = entregadores.find((e) => e.id === entregadorId && (!empId || (e.empresaId || 'emp1') === empId));

    if (!entregador) {
      return res.status(404).json({ error: 'Entregador não encontrado' });
    }

    const empDespacho = empresas.find((e) => e.id === (empId || entregador.empresaId || 'emp1'));
    const exigeTurnoAtivo = empresaPossuiModulo(empDespacho, 'frota_jornadas');

    // Regra: Quando o módulo de frota/jornadas está ativo, exige entregador com turno aberto
    if (exigeTurnoAtivo) {
      await getFreshTurnos();
      const turnoAtivo = turnos.find(
        (t) =>
          t.entregadorId === entregador.id &&
          t.status === 'EM_ANDAMENTO' &&
          (!empId || (t.empresaId || 'emp1') === empId)
      );
      if (!turnoAtivo) {
        return res.status(400).json({
          error: `O entregador "${entregador.nome}" não possui um turno aberto no momento. O atendente de caixa só pode escolher e despachar pedidos para entregadores que estiverem com turno aberto.`,
        });
      }
    }

    const antecedencia = minutosAntecedenciaAgenda(empDespacho);
    const selecionados = pedidos.filter(
      (p) => targetIds.includes(p.id) && (!empId || (p.empresaId || 'emp1') === empId)
    );
    const statusInvalidos = selecionados.filter((p) => p.status === 'CANCELADO' || p.status === 'ENTREGUE' || p.status === 'CONCLUIDO');
    if (statusInvalidos.length > 0) {
      return res.status(400).json({
        error: `Pedido ${statusInvalidos[0].codigo} está com status ${statusInvalidos[0].status} e não pode ser despachado.`,
      });
    }
    const foraDaJanela = selecionados.filter((p) => !pedidoDentroDaJanela(p, Date.now(), antecedencia));
    if (foraDaJanela.length > 0) {
      return res.status(400).json({
        error: `Pedido ${foraDaJanela[0].codigo} ainda está fora da janela de despacho (${antecedencia} min antes do horário agendado).`,
      });
    }
    const cargaAberta = pedidos
      .filter(
        (p) =>
          p.entregadorId === entregador.id &&
          (p.status === 'EM_ROTA' || p.status === 'ENTREGUE') &&
          (!empId || (p.empresaId || 'emp1') === empId)
      )
      .reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), { P13: 0, P20L: 0, P45: 0 });
    const cargaNova = selecionados.reduce((acc, p) => somarCarga(acc, cargaDeItens(p.itens)), cargaAberta);
    const avisoCapacidade = excessoDeCapacidade(cargaNova, entregador);
    if (avisoCapacidade && empDespacho?.configuracoes?.bloquearDespachoAcimaCapacidade) {
      return res.status(400).json({ error: avisoCapacidade });
    }

    const pedidosAtualizados: Pedido[] = [];

    pedidos.forEach((p) => {
      if (targetIds.includes(p.id) && (!empId || (p.empresaId || 'emp1') === empId)) {
        const statusAnterior = p.status;
        p.entregadorId = entregador.id;
        p.entregadorNome = `${entregador.nome} (${entregador.veiculo})`;
        p.status = 'EM_ROTA';
        p.despachadoEm = new Date().toISOString();
        p.despachadoPor = despachadoPor || 'Gerência';
        p.devolvidoParaCorrecao = false;
        p.versao += 1;

        // Deduz estoque cheio na base APENAS se o pedido estava PENDENTE ou DEVOLVIDO_CORRECAO
        // (Evita deduzir estoque em duplicidade caso o pedido já estivesse em rota e esteja apenas sendo reatribuído)
        if (statusAnterior === 'PENDENTE' || statusAnterior === 'DEVOLVIDO_CORRECAO') {
          p.itens.forEach((item) => {
            const prod = produtos.find((pr) => pr.id === item.produtoId);
            if (prod) {
              registrarMovimentacaoEstoque({
                produtoId: prod.id,
                tipoMovimentacao: 'DESPACHO_ROTA',
                deltaCheio: -item.quantidade,
                deltaVazio: 0,
                pedidoId: p.id,
                pedidoCodigo: p.codigo,
                entregadorId: entregador.id,
                entregadorNome: entregador.nome,
                motivo: `Despacho em rota no pedido ${p.codigo} para o entregador ${entregador.nome}`,
                usuarioResponsavel: despachadoPor || 'Gerência',
              });
            }
          });
        }

        pedidosAtualizados.push(p);
      }
    });

    entregador.status = 'EM_ROTA';
    entregador.pedidosAtivosCount = pedidos.filter(
      (p) => (!empId || (p.empresaId || 'emp1') === empId) && p.entregadorId === entregador.id && p.status === 'EM_ROTA'
    ).length;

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
              despachado_em: p.despachadoEm,
              despachado_por: p.despachadoPor,
              devolvido_para_correcao: p.devolvidoParaCorrecao,
              versao: p.versao,
            }).eq('id', p.id)
          );

          p.itens.forEach((item) => {
            const prod = produtos.find((pr) => pr.id === item.produtoId);
            if (prod) {
              promises.push(
                supabase.from('produtos').update({ estoque_cheio: prod.estoqueCheio }).eq('id', prod.id)
              );
            }
          });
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
  app.post('/api/push/inscrever', requireModule('app_entregador_gps'), async (req: any, res) => {
    const empId = getTargetEmpresaId(req);
    const { entregadorId, endpoint, p256dh, authKey, plataforma, userAgent } = req.body;
    if (!entregadorId || !endpoint) {
      return res.status(400).json({ error: 'entregadorId e endpoint são obrigatórios' });
    }
    const ent = entregadores.find((e) => e.id === entregadorId);
    if (ent && !belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (!isAuthorizedForEntregador(req, entregadorId)) {
      return res.status(403).json({ error: 'Acesso negado: inscrição permitida apenas para seu vínculo de entregador.' });
    }

    // Remove subscrição anterior duplicada se houver
    pushSubscriptions = pushSubscriptions.filter((s) => s.endpoint !== endpoint);

    const novaSub: PushSubscriptionData = {
      id: `sub_${Date.now()}`,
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

    // Tenta persistir no Supabase resolvendo conflito pela coluna UNIQUE endpoint
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('push_subscriptions').upsert(
          [
            {
              id: novaSub.id,
              entregador_id: entregadorId,
              endpoint,
              p256dh,
              auth_key: authKey,
              user_agent: userAgent,
              plataforma: plataforma || 'WEB',
              ativo: true,
              atualizado_em: new Date().toISOString(),
            },
          ],
          { onConflict: 'endpoint' }
        );
      }
    } catch (e) {
      // Ignora erro em modo offline/demo
    }

    console.log(`[Push] Dispositivo registrado com sucesso para entregador ${entregadorId}`);
    res.json({ sucesso: true, subscription: novaSub });
  });
// Obter Histórico de Notificações Push do Entregador
  app.get('/api/push/historico/:entregadorId', requireModule('app_entregador_gps'), (req: any, res) => {
    const { entregadorId } = req.params;
    const empId = getTargetEmpresaId(req);
    const ent = entregadores.find((e) => e.id === entregadorId);
    if (ent && !belongsToTenant(ent.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado: este entregador pertence a outra empresa.' });
    }
    if (!isAuthorizedForEntregador(req, entregadorId)) {
      return res.status(403).json({ error: 'Acesso negado ao histórico de notificações deste entregador.' });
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
    }
    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('notificacoes_push').update({ lida: true }).eq('id', id);
      }
    } catch {}
    res.json({ sucesso: true });
  });

  // Stream Server-Sent Events (SSE) para Notificações em Tempo Real no Navegador
  app.get('/api/push/stream', requireModule('app_entregador_gps'), (req: any, res) => {
    const entregadorId = req.query.entregadorId as string;
    const empresaId = getTargetEmpresaId(req) || undefined;
    if (entregadorId && !isAuthorizedForEntregador(req, entregadorId)) {
      return res.status(403).json({ error: 'Acesso negado ao stream de notificações deste entregador.' });
    }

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
  app.get('/api/entregador/:id/carga', requireModule('app_entregador_gps'), async (req: any, res) => {
    await Promise.all([getFreshEntregadores(), getFreshPedidos(), getFreshProdutos()]);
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
      return res.status(403).json({ error: 'Acesso negado à carga deste entregador.' });
    }

    const entEmpId = entregador.empresaId || empId || 'emp1';
    entregador.ultimaSincronizacao = new Date().toISOString();

    // Filtra pedidos em rota, já entregues ou concluídos no turno ativo (isolado por tenant)
    const pedidosCarga = pedidos.filter(
      (p) =>
        belongsToTenant(p.empresaId, entEmpId) &&
        p.entregadorId === id &&
        (p.status === 'EM_ROTA' || p.status === 'ENTREGUE' || p.status === 'CONCLUIDO')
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
  app.post('/api/entregador/sincronizar-baixas', requireModule('app_entregador_gps'), async (req: any, res) => {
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
    if (entregadorId && !isAuthorizedForEntregador(req, entregadorId)) {
      return res.status(403).json({ error: 'Acesso negado para sincronizar baixas deste entregador.' });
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
            const syncEmpId = pedido.empresaId || empId;
            const prodAlvo =
              produtos.find((pr) => belongsToTenant(pr.empresaId, syncEmpId) && pr.id === c.produtoId) ||
              produtos.find(
                (pr) =>
                  belongsToTenant(pr.empresaId, syncEmpId) &&
                  c.tipoVasilhame !== 'NENHUM' &&
                  pr.tipoVasilhame === c.tipoVasilhame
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
              pedido.cliente.vasilhamesPendentes = { P13: 0, P20L: 0, P45: 0 };
            }
            if (c.tipoVasilhame === 'P13' || c.nomeCasco.toUpperCase().includes('P13') || c.nomeCasco.toUpperCase().includes('13KG')) {
              pedido.cliente.vasilhamesPendentes.P13 = (pedido.cliente.vasilhamesPendentes.P13 || 0) + qtdPendente;
            } else if (c.tipoVasilhame === 'P20L' || c.nomeCasco.toUpperCase().includes('20L') || c.nomeCasco.toUpperCase().includes('GALÃO')) {
              pedido.cliente.vasilhamesPendentes.P20L = (pedido.cliente.vasilhamesPendentes.P20L || 0) + qtdPendente;
            } else if (c.tipoVasilhame === 'P45' || c.nomeCasco.toUpperCase().includes('P45') || c.nomeCasco.toUpperCase().includes('45KG')) {
              pedido.cliente.vasilhamesPendentes.P45 = (pedido.cliente.vasilhamesPendentes.P45 || 0) + qtdPendente;
            }

            const cliNaMemoria = clientes.find((cli) => cli.id === pedido.clienteId && belongsToTenant(cli.empresaId, pedidoEmpId));
            if (cliNaMemoria) {
              cliNaMemoria.vasilhamesPendentes = { ...pedido.cliente.vasilhamesPendentes };
              cliNaMemoria.vasilhamesComCliente = { ...pedido.cliente.vasilhamesPendentes };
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
            const saldoEspelhado = unificarSaldoCasco(pedido.cliente.vasilhamesPendentes, pedido.cliente.vasilhamesPendentes);
            supabase
              .from('clientes')
              .update({
                vasilhames_pendentes: saldoEspelhado,
                vasilhames_com_cliente: saldoEspelhado,
              })
              .eq('id', pedido.cliente.id)
              .then();
          }
        }
      } catch (e) {
        console.warn('[Supabase] Fallback ao DB offline', e);
      }
    }

    const keysParaChecar = itensSincronizacao.map((it) => it.idempotencyKey).filter(Boolean);
    const keysExistentesDb = new Set<string>();
    try {
      const sbSync = getSupabase();
      if (sbSync && keysParaChecar.length > 0) {
        const { data: auditRows, error: auditErr } = await sbSync
          .from('sync_queue_audit')
          .select('idempotency_key')
          .in('idempotency_key', keysParaChecar);
        if (!auditErr && Array.isArray(auditRows)) {
          auditRows.forEach((r: any) => keysExistentesDb.add(r.idempotency_key));
        }
      }
    } catch {}

    const registrarSyncAudit = (syncItem: SyncQueueItem) => {
      const entry = {
        id: syncItem.id,
        idempotencyKey: syncItem.idempotencyKey,
        entregadorId: syncItem.entregadorId,
        pedidoId: syncItem.pedidoId,
        timestampOffline: syncItem.timestampOffline,
        timestampServidor: new Date().toISOString(),
      };
      syncAuditLog.push(entry);
      try {
        const sbSync = getSupabase();
        if (sbSync) {
          Promise.resolve(
            sbSync.from('sync_queue_audit').upsert(
              [
                {
                  id: entry.id,
                  idempotency_key: entry.idempotencyKey,
                  entregador_id: entry.entregadorId,
                  pedido_id: entry.pedidoId,
                  timestamp_offline: entry.timestampOffline,
                  timestamp_servidor: entry.timestampServidor,
                },
              ],
              { onConflict: 'idempotency_key' }
            )
          ).catch(() => {});
        }
      } catch {}
    };

    for (const syncItem of itensSincronizacao) {
      // 1. Verificar idempotência (memória + banco)
      const jaProcessado =
        keysExistentesDb.has(syncItem.idempotencyKey) ||
        syncAuditLog.some((log) => log.idempotencyKey === syncItem.idempotencyKey);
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
        if (pedido.status === 'DEVOLVIDO_CORRECAO') {
          processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
          continue;
        }
        if (pedido.status !== 'EM_ROTA') {
          processados.push({
            id: syncItem.id,
            pedidoId: syncItem.pedidoId,
            status: 'ERRO',
            erro: `Pedido ${pedido.codigo} não está EM_ROTA (status atual: ${pedido.status})`,
          });
          continue;
        }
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
                devolvido_para_correcao: pedido.devolvidoParaCorrecao,
                motivo_devolucao: pedido.motivoDevolucao,
                devolvido_em: pedido.devolvidoEm,
                versao: pedido.versao,
                observacoes: pedido.observacoes,
              })
              .eq('id', pedido.id)
              .then();
          }
        } catch {}

        registrarSyncAudit(syncItem);

        processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
        continue;
      }

      if (pedido.status === 'ENTREGUE' || pedido.status === 'CONCLUIDO') {
        registrarSyncAudit(syncItem);
        processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
        continue;
      }
      if (pedido.status !== 'EM_ROTA') {
        processados.push({
          id: syncItem.id,
          pedidoId: syncItem.pedidoId,
          status: 'ERRO',
          erro: `Pedido ${pedido.codigo} não está EM_ROTA (status atual: ${pedido.status})`,
        });
        continue;
      }

      // Executa a baixa com dinâmica de vasilhames, itens parciais e GPS
      executarBaixaInterna(pedido, syncItem.payload, syncItem.timestampOffline, true);

      // Registrar no log de auditoria (memória + Supabase)
      registrarSyncAudit(syncItem);

      processados.push({ id: syncItem.id, pedidoId: syncItem.pedidoId, status: 'OK' });
    }

    res.json({
      sucesso: true,
      timestampServidor: new Date().toISOString(),
      processados,
    });
  });

  // 10.1 BAIXA DIRETA DE PEDIDO (Via Hub / Kanban Desktop ou Web)
  app.post('/api/pedidos/:id/baixa', async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const permsBaixa = req.effectivePermissions || resolveEffectivePermissions(req.user);
    const podeDarBaixa =
      req.isSuperAdmin ||
      req.user?.perfil === 'ADMIN' ||
      permsBaixa.despacharPedidos ||
      permsBaixa.realizarAcertoCaixa ||
      permsBaixa.emitirPedidos ||
      isAuthorizedForEntregador(req, pedido.entregadorId);
    if (!podeDarBaixa) {
      return res.status(403).json({ error: 'Você não possui permissão para dar baixa neste pedido.' });
    }
    if (pedido.status !== 'EM_ROTA') {
      return res.status(400).json({
        error: `Apenas pedidos EM ROTA podem receber baixa (status atual: ${pedido.status}).`,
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
        : [{ forma: pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista, valor: pedido.valorRecebido || pedido.total }];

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
          const prodAlvo =
            produtos.find((pr) => belongsToTenant(pr.empresaId, pedidoEmpId) && pr.id === c.produtoId) ||
            produtos.find(
              (pr) =>
                belongsToTenant(pr.empresaId, pedidoEmpId) &&
                c.tipoVasilhame !== 'NENHUM' &&
                pr.tipoVasilhame === c.tipoVasilhame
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
            pedido.cliente.vasilhamesPendentes = { P13: 0, P20L: 0, P45: 0 };
          }
          if (c.tipoVasilhame === 'P13' || c.nomeCasco.toUpperCase().includes('P13') || c.nomeCasco.toUpperCase().includes('13KG')) {
            pedido.cliente.vasilhamesPendentes.P13 = (pedido.cliente.vasilhamesPendentes.P13 || 0) + qtdPendente;
          } else if (c.tipoVasilhame === 'P20L' || c.nomeCasco.toUpperCase().includes('20L') || c.nomeCasco.toUpperCase().includes('GALÃO')) {
            pedido.cliente.vasilhamesPendentes.P20L = (pedido.cliente.vasilhamesPendentes.P20L || 0) + qtdPendente;
          } else if (c.tipoVasilhame === 'P45' || c.nomeCasco.toUpperCase().includes('P45') || c.nomeCasco.toUpperCase().includes('45KG')) {
            pedido.cliente.vasilhamesPendentes.P45 = (pedido.cliente.vasilhamesPendentes.P45 || 0) + qtdPendente;
          }

          const cliNaMemoria = clientes.find((cli) => cli.id === pedido.clienteId && belongsToTenant(cli.empresaId, pedidoEmpId));
          if (cliNaMemoria) {
            cliNaMemoria.vasilhamesPendentes = { ...pedido.cliente.vasilhamesPendentes };
            cliNaMemoria.vasilhamesComCliente = { ...pedido.cliente.vasilhamesPendentes };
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
            subtotal: pedido.subtotal,
            total: pedido.total,
            itens: pedido.itens,
            forma_pagamento_realizada: pedido.formaPagamentoRealizada,
            pagamentos_realizados: pedido.pagamentosRealizados || [],
            valor_recebido: pedido.valorRecebido,
            cascos_recolhidos: pedido.cascosRecolhidos || null,
            total_cascos_recolhidos: pedido.totalCascosRecolhidos ?? 0,
            total_cascos_pendentes: pedido.totalCascosPendentes ?? 0,
            vale_casco_gerado: Boolean(pedido.valeCascoGerado),
            cashback_ganho: pedido.cashbackGanho ?? 0,
          }).eq('id', pedido.id)
        ];

        if (pedido.cliente && pedido.cliente.vasilhamesPendentes) {
          const saldoEspelhado = unificarSaldoCasco(pedido.cliente.vasilhamesPendentes, pedido.cliente.vasilhamesPendentes);
          promises.push(
            supabase.from('clientes').update({
              vasilhames_pendentes: saldoEspelhado,
              vasilhames_com_cliente: saldoEspelhado,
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
  app.post('/api/pedidos/:id/estornar-baixa', requirePermission('realizarAcertoCaixa', 'despacharPedidos', 'editarPedidos'), async (req, res) => {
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
          cascos_recolhidos: null,
          total_cascos_recolhidos: 0,
          total_cascos_pendentes: 0,
          vale_casco_gerado: false,
          cashback_ganho: 0,
          itens: pedido.itens,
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
  app.get('/api/vasilhames/pendencias-clientes', requireModule('vasilhames'), async (req, res) => {
    await Promise.all([getFreshClientes(), getFreshPedidos()]);
    const empId = getTargetEmpresaId(req);
    const cliLista = empId ? clientes.filter((c) => (c.empresaId || 'emp1') === empId) : clientes;

    const pendentes: Array<{
      clienteId: string;
      clienteNome: string;
      telefone: string;
      endereco: string;
      tipoVasilhame: 'P13' | 'P20L' | 'P45';
      quantidadePendente: number;
      pedidosAfetados: string[];
      dataUltimaOcorrencia: string;
    }> = [];

    cliLista.forEach((c) => {
      const p13Pend = Number(c.vasilhamesPendentes?.P13 || 0);
      const p20Pend = Number(c.vasilhamesPendentes?.P20L || 0);
      const p45Pend = Number(c.vasilhamesPendentes?.P45 || 0);
      if (p13Pend <= 0 && p20Pend <= 0 && p45Pend <= 0) return;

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

      if (p45Pend > 0) {
        pendentes.push({
          clienteId: c.id,
          clienteNome: c.nome,
          telefone: c.telefone,
          endereco: enderecoFmt,
          tipoVasilhame: 'P45',
          quantidadePendente: p45Pend,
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
    } else if (tipoVasilhame === 'P45') {
      cli.vasilhamesPendentes.P45 = Math.max(0, (cli.vasilhamesPendentes.P45 || 0) - qtd);
      const prodP45 = produtos.find((p) => p.tipoVasilhame === 'P45' && (p.empresaId || 'emp1') === cliEmpId) || produtos.find((p) => p.tipoVasilhame === 'P45');
      if (prodP45) {
        registrarMovimentacaoEstoque({
          produtoId: prodP45.id,
          tipoMovimentacao: 'ENTRADA',
          deltaCheio: 0,
          deltaVazio: qtd,
          usuarioResponsavel: responsavel,
          motivo: `Devolução de vale-casco P45 na base pelo cliente ${cli.nome} (${obsTexto})`,
        });
      }
    }

    cli.vasilhamesComCliente = { ...cli.vasilhamesPendentes };
    persistirFinanceiroCliente(cli);

    res.json({ sucesso: true, mensagem: `Devolução de ${qtd}x vasilhame ${tipoVasilhame} registrada com sucesso!`, cliente: cli });
  });

  // 11. Fechamento e Acerto de Caixa do Entregador
  app.post('/api/acerto/fechamento', requireModule('acerto_financeiro'), requirePermission('realizarAcertoCaixa'), async (req, res) => {
    const {
      entregadorId,
      pedidosIds,
      totalDinheiroInformado,
      observacoes,
      cascosP13Recolhidos,
      cascosP20LRecolhidos,
      acertoParcial,
    } = req.body;
    const empId = getTargetEmpresaId(req);

    const entregador = entregadores.find((e) => e.id === entregadorId && (!empId || (e.empresaId || 'emp1') === empId));
    if (!entregador) return res.status(404).json({ error: 'Entregador não encontrado' });

    if (!Array.isArray(pedidosIds) || pedidosIds.length === 0) {
      return res.status(400).json({ error: 'Selecione ao menos um pedido entregue para realizar o acerto.' });
    }

    const pedidosFechamento = pedidos.filter(
      (p) =>
        pedidosIds.includes(p.id) &&
        p.entregadorId === entregador.id &&
        p.status === 'ENTREGUE' &&
        (!empId || (p.empresaId || 'emp1') === empId)
    );
    if (pedidosFechamento.length !== pedidosIds.length) {
      return res.status(400).json({
        error: 'Um ou mais pedidos selecionados não pertencem a este entregador ou não estão com status ENTREGUE.',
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

      const pagamentos: PagamentoItem[] =
        p.pagamentosRealizados && p.pagamentosRealizados.length > 0
          ? p.pagamentosRealizados
          : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
          ? p.pagamentosPrevistos
          : [
              {
                forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista,
                valor: p.valorRecebido || p.total,
              },
            ];

      pagamentos.forEach((pg) => {
        const f = pg.forma;
        const v = Number(pg.valor) || 0;
        if (f === 'DINHEIRO') {
          totalDinheiroEsperado += v;
        } else if (f === 'PIX') {
          totalPix += v;
        } else if (f === 'CARTAO_DEBITO') {
          totalCartaoDebito += v;
          totalCartao += v;
        } else if (f === 'CARTAO_CREDITO') {
          totalCartaoCredito += v;
          totalCartao += v;
        } else if (f === 'A_PRAZO_FIADO') {
          totalFiado += v;
        }
      });

      p.itens.forEach((it) => {
        if (it.tipoVasilhame === 'P13') {
          cascosP13Calculados += it.vasilhamesRecolhidosReais || 0;
        } else if (it.tipoVasilhame === 'P20L') {
          cascosP20LCalculados += it.vasilhamesRecolhidosReais || 0;
        }
      });
    });

    // Ajuste de cascos físicos na base apenas se houver divergência entre o físico e o registrado na rota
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
    const trocoJaPrestadoNoTurno = Boolean(
      turnoAtivo && (turnoAtivo as any).trocoInicialPrestado
    );
    const trocoInicialTurno =
      turnoAtivo && !acertoParcial && !trocoJaPrestadoNoTurno
        ? Number(turnoAtivo.trocoInicial || 0)
        : 0;
    if (turnoAtivo && trocoInicialTurno > 0) {
      (turnoAtivo as any).trocoInicialPrestado = true;
    }
    const totalDinheiroEsperadoComTroco = totalDinheiroEsperado + trocoInicialTurno;
    const diferenca = (Number(totalDinheiroInformado) || 0) - totalDinheiroEsperadoComTroco;

    // Atualiza status e contagem ativa real do entregador (suporta Sangria Parcial com pedidos EM_ROTA)
    entregador.pedidosAtivosCount = pedidos.filter(
      (p) => (!empId || (p.empresaId || 'emp1') === empId) && p.entregadorId === entregador.id && p.status === 'EM_ROTA'
    ).length;
    if (entregador.status !== 'FOLGA') {
      entregador.status = entregador.pedidosAtivosCount > 0 ? 'EM_ROTA' : 'DISPONIVEL';
    }
    entregador.totalEntregasHoje += pedidosFechamento.length;

    const fechamento: FechamentoCaixaEntregador = {
      id: `fech_${Date.now()}`,
      empresaId: empId || entregador.empresaId || 'emp1',
      entregadorId: entregador.id,
      entregadorNome: entregador.nome,
      data: new Date().toISOString(),
      pedidosIds,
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
      cascosP13Pendentes: 0,
      cascosP20LPendentes: 0,
      status: 'CONCLUIDO',
      observacoes,
    };

    fechamentos.push(fechamento);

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
          total_entregas: pedidosIds.length,
          total_dinheiro_esperado: fechamento.totalDinheiroEsperado,
          total_dinheiro_informado: fechamento.totalDinheiroInformado,
          total_pix: fechamento.totalPix,
          total_cartao: fechamento.totalCartao,
          diferenca_dinheiro: fechamento.diferenca,
          cascos_p13_recolhidos: fechamento.cascosP13Recolhidos,
          cascos_p20l_recolhidos: fechamento.cascosP20LRecolhidos,
          cascos_p13_pendentes: 0,
          cascos_p20l_pendentes: 0,
          status: fechamento.status,
          observacoes: fechamento.observacoes,
          criado_em: fechamento.data,
        };
        await supabase.from('fechamentos_caixa').insert([fechamentoDb]);

        const fechamentoPromises: Promise<any>[] = [];

        // Atualiza todos os pedidos para CONCLUIDO no Supabase
        for (const p of pedidosFechamento) {
          fechamentoPromises.push(
            supabase.from('pedidos').update({
              status: 'CONCLUIDO',
              concluido_em: p.concluidoEm,
            }).eq('id', p.id)
          );
        }

        // Atualiza status do entregador no Supabase
        fechamentoPromises.push(
          supabase.from('entregadores').update({
            status: entregador.status,
            pedidos_ativos_count: entregador.pedidosAtivosCount,
            total_entregas_hoje: entregador.totalEntregasHoje,
          }).eq('id', entregador.id)
        );

        // Atualiza vasilhames em estoque no Supabase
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
    });
  });

  // Histórico de Fechamentos de Caixa Realizados
  app.get('/api/acerto/fechamentos', requireModule('acerto_financeiro'), async (req, res) => {
    await getFreshFechamentos();
    const empId = getTargetEmpresaId(req);
    const { entregadorId } = req.query as { entregadorId?: string };
    let lista = empId ? fechamentos.filter((f) => (f.empresaId || 'emp1') === empId) : [...fechamentos];
    if (entregadorId) {
      lista = lista.filter((f) => f.entregadorId === entregadorId);
    }
    res.json(lista);
  });

  app.get('/api/acerto/historico', requireModule('acerto_financeiro'), async (req, res) => {
    await getFreshFechamentos();
    const empId = getTargetEmpresaId(req);
    const lista = empId ? fechamentos.filter((f) => (f.empresaId || 'emp1') === empId) : fechamentos;
    res.json(lista);
  });

  // 12. Balanço Geral de Vasilhames (Cheios, Vazios, Em Trânsito, Pendentes c/ Clientes)
  app.get('/api/vasilhames/balanco', requireModule('vasilhames'), async (req, res) => {
    await Promise.all([getFreshPedidos(), getFreshClientes(), getFreshProdutos()]);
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

  // 13. Download / Exibição do Script SQL (Restrito ao Super Admin)
  app.get('/api/schema/sql', (req: any, res) => {
    if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Acesso restrito ao Super Admin.' });
    }
    res.type('text/plain').send(SQL_SCHEMA_POSTGRESQL + '\n\n' + SQL_TRIGGER_ESTOQUE);
  });

  // 14. Rastreio Público do Pedido pelo Cliente (sem autenticação, token seguro)
  app.get('/api/public/rastreio/:token', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 8) {
      return res.status(404).json({ error: 'Link de rastreio inválido.' });
    }
    await Promise.all([getFreshPedidos(), getFreshEmpresas()]);
    const pedido = pedidos.find((p) => p.rastreioToken === token);
    if (!pedido) {
      return res.status(404).json({ error: 'Pedido não encontrado para este código de rastreio.' });
    }
    const emp = empresas.find((e) => e.id === (pedido.empresaId || 'emp1'));
    const primeiroNome = String(pedido.cliente?.nome || 'Cliente').trim().split(/\s+/)[0];
    res.json({
      codigo: pedido.codigo,
      status: pedido.status,
      etapaRota: pedido.etapaRota || (pedido.status === 'ENTREGUE' || pedido.status === 'CONCLUIDO' ? 'ENTREGUE' : pedido.status === 'EM_ROTA' ? 'A_CAMINHO' : 'AGUARDANDO'),
      clientePrimeiroNome: primeiroNome,
      bairroNome: pedido.cliente?.bairroNome || '',
      entregadorNome: pedido.entregadorNome ? String(pedido.entregadorNome).split('(')[0].trim() : undefined,
      previsaoMinutos: pedido.previsaoMinutos,
      criadoEm: pedido.criadoEm,
      despachadoEm: pedido.despachadoEm,
      aceitoEntregadorEm: pedido.aceitoEntregadorEm,
      chegadaClienteEm: pedido.chegadaClienteEm,
      entregueEm: pedido.entregueEm,
      concluidoEm: pedido.concluidoEm,
      pixStatus: pedido.pixStatus,
      pixCopiaCola: pedido.pixCopiaCola,
      total: pedido.pixCopiaCola ? pedido.total : undefined,
      itens: pedido.itens.map((it) => ({
        nomeProduto: it.nomeProduto,
        quantidade: it.quantidade,
        tipoVenda: it.tipoVenda,
      })),
      empresa: {
        nomeFantasia: emp?.nomeFantasia || 'Disk Entrega',
        telefone: emp?.telefone || '',
      },
    });
  });

  // 15. PIX BR Code Dinâmico e Confirmação Manual
  app.post('/api/pedidos/:id/gerar-pix', async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const perms = req.effectivePermissions || resolveEffectivePermissions(req.user);
    const permitido =
      req.isSuperAdmin ||
      req.user?.perfil === 'ADMIN' ||
      perms.emitirPedidos ||
      perms.realizarAcertoCaixa ||
      perms.despacharPedidos ||
      isAuthorizedForEntregador(req, pedido.entregadorId);
    if (!permitido) {
      return res.status(403).json({ error: 'Sem permissão para gerar PIX deste pedido.' });
    }

    await getFreshEmpresas();
    const emp = empresas.find((e) => e.id === (pedido.empresaId || empId || 'emp1'));
    const pixGerado = gerarPixParaPedido(pedido, emp);
    if (!pixGerado) {
      return res.status(400).json({
        error: 'Configure a Chave PIX da empresa em Cadastros -> Regras Operacionais antes de gerar o QR Code.',
      });
    }

    pedido.pixTxid = pixGerado.txid;
    pedido.pixCopiaCola = pixGerado.copiaCola;
    pedido.pixStatus = pedido.pixStatus === 'PAGO' ? 'PAGO' : 'AGUARDANDO';
    pedido.versao += 1;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          pix_txid: pedido.pixTxid,
          pix_copia_cola: pedido.pixCopiaCola,
          pix_status: pedido.pixStatus,
          versao: pedido.versao,
        }).eq('id', pedido.id);
      }
    } catch {}

    res.json({ sucesso: true, pixTxid: pedido.pixTxid, pixCopiaCola: pedido.pixCopiaCola, pixStatus: pedido.pixStatus, pedido });
  });

  app.post('/api/pedidos/:id/confirmar-pix', async (req: any, res) => {
    const { id } = req.params;
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado: este pedido pertence a outra empresa.' });
    }
    const perms = req.effectivePermissions || resolveEffectivePermissions(req.user);
    const permitido =
      req.isSuperAdmin ||
      req.user?.perfil === 'ADMIN' ||
      perms.emitirPedidos ||
      perms.realizarAcertoCaixa ||
      perms.despacharPedidos ||
      isAuthorizedForEntregador(req, pedido.entregadorId);
    if (!permitido) {
      return res.status(403).json({ error: 'Sem permissão para confirmar PIX deste pedido.' });
    }

    pedido.pixStatus = 'PAGO';
    pedido.versao += 1;
    const nota = `[PIX CONFIRMADO em ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por ${req.user?.nome || 'Operador'}]`;
    pedido.observacoes = pedido.observacoes ? `${pedido.observacoes} | ${nota}` : nota;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          pix_status: 'PAGO',
          observacoes: pedido.observacoes,
          versao: pedido.versao,
        }).eq('id', pedido.id);
      }
    } catch {}

    res.json({ sucesso: true, pedido });
  });

  // 16. Etapas Intermediárias e Reordenação de Rota pelo Entregador
  app.post('/api/entregador/etapa-rota', requireModule('delivery_rotas'), async (req: any, res) => {
    const { pedidoId, etapaRota } = req.body || {};
    const empId = getTargetEmpresaId(req);
    const pedido = pedidos.find((p) => p.id === pedidoId);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado.' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado.' });
    }
    if (!isAuthorizedForEntregador(req, pedido.entregadorId)) {
      return res.status(403).json({ error: 'Você só pode atualizar etapas da sua própria rota.' });
    }
    if (pedido.status !== 'EM_ROTA') {
      return res.status(400).json({ error: 'Apenas pedidos em rota podem atualizar etapa de deslocamento.' });
    }
    const etapaValida = etapaRota === 'A_CAMINHO' || etapaRota === 'NO_LOCAL' ? etapaRota : 'A_CAMINHO';
    const agoraIso = new Date().toISOString();
    pedido.etapaRota = etapaValida;
    if (etapaValida === 'A_CAMINHO' && !pedido.aceitoEntregadorEm) {
      pedido.aceitoEntregadorEm = agoraIso;
    }
    if (etapaValida === 'NO_LOCAL') {
      if (!pedido.aceitoEntregadorEm) pedido.aceitoEntregadorEm = agoraIso;
      pedido.chegadaClienteEm = agoraIso;
    }
    pedido.versao += 1;

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('pedidos').update({
          etapa_rota: pedido.etapaRota,
          aceito_entregador_em: pedido.aceitoEntregadorEm || null,
          chegada_cliente_em: pedido.chegadaClienteEm || null,
          versao: pedido.versao,
        }).eq('id', pedido.id);
      }
    } catch {}

    res.json({ sucesso: true, pedido });
  });

  app.put('/api/entregador/reordenar-rota', requireModule('delivery_rotas'), async (req: any, res) => {
    const { entregadorId, ordemIds } = req.body || {};
    const empId = getTargetEmpresaId(req);
    if (!entregadorId || !Array.isArray(ordemIds)) {
      return res.status(400).json({ error: 'entregadorId e ordemIds são obrigatórios.' });
    }
    if (!isAuthorizedForEntregador(req, entregadorId)) {
      return res.status(403).json({ error: 'Sem permissão para reordenar esta rota.' });
    }

    const supabase = getSupabase();
    for (let idx = 0; idx < ordemIds.length; idx += 1) {
      const p = pedidos.find(
        (item) =>
          item.id === ordemIds[idx] &&
          item.entregadorId === entregadorId &&
          (!empId || (item.empresaId || 'emp1') === empId)
      );
      if (p) {
        p.ordemRota = idx + 1;
        if (supabase) {
          Promise.resolve(supabase.from('pedidos').update({ ordem_rota: p.ordemRota }).eq('id', p.id)).catch(() => {});
        }
      }
    }

    res.json({ sucesso: true });
  });

  // 17. Caixa do Balcão (Abertura, Suprimento, Sangria e Fechamento com Quebra por Forma)
  app.get('/api/caixa-balcao/ativo', requireModule('acerto_financeiro'), async (req, res) => {
    await Promise.all([getFreshCaixasBalcao(), getFreshPedidos(), getFreshRecebimentosFiado()]);
    const empId = getTargetEmpresaId(req) || 'emp1';
    const aberto = caixasBalcao.find((c) => (c.empresaId || 'emp1') === empId && c.status === 'ABERTO');
    res.json(aberto ? recalcularResumoCaixaBalcao(aberto) : null);
  });

  app.get('/api/caixa-balcao/historico', requireModule('acerto_financeiro'), async (req, res) => {
    await getFreshCaixasBalcao();
    const empId = getTargetEmpresaId(req) || 'emp1';
    const lista = caixasBalcao
      .filter((c) => (c.empresaId || 'emp1') === empId)
      .map((c) => (c.status === 'ABERTO' ? recalcularResumoCaixaBalcao(c) : c))
      .sort((a, b) => new Date(b.abertoEm).getTime() - new Date(a.abertoEm).getTime());
    res.json(lista);
  });

  app.post('/api/caixa-balcao/abrir', requireModule('acerto_financeiro'), requirePermission('realizarAcertoCaixa', 'emitirPedidos'), async (req: any, res) => {
    await getFreshCaixasBalcao();
    const empId = getTargetEmpresaId(req) || 'emp1';
    const jaAberto = caixasBalcao.find((c) => (c.empresaId || 'emp1') === empId && c.status === 'ABERTO');
    if (jaAberto) {
      return res.status(400).json({ error: `Já existe um caixa de balcão aberto (${jaAberto.operadorNome || 'Operador'}). Feche-o antes de abrir outro.` });
    }
    const saldoInicial = Math.max(0, Number(req.body?.saldoInicial || 0));
    const novoCaixa: CaixaBalcao = {
      id: `cx_${Date.now()}`,
      empresaId: empId,
      operadorId: req.user?.id,
      operadorNome: req.user?.nome || 'Operador de Balcão',
      status: 'ABERTO',
      saldoInicial,
      totalSuprimentos: 0,
      totalSangrias: 0,
      totalDinheiroVendas: 0,
      totalPixVendas: 0,
      totalCartaoVendas: 0,
      totalCartaoDebitoVendas: 0,
      totalCartaoCreditoVendas: 0,
      totalFiadoRecebido: 0,
      saldoEsperadoDinheiro: saldoInicial,
      movimentacoes: [],
      abertoEm: new Date().toISOString(),
      observacoes: req.body?.observacoes || undefined,
    };
    caixasBalcao.unshift(novoCaixa);

    try {
      const supabase = getSupabase();
      if (supabase) {
        const { error } = await supabase.from('caixas_balcao').insert([mapCaixaBalcaoToDb(novoCaixa)]);
        if (error) console.warn('[Supabase CaixaBalcao Abrir]:', error.message);
      }
    } catch {}

    res.status(201).json(recalcularResumoCaixaBalcao(novoCaixa));
  });

  app.post('/api/caixa-balcao/movimentar', requireModule('acerto_financeiro'), requirePermission('realizarAcertoCaixa', 'emitirPedidos'), async (req: any, res) => {
    await getFreshCaixasBalcao();
    const empId = getTargetEmpresaId(req) || 'emp1';
    const caixa = caixasBalcao.find((c) => (c.empresaId || 'emp1') === empId && c.status === 'ABERTO');
    if (!caixa) {
      return res.status(400).json({ error: 'Não há caixa de balcão aberto para registrar movimentação.' });
    }
    const tipo = req.body?.tipo === 'SANGRIA' ? 'SANGRIA' : 'SUPRIMENTO';
    const valor = Number(req.body?.valor || 0);
    const motivo = String(req.body?.motivo || '').trim() || (tipo === 'SANGRIA' ? 'Sangria de caixa' : 'Suprimento de troco');
    if (!Number.isFinite(valor) || valor <= 0) {
      return res.status(400).json({ error: 'Informe um valor positivo para a movimentação.' });
    }

    const mov: MovimentacaoCaixaBalcao = {
      id: `cxmov_${Date.now()}`,
      tipo,
      valor: Number(valor.toFixed(2)),
      motivo,
      usuarioNome: req.user?.nome || 'Operador',
      timestamp: new Date().toISOString(),
    };
    caixa.movimentacoes = [mov, ...(caixa.movimentacoes || [])];
    const atualizado = recalcularResumoCaixaBalcao(caixa);
    Object.assign(caixa, atualizado);

    try {
      const supabase = getSupabase();
      if (supabase) {
        await supabase.from('caixas_balcao').update(mapCaixaBalcaoToDb(caixa)).eq('id', caixa.id);
      }
    } catch {}

    res.json(caixa);
  });

  app.post('/api/caixa-balcao/fechar', requireModule('acerto_financeiro'), requirePermission('realizarAcertoCaixa', 'emitirPedidos'), async (req: any, res) => {
    await Promise.all([getFreshCaixasBalcao(), getFreshPedidos(), getFreshRecebimentosFiado()]);
    const empId = getTargetEmpresaId(req) || 'emp1';
    const caixa = caixasBalcao.find((c) => (c.empresaId || 'emp1') === empId && c.status === 'ABERTO');
    if (!caixa) {
      return res.status(404).json({ error: 'Nenhum caixa de balcão aberto encontrado.' });
    }

    const consolidado = recalcularResumoCaixaBalcao(caixa);
    const saldoInformadoDinheiro = Number(req.body?.saldoInformadoDinheiro ?? consolidado.saldoEsperadoDinheiro);
    const totalPixInformado = Number(req.body?.totalPixInformado ?? consolidado.totalPixVendas);
    const totalCartaoDebitoInformado = Number(req.body?.totalCartaoDebitoInformado ?? consolidado.totalCartaoDebitoVendas);
    const totalCartaoCreditoInformado = Number(req.body?.totalCartaoCreditoInformado ?? consolidado.totalCartaoCreditoVendas);
    const totalFiadoInformado = Number(req.body?.totalFiadoInformado ?? consolidado.totalFiadoRecebido);

    const diferencaDinheiro = Number((saldoInformadoDinheiro - consolidado.saldoEsperadoDinheiro).toFixed(2));
    const diferencaPix = Number((totalPixInformado - consolidado.totalPixVendas).toFixed(2));
    const diferencaCartaoDebito = Number((totalCartaoDebitoInformado - consolidado.totalCartaoDebitoVendas).toFixed(2));
    const diferencaCartaoCredito = Number((totalCartaoCreditoInformado - consolidado.totalCartaoCreditoVendas).toFixed(2));
    const diferencaFiado = Number((totalFiadoInformado - consolidado.totalFiadoRecebido).toFixed(2));
    const diferencaTotal = Number((diferencaDinheiro + diferencaPix + diferencaCartaoDebito + diferencaCartaoCredito + diferencaFiado).toFixed(2));

    const fechado: CaixaBalcao = {
      ...consolidado,
      status: 'FECHADO',
      saldoInformadoDinheiro,
      totalPixInformado,
      totalCartaoDebitoInformado,
      totalCartaoCreditoInformado,
      totalFiadoInformado,
      diferencaDinheiro,
      diferencaPix,
      diferencaCartaoDebito,
      diferencaCartaoCredito,
      diferencaFiado,
      diferencaTotal,
      justificativaDivergencia: req.body?.justificativaDivergencia || undefined,
      fechadoEm: new Date().toISOString(),
      fechadoPorNome: req.user?.nome || 'Operador',
      observacoes: req.body?.observacoes || consolidado.observacoes,
    };
    const idx = caixasBalcao.findIndex((c) => c.id === caixa.id);
    if (idx !== -1) caixasBalcao[idx] = fechado;

    try {
      const supabase = getSupabase();
      if (supabase) {
        const { error } = await supabase.from('caixas_balcao').update({
          ...mapCaixaBalcaoToDb(fechado),
          autorizado_fechamento_por_id: req.user?.id || null,
        }).eq('id', fechado.id);
        if (error) console.warn('[Supabase CaixaBalcao Fechar]:', error.message);
      }
    } catch {}

    res.json({ sucesso: true, caixa: fechado });
  });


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
      app.listen(PORT, '0.0.0.0', async () => {
  await syncFromSupabase();
        console.log(`🚀 Disk Entrega Server rodando em http://localhost:${PORT}`);
      });
    })();
  }
export default app;
