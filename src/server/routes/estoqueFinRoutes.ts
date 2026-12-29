import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import type { ServerRouteContext } from '../types.js';
import type {
  CaixaBalcao,
  CategoriaContaPagar,
  ComodatoVasilhame,
  CompraEstoque,
  ContaPagar,
  DreCompletoResumo,
  FormaPagamento,
  MovimentacaoCaixaBalcao,
  TipoVasilhame,
} from '../../types.js';
import {
  calcularAnaliseVendas,
  type AnaliseVendasFiltros,
  type BaseTemporalAnalise,
  type StatusFiltroAnalise,
} from '../analiseVendas.js';

function hojeIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function dentroDoIntervalo(isoOuDate: string | undefined, inicioMs: number | null, fimMs: number | null): boolean {
  if (!isoOuDate) return false;
  const raw = isoOuDate.length === 10 ? `${isoOuDate}T12:00:00` : isoOuDate;
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return false;
  if (inicioMs !== null && ts < inicioMs) return false;
  if (fimMs !== null && ts > fimMs) return false;
  return true;
}

function sincronizarResumoCaixaBalcao(
  caixa: CaixaBalcao,
  ctx: ServerRouteContext,
  empId: string
): CaixaBalcao {
  const state = ctx.getState();
  const aberturaMs = Date.parse(caixa.abertoEm);
  const fechamentoMs = caixa.fechadoEm ? Date.parse(caixa.fechadoEm) : null;

  const movs = Array.isArray(caixa.movimentacoes) ? caixa.movimentacoes : [];
  const totalSuprimentos = Number(
    movs
      .filter((m) => m.tipo === 'SUPRIMENTO')
      .reduce((acc, m) => acc + (Number(m.valor) || 0), 0)
      .toFixed(2)
  );
  const totalSangrias = Number(
    movs
      .filter((m) => m.tipo === 'SANGRIA')
      .reduce((acc, m) => acc + (Number(m.valor) || 0), 0)
      .toFixed(2)
  );

  let totalDinheiroVendas = 0;
  let totalPixVendas = 0;
  let totalCartaoVendas = 0;
  let totalCartaoDebitoVendas = 0;
  let totalCartaoCreditoVendas = 0;

  for (const p of state.pedidos) {
    if (!ctx.belongsToTenant(p.empresaId, empId)) continue;
    if (p.status !== 'ENTREGUE' && p.status !== 'CONCLUIDO') continue;
    if (p.tipoEntrega !== 'RETIRADA_BALCAO') continue;

    const vinculadoDireto = p.caixaBalcaoId === caixa.id;
    const pedTs = Date.parse(p.concluidoEm || p.entregueEm || p.criadoEm);
    const noPeriodoCaixa =
      !p.caixaBalcaoId &&
      Number.isFinite(aberturaMs) &&
      Number.isFinite(pedTs) &&
      pedTs >= aberturaMs &&
      (fechamentoMs === null || pedTs <= fechamentoMs);

    if (!vinculadoDireto && !noPeriodoCaixa) continue;

    const pgs =
      p.pagamentosRealizados && p.pagamentosRealizados.length > 0
        ? p.pagamentosRealizados
        : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
        ? p.pagamentosPrevistos
        : [
            {
              forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO',
              valor: p.total,
            },
          ];

    for (const pg of pgs) {
      const val = Number(pg.valor) || 0;
      if (pg.forma === 'DINHEIRO') totalDinheiroVendas += val;
      else if (pg.forma === 'PIX') totalPixVendas += val;
      else if (pg.forma === 'CARTAO_DEBITO') {
        totalCartaoDebitoVendas += val;
        totalCartaoVendas += val;
      } else if (pg.forma === 'CARTAO_CREDITO') {
        totalCartaoCreditoVendas += val;
        totalCartaoVendas += val;
      }
    }
  }

  let totalFiadoRecebido = 0;
  let fiadoEmDinheiro = 0;

  for (const r of state.recebimentosFiado) {
    if (!ctx.belongsToTenant(r.empresaId, empId)) continue;
    const vinculadoDireto = r.caixaBalcaoId === caixa.id;
    const recTs = Date.parse(r.criadoEm);
    const noPeriodoCaixa =
      !r.caixaBalcaoId &&
      Number.isFinite(aberturaMs) &&
      Number.isFinite(recTs) &&
      recTs >= aberturaMs &&
      (fechamentoMs === null || recTs <= fechamentoMs);

    if (!vinculadoDireto && !noPeriodoCaixa) continue;

    const val = Number(r.valorAbatido) || 0;
    totalFiadoRecebido += val;
    if (r.formaPagamento === 'DINHEIRO') {
      fiadoEmDinheiro += val;
    }
  }

  const saldoInicial = Number(caixa.saldoInicial) || 0;
  const saldoEsperadoDinheiro = Number(
    (saldoInicial + totalSuprimentos - totalSangrias + totalDinheiroVendas + fiadoEmDinheiro).toFixed(2)
  );

  caixa.totalSuprimentos = totalSuprimentos;
  caixa.totalSangrias = totalSangrias;
  caixa.totalDinheiroVendas = Number(totalDinheiroVendas.toFixed(2));
  caixa.totalPixVendas = Number(totalPixVendas.toFixed(2));
  caixa.totalCartaoVendas = Number(totalCartaoVendas.toFixed(2));
  caixa.totalCartaoDebitoVendas = Number(totalCartaoDebitoVendas.toFixed(2));
  caixa.totalCartaoCreditoVendas = Number(totalCartaoCreditoVendas.toFixed(2));
  caixa.totalFiadoRecebido = Number(totalFiadoRecebido.toFixed(2));
  caixa.saldoEsperadoDinheiro = saldoEsperadoDinheiro;

  if (caixa.status === 'FECHADO' && caixa.saldoInformadoDinheiro !== undefined && caixa.saldoInformadoDinheiro !== null) {
    caixa.diferencaDinheiro = Number((Number(caixa.saldoInformadoDinheiro) - saldoEsperadoDinheiro).toFixed(2));
  }

  return caixa;
}

async function persistirCaixaBalcaoSupabase(ctx: ServerRouteContext, caixa: CaixaBalcao): Promise<void> {
  const supabase = ctx.getSupabase();
  if (!supabase) return;
  try {
    const { error } = await supabase.from('caixas_balcao').upsert([
      {
        id: caixa.id,
        empresa_id: caixa.empresaId,
        operador_id: caixa.operadorId || null,
        operador_nome: caixa.operadorNome,
        status: caixa.status,
        saldo_inicial: caixa.saldoInicial,
        total_suprimentos: caixa.totalSuprimentos,
        total_sangrias: caixa.totalSangrias,
        total_dinheiro_vendas: caixa.totalDinheiroVendas,
        total_pix_vendas: caixa.totalPixVendas,
        total_cartao_vendas: caixa.totalCartaoVendas,
        total_fiado_recebido: caixa.totalFiadoRecebido,
        saldo_esperado_dinheiro: caixa.saldoEsperadoDinheiro,
        saldo_informado_dinheiro: caixa.saldoInformadoDinheiro ?? null,
        diferenca_dinheiro: caixa.diferencaDinheiro ?? null,
        justificativa_divergencia: caixa.justificativaDivergencia || null,
        movimentacoes: caixa.movimentacoes || [],
        aberto_em: caixa.abertoEm,
        fechado_em: caixa.fechadoEm || null,
        fechado_por_nome: caixa.fechadoPorNome || null,
        observacoes: caixa.observacoes || null,
      },
    ]);
    if (error) console.warn('[Supabase CaixaBalcao Upsert] Erro:', error.message);
  } catch (e: any) {
    console.warn('[Supabase CaixaBalcao Upsert] Exceção:', e?.message || e);
  }
}

