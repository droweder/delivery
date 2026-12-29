import type { Express, Response } from 'express';
import type {
  InsumoOrdemProducao,
  OrdemProducao,
  Pedido,
  Produto,
  ReservaCarrinho,
  ReservaCarrinhoItem,
} from '../types.js';
import {
  FonteCompromissoEstoque,
  OrdemProducaoCompromisso,
  quantidadeComprometidaProduto,
  TTL_RESERVA_CARRINHO_MS,
  validarDisponibilidadeItens,
} from '../lib/operacaoRegras.js';
import type { ServerRouteContext } from './types.js';

/** Reservas temporárias de carrinho PDV (TTL) — in-memory por empresa/sessão. */
let reservasCarrinho: ReservaCarrinho[] = [];

export function getReservasCarrinho(): ReservaCarrinho[] {
  return reservasCarrinho;
}

export function setReservasCarrinho(next: ReservaCarrinho[]): void {
  reservasCarrinho = next;
}

export function limparReservasCarrinhoExpiradas(agoraMs = Date.now()): number {
  const antes = reservasCarrinho.length;
  reservasCarrinho = reservasCarrinho.filter((r) => Date.parse(r.expiresAt) > agoraMs);
  return antes - reservasCarrinho.length;
}

export function liberarReservaCarrinhoSessao(
  empresaId: string,
  sessionId: string,
  belongsToTenant: (entityEmpresaId: string | null | undefined, targetEmpresaId: string | null | undefined) => boolean
): number {
  const antes = reservasCarrinho.length;
  reservasCarrinho = reservasCarrinho.filter(
    (r) => !(belongsToTenant(r.empresaId, empresaId) && r.sessionId === sessionId)
  );
  return antes - reservasCarrinho.length;
}

export function ordensComInsumosParaCompromisso(
  ordensProducao: OrdemProducao[],
  ordensProducaoInsumos: InsumoOrdemProducao[],
  belongsToTenant: (entityEmpresaId: string | null | undefined, targetEmpresaId: string | null | undefined) => boolean,
  empId?: string | null
): OrdemProducaoCompromisso[] {
  return ordensProducao
    .filter((op) => !empId || belongsToTenant(op.empresaId, empId))
    .map((op) => ({
      id: op.id,
      empresaId: op.empresaId,
      status: op.status,
      insumos: ordensProducaoInsumos
        .filter((ins) => ins.ordemProducaoId === op.id)
        .map((ins) => ({
          insumoId: ins.insumoId,
          quantidadeNecessaria: ins.quantidadeNecessaria,
          baixado: ins.baixado,
        })),
    }));
}

export function montarFonteCompromisso(params: {
  empId?: string | null;
  pedidos: Pedido[];
  ordensProducao: OrdemProducao[];
  ordensProducaoInsumos: InsumoOrdemProducao[];
  belongsToTenant: (entityEmpresaId: string | null | undefined, targetEmpresaId: string | null | undefined) => boolean;
  extras?: Partial<FonteCompromissoEstoque>;
}): FonteCompromissoEstoque {
  const { empId, pedidos, ordensProducao, ordensProducaoInsumos, belongsToTenant, extras } = params;
  limparReservasCarrinhoExpiradas();
  return {
    empresaId: empId || null,
    pedidos: pedidos.filter((p) => !empId || belongsToTenant(p.empresaId, empId)),
    reservasCarrinho: reservasCarrinho.filter((r) => !empId || belongsToTenant(r.empresaId, empId)),
    ordensProducao: ordensComInsumosParaCompromisso(
      ordensProducao,
      ordensProducaoInsumos,
      belongsToTenant,
      empId
    ),
    ...extras,
  };
}

