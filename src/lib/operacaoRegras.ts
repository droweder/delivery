import type {
  Cliente,
  Empresa,
  Entregador,
  ItemPedido,
  LimiteVendaProduto,
  OrdemProducao,
  Pedido,
  PedidoRecorrente,
  PeriodoLimiteVenda,
  Produto,
  PromocaoComercial,
  ReservaCarrinho,
  StatusOrdemProducao,
  StatusPedido,
  TipoDescontoPromocao,
  TipoVasilhame,
} from '../types';

export const NOMES_DIA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;

export const MINUTOS_ANTECEDENCIA_AGENDA = 40;
export const DIAS_BLOQUEIO_FIADO_PADRAO = 30;
export const PERCENTUAL_AVISO_COTA = 80;

export interface SaldoCasco {
  P13: number;
  P20L: number;
  P45: number;
}

export interface SaldoCascoDetalhado extends SaldoCasco {
  comodato: SaldoCasco;
  valePendente: SaldoCasco;
}

export interface CargaRota extends SaldoCasco {}

const FUSO_POR_UF: Record<string, string> = {
  AC: 'America/Rio_Branco',
  AM: 'America/Manaus',
  RR: 'America/Boa_Vista',
  RO: 'America/Porto_Velho',
  MT: 'America/Cuiaba',
  MS: 'America/Campo_Grande',
};

export function fusoPorUf(uf?: string | null): string {
  const sigla = String(uf || '')
    .trim()
    .toUpperCase();
  return FUSO_POR_UF[sigla] || 'America/Sao_Paulo';
}

export function fusoDaEmpresa(empresa?: Pick<Empresa, 'estado' | 'cidade'> | null): string {
  const cidade = String(empresa?.cidade || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (cidade.includes('fernando de noronha')) return 'America/Noronha';
  return fusoPorUf(empresa?.estado);
}

function partesData(data: Date, timeZone: string): Record<string, string> {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(data);
  const mapa: Record<string, string> = {};
  for (const parte of partes) {
    if (parte.type !== 'literal') mapa[parte.type] = parte.value;
  }
  return mapa;
}

export function dataNoFuso(data: Date, timeZone: string): string {
  const p = partesData(data, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function horaNoFuso(iso: string, timeZone: string): string {
  const p = partesData(new Date(iso), timeZone);
  return `${p.hour}:${p.minute}`;
}

/** Converte data e hora de parede da praça em ISO UTC. */
export function isoNoFuso(data: string, hora: string, timeZone: string): string {
  const [ano, mes, dia] = data.split('-').map((n) => Number(n));
  const [hh, mm] = hora.split(':').map((n) => Number(n));
  const utcGuess = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1, hh || 0, mm || 0, 0));
  const visto = partesData(utcGuess, timeZone);
  const vistoUtc = Date.UTC(
    Number(visto.year),
    Number(visto.month) - 1,
    Number(visto.day),
    Number(visto.hour),
    Number(visto.minute),
    Number(visto.second || 0)
  );
  const offset = vistoUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offset).toISOString();
}

export function diaSemanaNoFuso(data: Date, timeZone: string): number {
  const curto = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(data);
  const mapa: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return mapa[curto] ?? data.getDay();
}