async function persistirContaPagarSupabase(ctx: ServerRouteContext, conta: ContaPagar): Promise<void> {
  const supabase = ctx.getSupabase();
  if (!supabase) return;
  try {
    const { error } = await supabase.from('contas_pagar').upsert([
      {
        id: conta.id,
        empresa_id: conta.empresaId,
        descricao: conta.descricao,
        categoria: conta.categoria,
        fornecedor_nome: conta.fornecedorNome || null,
        valor: conta.valor,
        data_vencimento: conta.dataVencimento,
        data_pagamento: conta.dataPagamento || null,
        forma_pagamento: conta.formaPagamento || null,
        status: conta.status,
        compra_id: conta.compraId || null,
        veiculo_id: conta.veiculoId || null,
        recorrente: Boolean(conta.recorrente),
        observacoes: conta.observacoes || null,
        criado_por_nome: conta.criadoPorNome || null,
        criado_em: conta.criadoEm,
      },
    ]);
    if (error) console.warn('[Supabase ContaPagar Upsert] Erro:', error.message);
  } catch (e: any) {
    console.warn('[Supabase ContaPagar Upsert] Exceção:', e?.message || e);
  }
}

async function persistirComodatoSupabase(ctx: ServerRouteContext, comodato: ComodatoVasilhame): Promise<void> {
  const supabase = ctx.getSupabase();
  if (!supabase) return;
  try {
    const { error } = await supabase.from('comodatos_vasilhames').upsert([
      {
        id: comodato.id,
        empresa_id: comodato.empresaId,
        cliente_id: comodato.clienteId,
        cliente_nome: comodato.clienteNome,
        tipo_registro: comodato.tipoRegistro,
        tipo_vasilhame: comodato.tipoVasilhame,
        produto_id: comodato.produtoId || null,
        quantidade_contratada: comodato.quantidadeContratada,
        quantidade_saldo: comodato.quantidadeSaldo,
        valor_caucao_ou_pago: comodato.valorCaucaoOuPago,
        status: comodato.status,
        observacoes: comodato.observacoes || null,
        criado_em: comodato.criadoEm,
        atualizado_em: comodato.atualizadoEm,
      },
    ]);
    if (error) console.warn('[Supabase Comodato Upsert] Erro:', error.message);
  } catch (e: any) {
    console.warn('[Supabase Comodato Upsert] Exceção:', e?.message || e);
  }
}

function calcularDreCompleto(
  ctx: ServerRouteContext,
  empId: string,
  inicioRaw?: string,
  fimRaw?: string
): DreCompletoResumo & {
  totalTaxasEntrega: number;
  produtosSemCustoCount: number;
  despesasPorCategoria: Record<string, number>;
  receitaPorCategoria: Record<string, number>;
} {
  const state = ctx.getState();
  const inicioMs = inicioRaw ? Date.parse(inicioRaw.length === 10 ? `${inicioRaw}T00:00:00` : inicioRaw) : null;
  const fimMs = fimRaw ? Date.parse(fimRaw.length === 10 ? `${fimRaw}T23:59:59.999` : fimRaw) : null;

  const pedidosEmpresa = state.pedidos.filter((p) => {
    if (!ctx.belongsToTenant(p.empresaId, empId)) return false;
    const refData = p.concluidoEm || p.entregueEm || p.criadoEm;
    return dentroDoIntervalo(refData, inicioMs, fimMs);
  });

  const pedidosEntregues = pedidosEmpresa.filter((p) => p.status === 'ENTREGUE' || p.status === 'CONCLUIDO');
  const totalCancelados = pedidosEmpresa.filter((p) => p.status === 'CANCELADO').length;

  let totalVendasFaturadas = 0;
  let descontosECupons = 0;
  let cashbackConcedido = 0;
  let totalTaxasEntrega = 0;
  let cmvEstimado = 0;
  const produtosSemCustoIds = new Set<string>();
  const receitaPorCategoria: Record<string, number> = {};
  const porFormaPagamento: Record<string, number> = {
    DINHEIRO: 0,
    PIX: 0,
    CARTAO_DEBITO: 0,
    CARTAO_CREDITO: 0,
    A_PRAZO_FIADO: 0,
    VALE_PRE_PAGO: 0,
  };

  for (const p of pedidosEntregues) {
    const totalPed = Number(p.total) || 0;
    const descPed = Number(p.desconto) > 0 ? Number(p.desconto) : Number(p.descontoCupom || 0);
    totalVendasFaturadas += totalPed;
    descontosECupons += descPed;
    cashbackConcedido += Number(p.cashbackGanho || 0);
    totalTaxasEntrega += Number(p.taxaEntrega || 0);

    for (const it of p.itens || []) {
      const cat = it.categoria || 'OUTROS';
      receitaPorCategoria[cat] = Number(((receitaPorCategoria[cat] || 0) + (Number(it.subtotal) || 0)).toFixed(2));
      const prod = state.produtos.find((pr) => pr.id === it.produtoId && ctx.belongsToTenant(pr.empresaId, empId));
      const custoUnit = Number(prod?.precoCusto || 0);
      if (custoUnit > 0) {
        cmvEstimado += custoUnit * (Number(it.quantidade) || 0);
      } else if (it.produtoId) {
        produtosSemCustoIds.add(it.produtoId);
      }
    }

    const pgs =
      p.pagamentosRealizados && p.pagamentosRealizados.length > 0
        ? p.pagamentosRealizados
        : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
        ? p.pagamentosPrevistos
        : [
            {
              forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO',
              valor: totalPed,
            },
          ];

    for (const pg of pgs) {
      const forma = pg.forma || 'DINHEIRO';
      const val = Number(pg.valor) || 0;
      porFormaPagamento[forma] = Number(((porFormaPagamento[forma] || 0) + val).toFixed(2));
    }
  }

  const receitaBruta = Number((totalVendasFaturadas + descontosECupons).toFixed(2));
  descontosECupons = Number(descontosECupons.toFixed(2));
  cashbackConcedido = Number(cashbackConcedido.toFixed(2));
  const receitaLiquida = Number(Math.max(0, receitaBruta - descontosECupons - cashbackConcedido).toFixed(2));
  cmvEstimado = Number(cmvEstimado.toFixed(2));
  const lucroBruto = Number((receitaLiquida - cmvEstimado).toFixed(2));
  const margemBrutaPercent = receitaLiquida > 0 ? Number(((lucroBruto / receitaLiquida) * 100).toFixed(2)) : 0;

  // Despesas operacionais (Contas a Pagar + Frota sem duplicar títulos vinculados)
  const contasFrotaVinculadas = new Set<string>();
  let despesasFrota = 0;

  for (const ab of state.frotaAbastecimentos) {
    if (!ctx.belongsToTenant(ab.empresaId, empId)) continue;
    if (!dentroDoIntervalo(ab.dataAbastecimento || ab.criadoEm, inicioMs, fimMs)) continue;
    despesasFrota += Number(ab.valorTotal) || 0;
    if (ab.contaPagarId) contasFrotaVinculadas.add(ab.contaPagarId);
  }

  for (const man of state.frotaManutencoes) {
    if (!ctx.belongsToTenant(man.empresaId, empId)) continue;
    if (!dentroDoIntervalo(man.dataManutencao || man.criadoEm, inicioMs, fimMs)) continue;
    despesasFrota += Number(man.valorTotal) || 0;
    if (man.contaPagarId) contasFrotaVinculadas.add(man.contaPagarId);
  }

  let despesasContasPagar = 0;
  const despesasPorCategoria: Record<string, number> = {};

  for (const cp of state.contasPagar) {
    if (!ctx.belongsToTenant(cp.empresaId, empId)) continue;
    if (cp.status === 'CANCELADA') continue;
    const refData = cp.dataPagamento || cp.dataVencimento || cp.criadoEm;
    if (!dentroDoIntervalo(refData, inicioMs, fimMs)) continue;

    if (contasFrotaVinculadas.has(cp.id)) continue;

    const val = Number(cp.valor) || 0;
    if (cp.categoria === 'FROTA') {
      despesasFrota += val;
    } else {
      despesasContasPagar += val;
    }
    const cat = cp.categoria || 'OUTROS';
    despesasPorCategoria[cat] = Number(((despesasPorCategoria[cat] || 0) + val).toFixed(2));
  }

  despesasFrota = Number(despesasFrota.toFixed(2));
  despesasContasPagar = Number(despesasContasPagar.toFixed(2));
  if (despesasFrota > 0 && !despesasPorCategoria['FROTA']) {
    despesasPorCategoria['FROTA'] = despesasFrota;
  }
  const despesasTotais = Number((despesasContasPagar + despesasFrota).toFixed(2));
  const lucroLiquido = Number((lucroBruto - despesasTotais).toFixed(2));
  const margemLiquidaPercent = receitaLiquida > 0 ? Number(((lucroLiquido / receitaLiquida) * 100).toFixed(2)) : 0;

  let recebimentosFiadoPeriodo = 0;
  for (const rf of state.recebimentosFiado) {
    if (!ctx.belongsToTenant(rf.empresaId, empId)) continue;
    if (!dentroDoIntervalo(rf.criadoEm, inicioMs, fimMs)) continue;
    recebimentosFiadoPeriodo += Number(rf.valorAbatido) || 0;
  }

  return {
    periodoInicio: inicioRaw || '',
    periodoFim: fimRaw || '',
    receitaBruta,
    descontosECupons,
    cashbackConcedido,
    receitaLiquida,
    cmvEstimado,
    lucroBruto,
    margemBrutaPercent,
    despesasContasPagar,
    despesasFrota,
    despesasTotais,
    lucroLiquido,
    margemLiquidaPercent,
    totalPedidosEntregues: pedidosEntregues.length,
    totalCancelados,
    porFormaPagamento,
    recebimentosFiadoPeriodo: Number(recebimentosFiadoPeriodo.toFixed(2)),
    totalTaxasEntrega: Number(totalTaxasEntrega.toFixed(2)),
    produtosSemCustoCount: produtosSemCustoIds.size,
    despesasPorCategoria,
    receitaPorCategoria,
  };
}

