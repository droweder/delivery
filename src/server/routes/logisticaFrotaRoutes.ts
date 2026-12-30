import type { Express, Response } from 'express';
import type { ServerRouteContext } from '../types.js';
import { rotuloComCodigo } from '../../lib/produto.js';
import { empresaPossuiModulo } from '../../config/modulesCatalog.js';
import { minutosAntecedenciaAgenda, pedidoDentroDaJanela } from '../../lib/operacaoRegras.js';
import type {
  ContaPagar,
  FrotaAbastecimento,
  FrotaManutencao,
  Pedido,
  TipoVasilhame,
} from '../../types.js';

function isValidCoord(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (lat !== 0 || lng !== 0)
  );
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapAbastecimentoFromDb(row: any): FrotaAbastecimento {
  return {
    id: row.id,
    empresaId: row.empresa_id || 'emp1',
    veiculoId: row.veiculo_id,
    veiculoPlaca: row.veiculo_placa || '',
    entregadorId: row.entregador_id || undefined,
    entregadorNome: row.entregador_nome || undefined,
    litros: Number(row.litros || 0),
    valorTotal: Number(row.valor_total || 0),
    kmOdometro: Number(row.km_odometro || 0),
    consumoKml: row.consumo_kml != null ? Number(row.consumo_kml) : undefined,
    posto: row.posto || undefined,
    contaPagarId: row.conta_pagar_id || undefined,
    dataAbastecimento: row.data_abastecimento || row.criado_em || new Date().toISOString(),
    criadoEm: row.criado_em || new Date().toISOString(),
  };
}

function mapAbastecimentoToDb(a: FrotaAbastecimento) {
  return {
    id: a.id,
    empresa_id: a.empresaId,
    veiculo_id: a.veiculoId,
    veiculo_placa: a.veiculoPlaca,
    entregador_id: a.entregadorId || null,
    entregador_nome: a.entregadorNome || null,
    litros: a.litros,
    valor_total: a.valorTotal,
    km_odometro: a.kmOdometro,
    consumo_kml: a.consumoKml ?? null,
    posto: a.posto || null,
    conta_pagar_id: a.contaPagarId || null,
    data_abastecimento: a.dataAbastecimento,
    criado_em: a.criadoEm,
  };
}

function mapManutencaoFromDb(row: any): FrotaManutencao {
  return {
    id: row.id,
    empresaId: row.empresa_id || 'emp1',
    veiculoId: row.veiculo_id,
    veiculoPlaca: row.veiculo_placa || '',
    tipo: row.tipo === 'CORRETIVA' ? 'CORRETIVA' : 'PREVENTIVA',
    descricao: row.descricao || '',
    oficina: row.oficina || undefined,
    valorTotal: Number(row.valor_total || 0),
    kmOdometro: Number(row.km_odometro || 0),
    proximoKmRevisao: row.proximo_km_revisao != null ? Number(row.proximo_km_revisao) : undefined,
    status:
      row.status === 'AGENDADA' || row.status === 'EM_ANDAMENTO' ? row.status : 'CONCLUIDA',
    contaPagarId: row.conta_pagar_id || undefined,
    dataManutencao: row.data_manutencao || row.criado_em || new Date().toISOString(),
    criadoEm: row.criado_em || new Date().toISOString(),
  };
}

function mapManutencaoToDb(m: FrotaManutencao) {
  return {
    id: m.id,
    empresa_id: m.empresaId,
    veiculo_id: m.veiculoId,
    veiculo_placa: m.veiculoPlaca,
    tipo: m.tipo,
    descricao: m.descricao,
    oficina: m.oficina || null,
    valor_total: m.valorTotal,
    km_odometro: m.kmOdometro,
    proximo_km_revisao: m.proximoKmRevisao ?? null,
    status: m.status,
    conta_pagar_id: m.contaPagarId || null,
    data_manutencao: m.dataManutencao,
    criado_em: m.criadoEm,
  };
}

function mapContaPagarToDb(c: ContaPagar) {
  return {
    id: c.id,
    empresa_id: c.empresaId,
    descricao: c.descricao,
    categoria: c.categoria,
    fornecedor_nome: c.fornecedorNome || null,
    valor: c.valor,
    data_vencimento: c.dataVencimento,
    data_pagamento: c.dataPagamento || null,
    forma_pagamento: c.formaPagamento || null,
    status: c.status,
    compra_id: c.compraId || null,
    veiculo_id: c.veiculoId || null,
    recorrente: Boolean(c.recorrente),
    observacoes: c.observacoes || null,
    criado_por_nome: c.criadoPorNome || null,
    criado_em: c.criadoEm,
  };
}

function mascararNomeCliente(nome?: string): string {
  const limpo = String(nome || '').trim();
  if (!limpo) return 'Cliente';
  const partes = limpo.split(/\s+/).filter(Boolean);
  if (partes.length === 1) return partes[0];
  return `${partes[0]} ${partes[partes.length - 1][0]}.`;
}

function mascararEnderecoCliente(pedido: Pedido): string {
  const rua = String(pedido.cliente?.endereco || '').trim();
  const bairro = String(pedido.cliente?.bairroNome || '').trim();
  const cidade = String(pedido.cliente?.cidade || '').trim();
  const trechoRua = rua ? `${rua}, nº ***` : 'Endereço protegido';
  const trechoBairro = bairro ? ` - ${bairro}` : '';
  const trechoCidade = cidade ? ` (${cidade})` : '';
  return `${trechoRua}${trechoBairro}${trechoCidade}`;
}