export function normalizarPedidoRecorrente(raw: unknown): PedidoRecorrente | null {
  if (!raw || typeof raw !== 'object') return null;
  const origem = raw as Record<string, unknown>;
  const itensBrutos = Array.isArray(origem.itens) ? origem.itens : [];
  const itens = itensBrutos
    .map((item) => {
      const linha = item as Record<string, unknown>;
      return {
        produtoId: String(linha.produtoId || ''),
        tipoVenda: String(linha.tipoVenda || 'RECARGA'),
        quantidade: Number(linha.quantidade || 0),
      };
    })
    .filter((item) => item.produtoId && item.quantidade > 0);
  const diasSemana = Array.isArray(origem.diasSemana)
    ? Array.from(
        new Set(
          origem.diasSemana
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      )
    : undefined;
  const diaSemanaRaw = Number(origem.diaSemana);
  const diaSemana =
    Number.isInteger(diaSemanaRaw) && diaSemanaRaw >= 0 && diaSemanaRaw <= 6
      ? diaSemanaRaw
      : diasSemana && diasSemana.length > 0
      ? diasSemana[0]
      : 1;
  const intervaloRaw =
    origem.intervaloDias == null || origem.intervaloDias === '' ? undefined : Math.floor(Number(origem.intervaloDias));
  const intervaloDias =
    intervaloRaw != null && Number.isFinite(intervaloRaw) && intervaloRaw > 0 ? intervaloRaw : undefined;
  const proximaData =
    typeof origem.proximaData === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(origem.proximaData.slice(0, 10))
      ? origem.proximaData.slice(0, 10)
      : undefined;
  const hora = String(origem.hora || '').slice(0, 5);
  if (itens.length === 0 || !/^\d{2}:\d{2}$/.test(hora)) {
    return null;
  }
  const troco = origem.trocoPara == null || origem.trocoPara === '' ? undefined : Number(origem.trocoPara);
  return {
    ativo: origem.ativo !== false,
    diaSemana,
    ...(diasSemana && diasSemana.length > 0 ? { diasSemana } : {}),
    ...(intervaloDias ? { intervaloDias } : {}),
    ...(proximaData ? { proximaData } : {}),
    hora,
    itens,
    formaPagamento: origem.formaPagamento ? String(origem.formaPagamento) : undefined,
    trocoPara: troco != null && Number.isFinite(troco) ? troco : undefined,
  };
}

export function textoPedidoRecorrente(recorrencia?: PedidoRecorrente | null): string {
  if (!recorrencia?.ativo) return '';
  if (recorrencia.intervaloDias && recorrencia.intervaloDias > 0) {
    const prox = recorrencia.proximaData ? ` (próx: ${recorrencia.proximaData.split('-').reverse().join('/')})` : '';
    return `A cada ${recorrencia.intervaloDias} dias às ${recorrencia.hora}${prox}`;
  }
  const dias =
    recorrencia.diasSemana && recorrencia.diasSemana.length > 0
      ? recorrencia.diasSemana
      : [recorrencia.diaSemana];
  if (dias.length > 1) {
    const labels = dias.map((d) => (NOMES_DIA_SEMANA[d] || 'dia').slice(0, 3)).join(', ');
    return `${labels} às ${recorrencia.hora}`;
  }
  const unico = dias[0] ?? recorrencia.diaSemana;
  const dia = NOMES_DIA_SEMANA[unico] || 'dia';
  const artigo = unico === 0 || unico === 6 ? 'Todo' : 'Toda';
  return `${artigo} ${dia} às ${recorrencia.hora}`;
}

export function recorrenciaDisponivelHoje(
  recorrencia: PedidoRecorrente | null | undefined,
  pedidos: Array<Pick<Pedido, 'clienteId' | 'status' | 'criadoEm'>>,
  clienteId: string,
  timeZone: string,
  agora = new Date()
): boolean {
  if (!recorrencia?.ativo) return false;
  const hoje = dataNoFuso(agora, timeZone);
  const jaFezHoje = pedidos.some(
    (pedido) =>
      pedido.clienteId === clienteId &&
      pedido.status !== 'CANCELADO' &&
      dataNoFuso(new Date(pedido.criadoEm), timeZone) === hoje
  );
  if (jaFezHoje) return false;

  if (recorrencia.intervaloDias && recorrencia.intervaloDias > 0) {
    if (recorrencia.proximaData) {
      return recorrencia.proximaData <= hoje;
    }
    const ultimo = pedidos
      .filter((p) => p.clienteId === clienteId && p.status !== 'CANCELADO')
      .map((p) => Date.parse(p.criadoEm))
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => b - a)[0];
    if (!ultimo) return true;
    const diasPassados = Math.floor((agora.getTime() - ultimo) / 86_400_000);
    return diasPassados >= recorrencia.intervaloDias;
  }

  const dias =
    recorrencia.diasSemana && recorrencia.diasSemana.length > 0
      ? recorrencia.diasSemana
      : [recorrencia.diaSemana];
  return dias.includes(diaSemanaNoFuso(agora, timeZone));
}

export function minutosAntecedenciaAgenda(empresa?: Pick<Empresa, 'configuracoes'> | null): number {
  const valor = Number(empresa?.configuracoes?.minutosAntecedenciaAgenda);
  return Number.isFinite(valor) && valor >= 0 ? valor : MINUTOS_ANTECEDENCIA_AGENDA;
}

export function diasBloqueioFiado(empresa?: Pick<Empresa, 'configuracoes'> | null): number {
  const valor = Number(empresa?.configuracoes?.diasBloqueioFiado);
  return Number.isFinite(valor) && valor >= 0 ? valor : DIAS_BLOQUEIO_FIADO_PADRAO;
}

export function normalizarSaldoCasco(raw?: Partial<SaldoCasco> | null): SaldoCasco {
  return {
    P13: Math.max(0, Number(raw?.P13 || 0)),
    P20L: Math.max(0, Number(raw?.P20L || 0)),
    P45: Math.max(0, Number(raw?.P45 || 0)),
  };
}

/**
 * Separa claramente comodato (`vasilhamesComCliente`) e vale-casco pendente (`vasilhamesPendentes`),
 * mantendo compatibilidade com consumidores que leem `{ P13, P20L, P45 }`.
 */
export function unificarSaldoCasco(
  comCliente?: Partial<SaldoCasco> | null,
  pendentes?: Partial<SaldoCasco> | null
): SaldoCascoDetalhado {
  const comodato = normalizarSaldoCasco(comCliente);
  const valePendente = normalizarSaldoCasco(pendentes);
  return {
    P13: Math.max(comodato.P13, valePendente.P13),
    P20L: Math.max(comodato.P20L, valePendente.P20L),
    P45: Math.max(comodato.P45, valePendente.P45),
    comodato,
    valePendente,
  };
}

export function textoSaldoCasco(saldo: Partial<SaldoCasco> | null | undefined): string {
  const s = normalizarSaldoCasco(saldo);
  return `P13: ${s.P13} • P20L: ${s.P20L} • P45: ${s.P45}`;
}

export function textoCascoDetalhado(cliente?: Pick<Cliente, 'vasilhamesComCliente' | 'vasilhamesPendentes'> | null): string {
  if (!cliente) return '';
  const { comodato, valePendente } = unificarSaldoCasco(cliente.vasilhamesComCliente, cliente.vasilhamesPendentes);
  const temComodato = comodato.P13 + comodato.P20L + comodato.P45 > 0;
  const temVale = valePendente.P13 + valePendente.P20L + valePendente.P45 > 0;
  if (!temComodato && !temVale) return 'Sem cascos pendentes/comodato';
  const partes: string[] = [];
  if (temComodato) partes.push(`Comodato (${textoSaldoCasco(comodato)})`);
  if (temVale) partes.push(`Vale-casco pendente (${textoSaldoCasco(valePendente)})`);
  return partes.join(' | ');
}