export function registerEstoqueFinProducaoRoutes(app: Express, ctx: ServerRouteContext) {
  const requireAdminOrSuper = (req: any, res: Response, next: any) => {
    if (req.isSuperAdmin || req.user?.perfil === 'ADMIN') return next();
    return res.status(403).json({
      error: 'Acesso restrito ao proprietário (ADMIN).',
      codigoErro: 'PERMISSAO_NEGADA',
    });
  };

  // ============================================================================
  // 1. CAIXA CENTRAL DE BALCÃO (ABERTURA, SUPRIMENTO, SANGRIA, FECHAMENTO CEGO)
  // ============================================================================
  app.get(
    '/api/caixa-balcao/atual',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'emitirPedidos'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();
      const aberto = state.caixasBalcao.find(
        (c) => ctx.belongsToTenant(c.empresaId, empId) && c.status === 'ABERTO'
      );
      if (!aberto) {
        return res.json({ caixa: null });
      }
      const podeVerTotais =
        req.isSuperAdmin ||
        req.user?.perfil === 'ADMIN' ||
        Boolean(req.effectivePermissions?.realizarAcertoCaixa);
      if (!podeVerTotais) {
        return res.json({
          caixa: {
            id: aberto.id,
            status: aberto.status,
            abertoEm: aberto.abertoEm,
          },
        });
      }
      sincronizarResumoCaixaBalcao(aberto, ctx, empId);
      return res.json({ caixa: aberto });
    }
  );

  app.get(
    '/api/caixa-balcao/ativo',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'emitirPedidos'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();
      const aberto = state.caixasBalcao.find(
        (c) => ctx.belongsToTenant(c.empresaId, empId) && c.status === 'ABERTO'
      );
      if (!aberto) return res.json(null);
      return res.json(sincronizarResumoCaixaBalcao(aberto, ctx, empId));
    }
  );

  app.get(
    '/api/caixa-balcao/historico',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'verDashboardGerencial'),
    async (req: Request, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();
      const lista = state.caixasBalcao
        .filter((c) => ctx.belongsToTenant(c.empresaId, empId))
        .map((c) => (c.status === 'ABERTO' ? sincronizarResumoCaixaBalcao(c, ctx, empId) : c))
        .sort((a, b) => Date.parse(b.abertoEm) - Date.parse(a.abertoEm));
      return res.json(lista);
    }
  );

  app.post(
    '/api/caixa-balcao/abrir',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'emitirPedidos'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const jaAberto = state.caixasBalcao.find(
        (c) => ctx.belongsToTenant(c.empresaId, empId) && c.status === 'ABERTO'
      );
      if (jaAberto) {
        return res.status(400).json({ error: 'Já existe um Caixa de Balcão aberto nesta empresa.' });
      }

      const saldoInicial = Number(req.body?.saldoInicial ?? 0);
      if (!Number.isFinite(saldoInicial) || saldoInicial < 0) {
        return res.status(400).json({ error: 'Saldo inicial inválido.' });
      }

      const novoCaixa: CaixaBalcao = {
        id: `cx_bal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: empId,
        operadorId: req.user?.id,
        operadorNome: req.body?.operadorNome || req.user?.nome || 'Operador Balcão',
        status: 'ABERTO',
        saldoInicial: Number(saldoInicial.toFixed(2)),
        totalSuprimentos: 0,
        totalSangrias: 0,
        totalDinheiroVendas: 0,
        totalPixVendas: 0,
        totalCartaoVendas: 0,
        totalFiadoRecebido: 0,
        saldoEsperadoDinheiro: Number(saldoInicial.toFixed(2)),
        movimentacoes: [],
        abertoEm: new Date().toISOString(),
        observacoes: req.body?.observacoes ? String(req.body.observacoes).trim() : undefined,
      };

      sincronizarResumoCaixaBalcao(novoCaixa, ctx, empId);
      state.caixasBalcao.unshift(novoCaixa);
      await persistirCaixaBalcaoSupabase(ctx, novoCaixa);
      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'ABRIR_CAIXA_BALCAO',
        entidade: 'caixas_balcao',
        entidadeId: novoCaixa.id,
        detalhes: { saldoInicial: novoCaixa.saldoInicial },
      });

      return res.status(201).json({ sucesso: true, caixa: novoCaixa });
    }
  );

  app.post(
    '/api/caixa-balcao/movimentar',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'emitirPedidos'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const caixa = state.caixasBalcao.find(
        (c) =>
          ctx.belongsToTenant(c.empresaId, empId) &&
          c.status === 'ABERTO' &&
          (!req.body?.caixaId || c.id === req.body.caixaId)
      );
      if (!caixa) {
        return res.status(400).json({ error: 'Nenhum Caixa de Balcão aberto encontrado.' });
      }

      const tipo = req.body?.tipo === 'SANGRIA' ? 'SANGRIA' : req.body?.tipo === 'SUPRIMENTO' ? 'SUPRIMENTO' : null;
      if (!tipo) {
        return res.status(400).json({ error: 'Tipo deve ser SUPRIMENTO ou SANGRIA.' });
      }

      const valor = Number(req.body?.valor ?? 0);
      if (!Number.isFinite(valor) || valor <= 0) {
        return res.status(400).json({ error: 'Valor da movimentação deve ser maior que zero.' });
      }

      const descricao = String(req.body?.descricao || req.body?.motivo || '').trim();
      if (!descricao) {
        return res.status(400).json({ error: 'Informe uma descrição/motivo para a movimentação.' });
      }

      sincronizarResumoCaixaBalcao(caixa, ctx, empId);
      if (tipo === 'SANGRIA' && valor > caixa.saldoEsperadoDinheiro + 0.009) {
        return res.status(400).json({
          error: `Saldo em dinheiro insuficiente para sangria (Disponível: R$ ${caixa.saldoEsperadoDinheiro.toFixed(2)}).`,
        });
      }

      const mov: MovimentacaoCaixaBalcao = {
        id: `mcx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tipo,
        valor: Number(valor.toFixed(2)),
        formaPagamento: 'DINHEIRO',
        descricao,
        usuarioNome: req.user?.nome || 'Operador',
        criadoEm: new Date().toISOString(),
      };

      caixa.movimentacoes = [mov, ...(caixa.movimentacoes || [])];
      sincronizarResumoCaixaBalcao(caixa, ctx, empId);

      await persistirCaixaBalcaoSupabase(ctx, caixa);
      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: `CAIXA_BALCAO_${tipo}`,
        entidade: 'caixas_balcao',
        entidadeId: caixa.id,
        detalhes: { valor: mov.valor, descricao },
      });

      return res.json({ sucesso: true, caixa, movimentacao: mov });
    }
  );

  app.post(
    '/api/caixa-balcao/fechar',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'emitirPedidos'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const caixa = state.caixasBalcao.find(
        (c) =>
          ctx.belongsToTenant(c.empresaId, empId) &&
          c.status === 'ABERTO' &&
          (!req.body?.caixaId || c.id === req.body.caixaId)
      );
      if (!caixa) {
        return res.status(400).json({ error: 'Nenhum Caixa de Balcão aberto para fechar.' });
      }

      const rawInformado = req.body?.saldoInformadoDinheiro;
      if (rawInformado === undefined || rawInformado === null || rawInformado === '') {
        return res.status(400).json({ error: 'Conferência cega: informe o valor físico contado em dinheiro.' });
      }
      const saldoInformado = Number(rawInformado);
      if (!Number.isFinite(saldoInformado) || saldoInformado < 0) {
        return res.status(400).json({ error: 'Valor contado em dinheiro inválido.' });
      }

      sincronizarResumoCaixaBalcao(caixa, ctx, empId);
      const diferenca = Number((saldoInformado - caixa.saldoEsperadoDinheiro).toFixed(2));
      const justificativa = String(req.body?.justificativaDivergencia || '').trim();

      if (Math.abs(diferenca) > 0.009 && !justificativa) {
        return res.status(400).json({
          error: `Há divergência de R$ ${diferenca.toFixed(2)}. Preencha a justificativa obrigatória.`,
        });
      }

      caixa.status = 'FECHADO';
      caixa.saldoInformadoDinheiro = Number(saldoInformado.toFixed(2));
      caixa.diferencaDinheiro = diferenca;
      caixa.diferencaTotal = diferenca;
      caixa.justificativaDivergencia = justificativa || undefined;
      caixa.fechadoEm = new Date().toISOString();
      caixa.fechadoPorNome = req.user?.nome || req.body?.fechadoPorNome || 'Conferente';
      if (req.body?.observacoes) {
        caixa.observacoes = String(req.body.observacoes).trim();
      }

      await persistirCaixaBalcaoSupabase(ctx, caixa);
      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'FECHAR_CAIXA_BALCAO',
        entidade: 'caixas_balcao',
        entidadeId: caixa.id,
        detalhes: {
          saldoEsperadoDinheiro: caixa.saldoEsperadoDinheiro,
          saldoInformadoDinheiro: caixa.saldoInformadoDinheiro,
          diferencaDinheiro: caixa.diferencaDinheiro,
          justificativa,
        },
      });

      return res.json({ sucesso: true, caixa });
    }
  );

  // ============================================================================
  // 2. COMPRAS GERENCIAIS (ENTRADA DE CARGA) & CUSTO MÉDIO PONDERADO
  // ============================================================================
  app.get('/api/compras-estoque', ctx.requireModule('estoque'), requireAdminOrSuper, async (req: Request, res: Response) => {
    await ctx.ensureInitialSync();
    const empId = ctx.getTargetEmpresaId(req) || 'emp1';
    const lista = ctx
      .getState()
      .comprasEstoque.filter((c) => ctx.belongsToTenant(c.empresaId, empId))
      .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm));
    return res.json(lista);
  });

  app.post(
    '/api/compras-estoque',
    ctx.requireModule('estoque'),
    requireAdminOrSuper,
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const fornecedorNome = String(req.body?.fornecedorNome || '').trim();
      const numeroReferencia = req.body?.numeroReferencia ? String(req.body.numeroReferencia).trim() : undefined;
      const itensRaw = Array.isArray(req.body?.itens) ? req.body.itens : [];
      const formaPagamento: FormaPagamento = req.body?.formaPagamento || 'PIX';
      const gerarContaPagar = Boolean(req.body?.gerarContaPagar);
      const dataVencimento = req.body?.dataVencimento ? String(req.body.dataVencimento).slice(0, 10) : hojeIsoDate();
      const observacoes = req.body?.observacoes ? String(req.body.observacoes).trim() : undefined;

      if (!fornecedorNome) {
        return res.status(400).json({ error: 'Nome do fornecedor / envasadora é obrigatório.' });
      }
      if (itensRaw.length === 0) {
        return res.status(400).json({ error: 'Adicione pelo menos um item à compra.' });
      }

      const supabase = ctx.getSupabase();
      const itensProcessados: CompraEstoque['itens'] = [];
      let valorTotal = 0;

      for (const raw of itensRaw) {
        const prod = state.produtos.find(
          (p) => p.id === raw.produtoId && ctx.belongsToTenant(p.empresaId, empId)
        );
        if (!prod) {
          return res.status(404).json({ error: `Produto não encontrado: ${raw.produtoId}` });
        }

        const qtdCheio = Math.max(0, Number(raw.quantidadeCheio) || 0);
        const qtdVazioDev = Math.max(0, Number(raw.quantidadeVazioDevolvido) || 0);
        const custoUnit = Math.max(0, Number(raw.custoUnitario) || 0);

        if (qtdCheio <= 0 && qtdVazioDev <= 0) {
          return res.status(400).json({ error: `Informe quantidade válida para "${prod.nome}".` });
        }

        const estoqueAnterior = Math.max(0, Number(prod.estoqueCheio ?? prod.estoqueAtual ?? 0));
        const custoAnterior = Math.max(0, Number(prod.precoCusto ?? 0));

        if (qtdCheio > 0 && custoUnit > 0) {
          const novoTotalQtd = estoqueAnterior + qtdCheio;
          const novoCusto =
            novoTotalQtd > 0 && custoAnterior > 0
              ? (estoqueAnterior * custoAnterior + qtdCheio * custoUnit) / novoTotalQtd
              : custoUnit;
          prod.precoCusto = Number(novoCusto.toFixed(2));
        }

        await ctx.registrarMovimentacaoEstoque({
          produtoId: prod.id,
          empresaId: empId,
          tipoMovimentacao: 'ENTRADA',
          deltaCheio: qtdCheio,
          deltaVazio: -qtdVazioDev,
          usuarioResponsavel: req.user?.nome || 'Compras',
          motivo: `Entrada de Carga${numeroReferencia ? ` (${numeroReferencia})` : ''} - ${fornecedorNome}`,
          executedByUserId: req.user?.id,
        });

        prod.estoqueAtual = prod.estoqueCheio;
        prod.atualizadoEm = new Date().toISOString();

        if (supabase) {
          await supabase
            .from('produtos')
            .update({
              preco_custo: prod.precoCusto,
              estoque_cheio: prod.estoqueCheio,
              estoque_atual: prod.estoqueCheio,
              estoque_vazio: prod.estoqueVazio,
              atualizado_em: prod.atualizadoEm,
            })
            .eq('id', prod.id);
        }

        const subtotal = Number((qtdCheio * custoUnit).toFixed(2));
        valorTotal += subtotal;
        itensProcessados.push({
          produtoId: prod.id,
          produtoNome: prod.nome,
          quantidadeCheio: qtdCheio,
          quantidadeVazioDevolvido: qtdVazioDev,
          custoUnitario: custoUnit,
          subtotal,
        });
      }

      const compra: CompraEstoque = {
        id: `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: empId,
        fornecedorNome,
        numeroReferencia,
        itens: itensProcessados,
        valorTotal: Number(valorTotal.toFixed(2)),
        formaPagamento,
        gerarContaPagar,
        dataVencimento: gerarContaPagar ? dataVencimento : undefined,
        status: 'CONCLUIDA',
        observacoes,
        usuarioNome: req.user?.nome || 'Operador',
        criadoEm: new Date().toISOString(),
      };

      state.comprasEstoque.unshift(compra);
      if (supabase) {
        try {
          await supabase.from('compras_estoque').insert([
            {
              id: compra.id,
              empresa_id: compra.empresaId,
              fornecedor_nome: compra.fornecedorNome,
              numero_referencia: compra.numeroReferencia || null,
              itens: compra.itens,
              valor_total: compra.valorTotal,
              forma_pagamento: compra.formaPagamento,
              gerar_conta_pagar: compra.gerarContaPagar,
              data_vencimento: compra.dataVencimento || null,
              status: compra.status,
              observacoes: compra.observacoes || null,
              usuario_nome: compra.usuarioNome || null,
              criado_em: compra.criadoEm,
            },
          ]);
        } catch (e: any) {
          console.warn('[Supabase CompraEstoque Insert] Erro:', e?.message || e);
        }
      }

      let contaPagarGerada: ContaPagar | null = null;
      if (gerarContaPagar && compra.valorTotal > 0) {
        contaPagarGerada = {
          id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresaId: empId,
          descricao: `Compra de Carga${numeroReferencia ? ` (${numeroReferencia})` : ''} - ${fornecedorNome}`,
          categoria: 'FORNECEDOR',
          fornecedorNome,
          valor: compra.valorTotal,
          dataVencimento,
          formaPagamento,
          status: dataVencimento < hojeIsoDate() ? 'ATRASADA' : 'PENDENTE',
          compraId: compra.id,
          observacoes,
          criadoPorNome: req.user?.nome || 'Compras',
          criadoEm: new Date().toISOString(),
        };
        state.contasPagar.unshift(contaPagarGerada);
        await persistirContaPagarSupabase(ctx, contaPagarGerada);
      }

      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'COMPRA_ESTOQUE_GERENCIAL',
        entidade: 'compras_estoque',
        entidadeId: compra.id,
        detalhes: { fornecedorNome, valorTotal: compra.valorTotal, itens: itensProcessados.length, gerarContaPagar },
      });

      return res.status(201).json({ sucesso: true, compra, contaPagar: contaPagarGerada });
    }
  );

  // ============================================================================
  // 3. CONTAS A PAGAR
  // ============================================================================
  app.get('/api/financeiro/contas-pagar', ctx.requireModule('acerto_financeiro'), requireAdminOrSuper, async (req: Request, res: Response) => {
    await ctx.ensureInitialSync();
    const empId = ctx.getTargetEmpresaId(req) || 'emp1';
    const hoje = hojeIsoDate();
    const { status, categoria } = req.query as { status?: string; categoria?: string };

    let lista = ctx
      .getState()
      .contasPagar.filter((c) => ctx.belongsToTenant(c.empresaId, empId))
      .map((c) => {
        if (c.status === 'PENDENTE' && c.dataVencimento && c.dataVencimento < hoje) {
          c.status = 'ATRASADA';
        }
        return c;
      });

    if (status && status !== 'TODAS') {
      lista = lista.filter((c) => c.status === status);
    }
    if (categoria && categoria !== 'TODAS') {
      lista = lista.filter((c) => c.categoria === categoria);
    }

    lista.sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento));
    return res.json(lista);
  });

  app.post(
    '/api/financeiro/contas-pagar',
    ctx.requireModule('acerto_financeiro'),
    requireAdminOrSuper,
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const descricao = String(req.body?.descricao || req.body?.motivo || '').trim();
      const valor = Number(req.body?.valor ?? 0);
      const dataVencimento = String(req.body?.dataVencimento || '').slice(0, 10);

      if (!descricao) return res.status(400).json({ error: 'Descrição é obrigatória.' });
      if (!Number.isFinite(valor) || valor <= 0) return res.status(400).json({ error: 'Valor deve ser maior que zero.' });
      if (!dataVencimento) return res.status(400).json({ error: 'Data de vencimento é obrigatória.' });

      const categoria: CategoriaContaPagar = req.body?.categoria || 'OUTROS';
      const statusInicial: ContaPagar['status'] =
        req.body?.status === 'PAGA'
          ? 'PAGA'
          : dataVencimento < hojeIsoDate()
          ? 'ATRASADA'
          : 'PENDENTE';

      const nova: ContaPagar = {
        id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: empId,
        descricao,
        categoria,
        fornecedorNome: req.body?.fornecedorNome ? String(req.body.fornecedorNome).trim() : undefined,
        valor: Number(valor.toFixed(2)),
        dataVencimento,
        dataPagamento: statusInicial === 'PAGA' ? req.body?.dataPagamento || hojeIsoDate() : undefined,
        formaPagamento: req.body?.formaPagamento || undefined,
        status: statusInicial,
        veiculoId: req.body?.veiculoId || undefined,
        recorrente: Boolean(req.body?.recorrente),
        observacoes: req.body?.observacoes ? String(req.body.observacoes).trim() : undefined,
        criadoPorNome: req.user?.nome || 'Financeiro',
        criadoEm: new Date().toISOString(),
      };

      ctx.getState().contasPagar.unshift(nova);
      await persistirContaPagarSupabase(ctx, nova);

      return res.status(201).json(nova);
    }
  );

  app.put(
    '/api/financeiro/contas-pagar/:id',
    ctx.requireModule('acerto_financeiro'),
    requireAdminOrSuper,
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const conta = ctx
        .getState()
        .contasPagar.find((c) => c.id === req.params.id && ctx.belongsToTenant(c.empresaId, empId));
      if (!conta) return res.status(404).json({ error: 'Conta a pagar não encontrada.' });

      const d = req.body || {};
      if (d.descricao !== undefined) conta.descricao = String(d.descricao).trim();
      if (d.categoria !== undefined) conta.categoria = d.categoria;
      if (d.fornecedorNome !== undefined) conta.fornecedorNome = d.fornecedorNome;
      if (d.valor !== undefined && Number(d.valor) > 0) conta.valor = Number(Number(d.valor).toFixed(2));
      if (d.dataVencimento !== undefined) conta.dataVencimento = String(d.dataVencimento).slice(0, 10);
      if (d.status !== undefined) conta.status = d.status;
      if (d.observacoes !== undefined) conta.observacoes = d.observacoes;
      if (d.recorrente !== undefined) conta.recorrente = Boolean(d.recorrente);

      await persistirContaPagarSupabase(ctx, conta);
      return res.json(conta);
    }
  );

  app.delete(
    '/api/financeiro/contas-pagar/:id',
    ctx.requireModule('acerto_financeiro'),
    requireAdminOrSuper,
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();
      const idx = state.contasPagar.findIndex(
        (c) => c.id === req.params.id && ctx.belongsToTenant(c.empresaId, empId)
      );
      if (idx === -1) return res.status(404).json({ error: 'Conta a pagar não encontrada.' });

      state.contasPagar.splice(idx, 1);
      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase.from('contas_pagar').delete().eq('id', req.params.id);
      }
      return res.json({ sucesso: true });
    }
  );

  app.post(
    '/api/financeiro/contas-pagar/:id/pagar',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('realizarAcertoCaixa', 'verDashboardGerencial'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const conta = ctx
        .getState()
        .contasPagar.find((c) => c.id === req.params.id && ctx.belongsToTenant(c.empresaId, empId));
      if (!conta) return res.status(404).json({ error: 'Conta a pagar não encontrada.' });
      if (conta.status === 'PAGA') return res.status(400).json({ error: 'Esta conta já está paga.' });

      conta.status = 'PAGA';
      conta.dataPagamento = req.body?.dataPagamento ? String(req.body.dataPagamento).slice(0, 10) : hojeIsoDate();
      conta.formaPagamento = req.body?.formaPagamento || conta.formaPagamento || 'PIX';
      if (req.body?.observacoes) {
        conta.observacoes = `${conta.observacoes ? `${conta.observacoes} | ` : ''}${String(req.body.observacoes).trim()}`;
      }

      await persistirContaPagarSupabase(ctx, conta);
      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'PAGAR_CONTA',
        entidade: 'contas_pagar',
        entidadeId: conta.id,
        detalhes: { valor: conta.valor, formaPagamento: conta.formaPagamento },
      });

      return res.json({ sucesso: true, conta });
    }
  );

  // ============================================================================
  // 4. COMODATOS & VALE-GÁS PRÉ-PAGO
  // ============================================================================
  app.get('/api/vasilhames/comodatos', ctx.requireModule('vasilhames'), async (req: Request, res: Response) => {
    await ctx.ensureInitialSync();
    const empId = ctx.getTargetEmpresaId(req) || 'emp1';
    const { clienteId, tipoRegistro, status } = req.query as {
      clienteId?: string;
      tipoRegistro?: string;
      status?: string;
    };

    let lista = ctx
      .getState()
      .comodatosVasilhames.filter((c) => ctx.belongsToTenant(c.empresaId, empId));
    if (clienteId) lista = lista.filter((c) => c.clienteId === clienteId);
    if (tipoRegistro) lista = lista.filter((c) => c.tipoRegistro === tipoRegistro);
    if (status) lista = lista.filter((c) => c.status === status);

    lista.sort((a, b) => Date.parse(b.atualizadoEm) - Date.parse(a.atualizadoEm));
    return res.json(lista);
  });

  app.post(
    '/api/vasilhames/comodatos',
    ctx.requireModule('vasilhames'),
    ctx.requirePermission('ajustarEstoque', 'acessarCadastros'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const cliente = state.clientes.find(
        (c) => c.id === req.body?.clienteId && ctx.belongsToTenant(c.empresaId, empId)
      );
      if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });

      const tipoRegistro: ComodatoVasilhame['tipoRegistro'] =
        req.body?.tipoRegistro === 'VALE_GAS_PRE_PAGO' ? 'VALE_GAS_PRE_PAGO' : 'COMODATO';
      const tipoVasilhame: TipoVasilhame = req.body?.tipoVasilhame || 'P13';
      const quantidadeContratada = Math.floor(Number(req.body?.quantidadeContratada ?? 0));
      if (!Number.isFinite(quantidadeContratada) || quantidadeContratada <= 0) {
        return res.status(400).json({ error: 'Quantidade contratada deve ser maior que zero.' });
      }

      const agora = new Date().toISOString();
      const novo: ComodatoVasilhame = {
        id: `com_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: empId,
        clienteId: cliente.id,
        clienteNome: cliente.nome,
        tipoRegistro,
        tipoVasilhame,
        produtoId: req.body?.produtoId || undefined,
        quantidadeContratada,
        quantidadeSaldo:
          req.body?.quantidadeSaldo !== undefined
            ? Math.max(0, Math.floor(Number(req.body.quantidadeSaldo)))
            : quantidadeContratada,
        valorCaucaoOuPago: Math.max(0, Number(req.body?.valorCaucaoOuPago ?? 0)),
        status: 'ATIVO',
        observacoes: req.body?.observacoes ? String(req.body.observacoes).trim() : undefined,
        criadoEm: agora,
        atualizadoEm: agora,
      };

      // Se for Comodato e solicitado saída física da base, movimenta o estoque e o saldo do cliente
      if (tipoRegistro === 'COMODATO' && req.body?.movimentarEstoqueBase) {
        const prodAlvo =
          (novo.produtoId &&
            state.produtos.find((p) => p.id === novo.produtoId && ctx.belongsToTenant(p.empresaId, empId))) ||
          state.produtos.find((p) => p.tipoVasilhame === tipoVasilhame && ctx.belongsToTenant(p.empresaId, empId));
        if (prodAlvo) {
          await ctx.registrarMovimentacaoEstoque({
            produtoId: prodAlvo.id,
            empresaId: empId,
            tipoMovimentacao: 'AJUSTE_MANUAL',
            deltaCheio: 0,
            deltaVazio: -quantidadeContratada,
            usuarioResponsavel: req.user?.nome || 'Comodato',
            motivo: `Saída de ${quantidadeContratada}x ${tipoVasilhame} em Comodato para ${cliente.nome}`,
          });
        }
        const chave = tipoVasilhame === 'P13' || tipoVasilhame === 'P20L' || tipoVasilhame === 'P45' ? tipoVasilhame : null;
        if (chave) {
          cliente.vasilhamesComCliente = {
            P13: cliente.vasilhamesComCliente?.P13 || 0,
            P20L: cliente.vasilhamesComCliente?.P20L || 0,
            P45: cliente.vasilhamesComCliente?.P45 || 0,
            [chave]: (cliente.vasilhamesComCliente?.[chave] || 0) + quantidadeContratada,
          };
          const sup = ctx.getSupabase();
          if (sup) {
            await sup
              .from('clientes')
              .update({ vasilhames_com_cliente: cliente.vasilhamesComCliente })
              .eq('id', cliente.id);
          }
        }
      }

      state.comodatosVasilhames.unshift(novo);
      await persistirComodatoSupabase(ctx, novo);

      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: `CRIAR_${tipoRegistro}`,
        entidade: 'comodatos_vasilhames',
        entidadeId: novo.id,
        detalhes: { clienteNome: cliente.nome, tipoVasilhame, quantidadeContratada },
      });

      return res.status(201).json(novo);
    }
  );

  app.put(
    '/api/vasilhames/comodatos/:id',
    ctx.requireModule('vasilhames'),
    ctx.requirePermission('ajustarEstoque', 'acessarCadastros', 'emitirPedidos'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const comodato = state.comodatosVasilhames.find(
        (c) => c.id === req.params.id && ctx.belongsToTenant(c.empresaId, empId)
      );
      if (!comodato) return res.status(404).json({ error: 'Registro de comodato/vale não encontrado.' });

      const d = req.body || {};
      const baixarQtd = Number(d.baixarQuantidade ?? 0);

      if (Number.isFinite(baixarQtd) && baixarQtd > 0) {
        if (comodato.status === 'ENCERRADO' || comodato.quantidadeSaldo <= 0) {
          return res.status(400).json({ error: 'Este contrato/vale já está encerrado ou sem saldo.' });
        }
        if (baixarQtd > comodato.quantidadeSaldo) {
          return res.status(400).json({
            error: `Saldo insuficiente (${comodato.quantidadeSaldo} restante(s)).`,
          });
        }
        comodato.quantidadeSaldo = Math.max(0, comodato.quantidadeSaldo - Math.floor(baixarQtd));
        if (comodato.quantidadeSaldo === 0) {
          comodato.status = 'ENCERRADO';
        }
      } else {
        if (d.quantidadeSaldo !== undefined) {
          comodato.quantidadeSaldo = Math.max(0, Math.floor(Number(d.quantidadeSaldo)));
        }
        if (d.status === 'ATIVO' || d.status === 'ENCERRADO') {
          comodato.status = d.status;
        }
        if (d.valorCaucaoOuPago !== undefined) {
          comodato.valorCaucaoOuPago = Math.max(0, Number(d.valorCaucaoOuPago) || 0);
        }
      }

      if (d.observacoes !== undefined) {
        comodato.observacoes = String(d.observacoes).trim();
      }
      comodato.atualizadoEm = new Date().toISOString();

      await persistirComodatoSupabase(ctx, comodato);
      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'ATUALIZAR_COMODATO_VALE',
        entidade: 'comodatos_vasilhames',
        entidadeId: comodato.id,
        detalhes: { baixarQtd, quantidadeSaldo: comodato.quantidadeSaldo, status: comodato.status },
      });

      return res.json({ sucesso: true, comodato });
    }
  );

  // ============================================================================
  // 5. INVENTÁRIO CÍCLICO (CONTAGEM CEGA)
  // ============================================================================
  app.post(
    '/api/estoque/inventario',
    ctx.requireModule('estoque'),
    ctx.requirePermission('ajustarEstoque'),
    async (req: any, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();

      const itensRaw = Array.isArray(req.body?.itens) ? req.body.itens : [];
      if (itensRaw.length === 0) {
        return res.status(400).json({ error: 'Informe pelo menos um item contado no inventário.' });
      }

      const observacoes = req.body?.observacoes ? String(req.body.observacoes).trim() : '';
      const usuarioResponsavel = req.body?.usuarioResponsavel || req.user?.nome || 'Inventário Cíclico';

      const ajustes: Array<{
        produtoId: string;
        produtoNome: string;
        cheioSistema: number;
        cheioContado: number;
        diferencaCheio: number;
        vazioSistema: number;
        vazioContado: number;
        diferencaVazio: number;
      }> = [];

      for (const raw of itensRaw) {
        const prod = state.produtos.find(
          (p) => p.id === raw.produtoId && ctx.belongsToTenant(p.empresaId, empId)
        );
        if (!prod) continue;

        const cheioSistema = Number(prod.estoqueCheio ?? prod.estoqueAtual ?? 0);
        const vazioSistema = Number(prod.estoqueVazio ?? 0);
        const cheioContado = Math.max(0, Number(raw.contagemCheio ?? cheioSistema));
        const vazioContado =
          raw.contagemVazio !== undefined && raw.contagemVazio !== null && raw.contagemVazio !== ''
            ? Math.max(0, Number(raw.contagemVazio))
            : vazioSistema;

        const deltaCheio = Number((cheioContado - cheioSistema).toFixed(3));
        const deltaVazio = Number((vazioContado - vazioSistema).toFixed(3));

        if (deltaCheio !== 0 || deltaVazio !== 0) {
          await ctx.registrarMovimentacaoEstoque({
            produtoId: prod.id,
            empresaId: empId,
            tipoMovimentacao: 'AJUSTE_MANUAL',
            deltaCheio,
            deltaVazio,
            usuarioResponsavel,
            motivo: `Inventário Cíclico (Contagem Cega)${observacoes ? `: ${observacoes}` : ''}`,
            executedByUserId: req.user?.id,
          });
          prod.estoqueAtual = prod.estoqueCheio;
        }

        ajustes.push({
          produtoId: prod.id,
          produtoNome: prod.nome,
          cheioSistema,
          cheioContado,
          diferencaCheio: deltaCheio,
          vazioSistema,
          vazioContado,
          diferencaVazio: deltaVazio,
        });
      }

      const totalDivergencias = ajustes.filter((a) => a.diferencaCheio !== 0 || a.diferencaVazio !== 0).length;

      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: usuarioResponsavel,
        acao: 'INVENTARIO_CICLICO',
        entidade: 'movimentacoes_estoque',
        detalhes: { totalConferidos: ajustes.length, totalDivergencias, observacoes },
      });

      return res.json({
        sucesso: true,
        totalConferidos: ajustes.length,
        totalDivergencias,
        ajustes,
      });
    }
  );

  // ============================================================================
  // 6. DRE GERENCIAL COMPLETO & INSIGHTS OPERACIONAIS
  // ============================================================================
  app.get(
    '/api/gerencia/dre-completo',
    ctx.requireModule('acerto_financeiro'),
    requireAdminOrSuper,
    async (req: Request, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const { inicio, fim } = req.query as { inicio?: string; fim?: string };
      const resumo = calcularDreCompleto(ctx, empId, inicio, fim);
      return res.json(resumo);
    }
  );

  app.get(
    '/api/gerencia/analise-vendas',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('verDashboardGerencial'),
    async (req: Request, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const q = req.query as Record<string, string | undefined>;
      const baseTemporal = (q.baseTemporal || 'criadoEm') as BaseTemporalAnalise;
      if (!['criadoEm', 'entregueEm', 'concluidoEm'].includes(baseTemporal)) {
        return res.status(400).json({ error: 'baseTemporal inválida.', codigoErro: 'PARAMETRO_INVALIDO' });
      }
      const filtros: AnaliseVendasFiltros = {
        inicio: q.inicio,
        fim: q.fim,
        baseTemporal,
        status: (q.status || 'validos') as StatusFiltroAnalise,
        categoria: q.categoria,
        produtoId: q.produtoId,
        pagamento: q.pagamento,
        canal: q.canal,
        hora: q.hora,
        diaSemana: q.diaSemana,
        incluirAnterior: q.incluirAnterior === '1' || q.incluirAnterior === 'true',
      };
      const resumo = calcularAnaliseVendas(ctx, empId, filtros);
      return res.json(resumo);
    }
  );

  app.post(
    '/api/gerencia/insights-ia',
    ctx.requireModule('acerto_financeiro'),
    ctx.requirePermission('verDashboardGerencial', 'realizarAcertoCaixa'),
    async (req: Request, res: Response) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const state = ctx.getState();
      const { inicio, fim } = (req.body || {}) as { inicio?: string; fim?: string };

      const dre = calcularDreCompleto(ctx, empId, inicio, fim);
      const produtosEmpresa = state.produtos.filter((p) => ctx.belongsToTenant(p.empresaId, empId));
      const clientesEmpresa = state.clientes.filter((c) => ctx.belongsToTenant(c.empresaId, empId));
      const contasAtrasadas = state.contasPagar.filter(
        (cp) =>
          ctx.belongsToTenant(cp.empresaId, empId) &&
          cp.status !== 'PAGA' &&
          cp.status !== 'CANCELADA' &&
          cp.dataVencimento < hojeIsoDate()
      );
      const estoqueBaixo = produtosEmpresa.filter(
        (p) => (p.estoqueCheio ?? 0) <= (p.estoqueMinimo ?? 5)
      );
      const fiadoAberto = clientesEmpresa.reduce((acc, c) => acc + (Number(c.saldoDevedor) || 0), 0);
      const quebrasCaixa = state.fechamentos
        .filter((f) => ctx.belongsToTenant(f.empresaId, empId) && dentroDoIntervalo(f.data, inicio ? Date.parse(inicio) : null, fim ? Date.parse(fim) : null))
        .reduce((acc, f) => acc + (Number(f.diferenca) || 0), 0);

      // Insights determinísticos ricos (sempre disponíveis como fallback ou base)
      const insightsLocais: Array<{ titulo: string; impacto: 'POSITIVO' | 'ALERTA' | 'CRITICO'; acao: string }> = [];

      if (dre.margemLiquidaPercent >= 15) {
        insightsLocais.push({
          titulo: `Margem líquida saudável (${dre.margemLiquidaPercent.toFixed(1)}%)`,
          impacto: 'POSITIVO',
          acao: `Lucro líquido de R$ ${dre.lucroLiquido.toFixed(2)} sobre R$ ${dre.receitaLiquida.toFixed(2)} líquidos.`,
        });
      } else if (dre.totalPedidosEntregues > 0) {
        insightsLocais.push({
          titulo: `Margem líquida comprimida (${dre.margemLiquidaPercent.toFixed(1)}%)`,
          impacto: dre.lucroLiquido < 0 ? 'CRITICO' : 'ALERTA',
          acao: `Despesas totais (R$ ${dre.despesasTotais.toFixed(2)}) e CMV (R$ ${dre.cmvEstimado.toFixed(2)}) estão pressionando o resultado. Revise custos de carga e taxas de entrega.`,
        });
      }

      if (dre.produtosSemCustoCount > 0) {
        insightsLocais.push({
          titulo: `${dre.produtosSemCustoCount} produto(s) vendidos sem custo unitário`,
          impacto: 'ALERTA',
          acao: 'Lance compras no Estoque ou preencha o Custo Unitário nos Cadastros para precisão total do CMV e margem.',
        });
      }

      if (estoqueBaixo.length > 0) {
        insightsLocais.push({
          titulo: `${estoqueBaixo.length} item(ns) no estoque mínimo ou zerado`,
          impacto: 'CRITICO',
          acao: `Priorize reposição de: ${estoqueBaixo.slice(0, 3).map((p) => p.nome).join(', ')}.`,
        });
      }

      if (contasAtrasadas.length > 0) {
        const totalAtr = contasAtrasadas.reduce((a, c) => a + (Number(c.valor) || 0), 0);
        insightsLocais.push({
          titulo: `${contasAtrasadas.length} conta(s) a pagar em atraso (R$ ${totalAtr.toFixed(2)})`,
          impacto: 'CRITICO',
          acao: 'Regularize no painel Contas a Pagar para evitar juros e bloqueio de fornecedores.',
        });
      }

      if (fiadoAberto > 0) {
        insightsLocais.push({
          titulo: `R$ ${fiadoAberto.toFixed(2)} em Fiado a receber`,
          impacto: fiadoAberto > dre.receitaLiquida * 0.3 && dre.receitaLiquida > 0 ? 'ALERTA' : 'POSITIVO',
          acao: `Recebimentos no período: R$ ${dre.recebimentosFiadoPeriodo.toFixed(2)}. Use a Régua de Cobrança no Acerto de Caixa.`,
        });
      }

      if (quebrasCaixa < -1) {
        insightsLocais.push({
          titulo: `Quebra acumulada nos fechamentos: R$ ${quebrasCaixa.toFixed(2)}`,
          impacto: 'ALERTA',
          acao: 'Reforce a conferência cega e verifique justificativas no Histórico de Turnos.',
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ apiKey });
          const prompt = `Você é um consultor financeiro e operacional de distribuidoras de gás/água e delivery.
Analise os indicadores reais abaixo (valores em BRL) e responda em JSON com:
- resumoExecutivo: string (máximo 2 frases objetivas)
- insights: array de até 4 objetos { titulo: string, impacto: 'POSITIVO' | 'ALERTA' | 'CRITICO', acao: string }

Dados do período:
- Receita Bruta: R$ ${dre.receitaBruta.toFixed(2)} | Descontos: R$ ${dre.descontosECupons.toFixed(2)} | Cashback: R$ ${dre.cashbackConcedido.toFixed(2)}
- Receita Líquida: R$ ${dre.receitaLiquida.toFixed(2)} | CMV Estimado: R$ ${dre.cmvEstimado.toFixed(2)}
- Despesas (Contas + Frota): R$ ${dre.despesasTotais.toFixed(2)} (Frota: R$ ${dre.despesasFrota.toFixed(2)})
- Lucro Líquido: R$ ${dre.lucroLiquido.toFixed(2)} (Margem: ${dre.margemLiquidaPercent.toFixed(1)}%)
- Pedidos Entregues: ${dre.totalPedidosEntregues} | Cancelados: ${dre.totalCancelados}
- Fiado em aberto total: R$ ${fiadoAberto.toFixed(2)} | Recebido no período: R$ ${dre.recebimentosFiadoPeriodo.toFixed(2)}
- Itens com estoque baixo: ${estoqueBaixo.length} | Contas atrasadas: ${contasAtrasadas.length}`;

          const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: { responseMimeType: 'application/json' },
          });
          const rawText = response.text || '';
          const parsed = JSON.parse(rawText);
          if (parsed && Array.isArray(parsed.insights)) {
            return res.json({
              fonte: 'gemini-2.5-flash',
              resumoExecutivo: parsed.resumoExecutivo || '',
              insights: parsed.insights.slice(0, 4),
              metricasBase: { fiadoAberto, estoqueBaixoCount: estoqueBaixo.length, contasAtrasadasCount: contasAtrasadas.length },
            });
          }
        } catch (err: any) {
          console.warn('[Insights IA Gemini Fallback]', err?.message || err);
        }
      }

      return res.json({
        fonte: 'analitico-local',
        resumoExecutivo:
          dre.totalPedidosEntregues > 0
            ? `No período, foram concluídos ${dre.totalPedidosEntregues} pedidos com receita líquida de R$ ${dre.receitaLiquida.toFixed(2)} e lucro líquido de R$ ${dre.lucroLiquido.toFixed(2)} (${dre.margemLiquidaPercent.toFixed(1)}%).`
            : 'Sem pedidos entregues/concluídos no período selecionado para apuração de resultado.',
        insights: insightsLocais.slice(0, 5),
        metricasBase: { fiadoAberto, estoqueBaixoCount: estoqueBaixo.length, contasAtrasadasCount: contasAtrasadas.length },
      });
    }
  );
}
