import React, { useState, useEffect } from 'react';
import { MovimentacaoEstoque, Produto, TipoMovimentacaoEstoque, Usuario } from '../types';
import { formatarMoeda, formatarDataHora, imprimirReciboDevolucaoCasco } from '../lib/thermalPrinter';
import {
  Layers,
  Flame,
  Droplet,
  Truck,
  Users,
  Warehouse,
  Plus,
  Minus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  FileSpreadsheet,
  Search,
  Star,
  Package,
  Beer,
  X,
  History,
  ArrowDownRight,
  ArrowUpRight,
  ShieldCheck,
  ClipboardList,
} from 'lucide-react';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';

interface Props {
  produtos: Produto[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onEstoqueAtualizado: () => void;
}

export const EstoqueVasilhames: React.FC<Props> = ({
  produtos,
  usuarioLogado,
  activeTab = 'vasilhames',
  setActiveTab = () => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onEstoqueAtualizado,
}) => {
  const { toast } = useFeedback();
  const [balanco, setBalanco] = useState<any>(null);
  const [carregando, setCarregando] = useState(false);
  const [ajustandoId, setAjustandoId] = useState<string | null>(null);
  const [modalAjusteAberto, setModalAjusteAberto] = useState(false);
  const [subTab, setSubTab] = useState<'catalogo' | 'historico' | 'pendencias'>('catalogo');
  const [buscaEstoque, setBuscaEstoque] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<'TODOS' | 'GAS' | 'AGUA' | 'BEBIDAS' | 'CONVENIENCIA'>('TODOS');

  // Ledger / Histórico State
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoEstoque[]>([]);
  const [carregandoMovs, setCarregandoMovs] = useState(false);
  const [filtroTipoMov, setFiltroTipoMov] = useState<string>('TODOS');

  // Vales-Casco / Pendências com Clientes State
  const [pendenciasClientes, setPendenciasClientes] = useState<any[]>([]);
  const [carregandoPendencias, setCarregandoPendencias] = useState(false);
  const [buscaPendencia, setBuscaPendencia] = useState('');
  const [modalLiquidarAberto, setModalLiquidarAberto] = useState(false);
  const [pendenciaSelecionada, setPendenciaSelecionada] = useState<any | null>(null);
  const [qtdLiquidar, setQtdLiquidar] = useState(1);
  const [motivoLiquidar, setMotivoLiquidar] = useState('');
  const [imprimirReciboCasco, setImprimirReciboCasco] = useState(true);
  const [salvandoLiquidacao, setSalvandoLiquidacao] = useState(false);

  // Form State para Novo Ajuste / Entrada
  const [formProdutoId, setFormProdutoId] = useState<string>(produtos[0]?.id || '');
  const [formTipoMov, setFormTipoMov] = useState<TipoMovimentacaoEstoque>('ENTRADA');
  const [formQtdCheio, setFormQtdCheio] = useState<number>(10);
  const [formQtdVazio, setFormQtdVazio] = useState<number>(0);
  const [formMotivo, setFormMotivo] = useState<string>('');
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);

