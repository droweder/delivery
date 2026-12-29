import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  DollarSign,
  Download,
  Layers,
  Truck,
  Clock,
  Gauge,
  RotateCcw,
} from 'lucide-react';
import { DataTable, DataTableColumn } from './DataTable';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  BairroTaxa,
  Cliente,
  DreCompletoResumo,
  Entregador,
  FechamentoCaixaEntregador,
  Pedido,
  Produto,
  TurnoEntregador,
  Usuario,
} from '../types';
import { nomeItemComCodigo } from '../lib/produto';
import { MainTab } from './Navbar';
import { TopBarActions } from './TopBarPortal';
import { useModules } from '../contexts/TenantContext';

interface Props {
  pedidos: Pedido[];
  produtos: Produto[];
  bairros: BairroTaxa[];
  entregadores: Entregador[];
  clientes: Cliente[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onPedidoAtualizado: () => void;
  secao?: TabGerente;
}

type PeriodoFiltro = 'hoje' | 'ontem' | '7dias' | 'mes' | 'todos';
type TabGerente = 'dashboard' | 'entregadores' | 'financeiro';

const CORES_PAGAMENTO: Record<string, string> = {
  PIX: '#0ea5e9',
  DINHEIRO: '#10b981',
  CARTAO_DEBITO: '#f59e0b',
  CARTAO_CREDITO: '#8b5cf6',
  A_PRAZO_FIADO: '#ef4444',
  VALE_PRE_PAGO: '#14b8a6',
};

const CORES_CATEGORIAS: Record<string, string> = {
  GAS: '#ea580c',
  AGUA: '#0284c7',
  BEBIDAS: '#16a34a',
  CONVENIENCIA: '#9333ea',
  ALIMENTOS: '#d97706',
  SALGADOS: '#f59e0b',
  INSUMOS: '#0d9488',
  OUTROS: '#64748b',
};

const LABELS_CATEGORIAS: Record<string, string> = {
  GAS: 'Gás GLP (P13/P45)',
  AGUA: 'Água Mineral 20L',
  BEBIDAS: 'Bebidas',
  CONVENIENCIA: 'Conveniência',
  ALIMENTOS: 'Alimentos',
  SALGADOS: 'Salgados',
  INSUMOS: 'Insumos',
  OUTROS: 'Outros',
};

function calcularLimitesPeriodo(periodo: PeriodoFiltro): { inicio?: string; fim?: string } {
  const agora = new Date();
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (periodo === 'hoje') {
    return { inicio: inicioHoje.toISOString(), fim: agora.toISOString() };
  }
  if (periodo === 'ontem') {
    const inicioOntem = new Date(inicioHoje.getTime() - 24 * 60 * 60 * 1000);
    const fimOntem = new Date(inicioHoje.getTime() - 1);
    return { inicio: inicioOntem.toISOString(), fim: fimOntem.toISOString() };
  }
  if (periodo === '7dias') {
    const inicio7 = new Date(inicioHoje.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { inicio: inicio7.toISOString(), fim: agora.toISOString() };
  }
  if (periodo === 'mes') {
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    return { inicio: inicioMes.toISOString(), fim: agora.toISOString() };
  }
  return {};
}

export const DashboardGerente: React.FC<Props> = ({
  pedidos,
  entregadores,
  usuarioLogado,
  isSuperAdmin = false,
  secao = 'dashboard',
}) => {
  const { hasModule } = useModules();
  const temDelivery = hasModule('delivery_rotas');
  const temVasilhames = hasModule('vasilhames');
  const temFinanceiro = hasModule('acerto_financeiro');

  const [periodo, setPeriodo] = useState<PeriodoFiltro>('hoje');

  // Dados auxiliares carregados do backend
  const [recebimentosFiado, setRecebimentosFiado] = useState<
    Array<{
      id: string;
      clienteNome: string;
      valorAbatido: number;
      saldoAnterior: number;
      saldoAtual: number;
      formaPagamento: string;
      usuarioResponsavel: string;
      criadoEm: string;
    }>
  >([]);
  const [turnosLista, setTurnosLista] = useState<TurnoEntregador[]>([]);
  const [fechamentosLista, setFechamentosLista] = useState<FechamentoCaixaEntregador[]>([]);
  const [dreCompleto, setDreCompleto] = useState<
    (DreCompletoResumo & {
      totalTaxasEntrega?: number;
      produtosSemCustoCount?: number;
      despesasPorCategoria?: Record<string, number>;
    }) | null
  >(null);
  const limites = useMemo(() => calcularLimitesPeriodo(periodo), [periodo]);

  const podeVerDreECustos =
    isSuperAdmin || usuarioLogado?.perfil === 'ADMIN' || usuarioLogado?.perfil === 'SUPER_ADMIN';

  const carregarDre = useCallback(async () => {
    if (!temFinanceiro || !podeVerDreECustos) {
      setDreCompleto(null);
      return;
    }
    const qs = new URLSearchParams();
    if (limites.inicio) qs.set('inicio', limites.inicio);
    if (limites.fim) qs.set('fim', limites.fim);

    try {
      const resDre = await fetch(`/api/gerencia/dre-completo?${qs.toString()}`);
      if (resDre.ok) {
        const d = await resDre.json();
        setDreCompleto(d);
      }
    } catch {
      // fallback client-side preservado
    }
  }, [temFinanceiro, limites.inicio, limites.fim]);

  const pedidosChaveSync = useMemo(
    () => pedidos.map((p) => `${p.id}:${p.status}:${p.total}`).join('|'),
    [pedidos]
  );

  useEffect(() => {
    let ativo = true;
    fetch('/api/financeiro/recebimentos-fiado')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (ativo && Array.isArray(data)) setRecebimentosFiado(data);
      })
      .catch(() => {});

    fetch('/api/turnos')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (ativo && Array.isArray(data)) setTurnosLista(data);
      })
      .catch(() => {});