export function chaveCasco(tipo?: string | null): keyof SaldoCasco | null {
  if (tipo === 'P13' || tipo === 'P20L' || tipo === 'P45') return tipo;
  return null;
}

export function avisoCascoNaVenda(
  cliente: Pick<Cliente, 'vasilhamesPendentes' | 'vasilhamesComCliente'> | null | undefined,
  tipoVasilhame: TipoVasilhame | string | undefined,
  tipoVenda: string
): string | null {
  const chave = chaveCasco(tipoVasilhame);
  if (!chave || !cliente) return null;
  const { comodato, valePendente } = unificarSaldoCasco(cliente.vasilhamesComCliente, cliente.vasilhamesPendentes);
  if (tipoVenda === 'RECARGA') {
    if (valePendente[chave] > 0) {
      return `Atenção: cliente possui ${valePendente[chave]} vale-casco pendente(s) de ${chave} para devolver na rota.`;
    }
    if (comodato[chave] <= 0) {
      return `Este cliente não tem ${chave} em comodato. A recarga espera um casco vazio na entrega.`;
    }
  }
  if (tipoVenda === 'COMPLETO') {
    return `Venda completa: o cliente passa a ficar com mais 1 ${chave} (casco vendido/comodato).`;
  }
  return null;
}

export function cargaDeItens(itens: Array<Pick<ItemPedido, 'tipoVasilhame' | 'quantidade'>>): CargaRota {
  const carga: CargaRota = { P13: 0, P20L: 0, P45: 0 };
  for (const item of itens || []) {
    const chave = chaveCasco(item.tipoVasilhame);
    if (!chave) continue;
    carga[chave] += Number(item.quantidade || 0);
  }
  return carga;
}

export function somarCarga(a: CargaRota, b: CargaRota): CargaRota {
  return {
    P13: a.P13 + b.P13,
    P20L: a.P20L + b.P20L,
    P45: a.P45 + b.P45,
  };
}

export function excessoDeCapacidade(
  carga: CargaRota,
  entregador: Pick<Entregador, 'capacidadeP13' | 'capacidadeP20l' | 'capacidadeP45'>
): string | null {
  const limites: Array<[keyof CargaRota, number | undefined]> = [
    ['P13', entregador.capacidadeP13],
    ['P20L', entregador.capacidadeP20l],
    ['P45', entregador.capacidadeP45],
  ];
  const estouros = limites
    .filter(([chave, limite]) => typeof limite === 'number' && limite > 0 && carga[chave] > limite)
    .map(([chave, limite]) => `${chave} ${carga[chave]}/${limite}`);
  if (estouros.length === 0) return null;
  return `Carga acima da capacidade do veículo: ${estouros.join(', ')}.`;
}

export function pedidoAgendado(pedido: Pick<Pedido, 'tipoEntrega' | 'dataHoraEntregaAgendada'>): boolean {
  return pedido.tipoEntrega === 'AGENDADA' && Boolean(pedido.dataHoraEntregaAgendada);
}

export function pedidoDentroDaJanela(
  pedido: Pick<Pedido, 'tipoEntrega' | 'dataHoraEntregaAgendada'>,
  agoraMs = Date.now(),
  antecedenciaMin = MINUTOS_ANTECEDENCIA_AGENDA
): boolean {
  if (!pedidoAgendado(pedido)) return true;
  const alvo = Date.parse(String(pedido.dataHoraEntregaAgendada));
  if (!Number.isFinite(alvo)) return true;
  return agoraMs >= alvo - antecedenciaMin * 60_000;
}

export function pedidoAtrasado(
  pedido: Pick<Pedido, 'tipoEntrega' | 'dataHoraEntregaAgendada' | 'previsaoMinutos' | 'status' | 'criadoEm' | 'despachadoEm'>,
  agoraMs = Date.now()
): boolean {
  if (pedido.tipoEntrega === 'RETIRADA_BALCAO') return false;
  if (pedido.status === 'CANCELADO' || pedido.status === 'ENTREGUE' || pedido.status === 'CONCLUIDO') return false;
  if (pedidoAgendado(pedido)) {
    const alvo = Date.parse(String(pedido.dataHoraEntregaAgendada));
    return Number.isFinite(alvo) && agoraMs > alvo + 10 * 60_000;
  }
  const prazo = Number(pedido.previsaoMinutos || 0);
  if (prazo <= 0) return false;
  const base = Date.parse(pedido.despachadoEm || pedido.criadoEm);
  if (!Number.isFinite(base)) return false;
  return agoraMs > base + prazo * 60_000;
}

export function textoPrevisao(minutos?: number | null): string {
  const prazo = Number(minutos || 0);
  if (prazo <= 0) return 'Previsão de entrega a confirmar';
  return `Previsão de entrega: cerca de ${prazo} minutos`;
}

export function valorFiadoDePagamentos(
  pagamentos?: Array<{ forma?: string; valor?: number }> | null,
  formaUnica?: string,
  total?: number
): number {
  if (pagamentos && pagamentos.length > 0) {
    return pagamentos
      .filter((p) => p.forma === 'A_PRAZO_FIADO')
      .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
  }
  if (formaUnica === 'A_PRAZO_FIADO') return Number(total || 0);
  return 0;
}