export function upsertReservaCarrinho(input: {
  empresaId: string;
  sessionId: string;
  usuarioId?: string;
  usuarioNome?: string;
  itens: ReservaCarrinhoItem[];
  ttlMs?: number;
}): ReservaCarrinho {
  limparReservasCarrinhoExpiradas();
  const agora = Date.now();
  const ttl = Math.max(30_000, Number(input.ttlMs) || TTL_RESERVA_CARRINHO_MS);
  const itens = (input.itens || [])
    .map((it) => ({
      produtoId: String(it.produtoId || ''),
      quantidade: Math.max(0, Number(it.quantidade) || 0),
      nomeProduto: it.nomeProduto,
    }))
    .filter((it) => it.produtoId && it.quantidade > 0);

  const idx = reservasCarrinho.findIndex(
    (r) => r.empresaId === input.empresaId && r.sessionId === input.sessionId
  );
  const expiresAt = new Date(agora + ttl).toISOString();

  if (itens.length === 0) {
    if (idx >= 0) {
      const removida = reservasCarrinho[idx];
      reservasCarrinho.splice(idx, 1);
      return { ...removida, itens: [], atualizadoEm: new Date(agora).toISOString(), expiresAt };
    }
    return {
      id: `res_${agora}`,
      empresaId: input.empresaId,
      sessionId: input.sessionId,
      usuarioId: input.usuarioId,
      usuarioNome: input.usuarioNome,
      itens: [],
      criadoEm: new Date(agora).toISOString(),
      atualizadoEm: new Date(agora).toISOString(),
      expiresAt,
    };
  }

  if (idx >= 0) {
    const atual = reservasCarrinho[idx];
    const atualizada: ReservaCarrinho = {
      ...atual,
      usuarioId: input.usuarioId || atual.usuarioId,
      usuarioNome: input.usuarioNome || atual.usuarioNome,
      itens,
      atualizadoEm: new Date(agora).toISOString(),
      expiresAt,
    };
    reservasCarrinho[idx] = atualizada;
    return atualizada;
  }

  const nova: ReservaCarrinho = {
    id: `res_${agora}_${Math.floor(Math.random() * 1000)}`,
    empresaId: input.empresaId,
    sessionId: input.sessionId,
    usuarioId: input.usuarioId,
    usuarioNome: input.usuarioNome,
    itens,
    criadoEm: new Date(agora).toISOString(),
    atualizadoEm: new Date(agora).toISOString(),
    expiresAt,
  };
  reservasCarrinho.push(nova);
  return nova;
}