    if (temFinanceiro) {
      fetch('/api/acerto/fechamentos')
        .then((res) => (res.ok ? res.json() : []))
        .then((data) => {
          if (ativo && Array.isArray(data)) setFechamentosLista(data);
        })
        .catch(() => {});
    }
    return () => {
      ativo = false;
    };
  }, [pedidosChaveSync, temFinanceiro]);

  useEffect(() => {
    carregarDre();
  }, [carregarDre, pedidos.length]);

  const dentroDoPeriodo = useCallback(
    (iso?: string) => {
      if (!iso) return false;
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return false;
      const agora = new Date();
      const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
      const inicioOntem = new Date(inicioHoje.getTime() - 24 * 60 * 60 * 1000);
      const inicio7Dias = new Date(inicioHoje.getTime() - 7 * 24 * 60 * 60 * 1000);
      const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
      if (periodo === 'hoje') return dt >= inicioHoje;
      if (periodo === 'ontem') return dt >= inicioOntem && dt < inicioHoje;
      if (periodo === '7dias') return dt >= inicio7Dias;
      if (periodo === 'mes') return dt >= inicioMes;
      return true;
    },
    [periodo]
  );

  const recebimentosFiadoPeriodo = useMemo(
    () => recebimentosFiado.filter((r) => dentroDoPeriodo(r.criadoEm)),
    [recebimentosFiado, dentroDoPeriodo]
  );

  const resumoRecebimentosFiado = useMemo(() => {
    return recebimentosFiadoPeriodo.reduce(
      (acc, r) => {
        const val = Number(r.valorAbatido) || 0;
        acc.total += val;
        if (r.formaPagamento === 'DINHEIRO') acc.dinheiro += val;
        else if (r.formaPagamento === 'PIX') acc.pix += val;
        else acc.cartao += val;
        return acc;
      },
      { total: 0, dinheiro: 0, pix: 0, cartao: 0 }
    );
  }, [recebimentosFiadoPeriodo]);

  const pedidosFiltradosPeriodo = useMemo(
    () => pedidos.filter((p) => dentroDoPeriodo(p.criadoEm)),
    [pedidos, dentroDoPeriodo]
  );

  // FATURAMENTO SOMENTE DE ENTREGUE OU CONCLUIDO (exclui PENDENTE, EM_ROTA, DEVOLVIDO_CORRECAO, CANCELADO)
  const pedidosValidos = useMemo(
    () => pedidosFiltradosPeriodo.filter((p) => p.status === 'ENTREGUE' || p.status === 'CONCLUIDO'),
    [pedidosFiltradosPeriodo]
  );

  const kpis = useMemo(() => {
    const totalVendas = pedidosValidos.reduce((acc, p) => acc + (Number(p.total) || 0), 0);
    const totalSubtotal = pedidosValidos.reduce((acc, p) => acc + (Number(p.subtotal) || 0), 0);
    const totalTaxas = pedidosValidos.reduce((acc, p) => acc + (Number(p.taxaEntrega) || 0), 0);
    const totalDescontos = pedidosValidos.reduce((acc, p) => acc + (Number(p.desconto) || 0), 0);

    const concluidos = pedidosFiltradosPeriodo.filter((p) => p.status === 'CONCLUIDO').length;
    const entregues = pedidosFiltradosPeriodo.filter((p) => p.status === 'ENTREGUE').length;
    const emRota = pedidosFiltradosPeriodo.filter((p) => p.status === 'EM_ROTA').length;
    const pendentes = pedidosFiltradosPeriodo.filter((p) => p.status === 'PENDENTE').length;
    const cancelados = pedidosFiltradosPeriodo.filter((p) => p.status === 'CANCELADO').length;

    const ticketMedio = pedidosValidos.length > 0 ? totalVendas / pedidosValidos.length : 0;

    let cascosP13Recolhidos = 0;
    let cascosP20LRecolhidos = 0;
    let cascosP45Recolhidos = 0;
    let totalItensVendidos = 0;

    pedidosValidos.forEach((p) => {
      p.itens.forEach((it) => {
        totalItensVendidos += Number(it.quantidade) || 0;
        if (it.tipoVasilhame === 'P13') cascosP13Recolhidos += it.vasilhamesRecolhidosReais || 0;
        else if (it.tipoVasilhame === 'P20L') cascosP20LRecolhidos += it.vasilhamesRecolhidosReais || 0;
        else if (it.tipoVasilhame === 'P45') cascosP45Recolhidos += it.vasilhamesRecolhidosReais || 0;
      });
    });

    const porFormaPagamento: Record<string, { total: number; count: number }> = {
      PIX: { total: 0, count: 0 },
      DINHEIRO: { total: 0, count: 0 },
      CARTAO_DEBITO: { total: 0, count: 0 },
      CARTAO_CREDITO: { total: 0, count: 0 },
      A_PRAZO_FIADO: { total: 0, count: 0 },
      VALE_PRE_PAGO: { total: 0, count: 0 },
    };

    pedidosValidos.forEach((p) => {
      const listaPagamentos =
        p.pagamentosRealizados && p.pagamentosRealizados.length > 0
          ? p.pagamentosRealizados
          : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
          ? p.pagamentosPrevistos
          : [{ forma: p.formaPagamentoRealizada || p.formaPagamentoPrevista || 'DINHEIRO', valor: p.total }];

      listaPagamentos.forEach((pg) => {
        const forma = pg.forma || 'DINHEIRO';
        const valor = Number(pg.valor) || 0;
        if (!porFormaPagamento[forma]) {
          porFormaPagamento[forma] = { total: 0, count: 0 };
        }
        porFormaPagamento[forma].total += valor;
        porFormaPagamento[forma].count += 1;
      });
    });

    const totalConciliado = Object.values(porFormaPagamento).reduce((acc, item) => acc + item.total, 0);

    return {
      totalVendas,
      totalSubtotal,
      totalTaxas,
      totalDescontos,
      totalConciliado,
      totalPedidosCount: pedidosFiltradosPeriodo.length,
      totalPedidosValidos: pedidosValidos.length,
      concluidos,
      entregues,
      emRota,
      pendentes,
      cancelados,
      ticketMedio,
      cascosP13Recolhidos,
      cascosP20LRecolhidos,
      cascosP45Recolhidos,
      totalItensVendidos,
      porFormaPagamento,
    };
  }, [pedidosFiltradosPeriodo, pedidosValidos]);

  const dadosVendasPorHora = useMemo(() => {
    const horasMap: Record<string, { hora: string; faturamento: number; pedidos: number }> = {};
    for (let h = 6; h <= 21; h++) {
      const chave = `${String(h).padStart(2, '0')}:00`;
      horasMap[chave] = { hora: chave, faturamento: 0, pedidos: 0 };
    }
    pedidosValidos.forEach((p) => {
      const d = new Date(p.criadoEm);
      const chave = `${String(d.getHours()).padStart(2, '0')}:00`;
      if (horasMap[chave]) {
        horasMap[chave].faturamento += p.total;
        horasMap[chave].pedidos += 1;
      } else {
        horasMap[chave] = { hora: chave, faturamento: p.total, pedidos: 1 };
      }
    });
    return Object.values(horasMap).sort((a, b) => a.hora.localeCompare(b.hora));
  }, [pedidosValidos]);

  const dadosPorCategoria = useMemo(() => {
    const catMap: Record<string, { nome: string; faturamento: number; itensQtd: number; cor: string }> = {};
    pedidosValidos.forEach((p) => {
      p.itens.forEach((it) => {
        const cat = it.categoria || 'OUTROS';
        if (!catMap[cat]) {
          catMap[cat] = {
            nome: LABELS_CATEGORIAS[cat] || cat,
            faturamento: 0,
            itensQtd: 0,
            cor: CORES_CATEGORIAS[cat] || '#64748b',
          };
        }
        catMap[cat].faturamento += it.subtotal;
        catMap[cat].itensQtd += it.quantidade;
      });
    });
    return Object.values(catMap).sort((a, b) => b.faturamento - a.faturamento);
  }, [pedidosValidos]);

  const dadosMeiosPagamento = useMemo(() => {
    return [
      { name: 'PIX', valor: kpis.porFormaPagamento.PIX.total, pedidos: kpis.porFormaPagamento.PIX.count, color: CORES_PAGAMENTO.PIX },
      { name: 'Dinheiro', valor: kpis.porFormaPagamento.DINHEIRO.total, pedidos: kpis.porFormaPagamento.DINHEIRO.count, color: CORES_PAGAMENTO.DINHEIRO },
      { name: 'Débito', valor: kpis.porFormaPagamento.CARTAO_DEBITO.total, pedidos: kpis.porFormaPagamento.CARTAO_DEBITO.count, color: CORES_PAGAMENTO.CARTAO_DEBITO },
      { name: 'Crédito', valor: kpis.porFormaPagamento.CARTAO_CREDITO.total, pedidos: kpis.porFormaPagamento.CARTAO_CREDITO.count, color: CORES_PAGAMENTO.CARTAO_CREDITO },
      { name: 'Fiado', valor: kpis.porFormaPagamento.A_PRAZO_FIADO.total, pedidos: kpis.porFormaPagamento.A_PRAZO_FIADO.count, color: CORES_PAGAMENTO.A_PRAZO_FIADO },
      { name: 'Vale Pré', valor: kpis.porFormaPagamento.VALE_PRE_PAGO.total, pedidos: kpis.porFormaPagamento.VALE_PRE_PAGO.count, color: CORES_PAGAMENTO.VALE_PRE_PAGO },
    ].filter((item) => item.valor > 0 || item.pedidos > 0);
  }, [kpis]);

  const dadosPorBairro = useMemo(() => {
    const bairroMap: Record<string, { bairro: string; faturamento: number; pedidos: number }> = {};
    pedidosValidos.forEach((p) => {
      const bNome = p.cliente?.bairroNome || 'Outros';
      if (!bairroMap[bNome]) bairroMap[bNome] = { bairro: bNome, faturamento: 0, pedidos: 0 };
      bairroMap[bNome].faturamento += p.total;
      bairroMap[bNome].pedidos += 1;
    });
    return Object.values(bairroMap).sort((a, b) => b.faturamento - a.faturamento);
  }, [pedidosValidos]);

  // Produtividade enriquecida: KM rodados, tempo médio de entrega, devoluções e quebras de caixa
  const dadosProdutividadeEntregadores = useMemo(() => {
    return entregadores.map((ent) => {
      const pedidosPeriodoEnt = pedidosFiltradosPeriodo.filter((p) => p.entregadorId === ent.id);
      const concluidosOuEntregues = pedidosPeriodoEnt.filter((p) => p.status === 'CONCLUIDO' || p.status === 'ENTREGUE');
      const faturamentoTotal = concluidosOuEntregues.reduce((acc, p) => acc + p.total, 0);
      const totalDinheiro = concluidosOuEntregues.reduce((acc, p) => {
        if (p.pagamentosRealizados && p.pagamentosRealizados.length > 0) {
          return (
            acc +
            p.pagamentosRealizados
              .filter((pg) => pg.forma === 'DINHEIRO')
              .reduce((s, pg) => s + (Number(pg.valor) || 0), 0)
          );
        }
        const forma = p.formaPagamentoRealizada || p.formaPagamentoPrevista;
        return forma === 'DINHEIRO' ? acc + p.total : acc;
      }, 0);

      let cascosP13 = 0;
      let cascosP20L = 0;
      let somaMinutos = 0;
      let qtdComTempo = 0;

      concluidosOuEntregues.forEach((p) => {
        p.itens.forEach((it) => {
          if (it.tipoVasilhame === 'P13') cascosP13 += it.vasilhamesRecolhidosReais || 0;
          if (it.tipoVasilhame === 'P20L') cascosP20L += it.vasilhamesRecolhidosReais || 0;
        });
        if (p.entregueEm) {
          const ini = Date.parse(p.despachadoEm || p.criadoEm);
          const fim = Date.parse(p.entregueEm);
          if (Number.isFinite(ini) && Number.isFinite(fim) && fim >= ini) {
            somaMinutos += (fim - ini) / 60000;
            qtdComTempo += 1;
          }
        }
      });

      const devolucoesCount = pedidosPeriodoEnt.filter(
        (p) => p.status === 'DEVOLVIDO_CORRECAO' || p.devolvidoParaCorrecao
      ).length;

      const turnosEnt = turnosLista.filter(
        (t) => t.entregadorId === ent.id && dentroDoPeriodo(t.dataHoraAbertura)
      );
      const kmRodados = turnosEnt.reduce((acc, t) => {
        if (typeof t.kmRodados === 'number') return acc + t.kmRodados;
        if (typeof t.kmFinal === 'number' && typeof t.kmInicial === 'number') {
          return acc + Math.max(0, t.kmFinal - t.kmInicial);
        }
        return acc;
      }, 0);

      const fechamentosEnt = fechamentosLista.filter(
        (f) => f.entregadorId === ent.id && dentroDoPeriodo(f.data)
      );
      const quebraCaixaTotal = fechamentosEnt.reduce((acc, f) => acc + (Number(f.diferenca) || 0), 0);

      return {
        id: ent.id,
        nome: ent.nome,
        veiculo: ent.veiculo,
        totalEntregas: concluidosOuEntregues.length,
        emRotaCount: pedidosPeriodoEnt.filter((p) => p.status === 'EM_ROTA').length,
        faturamentoTotal,
        totalDinheiro,
        cascosP13,
        cascosP20L,
        kmRodados,
        tempoMedioMin: qtdComTempo > 0 ? Math.round(somaMinutos / qtdComTempo) : null,
        devolucoesCount,
        quebraCaixaTotal,
      };
    });
  }, [entregadores, pedidosFiltradosPeriodo, turnosLista, fechamentosLista, dentroDoPeriodo]);

  const exportarCSV = () => {
    const cabecalho = [
      'Codigo',
      'Data_Hora',
      'Cliente',
      'Telefone',
      'Endereco',
      'Bairro',
      'Status',
      'Entregador',
      'Forma_Pagamento',
      'Subtotal',
      'Taxa_Entrega',
      'Desconto',
      'Total',
      'Itens_Descricao',
    ];

    const escaparCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const linhas = pedidosFiltradosPeriodo.map((p) => {
      const itensStr = p.itens.map((it) => `${it.quantidade}x ${nomeItemComCodigo(it)}`).join(' | ');
      const formaStr =
        p.pagamentosRealizados && p.pagamentosRealizados.length > 0
          ? p.pagamentosRealizados.map((pg) => `${pg.forma}:${pg.valor.toFixed(2)}`).join(' + ')
          : p.pagamentosPrevistos && p.pagamentosPrevistos.length > 0
          ? p.pagamentosPrevistos.map((pg) => `${pg.forma}:${pg.valor.toFixed(2)}`).join(' + ')
          : p.formaPagamentoRealizada || p.formaPagamentoPrevista;
      return [
        p.codigo,
        new Date(p.criadoEm).toLocaleString('pt-BR'),
        escaparCsv(p.cliente?.nome || ''),
        escaparCsv(p.cliente?.telefone || ''),
        escaparCsv(`${p.cliente?.endereco || ''}, ${p.cliente?.numero || ''}`),
        escaparCsv(p.cliente?.bairroNome || ''),
        p.status,
        escaparCsv(p.entregadorNome || 'Nenhum'),
        escaparCsv(formaStr),
        p.subtotal.toFixed(2),
        p.taxaEntrega.toFixed(2),
        p.desconto.toFixed(2),
        p.total.toFixed(2),
        escaparCsv(itensStr),
      ].join(';');
    });

    const conteudoCSV = '\uFEFF' + [cabecalho.join(';'), ...linhas].join('\n');
    const blob = new Blob([conteudoCSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `relatorio_vendas_${periodo}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <div className="flex items-center gap-2">
          <div className="inline-flex bg-slate-800 p-0.5 rounded-xl border border-slate-700 text-xs font-bold text-slate-300 shrink-0">
            {(['hoje', 'ontem', '7dias', 'mes', 'todos'] as PeriodoFiltro[]).map((p) => {
              const labels: Record<PeriodoFiltro, string> = {
                hoje: 'Hoje',
                ontem: 'Ontem',
                '7dias': '7D',
                mes: 'Mês',
                todos: 'Todos',
              };
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriodo(p)}
                  className={`px-2 py-1 rounded-lg text-xs transition-all ${
                    periodo === p
                      ? 'bg-blue-600 text-white shadow-xs font-black'
                      : 'text-slate-400 hover:text-white hover:bg-slate-700/60'
                  }`}
                >
                  {labels[p]}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={exportarCSV}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-xs active:scale-95 shrink-0 cursor-pointer"
            title="Exportar pedidos do período em CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>
        </div>
      </TopBarActions>

      {/* KPI CARDS (apenas ENTREGUE / CONCLUIDO para faturamento) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Faturamento Realizado</span>
            <div className="h-7 w-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900">
              R$ {kpis.totalVendas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
            <div className="flex items-center gap-1 mt-1 text-[11px] text-slate-500 font-medium">
              <span>{kpis.totalPedidosValidos} entregues/conc.</span>
              <span>•</span>
              <span className="text-emerald-700 font-bold">Ticket R$ {kpis.ticketMedio.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Entregas Realizadas</span>
            <div className="h-7 w-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-slate-900">{kpis.concluidos + kpis.entregues}</span>
              <span className="text-xs text-slate-500 font-bold">/ {kpis.totalPedidosCount} pedidos</span>
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-[11px]">
              <span className="text-sky-600 font-bold">{kpis.emRota} rota</span>
              <span>•</span>
              <span className="text-amber-600 font-bold">{kpis.pendentes} base</span>
              <span>•</span>
              <span className="text-rose-600 font-bold">{kpis.cancelados} canc.</span>
            </div>
          </div>
        </div>

        {temVasilhames ? (
          <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cascos Recolhidos</span>
              <div className="h-7 w-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                <Layers className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2">
              <div className="flex items-baseline gap-2">
                <span className="text-xl sm:text-2xl font-black text-slate-900">
                  {kpis.cascosP13Recolhidos + kpis.cascosP20LRecolhidos + kpis.cascosP45Recolhidos}
                </span>
                <span className="text-xs text-amber-700 font-bold">vasilhames</span>
              </div>
              <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-600 font-medium">
                <span>P13: <strong>{kpis.cascosP13Recolhidos}</strong></span>
                <span>•</span>
                <span>20L: <strong>{kpis.cascosP20LRecolhidos}</strong></span>
                {kpis.cascosP45Recolhidos > 0 && (
                  <>
                    <span>•</span>
                    <span>P45: <strong>{kpis.cascosP45Recolhidos}</strong></span>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Itens Entregues</span>
              <div className="h-7 w-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                <Layers className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2">
              <span className="text-xl sm:text-2xl font-black text-slate-900">{kpis.totalItensVendidos}</span>
              <span className="text-xs text-amber-700 font-bold ml-1.5">unidades</span>
            </div>
          </div>
        )}

        <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              {dreCompleto ? 'Lucro Líquido (DRE)' : 'Dinheiro Faturado'}
            </span>
            <div className="h-7 w-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            {dreCompleto ? (
              <>
                <span className={`text-xl sm:text-2xl font-black ${dreCompleto.lucroLiquido >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  R$ {dreCompleto.lucroLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                <div className="text-[11px] text-slate-500 font-medium mt-1">
                  Margem Líq.: <strong>{dreCompleto.margemLiquidaPercent.toFixed(1)}%</strong> • CMV R$ {dreCompleto.cmvEstimado.toFixed(0)}
                </div>
              </>
            ) : (
              <>
                <span className="text-xl sm:text-2xl font-black text-slate-900">
                  R$ {kpis.porFormaPagamento.DINHEIRO.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 font-medium">
                  <span>PIX: <strong>R$ {kpis.porFormaPagamento.PIX.total.toFixed(0)}</strong></span>
                  <span>•</span>
                  <span>Cartões: <strong>R$ {(kpis.porFormaPagamento.CARTAO_DEBITO.total + kpis.porFormaPagamento.CARTAO_CREDITO.total).toFixed(0)}</strong></span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {secao === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Evolução do Faturamento Realizado por Horário</h3>
                  <p className="text-[11px] text-slate-500">Apenas pedidos entregues e concluídos</p>
                </div>
                <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">Faturamento (R$)</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dadosVendasPorHora} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="corFaturamento" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="hora" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} tickFormatter={(v) => `R$${v}`} />
                    <Tooltip
                      formatter={(val: any, name: string) => [
                        name === 'faturamento' ? `R$ ${Number(val).toFixed(2)}` : val,
                        name === 'faturamento' ? 'Faturamento' : 'Pedidos',
                      ]}
                      contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px', border: 'none' }}
                    />
                    <Area type="monotone" dataKey="faturamento" stroke="#2563eb" strokeWidth={2.5} fillOpacity={1} fill="url(#corFaturamento)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Distribuição por Forma de Pagamento</h3>
                <p className="text-[11px] text-slate-500">Participação real dos pedidos concluídos</p>
              </div>
              <div className="h-52 w-full my-auto">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={dadosMeiosPagamento} cx="50%" cy="50%" innerRadius={50} outerRadius={75} paddingAngle={3} dataKey="valor">
                      {dadosMeiosPagamento.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => [`R$ ${Number(val).toFixed(2)}`, 'Total']}
                      contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px', border: 'none' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-100 text-[10px]">
                {dadosMeiosPagamento.map((d) => (
                  <div key={d.name} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }}></span>
                    <span className="text-slate-600 truncate">{d.name}:</span>
                    <strong className="text-slate-900 ml-auto">R$ {d.valor.toFixed(0)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`${temDelivery ? '' : 'lg:col-span-2 '}bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs`}>
              <div className="mb-3">
                <h3 className="font-bold text-sm text-slate-900">Faturamento por Categoria de Produto</h3>
                <p className="text-[11px] text-slate-500">Volume financeiro gerado por linha de produtos</p>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dadosPorCategoria} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="nome" stroke="#94a3b8" fontSize={9} tickLine={false} interval={0} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} tickFormatter={(v) => `R$${v}`} />
                    <Tooltip
                      formatter={(val: any) => [`R$ ${Number(val).toFixed(2)}`, 'Faturamento']}
                      contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px', border: 'none' }}
                    />
                    <Bar dataKey="faturamento" radius={[4, 4, 0, 0]}>
                      {dadosPorCategoria.map((entry, index) => (
                        <Cell key={`bar-${index}`} fill={entry.cor} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {temDelivery && (
              <div className="bg-[#eaecf0] rounded-xl p-4 border border-slate-200 shadow-xs">
                <div className="mb-3">
                  <h3 className="font-bold text-sm text-slate-900">Demanda por Bairro de Entrega</h3>
                  <p className="text-[11px] text-slate-500">Bairros com maior concentração de faturamento</p>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={dadosPorBairro.slice(0, 6)} margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" stroke="#94a3b8" fontSize={10} tickFormatter={(v) => `R$${v}`} />
                      <YAxis dataKey="bairro" type="category" stroke="#475569" fontSize={10} width={90} tickLine={false} />
                      <Tooltip
                        formatter={(val: any) => [`R$ ${Number(val).toFixed(2)}`, 'Faturamento']}
                        contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px', border: 'none' }}
                      />
                      <Bar dataKey="faturamento" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 2: PRODUTIVIDADE ENRIQUECIDA DOS ENTREGADORES */}
      {secao === 'entregadores' && (
        <div className="bg-[#eaecf0] rounded-xl shadow-xs border border-slate-200 p-4 space-y-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900">Produtividade, KM, Tempo Médio e Auditoria de Caixa</h3>
            <p className="text-xs text-slate-500">
              Cruzamento de entregas concluídas com jornadas/odômetro, tempo de rota, devoluções e quebras de caixa.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {dadosProdutividadeEntregadores.map((ent) => (
              <div key={ent.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-9 w-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{ent.nome}</h4>
                      <p className="text-[11px] text-slate-500">{ent.veiculo}</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                    {ent.totalEntregas} entregas
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs">
                  <div className="bg-white p-2 rounded border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold block">Faturamento</span>
                    <strong className="text-slate-900 text-sm">R$ {ent.faturamentoTotal.toFixed(2)}</strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold block">Em Dinheiro</span>
                    <strong className="text-emerald-700 text-sm">R$ {ent.totalDinheiro.toFixed(2)}</strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold flex items-center gap-1">
                      <Gauge className="w-3 h-3 text-blue-500" /> KM Rodados
                    </span>
                    <strong className="text-slate-900 font-mono">{ent.kmRodados.toFixed(1)} km</strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold flex items-center gap-1">
                      <Clock className="w-3 h-3 text-amber-500" /> Tempo Médio
                    </span>
                    <strong className="text-slate-900 font-mono">
                      {ent.tempoMedioMin !== null ? `${ent.tempoMedioMin} min` : '--'}
                    </strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold flex items-center gap-1">
                      <RotateCcw className="w-3 h-3 text-rose-500" /> Devoluções
                    </span>
                    <strong className={`font-mono ${ent.devolucoesCount > 0 ? 'text-rose-700' : 'text-slate-700'}`}>
                      {ent.devolucoesCount}
                    </strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold block">Quebra / Dif. Caixa</span>
                    <strong
                      className={`font-mono ${
                        ent.quebraCaixaTotal < 0
                          ? 'text-rose-700'
                          : ent.quebraCaixaTotal > 0
                          ? 'text-blue-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {ent.quebraCaixaTotal === 0 ? 'R$ 0,00' : `R$ ${ent.quebraCaixaTotal.toFixed(2)}`}
                    </strong>
                  </div>
                  {temVasilhames && (
                    <>
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <span className="text-[10px] text-slate-500 font-bold block">Cascos P13</span>
                        <strong className="text-amber-800">{ent.cascosP13} un</strong>
                      </div>
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <span className="text-[10px] text-slate-500 font-bold block">Galões 20L</span>
                        <strong className="text-sky-800">{ent.cascosP20L} un</strong>
                      </div>
                    </>
                  )}
                </div>

                {ent.emRotaCount > 0 && (
                  <div className="bg-sky-50 border border-sky-200 p-2 rounded text-[11px] text-sky-800 font-bold flex items-center justify-between">
                    <span>Atualmente em rota:</span>
                    <span>{ent.emRotaCount} pedido(s)</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 3: DRE GERENCIAL COMPLETO & CONCILIAÇÃO */}
      {secao === 'financeiro' && (
        <div className="bg-[#eaecf0] rounded-xl shadow-xs border border-slate-200 p-4 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-base text-slate-900">DRE Gerencial Completo & Conciliação de Caixa</h3>
              <p className="text-xs text-slate-500">
                Receita realizada (Entregues/Concluídos), CMV estimado, despesas operacionais/frota e lucro líquido.
              </p>
            </div>
            {dreCompleto && (dreCompleto.produtosSemCustoCount || 0) > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                ⚠️ {dreCompleto.produtosSemCustoCount} produto(s) vendidos sem Preço de Custo cadastrado
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 1. DRE Completo */}
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-2.5">
              <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-2">
                1. Demonstrativo de Resultado (DRE)
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-700">(+) Receita Bruta (Entregues/Concluídos)</span>
                  <span className="font-bold text-slate-900">
                    R$ {(dreCompleto ? dreCompleto.receitaBruta : kpis.totalVendas + kpis.totalDescontos).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>(-) Descontos e Cupons</span>
                  <span className="font-bold">
                    - R$ {(dreCompleto ? dreCompleto.descontosECupons : kpis.totalDescontos).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>(-) Cashback Concedido</span>
                  <span className="font-bold">- R$ {(dreCompleto?.cashbackConcedido ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900">
                  <span>(=) Receita Líquida</span>
                  <span>R$ {(dreCompleto ? dreCompleto.receitaLiquida : kpis.totalVendas).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>(-) CMV Estimado (Custo dos Produtos)</span>
                  <span className="font-bold">- R$ {(dreCompleto?.cmvEstimado ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900">
                  <span>(=) Lucro Bruto ({(dreCompleto?.margemBrutaPercent ?? 0).toFixed(1)}%)</span>
                  <span>R$ {(dreCompleto?.lucroBruto ?? kpis.totalVendas).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-700">
                  <span>(-) Despesas Contas a Pagar</span>
                  <span className="font-bold">- R$ {(dreCompleto?.despesasContasPagar ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-700">
                  <span>(-) Despesas Frota (Combustível / Manut.)</span>
                  <span className="font-bold">- R$ {(dreCompleto?.despesasFrota ?? 0).toFixed(2)}</span>
                </div>
                <div
                  className={`flex justify-between pt-2 border-t-2 border-slate-300 text-sm font-black ${
                    (dreCompleto?.lucroLiquido ?? kpis.totalVendas) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  <span>(=) LUCRO LÍQUIDO ({(dreCompleto?.margemLiquidaPercent ?? 0).toFixed(1)}%)</span>
                  <span>R$ {(dreCompleto?.lucroLiquido ?? kpis.totalVendas).toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* 2. Conciliação de Canais de Pagamento (Soma Real) */}
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-2">
                2. Conciliação Real por Meio de Recebimento
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    Dinheiro em Espécie
                  </span>
                  <span className="font-bold text-slate-900">R$ {kpis.porFormaPagamento.DINHEIRO.total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span>
                    PIX
                  </span>
                  <span className="font-bold text-slate-900">R$ {kpis.porFormaPagamento.PIX.total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                    Cartão de Débito
                  </span>
                  <span className="font-bold text-slate-900">R$ {kpis.porFormaPagamento.CARTAO_DEBITO.total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
                    Cartão de Crédito
                  </span>
                  <span className="font-bold text-slate-900">R$ {kpis.porFormaPagamento.CARTAO_CREDITO.total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                    A Prazo (Fiado Clientes)
                  </span>
                  <span className="font-bold text-rose-700">R$ {kpis.porFormaPagamento.A_PRAZO_FIADO.total.toFixed(2)}</span>
                </div>
                {kpis.porFormaPagamento.VALE_PRE_PAGO.total > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-teal-500"></span>
                      Vale Pré-Pago
                    </span>
                    <span className="font-bold text-teal-700">R$ {kpis.porFormaPagamento.VALE_PRE_PAGO.total.toFixed(2)}</span>
                  </div>
                )}

                <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-black text-slate-950">
                  <span>TOTAL CONCILIADO</span>
                  <span>R$ {kpis.totalConciliado.toFixed(2)}</span>
                </div>
                {Math.abs(kpis.totalConciliado - kpis.totalVendas) > 0.05 && (
                  <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 p-2 rounded-lg">
                    Diferença de conciliação vs. total dos pedidos: R$ {(kpis.totalConciliado - kpis.totalVendas).toFixed(2)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3. Recebimentos de Fiado no Balcão */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700">
                3. Recebimentos de Fiado no Balcão (Quitação de Dívidas Anteriores)
              </h4>
              <span className="text-xs font-black text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                Total Recebido no Período: R$ {resumoRecebimentosFiado.total.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-[#eaecf0] p-2.5 rounded-lg border border-slate-200 flex justify-between items-center">
                <span className="text-slate-600 font-semibold">💵 Em Dinheiro:</span>
                <strong className="text-emerald-700">R$ {resumoRecebimentosFiado.dinheiro.toFixed(2)}</strong>
              </div>
              <div className="bg-[#eaecf0] p-2.5 rounded-lg border border-slate-200 flex justify-between items-center">
                <span className="text-slate-600 font-semibold">⚡ Via PIX:</span>
                <strong className="text-sky-700">R$ {resumoRecebimentosFiado.pix.toFixed(2)}</strong>
              </div>
              <div className="bg-[#eaecf0] p-2.5 rounded-lg border border-slate-200 flex justify-between items-center">
                <span className="text-slate-600 font-semibold">💳 Via Cartão:</span>
                <strong className="text-purple-700">R$ {resumoRecebimentosFiado.cartao.toFixed(2)}</strong>
              </div>
            </div>

            <DataTable
              rows={recebimentosFiadoPeriodo}
              rowKey={(r) => r.id}
              exportFilename="recebimentos-fiado"
              emptyMessage="Nenhum recebimento de fiado registrado no período selecionado."
              columns={[
                {
                  key: 'data',
                  label: 'Data/Hora',
                  type: 'date',
                  getter: (r) => r.criadoEm,
                  tdClassName: 'text-slate-600 dark:text-slate-300 font-mono whitespace-nowrap',
                  render: (r) => new Date(r.criadoEm).toLocaleString('pt-BR'),
                },
                {
                  key: 'cliente',
                  label: 'Cliente',
                  getter: (r) => r.clienteNome,
                  tdClassName: 'font-bold text-slate-800 dark:text-slate-100',
                  render: (r) => r.clienteNome,
                },
                {
                  key: 'forma',
                  label: 'Forma',
                  getter: (r) => String(r.formaPagamento).replace(/_/g, ' '),
                  tdClassName: 'font-semibold text-slate-700 dark:text-slate-200',
                  render: (r) => String(r.formaPagamento).replace(/_/g, ' '),
                },
                {
                  key: 'operador',
                  label: 'Operador',
                  getter: (r) => r.usuarioResponsavel,
                  tdClassName: 'text-slate-600 dark:text-slate-300',
                  render: (r) => r.usuarioResponsavel,
                },
                {
                  key: 'valorAbatido',
                  label: 'Valor Recebido',
                  type: 'currency',
                  align: 'right',
                  getter: (r) => Number(r.valorAbatido) || 0,
                  tdClassName: 'font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap',
                  render: (r) => `R$ ${Number(r.valorAbatido).toFixed(2)}`,
                },
                {
                  key: 'saldoAtual',
                  label: 'Saldo Restante',
                  type: 'currency',
                  align: 'right',
                  getter: (r) => Number(r.saldoAtual) || 0,
                  tdClassName: 'font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap',
                  render: (r) => `R$ ${Number(r.saldoAtual).toFixed(2)}`,
                },
              ] as DataTableColumn<any>[]}
            />
          </div>
        </div>
      )}
    </div>
  );
};