export function registerLogisticaFrotaRoutes(app: Express, ctx: ServerRouteContext) {
  // ===========================================================================
  // 1. ROTEIRIZAÇÃO NEAREST-NEIGHBOR (POST /api/despacho/roteirizar)
  // ===========================================================================
  app.post(
    '/api/despacho/roteirizar',
    ctx.requireModule('delivery_rotas'),
    ctx.requirePermission('despacharPedidos'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();
      const { pedidosIds, entregadorId, statusAlvo, origemLat, origemLng } = req.body || {};

      let candidatos = state.pedidos.filter((p) => {
        if (!ctx.belongsToTenant(p.empresaId, empId)) return false;
        if (Array.isArray(pedidosIds) && pedidosIds.length > 0) {
          return pedidosIds.includes(p.id) && (p.status === 'PENDENTE' || p.status === 'EM_ROTA');
        }
        if (entregadorId) {
          return p.entregadorId === entregadorId && p.status === 'EM_ROTA';
        }
        const alvo = statusAlvo === 'EM_ROTA' ? 'EM_ROTA' : 'PENDENTE';
        return p.status === alvo;
      });

      if (candidatos.length === 0) {
        return res.json({
          sucesso: true,
          pedidosOrdenados: [],
          distanciaTotalKm: 0,
          tempoTotalEstimadoMin: 0,
        });
      }

      // Determina ponto de partida: coordenadas informadas, posição atual do entregador, base da empresa, ou ponto mais denso (medoide)
      let curLat: number | null = isValidCoord(Number(origemLat), Number(origemLng))
        ? Number(origemLat)
        : null;
      let curLng: number | null = isValidCoord(Number(origemLat), Number(origemLng))
        ? Number(origemLng)
        : null;

      if ((curLat === null || curLng === null) && entregadorId) {
        const ent = state.entregadores.find(
          (e) => e.id === entregadorId && ctx.belongsToTenant(e.empresaId, empId)
        );
        if (ent && isValidCoord(ent.latAtual, ent.lngAtual)) {
          curLat = ent.latAtual!;
          curLng = ent.lngAtual!;
        }
      }

      const comCoords = candidatos.filter((p) => isValidCoord(p.cliente?.lat, p.cliente?.lng));
      const semCoords = candidatos.filter((p) => !isValidCoord(p.cliente?.lat, p.cliente?.lng));

      if (curLat === null || curLng === null) {
        if (comCoords.length >= 2) {
          // Escolhe o medoide (pedido mais próximo do grupo/cluster) para não começar por um outlier distante
          let bestMedoid = comCoords[0];
          let bestSum = Infinity;
          for (const c of comCoords) {
            const dists = comCoords
              .filter((o) => o.id !== c.id)
              .map((o) => haversineKm(c.cliente.lat, c.cliente.lng, o.cliente.lat, o.cliente.lng))
              .sort((a, b) => a - b);
            const sumNearest = dists.slice(0, Math.min(2, dists.length)).reduce((s, v) => s + v, 0);
            if (sumNearest < bestSum) {
              bestSum = sumNearest;
              bestMedoid = c;
            }
          }
          curLat = bestMedoid.cliente.lat;
          curLng = bestMedoid.cliente.lng;
        } else if (comCoords.length === 1) {
          curLat = comCoords[0].cliente.lat;
          curLng = comCoords[0].cliente.lng;
        } else {
          curLat = -23.55052;
          curLng = -46.633308;
        }
      }

      const restantes = [...comCoords];
      const ordenados: Array<{ pedido: Pedido; distTrechoKm: number }> = [];
      let distanciaTotalKm = 0;

      while (restantes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < restantes.length; i++) {
          const p = restantes[i];
          const d = haversineKm(curLat, curLng, p.cliente.lat, p.cliente.lng);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        const escolhido = restantes.splice(bestIdx, 1)[0];
        distanciaTotalKm += bestDist;
        ordenados.push({ pedido: escolhido, distTrechoKm: bestDist });
        curLat = escolhido.cliente.lat;
        curLng = escolhido.cliente.lng;
      }

      // Pedidos sem coordenadas vão ao final ordenados por bairro
      semCoords
        .sort((a, b) => (a.cliente?.bairroNome || '').localeCompare(b.cliente?.bairroNome || ''))
        .forEach((p) => {
          ordenados.push({ pedido: p, distTrechoKm: 2.0 });
          distanciaTotalKm += 2.0;
        });

      let tempoAcumuladoMin = 0;
      const supabase = ctx.getSupabase();
      const sbPromises: Promise<any>[] = [];

      const resumo = ordenados.map((item, idx) => {
        const minTrecho = Math.max(6, Math.round((item.distTrechoKm / 28) * 60) + 5);
        tempoAcumuladoMin += minTrecho;
        item.pedido.ordemRota = idx + 1;
        item.pedido.previsaoMinutos = tempoAcumuladoMin;
        item.pedido.versao = (item.pedido.versao || 1) + 1;

        if (supabase) {
          sbPromises.push(
            Promise.resolve(
              supabase
                .from('pedidos')
                .update({
                  ordem_rota: item.pedido.ordemRota,
                  previsao_minutos: item.pedido.previsaoMinutos,
                  versao: item.pedido.versao,
                })
                .eq('id', item.pedido.id)
            )
          );
        }

        return {
          id: item.pedido.id,
          codigo: item.pedido.codigo,
          ordemRota: item.pedido.ordemRota,
          etaMinutos: tempoAcumuladoMin,
          distanciaTrechoKm: Number(item.distTrechoKm.toFixed(2)),
          bairro: item.pedido.cliente?.bairroNome || '',
          clienteNome: item.pedido.cliente?.nome || '',
        };
      });

      if (sbPromises.length > 0) {
        await Promise.allSettled(sbPromises);
      }

      // Detecta outliers distantes (> 10 km de qualquer outro ponto com coordenada)
      const pedidosDistantes: Array<{ id: string; codigo: string; distanciaKm: number; bairro: string }> = [];
      if (comCoords.length >= 2) {
        for (const p of comCoords) {
          let menorDistOutro = Infinity;
          for (const outro of comCoords) {
            if (outro.id === p.id) continue;
            const d = haversineKm(p.cliente.lat, p.cliente.lng, outro.cliente.lat, outro.cliente.lng);
            if (d < menorDistOutro) menorDistOutro = d;
          }
          if (menorDistOutro > 10) {
            pedidosDistantes.push({
              id: p.id,
              codigo: p.codigo,
              distanciaKm: Number(menorDistOutro.toFixed(1)),
              bairro: p.cliente?.bairroNome || '',
            });
          }
        }
      }

      res.json({
        sucesso: true,
        pedidosOrdenados: resumo,
        pedidosDistantes,
        distanciaTotalKm: Number(distanciaTotalKm.toFixed(2)),
        tempoTotalEstimadoMin: tempoAcumuladoMin,
      });
    }
  );

  // ===========================================================================
  // 2. ETAPA DA ROTA DO ENTREGADOR (POST /api/entregador/pedidos/:id/etapa)
  // ===========================================================================
  app.post(
    '/api/entregador/pedidos/:id/etapa',
    ctx.requireModule('app_entregador_gps'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const { id } = req.params;
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();
      const { etapa, entregadorId, motivo, notificarCliente } = req.body || {};

      const pedido = state.pedidos.find((p) => p.id === id);
      if (!pedido) {
        return res.status(404).json({ error: 'Pedido não encontrado.' });
      }
      if (!ctx.belongsToTenant(pedido.empresaId, empId)) {
        return res.status(403).json({ error: 'Acesso negado: pedido de outra empresa.' });
      }
      const entregador = state.entregadores.find(
        (e) =>
          e.id === (entregadorId || pedido.entregadorId) &&
          ctx.belongsToTenant(e.empresaId, pedido.empresaId || empId)
      );
      const agoraIso = new Date().toISOString();
      const empresa = state.empresas.find(
        (e) => e.id === (pedido.empresaId || empId || 'emp1')
      );
      const supabase = ctx.getSupabase();

      const acao = String(etapa || '').toUpperCase();

      if (acao === 'NO_CLIENTE' && pedido.status !== 'EM_ROTA') {
        return res.status(400).json({
          error: `Ação permitida apenas para pedidos EM_ROTA (status atual: ${pedido.status}).`,
        });
      }
      if (
        (acao === 'ACEITAR' || acao === 'EM_DESLOCAMENTO' || acao === 'RECUSAR') &&
        pedido.status !== 'EM_ROTA' &&
        pedido.status !== 'PENDENTE'
      ) {
        return res.status(400).json({
          error: `Ação não permitida no status atual (${pedido.status}).`,
        });
      }

      if (acao === 'ACEITAR' || acao === 'EM_DESLOCAMENTO') {
        // Bloqueia aceite de pedido com entrega futura fora da janela de antecedência
        const antecedencia = minutosAntecedenciaAgenda(empresa);
        if (!pedidoDentroDaJanela(pedido, Date.now(), antecedencia)) {
          return res.status(400).json({
            error: `Pedido ${pedido.codigo} possui entrega agendada futura. Não é possível aceitar antes da janela de entrega.`,
          });
        }

        const eraPendente = pedido.status === 'PENDENTE';
        pedido.status = 'EM_ROTA';
        pedido.etapaRota = 'EM_DESLOCAMENTO';
        pedido.aceitoEntregadorEm = pedido.aceitoEntregadorEm || agoraIso;
        pedido.despachadoEm = pedido.despachadoEm || agoraIso;
        pedido.versao = (pedido.versao || 1) + 1;

        if (eraPendente) {
          for (const item of pedido.itens) {
            await ctx.registrarMovimentacaoEstoque({
              produtoId: item.produtoId,
              empresaId: pedido.empresaId || empId || 'emp1',
              tipoMovimentacao: 'DESPACHO_ROTA',
              deltaCheio: -Number(item.quantidade || 0),
              deltaVazio: 0,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: entregador?.id || pedido.entregadorId,
              entregadorNome: entregador?.nome || pedido.entregadorNome,
              usuarioResponsavel: entregador?.nome || req.user?.nome || 'Entregador',
              motivo: `Aceite de rota pelo entregador no pedido ${pedido.codigo}`,
            });
          }

          if (entregador) {
            const totalEmRota = state.pedidos.filter(
              (p) =>
                ctx.belongsToTenant(p.empresaId, entregador.empresaId || empId) &&
                p.entregadorId === entregador.id &&
                p.status === 'EM_ROTA'
            ).length;
            entregador.pedidosAtivosCount = totalEmRota;
            entregador.status = 'EM_ROTA';
          }
        }

        if (supabase) {
          await supabase
            .from('pedidos')
            .update({
              status: pedido.status,
              etapa_rota: pedido.etapaRota,
              aceito_entregador_em: pedido.aceitoEntregadorEm,
              despachado_em: pedido.despachadoEm,
              versao: pedido.versao,
            })
            .eq('id', pedido.id);

          if (eraPendente && entregador) {
            await supabase
              .from('entregadores')
              .update({
                status: entregador.status,
                pedidos_ativos_count: entregador.pedidosAtivosCount,
              })
              .eq('id', entregador.id);
          }
        }

        await ctx.registrarEventoPedido({
          empresaId: pedido.empresaId || empId || 'emp1',
          pedidoId: pedido.id,
          tipo: 'ROTA_ACEITA',
          descricao: `Entregador ${entregador?.nome || pedido.entregadorNome || ''} aceitou e colocou o pedido EM_ROTA.`,
          usuarioId: req.user?.id,
          usuarioNome: entregador?.nome || req.user?.nome,
        });

        return res.json({ sucesso: true, pedido });
      }

      if (acao === 'RECUSAR') {
        const motivoTexto =
          String(motivo || '').trim() || 'Entregador recusou a rota atribuída';
        const entAnteriorId = pedido.entregadorId;
        const estavaEmRota = pedido.status === 'EM_ROTA';

        // Reverte estoque cheio apenas se já havia sido baixado (EM_ROTA)
        if (estavaEmRota) {
          for (const item of pedido.itens) {
            await ctx.registrarMovimentacaoEstoque({
              produtoId: item.produtoId,
              empresaId: pedido.empresaId || empId || 'emp1',
              tipoMovimentacao: 'RETORNO_ROTA',
              deltaCheio: Number(item.quantidade || 0),
              deltaVazio: 0,
              pedidoId: pedido.id,
              pedidoCodigo: pedido.codigo,
              entregadorId: entAnteriorId,
              entregadorNome: entregador?.nome || pedido.entregadorNome,
              usuarioResponsavel: entregador?.nome || req.user?.nome || 'Entregador',
              motivo: `Recusa de rota no pedido ${pedido.codigo}: ${motivoTexto}`,
            });
          }
        }

        // Pedido rejeitado vai para DEVOLVIDO_CORRECAO para revisão no PDV antes de voltar a PENDENTE
        pedido.status = 'DEVOLVIDO_CORRECAO';
        pedido.devolvidoParaCorrecao = true;
        pedido.etapaRota = undefined;
        pedido.ordemRota = undefined;
        pedido.entregadorId = undefined;
        pedido.entregadorNome = undefined;
        pedido.despachadoEm = undefined;
        pedido.aceitoEntregadorEm = undefined;
        pedido.chegadaClienteEm = undefined;
        pedido.motivoDevolucao = motivoTexto;
        pedido.versao = (pedido.versao || 1) + 1;

        if (entregador) {
          const restantesEmRota = state.pedidos.filter(
            (p) =>
              ctx.belongsToTenant(p.empresaId, entregador.empresaId || empId) &&
              p.entregadorId === entregador.id &&
              p.status === 'EM_ROTA'
          ).length;
          entregador.pedidosAtivosCount = restantesEmRota;
          if (restantesEmRota === 0 && entregador.status === 'EM_ROTA') {
            entregador.status = 'DISPONIVEL';
          }
        }

        if (supabase) {
          await supabase
            .from('pedidos')
            .update({
              status: 'DEVOLVIDO_CORRECAO',
              devolvido_para_correcao: true,
              etapa_rota: null,
              ordem_rota: null,
              entregador_id: null,
              despachado_em: null,
              aceito_entregador_em: null,
              chegada_cliente_em: null,
              motivo_devolucao: motivoTexto,
              versao: pedido.versao,
            })
            .eq('id', pedido.id);

          if (entregador) {
            await supabase
              .from('entregadores')
              .update({
                status: entregador.status,
                pedidos_ativos_count: entregador.pedidosAtivosCount,
              })
              .eq('id', entregador.id);
          }
        }

        await ctx.registrarEventoPedido({
          empresaId: pedido.empresaId || empId || 'emp1',
          pedidoId: pedido.id,
          tipo: 'ROTA_RECUSADA',
          descricao: `Rota recusada pelo entregador (${motivoTexto}). Enviado para revisão no PDV.`,
          metadata: { motivo: motivoTexto, entregadorId: entAnteriorId },
          usuarioId: req.user?.id,
          usuarioNome: entregador?.nome || req.user?.nome,
        });

        return res.json({ sucesso: true, pedido });
      }

      if (acao === 'NO_CLIENTE') {
        pedido.etapaRota = 'NO_CLIENTE';
        pedido.aceitoEntregadorEm = pedido.aceitoEntregadorEm || agoraIso;
        pedido.chegadaClienteEm = agoraIso;
        pedido.versao = (pedido.versao || 1) + 1;

        if (supabase) {
          await supabase
            .from('pedidos')
            .update({
              etapa_rota: pedido.etapaRota,
              aceito_entregador_em: pedido.aceitoEntregadorEm,
              chegada_cliente_em: pedido.chegadaClienteEm,
              versao: pedido.versao,
            })
            .eq('id', pedido.id);
        }

        await ctx.registrarEventoPedido({
          empresaId: pedido.empresaId || empId || 'emp1',
          pedidoId: pedido.id,
          tipo: 'ENTREGADOR_NO_CLIENTE',
          descricao: `Entregador ${entregador?.nome || pedido.entregadorNome || ''} chegou ao endereço do cliente.`,
          usuarioId: req.user?.id,
          usuarioNome: entregador?.nome || req.user?.nome,
        });

        const nomeFantasia = empresa?.nomeFantasia || 'MoveDelivery';
        const whatsappMensagem = `Olá, *${pedido.cliente?.nome || 'Cliente'}*! 👋\nO entregador da *${nomeFantasia}* acabou de chegar com o seu pedido *${pedido.codigo}* no endereço ${pedido.cliente?.endereco}, ${pedido.cliente?.numero}.`;
        const foneLimpo = (pedido.cliente?.telefone || '').replace(/\D/g, '');
        const foneComDdi = foneLimpo.length <= 11 && foneLimpo.length > 0 ? `55${foneLimpo}` : foneLimpo;
        const whatsappLink = foneComDdi
          ? `https://wa.me/${foneComDdi}?text=${encodeURIComponent(whatsappMensagem)}`
          : undefined;

        if (notificarCliente && empresa?.webhookWhatsappUrl && foneComDdi) {
          try {
            await fetch(empresa.webhookWhatsappUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(empresa.webhookWhatsappToken
                  ? { Authorization: `Bearer ${empresa.webhookWhatsappToken}` }
                  : {}),
              },
              body: JSON.stringify({
                telefone: foneComDdi,
                mensagem: whatsappMensagem,
                pedidoId: pedido.id,
                pedidoCodigo: pedido.codigo,
              }),
            });
          } catch {
            // Melhor esforço; link wa.me ainda é devolvido para o app
          }
        }

        return res.json({
          sucesso: true,
          pedido,
          whatsappMensagem,
          whatsappLink,
        });
      }

      return res.status(400).json({
        error: 'Etapa inválida. Utilize ACEITAR, RECUSAR ou NO_CLIENTE.',
      });
    }
  );

  // ===========================================================================
  // 3. ROMANEIO FÍSICO DE CARGA (GET /api/despacho/romaneio/:entregadorId)
  // ===========================================================================
  app.get(
    '/api/despacho/romaneio/:entregadorId',
    ctx.requireModule('delivery_rotas'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      await Promise.all([ctx.getFreshTurnos(), ctx.getFreshPedidos(), ctx.getFreshEntregadores()]);
      const { entregadorId } = req.params;
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();

      const entregador = state.entregadores.find(
        (e) => e.id === entregadorId && ctx.belongsToTenant(e.empresaId, empId)
      );
      if (!entregador) {
        return res.status(404).json({ error: 'Entregador não encontrado.' });
      }

      const empresaIdEfetiva = entregador.empresaId || empId || 'emp1';
      const empresa = state.empresas.find((e) => e.id === empresaIdEfetiva);
      const temFrota = empresaPossuiModulo(empresa, 'frota_jornadas');
      const turno = state.turnos.find(
        (t) =>
          t.entregadorId === entregador.id &&
          t.status === 'EM_ANDAMENTO' &&
          ctx.belongsToTenant(t.empresaId, empresaIdEfetiva)
      );
      const semTurnoAtivo = Boolean(temFrota && !turno);
      const veiculo = turno?.veiculoId
        ? state.veiculos.find((v) => v.id === turno.veiculoId)
        : !temFrota && entregador.veiculoIdAtual
        ? state.veiculos.find((v) => v.id === entregador.veiculoIdAtual)
        : undefined;

      const pedidosEmRota = state.pedidos
        .filter(
          (p) =>
            ctx.belongsToTenant(p.empresaId, empresaIdEfetiva) &&
            p.entregadorId === entregador.id &&
            (p.status === 'EM_ROTA' || p.status === 'PENDENTE')
        )
        .slice()
        .sort((a, b) => (a.ordemRota ?? 9999) - (b.ordemRota ?? 9999));

      const inicioTurnoMs = turno?.dataHoraAbertura
        ? new Date(turno.dataHoraAbertura).getTime()
        : 0;
      const pedidosEntregues = state.pedidos.filter(
        (p) =>
          ctx.belongsToTenant(p.empresaId, empresaIdEfetiva) &&
          p.entregadorId === entregador.id &&
          p.status === 'ENTREGUE' &&
          (!inicioTurnoMs ||
            new Date(p.entregueEm || p.despachadoEm || p.criadoEm).getTime() >= inicioTurnoMs)
      );

      const mapaProdutos = new Map<
        string,
        {
          produtoId: string;
          nomeProduto: string;
          tipoVasilhame: TipoVasilhame | string;
          quantidadeSaidaTotal: number;
          quantidadeEmRota: number;
          quantidadeEntregue: number;
        }
      >();

      const saidaPorVasilhame: Record<string, number> = { P13: 0, P20L: 0, P45: 0, OUTROS: 0 };
      const retornoPrevistoVazios: Record<string, number> = { P13: 0, P20L: 0, P45: 0, OUTROS: 0 };

      const acumularItem = (item: Pedido['itens'][number], emRota: boolean) => {
        const prodCatalogo = state.produtos.find((p) => p.id === item.produtoId);
        const atual = mapaProdutos.get(item.produtoId) || {
          produtoId: item.produtoId,
          nomeProduto: rotuloComCodigo(item.codigoProduto || prodCatalogo?.codigo, item.nomeProduto),
          tipoVasilhame: item.tipoVasilhame || 'NENHUM',
          quantidadeSaidaTotal: 0,
          quantidadeEmRota: 0,
          quantidadeEntregue: 0,
        };
        const qtd = Number(item.quantidade || 0);
        atual.quantidadeSaidaTotal += qtd;
        if (emRota) atual.quantidadeEmRota += qtd;
        else atual.quantidadeEntregue += qtd;
        mapaProdutos.set(item.produtoId, atual);

        const chaveV =
          item.tipoVasilhame === 'P13' ||
          item.tipoVasilhame === 'P20L' ||
          item.tipoVasilhame === 'P45'
            ? item.tipoVasilhame
            : 'OUTROS';
        saidaPorVasilhame[chaveV] += qtd;

        if (emRota && item.tipoVenda === 'RECARGA' && item.tipoVasilhame !== 'NENHUM') {
          retornoPrevistoVazios[chaveV] += Number(
            item.vasilhamesRecolhidosEsperados ?? qtd
          );
        }
      };

      pedidosEmRota.forEach((p) => p.itens.forEach((it) => acumularItem(it, true)));
      // Pedidos já entregues não entram na lista de produtos a carregar do romaneio

      const porFormaPagamento: Record<string, number> = {
        DINHEIRO: 0,
        PIX: 0,
        CARTAO_DEBITO: 0,
        CARTAO_CREDITO: 0,
        A_PRAZO_FIADO: 0,
        VALE_PRE_PAGO: 0,
      };

      const somarPagamentos = (p: Pedido, realizado: boolean) => {
        const lista = realizado ? p.pagamentosRealizados : p.pagamentosPrevistos;
        if (lista && lista.length > 0) {
          lista.forEach((pg) => {
            porFormaPagamento[pg.forma] =
              (porFormaPagamento[pg.forma] || 0) + Number(pg.valor || 0);
          });
        } else {
          const forma =
            (realizado ? p.formaPagamentoRealizada : undefined) ||
            p.formaPagamentoPrevista ||
            'DINHEIRO';
          const valor = Number((realizado ? p.valorRecebido : undefined) ?? p.total ?? 0);
          porFormaPagamento[forma] = (porFormaPagamento[forma] || 0) + valor;
        }
      };

      pedidosEmRota.forEach((p) => somarPagamentos(p, false));
      pedidosEntregues.forEach((p) => somarPagamentos(p, true));

      const trocoInicial = Number(
        turno?.trocoInicial ?? (!temFrota ? entregador.trocoInicialAtual : 0) ?? 0
      );
      const totalPedidosEmRota = pedidosEmRota.reduce((acc, p) => acc + Number(p.total || 0), 0);
      const totalPedidosEntregues = pedidosEntregues.reduce((acc, p) => acc + Number(p.total || 0), 0);
      const veiculoExibicao = turno
        ? `${turno.veiculoModelo}${turno.veiculoPlaca ? ` (${turno.veiculoPlaca})` : ''}`
        : temFrota
        ? 'Sem turno ativo'
        : entregador.veiculo;
      const placaExibicao = turno ? turno.veiculoPlaca || '' : temFrota ? '' : entregador.placa;

      res.json({
        geradoEm: new Date().toISOString(),
        empresa: empresa
          ? { id: empresa.id, nomeFantasia: empresa.nomeFantasia, cidade: empresa.cidade }
          : null,
        semTurnoAtivo,
        entregador: {
          id: entregador.id,
          nome: entregador.nome,
          telefone: entregador.telefone,
          veiculo: veiculoExibicao,
          placa: placaExibicao,
        },
        veiculo: veiculo || null,
        turno: turno || null,
        saidaPorProduto: Array.from(mapaProdutos.values()),
        saidaPorVasilhame,
        retornoPrevistoVazios,
        retornoPrevistoValores: {
          trocoInicial,
          porFormaPagamento,
          totalPedidosEmRota: Number(totalPedidosEmRota.toFixed(2)),
          totalPedidosEntregues: Number(totalPedidosEntregues.toFixed(2)),
          totalDinheiroEsperadoComTroco: Number(
            (trocoInicial + (porFormaPagamento.DINHEIRO || 0)).toFixed(2)
          ),
        },
        pedidosEmRota,
        pedidosEntregues,
      });
    }
  );

  // ===========================================================================
  // 4. FROTA: ABASTECIMENTOS (GET/POST /api/frota/abastecimentos)
  // ===========================================================================
  app.get(
    '/api/frota/abastecimentos',
    ctx.requireModule('frota_jornadas'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const { veiculoId } = req.query;
      const state = ctx.getState();
      const supabase = ctx.getSupabase();

      if (supabase) {
        try {
          const { data, error } = await supabase
            .from('frota_abastecimentos')
            .select('*')
            .order('data_abastecimento', { ascending: false });
          if (!error && Array.isArray(data)) {
            state.frotaAbastecimentos.splice(
              0,
              state.frotaAbastecimentos.length,
              ...data.map(mapAbastecimentoFromDb)
            );
          }
        } catch {
          // Mantém estado em memória
        }
      }

      const lista = state.frotaAbastecimentos
        .filter(
          (a) =>
            ctx.belongsToTenant(a.empresaId, empId) &&
            (!veiculoId || a.veiculoId === String(veiculoId))
        )
        .slice()
        .sort(
          (a, b) =>
            new Date(b.dataAbastecimento).getTime() - new Date(a.dataAbastecimento).getTime()
        );

      res.json(lista);
    }
  );

  app.post(
    '/api/frota/abastecimentos',
    ctx.requireModule('frota_jornadas'),
    ctx.requirePermission('acessarCadastros', 'realizarAcertoCaixa'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();
      const body = req.body || {};

      const veiculo = state.veiculos.find(
        (v) => v.id === body.veiculoId && ctx.belongsToTenant(v.empresaId, empId)
      );
      if (!veiculo) {
        return res.status(404).json({ error: 'Veículo não encontrado para esta empresa.' });
      }

      const litros = Number(body.litros || 0);
      const valorTotal = Number(body.valorTotal || 0);
      const kmOdometro = Number(body.kmOdometro || 0);
      if (!(litros > 0) || !(valorTotal >= 0) || !(kmOdometro > 0)) {
        return res
          .status(400)
          .json({ error: 'Informe litros (> 0), valorTotal e kmOdometro (> 0).' });
      }

      const empresaIdEfetiva = veiculo.empresaId || empId || 'emp1';
      const entregador = body.entregadorId
        ? state.entregadores.find(
            (e) =>
              e.id === body.entregadorId &&
              ctx.belongsToTenant(e.empresaId, empresaIdEfetiva)
          )
        : undefined;

      // Calcula consumo km/L baseado no último abastecimento do veículo com odômetro menor
      const anteriores = state.frotaAbastecimentos
        .filter(
          (a) =>
            a.veiculoId === veiculo.id &&
            ctx.belongsToTenant(a.empresaId, empresaIdEfetiva) &&
            a.kmOdometro < kmOdometro
        )
        .sort((a, b) => b.kmOdometro - a.kmOdometro);

      let consumoKml: number | undefined;
      if (anteriores.length > 0 && litros > 0) {
        const deltaKm = kmOdometro - anteriores[0].kmOdometro;
        if (deltaKm > 0) {
          consumoKml = Number((deltaKm / litros).toFixed(2));
        }
      }

      const agoraIso = new Date().toISOString();
      const dataAbastecimento = body.dataAbastecimento
        ? new Date(body.dataAbastecimento).toISOString()
        : agoraIso;

      let contaPagarId: string | undefined;
      const supabase = ctx.getSupabase();

      if (body.gerarContaPagar && valorTotal > 0) {
        const novaConta: ContaPagar = {
          id: `cp_frota_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresaId: empresaIdEfetiva,
          descricao: `Abastecimento ${veiculo.modelo} (${veiculo.placa}) - ${litros.toFixed(2)}L`,
          categoria: 'FROTA',
          fornecedorNome: body.posto ? String(body.posto).trim() : 'Posto de Combustível',
          valor: valorTotal,
          dataVencimento: (body.dataVencimento || dataAbastecimento).slice(0, 10),
          dataPagamento: body.pagoNaHora ? dataAbastecimento.slice(0, 10) : undefined,
          formaPagamento: body.formaPagamento || 'DINHEIRO',
          status: body.pagoNaHora ? 'PAGA' : 'PENDENTE',
          veiculoId: veiculo.id,
          observacoes: body.observacoes || `Odômetro: ${kmOdometro} km`,
          criadoPorNome: req.user?.nome || 'Sistema',
          criadoEm: agoraIso,
        };
        state.contasPagar.push(novaConta);
        contaPagarId = novaConta.id;
        if (supabase) {
          try {
            await supabase.from('contas_pagar').upsert(mapContaPagarToDb(novaConta));
          } catch {
            // Melhor esforço
          }
        }
      }

      const novoAbastecimento: FrotaAbastecimento = {
        id: `abast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: empresaIdEfetiva,
        veiculoId: veiculo.id,
        veiculoPlaca: veiculo.placa,
        entregadorId: entregador?.id,
        entregadorNome: entregador?.nome || body.entregadorNome || undefined,
        litros,
        valorTotal,
        kmOdometro,
        consumoKml,
        posto: body.posto ? String(body.posto).trim() : undefined,
        contaPagarId,
        dataAbastecimento,
        criadoEm: agoraIso,
      };

      state.frotaAbastecimentos.unshift(novoAbastecimento);

      if (kmOdometro > (veiculo.kmAtual || 0)) {
        veiculo.kmAtual = kmOdometro;
      }

      if (supabase) {
        try {
          await supabase
            .from('frota_abastecimentos')
            .upsert(mapAbastecimentoToDb(novoAbastecimento));
          await supabase
            .from('veiculos')
            .update({ km_atual: veiculo.kmAtual })
            .eq('id', veiculo.id);
        } catch {
          // Melhor esforço
        }
      }

      res.status(201).json(novoAbastecimento);
    }
  );

  // ===========================================================================
  // 5. FROTA: MANUTENÇÕES (GET/POST/PUT /api/frota/manutencoes)
  // ===========================================================================
  app.get(
    '/api/frota/manutencoes',
    ctx.requireModule('frota_jornadas'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const { veiculoId } = req.query;
      const state = ctx.getState();
      const supabase = ctx.getSupabase();

      if (supabase) {
        try {
          const { data, error } = await supabase
            .from('frota_manutencoes')
            .select('*')
            .order('data_manutencao', { ascending: false });
          if (!error && Array.isArray(data)) {
            state.frotaManutencoes.splice(
              0,
              state.frotaManutencoes.length,
              ...data.map(mapManutencaoFromDb)
            );
          }
        } catch {
          // Mantém estado em memória
        }
      }

      const lista = state.frotaManutencoes
        .filter(
          (m) =>
            ctx.belongsToTenant(m.empresaId, empId) &&
            (!veiculoId || m.veiculoId === String(veiculoId))
        )
        .slice()
        .sort(
          (a, b) => new Date(b.dataManutencao).getTime() - new Date(a.dataManutencao).getTime()
        );

      res.json(lista);
    }
  );

  app.post(
    '/api/frota/manutencoes',
    ctx.requireModule('frota_jornadas'),
    ctx.requirePermission('acessarCadastros', 'realizarAcertoCaixa'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();
      const body = req.body || {};

      const veiculo = state.veiculos.find(
        (v) => v.id === body.veiculoId && ctx.belongsToTenant(v.empresaId, empId)
      );
      if (!veiculo) {
        return res.status(404).json({ error: 'Veículo não encontrado para esta empresa.' });
      }
      if (!String(body.descricao || '').trim()) {
        return res.status(400).json({ error: 'Descrição da manutenção é obrigatória.' });
      }

      const empresaIdEfetiva = veiculo.empresaId || empId || 'emp1';
      const agoraIso = new Date().toISOString();
      const dataManutencao = body.dataManutencao
        ? new Date(body.dataManutencao).toISOString()
        : agoraIso;
      const kmOdometro = Number(body.kmOdometro ?? veiculo.kmAtual ?? 0);
      const valorTotal = Number(body.valorTotal || 0);
      const status: FrotaManutencao['status'] =
        body.status === 'AGENDADA' || body.status === 'EM_ANDAMENTO'
          ? body.status
          : 'CONCLUIDA';

      let contaPagarId: string | undefined;
      const supabase = ctx.getSupabase();

      if (body.gerarContaPagar && valorTotal > 0) {
        const novaConta: ContaPagar = {
          id: `cp_manut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresaId: empresaIdEfetiva,
          descricao: `Manutenção ${veiculo.modelo} (${veiculo.placa}): ${String(body.descricao).trim()}`,
          categoria: 'FROTA',
          fornecedorNome: body.oficina ? String(body.oficina).trim() : 'Oficina Mecânica',
          valor: valorTotal,
          dataVencimento: (body.dataVencimento || dataManutencao).slice(0, 10),
          dataPagamento: body.pagoNaHora ? dataManutencao.slice(0, 10) : undefined,
          formaPagamento: body.formaPagamento || 'PIX',
          status: body.pagoNaHora ? 'PAGA' : 'PENDENTE',
          veiculoId: veiculo.id,
          observacoes: `Tipo: ${body.tipo || 'PREVENTIVA'} • Odômetro: ${kmOdometro} km`,
          criadoPorNome: req.user?.nome || 'Sistema',
          criadoEm: agoraIso,
        };
        state.contasPagar.push(novaConta);
        contaPagarId = novaConta.id;
        if (supabase) {
          try {
            await supabase.from('contas_pagar').upsert(mapContaPagarToDb(novaConta));
          } catch {
            // Melhor esforço
          }
        }
      }

      const novaManutencao: FrotaManutencao = {
        id: `manut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: empresaIdEfetiva,
        veiculoId: veiculo.id,
        veiculoPlaca: veiculo.placa,
        tipo: body.tipo === 'CORRETIVA' ? 'CORRETIVA' : 'PREVENTIVA',
        descricao: String(body.descricao).trim(),
        oficina: body.oficina ? String(body.oficina).trim() : undefined,
        valorTotal,
        kmOdometro,
        proximoKmRevisao: body.proximoKmRevisao ? Number(body.proximoKmRevisao) : undefined,
        status,
        contaPagarId,
        dataManutencao,
        criadoEm: agoraIso,
      };

      state.frotaManutencoes.unshift(novaManutencao);

      if (kmOdometro > (veiculo.kmAtual || 0)) {
        veiculo.kmAtual = kmOdometro;
      }
      if (status === 'CONCLUIDA') {
        veiculo.kmUltimaRevisao = Math.max(veiculo.kmUltimaRevisao || 0, kmOdometro);
        if (veiculo.status === 'MANUTENCAO') {
          veiculo.status = 'DISPONIVEL';
        }
      } else if (status === 'EM_ANDAMENTO' && veiculo.status !== 'EM_USO') {
        veiculo.status = 'MANUTENCAO';
      }

      if (supabase) {
        try {
          await supabase
            .from('frota_manutencoes')
            .upsert(mapManutencaoToDb(novaManutencao));
          await supabase
            .from('veiculos')
            .update({
              km_atual: veiculo.kmAtual,
              km_ultima_revisao: veiculo.kmUltimaRevisao ?? null,
              status: veiculo.status,
            })
            .eq('id', veiculo.id);
        } catch {
          // Melhor esforço
        }
      }

      res.status(201).json(novaManutencao);
    }
  );

  app.put(
    '/api/frota/manutencoes/:id',
    ctx.requireModule('frota_jornadas'),
    ctx.requirePermission('acessarCadastros', 'realizarAcertoCaixa'),
    async (req: any, res) => {
      await ctx.ensureInitialSync();
      const { id } = req.params;
      const empId = ctx.getTargetEmpresaId(req);
      const state = ctx.getState();
      const body = req.body || {};

      const manutencao = state.frotaManutencoes.find((m) => m.id === id);
      if (!manutencao) {
        return res.status(404).json({ error: 'Manutenção não encontrada.' });
      }
      if (!ctx.belongsToTenant(manutencao.empresaId, empId)) {
        return res.status(403).json({ error: 'Acesso negado: manutenção de outra empresa.' });
      }

      if (body.tipo !== undefined) {
        manutencao.tipo = body.tipo === 'CORRETIVA' ? 'CORRETIVA' : 'PREVENTIVA';
      }
      if (body.descricao !== undefined) manutencao.descricao = String(body.descricao).trim();
      if (body.oficina !== undefined) manutencao.oficina = String(body.oficina).trim() || undefined;
      if (body.valorTotal !== undefined) manutencao.valorTotal = Number(body.valorTotal || 0);
      if (body.kmOdometro !== undefined) manutencao.kmOdometro = Number(body.kmOdometro || 0);
      if (body.proximoKmRevisao !== undefined) {
        manutencao.proximoKmRevisao = body.proximoKmRevisao
          ? Number(body.proximoKmRevisao)
          : undefined;
      }
      if (body.status !== undefined) {
        manutencao.status =
          body.status === 'AGENDADA' || body.status === 'EM_ANDAMENTO'
            ? body.status
            : 'CONCLUIDA';
      }
      if (body.dataManutencao !== undefined) {
        manutencao.dataManutencao = new Date(body.dataManutencao).toISOString();
      }

      const supabase = ctx.getSupabase();

      if (body.gerarContaPagar && !manutencao.contaPagarId && manutencao.valorTotal > 0) {
        const agoraIso = new Date().toISOString();
        const novaConta: ContaPagar = {
          id: `cp_manut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          empresaId: manutencao.empresaId,
          descricao: `Manutenção ${manutencao.veiculoPlaca}: ${manutencao.descricao}`,
          categoria: 'FROTA',
          fornecedorNome: manutencao.oficina || 'Oficina Mecânica',
          valor: manutencao.valorTotal,
          dataVencimento: (body.dataVencimento || manutencao.dataManutencao).slice(0, 10),
          formaPagamento: body.formaPagamento || 'PIX',
          status: body.pagoNaHora ? 'PAGA' : 'PENDENTE',
          dataPagamento: body.pagoNaHora ? agoraIso.slice(0, 10) : undefined,
          veiculoId: manutencao.veiculoId,
          criadoPorNome: req.user?.nome || 'Sistema',
          criadoEm: agoraIso,
        };
        state.contasPagar.push(novaConta);
        manutencao.contaPagarId = novaConta.id;
        if (supabase) {
          try {
            await supabase.from('contas_pagar').upsert(mapContaPagarToDb(novaConta));
          } catch {
            // Melhor esforço
          }
        }
      }

      const veiculo = state.veiculos.find((v) => v.id === manutencao.veiculoId);
      if (veiculo) {
        if (manutencao.kmOdometro > (veiculo.kmAtual || 0)) {
          veiculo.kmAtual = manutencao.kmOdometro;
        }
        if (manutencao.status === 'CONCLUIDA') {
          veiculo.kmUltimaRevisao = Math.max(
            veiculo.kmUltimaRevisao || 0,
            manutencao.kmOdometro
          );
          if (veiculo.status === 'MANUTENCAO') {
            veiculo.status = 'DISPONIVEL';
          }
        } else if (manutencao.status === 'EM_ANDAMENTO' && veiculo.status !== 'EM_USO') {
          veiculo.status = 'MANUTENCAO';
        }
      }

      if (supabase) {
        try {
          await supabase
            .from('frota_manutencoes')
            .update(mapManutencaoToDb(manutencao))
            .eq('id', manutencao.id);
          if (veiculo) {
            await supabase
              .from('veiculos')
              .update({
                km_atual: veiculo.kmAtual,
                km_ultima_revisao: veiculo.kmUltimaRevisao ?? null,
                status: veiculo.status,
              })
              .eq('id', veiculo.id);
          }
        } catch {
          // Melhor esforço
        }
      }

      res.json(manutencao);
    }
  );

  // ===========================================================================
  // 6. RASTREIO PÚBLICO AO VIVO (GET /api/public/rastreio/:token) - SEM JWT
  // ===========================================================================
  app.get('/api/public/rastreio/:token', async (req, res) => {
    await ctx.ensureInitialSync();
    const { token } = req.params;
    const state = ctx.getState();

    const pedido = state.pedidos.find(
      (p) => p.rastreioToken && p.rastreioToken === token
    );

    if (!pedido) {
      return res
        .status(404)
        .json({ error: 'Link de rastreamento não encontrado ou expirado.' });
    }

    const empresa = state.empresas.find(
      (e) => e.id === (pedido.empresaId || 'emp1')
    );
    const entregador =
      pedido.status === 'EM_ROTA' && pedido.entregadorId
        ? state.entregadores.find((e) => e.id === pedido.entregadorId)
        : undefined;

    const entregadorPosicao =
      pedido.status === 'EM_ROTA' &&
      entregador &&
      isValidCoord(entregador.latAtual, entregador.lngAtual)
        ? {
            lat: entregador.latAtual!,
            lng: entregador.lngAtual!,
            ultimaAtualizacaoGps: entregador.ultimaAtualizacaoGps || null,
          }
        : null;

    const destinoCoords =
      pedido.status === 'EM_ROTA' &&
      isValidCoord(pedido.cliente?.lat, pedido.cliente?.lng)
        ? {
            lat: Number(pedido.cliente.lat.toFixed(4)),
            lng: Number(pedido.cliente.lng.toFixed(4)),
          }
        : null;

    res.json({
      codigo: pedido.codigo,
      status: pedido.status,
      etapaRota: pedido.etapaRota || (pedido.status === 'EM_ROTA' ? 'AGUARDANDO_ACEITE' : undefined),
      ordemRota: pedido.ordemRota ?? null,
      previsaoMinutos: pedido.previsaoMinutos ?? null,
      tipoEntrega: pedido.tipoEntrega || 'IMEDIATA',
      dataHoraEntregaAgendada: pedido.dataHoraEntregaAgendada || null,
      criadoEm: pedido.criadoEm,
      despachadoEm: pedido.despachadoEm || null,
      aceitoEntregadorEm: pedido.aceitoEntregadorEm || null,
      chegadaClienteEm: pedido.chegadaClienteEm || null,
      entregueEm: pedido.entregueEm || null,
      concluidoEm: pedido.concluidoEm || null,
      clienteNome: mascararNomeCliente(pedido.cliente?.nome),
      enderecoMascarado: mascararEnderecoCliente(pedido),
      itens: pedido.itens.map((it) => ({
        nomeProduto: rotuloComCodigo(
          it.codigoProduto || state.produtos.find((p) => p.id === it.produtoId)?.codigo,
          it.nomeProduto
        ),
        quantidade: it.quantidade,
        tipoVenda: it.tipoVenda,
      })),
      total: pedido.total,
      formaPagamentoPrevista: pedido.formaPagamentoPrevista,
      pixStatus: pedido.pixStatus || null,
      pixCopiaCola:
        (pedido.pixStatus === 'PENDENTE' || pedido.pixStatus === 'AGUARDANDO') && pedido.status !== 'CANCELADO'
          ? pedido.pixCopiaCola || null
          : null,
      entregador:
        pedido.status === 'EM_ROTA' && (entregador || pedido.entregadorNome)
          ? {
              nome: (entregador?.nome || pedido.entregadorNome || 'Entregador').split(' ')[0],
              veiculo: entregador?.veiculo || '',
              posicao: entregadorPosicao,
            }
          : null,
      destinoCoords,
      empresa: {
        nomeFantasia: empresa?.nomeFantasia || 'MoveDelivery',
        cidade: empresa?.cidade || '',
        estado: empresa?.estado || '',
        telefone: empresa?.telefone || '',
      },
    });
  });

  // ===========================================================================
  // 7. ETAPAS INTERMEDIÁRIAS E REORDENAÇÃO DE ROTA PELO ENTREGADOR
  // ===========================================================================
  app.post('/api/entregador/etapa-rota', ctx.requireModule('delivery_rotas'), async (req: any, res: Response) => {
    await ctx.ensureInitialSync();
    const { pedidoId, etapaRota } = req.body || {};
    const empId = ctx.getTargetEmpresaId(req);
    const state = ctx.getState();
    const pedido = state.pedidos.find((p) => p.id === pedidoId);
    if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado.' });
    if (empId && pedido.empresaId && pedido.empresaId !== empId) {
      return res.status(403).json({ error: 'Acesso negado.' });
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
      const supabase = ctx.getSupabase();
      if (supabase) {
        await supabase
          .from('pedidos')
          .update({
            etapa_rota: pedido.etapaRota,
            aceito_entregador_em: pedido.aceitoEntregadorEm || null,
            chegada_cliente_em: pedido.chegadaClienteEm || null,
            versao: pedido.versao,
          })
          .eq('id', pedido.id);
      }
    } catch {}

    await ctx.registrarEventoPedido({
      empresaId: pedido.empresaId || empId || 'emp1',
      pedidoId: pedido.id,
      tipo: etapaValida === 'NO_LOCAL' ? 'CHEGADA_NO_LOCAL' : 'A_CAMINHO',
      descricao: etapaValida === 'NO_LOCAL' ? 'Entregador informou chegada no local.' : 'Entregador iniciou deslocamento.',
      usuarioId: req.user?.id,
      usuarioNome: req.user?.nome,
    });

    res.json({ sucesso: true, pedido });
  });

  app.put('/api/entregador/reordenar-rota', ctx.requireModule('delivery_rotas'), async (req: any, res: Response) => {
    await ctx.ensureInitialSync();
    const { entregadorId, ordemIds } = req.body || {};
    const empId = ctx.getTargetEmpresaId(req);
    if (!entregadorId || !Array.isArray(ordemIds)) {
      return res.status(400).json({ error: 'entregadorId e ordemIds são obrigatórios.' });
    }
    const state = ctx.getState();
    const supabase = ctx.getSupabase();
    for (let idx = 0; idx < ordemIds.length; idx += 1) {
      const p = state.pedidos.find(
        (item) =>
          item.id === ordemIds[idx] &&
          item.entregadorId === entregadorId &&
          ctx.belongsToTenant(item.empresaId, empId)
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
}