export function faixaFiado(dias: number, saldo: number): 'em dia' | '0-7' | '8-30' | '30+' {
  if (saldo <= 0.009 || dias <= 0) return 'em dia';
  if (dias <= 7) return '0-7';
  if (dias <= 30) return '8-30';
  return '30+';
}

export function diasDividaFiado(
  pedidos: Array<Pick<Pedido, 'clienteId' | 'status' | 'criadoEm' | 'formaPagamentoPrevista' | 'pagamentosPrevistos' | 'pagamentosRealizados' | 'total'> & { id?: string }>,
  clienteId: string,
  saldo: number,
  agoraMs = Date.now(),
  recebimentos?: Array<{ clienteId?: string; pedidoId?: string; valorAbatido?: number; criadoEm?: string }>
): number {
  if (saldo <= 0.009) return 0;
  const lancamentosCronologicos = pedidos
    .filter((p) => p.clienteId === clienteId && p.status !== 'CANCELADO')
    .map((p) => ({
      id: p.id,
      em: Date.parse(p.criadoEm),
      valor: valorFiadoDePagamentos(
        p.pagamentosRealizados?.length ? p.pagamentosRealizados : p.pagamentosPrevistos,
        p.formaPagamentoPrevista,
        p.total
      ),
    }))
    .filter((p) => p.valor > 0 && Number.isFinite(p.em))
    .sort((a, b) => a.em - b.em);

  if (lancamentosCronologicos.length === 0) return 0;

  // Se houver histórico de recebimentosFiado, aplica quitações por pedidoId e depois FIFO cronológico
  if (recebimentos && recebimentos.length > 0) {
    const abates = recebimentos.filter((r) => !r.clienteId || r.clienteId === clienteId);
    const restantes = lancamentosCronologicos.map((l) => ({ ...l, aberto: l.valor }));
    let poolFifo = 0;

    for (const r of abates) {
      const val = Number(r.valorAbatido || 0);
      if (val <= 0) continue;
      if (r.pedidoId) {
        const alvo = restantes.find((l) => l.id === r.pedidoId && l.aberto > 0.009);
        if (alvo) {
          const abatido = Math.min(alvo.aberto, val);
          alvo.aberto = Number((alvo.aberto - abatido).toFixed(2));
          poolFifo += Math.max(0, val - abatido);
          continue;
        }
      }
      poolFifo += val;
    }

    // Abate em ordem cronológica (FIFO) o pool de quitações sem vínculo específico
    for (const l of restantes) {
      if (poolFifo <= 0.009) break;
      const abatido = Math.min(l.aberto, poolFifo);
      l.aberto = Number((l.aberto - abatido).toFixed(2));
      poolFifo -= abatido;
    }

    // Reconcilia se o saldo atual do cliente for menor que o somatório calculado (ex.: quitações legadas)
    const totalAberto = restantes.reduce((acc, l) => acc + l.aberto, 0);
    let diferencaLegada = Math.max(0, totalAberto - saldo);
    if (diferencaLegada > 0.009) {
      for (const l of restantes) {
        if (diferencaLegada <= 0.009) break;
        const abatido = Math.min(l.aberto, diferencaLegada);
        l.aberto = Number((l.aberto - abatido).toFixed(2));
        diferencaLegada -= abatido;
      }
    }

    const maisAntigoAberto = restantes.find((l) => l.aberto > 0.009);
    if (!maisAntigoAberto) return 0;
    return Math.max(0, Math.floor((agoraMs - maisAntigoAberto.em) / 86_400_000));
  }

  // Fallback FIFO por saldo quando não há array de recebimentosFiado
  const lancamentosRecentes = [...lancamentosCronologicos].sort((a, b) => b.em - a.em);
  let restante = saldo;
  let ancora = lancamentosRecentes[0].em;
  for (const item of lancamentosRecentes) {
    ancora = item.em;
    restante -= item.valor;
    if (restante <= 0.009) break;
  }
  return Math.max(0, Math.floor((agoraMs - ancora) / 86_400_000));
}

export function avaliarNovoFiado(input: {
  saldoAtual: number;
  limiteCredito?: number | null;
  valorNovo: number;
  diasEmAberto: number;
  diasBloqueio: number;
}): string | null {
  if (input.valorNovo <= 0.009) return null;
  const limite = input.limiteCredito;
  if (typeof limite === 'number' && limite > 0 && input.saldoAtual + input.valorNovo > limite + 0.009) {
    return `Fiado de R$ ${input.valorNovo.toFixed(2)} passa do limite de R$ ${limite.toFixed(2)}. Saldo atual: R$ ${input.saldoAtual.toFixed(2)}.`;
  }
  if (input.diasBloqueio > 0 && input.saldoAtual > 0.009 && input.diasEmAberto > input.diasBloqueio) {
    return `Fiado bloqueado: a dívida está em aberto há ${input.diasEmAberto} dias (prazo da empresa: ${input.diasBloqueio}). Quite o saldo antes de vender de novo a prazo.`;
  }
  return null;
}

export function calcularCashback(total: number, percentual?: number | null): number {
  const pct = Number(percentual || 0);
  if (!(pct > 0) || !(total > 0)) return 0;
  return Number(((total * pct) / 100).toFixed(2));
}

