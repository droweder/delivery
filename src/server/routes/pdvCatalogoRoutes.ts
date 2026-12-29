import crypto from 'crypto';
import type { Express } from 'express';
import type {
  Cliente,
  CupomDesconto,
  Empresa,
  ExtratoCashback,
  FormaPagamento,
  ItemPedido,
  Pedido,
  PedidoEvento,
  Produto,
} from '../../types.js';
import type { ServerRouteContext } from '../types.js';
import {
  aplicarPromocao,
  dataNoFuso,
  empresaPodeVender,
  fusoDaEmpresa,
  isoNoFuso,
  motivoLimiteVenda,
  quantidadeVendidaNoDia,
  quantidadesTotaisPorProduto,
  recorrenciaDisponivelHoje,
  rotuloPromocao,
  textoPedidoRecorrente,
} from '../../lib/operacaoRegras.js';
import { gerarPixCopiaCola, sanitizarTxid } from '../../lib/pixPayload.js';

function limparDigitos(val?: string | null): string {
  return String(val || '').replace(/\D/g, '');
}

function normalizarSlug(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function encontrarEmpresaPorSlugOuId(empresas: Empresa[], slugOrId: string): Empresa | undefined {
  const alvo = String(slugOrId || '').trim().toLowerCase();
  if (!alvo) return undefined;
  return (
    empresas.find((e) => e.slug && e.slug.toLowerCase() === alvo) ||
    empresas.find((e) => e.id.toLowerCase() === alvo) ||
    empresas.find((e) => normalizarSlug(e.nomeFantasia) === alvo)
  );
}

function mapCupomFromDb(r: any): CupomDesconto {
  return {
    id: String(r.id),
    empresaId: String(r.empresa_id || r.empresaId || 'emp1'),
    codigo: String(r.codigo || '').toUpperCase().trim(),
    tipo: r.tipo === 'VALOR_FIXO' ? 'VALOR_FIXO' : 'PERCENTUAL',
    valor: Number(r.valor || 0),
    pedidoMinimo: Number(r.pedido_minimo ?? r.pedidoMinimo ?? 0),
    limiteUsos: r.limite_usos != null ? Number(r.limite_usos) : r.limiteUsos ?? null,
    usosAtuais: Number(r.usos_atuais ?? r.usosAtuais ?? 0),
    validoAte: r.valido_ate ?? r.validoAte ?? null,
    ativo: r.ativo !== false,
    criadoEm: String(r.criado_em || r.criadoEm || new Date().toISOString()),
  };
}

async function sincronizarCuponsTenant(ctx: ServerRouteContext, empId: string | null) {
  const state = ctx.getState();
  const supabase = ctx.getSupabase();
  if (!supabase || !empId) return;
  try {
    const { data, error } = await supabase
      .from('cupons_desconto')
      .select('*')
      .eq('empresa_id', empId);
    if (!error && Array.isArray(data)) {
      const outros = state.cuponsDesconto.filter((c) => !ctx.belongsToTenant(c.empresaId, empId));
      state.cuponsDesconto = [...outros, ...data.map(mapCupomFromDb)];
    }
  } catch {
    // Fallback silencioso para memória
  }
}

function validarCupomRegra(
  cupons: CupomDesconto[],
  ctx: ServerRouteContext,
  empId: string,
  codigoRaw: string,
  subtotal: number
): { valido: boolean; cupom?: CupomDesconto; desconto: number; error?: string } {
  const codigo = String(codigoRaw || '').trim().toUpperCase();
  if (!codigo) {
    return { valido: false, desconto: 0, error: 'Informe o código do cupom.' };
  }
  const cupom = cupons.find(
    (c) => ctx.belongsToTenant(c.empresaId, empId) && c.codigo.toUpperCase() === codigo
  );
  if (!cupom) {
    return { valido: false, desconto: 0, error: 'Cupom não encontrado.' };
  }
  if (!cupom.ativo) {
    return { valido: false, desconto: 0, error: 'Este cupom está inativo.' };
  }
  if (cupom.validoAte) {
    const limiteMs = Date.parse(
      cupom.validoAte.length === 10 ? `${cupom.validoAte}T23:59:59.999Z` : cupom.validoAte
    );
    if (Number.isFinite(limiteMs) && Date.now() > limiteMs) {
      return { valido: false, desconto: 0, error: 'Cupom expirado.' };
    }
  }
  if (cupom.limiteUsos != null && cupom.limiteUsos > 0 && cupom.usosAtuais >= cupom.limiteUsos) {
    return { valido: false, desconto: 0, error: 'Limite de usos deste cupom foi atingido.' };
  }
  const sub = Math.max(0, Number(subtotal) || 0);
  if (cupom.pedidoMinimo > 0 && sub < cupom.pedidoMinimo - 0.009) {
    return {
      valido: false,
      desconto: 0,
      error: `Pedido mínimo de R$ ${cupom.pedidoMinimo.toFixed(2)} para este cupom.`,
    };
  }
  const desconto =
    cupom.tipo === 'PERCENTUAL'
      ? Number(((sub * Math.min(100, cupom.valor)) / 100).toFixed(2))
      : Number(Math.min(sub, Math.max(0, cupom.valor)).toFixed(2));
  return { valido: true, cupom, desconto };
}

function construirEventosSinteticos(pedido: Pedido): PedidoEvento[] {
  const base: PedidoEvento[] = [];
  const empId = pedido.empresaId || 'emp1';
  if (pedido.criadoEm) {
    base.push({
      id: `evt_syn_criado_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'PEDIDO_CRIADO',
      descricao: `Pedido ${pedido.codigo} registrado (${pedido.origemCanal || 'PDV'})`,
      usuarioId: pedido.emitidoPorId,
      usuarioNome: pedido.emitidoPorNome || 'PDV',
      criadoEm: pedido.criadoEm,
    });
  }
  if (pedido.despachadoEm) {
    base.push({
      id: `evt_syn_desp_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'DESPACHADO',
      descricao: `Saiu para entrega${pedido.entregadorNome ? ` com ${pedido.entregadorNome}` : ''}`,
      usuarioNome: pedido.despachadoPor || pedido.entregadorNome,
      criadoEm: pedido.despachadoEm,
    });
  }
  if (pedido.aceitoEntregadorEm) {
    base.push({
      id: `evt_syn_aceito_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'ROTA_ACEITA',
      descricao: 'Entregador aceitou a rota no aplicativo',
      usuarioNome: pedido.entregadorNome,
      criadoEm: pedido.aceitoEntregadorEm,
    });
  }
  if (pedido.chegadaClienteEm) {
    base.push({
      id: `evt_syn_chegada_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'NO_CLIENTE',
      descricao: 'Entregador chegou no endereço do cliente',
      usuarioNome: pedido.entregadorNome,
      criadoEm: pedido.chegadaClienteEm,
    });
  }
  if (pedido.devolvidoEm) {
    base.push({
      id: `evt_syn_dev_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'DEVOLVIDO_CORRECAO',
      descricao: `Devolvido para correção${pedido.motivoDevolucao ? `: ${pedido.motivoDevolucao}` : ''}`,
      usuarioNome: pedido.devolvidoPorNome,
      criadoEm: pedido.devolvidoEm,
    });
  }
  if (pedido.entregueEm) {
    base.push({
      id: `evt_syn_entregue_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'ENTREGUE',
      descricao: 'Entrega confirmada',
      usuarioNome: pedido.entreguePor || pedido.entregadorNome,
      criadoEm: pedido.entregueEm,
    });
  }
  if (pedido.concluidoEm) {
    base.push({
      id: `evt_syn_concl_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'CONCLUIDO',
      descricao: 'Pedido finalizado / acerto concluído',
      criadoEm: pedido.concluidoEm,
    });
  }
  if (pedido.canceladoEm) {
    base.push({
      id: `evt_syn_canc_${pedido.id}`,
      empresaId: empId,
      pedidoId: pedido.id,
      tipo: 'CANCELADO',
      descricao: `Pedido cancelado${pedido.motivoCancelamento ? `: ${pedido.motivoCancelamento}` : ''}`,
      criadoEm: pedido.canceladoEm,
    });
  }
  return base;
}

function somarDiasIso(isoDate: string, dias: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + dias));
  return dt.toISOString().slice(0, 10);
}

export function registerPdvCatalogoRoutes(app: Express, ctx: ServerRouteContext) {
  // --------------------------------------------------------------------------
  // 1. TIMELINE ESTRUTURADA DE EVENTOS DO PEDIDO
  // --------------------------------------------------------------------------
  app.get('/api/pedidos/:id/eventos', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const { id } = req.params;
      const pedidos = await ctx.getFreshPedidos();
      const pedido = pedidos.find((p) => p.id === id && ctx.belongsToTenant(p.empresaId, empId));
      if (!pedido) {
        return res.status(404).json({ error: 'Pedido não encontrado.' });
      }

      const state = ctx.getState();
      let eventos = state.pedidosEventos.filter(
        (ev) => ev.pedidoId === id && ctx.belongsToTenant(ev.empresaId, empId)
      );

      const supabase = ctx.getSupabase();
      if (supabase) {
        const { data, error } = await supabase
          .from('pedidos_eventos')
          .select('*')
          .eq('pedido_id', id)
          .order('criado_em', { ascending: true });
        if (!error && Array.isArray(data) && data.length > 0) {
          const mapeados: PedidoEvento[] = data.map((r: any) => ({
            id: String(r.id),
            empresaId: String(r.empresa_id || pedido.empresaId || 'emp1'),
            pedidoId: String(r.pedido_id),
            tipo: String(r.tipo || 'EVENTO'),
            descricao: String(r.descricao || ''),
            metadata: r.metadata || undefined,
            usuarioId: r.usuario_id || undefined,
            usuarioNome: r.usuario_nome || undefined,
            criadoEm: String(r.criado_em || new Date().toISOString()),
          }));
          const ids = new Set(mapeados.map((e) => e.id));
          eventos = [...mapeados, ...eventos.filter((e) => !ids.has(e.id))];
        }
      }

      if (eventos.length === 0) {
        eventos = construirEventosSinteticos(pedido);
      }

      eventos.sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
      res.json({ pedidoId: pedido.id, pedidoCodigo: pedido.codigo, eventos });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao buscar eventos do pedido.' });
    }
  });

  // --------------------------------------------------------------------------
  // 2. CUPONS DE DESCONTO (CRUD + VALIDAÇÃO)
  // --------------------------------------------------------------------------
  app.get('/api/cupons', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      await sincronizarCuponsTenant(ctx, empId);
      const lista = ctx
        .getState()
        .cuponsDesconto.filter((c) => ctx.belongsToTenant(c.empresaId, empId))
        .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
      res.json(lista);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao listar cupons.' });
    }
  });

  app.post('/api/cupons', ctx.requirePermission('acessarCadastros'), async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      await sincronizarCuponsTenant(ctx, empId);
      const state = ctx.getState();

      const codigo = String(req.body?.codigo || '').trim().toUpperCase().replace(/\s+/g, '');
      const tipo = req.body?.tipo === 'VALOR_FIXO' ? 'VALOR_FIXO' : 'PERCENTUAL';
      const valor = Number(req.body?.valor || 0);
      const pedidoMinimo = Math.max(0, Number(req.body?.pedidoMinimo || 0));
      const limiteUsosRaw = req.body?.limiteUsos;
      const limiteUsos =
        limiteUsosRaw != null && limiteUsosRaw !== '' && Number(limiteUsosRaw) > 0
          ? Math.floor(Number(limiteUsosRaw))
          : null;
      const validoAte = req.body?.validoAte ? String(req.body.validoAte).trim() : null;
      const ativo = req.body?.ativo !== false;

      if (!codigo) return res.status(400).json({ error: 'Código do cupom é obrigatório.' });
      if (!Number.isFinite(valor) || valor <= 0) {
        return res.status(400).json({ error: 'Valor do desconto deve ser maior que zero.' });
      }
      if (tipo === 'PERCENTUAL' && valor > 100) {
        return res.status(400).json({ error: 'Desconto percentual não pode exceder 100%.' });
      }
      const duplicado = state.cuponsDesconto.find(
        (c) => ctx.belongsToTenant(c.empresaId, empId) && c.codigo.toUpperCase() === codigo
      );
      if (duplicado) {
        return res.status(400).json({ error: `Já existe um cupom com o código "${codigo}".` });
      }

      const novo: CupomDesconto = {
        id: `cup_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        empresaId: empId,
        codigo,
        tipo,
        valor,
        pedidoMinimo,
        limiteUsos,
        usosAtuais: 0,
        validoAte,
        ativo,
        criadoEm: new Date().toISOString(),
      };
      state.cuponsDesconto.unshift(novo);

      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase.from('cupons_desconto').upsert([
          {
            id: novo.id,
            empresa_id: novo.empresaId,
            codigo: novo.codigo,
            tipo: novo.tipo,
            valor: novo.valor,
            pedido_minimo: novo.pedidoMinimo,
            limite_usos: novo.limiteUsos,
            usos_atuais: novo.usosAtuais,
            valido_ate: novo.validoAte,
            ativo: novo.ativo,
            criado_em: novo.criadoEm,
          },
        ]);
      }

      await ctx.registrarAuditLog({
        empresaId: empId,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'CUPOM_CRIADO',
        entidade: 'cupons_desconto',
        entidadeId: novo.id,
        detalhes: { codigo: novo.codigo, tipo: novo.tipo, valor: novo.valor },
      });

      res.status(201).json(novo);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao criar cupom.' });
    }
  });

  app.put('/api/cupons/:id', ctx.requirePermission('acessarCadastros'), async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      await sincronizarCuponsTenant(ctx, empId);
      const state = ctx.getState();
      const { id } = req.params;
      const cupom = state.cuponsDesconto.find((c) => c.id === id && ctx.belongsToTenant(c.empresaId, empId));
      if (!cupom) return res.status(404).json({ error: 'Cupom não encontrado.' });

      if (req.body?.codigo !== undefined) {
        const novoCod = String(req.body.codigo).trim().toUpperCase().replace(/\s+/g, '');
        if (!novoCod) return res.status(400).json({ error: 'Código inválido.' });
        const conflito = state.cuponsDesconto.find(
          (c) => c.id !== id && ctx.belongsToTenant(c.empresaId, empId) && c.codigo.toUpperCase() === novoCod
        );
        if (conflito) return res.status(400).json({ error: `Código "${novoCod}" já está em uso.` });
        cupom.codigo = novoCod;
      }
      if (req.body?.tipo !== undefined) {
        cupom.tipo = req.body.tipo === 'VALOR_FIXO' ? 'VALOR_FIXO' : 'PERCENTUAL';
      }
      if (req.body?.valor !== undefined) {
        const v = Number(req.body.valor);
        if (!Number.isFinite(v) || v <= 0) return res.status(400).json({ error: 'Valor inválido.' });
        cupom.valor = cupom.tipo === 'PERCENTUAL' ? Math.min(100, v) : v;
      }
      if (req.body?.pedidoMinimo !== undefined) {
        cupom.pedidoMinimo = Math.max(0, Number(req.body.pedidoMinimo) || 0);
      }
      if (req.body?.limiteUsos !== undefined) {
        const l = req.body.limiteUsos;
        cupom.limiteUsos = l != null && l !== '' && Number(l) > 0 ? Math.floor(Number(l)) : null;
      }
      if (req.body?.validoAte !== undefined) {
        cupom.validoAte = req.body.validoAte ? String(req.body.validoAte).trim() : null;
      }
      if (req.body?.ativo !== undefined) {
        cupom.ativo = Boolean(req.body.ativo);
      }

      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase.from('cupons_desconto').upsert([
          {
            id: cupom.id,
            empresa_id: cupom.empresaId,
            codigo: cupom.codigo,
            tipo: cupom.tipo,
            valor: cupom.valor,
            pedido_minimo: cupom.pedidoMinimo,
            limite_usos: cupom.limiteUsos,
            usos_atuais: cupom.usosAtuais,
            valido_ate: cupom.validoAte,
            ativo: cupom.ativo,
            criado_em: cupom.criadoEm,
          },
        ]);
      }

      res.json(cupom);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao atualizar cupom.' });
    }
  });

  app.delete('/api/cupons/:id', ctx.requirePermission('acessarCadastros'), async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();
      const { id } = req.params;
      const idx = state.cuponsDesconto.findIndex((c) => c.id === id && ctx.belongsToTenant(c.empresaId, empId));
      if (idx === -1) return res.status(404).json({ error: 'Cupom não encontrado.' });

      state.cuponsDesconto.splice(idx, 1);
      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase.from('cupons_desconto').delete().eq('id', id);
      }
      res.json({ sucesso: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao remover cupom.' });
    }
  });

  app.post('/api/cupons/validar', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      await sincronizarCuponsTenant(ctx, empId);
      const { codigo, subtotal } = req.body || {};
      const resultado = validarCupomRegra(
        ctx.getState().cuponsDesconto,
        ctx,
        empId,
        codigo,
        Number(subtotal || 0)
      );
      if (!resultado.valido) {
        return res.status(400).json(resultado);
      }
      res.json(resultado);
    } catch (err: any) {
      res.status(500).json({ valido: false, error: err?.message || 'Erro ao validar cupom.' });
    }
  });

  // --------------------------------------------------------------------------
  // 3. EXTRATO DE CASHBACK DO CLIENTE
  // --------------------------------------------------------------------------
  app.get('/api/clientes/:id/cashback-extrato', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const { id } = req.params;
      const clientes = await ctx.getFreshClientes();
      const cliente = clientes.find((c) => c.id === id && ctx.belongsToTenant(c.empresaId, empId));
      if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });

      const supabase = ctx.getSupabase();
      let extrato: Array<ExtratoCashback & { saldoApos?: number }> = [];

      if (supabase) {
        const { data, error } = await supabase
          .from('extratos_cashback')
          .select('*')
          .eq('cliente_id', id)
          .order('criado_em', { ascending: false });
        if (!error && Array.isArray(data) && data.length > 0) {
          extrato = data.map((r: any) => ({
            id: String(r.id),
            empresaId: r.empresa_id || cliente.empresaId,
            clienteId: String(r.cliente_id),
            pedidoId: r.pedido_id || undefined,
            valor: Number(r.valor || 0),
            tipo: r.tipo === 'DEBITO' ? 'DEBITO' : 'CREDITO',
            descricao: String(r.descricao || ''),
            saldoApos: r.saldo_apos != null ? Number(r.saldo_apos) : undefined,
            criadoEm: String(r.criado_em || new Date().toISOString()),
          }));
        }
      }

      if (extrato.length === 0) {
        const pedidos = await ctx.getFreshPedidos();
        const doCliente = pedidos
          .filter((p) => p.clienteId === id && p.status !== 'CANCELADO')
          .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
        for (const p of doCliente) {
          if (Number(p.cashbackGanho || 0) > 0) {
            extrato.push({
              id: `cb_cred_${p.id}`,
              empresaId: p.empresaId,
              clienteId: id,
              pedidoId: p.id,
              valor: Number(p.cashbackGanho),
              tipo: 'CREDITO',
              descricao: `Cashback ganho no pedido ${p.codigo}`,
              criadoEm: p.entregueEm || p.criadoEm,
            });
          }
          if (Number(p.descontoCashbackUsado || 0) > 0) {
            extrato.push({
              id: `cb_deb_${p.id}`,
              empresaId: p.empresaId,
              clienteId: id,
              pedidoId: p.id,
              valor: Number(p.descontoCashbackUsado),
              tipo: 'DEBITO',
              descricao: `Resgate de cashback no pedido ${p.codigo}`,
              criadoEm: p.criadoEm,
            });
          }
        }
      }

      res.json({
        clienteId: cliente.id,
        clienteNome: cliente.nome,
        saldoAtual: Number(cliente.saldoCashback || 0),
        extrato,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao consultar extrato de cashback.' });
    }
  });

  // --------------------------------------------------------------------------
  // 4. RECORRÊNCIAS DO DIA & PREVISÃO DE RECOMPRA
  // --------------------------------------------------------------------------
  app.get('/api/recorrencias/hoje', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const [empresas, clientes, pedidos, produtos] = await Promise.all([
        ctx.getFreshEmpresas(),
        ctx.getFreshClientes(),
        ctx.getFreshPedidos(),
        ctx.getFreshProdutos(),
      ]);

      const emp = empresas.find((e) => e.id === empId);
      const fuso = fusoDaEmpresa(emp);
      const agora = new Date();
      const hoje = dataNoFuso(agora, fuso);
      const bairrosEmp = ctx.getState().bairros.filter((b) => ctx.belongsToTenant(b.empresaId, empId));

      const clientesTenant = clientes.filter((c) => ctx.belongsToTenant(c.empresaId, empId));
      const recorrencias: any[] = [];
      const alertasRecompra: any[] = [];

      for (const cli of clientesTenant) {
        const rec = cli.pedidoRecorrente;
        if (rec?.ativo && recorrenciaDisponivelHoje(rec, pedidos, cli.id, fuso, agora)) {
          const itensDetalhe = rec.itens
            .map((it) => {
              const p = produtos.find((pr) => pr.id === it.produtoId && ctx.belongsToTenant(pr.empresaId, empId));
              if (!p) return null;
              const unit = it.tipoVenda === 'COMPLETO' && p.permiteVendaCasco ? p.precoCompleto : p.precoRecarga;
              return {
                produtoId: p.id,
                codigoProduto: p.codigo,
                nomeProduto: p.nome,
                tipoVenda: it.tipoVenda || 'RECARGA',
                quantidade: it.quantidade,
                subtotal: Number((unit * it.quantidade).toFixed(2)),
              };
            })
            .filter(Boolean);

          const bairro = bairrosEmp.find((b) => b.id === cli.bairroId);
          const taxa = bairro ? bairro.taxaEntrega : Number(emp?.configuracoes?.cobrarTaxaEntregaPadrao ?? 0);
          const totalEstimado = itensDetalhe.reduce((acc: number, i: any) => acc + i.subtotal, 0) + taxa;

          recorrencias.push({
            clienteId: cli.id,
            clienteNome: cli.nome,
            telefone: cli.telefone,
            bairroNome: cli.bairroNome,
            hora: rec.hora,
            formaPagamento: rec.formaPagamento || 'DINHEIRO',
            textoRecorrencia: textoPedidoRecorrente(rec),
            itens: itensDetalhe,
            totalEstimado: Number(totalEstimado.toFixed(2)),
          });
          continue;
        }

        // Previsão de recompra para clientes ativos (que não têm pedido hoje)
        const pedCliente = pedidos
          .filter((p) => ctx.belongsToTenant(p.empresaId, empId) && p.clienteId === cli.id && p.status !== 'CANCELADO')
          .sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm));

        if (pedCliente.length === 0) continue;
        const ultimo = pedCliente[pedCliente.length - 1];
        if (dataNoFuso(new Date(ultimo.criadoEm), fuso) === hoje) continue;

        const diasDesdeUltimo = Math.max(0, Math.floor((agora.getTime() - Date.parse(ultimo.criadoEm)) / 86_400_000));
        let cicloMedio = 25;
        if (pedCliente.length >= 2) {
          const recentes = pedCliente.slice(-5);
          let somaIntervalos = 0;
          let countIntervalos = 0;
          for (let i = 1; i < recentes.length; i++) {
            const diff = Math.round((Date.parse(recentes[i].criadoEm) - Date.parse(recentes[i - 1].criadoEm)) / 86_400_000);
            if (diff >= 3 && diff <= 120) {
              somaIntervalos += diff;
              countIntervalos++;
            }
          }
          if (countIntervalos > 0) {
            cicloMedio = Math.max(7, Math.round(somaIntervalos / countIntervalos));
          }
        }

        if (diasDesdeUltimo >= Math.floor(cicloMedio * 0.85)) {
          alertasRecompra.push({
            clienteId: cli.id,
            clienteNome: cli.nome,
            telefone: cli.telefone,
            bairroNome: cli.bairroNome,
            ultimoPedidoCodigo: ultimo.codigo,
            ultimoPedidoEm: ultimo.criadoEm,
            diasDesdeUltimo,
            cicloMedioDias: cicloMedio,
            diasAtraso: diasDesdeUltimo - cicloMedio,
            itensSugeridos: ultimo.itens.map((it) => ({
              produtoId: it.produtoId,
              codigoProduto: it.codigoProduto,
              nomeProduto: it.nomeProduto,
              tipoVenda: it.tipoVenda,
              quantidade: it.quantidade,
            })),
          });
        }
      }

      alertasRecompra.sort((a, b) => b.diasAtraso - a.diasAtraso);
      res.json({ dataReferencia: hoje, recorrencias, alertasRecompra });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao consultar recorrências do dia.' });
    }
  });

  app.post('/api/recorrencias/gerar-lote', ctx.requirePermission('emitirPedidos'), async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const [empresas, clientes, pedidos, produtos] = await Promise.all([
        ctx.getFreshEmpresas(),
        ctx.getFreshClientes(),
        ctx.getFreshPedidos(),
        ctx.getFreshProdutos(),
      ]);

      const emp = empresas.find((e) => e.id === empId);
      if (emp && !empresaPodeVender(emp.status)) {
        return res.status(403).json({ error: `Empresa ${emp.status}. Geração suspensa.` });
      }

      const fuso = fusoDaEmpresa(emp);
      const agora = new Date();
      const hoje = dataNoFuso(agora, fuso);
      const state = ctx.getState();
      const supabase = ctx.getSupabase();

      const clienteIdsSolicitados: string[] = Array.isArray(req.body?.clienteIds)
        ? req.body.clienteIds.map((x: any) => String(x))
        : [];
      const gerarTodas = req.body?.gerarTodasDeHoje !== false && clienteIdsSolicitados.length === 0;

      const alvos = clientes.filter((c) => {
        if (!ctx.belongsToTenant(c.empresaId, empId)) return false;
        if (clienteIdsSolicitados.length > 0) return clienteIdsSolicitados.includes(c.id);
        return gerarTodas && c.pedidoRecorrente?.ativo && recorrenciaDisponivelHoje(c.pedidoRecorrente, pedidos, c.id, fuso, agora);
      });

      const pedidosGerados: Pedido[] = [];
      const erros: Array<{ clienteId: string; clienteNome: string; erro: string }> = [];

      for (const cli of alvos) {
        const rec = cli.pedidoRecorrente;
        const ultimo = pedidos
          .filter((p) => ctx.belongsToTenant(p.empresaId, empId) && p.clienteId === cli.id && p.status !== 'CANCELADO')
          .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm))[0];

        const itensOrigem =
          rec?.itens && rec.itens.length > 0
            ? rec.itens
            : ultimo?.itens?.map((it) => ({
                produtoId: it.produtoId,
                tipoVenda: it.tipoVenda,
                quantidade: it.quantidade,
              })) || [];

        if (itensOrigem.length === 0) {
          erros.push({ clienteId: cli.id, clienteNome: cli.nome, erro: 'Sem itens configurados para recorrência.' });
          continue;
        }

        const qtdPorProd = quantidadesTotaisPorProduto(itensOrigem);
        const bloquearSemEstoque = emp?.configuracoes?.bloquearVendaSemEstoque !== false;
        let erroItem: string | null = null;
        const itensProcessados: ItemPedido[] = [];
        let subtotal = 0;

        for (let idx = 0; idx < itensOrigem.length; idx++) {
          const it = itensOrigem[idx];
          const prod = produtos.find((p) => p.id === it.produtoId && ctx.belongsToTenant(p.empresaId, empId));
          if (!prod) {
            erroItem = `Produto ${it.produtoId} não encontrado.`;
            break;
          }
          const qtdTotalProd = qtdPorProd.get(prod.id) || it.quantidade;
          if (bloquearSemEstoque && !prod.geraOpAutomatica && (prod.estoqueCheio ?? 0) < qtdTotalProd) {
            erroItem = `Estoque insuficiente para ${prod.nome}.`;
            break;
          }
          const tipoVenda = it.tipoVenda === 'COMPLETO' && prod.permiteVendaCasco ? 'COMPLETO' : 'RECARGA';
          const precoBase = tipoVenda === 'COMPLETO' ? prod.precoCompleto : prod.precoRecarga;
          const precoUnit = aplicarPromocao(
            precoBase,
            prod.id,
            it.quantidade,
            emp?.configuracoes?.promocoes,
            hoje,
            { precoLiquido: prod.precoRecarga, quantidadeTotalProduto: qtdTotalProd }
          ).preco;
          const itemSubtotal = Number((precoUnit * it.quantidade).toFixed(2));
          subtotal += itemSubtotal;
          const precisaCasco = tipoVenda === 'RECARGA' && prod.tipoVasilhame !== 'NENHUM';

          itensProcessados.push({
            id: `it_rec_${Date.now()}_${idx}`,
            empresaId: empId,
            produtoId: prod.id,
            codigoProduto: prod.codigo,
            nomeProduto: prod.nome,
            categoria: prod.categoria,
            tipoVasilhame: prod.tipoVasilhame,
            tipoVenda,
            quantidade: it.quantidade,
            precoUnitario: precoUnit,
            subtotal: itemSubtotal,
            vasilhamesRecolhidosEsperados: precisaCasco ? it.quantidade : 0,
            vasilhamesRecolhidosReais: 0,
          });
        }

        if (erroItem || itensProcessados.length === 0) {
          erros.push({ clienteId: cli.id, clienteNome: cli.nome, erro: erroItem || 'Itens inválidos.' });
          continue;
        }

        const bairro = state.bairros.find((b) => b.id === cli.bairroId && ctx.belongsToTenant(b.empresaId, empId));
        const taxaEntrega = bairro ? Number(bairro.taxaEntrega || 0) : Number(emp?.configuracoes?.cobrarTaxaEntregaPadrao ?? 0);
        const total = Number((subtotal + taxaEntrega).toFixed(2));
        const codigo = await ctx.gerarProximoCodigoPedido(empId);
        const agoraIso = new Date().toISOString();
        const rastreioToken = crypto.randomBytes(12).toString('hex');
        const forma = (rec?.formaPagamento as FormaPagamento) || 'DINHEIRO';
        const horaAg = rec?.hora || '10:00';
        const dataAgIso = isoNoFuso(hoje, horaAg, fuso);
        const ehFuturo = Date.parse(dataAgIso) > Date.now() + 15 * 60_000;

        const novoPedido: Pedido = {
          id: `ped_rec_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          empresaId: empId,
          codigo,
          clienteId: cli.id,
          cliente: cli,
          status: 'PENDENTE',
          itens: itensProcessados,
          subtotal: Number(subtotal.toFixed(2)),
          taxaEntrega,
          desconto: 0,
          total,
          formaPagamentoPrevista: forma,
          pagamentosPrevistos: [{ forma, valor: total, trocoPara: rec?.trocoPara }],
          trocoPara: rec?.trocoPara,
          tipoEntrega: ehFuturo ? 'AGENDADA' : 'IMEDIATA',
          dataHoraEntregaAgendada: ehFuturo ? dataAgIso : undefined,
          previsaoMinutos: bairro?.tempoMedioMin || 40,
          origemCanal: 'RECORRENCIA',
          rastreioToken,
          emitidoPorId: req.user?.id,
          emitidoPorNome: req.user?.nome || 'Recorrência Automática',
          emitidoPorPerfil: req.user?.perfil || 'ATENDENTE_PDV',
          criadoEm: agoraIso,
          sincronizado: true,
          versao: 1,
        };

        state.pedidos.unshift(novoPedido);
        await ctx.gerarOpsAutomaticasParaPedido({
          pedido: novoPedido,
          empId,
          origemLabel: 'Recorrência',
          persistirSupabase: true,
        });
        cli.totalPedidos = (cli.totalPedidos || 0) + 1;
        if (rec?.intervaloDias && rec.intervaloDias > 0) {
          rec.proximaData = somarDiasIso(hoje, rec.intervaloDias);
        }

        if (supabase) {
          await supabase.from('pedidos').upsert([
            {
              id: novoPedido.id,
              empresa_id: novoPedido.empresaId,
              codigo: novoPedido.codigo,
              numero_pedido: novoPedido.codigo,
              cliente_id: novoPedido.clienteId,
              status: novoPedido.status,
              subtotal: novoPedido.subtotal,
              taxa_entrega: novoPedido.taxaEntrega,
              desconto: 0,
              total: novoPedido.total,
              forma_pagamento: novoPedido.formaPagamentoPrevista,
              forma_pagamento_prevista: novoPedido.formaPagamentoPrevista,
              pagamentos_previstos: novoPedido.pagamentosPrevistos,
              troco_para: novoPedido.trocoPara || null,
              tipo_entrega: novoPedido.tipoEntrega,
              data_hora_entrega_agendada: novoPedido.dataHoraEntregaAgendada || null,
              tempo_estimado_min: novoPedido.previsaoMinutos || 40,
              origem_canal: 'RECORRENCIA',
              rastreio_token: novoPedido.rastreioToken,
              emitido_por_id: novoPedido.emitidoPorId || null,
              emitido_por_nome: novoPedido.emitidoPorNome || null,
              emitido_por_perfil: novoPedido.emitidoPorPerfil || null,
              criado_em: novoPedido.criadoEm,
              sincronizado: true,
              versao: 1,
              itens: novoPedido.itens,
            },
          ]);
          await supabase
            .from('clientes')
            .update({
              total_pedidos: cli.totalPedidos,
              ...(rec ? { pedido_recorrente: rec } : {}),
            })
            .eq('id', cli.id);
        }

        await ctx.registrarEventoPedido({
          empresaId: empId,
          pedidoId: novoPedido.id,
          tipo: 'PEDIDO_RECORRENTE_GERADO',
          descricao: `Pedido recorrente ${novoPedido.codigo} gerado em lote`,
          usuarioId: req.user?.id,
          usuarioNome: req.user?.nome,
        });

        pedidosGerados.push(novoPedido);
      }

      res.json({
        geradosCount: pedidosGerados.length,
        pedidosGerados,
        erros,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao gerar lote de recorrências.' });
    }
  });

  // --------------------------------------------------------------------------
  // 5. DISPARO WHATSAPP VIA WEBHOOK OU LINK WA.ME
  // --------------------------------------------------------------------------
  app.post('/api/whatsapp/disparar', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const { telefone, mensagem, pedidoId, evento } = req.body || {};
      const digitos = limparDigitos(telefone);
      if (!digitos || !mensagem) {
        return res.status(400).json({ error: 'Telefone e mensagem são obrigatórios.' });
      }
      const numComDdi = digitos.length <= 11 ? `55${digitos}` : digitos;
      const linkWaMe = `https://wa.me/${numComDdi}?text=${encodeURIComponent(String(mensagem))}`;

      const empresas = await ctx.getFreshEmpresas();
      const emp = empresas.find((e) => e.id === empId);
      const webhookUrl = emp?.webhookWhatsappUrl?.trim();
      let enviadoWebhook = false;
      let aviso: string | undefined;

      if (webhookUrl) {
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (emp?.webhookWhatsappToken) {
            headers.Authorization = `Bearer ${emp.webhookWhatsappToken}`;
          }
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              empresaId: empId,
              telefone: numComDdi,
              mensagem: String(mensagem),
              pedidoId: pedidoId || undefined,
              evento: evento || 'NOTIFICACAO',
              token: emp?.webhookWhatsappToken || undefined,
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (resp.ok) {
            enviadoWebhook = true;
          } else {
            aviso = `Webhook retornou HTTP ${resp.status}; use o link wa.me.`;
          }
        } catch (err: any) {
          aviso = `Falha ao chamar webhook (${err?.message || 'timeout'}); use o link wa.me.`;
        }
      }

      if (pedidoId) {
        const pedidos = await ctx.getFreshPedidos();
        const ped = pedidos.find((p) => p.id === pedidoId && ctx.belongsToTenant(p.empresaId, empId));
        if (ped) {
          if (enviadoWebhook) {
            ped.whatsappEnviado = true;
            const supabase = ctx.getSupabase();
            if (supabase) {
              await supabase.from('pedidos').update({ whatsapp_enviado: true }).eq('id', ped.id);
            }
          }
          await ctx.registrarEventoPedido({
            empresaId: empId,
            pedidoId: ped.id,
            tipo: 'WHATSAPP_DISPARADO',
            descricao: enviadoWebhook
              ? 'Notificação WhatsApp enviada automaticamente via webhook'
              : 'Link WhatsApp preparado para envio manual',
            usuarioId: req.user?.id,
            usuarioNome: req.user?.nome,
          });
        }
      }

      res.json({ sucesso: true, enviadoWebhook, linkWaMe, aviso });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao disparar WhatsApp.' });
    }
  });

  // --------------------------------------------------------------------------
  // 6. PIX COPIA E COLA (EMV BR CODE) & CONFIRMAÇÃO
  // --------------------------------------------------------------------------
  app.post('/api/pix/gerar', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const empresas = await ctx.getFreshEmpresas();
      const emp = empresas.find((e) => e.id === empId);
      if (!emp?.chavePix) {
        return res.status(400).json({
          error: 'Chave PIX da empresa não configurada. Acesse Cadastros > Regras de Negócio.',
        });
      }

      const { pedidoId, valor: valorReq, txid: txidReq, descricao } = req.body || {};
      let pedido: Pedido | undefined;
      if (pedidoId) {
        const pedidos = await ctx.getFreshPedidos();
        pedido = pedidos.find((p) => p.id === pedidoId && ctx.belongsToTenant(p.empresaId, empId));
        if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado para geração de PIX.' });
      }

      const valorFinal = Number(valorReq ?? pedido?.total ?? 0);
      if (!Number.isFinite(valorFinal) || valorFinal <= 0) {
        return res.status(400).json({ error: 'Valor do PIX deve ser maior que zero.' });
      }

      const txid = sanitizarTxid(
        txidReq || (pedido ? `${pedido.codigo}${Date.now().toString().slice(-4)}` : `MD${Date.now()}`)
      );
      const copiaCola = gerarPixCopiaCola({
        chavePix: emp.chavePix,
        nomeRecebedor: emp.nomeRecebedorPix || emp.nomeFantasia,
        cidade: emp.cidadePix || emp.cidade,
        valor: valorFinal,
        txid,
        descricao: descricao || (pedido ? `Pedido ${pedido.codigo}` : undefined),
      });

      if (pedido) {
        pedido.pixTxid = txid;
        pedido.pixCopiaCola = copiaCola;
        pedido.pixStatus = 'PENDENTE';
        const supabase = ctx.getSupabase();
        if (supabase) {
          await supabase
            .from('pedidos')
            .update({
              pix_txid: txid,
              pix_copia_cola: copiaCola,
              pix_status: 'PENDENTE',
            })
            .eq('id', pedido.id);
        }
        await ctx.registrarEventoPedido({
          empresaId: empId,
          pedidoId: pedido.id,
          tipo: 'PIX_GERADO',
          descricao: `Cobrança PIX gerada (${txid}) no valor de R$ ${valorFinal.toFixed(2)}`,
          usuarioId: req.user?.id,
          usuarioNome: req.user?.nome,
        });
      }

      res.json({
        txid,
        copiaCola,
        valor: valorFinal,
        status: 'PENDENTE',
        chavePix: emp.chavePix,
        nomeRecebedor: emp.nomeRecebedorPix || emp.nomeFantasia,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao gerar PIX.' });
    }
  });

  app.post('/api/pedidos/:id/gerar-pix', async (req: any, res) => {
    try {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req) || 'emp1';
      const { id } = req.params;
      const pedidos = await ctx.getFreshPedidos();
      const pedido = pedidos.find((p) => p.id === id && ctx.belongsToTenant(p.empresaId, empId));
      if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado.' });

      const empresas = await ctx.getFreshEmpresas();
      const emp = empresas.find((e) => e.id === (pedido.empresaId || empId));
      const chavePix = emp?.chavePix || emp?.configuracoes?.chavePix;
      if (!chavePix) {
        return res.status(400).json({
          error: 'Configure a Chave PIX da empresa em Cadastros -> Regras Operacionais antes de gerar o QR Code.',
        });
      }

      const valorFinal = Number(pedido.total) || 0;
      if (valorFinal <= 0) {
        return res.status(400).json({ error: 'Valor do pedido deve ser maior que zero para gerar PIX.' });
      }

      const txid = sanitizarTxid(`${pedido.codigo}${Date.now().toString().slice(-4)}`);
      const copiaCola = gerarPixCopiaCola({
        chavePix,
        nomeRecebedor: emp?.nomeRecebedorPix || emp?.configuracoes?.nomeRecebedorPix || emp?.nomeFantasia,
        cidade: emp?.cidadePix || emp?.configuracoes?.cidadePix || emp?.cidade,
        valor: valorFinal,
        txid,
        descricao: `Pedido ${pedido.codigo}`,
      });

      pedido.pixTxid = txid;
      pedido.pixCopiaCola = copiaCola;
      pedido.pixStatus = pedido.pixStatus === 'PAGO' ? 'PAGO' : 'PENDENTE';
      pedido.versao += 1;

      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase
          .from('pedidos')
          .update({
            pix_txid: txid,
            pix_copia_cola: copiaCola,
            pix_status: pedido.pixStatus,
            versao: pedido.versao,
          })
          .eq('id', pedido.id);
      }

      await ctx.registrarEventoPedido({
        empresaId: pedido.empresaId || empId,
        pedidoId: pedido.id,
        tipo: 'PIX_GERADO',
        descricao: `Cobrança PIX gerada (${txid}) no valor de R$ ${valorFinal.toFixed(2)}`,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
      });

      res.json({
        sucesso: true,
        pixTxid: txid,
        pixCopiaCola: copiaCola,
        pixStatus: pedido.pixStatus,
        pedido,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao gerar PIX.' });
    }
  });

  app.post(
    '/api/pedidos/:id/confirmar-pix',
    async (req: any, res) => {
      try {
        await ctx.ensureInitialSync();
        const empId = ctx.getTargetEmpresaId(req);
        const { id } = req.params;
        const pedidos = await ctx.getFreshPedidos();
        const pedido = pedidos.find((p) => p.id === id && ctx.belongsToTenant(p.empresaId, empId));
        if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado.' });

        const perms = req.effectivePermissions || {};
        const entVinculado = req.user?.entregadorIdVinculado;
        const permitido =
          req.isSuperAdmin ||
          req.user?.perfil === 'ADMIN' ||
          req.user?.perfil === 'SUPER_ADMIN' ||
          perms.emitirPedidos ||
          perms.realizarAcertoCaixa ||
          perms.despacharPedidos ||
          (pedido.entregadorId && entVinculado && pedido.entregadorId === entVinculado) ||
          req.user?.perfil === 'ENTREGADOR';
        if (!permitido) {
          return res.status(403).json({
            error: 'Você não possui permissão para confirmar PIX deste pedido.',
            codigoErro: 'PERMISSAO_NEGADA',
          });
        }

        pedido.pixStatus = 'PAGO';
        const supabase = ctx.getSupabase();
        if (supabase) {
          await supabase.from('pedidos').update({ pix_status: 'PAGO' }).eq('id', pedido.id);
        }

        await ctx.registrarEventoPedido({
          empresaId: pedido.empresaId || empId || 'emp1',
          pedidoId: pedido.id,
          tipo: 'PIX_CONFIRMADO',
          descricao: `Pagamento PIX confirmado (${pedido.pixTxid || pedido.codigo})`,
          usuarioId: req.user?.id,
          usuarioNome: req.user?.nome,
        });

        await ctx.registrarAuditLog({
          empresaId: pedido.empresaId || empId || undefined,
          usuarioId: req.user?.id,
          usuarioNome: req.user?.nome,
          acao: 'PIX_CONFIRMADO',
          entidade: 'pedidos',
          entidadeId: pedido.id,
          detalhes: { codigo: pedido.codigo, total: pedido.total, pixTxid: pedido.pixTxid },
        });

        res.json({ sucesso: true, pedido });
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'Erro ao confirmar PIX.' });
      }
    }
  );

  // --------------------------------------------------------------------------
  // 7. CATÁLOGO WEB PÚBLICO (AUTOATENDIMENTO — SEM JWT)
  // --------------------------------------------------------------------------
  app.get('/api/public/loja/:slug', async (req, res) => {
    try {
      await ctx.ensureInitialSync();
      const { slug } = req.params;
      const empresas = await ctx.getFreshEmpresas();
      const emp = encontrarEmpresaPorSlugOuId(empresas, slug);
      if (!emp) {
        return res.status(404).json({ error: 'Loja não encontrada.' });
      }
      if (!empresaPodeVender(emp.status)) {
        return res.status(403).json({ error: 'Esta loja está temporariamente indisponível para pedidos online.' });
      }

      const state = ctx.getState();
      const produtosAll = await ctx.getFreshProdutos();
      const fuso = fusoDaEmpresa(emp);
      const hoje = dataNoFuso(new Date(), fuso);
      const bloquearSemEstoque = emp.configuracoes?.bloquearVendaSemEstoque !== false;

      const produtosPublicos = produtosAll
        .filter((p) => {
          if (!ctx.belongsToTenant(p.empresaId, emp.id)) return false;
          if (p.tipoItem === 'INSUMO_MATERIA_PRIMA') return false;
          if (p.exibirNoCatalogo === false) return false;
          return true;
        })
        .map((p: Produto) => ({
          id: p.id,
          codigo: p.codigo,
          nome: p.nome,
          marca: p.marca,
          categoria: p.categoria,
          tipoVasilhame: p.tipoVasilhame,
          unidadeMedida: p.unidadeMedida,
          precoRecarga: p.precoRecarga,
          precoCompleto: p.precoCompleto,
          permiteVendaCasco: p.permiteVendaCasco,
          imagemUrl: p.imagemUrl,
          descricao: p.descricao,
          maisUtilizado: p.maisUtilizado,
          estoqueDisponivel: p.estoqueCheio,
          esgotado: bloquearSemEstoque && !p.geraOpAutomatica && !p.ehCombo && (p.estoqueCheio ?? 0) <= 0,
          ehCombo: p.ehCombo,
          itensCombo: p.itensCombo,
          promocaoRotulo: rotuloPromocao(emp.configuracoes?.promocoes, p.id, hoje),
        }));

      const bairrosPublicos = state.bairros
        .filter((b) => ctx.belongsToTenant(b.empresaId, emp.id) && b.ativo !== false)
        .map((b) => ({
          id: b.id,
          nome: b.nome,
          taxaEntrega: b.taxaEntrega,
          tempoMedioMin: b.tempoMedioMin,
        }));

      const formasPagamentoAceitas: FormaPagamento[] = ['PIX', 'DINHEIRO', 'CARTAO_DEBITO', 'CARTAO_CREDITO'];

      res.json({
        empresa: {
          id: emp.id,
          nomeFantasia: emp.nomeFantasia,
          slug: emp.slug || normalizarSlug(emp.nomeFantasia) || emp.id,
          telefone: emp.telefone,
          cidade: emp.cidade,
          estado: emp.estado,
          endereco: emp.endereco,
          numero: emp.numero,
          bairro: emp.bairro,
          pixDisponivel: Boolean(emp.chavePix),
          configuracoes: {
            logoUrl: emp.configuracoes?.logoUrl,
            corTema: emp.configuracoes?.corTema,
            cobrarTaxaEntregaPadrao: emp.configuracoes?.cobrarTaxaEntregaPadrao ?? 0,
            percentualCashback: emp.configuracoes?.percentualCashback ?? 0,
            promocoes: emp.configuracoes?.promocoes || [],
          },
        },
        produtos: produtosPublicos,
        bairros: bairrosPublicos,
        formasPagamentoAceitas,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao carregar catálogo público.' });
    }
  });

  app.post('/api/public/loja/:slug/validar-cupom', async (req, res) => {
    try {
      await ctx.ensureInitialSync();
      const { slug } = req.params;
      const empresas = await ctx.getFreshEmpresas();
      const emp = encontrarEmpresaPorSlugOuId(empresas, slug);
      if (!emp) return res.status(404).json({ valido: false, error: 'Loja não encontrada.' });

      await sincronizarCuponsTenant(ctx, emp.id);
      const { codigo, subtotal } = req.body || {};
      const resultado = validarCupomRegra(
        ctx.getState().cuponsDesconto,
        ctx,
        emp.id,
        codigo,
        Number(subtotal || 0)
      );
      if (!resultado.valido) return res.status(400).json(resultado);
      res.json(resultado);
    } catch (err: any) {
      res.status(500).json({ valido: false, error: err?.message || 'Erro ao validar cupom.' });
    }
  });

  app.post('/api/public/loja/:slug/pedidos', async (req, res) => {
    try {
      await ctx.ensureInitialSync();
      const { slug } = req.params;
      const [empresas, produtos, clientes, pedidos] = await Promise.all([
        ctx.getFreshEmpresas(),
        ctx.getFreshProdutos(),
        ctx.getFreshClientes(),
        ctx.getFreshPedidos(),
      ]);

      const emp = encontrarEmpresaPorSlugOuId(empresas, slug);
      if (!emp) return res.status(404).json({ error: 'Loja não encontrada.' });
      if (!empresaPodeVender(emp.status)) {
        return res.status(403).json({ error: 'Loja temporariamente indisponível.' });
      }

      const state = ctx.getState();
      const fuso = fusoDaEmpresa(emp);
      const hoje = dataNoFuso(new Date(), fuso);

      if (emp.limitePedidosMes > 0) {
        const mesAtual = hoje.slice(0, 7);
        const qtdMes = pedidos.filter(
          (p) =>
            ctx.belongsToTenant(p.empresaId, emp.id) &&
            p.status !== 'CANCELADO' &&
            String(p.criadoEm || '').startsWith(mesAtual)
        ).length;
        if (qtdMes >= emp.limitePedidosMes) {
          return res.status(403).json({ error: 'Loja atingiu o limite mensal de pedidos no momento.' });
        }
      }

      const {
        nome,
        telefone,
        cpfCnpj,
        cep,
        endereco,
        numero,
        complemento,
        bairroId,
        bairroNome,
        referencia,
        lat,
        lng,
        itens,
        tipoEntrega = 'IMEDIATA',
        dataHoraEntregaAgendada,
        formaPagamentoPrevista = 'PIX',
        trocoPara,
        observacoes,
        cupomCodigo,
        usarCashback,
      } = req.body || {};

      const telLimpo = limparDigitos(telefone);
      if (!String(nome || '').trim() || telLimpo.length < 8) {
        return res.status(400).json({ error: 'Informe nome completo e telefone válido com DDD.' });
      }
      if (!Array.isArray(itens) || itens.length === 0) {
        return res.status(400).json({ error: 'Adicione pelo menos um item ao carrinho.' });
      }
      const isRetirada = tipoEntrega === 'RETIRADA_BALCAO';
      if (!isRetirada && (!String(endereco || '').trim() || !String(numero || '').trim())) {
        return res.status(400).json({ error: 'Informe endereço e número para entrega.' });
      }

      // Localiza ou cria cliente por telefone dentro da empresa
      const bairrosEmp = state.bairros.filter((b) => ctx.belongsToTenant(b.empresaId, emp.id));
      const bairroSelecionado =
        bairrosEmp.find((b) => b.id === bairroId) ||
        bairrosEmp.find((b) => bairroNome && b.nome.toLowerCase() === String(bairroNome).toLowerCase()) ||
        bairrosEmp[0];

      let cliente = clientes.find(
        (c) => ctx.belongsToTenant(c.empresaId, emp.id) && limparDigitos(c.telefone) === telLimpo
      );
      const supabase = ctx.getSupabase();

      if (!cliente) {
        cliente = {
          id: `c_web_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          empresaId: emp.id,
          nome: String(nome).trim(),
          telefone: String(telefone).trim(),
          cpfCnpj: cpfCnpj ? String(cpfCnpj).trim() : undefined,
          cep: cep ? String(cep).trim() : undefined,
          endereco: isRetirada ? 'Retirada no Balcão' : String(endereco).trim(),
          numero: isRetirada ? 'S/N' : String(numero).trim(),
          complemento: complemento ? String(complemento).trim() : undefined,
          bairroId: bairroSelecionado?.id || 'bairro_padrao',
          bairroNome: bairroSelecionado?.nome || String(bairroNome || 'Centro'),
          cidade: emp.cidade,
          estado: emp.estado,
          referencia: referencia ? String(referencia).trim() : undefined,
          lat: Number.isFinite(Number(lat)) ? Number(lat) : -23.55052,
          lng: Number.isFinite(Number(lng)) ? Number(lng) : -46.633308,
          saldoDevedor: 0,
          totalPedidos: 1,
          vasilhamesPendentes: { P13: 0, P20L: 0, P45: 0 },
          vasilhamesComCliente: { P13: 0, P20L: 0, P45: 0 },
        };
        state.clientes.push(cliente);
        if (supabase) {
          await supabase.from('clientes').upsert([
            {
              id: cliente.id,
              empresa_id: emp.id,
              nome: cliente.nome,
              telefone: cliente.telefone,
              cpf_cnpj: cliente.cpfCnpj || null,
              cep: cliente.cep || null,
              endereco: cliente.endereco,
              numero: cliente.numero,
              complemento: cliente.complemento || null,
              bairro_id: cliente.bairroId,
              bairro_nome: cliente.bairroNome,
              cidade: cliente.cidade,
              estado: cliente.estado,
              referencia: cliente.referencia || null,
              lat: cliente.lat,
              lng: cliente.lng,
              total_pedidos: 1,
              status: 'ATIVO',
            },
          ]);
        }
      } else {
        cliente.nome = String(nome).trim() || cliente.nome;
        if (!isRetirada) {
          cliente.endereco = String(endereco).trim();
          cliente.numero = String(numero).trim();
          if (complemento !== undefined) cliente.complemento = String(complemento).trim();
          if (referencia !== undefined) cliente.referencia = String(referencia).trim();
          if (bairroSelecionado) {
            cliente.bairroId = bairroSelecionado.id;
            cliente.bairroNome = bairroSelecionado.nome;
          }
        }
        cliente.totalPedidos = (cliente.totalPedidos || 0) + 1;
        if (supabase) {
          await supabase
            .from('clientes')
            .update({
              nome: cliente.nome,
              endereco: cliente.endereco,
              numero: cliente.numero,
              complemento: cliente.complemento || null,
              bairro_id: cliente.bairroId,
              bairro_nome: cliente.bairroNome,
              referencia: cliente.referencia || null,
              total_pedidos: cliente.totalPedidos,
            })
            .eq('id', cliente.id);
        }
      }

      // Valida produtos, estoque, limites e calcula subtotal
      const qtdPorProd = quantidadesTotaisPorProduto(itens);
      const bloquearSemEstoque = emp.configuracoes?.bloquearVendaSemEstoque !== false;

      for (const [produtoId, qtdTotal] of qtdPorProd) {
        const prod = produtos.find((p) => p.id === produtoId && ctx.belongsToTenant(p.empresaId, emp.id));
        if (!prod) {
          return res.status(400).json({ error: `Produto indisponível (${produtoId}).` });
        }
        if (bloquearSemEstoque && !prod.geraOpAutomatica && !prod.ehCombo && (prod.estoqueCheio ?? 0) < qtdTotal) {
          return res.status(400).json({
            error: `Estoque insuficiente para ${prod.nome} (disponível: ${prod.estoqueCheio ?? 0}).`,
          });
        }
        const motivoLim = motivoLimiteVenda({
          limites: emp.configuracoes?.limitesVenda,
          produtoId,
          quantidadePedido: qtdTotal,
          quantidadeNoDia: quantidadeVendidaNoDia(pedidos, cliente.id, produtoId, fuso),
          clienteId: cliente.id,
        });
        if (motivoLim) {
          return res.status(400).json({ error: `${prod.nome}: ${motivoLim}` });
        }
      }

      let subtotal = 0;
      const itensProcessados: ItemPedido[] = itens.map((item: any, idx: number) => {
        const prod = produtos.find((p) => p.id === item.produtoId && ctx.belongsToTenant(p.empresaId, emp.id))!;
        const tipoVenda = item.tipoVenda === 'COMPLETO' && prod.permiteVendaCasco ? 'COMPLETO' : 'RECARGA';
        const precoBase = tipoVenda === 'COMPLETO' ? prod.precoCompleto : prod.precoRecarga;
        const qtd = Math.max(1, Math.floor(Number(item.quantidade || 1)));
        const qtdTotalProd = qtdPorProd.get(prod.id) || qtd;
        const precoUnit = aplicarPromocao(
          precoBase,
          prod.id,
          qtd,
          emp.configuracoes?.promocoes,
          hoje,
          { precoLiquido: prod.precoRecarga, quantidadeTotalProduto: qtdTotalProd }
        ).preco;
        const itemSubtotal = Number((precoUnit * qtd).toFixed(2));
        subtotal += itemSubtotal;
        const precisaCasco = tipoVenda === 'RECARGA' && prod.tipoVasilhame !== 'NENHUM';

        return {
          id: `it_web_${Date.now()}_${idx}`,
          empresaId: emp.id,
          produtoId: prod.id,
          codigoProduto: prod.codigo,
          nomeProduto: prod.nome,
          categoria: prod.categoria,
          tipoVasilhame: prod.tipoVasilhame,
          tipoVenda,
          quantidade: qtd,
          precoUnitario: precoUnit,
          subtotal: itemSubtotal,
          vasilhamesRecolhidosEsperados: precisaCasco ? qtd : 0,
          vasilhamesRecolhidosReais: 0,
        };
      });

      subtotal = Number(subtotal.toFixed(2));

      // Cupom de desconto opcional
      let cupomAplicado: CupomDesconto | undefined;
      let descontoCupom = 0;
      if (cupomCodigo && String(cupomCodigo).trim()) {
        await sincronizarCuponsTenant(ctx, emp.id);
        const check = validarCupomRegra(
          state.cuponsDesconto,
          ctx,
          emp.id,
          String(cupomCodigo),
          subtotal
        );
        if (!check.valido) {
          return res.status(400).json({ error: check.error || 'Cupom inválido.' });
        }
        cupomAplicado = check.cupom;
        descontoCupom = check.desconto;
      }

      const taxaEntrega = isRetirada
        ? 0
        : bairroSelecionado
        ? Number(bairroSelecionado.taxaEntrega || 0)
        : Number(emp.configuracoes?.cobrarTaxaEntregaPadrao ?? 0);

      let descontoCashbackUsado = 0;
      const authHeaderCli = req.headers?.authorization ? String(req.headers.authorization) : '';
      const tokenCli = authHeaderCli.startsWith('Bearer ') ? authHeaderCli.slice(7).trim() : '';
      const payloadCli = tokenCli ? ctx.verificarTokenJwt(tokenCli) : null;
      const clienteAutenticado =
        payloadCli && payloadCli.scope === 'CLIENTE_LOJA' && payloadCli.empresaId === emp.id && payloadCli.clienteId === cliente.id;
      if (clienteAutenticado && Boolean(usarCashback) && (cliente.saldoCashback || 0) > 0) {
        const disponivelCb = Number(cliente.saldoCashback || 0);
        const maximoRestante = Math.max(0, subtotal - descontoCupom);
        descontoCashbackUsado = Number(Math.min(disponivelCb, maximoRestante).toFixed(2));
        if (descontoCashbackUsado > 0) {
          cliente.saldoCashback = Number(Math.max(0, disponivelCb - descontoCashbackUsado).toFixed(2));
          if (supabase) {
            await supabase.from('clientes').update({ saldo_cashback: cliente.saldoCashback }).eq('id', cliente.id);
          }
        }
      }

      const desconto = Number((descontoCupom + descontoCashbackUsado).toFixed(2));
      const total = Math.max(0, Number((subtotal + taxaEntrega - desconto).toFixed(2)));
      const formaAllowed: FormaPagamento[] = ['PIX', 'DINHEIRO', 'CARTAO_DEBITO', 'CARTAO_CREDITO'];
      const formaFinal: FormaPagamento = formaAllowed.includes(formaPagamentoPrevista)
        ? formaPagamentoPrevista
        : 'PIX';

      const codigo = await ctx.gerarProximoCodigoPedido(emp.id);
      const agoraIso = new Date().toISOString();
      const rastreioToken = crypto.randomBytes(12).toString('hex');

      let pixTxid: string | undefined;
      let pixCopiaCola: string | undefined;
      let pixStatus: 'PENDENTE' | undefined;
      if (formaFinal === 'PIX' && emp.chavePix && total > 0) {
        pixTxid = sanitizarTxid(`${codigo}${Date.now().toString().slice(-4)}`);
        pixCopiaCola = gerarPixCopiaCola({
          chavePix: emp.chavePix,
          nomeRecebedor: emp.nomeRecebedorPix || emp.nomeFantasia,
          cidade: emp.cidadePix || emp.cidade,
          valor: total,
          txid: pixTxid,
          descricao: `Pedido ${codigo}`,
        });
        pixStatus = 'PENDENTE';
      }

      const novoPedido: Pedido = {
        id: `ped_web_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        empresaId: emp.id,
        codigo,
        clienteId: cliente.id,
        cliente,
        status: 'PENDENTE',
        itens: itensProcessados,
        subtotal,
        taxaEntrega,
        desconto,
        cupomCodigo: cupomAplicado?.codigo,
        descontoCupom,
        descontoCashbackUsado: descontoCashbackUsado > 0 ? descontoCashbackUsado : undefined,
        total,
        formaPagamentoPrevista: formaFinal,
        pagamentosPrevistos: [
          {
            forma: formaFinal,
            valor: total,
            trocoPara: formaFinal === 'DINHEIRO' && trocoPara ? Number(trocoPara) : undefined,
          },
        ],
        trocoPara: formaFinal === 'DINHEIRO' && trocoPara ? Number(trocoPara) : undefined,
        observacoes: observacoes ? String(observacoes).trim() : undefined,
        tipoEntrega: tipoEntrega === 'AGENDADA' ? 'AGENDADA' : isRetirada ? 'RETIRADA_BALCAO' : 'IMEDIATA',
        dataHoraEntregaAgendada: tipoEntrega === 'AGENDADA' ? dataHoraEntregaAgendada : undefined,
        previsaoMinutos: isRetirada ? undefined : bairroSelecionado?.tempoMedioMin || 40,
        origemCanal: 'CATALOGO_WEB',
        rastreioToken,
        pixTxid,
        pixCopiaCola,
        pixStatus,
        emitidoPorNome: 'Catálogo Web (Autoatendimento)',
        emitidoPorPerfil: 'ATENDENTE_PDV',
        criadoEm: agoraIso,
        sincronizado: true,
        versao: 1,
      };

      state.pedidos.unshift(novoPedido);
      await ctx.gerarOpsAutomaticasParaPedido({
        pedido: novoPedido,
        empId: emp.id,
        origemLabel: 'Loja Web',
        persistirSupabase: true,
      });

      if (cupomAplicado) {
        cupomAplicado.usosAtuais += 1;
        if (supabase) {
          await supabase
            .from('cupons_desconto')
            .update({ usos_atuais: cupomAplicado.usosAtuais })
            .eq('id', cupomAplicado.id);
        }
      }

      if (supabase) {
        await supabase.from('pedidos').upsert([
          {
            id: novoPedido.id,
            empresa_id: emp.id,
            codigo: novoPedido.codigo,
            numero_pedido: novoPedido.codigo,
            cliente_id: cliente.id,
            status: 'PENDENTE',
            subtotal: novoPedido.subtotal,
            taxa_entrega: novoPedido.taxaEntrega,
            desconto: novoPedido.desconto,
            cupom_codigo: novoPedido.cupomCodigo || null,
            desconto_cupom: novoPedido.descontoCupom || 0,
            total: novoPedido.total,
            forma_pagamento: novoPedido.formaPagamentoPrevista,
            forma_pagamento_prevista: novoPedido.formaPagamentoPrevista,
            pagamentos_previstos: novoPedido.pagamentosPrevistos,
            troco_para: novoPedido.trocoPara || null,
            observacoes: novoPedido.observacoes || '',
            tipo_entrega: novoPedido.tipoEntrega,
            data_hora_entrega_agendada: novoPedido.dataHoraEntregaAgendada || null,
            tempo_estimado_min: novoPedido.previsaoMinutos || 40,
            origem_canal: 'CATALOGO_WEB',
            rastreio_token: novoPedido.rastreioToken,
            pix_txid: novoPedido.pixTxid || null,
            pix_copia_cola: novoPedido.pixCopiaCola || null,
            pix_status: novoPedido.pixStatus || null,
            emitido_por_nome: novoPedido.emitidoPorNome,
            criado_em: novoPedido.criadoEm,
            sincronizado: true,
            versao: 1,
            itens: novoPedido.itens,
          },
        ]);
        await supabase.from('itens_pedido').upsert(
          itensProcessados.map((it) => ({
            id: it.id,
            empresa_id: emp.id,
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
            vasilhames_recolhidos_reais: 0,
          }))
        );
      }

      await ctx.registrarEventoPedido({
        empresaId: emp.id,
        pedidoId: novoPedido.id,
        tipo: 'CRIADO_CATALOGO_WEB',
        descricao: `Pedido ${novoPedido.codigo} recebido pelo Catálogo Web Público`,
        usuarioNome: cliente.nome,
      });

      res.status(201).json({
        pedido: novoPedido,
        rastreioToken,
        pixTxid,
        pixCopiaCola,
        pixStatus,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao registrar pedido no catálogo público.' });
    }
  });

  // --------------------------------------------------------------------------
  // 8. BUSCA E IMPORTAÇÃO DE IMAGENS PARA CATÁLOGO DE PRODUTOS
  // --------------------------------------------------------------------------
  type ImagemCandidata = { url: string; thumbUrl: string; title: string; source: string };

  function limparConsultaImagem(bruto: string): string {
    return String(bruto || '')
      .replace(/\b(PROD-\d+|SKU[:\s]*[A-Z0-9-]+)\b/gi, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
  }

  async function fetchJsonComTimeout(url: string, init: RequestInit = {}, timeoutMs = 4500): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (!res.ok) return null;
      return await res.json().catch(() => null);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function buscarImagensWebPorTermo(termo: string): Promise<ImagemCandidata[]> {
    const qEnc = encodeURIComponent(termo);
    const tarefas: Array<Promise<ImagemCandidata[]>> = [];

    // 1. Google Custom Search (opcional via .env; descontinuado pelo Google para projetos novos)
    const googleKey = (process.env.GOOGLE_CSE_KEY || '').trim();
    const googleCx = (process.env.GOOGLE_CSE_CX || '').trim();
    if (googleKey && googleCx) {
      tarefas.push(
        fetchJsonComTimeout(
          `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(googleKey)}&cx=${encodeURIComponent(googleCx)}&searchType=image&num=6&q=${qEnc}`
        ).then((data) =>
          Array.isArray(data?.items)
            ? data.items
                .filter((it: any) => it?.link)
                .map((it: any) => ({
                  url: String(it.link),
                  thumbUrl: String(it.image?.thumbnailLink || it.link),
                  title: String(it.title || termo),
                  source: 'Google',
                }))
            : []
        )
      );
    }

    // 2. Pexels (opcional via .env)
    const pexelsKey = (process.env.PEXELS_API_KEY || '').trim();
    if (pexelsKey) {
      tarefas.push(
        fetchJsonComTimeout(`https://api.pexels.com/v1/search?query=${qEnc}&per_page=6`, {
          headers: { Authorization: pexelsKey },
        }).then((data) =>
          Array.isArray(data?.photos)
            ? data.photos.map((p: any) => ({
                url: String(p.src?.medium || p.src?.large || p.src?.original),
                thumbUrl: String(p.src?.small || p.src?.medium),
                title: String(p.alt || termo),
                source: 'Pexels',
              }))
            : []
        )
      );
    }

    // 3. Unsplash (opcional via .env)
    const unsplashKey = (process.env.UNSPLASH_ACCESS_KEY || '').trim();
    if (unsplashKey) {
      tarefas.push(
        fetchJsonComTimeout(
          `https://api.unsplash.com/search/photos?query=${qEnc}&per_page=6`,
          { headers: { Authorization: `Client-ID ${unsplashKey}` } }
        ).then((data) =>
          Array.isArray(data?.results)
            ? data.results.map((p: any) => ({
                url: String(p.urls?.regular || p.urls?.small),
                thumbUrl: String(p.urls?.thumb || p.urls?.small),
                title: String(p.alt_description || termo),
                source: 'Unsplash',
              }))
            : []
        )
      );
    }

    // 4. Bing Images (público, sem chave, suporte pt-BR)
    tarefas.push(
      (async (): Promise<ImagemCandidata[]> => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5500);
        try {
          const r = await fetch(
            `https://www.bing.com/images/search?q=${qEnc}&mkt=pt-BR&form=HDRSC2`,
            {
              signal: ctrl.signal,
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
                'Accept-Language': 'pt-BR,pt;q=0.9',
              },
            }
          );
          if (!r.ok) return [];
          const html = await r.text();
          const encontrados: ImagemCandidata[] = [];
          const regex =
            /murl&quot;:&quot;(https?:\/\/(?:(?!&quot;).)+)&quot;.*?turl&quot;:&quot;(https?:\/\/(?:(?!&quot;).)+)&quot;/g;
          let m: RegExpExecArray | null;
          while ((m = regex.exec(html)) !== null && encontrados.length < 10) {
            const url = m[1].replace(/\\u002f/gi, '/').replace(/&amp;/gi, '&');
            const thumbUrl = m[2].replace(/\\u002f/gi, '/').replace(/&amp;/gi, '&');
            if (/^https?:\/\//i.test(url)) {
              encontrados.push({ url, thumbUrl, title: termo, source: 'Bing' });
            }
          }
          return encontrados;
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
      })()
    );

    const blocosPrincipais = await Promise.all(tarefas);
    const vistos = new Set<string>();
    const imagens: ImagemCandidata[] = [];
    for (const lista of blocosPrincipais) {
      for (const item of lista) {
        if (!item?.url || vistos.has(item.url)) continue;
        if (!/^https?:\/\//i.test(item.url)) continue;
        vistos.add(item.url);
        imagens.push(item);
        if (imagens.length >= 10) break;
      }
      if (imagens.length >= 10) break;
    }

    if (imagens.length > 0) {
      return imagens;
    }

    // Fallback: Openverse e Wikimedia Commons apenas se fontes comerciais não retornarem nada
    const fallbacks: Array<Promise<ImagemCandidata[]>> = [
      fetchJsonComTimeout(
        `https://api.openverse.org/v1/images/?q=${qEnc}&page_size=6`,
        { headers: { 'User-Agent': 'MoveDeliveryCatalog/1.0' } }
      ).then((data) =>
        Array.isArray(data?.results)
          ? data.results
              .filter((r: any) => r?.url)
              .map((r: any) => ({
                url: String(r.url),
                thumbUrl: String(r.thumbnail || r.url),
                title: String(r.title || termo),
                source: 'Openverse',
              }))
          : []
      ),
      fetchJsonComTimeout(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${qEnc}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=600&format=json`,
        { headers: { 'User-Agent': 'MoveDeliveryCatalog/1.0' } }
      ).then((data) => {
        const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
        return (pages as any[])
          .map((pg) => {
            const info = Array.isArray(pg?.imageinfo) ? pg.imageinfo[0] : null;
            const mime = String(info?.mime || '');
            if (!info?.url || !mime.startsWith('image/') || mime.includes('svg')) return null;
            return {
              url: String(info.thumburl || info.url),
              thumbUrl: String(info.thumburl || info.url),
              title: String(pg?.title || termo).replace(/^File:/i, ''),
              source: 'Wikimedia',
            };
          })
          .filter(Boolean) as ImagemCandidata[];
      }),
    ];

    const blocosFallback = await Promise.all(fallbacks);
    for (const lista of blocosFallback) {
      for (const item of lista) {
        if (!item?.url || vistos.has(item.url)) continue;
        if (!/^https?:\/\//i.test(item.url)) continue;
        vistos.add(item.url);
        imagens.push(item);
        if (imagens.length >= 10) break;
      }
      if (imagens.length >= 10) break;
    }
    return imagens;
  }

  app.post(
    '/api/produtos/buscar-imagens',
    ctx.requirePermission('acessarCadastros', 'ajustarEstoque'),
    async (req: any, res) => {
      try {
        const { query, nome, marca } = req.body || {};
        const marcaLimpa = marca && String(marca).trim().toLowerCase() !== 'genérica' ? String(marca).trim() : '';
        const candidatosTermo = [
          limparConsultaImagem(query),
          limparConsultaImagem([nome, marcaLimpa].filter(Boolean).join(' ')),
          limparConsultaImagem(nome),
        ].filter((t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx);

        if (candidatosTermo.length === 0) {
          return res.status(400).json({ error: 'Informe o nome ou descrição do produto para buscar imagens.' });
        }

        let termoUsado = candidatosTermo[0];
        let imagens: ImagemCandidata[] = [];
        for (const termo of candidatosTermo) {
          termoUsado = termo;
          imagens = await buscarImagensWebPorTermo(termo);
          if (imagens.length > 0) break;
        }

        res.json({ query: termoUsado, imagens });
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'Erro ao buscar imagens para o produto.' });
      }
    }
  );

  app.post(
    '/api/produtos/importar-imagem',
    ctx.requirePermission('acessarCadastros', 'ajustarEstoque'),
    async (req: any, res) => {
      try {
        const empId = ctx.getTargetEmpresaId(req) || 'emp1';
        const { url, dataUrl, produtoId } = req.body || {};
        let buffer: Buffer | null = null;
        let contentType = 'image/jpeg';

        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i);
          if (!match) {
            return res.status(400).json({ error: 'Formato de imagem inválido (use JPG, PNG, WEBP ou GIF).' });
          }
          contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
          buffer = Buffer.from(match[2], 'base64');
        } else if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          try {
            const imgRes = await fetch(url.trim(), {
              signal: controller.signal,
              headers: { 'User-Agent': 'MoveDeliveryCatalog/1.0' },
            });
            if (imgRes.ok) {
              const ct = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
              if (ct.startsWith('image/') && !ct.includes('svg')) {
                contentType = ct === 'image/jpg' ? 'image/jpeg' : ct;
                const ab = await imgRes.arrayBuffer();
                buffer = Buffer.from(ab);
              }
            }
          } catch {
            buffer = null;
          } finally {
            clearTimeout(timer);
          }
        } else {
          return res.status(400).json({ error: 'Informe uma URL válida ou arquivo de imagem.' });
        }

        if (buffer && buffer.length > 5 * 1024 * 1024) {
          return res.status(400).json({ error: 'A imagem excede o limite máximo de 5 MB.' });
        }

        const supabase = ctx.getSupabase();
        if (supabase && buffer) {
          try {
            const bucket = 'imagens_produtos';
            const { data: buckets } = await supabase.storage.listBuckets();
            if (!buckets?.some((b: any) => b.name === bucket)) {
              await supabase.storage.createBucket(bucket, { public: true });
            }
            const ext = contentType.split('/')[1] || 'jpg';
            const caminho = `${empId}/${produtoId || 'prod'}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}.${ext}`;
            const { error: upErr } = await supabase.storage.from(bucket).upload(caminho, buffer, {
              contentType,
              upsert: true,
            });
            if (!upErr) {
              const { data: pub } = supabase.storage.from(bucket).getPublicUrl(caminho);
              if (pub?.publicUrl) {
                return res.json({ imagemUrl: pub.publicUrl, hospedada: true });
              }
            }
          } catch (stErr: any) {
            console.warn('[Storage Produtos] Fallback para URL original:', stErr?.message || stErr);
          }
        }

        // Fallback seguro se Storage não estiver disponível
        if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
          return res.json({ imagemUrl: url.trim(), hospedada: false });
        }
        if (typeof dataUrl === 'string' && buffer && buffer.length <= 450 * 1024) {
          return res.json({ imagemUrl: dataUrl, hospedada: false });
        }
        return res.status(400).json({
          error: 'Não foi possível hospedar esta imagem no momento. Tente outra imagem ou informe uma URL direta.',
        });
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'Erro ao importar imagem do produto.' });
      }
    }
  );

  // --------------------------------------------------------------------------
  // 9. CADASTRO, LOGIN E ÁREA DO CLIENTE NA LOJA PÚBLICA
  // --------------------------------------------------------------------------
  function sanitizarClienteLoja(c: Cliente) {
    return {
      id: c.id,
      nome: c.nome,
      telefone: c.telefone,
      email: c.email || '',
      cpfCnpj: c.cpfCnpj || '',
      cep: c.cep || '',
      endereco: c.endereco || '',
      numero: c.numero || '',
      complemento: c.complemento || '',
      bairroId: c.bairroId || '',
      bairroNome: c.bairroNome || '',
      cidade: c.cidade || '',
      estado: c.estado || '',
      referencia: c.referencia || '',
      saldoCashback: Number(c.saldoCashback || 0),
      totalPedidos: Number(c.totalPedidos || 0),
    };
  }

  async function resolverLojaPorSlug(slugRaw: string) {
    await ctx.ensureInitialSync();
    const empresas = await ctx.getFreshEmpresas();
    const slug = normalizarSlug(slugRaw);
    return empresas.find((e) => (e.slug && normalizarSlug(e.slug) === slug) || e.id === slugRaw);
  }

  function autenticarClienteLoja(req: any, empId: string, clientesLista: Cliente[]): Cliente | null {
    const authHeader = req.headers?.authorization ? String(req.headers.authorization) : '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) return null;
    const payload = ctx.verificarTokenJwt(token);
    if (!payload || payload.scope !== 'CLIENTE_LOJA' || payload.empresaId !== empId || !payload.clienteId) {
      return null;
    }
    return clientesLista.find((c) => c.id === payload.clienteId && ctx.belongsToTenant(c.empresaId, empId)) || null;
  }

  app.post('/api/public/loja/:slug/auth/cadastro', async (req, res) => {
    try {
      const emp = await resolverLojaPorSlug(req.params.slug);
      if (!emp) return res.status(404).json({ error: 'Loja não encontrada.' });

      const { nome, telefone, email, senha, cep, endereco, numero, complemento, bairroId, referencia } = req.body || {};
      const telLimpo = limparDigitos(telefone);
      if (!nome || String(nome).trim().length < 2) {
        return res.status(400).json({ error: 'Informe seu nome completo.' });
      }
      if (telLimpo.length < 10) {
        return res.status(400).json({ error: 'Informe um WhatsApp/telefone válido com DDD.' });
      }
      if (!senha || String(senha).length < 4) {
        return res.status(400).json({ error: 'Crie uma senha com pelo menos 4 caracteres.' });
      }

      const state = ctx.getState();
      const clientesAll = await ctx.getFreshClientes();
      const bairrosEmp = state.bairros.filter((b) => ctx.belongsToTenant(b.empresaId, emp.id));
      const bairroSel = bairrosEmp.find((b) => b.id === bairroId) || bairrosEmp[0];

      let cliente = clientesAll.find(
        (c) => ctx.belongsToTenant(c.empresaId, emp.id) && limparDigitos(c.telefone) === telLimpo
      );

      if (cliente && cliente.senhaHash) {
        return res.status(409).json({
          error: 'Já existe uma conta cadastrada com este telefone. Faça login com sua senha.',
        });
      }

      const senhaHash = ctx.hashSenha(String(senha));
      const supabase = ctx.getSupabase();

      if (cliente) {
        cliente.nome = String(nome).trim();
        if (email !== undefined) cliente.email = String(email).trim();
        cliente.senhaHash = senhaHash;
        if (cep) cliente.cep = String(cep).trim();
        if (endereco) cliente.endereco = String(endereco).trim();
        if (numero) cliente.numero = String(numero).trim();
        if (complemento !== undefined) cliente.complemento = String(complemento).trim();
        if (referencia !== undefined) cliente.referencia = String(referencia).trim();
        if (bairroSel && bairroId) {
          cliente.bairroId = bairroSel.id;
          cliente.bairroNome = bairroSel.nome;
        }
        if (supabase) {
          await supabase
            .from('clientes')
            .update({
              nome: cliente.nome,
              email: cliente.email || null,
              senha_hash: senhaHash,
              cep: cliente.cep || null,
              endereco: cliente.endereco,
              numero: cliente.numero,
              complemento: cliente.complemento || null,
              bairro_id: cliente.bairroId,
              bairro_nome: cliente.bairroNome,
              referencia: cliente.referencia || null,
            })
            .eq('id', cliente.id);
        }
      } else {
        cliente = {
          id: `c_web_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          empresaId: emp.id,
          nome: String(nome).trim(),
          telefone: String(telefone).trim(),
          email: email ? String(email).trim() : '',
          senhaHash,
          cep: cep ? String(cep).trim() : '',
          endereco: endereco ? String(endereco).trim() : '',
          numero: numero ? String(numero).trim() : '',
          complemento: complemento ? String(complemento).trim() : '',
          bairroId: bairroSel?.id || 'b1',
          bairroNome: bairroSel?.nome || 'Centro',
          cidade: emp.cidade,
          estado: emp.estado,
          referencia: referencia ? String(referencia).trim() : '',
          lat: -23.55052,
          lng: -46.633308,
          saldoDevedor: 0,
          totalPedidos: 0,
          saldoCashback: 0,
          vasilhamesPendentes: { P13: 0, P20L: 0, P45: 0 },
          vasilhamesComCliente: { P13: 0, P20L: 0, P45: 0 },
        };
        state.clientes.push(cliente);
        if (supabase) {
          await supabase.from('clientes').upsert([
            {
              id: cliente.id,
              empresa_id: emp.id,
              nome: cliente.nome,
              telefone: cliente.telefone,
              email: cliente.email || null,
              senha_hash: senhaHash,
              cep: cliente.cep || null,
              endereco: cliente.endereco || 'A informar',
              numero: cliente.numero || 'S/N',
              complemento: cliente.complemento || null,
              bairro_id: cliente.bairroId,
              bairro_nome: cliente.bairroNome,
              cidade: cliente.cidade,
              estado: cliente.estado,
              referencia: cliente.referencia || null,
              lat: cliente.lat,
              lng: cliente.lng,
              status: 'ATIVO',
            },
          ]);
        }
      }

      const token = ctx.gerarTokenJwt(
        {
          userId: cliente.id,
          clienteId: cliente.id,
          empresaId: emp.id,
          perfil: 'CLIENTE_LOJA',
          scope: 'CLIENTE_LOJA',
          login: telLimpo,
        },
        30 * 24 * 3600
      );

      res.status(201).json({ token, cliente: sanitizarClienteLoja(cliente) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao cadastrar conta.' });
    }
  });

  app.post('/api/public/loja/:slug/auth/login', async (req, res) => {
    try {
      const emp = await resolverLojaPorSlug(req.params.slug);
      if (!emp) return res.status(404).json({ error: 'Loja não encontrada.' });

      const { telefone, senha } = req.body || {};
      const telLimpo = limparDigitos(telefone);
      if (telLimpo.length < 10 || !senha) {
        return res.status(400).json({ error: 'Informe telefone e senha.' });
      }

      const clientesAll = await ctx.getFreshClientes();
      const cliente = clientesAll.find(
        (c) => ctx.belongsToTenant(c.empresaId, emp.id) && limparDigitos(c.telefone) === telLimpo
      );
      if (!cliente) {
        return res.status(401).json({ error: 'Telefone não encontrado. Crie sua conta para continuar.' });
      }
      if (!cliente.senhaHash) {
        return res.status(401).json({
          error: 'Seu telefone já tem cadastro na loja, mas ainda sem senha. Use a aba "Criar Conta" para definir sua senha.',
        });
      }
      if (!ctx.verificarSenha(String(senha), cliente.senhaHash)) {
        return res.status(401).json({ error: 'Senha incorreta.' });
      }

      const token = ctx.gerarTokenJwt(
        {
          userId: cliente.id,
          clienteId: cliente.id,
          empresaId: emp.id,
          perfil: 'CLIENTE_LOJA',
          scope: 'CLIENTE_LOJA',
          login: telLimpo,
        },
        30 * 24 * 3600
      );

      res.json({ token, cliente: sanitizarClienteLoja(cliente) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao fazer login.' });
    }
  });

  app.get('/api/public/loja/:slug/minha-conta', async (req, res) => {
    try {
      const emp = await resolverLojaPorSlug(req.params.slug);
      if (!emp) return res.status(404).json({ error: 'Loja não encontrada.' });
      const clientesAll = await ctx.getFreshClientes();
      const cliente = autenticarClienteLoja(req, emp.id, clientesAll);
      if (!cliente) return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });

      const pedidosAll = await ctx.getFreshPedidos();
      const meusPedidos = pedidosAll
        .filter((p) => ctx.belongsToTenant(p.empresaId, emp.id) && p.clienteId === cliente.id)
        .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm))
        .slice(0, 20)
        .map((p) => ({
          id: p.id,
          codigo: p.codigo,
          status: p.status,
          tipoEntrega: p.tipoEntrega,
          total: p.total,
          criadoEm: p.criadoEm,
          rastreioToken: p.rastreioToken,
          formaPagamentoPrevista: p.formaPagamentoPrevista,
          pixCopiaCola: p.pixCopiaCola,
          pixStatus: p.pixStatus,
          itens: (p.itens || []).map((it) => ({
            produtoId: it.produtoId,
            nomeProduto: it.nomeProduto,
            quantidade: it.quantidade,
            tipoVenda: it.tipoVenda,
            precoUnitario: it.precoUnitario,
          })),
        }));

      res.json({ cliente: sanitizarClienteLoja(cliente), pedidos: meusPedidos });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao carregar minha conta.' });
    }
  });

  app.put('/api/public/loja/:slug/minha-conta', async (req, res) => {
    try {
      const emp = await resolverLojaPorSlug(req.params.slug);
      if (!emp) return res.status(404).json({ error: 'Loja não encontrada.' });
      const state = ctx.getState();
      const clientesAll = await ctx.getFreshClientes();
      const cliente = autenticarClienteLoja(req, emp.id, clientesAll);
      if (!cliente) return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });

      const { nome, email, cep, endereco, numero, complemento, bairroId, referencia, novaSenha } = req.body || {};
      if (nome && String(nome).trim().length >= 2) cliente.nome = String(nome).trim();
      if (email !== undefined) cliente.email = String(email).trim();
      if (cep !== undefined) cliente.cep = String(cep).trim();
      if (endereco !== undefined) cliente.endereco = String(endereco).trim();
      if (numero !== undefined) cliente.numero = String(numero).trim();
      if (complemento !== undefined) cliente.complemento = String(complemento).trim();
      if (referencia !== undefined) cliente.referencia = String(referencia).trim();
      if (bairroId) {
        const b = state.bairros.find((x) => x.id === bairroId && ctx.belongsToTenant(x.empresaId, emp.id));
        if (b) {
          cliente.bairroId = b.id;
          cliente.bairroNome = b.nome;
        }
      }
      if (novaSenha && String(novaSenha).length >= 4) {
        cliente.senhaHash = ctx.hashSenha(String(novaSenha));
      }

      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase
          .from('clientes')
          .update({
            nome: cliente.nome,
            email: cliente.email || null,
            cep: cliente.cep || null,
            endereco: cliente.endereco,
            numero: cliente.numero,
            complemento: cliente.complemento || null,
            bairro_id: cliente.bairroId,
            bairro_nome: cliente.bairroNome,
            referencia: cliente.referencia || null,
            ...(novaSenha && String(novaSenha).length >= 4 ? { senha_hash: cliente.senhaHash } : {}),
          })
          .eq('id', cliente.id);
      }

      res.json({ cliente: sanitizarClienteLoja(cliente) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao atualizar dados.' });
    }
  });
}
