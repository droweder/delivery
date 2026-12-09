import type {
  Empresa,
  FormaPagamento,
  MovimentoCaixaBalcao,
  PagamentoItem,
  Pedido,
  RecebimentoFiado,
  SessaoCaixaBalcao,
  TotaisEsperadosCaixaBalcao,
} from '../types';
import {
  dataNoFuso,
  empresaPermiteVendaComCaixaDivergente,
  fusoDaEmpresa,
} from './operacaoRegras';

function somarPorForma(
  pagamentos: PagamentoItem[] | undefined,
  forma: FormaPagamento
): number {
  if (!pagamentos?.length) return 0;
  return pagamentos
    .filter((p) => p.forma === forma)
    .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
}

function pagamentosDoPedido(pedido: Pedido): PagamentoItem[] {
  if (pedido.pagamentosRealizados?.length) return pedido.pagamentosRealizados;
  if (pedido.pagamentosPrevistos?.length) return pedido.pagamentosPrevistos;
  return [{ forma: pedido.formaPagamentoPrevista || 'DINHEIRO', valor: Number(pedido.total) || 0 }];
}

/** Pedidos de balcão do operador na janela da sessão. */
export function pedidosBalcaoDaSessao(
  pedidos: Pedido[],
  sessao: Pick<SessaoCaixaBalcao, 'id' | 'empresaId' | 'usuarioId' | 'abertoEm' | 'fechadoEm'>
): Pedido[] {
  const inicioMs = Date.parse(sessao.abertoEm);
  const fimMs = sessao.fechadoEm ? Date.parse(sessao.fechadoEm) : Date.now();
  return pedidos.filter((p) => {
    if ((p.empresaId || 'emp1') !== (sessao.empresaId || 'emp1')) return false;
    if (p.status === 'CANCELADO') return false;
    if (p.tipoEntrega !== 'RETIRADA_BALCAO') return false;
    if (p.sessaoCaixaId && p.sessaoCaixaId === sessao.id) return true;
    if (p.emitidoPorId && p.emitidoPorId !== sessao.usuarioId) return false;
    const criadoMs = Date.parse(p.criadoEm || '');
    return Number.isFinite(criadoMs) && criadoMs >= inicioMs && criadoMs <= fimMs;
  });
}

export function recebimentosFiadoDaSessao(
  recebimentos: RecebimentoFiado[],
  sessao: Pick<SessaoCaixaBalcao, 'id' | 'empresaId' | 'usuarioId' | 'abertoEm' | 'fechadoEm'>
): RecebimentoFiado[] {
  const inicioMs = Date.parse(sessao.abertoEm);
  const fimMs = sessao.fechadoEm ? Date.parse(sessao.fechadoEm) : Date.now();
  return recebimentos.filter((r) => {
    if ((r.empresaId || 'emp1') !== (sessao.empresaId || 'emp1')) return false;
    if (r.sessaoCaixaId && r.sessaoCaixaId === sessao.id) return true;
    if (r.usuarioId && r.usuarioId !== sessao.usuarioId) return false;
    const criadoMs = Date.parse(r.criadoEm || '');
    return Number.isFinite(criadoMs) && criadoMs >= inicioMs && criadoMs <= fimMs;
  });
}