export function distanciaKm(lat1?: number, lng1?: number, lat2?: number, lng2?: number): number | null {
  if (![lat1, lng1, lat2, lng2].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const rad = Math.PI / 180;
  const dLat = (lat2! - lat1!) * rad;
  const dLng = (lng2! - lng1!) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1! * rad) * Math.cos(lat2! * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function sugerirEntregador(
  entregadores: Entregador[],
  pedidosEmRota: Array<Pick<Pedido, 'entregadorId' | 'cliente'>>,
  destino?: { lat?: number; lng?: number } | null
): Entregador | null {
  if (entregadores.length === 0) return null;
  const cargaPorId = new Map<string, number>();
  for (const pedido of pedidosEmRota) {
    if (!pedido.entregadorId) continue;
    cargaPorId.set(pedido.entregadorId, (cargaPorId.get(pedido.entregadorId) || 0) + 1);
  }
  const ordenados = [...entregadores].sort((a, b) => {
    const cargaA = cargaPorId.get(a.id) || 0;
    const cargaB = cargaPorId.get(b.id) || 0;
    if (cargaA !== cargaB) return cargaA - cargaB;
    const distA = distanciaKm(a.latAtual, a.lngAtual, destino?.lat, destino?.lng);
    const distB = distanciaKm(b.latAtual, b.lngAtual, destino?.lat, destino?.lng);
    if (distA == null && distB == null) return a.nome.localeCompare(b.nome);
    if (distA == null) return 1;
    if (distB == null) return -1;
    return distA - distB;
  });
  return ordenados[0] || null;
}

export function empresaPodeVender(status?: string | null): boolean {
  return !status || status === 'ATIVO';
}

/** Regra da loja: por padrão exibe itens sem estoque; a empresa pode ocultá-los. */
export function empresaExibeProdutosSemEstoque(empresa?: Pick<Empresa, 'configuracoes'> | null): boolean {
  return empresa?.configuracoes?.exibirProdutosSemEstoque !== false;
}

export function produtoTemEstoqueCheio(produto?: { estoqueCheio?: number | null } | null): boolean {
  return Number(produto?.estoqueCheio || 0) > 0;
}

/**
 * Status em que o pedido ainda não baixou o estoque físico, mas já compromete a disponibilidade
 * (emissão no PDV / fila / devolvido para correção aguardando reenvio).
 */
export const STATUS_COMPROMETE_ESTOQUE: ReadonlySet<StatusPedido> = new Set([
  'PENDENTE',
  'DEVOLVIDO_CORRECAO',
]);

/** OPs abertas comprometem insumos da ficha técnica até concluir/cancelar. */
export const STATUS_OP_COMPROMETE_INSUMO: ReadonlySet<StatusOrdemProducao> = new Set([
  'PLANEJADA',
  'EM_PREPARO',
  'FRITURA',
]);

/** TTL padrão da reserva de carrinho entre caixas (3 minutos, renovável). */
export const TTL_RESERVA_CARRINHO_MS = 3 * 60 * 1000;

export function pedidoComprometeEstoque(pedido?: Pick<Pedido, 'status'> | null): boolean {
  return Boolean(pedido && STATUS_COMPROMETE_ESTOQUE.has(pedido.status));
}

export function ordemComprometeInsumos(op?: Pick<OrdemProducao, 'status'> | null): boolean {
  return Boolean(op && STATUS_OP_COMPROMETE_INSUMO.has(op.status));
}

export type ReservaCarrinhoCompromisso = Pick<
  ReservaCarrinho,
  'id' | 'empresaId' | 'sessionId' | 'expiresAt' | 'itens'
>;

export type OrdemProducaoCompromisso = Pick<OrdemProducao, 'id' | 'empresaId' | 'status'> & {
  insumos?: Array<{
    insumoId: string;
    quantidadeNecessaria: number;
    baixado?: boolean;
  }>;
};

export interface FonteCompromissoEstoque {
  empresaId?: string | null;
  excluirPedidoId?: string | null;
  excluirReservaId?: string | null;
  excluirReservaSessionId?: string | null;
  excluirOrdemId?: string | null;
  agoraMs?: number;
  pedidos?: Array<Pick<Pedido, 'id' | 'empresaId' | 'status' | 'itens'>>;
  reservasCarrinho?: ReservaCarrinhoCompromisso[];
  ordensProducao?: OrdemProducaoCompromisso[];
}

function reservaCarrinhoAtiva(
  reserva: Pick<ReservaCarrinho, 'expiresAt'>,
  agoraMs = Date.now()
): boolean {
  const expira = Date.parse(String(reserva.expiresAt || ''));
  return Number.isFinite(expira) && expira > agoraMs;
}

export function quantidadeComprometidaProduto(
  produtoId: string,
  fonte: FonteCompromissoEstoque = {}
): number {
  if (!produtoId) return 0;
  const empId = fonte.empresaId || null;
  const agora = fonte.agoraMs ?? Date.now();
  let total = 0;

  for (const pedido of fonte.pedidos || []) {
    if (!pedidoComprometeEstoque(pedido)) continue;
    if (fonte.excluirPedidoId && pedido.id === fonte.excluirPedidoId) continue;
    if (empId && pedido.empresaId && pedido.empresaId !== empId) continue;
    for (const item of pedido.itens || []) {
      if (item.produtoId !== produtoId) continue;
      total += Math.max(0, Number(item.quantidade) || 0);
    }
  }

  for (const reserva of fonte.reservasCarrinho || []) {
    if (!reservaCarrinhoAtiva(reserva, agora)) continue;
    if (fonte.excluirReservaId && reserva.id === fonte.excluirReservaId) continue;
    if (fonte.excluirReservaSessionId && reserva.sessionId === fonte.excluirReservaSessionId) continue;
    if (empId && reserva.empresaId && reserva.empresaId !== empId) continue;
    for (const item of reserva.itens || []) {
      if (item.produtoId !== produtoId) continue;
      total += Math.max(0, Number(item.quantidade) || 0);
    }
  }

  for (const op of fonte.ordensProducao || []) {
    if (!ordemComprometeInsumos(op)) continue;
    if (fonte.excluirOrdemId && op.id === fonte.excluirOrdemId) continue;
    if (empId && op.empresaId && op.empresaId !== empId) continue;
    for (const ins of op.insumos || []) {
      if (ins.baixado) continue;
      if (ins.insumoId !== produtoId) continue;
      total += Math.max(0, Number(ins.quantidadeNecessaria) || 0);
    }
  }

  return total;
}

/** Estoque físico menos pedidos em emissão, reservas de carrinho e insumos de OP abertas. */
export function estoqueDisponivelProduto(
  produto: Pick<Produto, 'id' | 'estoqueCheio' | 'empresaId'> | null | undefined,
  fonte: FonteCompromissoEstoque = {}
): number {
  if (!produto) return 0;
  const fisico = Math.max(0, Number(produto.estoqueCheio) || 0);
  const comprometido = quantidadeComprometidaProduto(produto.id, {
    ...fonte,
    empresaId: fonte.empresaId || produto.empresaId || null,
  });
  return Math.max(0, fisico - comprometido);
}

export interface ItemValidacaoEstoque {
  produtoId: string;
  quantidade: number;
  nomeProduto?: string;
}

export interface ResultadoValidacaoEstoque {
  ok: boolean;
  erros: string[];
  detalhes: Array<{
    produtoId: string;
    nome: string;
    solicitado: number;
    fisico: number;
    comprometido: number;
    disponivel: number;
  }>;
}

/** Valida se a quantidade solicitada cabe no disponível (físico − comprometido). */
export function validarDisponibilidadeItens(
  itens: ItemValidacaoEstoque[],
  produtosCatalogo: Array<Pick<Produto, 'id' | 'nome' | 'estoqueCheio' | 'empresaId'>>,
  fonte: FonteCompromissoEstoque = {}
): ResultadoValidacaoEstoque {
  const demanda = new Map<string, { quantidade: number; nome?: string }>();
  for (const item of itens || []) {
    const qtd = Math.max(0, Number(item.quantidade) || 0);
    if (!item.produtoId || qtd <= 0) continue;
    const atual = demanda.get(item.produtoId) || { quantidade: 0, nome: item.nomeProduto };
    atual.quantidade += qtd;
    if (item.nomeProduto) atual.nome = item.nomeProduto;
    demanda.set(item.produtoId, atual);
  }

  const erros: string[] = [];
  const detalhes: ResultadoValidacaoEstoque['detalhes'] = [];

  for (const [produtoId, info] of demanda.entries()) {
    const prod = produtosCatalogo.find((p) => p.id === produtoId);
    const nome = info.nome || prod?.nome || produtoId;
    const fisico = Math.max(0, Number(prod?.estoqueCheio) || 0);
    const comprometido = quantidadeComprometidaProduto(produtoId, {
      ...fonte,
      empresaId: fonte.empresaId || prod?.empresaId || null,
    });
    const disponivel = Math.max(0, fisico - comprometido);
    detalhes.push({
      produtoId,
      nome,
      solicitado: info.quantidade,
      fisico,
      comprometido,
      disponivel,
    });
    if (!prod) {
      erros.push(`Produto inválido ou removido do catálogo (${nome}).`);
      continue;
    }
    if (info.quantidade > disponivel) {
      const extra =
        comprometido > 0
          ? ` (${comprometido} já comprometido(s) em emissão/reserva/OP; físico: ${fisico})`
          : ` (físico: ${fisico})`;
      erros.push(`"${nome}": solicitado ${info.quantidade}, disponível ${disponivel}${extra}.`);
    }
  }

  return { ok: erros.length === 0, erros, detalhes };
}

/** Compat: monta fonte a partir da assinatura antiga baseada só em pedidos. */
export function fonteCompromissoDePedidos(
  pedidos: Array<Pick<Pedido, 'id' | 'empresaId' | 'status' | 'itens'>>,
  opts?: { empresaId?: string | null; excluirPedidoId?: string | null }
): FonteCompromissoEstoque {
  return {
    pedidos,
    empresaId: opts?.empresaId,
    excluirPedidoId: opts?.excluirPedidoId,
  };
}

function dataIso(valor: unknown): string | undefined {
  const texto = String(valor || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : undefined;
}

export function normalizarPromocoes(raw: unknown): PromocaoComercial[] {
  if (!Array.isArray(raw)) return [];
  const saida: PromocaoComercial[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const origem = item as Record<string, unknown>;
    const produtoId = String(origem.produtoId || '').trim();
    const nome = String(origem.nome || '').trim();
    if (!produtoId || !nome) continue;
    const tipo: TipoDescontoPromocao = origem.tipo === 'VALOR' ? 'VALOR' : 'PERCENTUAL';
    const valorBruto = Number(origem.valor);
    const valor = tipo === 'PERCENTUAL'
      ? Math.min(100, Math.max(0, Number.isFinite(valorBruto) ? valorBruto : 0))
      : Math.max(0, Number.isFinite(valorBruto) ? valorBruto : 0);
    const minima = Math.max(1, Math.floor(Number(origem.quantidadeMinima) || 1));
    saida.push({
      id: String(origem.id || `promo_${saida.length + 1}`),
      nome,
      produtoId,
      tipo,
      valor,
      quantidadeMinima: minima,
      ativo: origem.ativo !== false,
      inicio: dataIso(origem.inicio),
      fim: dataIso(origem.fim),
    });
  }
  return saida;
}

export function normalizarLimitesVenda(raw: unknown): LimiteVendaProduto[] {
  if (!Array.isArray(raw)) return [];
  const saida: LimiteVendaProduto[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const origem = item as Record<string, unknown>;
    const produtoId = String(origem.produtoId || '').trim();
    const quantidadeMaxima = Math.floor(Number(origem.quantidadeMaxima));
    if (!produtoId || !Number.isFinite(quantidadeMaxima) || quantidadeMaxima <= 0) continue;
    const periodo: PeriodoLimiteVenda = origem.periodo === 'DIA' ? 'DIA' : 'PEDIDO';
    saida.push({
      id: String(origem.id || `lim_${saida.length + 1}`),
      produtoId,
      quantidadeMaxima,
      periodo,
    });
  }
  return saida;
}

function promocaoNaData(promo: PromocaoComercial, hoje: string): boolean {
  if (!promo.ativo) return false;
  if (promo.inicio && promo.inicio > hoje) return false;
  if (promo.fim && promo.fim < hoje) return false;
  return true;
}

export function rotuloPromocao(promocoes: unknown, produtoId: string, hoje: string): string | null {
  const ativas = normalizarPromocoes(promocoes)
    .filter((promo) => promo.produtoId === produtoId && promocaoNaData(promo, hoje))
    .sort((a, b) => a.quantidadeMinima - b.quantidadeMinima);
  const promo = ativas[0];
  if (!promo) return null;
  const desconto = promo.tipo === 'PERCENTUAL' ? `${promo.valor}%` : `R$ ${promo.valor.toFixed(2)}`;
  const faixa = promo.quantidadeMinima > 1 ? ` a partir de ${promo.quantidadeMinima}` : '';
  return `${promo.nome}: -${desconto}${faixa}`;
}

export function quantidadesTotaisPorProduto(
  itens: Array<{ produtoId?: string; produto?: { id: string }; quantidade?: number }>
): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const item of itens || []) {
    const id = item.produtoId || item.produto?.id;
    if (!id) continue;
    mapa.set(id, (mapa.get(id) || 0) + Math.max(0, Number(item.quantidade) || 0));
  }
  return mapa;
}

export function aplicarPromocao(
  precoBase: number,
  produtoId: string,
  quantidade: number,
  promocoes: unknown,
  hoje: string,
  opcoes?: { precoLiquido?: number; quantidadeTotalProduto?: number }
): { preco: number; promocao?: PromocaoComercial } {
  const base = Math.max(0, Number(precoBase) || 0);
  const qtdConsiderada = Math.max(
    Number(quantidade) || 0,
    Number(opcoes?.quantidadeTotalProduto) || 0
  );
  const liquidoRaw =
    opcoes?.precoLiquido != null && Number.isFinite(Number(opcoes.precoLiquido))
      ? Math.max(0, Number(opcoes.precoLiquido))
      : base;
  const liquido = Math.min(base, liquidoRaw);
  const adicionalCasco = Math.max(0, Number((base - liquido).toFixed(2)));

  let melhorLiquido = liquido;
  let aplicada: PromocaoComercial | undefined;
  for (const promo of normalizarPromocoes(promocoes)) {
    if (promo.produtoId !== produtoId || qtdConsiderada < promo.quantidadeMinima || !promocaoNaData(promo, hoje)) continue;
    const candidatoLiquido =
      promo.tipo === 'PERCENTUAL'
        ? Number((liquido * (1 - promo.valor / 100)).toFixed(2))
        : Number(Math.max(0, liquido - promo.valor).toFixed(2));
    if (candidatoLiquido < melhorLiquido - 0.001) {
      melhorLiquido = candidatoLiquido;
      aplicada = promo;
    }
  }
  const precoFinal = Number((melhorLiquido + adicionalCasco).toFixed(2));
  return { preco: precoFinal, promocao: aplicada };
}

export function quantidadeVendidaNoDia(
  pedidos: Array<Pick<Pedido, 'clienteId' | 'status' | 'criadoEm' | 'itens'>>,
  clienteId: string | undefined,
  produtoId: string,
  timeZone: string,
  agora = new Date()
): number {
  if (!clienteId) return 0;
  const hoje = dataNoFuso(agora, timeZone);
  let total = 0;
  for (const pedido of pedidos) {
    if (pedido.clienteId !== clienteId || pedido.status === 'CANCELADO') continue;
    const data = new Date(pedido.criadoEm);
    if (Number.isNaN(data.getTime()) || dataNoFuso(data, timeZone) !== hoje) continue;
    for (const item of pedido.itens || []) {
      if (item.produtoId === produtoId) total += Number(item.quantidade) || 0;
    }
  }
  return total;
}

export function motivoLimiteVenda(input: {
  limites: unknown;
  produtoId: string;
  quantidadePedido: number;
  quantidadeNoDia: number;
  clienteId?: string;
}): string | null {
  for (const regra of normalizarLimitesVenda(input.limites)) {
    if (regra.produtoId !== input.produtoId) continue;
    if (regra.periodo === 'PEDIDO' && input.quantidadePedido > regra.quantidadeMaxima) {
      return `Limite de ${regra.quantidadeMaxima} unidade(s) por pedido.`;
    }
    if (
      regra.periodo === 'DIA' &&
      input.clienteId &&
      input.quantidadeNoDia + input.quantidadePedido > regra.quantidadeMaxima
    ) {
      return `Limite de ${regra.quantidadeMaxima} unidade(s) por cliente neste dia. Já saiu ${input.quantidadeNoDia}.`;
    }
  }
  return null;
}

export interface RegrasOperacaoSistema {
  aberturaCaixaBalcaoNoPdv: 'OPCIONAL' | 'AVISAR' | 'EXIGIR';
  turnoEntregadorNoPdvDelivery: 'LIVRE' | 'AVISAR_CONFIRMAR' | 'BLOQUEAR';
  fechamentoTurnoComEmRota: 'BLOQUEAR' | 'PERMITIR_COM_CONFIRMACAO';
  alertarTurnosAbertosNoFechamentoBalcao: boolean;
  conferenciaCegaNoFechamento: boolean;
  exigirJustificativaDivergencia: boolean;
  permitirBaixaEntregaNoHub: boolean;
  permitirDespachoDiretoNoPdv: boolean;
  exigirComprovanteEntrega: boolean;
  exigirCascoOuValeNaRecarga: boolean;
  modalidadePadraoPdv: 'ENTREGA' | 'BALCAO';
  impressaoAutomaticaPdv: boolean;
  exigirTelefoneCliente: boolean;
  exigirEnderecoDelivery: boolean;
  gerarCodigoProdutoAutomatico: boolean;
  permitirIniciarOpSemInsumo: 'PERMITIR_COM_AVISO' | 'BLOQUEAR';
  baixarInsumosAoConcluirOp: boolean;
  gerarOpAutomaticaSemEstoque: boolean;
  modoQtdOpAutomatica: 'FALTANTE_PEDIDO' | 'TOTAL_PEDIDO' | 'LOTE_MINIMO' | 'CONSUMO_MEDIO';
  loteMinimoOpAutomatica: number;
  diasHistoricoConsumoOp: number;
  diasCoberturaConsumoOp: number;
}

export function regrasOperacaoDaEmpresa(empresa?: Pick<Empresa, 'configuracoes'> | null): RegrasOperacaoSistema {
  const c = empresa?.configuracoes;
  return {
    aberturaCaixaBalcaoNoPdv:
      c?.aberturaCaixaBalcaoNoPdv === 'AVISAR' || c?.aberturaCaixaBalcaoNoPdv === 'EXIGIR'
        ? c.aberturaCaixaBalcaoNoPdv
        : 'OPCIONAL',
    turnoEntregadorNoPdvDelivery:
      c?.turnoEntregadorNoPdvDelivery === 'LIVRE' || c?.turnoEntregadorNoPdvDelivery === 'BLOQUEAR'
        ? c.turnoEntregadorNoPdvDelivery
        : 'AVISAR_CONFIRMAR',
    fechamentoTurnoComEmRota:
      c?.fechamentoTurnoComEmRota === 'PERMITIR_COM_CONFIRMACAO' ? 'PERMITIR_COM_CONFIRMACAO' : 'BLOQUEAR',
    alertarTurnosAbertosNoFechamentoBalcao: c?.alertarTurnosAbertosNoFechamentoBalcao !== false,
    conferenciaCegaNoFechamento: c?.conferenciaCegaNoFechamento !== false,
    exigirJustificativaDivergencia: c?.exigirJustificativaDivergencia !== false,
    permitirBaixaEntregaNoHub: c?.permitirBaixaEntregaNoHub !== false,
    permitirDespachoDiretoNoPdv: c?.permitirDespachoDiretoNoPdv !== false,
    exigirComprovanteEntrega: c?.exigirComprovanteEntrega === true,
    exigirCascoOuValeNaRecarga: c?.exigirCascoOuValeNaRecarga === true,
    modalidadePadraoPdv: c?.modalidadePadraoPdv === 'BALCAO' ? 'BALCAO' : 'ENTREGA',
    impressaoAutomaticaPdv: c?.impressaoAutomaticaPdv === true,
    exigirTelefoneCliente: c?.exigirTelefoneCliente !== false,
    exigirEnderecoDelivery: c?.exigirEnderecoDelivery !== false,
    gerarCodigoProdutoAutomatico: c?.gerarCodigoProdutoAutomatico !== false,
    permitirIniciarOpSemInsumo:
      c?.permitirIniciarOpSemInsumo === 'BLOQUEAR' ? 'BLOQUEAR' : 'PERMITIR_COM_AVISO',
    baixarInsumosAoConcluirOp: c?.baixarInsumosAoConcluirOp !== false,
    gerarOpAutomaticaSemEstoque: c?.gerarOpAutomaticaSemEstoque !== false,
    modoQtdOpAutomatica:
      c?.modoQtdOpAutomatica === 'TOTAL_PEDIDO' ||
      c?.modoQtdOpAutomatica === 'LOTE_MINIMO' ||
      c?.modoQtdOpAutomatica === 'CONSUMO_MEDIO'
        ? c.modoQtdOpAutomatica
        : 'FALTANTE_PEDIDO',
    loteMinimoOpAutomatica: Math.max(1, Number(c?.loteMinimoOpAutomatica) || 1),
    diasHistoricoConsumoOp: Math.max(1, Math.round(Number(c?.diasHistoricoConsumoOp) || 30)),
    diasCoberturaConsumoOp: Math.max(1, Math.round(Number(c?.diasCoberturaConsumoOp) || 3)),
  };
}
