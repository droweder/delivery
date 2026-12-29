import type { StatusOrdemProducao } from '../types';

export function unidadesCompativeis(unidadeReceita: string, unidadeProduto?: string): boolean {
  const rec = (unidadeReceita || 'UN').toUpperCase();
  const prod = (unidadeProduto || rec).toUpperCase();
  if (rec === prod) return true;
  if ((rec === 'G' || rec === 'KG') && (prod === 'G' || prod === 'KG')) return true;
  if ((rec === 'ML' || rec === 'L') && (prod === 'ML' || prod === 'L')) return true;
  if ((rec === 'UN' || rec === 'CENTO') && (prod === 'UN' || prod === 'CENTO')) return true;
  return false;
}

export function quantidadePorUnidadeComRendimento(
  quantidadeBrutaLote: number,
  rendimentoReceita = 1,
  perdaPercentual = 0
): number {
  const bruta = Math.max(0, Number(quantidadeBrutaLote) || 0);
  const rend = Math.max(0.0001, Number(rendimentoReceita) || 1);
  const perda = Math.max(0, Number(perdaPercentual) || 0);
  return Number(((bruta / rend) * (1 + perda / 100)).toFixed(4));
}

export function fatorUnidadeInsumo(unidadeReceita: string, unidadeProduto?: string): number {
  const rec = (unidadeReceita || 'UN').toUpperCase();
  const prod = (unidadeProduto || rec).toUpperCase();
  if (rec === prod) return 1;
  if (rec === 'G' && prod === 'KG') return 0.001;
  if (rec === 'KG' && prod === 'G') return 1000;
  if (rec === 'ML' && prod === 'L') return 0.001;
  if (rec === 'L' && prod === 'ML') return 1000;
  if (rec === 'UN' && prod === 'CENTO') return 0.01;
  if (rec === 'CENTO' && prod === 'UN') return 100;
  return 1;
}

export function quantidadeNaUnidadeEstoque(
  quantidadeReceita: number,
  unidadeReceita: string,
  unidadeEstoque?: string
): number {
  const qtd = Number(quantidadeReceita) || 0;
  if (qtd <= 0) return 0;
  return Number((qtd * fatorUnidadeInsumo(unidadeReceita, unidadeEstoque)).toFixed(4));
}

export const TRANSICOES_OP: Record<StatusOrdemProducao, StatusOrdemProducao[]> = {
  PLANEJADA: ['EM_PREPARO', 'CANCELADA'],
  EM_PREPARO: ['FRITURA', 'CONCLUIDA', 'CANCELADA'],
  FRITURA: ['CONCLUIDA', 'CANCELADA'],
  CONCLUIDA: [],
  CANCELADA: [],
};

export interface PedidoResumoConsumo {
  status: string;
  criadoEm: string;
  itens: Array<{ produtoId: string; quantidade: number }>;
}

export function calcularConsumoMedioDiarioProduto(
  pedidos: PedidoResumoConsumo[],
  produtoId: string,
  diasHistorico = 30,
  agoraMs = Date.now()
): number {
  const janelaDias = Math.max(1, Math.round(Number(diasHistorico) || 30));
  const limiteMs = agoraMs - janelaDias * 24 * 60 * 60 * 1000;
  let totalVendido = 0;
  for (const p of pedidos) {
    if (p.status === 'CANCELADO') continue;
    const t = Date.parse(p.criadoEm);
    if (!Number.isFinite(t) || t < limiteMs || t > agoraMs) continue;
    for (const it of p.itens || []) {
      if (it.produtoId === produtoId) {
        totalVendido += Number(it.quantidade) || 0;
      }
    }
  }
  return Number((totalVendido / janelaDias).toFixed(3));
}

export function calcularQtdOpAutomatica(params: {
  modo: 'FALTANTE_PEDIDO' | 'TOTAL_PEDIDO' | 'LOTE_MINIMO' | 'CONSUMO_MEDIO';
  quantidadeVendida: number;
  estoqueAntesVenda: number;
  loteMinimo?: number;
  consumoMedioDiario?: number;
  diasCobertura?: number;
}): number {
  const vendida = Math.max(0, Number(params.quantidadeVendida) || 0);
  const estoque = Math.max(0, Number(params.estoqueAntesVenda) || 0);
  const faltante = Math.max(0, vendida - estoque);
  const loteMin = Math.max(1, Number(params.loteMinimo) || 1);

  if (params.modo === 'TOTAL_PEDIDO') {
    return Number(vendida.toFixed(2));
  }
  if (faltante <= 0) {
    return 0;
  }
  if (params.modo === 'LOTE_MINIMO') {
    return Number(Math.max(faltante, loteMin).toFixed(2));
  }
  if (params.modo === 'CONSUMO_MEDIO') {
    const diasCob = Math.max(1, Number(params.diasCobertura) || 3);
    const alvoCobertura = Math.ceil((Number(params.consumoMedioDiario) || 0) * diasCob);
    const reposicao = Math.max(0, alvoCobertura - estoque + vendida);
    return Number(Math.max(faltante, loteMin, reposicao).toFixed(2));
  }
  return Number(faltante.toFixed(2));
}