export function registerEstoqueCompromissoRoutes(app: Express, ctx: ServerRouteContext) {
  const { getState, getTargetEmpresaId, belongsToTenant, requirePermission } = ctx;

  app.get(
    '/api/estoque/comprometimentos',
    requirePermission('emitirPedidos', 'ajustarEstoque'),
    (req: any, res: Response) => {
      const state = getState();
      const empId = getTargetEmpresaId(req) || req.empresaId || 'emp1';
      const sessionId = String(req.query.sessionId || req.headers['x-pdv-session'] || '').trim();
      limparReservasCarrinhoExpiradas();
      const fonte = montarFonteCompromisso({
        empId,
        pedidos: state.pedidos,
        ordensProducao: state.ordensProducao,
        ordensProducaoInsumos: state.ordensProducaoInsumos,
        belongsToTenant,
        extras: { excluirReservaSessionId: sessionId || null },
      });
      const porProduto: Record<
        string,
        { comprometido: number; fisico: number; disponivel: number; nome: string }
      > = {};
      for (const prod of state.produtos.filter((p) => belongsToTenant(p.empresaId, empId))) {
        const fisico = Math.max(0, Number(prod.estoqueCheio) || 0);
        const comprometido = quantidadeComprometidaProduto(prod.id, fonte);
        porProduto[prod.id] = {
          nome: prod.nome,
          fisico,
          comprometido,
          disponivel: Math.max(0, fisico - comprometido),
        };
      }
      res.json({
        porProduto,
        reservasAtivas: (fonte.reservasCarrinho || []).filter(
          (r) => !sessionId || r.sessionId !== sessionId
        ).length,
        ttlMs: TTL_RESERVA_CARRINHO_MS,
        agora: new Date().toISOString(),
      });
    }
  );

  app.get('/api/pdv/reservas-carrinho', requirePermission('emitirPedidos'), (req: any, res: Response) => {
    const empId = getTargetEmpresaId(req) || req.empresaId || 'emp1';
    limparReservasCarrinhoExpiradas();
    const sessionId = String(req.query.sessionId || '').trim();
    const lista = reservasCarrinho.filter(
      (r) => belongsToTenant(r.empresaId, empId) && (!sessionId || r.sessionId === sessionId)
    );
    res.json({
      reservas: lista,
      ttlMs: TTL_RESERVA_CARRINHO_MS,
      agora: new Date().toISOString(),
    });
  });

  app.put('/api/pdv/reservas-carrinho', requirePermission('emitirPedidos'), (req: any, res: Response) => {
    const state = getState();
    const empId = getTargetEmpresaId(req) || req.empresaId || 'emp1';
    const sessionId = String(req.body.sessionId || req.headers['x-pdv-session'] || '').trim();
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId da sessão PDV é obrigatório para reservar o carrinho.' });
    }
    const itens = Array.isArray(req.body.itens) ? req.body.itens : [];
    const reserva = upsertReservaCarrinho({
      empresaId: empId,
      sessionId,
      usuarioId: req.user?.id,
      usuarioNome: req.user?.nome,
      itens,
      ttlMs: Number(req.body.ttlMs) || TTL_RESERVA_CARRINHO_MS,
    });

    if (reserva.itens.length > 0) {
      const check = validarDisponibilidadeItens(
        reserva.itens.map((it) => ({
          produtoId: it.produtoId,
          quantidade: it.quantidade,
          nomeProduto: it.nomeProduto,
        })),
        state.produtos.filter((p) => belongsToTenant(p.empresaId, empId)),
        montarFonteCompromisso({
          empId,
          pedidos: state.pedidos,
          ordensProducao: state.ordensProducao,
          ordensProducaoInsumos: state.ordensProducaoInsumos,
          belongsToTenant,
          extras: { excluirReservaSessionId: sessionId },
        })
      );
      if (!check.ok) {
        upsertReservaCarrinho({
          empresaId: empId,
          sessionId,
          usuarioId: req.user?.id,
          usuarioNome: req.user?.nome,
          itens: [],
        });
        return res.status(409).json({
          error: `Não foi possível reservar o carrinho: ${check.erros.join(' ')}`,
          codigo: 'ESTOQUE_INSUFICIENTE',
          detalhes: check.detalhes,
        });
      }
    }

    res.json({
      reserva: reserva.itens.length > 0 ? reserva : null,
      liberada: reserva.itens.length === 0,
      ttlMs: TTL_RESERVA_CARRINHO_MS,
    });
  });

  app.delete('/api/pdv/reservas-carrinho', requirePermission('emitirPedidos'), (req: any, res: Response) => {
    const empId = getTargetEmpresaId(req) || req.empresaId || 'emp1';
    const sessionId = String(
      req.body?.sessionId || req.query.sessionId || req.headers['x-pdv-session'] || ''
    ).trim();
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId obrigatório para liberar a reserva.' });
    }
    const removidas = liberarReservaCarrinhoSessao(empId, sessionId, belongsToTenant);
    res.json({ liberada: true, removidas });
  });
}

export function filtrarProdutosNaoSobEncomenda(
  produtos: Produto[],
  itens: Array<{ produtoId: string; quantidade: number; nomeProduto?: string }>
): Array<{ produtoId: string; quantidade: number; nomeProduto?: string }> {
  return itens.filter((it) => {
    const prod = produtos.find((p) => p.id === it.produtoId);
    if (!prod) return true;
    const ehSobEncomendaOuOp =
      (prod.categoria as string) === 'SOB_ENCOMENDA' || Boolean(prod.geraOpAutomatica);
    return !ehSobEncomendaOuOp;
  });
}