export function calcularTotaisEsperadosCaixa(
  sessao: SessaoCaixaBalcao,
  pedidos: Pedido[],
  recebimentos: RecebimentoFiado[],
  movimentos: MovimentoCaixaBalcao[] = []
): TotaisEsperadosCaixaBalcao {
  const pedidosSessao = pedidosBalcaoDaSessao(pedidos, sessao);
  const fiados = recebimentosFiadoDaSessao(recebimentos, sessao);
  const movs = movimentos.filter((m) => m.sessaoCaixaId === sessao.id);

  let totalDinheiro = 0;
  let totalPix = 0;
  let totalCartaoDebito = 0;
  let totalCartaoCredito = 0;

  for (const pedido of pedidosSessao) {
    const pags = pagamentosDoPedido(pedido);
    totalDinheiro += somarPorForma(pags, 'DINHEIRO');
    totalPix += somarPorForma(pags, 'PIX');
    totalCartaoDebito += somarPorForma(pags, 'CARTAO_DEBITO');
    totalCartaoCredito += somarPorForma(pags, 'CARTAO_CREDITO');
  }

  let fiadoDinheiro = 0;
  let fiadoPix = 0;
  let fiadoDebito = 0;
  let fiadoCredito = 0;
  let totalFiadoLiquidado = 0;

  for (const rec of fiados) {
    const valor = Number(rec.valorAbatido) || 0;
    totalFiadoLiquidado += valor;
    switch (rec.formaPagamento) {
      case 'PIX':
        fiadoPix += valor;
        break;
      case 'CARTAO_DEBITO':
        fiadoDebito += valor;
        break;
      case 'CARTAO_CREDITO':
        fiadoCredito += valor;
        break;
      default:
        fiadoDinheiro += valor;
        break;
    }
  }

  const sangriasDosMovs = movs
    .filter((m) => m.tipo === 'SANGRIA')
    .reduce((a, m) => a + (Number(m.valor) || 0), 0);
  const suprimentosDosMovs = movs
    .filter((m) => m.tipo === 'SUPRIMENTO')
    .reduce((a, m) => a + (Number(m.valor) || 0), 0);
  const totalSangrias = movs.length > 0 ? sangriasDosMovs : Number(sessao.totalSangrias) || 0;
  const totalSuprimentos = movs.length > 0 ? suprimentosDosMovs : Number(sessao.totalSuprimentos) || 0;

  const fundo = Number(sessao.fundoTrocoInicial) || 0;
  const dinheiroVendasEFiado = totalDinheiro + fiadoDinheiro;
  const dinheiroEmGaveta = Number(
    (fundo + dinheiroVendasEFiado + totalSuprimentos - totalSangrias).toFixed(2)
  );

  return {
    totalDinheiro: Number((totalDinheiro + fiadoDinheiro).toFixed(2)),
    totalPix: Number((totalPix + fiadoPix).toFixed(2)),
    totalCartaoDebito: Number((totalCartaoDebito + fiadoDebito).toFixed(2)),
    totalCartaoCredito: Number((totalCartaoCredito + fiadoCredito).toFixed(2)),
    totalFiadoLiquidado: Number(totalFiadoLiquidado.toFixed(2)),
    fundoTrocoInicial: fundo,
    totalSangrias: Number(totalSangrias.toFixed(2)),
    totalSuprimentos: Number(totalSuprimentos.toFixed(2)),
    dinheiroEmGaveta,
    qtdPedidosBalcao: pedidosSessao.length,
    qtdRecebimentosFiado: fiados.length,
  };
}

export function sessaoCaixaEhDivergente(
  sessao: Pick<SessaoCaixaBalcao, 'abertoEm' | 'status'>,
  empresa?: Pick<Empresa, 'estado' | 'cidade' | 'configuracoes'> | null
): boolean {
  if (sessao.status !== 'ABERTO') return false;
  if (empresaPermiteVendaComCaixaDivergente(empresa)) return false;
  const tz = fusoDaEmpresa(empresa);
  const hoje = dataNoFuso(new Date(), tz);
  const diaAbertura = dataNoFuso(new Date(sessao.abertoEm), tz);
  return hoje !== diaAbertura;
}