  const carregarBalanco = async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/vasilhames/balanco');
      if (res.ok) {
        const data = await res.json();
        setBalanco(data);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Falha ao carregar balanço de vasilhames.');
      }
    } catch (e: any) {
      toast.erro(e?.message || 'Erro de conexão ao carregar balanço de vasilhames.');
    } finally {
      setCarregando(false);
    }
  };

  const carregarMovimentacoes = async () => {
    setCarregandoMovs(true);
    try {
      const res = await fetch('/api/estoque/movimentacoes');
      if (res.ok) {
        const data = await res.json();
        setMovimentacoes(data);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Falha ao carregar histórico de movimentações.');
      }
    } catch (e: any) {
      toast.erro(e?.message || 'Erro de conexão ao carregar movimentações.');
    } finally {
      setCarregandoMovs(false);
    }
  };

  const carregarPendencias = async () => {
    setCarregandoPendencias(true);
    try {
      const res = await fetch('/api/vasilhames/pendencias-clientes');
      if (res.ok) {
        const data = await res.json();
        setPendenciasClientes(data);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Falha ao carregar pendências de vasilhames.');
      }
    } catch (e: any) {
      toast.erro(e?.message || 'Erro de conexão ao carregar pendências.');
    } finally {
      setCarregandoPendencias(false);
    }
  };

  useEffect(() => {
    carregarBalanco();
    carregarMovimentacoes();
    carregarPendencias();
  }, [produtos]);

  const handleLiquidarPendencia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendenciaSelecionada) return;

    setSalvandoLiquidacao(true);
    try {
      const res = await fetch('/api/vasilhames/liquidar-pendencia-cliente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: pendenciaSelecionada.clienteId,
          tipoVasilhame: pendenciaSelecionada.tipoVasilhame,
          quantidadeDevolvida: qtdLiquidar,
          motivo: motivoLiquidar || 'Devolução física de casco na base / portaria',
          usuarioResponsavel: usuarioLogado?.nome || 'Operador de Base',
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Não foi possível registrar a devolução do vasilhame.');
        return;
      }

      const snapshot = {
        clienteNome: pendenciaSelecionada.clienteNome,
        telefone: pendenciaSelecionada.telefone,
        tipoVasilhame: pendenciaSelecionada.tipoVasilhame,
        quantidadeDevolvida: qtdLiquidar,
        pendenteAnterior: Number(pendenciaSelecionada.quantidadePendente || 0),
        pendenteAtual: Math.max(0, Number(pendenciaSelecionada.quantidadePendente || 0) - qtdLiquidar),
        motivo: motivoLiquidar || 'Devolução física de casco na base / portaria',
        operador: usuarioLogado?.nome || 'Operador de Base',
      };
      setModalLiquidarAberto(false);
      setPendenciaSelecionada(null);
      setMotivoLiquidar('');
      toast.sucesso('Devolução de vale-casco registrada com sucesso!');
      onEstoqueAtualizado();
      await carregarBalanco();
      await carregarMovimentacoes();
      await carregarPendencias();
      if (imprimirReciboCasco) {
        imprimirReciboDevolucaoCasco(snapshot);
      }
    } catch (err: any) {
      toast.erro(err?.message || 'Erro de conexão ao liquidar pendência.');
    } finally {
      setSalvandoLiquidacao(false);
    }
  };

  const handleSalvarAjuste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProdutoId) return;

    setSalvandoAjuste(true);
    try {
      const res = await fetch('/api/estoque/ajustar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          produtoId: formProdutoId,
          tipoMovimentacao: formTipoMov,
          quantidadeCheio: formQtdCheio,
          quantidadeVazio: formQtdVazio,
          motivo: formMotivo || 'Ajuste manual registrado no módulo de estoque',
          usuarioResponsavel: usuarioLogado?.nome || 'Operador de Base',
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Não foi possível salvar o ajuste de estoque.');
        return;
      }

      setModalAjusteAberto(false);
      setFormMotivo('');
      toast.sucesso('Ajuste de estoque registrado!');
      onEstoqueAtualizado();
      await carregarBalanco();
      await carregarMovimentacoes();
    } catch (err: any) {
      toast.erro(err?.message || 'Erro de conexão ao salvar ajuste de estoque.');
    } finally {
      setSalvandoAjuste(false);
    }
  };

  const alterarEstoque = async (produto: Produto, campo: 'cheio' | 'vazio', delta: number) => {
    if (ajustandoId === produto.id) return;
    setAjustandoId(produto.id);
    try {
      const novoCheio = campo === 'cheio' ? Math.max(0, produto.estoqueCheio + delta) : produto.estoqueCheio;
      const novoVazio = campo === 'vazio' ? Math.max(0, produto.estoqueVazio + delta) : produto.estoqueVazio;

      const res = await fetch(`/api/produtos/${produto.id}/estoque`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          estoqueCheio: novoCheio,
          estoqueVazio: novoVazio,
        }),
      });

      if (res.ok) {
        onEstoqueAtualizado();
        await carregarBalanco();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Não foi possível ajustar o estoque deste item.');
      }
    } catch (e: any) {
      toast.erro(e?.message || 'Erro de conexão ao ajustar estoque.');
    } finally {
      setAjustandoId(null);
    }
  };

  const handleToggleFavorito = async (prodId: string) => {
    try {
      const res = await fetch(`/api/produtos/${prodId}/toggle-favorito`, {
        method: 'PUT',
      });
      if (res.ok) {
        onEstoqueAtualizado();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.erro(err.error || 'Falha ao atualizar favorito.');
      }
    } catch (e: any) {
      toast.erro(e?.message || 'Erro de conexão ao atualizar favorito.');
    }
  };

  const produtosFiltrados = produtos.filter((p) => {
    if (categoriaFiltro !== 'TODOS' && p.categoria !== categoriaFiltro) return false;
    if (buscaEstoque.trim()) {
      const q = buscaEstoque.toLowerCase().trim();
      const matchNome = p.nome.toLowerCase().includes(q);
      const matchCodigo = p.codigo.toLowerCase().includes(q);
      const matchMarca = (p.marca || '').toLowerCase().includes(q);
      const matchUnidade = (p.unidadeMedida || '').toLowerCase().includes(q);
      return matchNome || matchCodigo || matchMarca || matchUnidade;
    }
    return true;
  });

  const tabsVasilhames: TabItem<'catalogo' | 'historico' | 'pendencias'>[] = [
    { id: 'catalogo', label: 'Catálogo & Estoque Físico', icon: Package },
    { id: 'historico', label: 'Livro-Razão & Movimentações', badge: movimentacoes.length, icon: History },
    { id: 'pendencias', label: 'Vales-Casco & Pendências', badge: pendenciasClientes.length, icon: ClipboardList },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Controles de Estoque e Vasilhames Montados na Barra Superior */}
      <TopBarActions>
        {/* Barra de Busca de Estoque na TopBar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={buscaEstoque}
            onChange={(e) => setBuscaEstoque(e.target.value)}
            placeholder="Buscar produto, código..."
            className="w-36 sm:w-52 pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-800 border border-slate-700 focus:border-blue-500 text-white placeholder-slate-400 focus:outline-none transition-all shadow-inner"
          />
          {buscaEstoque && (
            <button
              onClick={() => setBuscaEstoque('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
            >
              ×
            </button>
          )}
        </div>

        {/* Botão Nova Entrada / Ajuste */}
        <button
          onClick={() => setModalAjusteAberto(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-all shadow-xs active:scale-95 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Ajuste / Entrada</span>
        </button>

        {/* Botão Atualizar */}
        <button
          onClick={() => {
            carregarBalanco();
            carregarMovimentacoes();
          }}
          title="Recarregar dados do estoque"
          className="p-1.5 rounded-xl border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shadow-2xs shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando || carregandoMovs ? 'animate-spin' : ''}`} />
        </button>
      </TopBarActions>

      {/* Overview Balance Cards (P13 & Água 20L) */}
      {balanco && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Card P13 */}
          <div className="bg-[#eaecf0] p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-500 text-white shadow-xs">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-sm">{balanco.p13.tipo}</h3>
                  <span className="text-[10px] text-slate-500">Patrimônio Ativo Total</span>
                </div>
              </div>
              <span className="text-lg font-black text-amber-700 font-mono">
                {balanco.p13.totalPatrimonio} un
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-emerald-700 font-bold text-[10px]">
                  <Warehouse className="w-3 h-3" /> Cheios Base
                </div>
                <div className="text-base font-black text-slate-900 font-mono">{balanco.p13.baseCheios}</div>
              </div>

              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-amber-700 font-bold text-[10px]">
                  <Layers className="w-3 h-3" /> Vazios Base
                </div>
                <div className="text-base font-black text-slate-900 font-mono">{balanco.p13.baseVazios}</div>
              </div>

              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-blue-700 font-bold text-[10px]">
                  <Truck className="w-3 h-3" /> Em Trânsito
                </div>
                <div className="text-base font-black text-slate-900 font-mono">
                  {balanco.p13.emTransitoEntregadores}
                </div>
              </div>

              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-rose-700 font-bold text-[10px]">
                  <Users className="w-3 h-3" /> C/ Clientes
                </div>
                <div className="text-base font-black text-slate-900 font-mono">{balanco.p13.pendenteClientes}</div>
              </div>
            </div>
          </div>

          {/* Card Água 20L */}
          <div className="bg-[#eaecf0] p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-blue-600 text-white shadow-xs">
                  <Droplet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-sm">{balanco.p20l.tipo}</h3>
                  <span className="text-[10px] text-slate-500">Patrimônio Ativo Total</span>
                </div>
              </div>
              <span className="text-lg font-black text-blue-700 font-mono">
                {balanco.p20l.totalPatrimonio} un
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-emerald-700 font-bold text-[10px]">
                  <Warehouse className="w-3 h-3" /> Cheios Base
                </div>
                <div className="text-base font-black text-slate-900 font-mono">{balanco.p20l.baseCheios}</div>
              </div>

              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-amber-700 font-bold text-[10px]">
                  <Layers className="w-3 h-3" /> Vazios Base
                </div>
                <div className="text-base font-black text-slate-900 font-mono">{balanco.p20l.baseVazios}</div>
              </div>

              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-blue-700 font-bold text-[10px]">
                  <Truck className="w-3 h-3" /> Em Trânsito
                </div>
                <div className="text-base font-black text-slate-900 font-mono">
                  {balanco.p20l.emTransitoEntregadores}
                </div>
              </div>

              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-rose-700 font-bold text-[10px]">
                  <Users className="w-3 h-3" /> C/ Clientes
                </div>
                <div className="text-base font-black text-slate-900 font-mono">
                  {balanco.p20l.pendenteClientes}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Navegação Oficial em Pílulas na Barra Superior */}
      <TopBarTabs>
        <SegmentedTabs
          tabs={tabsVasilhames}
          activeTab={subTab}
          onChange={(tab) => setSubTab(tab)}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {/* VIEW 1: Catálogo Geral de Produtos & Estoque */}
      {subTab === 'catalogo' && (
        <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-xs sm:text-sm">
                Catálogo Geral de Produtos & Estoque
              </h3>
              <p className="text-[11px] text-slate-500">
                Gerencie estoque físico, itens mais utilizados no PDV e sincronização ERP.
              </p>
            </div>

            {/* Categories Filters */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs overflow-x-auto">
              <button
                onClick={() => setCategoriaFiltro('TODOS')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  categoriaFiltro === 'TODOS' ? 'bg-[#eaecf0] text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Todos ({produtos.length})
              </button>
              <button
                onClick={() => setCategoriaFiltro('GAS')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  categoriaFiltro === 'GAS' ? 'bg-[#eaecf0] text-amber-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                Gás
              </button>
              <button
                onClick={() => setCategoriaFiltro('AGUA')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  categoriaFiltro === 'AGUA' ? 'bg-[#eaecf0] text-blue-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                Água
              </button>
              <button
                onClick={() => setCategoriaFiltro('BEBIDAS')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  categoriaFiltro === 'BEBIDAS' ? 'bg-[#eaecf0] text-indigo-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                Bebidas
              </button>
              <button
                onClick={() => setCategoriaFiltro('CONVENIENCIA')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  categoriaFiltro === 'CONVENIENCIA' ? 'bg-[#eaecf0] text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Conveniência
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaEstoque}
              onChange={(e) => setBuscaEstoque(e.target.value)}
              placeholder="Buscar por produto, marca, código ou medida..."
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-[#eaecf0] focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-xs text-slate-800 font-medium"
            />
            {buscaEstoque && (
              <button
                onClick={() => setBuscaEstoque('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-full"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold text-[11px]">
                  <th className="py-2 px-3 text-center">Destaque PDV</th>
                  <th className="py-2 px-3">Código / Produto</th>
                  <th className="py-2 px-3">Marca</th>
                  <th className="py-2 px-3">Unidade Medida</th>
                  <th className="py-2 px-3">Tipo Casco</th>
                  <th className="py-2 px-3 text-right">Preço Recarga</th>
                  <th className="py-2 px-3 text-right">Preço Completo</th>
                  <th className="py-2 px-3 text-center">Estoque Cheio (Base)</th>
                  <th className="py-2 px-3 text-center">Estoque Vazio (Base)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-[#eaecf0]">
                {produtosFiltrados.map((prod) => (
                  <tr key={prod.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-1.5 px-3 text-center">
                      <button
                        onClick={() => handleToggleFavorito(prod.id)}
                        className={`p-1 rounded-md transition-colors ${
                          prod.maisUtilizado
                            ? 'text-amber-500 bg-amber-50 hover:bg-amber-100'
                            : 'text-slate-300 hover:text-amber-500 hover:bg-slate-50'
                        }`}
                        title={prod.maisUtilizado ? 'Mais Utilizado no PDV (Clique para desmarcar)' : 'Marcar como Mais Utilizado'}
                      >
                        <Star className={`w-3.5 h-3.5 ${prod.maisUtilizado ? 'fill-amber-400' : ''}`} />
                      </button>
                    </td>
                    <td className="py-1.5 px-3">
                      <div className="font-bold text-slate-900 text-xs">{prod.nome}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{prod.codigo}</div>
                    </td>
                    <td className="py-1.5 px-3">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-700 text-[10px]">
                        {prod.marca || 'Conveniência'}
                      </span>
                    </td>
                    <td className="py-1.5 px-3">
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[10px]">
                        {prod.unidadeMedida || 'UN'}
                      </span>
                    </td>
                    <td className="py-1.5 px-3">
                      {prod.tipoVasilhame && prod.tipoVasilhame !== 'NENHUM' ? (
                        <span className="px-1.5 py-0.5 rounded font-mono font-bold text-[10px] bg-amber-100 text-amber-800">
                          {prod.tipoVasilhame}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-right font-black font-mono text-blue-700 text-xs">
                      {formatarMoeda(prod.precoRecarga)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-black font-mono text-amber-700 text-xs">
                      {prod.permiteVendaCasco ? formatarMoeda(prod.precoCompleto) : '--'}
                    </td>
                    {/* Estoque Cheio Counter */}
                    <td className="py-1.5 px-3 text-center">
                      <div className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-lg">
                        <button
                          disabled={ajustandoId === prod.id}
                          onClick={() => alterarEstoque(prod, 'cheio', -1)}
                          className="p-0.5 text-emerald-800 hover:bg-emerald-200 rounded disabled:opacity-40"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-black font-mono text-xs text-emerald-900 w-7 text-center">
                          {prod.estoqueCheio}
                        </span>
                        <button
                          disabled={ajustandoId === prod.id}
                          onClick={() => alterarEstoque(prod, 'cheio', 1)}
                          className="p-0.5 text-emerald-800 hover:bg-emerald-200 rounded disabled:opacity-40"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    {/* Estoque Vazio Counter */}
                    <td className="py-1.5 px-3 text-center">
                      {prod.tipoVasilhame !== 'NENHUM' ? (
                        <div className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-lg">
                          <button
                            disabled={ajustandoId === prod.id}
                            onClick={() => alterarEstoque(prod, 'vazio', -1)}
                            className="p-0.5 text-amber-800 hover:bg-amber-200 rounded disabled:opacity-40"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-black font-mono text-xs text-amber-900 w-7 text-center">
                            {prod.estoqueVazio}
                          </span>
                          <button
                            disabled={ajustandoId === prod.id}
                            onClick={() => alterarEstoque(prod, 'vazio', 1)}
                            className="p-0.5 text-amber-800 hover:bg-amber-200 rounded disabled:opacity-40"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: Livro-Razão & Histórico de Movimentações */}
      {subTab === 'historico' && (
        <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-xs sm:text-sm">
                Histórico & Livro-Razão de Movimentações
              </h3>
              <p className="text-[11px] text-slate-500">
                Auditoria contínua de entradas de fornecedores, saídas por vendas, retorno de rotas e ajustes.
              </p>
            </div>

            {/* Filter by Type */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
              {['TODOS', 'ENTRADA', 'SAIDA_VENDA', 'AJUSTE_MANUAL', 'DEVOLUCAO_AVARIA'].map((tipo) => (
                <button
                  key={tipo}
                  onClick={() => setFiltroTipoMov(tipo)}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    filtroTipoMov === tipo ? 'bg-[#eaecf0] text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tipo.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold text-[11px]">
                  <th className="py-2 px-3">Data / Hora</th>
                  <th className="py-2 px-3">Tipo Movimentação</th>
                  <th className="py-2 px-3">Produto</th>
                  <th className="py-2 px-3 text-center">Cheios (Qtd / Saldo)</th>
                  <th className="py-2 px-3 text-center">Vazios (Qtd / Saldo)</th>
                  <th className="py-2 px-3">Responsável / Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-[#eaecf0]">
                {movimentacoes
                  .filter((m) => filtroTipoMov === 'TODOS' || m.tipoMovimentacao === filtroTipoMov)
                  .map((mov) => {
                    const isEntrada = mov.tipoMovimentacao === 'ENTRADA' || mov.tipoMovimentacao === 'CANCELAMENTO_ESTORNO';
                    return (
                      <tr key={mov.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600">
                          {formatarDataHora(mov.timestamp)}
                        </td>
                        <td className="py-1.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                              mov.tipoMovimentacao === 'ENTRADA'
                                ? 'bg-emerald-100 text-emerald-800'
                                : mov.tipoMovimentacao === 'SAIDA_VENDA'
                                ? 'bg-blue-100 text-blue-800'
                                : mov.tipoMovimentacao === 'DEVOLUCAO_AVARIA'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {mov.tipoMovimentacao.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-1.5 px-3">
                          <div className="font-bold text-slate-900">{mov.produtoNome}</div>
                          {mov.tipoVasilhame && (
                            <span className="text-[10px] text-slate-400 font-mono">Casco: {mov.tipoVasilhame}</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-center font-mono">
                          <span
                            className={`font-black ${
                              isEntrada ? 'text-emerald-700' : 'text-slate-800'
                            }`}
                          >
                            {mov.quantidadeCheio > 0 ? (isEntrada ? `+${mov.quantidadeCheio}` : `-${mov.quantidadeCheio}`) : '0'}
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            (Saldo: {mov.estoqueCheioAtual})
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-center font-mono">
                          <span className="font-black text-amber-700">
                            {mov.quantidadeVazio > 0 ? `${mov.quantidadeVazio}` : '0'}
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            (Saldo: {mov.estoqueVazioAtual})
                          </span>
                        </td>
                        <td className="py-1.5 px-3">
                          <div className="font-semibold text-slate-800 text-xs">
                            {mov.usuarioResponsavel || mov.entregadorNome || 'Sistema'}
                          </div>
                          <div className="text-[10px] text-slate-500 italic">
                            {mov.motivo || (mov.pedidoCodigo ? `Ref. Pedido #${mov.pedidoCodigo}` : '-')}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: Vales-Casco & Vasilhames Pendentes com Clientes */}
      {subTab === 'pendencias' && (
        <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-rose-600" />
                <h3 className="font-black text-slate-900 text-xs sm:text-sm">
                  Vales-Casco & Vasilhames Retornáveis em Poder de Clientes
                </h3>
              </div>
              <p className="text-[11px] text-slate-500">
                Acompanhe clientes que não entregaram o vasilhame na baixa da entrega (vale-casco / débito em ficha) e liquide quando devolverem na base.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={carregarPendencias}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoPendencias ? 'animate-spin' : ''}`} />
                <span>Atualizar Ficha</span>
              </button>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 bg-rose-50/70 rounded-xl border border-rose-200/60">
              <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wide block">Clientes c/ Casco</span>
              <span className="text-xl font-black text-rose-900 font-mono">
                {new Set(pendenciasClientes.map(p => p.clienteId)).size}
              </span>
            </div>
            <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200/60">
              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wide block">Botijões P13 Pendentes</span>
              <span className="text-xl font-black text-amber-900 font-mono">
                {pendenciasClientes.filter(p => p.tipoVasilhame === 'P13').reduce((acc, curr) => acc + (curr.quantidadePendente || 0), 0)}
              </span>
            </div>
            <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200/60">
              <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wide block">Galões 20L Pendentes</span>
              <span className="text-xl font-black text-blue-900 font-mono">
                {pendenciasClientes.filter(p => p.tipoVasilhame === 'P20L').reduce((acc, curr) => acc + (curr.quantidadePendente || 0), 0)}
              </span>
            </div>
            <div className="p-3 bg-slate-100/70 rounded-xl border border-slate-200/60">
              <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wide block">Total de Cascos</span>
              <span className="text-xl font-black text-slate-800 font-mono">
                {pendenciasClientes.reduce((acc, curr) => acc + (curr.quantidadePendente || 0), 0)}
              </span>
            </div>
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaPendencia}
              onChange={(e) => setBuscaPendencia(e.target.value)}
              placeholder="Buscar cliente por nome, telefone ou tipo de vasilhame..."
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-[#eaecf0] focus:ring-2 focus:ring-rose-500 focus:outline-hidden text-xs text-slate-800 font-medium"
            />
            {buscaPendencia && (
              <button
                onClick={() => setBuscaPendencia('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Table / List */}
          {pendenciasClientes.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200/60 space-y-2">
              <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="font-bold text-slate-800 text-sm">Nenhum vale-casco pendente com clientes</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Todos os pedidos entregues tiveram seus cascos recolhidos em 100% ou não possuem vasilhames retornáveis pendentes no momento.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold text-[11px]">
                    <th className="py-2 px-3">Cliente</th>
                    <th className="py-2 px-3">Tipo de Casco</th>
                    <th className="py-2 px-3 text-center">Qtd. Pendente</th>
                    <th className="py-2 px-3">Pedidos / Origem</th>
                    <th className="py-2 px-3">Última Ocorrência</th>
                    <th className="py-2 px-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-[#eaecf0]">
                  {pendenciasClientes
                    .filter((p) => {
                      if (!buscaPendencia.trim()) return true;
                      const q = buscaPendencia.toLowerCase().trim();
                      return (
                        p.clienteNome.toLowerCase().includes(q) ||
                        (p.telefone || '').includes(q) ||
                        p.tipoVasilhame.toLowerCase().includes(q)
                      );
                    })
                    .map((pend, idx) => (
                      <tr key={`${pend.clienteId}-${pend.tipoVasilhame}-${idx}`} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-1.5 px-3">
                          <div className="font-bold text-slate-900 text-xs">{pend.clienteNome}</div>
                          {pend.telefone && (
                            <div className="text-[10px] text-slate-500 font-mono">{pend.telefone}</div>
                          )}
                          {pend.endereco && (
                            <div className="text-[10px] text-slate-400 truncate max-w-xs">{pend.endereco}</div>
                          )}
                        </td>
                        <td className="py-1.5 px-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-black text-[11px] ${
                              pend.tipoVasilhame === 'P13'
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : pend.tipoVasilhame === 'P20L'
                                ? 'bg-blue-100 text-blue-900 border border-blue-300'
                                : 'bg-slate-100 text-slate-800 border border-slate-300'
                            }`}
                          >
                            {pend.tipoVasilhame === 'P13' ? (
                              <Flame className="w-3 h-3 text-amber-600" />
                            ) : (
                              <Droplet className="w-3 h-3 text-blue-600" />
                            )}
                            {pend.tipoVasilhame === 'P13'
                              ? 'Botijão P13'
                              : pend.tipoVasilhame === 'P20L'
                              ? 'Galão Água 20L'
                              : `Vasilhame ${pend.tipoVasilhame}`}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-7 px-2 py-0.5 rounded-md font-mono font-black text-xs bg-rose-100 text-rose-800 border border-rose-300">
                            {pend.quantidadePendente} un
                          </span>
                        </td>
                        <td className="py-1.5 px-3">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {pend.pedidosAfetados && pend.pedidosAfetados.length > 0 ? (
                              pend.pedidosAfetados.map((num: string, pIdx: number) => (
                                <span key={pIdx} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold">
                                  #{num}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400 text-[10px]">Histórico PDV</span>
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-3 text-slate-500 font-mono text-[10px]">
                          {pend.dataUltimaOcorrencia ? formatarDataHora(pend.dataUltimaOcorrencia) : '-'}
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          <button
                            onClick={() => {
                              setPendenciaSelecionada(pend);
                              setQtdLiquidar(pend.quantidadePendente || 1);
                              setMotivoLiquidar(`Devolução de vale-casco na base - Cliente: ${pend.clienteNome}`);
                              setModalLiquidarAberto(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs transition-colors"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Receber na Base</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal de Liquidação / Recebimento de Casco na Base */}
      {modalLiquidarAberto && pendenciaSelecionada && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#eaecf0] rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-emerald-800 font-black text-sm">
                <Warehouse className="w-4 h-4 text-emerald-600" />
                <span>Receber Devolução de Casco na Base</span>
              </div>
              <button
                onClick={() => setModalLiquidarAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-1">
              <div className="font-bold text-emerald-900">
                Cliente: <span className="font-normal">{pendenciaSelecionada.clienteNome}</span>
              </div>
              <div className="text-emerald-800">
                Tipo: <strong>{pendenciaSelecionada.tipoVasilhame}</strong> | Saldo Pendente:{' '}
                <strong className="text-rose-700">{pendenciaSelecionada.quantidadePendente} un</strong>
              </div>
              <p className="text-[11px] text-emerald-700 pt-1">
                Ao confirmar, o estoque físico de <strong>vazios na base</strong> aumentará automaticamente e o débito na ficha do cliente será abatido.
              </p>
            </div>

            <form onSubmit={handleLiquidarPendencia} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Quantidade Devolvida Física (unidades):
                </label>
                <input
                  type="number"
                  min="1"
                  max={pendenciaSelecionada.quantidadePendente}
                  value={qtdLiquidar}
                  onChange={(e) => setQtdLiquidar(Math.min(pendenciaSelecionada.quantidadePendente, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full p-2.5 rounded-lg border border-emerald-300 font-mono font-black text-base text-emerald-900 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Motivo / Observação da Devolução:
                </label>
                <input
                  type="text"
                  value={motivoLiquidar}
                  onChange={(e) => setMotivoLiquidar(e.target.value)}
                  placeholder="Ex: Entregue no balcão da distribuidora pelo cliente"
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={imprimirReciboCasco}
                  onChange={(e) => setImprimirReciboCasco(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>🖨️ Imprimir comprovante térmico de devolução do casco</span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalLiquidarAberto(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoLiquidacao}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{salvandoLiquidacao ? 'Registrando...' : 'Confirmar Devolução'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Novo Ajuste / Entrada Manual de Vasilhames e Gás */}
      {modalAjusteAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#eaecf0] rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-emerald-800 font-black text-sm">
                <Warehouse className="w-4 h-4 text-emerald-600" />
                <span>Nova Entrada / Ajuste de Estoque</span>
              </div>
              <button
                onClick={() => setModalAjusteAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarAjuste} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Produto:</label>
                <select
                  value={formProdutoId}
                  onChange={(e) => setFormProdutoId(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 font-bold text-slate-800"
                  required
                >
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} (Cheios: {p.estoqueCheio} | Vazios: {p.estoqueVazio})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tipo de Movimentação:</label>
                <select
                  value={formTipoMov}
                  onChange={(e) => setFormTipoMov(e.target.value as TipoMovimentacaoEstoque)}
                  className="w-full p-2 rounded-lg border border-slate-300 font-bold text-slate-800"
                >
                  <option value="ENTRADA">Entrada de Carga (Fornecedor / Envasadora)</option>
                  <option value="AJUSTE_MANUAL">Ajuste Manual de Inventário (Contagem)</option>
                  <option value="DEVOLUCAO_AVARIA">Descarte / Vasilhame Avariado</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-emerald-800 mb-1">Qtd. Cheios:</label>
                  <input
                    type="number"
                    min="0"
                    value={formQtdCheio}
                    onChange={(e) => setFormQtdCheio(Number(e.target.value) || 0)}
                    className="w-full p-2 rounded-lg border border-emerald-300 font-mono font-black text-sm text-emerald-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-amber-800 mb-1">Qtd. Vazios:</label>
                  <input
                    type="number"
                    min="0"
                    value={formQtdVazio}
                    onChange={(e) => setFormQtdVazio(Number(e.target.value) || 0)}
                    className="w-full p-2 rounded-lg border border-amber-300 font-mono font-black text-sm text-amber-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo / Nota Fiscal / Observação:</label>
                <input
                  type="text"
                  value={formMotivo}
                  onChange={(e) => setFormMotivo(e.target.value)}
                  placeholder="Ex: Carga NF-e 4589 Ultragaz / Troca de lote..."
                  className="w-full p-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAjusteAberto(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAjuste}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{salvandoAjuste ? 'Salvando...' : 'Confirmar Registro'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