/** Persiste na tabela existente delivery.caixas_balcao (+ colunas novas da migration). */
export function mapSessaoCaixaToDb(s: SessaoCaixaBalcao, movimentos: MovimentoCaixaBalcao[] = []) {
  const movs = movimentos.filter((m) => m.sessaoCaixaId === s.id);
  return {
    id: s.id,
    empresa_id: s.empresaId,
    operador_id: s.usuarioId,
    operador_nome: s.usuarioNome,
    status: s.status,
    saldo_inicial: s.fundoTrocoInicial,
    total_sangrias: s.totalSangrias,
    total_suprimentos: s.totalSuprimentos,
    total_dinheiro_vendas: s.totalDinheiroEsperado ?? 0,
    total_pix_vendas: s.totalPixEsperado ?? 0,
    total_cartao_vendas: Number(
      (((s.totalCartaoDebitoEsperado || 0) + (s.totalCartaoCreditoEsperado || 0))).toFixed(2)
    ),
    total_cartao_debito_vendas: s.totalCartaoDebitoEsperado ?? 0,
    total_cartao_credito_vendas: s.totalCartaoCreditoEsperado ?? 0,
    total_fiado_recebido: s.totalFiadoLiquidadoEsperado ?? 0,
    saldo_esperado_dinheiro: s.totalDinheiroEsperado ?? 0,
    saldo_informado_dinheiro: s.totalDinheiroInformado ?? null,
    total_pix_informado: s.totalPixInformado ?? null,
    total_cartao_debito_informado: s.totalCartaoDebitoInformado ?? null,
    total_cartao_credito_informado: s.totalCartaoCreditoInformado ?? null,
    total_fiado_informado: s.totalFiadoLiquidadoInformado ?? null,
    diferenca_dinheiro: s.diferencaDinheiro ?? null,
    diferenca_pix: s.diferencaPix ?? null,
    diferenca_cartao_debito: s.diferencaCartaoDebito ?? null,
    diferenca_cartao_credito: s.diferencaCartaoCredito ?? null,
    diferenca_fiado: s.diferencaFiado ?? null,
    diferenca_total: s.diferencaTotal ?? null,
    justificativa_divergencia: s.observacoes || null,
    movimentacoes: movs,
    aberto_em: s.abertoEm,
    fechado_em: s.fechadoEm || null,
    fechado_por_nome: s.autorizadoFechamentoPorNome || null,
    autorizado_fechamento_por_id: s.autorizadoFechamentoPorId || null,
    observacoes: s.observacoes || null,
  };
}

export function mapSessaoCaixaFromDb(r: any): SessaoCaixaBalcao {
  const debitoEsp =
    r.total_cartao_debito_vendas != null
      ? Number(r.total_cartao_debito_vendas)
      : Number(r.total_cartao_vendas || 0);
  const creditoEsp =
    r.total_cartao_credito_vendas != null ? Number(r.total_cartao_credito_vendas) : 0;
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId,
    usuarioId: r.operador_id || r.usuario_id || r.usuarioId || '',
    usuarioNome: r.operador_nome || r.usuario_nome || r.usuarioNome || '',
    status: r.status,
    abertoEm: r.aberto_em || r.abertoEm,
    fechadoEm: r.fechado_em || r.fechadoEm || undefined,
    fundoTrocoInicial: Number(r.saldo_inicial ?? r.fundo_troco_inicial ?? r.fundoTrocoInicial) || 0,
    totalSangrias: Number(r.total_sangrias ?? r.totalSangrias) || 0,
    totalSuprimentos: Number(r.total_suprimentos ?? r.totalSuprimentos) || 0,
    totalDinheiroEsperado:
      r.saldo_esperado_dinheiro != null
        ? Number(r.saldo_esperado_dinheiro)
        : r.total_dinheiro_vendas != null
          ? Number(r.total_dinheiro_vendas)
          : undefined,
    totalPixEsperado: r.total_pix_vendas != null ? Number(r.total_pix_vendas) : undefined,
    totalCartaoDebitoEsperado: Number.isFinite(debitoEsp) ? debitoEsp : undefined,
    totalCartaoCreditoEsperado: Number.isFinite(creditoEsp) ? creditoEsp : undefined,
    totalFiadoLiquidadoEsperado:
      r.total_fiado_recebido != null ? Number(r.total_fiado_recebido) : undefined,
    totalDinheiroInformado:
      r.saldo_informado_dinheiro != null ? Number(r.saldo_informado_dinheiro) : undefined,
    totalPixInformado: r.total_pix_informado != null ? Number(r.total_pix_informado) : undefined,
    totalCartaoDebitoInformado:
      r.total_cartao_debito_informado != null ? Number(r.total_cartao_debito_informado) : undefined,
    totalCartaoCreditoInformado:
      r.total_cartao_credito_informado != null ? Number(r.total_cartao_credito_informado) : undefined,
    totalFiadoLiquidadoInformado:
      r.total_fiado_informado != null ? Number(r.total_fiado_informado) : undefined,
    diferencaDinheiro: r.diferenca_dinheiro != null ? Number(r.diferenca_dinheiro) : undefined,
    diferencaPix: r.diferenca_pix != null ? Number(r.diferenca_pix) : undefined,
    diferencaCartaoDebito:
      r.diferenca_cartao_debito != null ? Number(r.diferenca_cartao_debito) : undefined,
    diferencaCartaoCredito:
      r.diferenca_cartao_credito != null ? Number(r.diferenca_cartao_credito) : undefined,
    diferencaFiado: r.diferenca_fiado != null ? Number(r.diferenca_fiado) : undefined,
    diferencaTotal: r.diferenca_total != null ? Number(r.diferenca_total) : undefined,
    observacoes: r.observacoes || r.justificativa_divergencia || undefined,
    autorizadoFechamentoPorId: r.autorizado_fechamento_por_id || undefined,
    autorizadoFechamentoPorNome: r.fechado_por_nome || undefined,
  };
}

export function movimentosFromSessaoRow(r: any): MovimentoCaixaBalcao[] {
  const raw = r?.movimentacoes;
  if (!Array.isArray(raw)) return [];
  return raw.map((m: any) => ({
    id: m.id || `mov_${Math.random().toString(36).slice(2, 8)}`,
    empresaId: m.empresaId || m.empresa_id || r.empresa_id,
    sessaoCaixaId: m.sessaoCaixaId || m.sessao_caixa_id || r.id,
    tipo: m.tipo === 'SUPRIMENTO' ? 'SUPRIMENTO' : 'SANGRIA',
    valor: Number(m.valor) || 0,
    motivo: m.motivo || undefined,
    criadoEm: m.criadoEm || m.criado_em || r.aberto_em,
    criadoPorId: m.criadoPorId || m.criado_por_id,
    criadoPorNome: m.criadoPorNome || m.criado_por_nome,
    autorizadoPorId: m.autorizadoPorId || m.autorizado_por_id,
    autorizadoPorNome: m.autorizadoPorNome || m.autorizado_por_nome,
  }));
}

export function mapRecebimentoFiadoToDb(r: RecebimentoFiado) {
  return {
    id: r.id,
    empresa_id: r.empresaId,
    cliente_id: r.clienteId,
    cliente_nome: r.clienteNome,
    valor: r.valorAbatido,
    valor_abatido: r.valorAbatido,
    saldo_anterior: r.saldoAnterior,
    saldo_atual: r.saldoAtual,
    forma_pagamento: r.formaPagamento,
    usuario_id: r.usuarioId || null,
    usuario_nome: r.usuarioResponsavel,
    usuario_responsavel: r.usuarioResponsavel,
    caixa_balcao_id: r.sessaoCaixaId || null,
    criado_em: r.criadoEm,
  };
}

export function mapRecebimentoFiadoFromDb(r: any): RecebimentoFiado {
  const valor = Number(r.valor_abatido ?? r.valor ?? r.valorAbatido) || 0;
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId,
    clienteId: r.cliente_id || r.clienteId,
    clienteNome: r.cliente_nome || r.clienteNome || '',
    valorAbatido: valor,
    saldoAnterior: Number(r.saldo_anterior ?? r.saldoAnterior) || 0,
    saldoAtual: Number(r.saldo_atual ?? r.saldoAtual) || 0,
    formaPagamento: (r.forma_pagamento || r.formaPagamento || 'DINHEIRO') as FormaPagamento,
    usuarioResponsavel: r.usuario_responsavel || r.usuario_nome || r.usuarioResponsavel || '',
    usuarioId: r.usuario_id || r.usuarioId || undefined,
    sessaoCaixaId: r.caixa_balcao_id || r.sessao_caixa_id || r.sessaoCaixaId || undefined,
    criadoEm: r.criado_em || r.criadoEm,
  };
}

export function mapReservaCarrinhoToDb(r: {
  id: string;
  empresaId: string;
  usuarioId?: string;
  usuarioNome?: string;
  sessionId: string;
  itens: unknown[];
  criadoEm: string;
  atualizadoEm: string;
  expiresAt: string;
}) {
  return {
    id: r.id,
    empresa_id: r.empresaId,
    usuario_id: r.usuarioId || null,
    usuario_nome: r.usuarioNome || null,
    session_id: r.sessionId,
    itens: r.itens || [],
    criado_em: r.criadoEm,
    atualizado_em: r.atualizadoEm,
    expires_at: r.expiresAt,
  };
}
