import React, { useState, useEffect } from 'react';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { DataTableFooter, TABLE_TD_CLASS, TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS, TableEmptyRow } from './DataTable';
import { useExcelGrid } from '../lib/excelGrid';
import {
  Boxes,
  Package,
  Plus,
  Minus,
  Search,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  X,
  ArrowRight,
  ClipboardList,
  History,
  AlertTriangle,
  Warehouse,
  ShoppingCart,
  ClipboardCheck,
  Eye,
  EyeOff,
  Trash2,
} from 'lucide-react';
import {
  Produto,
  Usuario,
  MovimentacaoEstoque,
  TipoMovimentacaoEstoque,
  CompraEstoque,
  FormaPagamento,
} from '../types';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions } from './TopBarPortal';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';
import { nomeItemComCodigo, rotuloProduto } from '../lib/produto';
import { useFeedback } from './FeedbackSystem';

interface Props {
  produtos: Produto[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onEstoqueAtualizado?: () => void;
}

type ModoVisaoEstoque = 'grade' | 'historico' | 'compra' | 'inventario';

interface ItemRascunhoCompra {
  produtoId: string;
  quantidadeCheio: number;
  quantidadeVazioDevolvido: number;
  custoUnitario: number;
}

export const EstoqueGeralModulo: React.FC<Props> = ({
  produtos,
  usuarioLogado,
  activeTab = 'estoque',
  setActiveTab = (_tab?: MainTab) => {},
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onEstoqueAtualizado,
}) => {
  const { toast } = useFeedback();
  const [busca, setBusca] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [modoVisao, setModoVisao] = useState<ModoVisaoEstoque>('grade');

  // Modal Movimentação Avulsa
  const [modalAberto, setModalAberto] = useState(false);
  const [produtoMovimento, setProdutoMovimento] = useState<Produto | null>(null);
  const [tipoMovimento, setTipoMovimento] = useState<TipoMovimentacaoEstoque>('ENTRADA');
  const [quantidadeMovimento, setQuantidadeMovimento] = useState<number>(1);
  const [motivoMovimento, setMotivoMovimento] = useState('');
  const [salvandoMovimento, setSalvandoMovimento] = useState(false);
  const [erroModalMovimento, setErroModalMovimento] = useState<string | null>(null);

  // Histórico de movimentações
  const [historicoMovimentos, setHistoricoMovimentos] = useState<MovimentacaoEstoque[]>([]);

  // Entrada de Compra (Carga)
  const [comprasHistorico, setComprasHistorico] = useState<CompraEstoque[]>([]);
  const [fornecedorNome, setFornecedorNome] = useState('');
  const [numeroReferencia, setNumeroReferencia] = useState('');
  const [formaPagamentoCompra, setFormaPagamentoCompra] = useState<FormaPagamento>('PIX');
  const [gerarContaPagar, setGerarContaPagar] = useState(true);
  const [dataVencimentoCompra, setDataVencimentoCompra] = useState(() => new Date().toISOString().slice(0, 10));
  const [observacoesCompra, setObservacoesCompra] = useState('');
  const [itensCompra, setItensCompra] = useState<ItemRascunhoCompra[]>([]);
  const [salvandoCompra, setSalvandoCompra] = useState(false);

  // Inventário Cíclico (Contagem Cega)
  const [ocultarSaldoSistema, setOcultarSaldoSistema] = useState(true);
  const [contagensCheio, setContagensCheio] = useState<Record<string, string>>({});
  const [contagensVazio, setContagensVazio] = useState<Record<string, string>>({});
  const [obsInventario, setObsInventario] = useState('');
  const [salvandoInventario, setSalvandoInventario] = useState(false);
  const [resultadoInventario, setResultadoInventario] = useState<{
    totalConferidos: number;
    totalDivergencias: number;
    ajustes: Array<{
      produtoId: string;
      produtoNome: string;
      cheioSistema: number;
      cheioContado: number;
      diferencaCheio: number;
      vazioSistema: number;
      vazioContado: number;
      diferencaVazio: number;
    }>;
  } | null>(null);

  const carregarHistorico = async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/estoque/movimentacoes?limit=100');
      if (res.ok) {
        const data = await res.json();
        setHistoricoMovimentos(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Erro ao carregar movimentações:', err);
    } finally {
      setCarregando(false);
    }
  };

  const podeVerComprasECustos =
    usuarioLogado?.perfil === 'ADMIN' || usuarioLogado?.perfil === 'SUPER_ADMIN';

  const carregarCompras = async () => {
    if (!podeVerComprasECustos) return;
    try {
      const res = await fetch('/api/compras-estoque');
      if (res.ok) {
        const data = await res.json();
        setComprasHistorico(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Erro ao carregar compras:', err);
    }
  };

  useEffect(() => {
    carregarHistorico();
    carregarCompras();
  }, []);

  useEffect(() => {
    if (itensCompra.length === 0 && produtos.length > 0) {
      const primeiro = produtos[0];
      setItensCompra([
        {
          produtoId: primeiro.id,
          quantidadeCheio: 10,
          quantidadeVazioDevolvido: primeiro.tipoVasilhame !== 'NENHUM' ? 10 : 0,
          custoUnitario: Number(primeiro.precoCusto || 0),
        },
      ]);
    }
  }, [produtos, itensCompra.length]);

  const abrirModalMovimento = (produto: Produto, tipo: TipoMovimentacaoEstoque) => {
    setProdutoMovimento(produto);
    setTipoMovimento(tipo);
    setQuantidadeMovimento(1);
    setMotivoMovimento('');
    setErroModalMovimento(null);
    setModalAberto(true);
  };

  const handleSalvarMovimentacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!produtoMovimento) return;
    if (quantidadeMovimento <= 0) {
      toast.aviso('Informe uma quantidade válida superior a zero.');
      return;
    }

    setSalvandoMovimento(true);
    setErroModalMovimento(null);

    try {
      const res = await fetch('/api/estoque/movimentar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          produtoId: produtoMovimento.id,
          tipoMovimentacao: tipoMovimento,
          quantidade: Number(quantidadeMovimento),
          motivo: motivoMovimento.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.erro || 'Falha ao registrar movimentação de estoque');
      }

      setSucesso(`Movimentação registrada com sucesso para "${produtoMovimento.nome}"!`);
      setTimeout(() => setSucesso(null), 4000);

      setModalAberto(false);
      setProdutoMovimento(null);

      if (onEstoqueAtualizado) onEstoqueAtualizado();
      await carregarHistorico();
    } catch (err: any) {
      setErroModalMovimento(err.message || 'Erro ao movimentar estoque');
    } finally {
      setSalvandoMovimento(false);
    }
  };

  const handleAdicionarLinhaCompra = () => {
    if (produtos.length === 0) return;
    const prod = produtos[0];
    setItensCompra((prev) => [
      ...prev,
      {
        produtoId: prod.id,
        quantidadeCheio: 1,
        quantidadeVazioDevolvido: 0,
        custoUnitario: Number(prod.precoCusto || 0),
      },
    ]);
  };

  const handleAtualizarLinhaCompra = (idx: number, patch: Partial<ItemRascunhoCompra>) => {
    setItensCompra((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const atualizado = { ...item, ...patch };
        if (patch.produtoId) {
          const p = produtos.find((pr) => pr.id === patch.produtoId);
          if (p) {
            atualizado.custoUnitario = Number(p.precoCusto || 0);
          }
        }
        return atualizado;
      })
    );
  };

  const handleSalvarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fornecedorNome.trim()) {
      toast.aviso('Informe o nome do fornecedor / envasadora.');
      return;
    }
    const validos = itensCompra.filter((i) => i.produtoId && (i.quantidadeCheio > 0 || i.quantidadeVazioDevolvido > 0));
    if (validos.length === 0) {
      toast.aviso('Adicione ao menos um item com quantidade maior que zero.');
      return;
    }

    setSalvandoCompra(true);
    setErro(null);
    try {
      const res = await fetch('/api/compras-estoque', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fornecedorNome: fornecedorNome.trim(),
          numeroReferencia: numeroReferencia.trim() || undefined,
          itens: validos,
          formaPagamento: formaPagamentoCompra,
          gerarContaPagar,
          dataVencimento: gerarContaPagar ? dataVencimentoCompra : undefined,
          observacoes: observacoesCompra.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao registrar entrada de compra.');
      }

      setSucesso(
        `Compra registrada! Estoque e Custo Médio Ponderado atualizados.${data.contaPagar ? ' Título criado no Contas a Pagar.' : ''}`
      );
      setTimeout(() => setSucesso(null), 5000);
      setFornecedorNome('');
      setNumeroReferencia('');
      setObservacoesCompra('');
      if (onEstoqueAtualizado) onEstoqueAtualizado();
      await Promise.all([carregarHistorico(), carregarCompras()]);
    } catch (err: any) {
      setErro(err.message || 'Erro ao salvar compra gerencial.');
    } finally {
      setSalvandoCompra(false);
    }
  };

  const handleProcessarInventario = async (e: React.FormEvent) => {
    e.preventDefault();
    const itensContados = produtos
      .filter((p) => {
        const temCheio = contagensCheio[p.id] !== undefined && contagensCheio[p.id] !== '';
        const temVazio = contagensVazio[p.id] !== undefined && contagensVazio[p.id] !== '';
        return temCheio || temVazio;
      })
      .map((p) => ({
        produtoId: p.id,
        contagemCheio: contagensCheio[p.id] !== undefined && contagensCheio[p.id] !== '' ? Number(contagensCheio[p.id]) : p.estoqueCheio,
        contagemVazio:
          p.tipoVasilhame !== 'NENHUM' && contagensVazio[p.id] !== undefined && contagensVazio[p.id] !== ''
            ? Number(contagensVazio[p.id])
            : undefined,
      }));

    if (itensContados.length === 0) {
      toast.aviso('Digite a contagem física de pelo menos um produto antes de confirmar.');
      return;
    }

    setSalvandoInventario(true);
    setErro(null);
    try {
      const res = await fetch('/api/estoque/inventario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itens: itensContados,
          observacoes: obsInventario.trim() || undefined,
          usuarioResponsavel: usuarioLogado?.nome || 'Inventário Cíclico',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao processar inventário cíclico');
      }

      setResultadoInventario({
        totalConferidos: data.totalConferidos || itensContados.length,
        totalDivergencias: data.totalDivergencias || 0,
        ajustes: Array.isArray(data.ajustes) ? data.ajustes : [],
      });
      setSucesso(
        `Inventário concluído: ${data.totalConferidos} item(ns) conferido(s), ${data.totalDivergencias} divergência(s) ajustada(s).`
      );
      setTimeout(() => setSucesso(null), 5000);
      setContagensCheio({});
      setContagensVazio({});
      setObsInventario('');
      if (onEstoqueAtualizado) onEstoqueAtualizado();
      await carregarHistorico();
    } catch (err: any) {
      setErro(err.message || 'Erro ao finalizar inventário');
    } finally {
      setSalvandoInventario(false);
    }
  };

  // Filtragem dos Produtos (usando prod.estoqueMinimo real!)
  const produtosFiltrados = produtos.filter((p) => {
    if (busca.trim()) {
      const q = busca.toLowerCase();
      const matchNome = p.nome.toLowerCase().includes(q);
      const matchMarca = p.marca?.toLowerCase().includes(q);
      const matchCat = p.categoria?.toLowerCase().includes(q);
      const matchCod = p.codigo?.toLowerCase().includes(q);
      if (!matchNome && !matchMarca && !matchCat && !matchCod) return false;
    }
    return true;
  });

  // Estatísticas
  const totalInsumos = produtos.filter((p) => p.tipoItem === 'INSUMO_MATERIA_PRIMA').length;
  const totalProdutosFinais = produtos.filter((p) => p.tipoItem === 'PRODUTO_FINAL').length;
  const totalBaixoEstoque = produtos.filter((p) => (p.estoqueCheio ?? 0) <= Number(p.estoqueMinimo ?? 5)).length;
  const totalItens = produtos.length;

  const excelEstoque = useExcelGrid(
    produtosFiltrados,
    {
      codigo: (p) => p.codigo,
      nome: (p) => p.nome,
      categoria: (p) => p.categoria || 'OUTROS',
      saldoCheio: (p) => p.estoqueCheio ?? 0,
      saldoVazio: (p) => (p.tipoVasilhame !== 'NENHUM' ? p.estoqueVazio ?? 0 : null),
      preco: (p) => (podeVerComprasECustos && p.precoCusto ? Number(p.precoCusto) : Number(p.precoCompleto || p.precoRecarga || 0)),
    },
    {
      columnTypes: { saldoCheio: 'number', saldoVazio: 'number', preco: 'currency' },
      defaultPageSize: 25,
    }
  );

  const excelMovimentos = useExcelGrid(
    historicoMovimentos,
    {
      data: (m) => m.timestamp,
      produto: (m) => nomeItemComCodigo(m, produtos),
      tipo: (m) => m.tipoMovimentacao,
      qtdCheio: (m) => Number(m.quantidadeCheio || 0),
      saldoCheio: (m) => m.estoqueCheioAtual ?? null,
      qtdVazio: (m) => Number(m.quantidadeVazio || 0),
      saldoVazio: (m) => m.estoqueVazioAtual ?? null,
      motivo: (m) => m.observacao || m.usuarioNome || '',
    },
    {
      columnTypes: { data: 'date', qtdCheio: 'number', saldoCheio: 'number', qtdVazio: 'number', saldoVazio: 'number' },
      defaultPageSize: 25,
    }
  );

  const excelCompras = useExcelGrid(
    comprasHistorico,
    {
      data: (c) => c.criadoEm,
      fornecedor: (c) => c.fornecedorNome,
      referencia: (c) => c.numeroReferencia || '-',
      itens: (c) => c.itens.map((it) => `${it.quantidadeCheio}x ${nomeItemComCodigo(it, produtos)}`).join(', '),
      valor: (c) => Number(c.valorTotal) || 0,
    },
    { columnTypes: { data: 'date', valor: 'currency' }, defaultPageSize: 25 }
  );

  const totalCompraPreview = itensCompra.reduce(
    (acc, it) => acc + (Number(it.quantidadeCheio) || 0) * (Number(it.custoUnitario) || 0),
    0
  );

  return (
    <div className="space-y-4 animate-fade-in pb-12">
      <TopBarActions>
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar item, insumo, marca..."
              className="pl-8 pr-3 py-1 bg-slate-800/80 hover:bg-slate-800 focus:bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none transition-all w-40 sm:w-48"
            />
          </div>

          {podeVerComprasECustos && (
            <button
              onClick={() => setModoVisao(modoVisao === 'compra' ? 'grade' : 'compra')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border cursor-pointer shrink-0 ${
                modoVisao === 'compra'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                  : 'bg-slate-800 text-emerald-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Entrada Compra</span>
            </button>
          )}

          <button
            onClick={() => setModoVisao(modoVisao === 'inventario' ? 'grade' : 'inventario')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border cursor-pointer shrink-0 ${
              modoVisao === 'inventario'
                ? 'bg-purple-600 text-white border-purple-500 shadow-xs'
                : 'bg-slate-800 text-purple-300 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Inventário Cego</span>
          </button>

          <button
            onClick={() => setModoVisao(modoVisao === 'historico' ? 'grade' : 'historico')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border cursor-pointer shrink-0 ${
              modoVisao === 'historico'
                ? 'bg-blue-600 text-white border-blue-500 shadow-xs'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{modoVisao === 'historico' ? 'Grade' : 'Histórico'}</span>
          </button>

          <button
            onClick={() => {
              if (produtos.length > 0) {
                abrirModalMovimento(produtos[0], 'ENTRADA');
              } else {
                toast.aviso('Cadastre um produto antes de registrar movimentações.');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-all shadow-sm active:scale-95 shrink-0"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>Movimento</span>
          </button>
        </div>
      </TopBarActions>

      {/* Header do Módulo */}
      <ModuloHeader
        titulo="Estoque"
        descricao="Saldos físicos, compras de carga, inventário cíclico e histórico auditado"
        icone={Boxes}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        pedidosPendentesCount={pedidosPendentesCount}
        pedidosEmRotaCount={pedidosEmRotaCount}
        pedidosEntreguesCount={pedidosEntreguesCount}
      />

      {/* Alertas */}
      {erro && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center justify-between text-xs animate-shake">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{erro}</span>
          </div>
          <button onClick={() => setErro(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {sucesso && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center justify-between text-xs animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{sucesso}</span>
          </div>
          <button onClick={() => setSucesso(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cards de Resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-sm transition-all flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total de Itens</div>
            <div className="text-xl font-black text-slate-900">{totalItens}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-sm transition-all flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Boxes className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Insumos & Matérias</div>
            <div className="text-xl font-black text-slate-900">{totalInsumos}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-sm transition-all flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Produtos Finais</div>
            <div className="text-xl font-black text-slate-900">{totalProdutosFinais}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-sm transition-all flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Abaixo do Mínimo</div>
            <div className="text-xl font-black text-slate-900">{totalBaixoEstoque}</div>
          </div>
        </div>
      </div>

      {/* VISÃO: ENTRADA DE COMPRA (CARGA) & CUSTO MÉDIO PONDERADO */}
      {modoVisao === 'compra' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-emerald-600" />
                  <span>Entrada Gerencial de Carga / Compra</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Registra entrada de cheios, devolução opcional de vazios à envasadora, recalcula Custo Médio Ponderado e opcionalmente lança no Contas a Pagar.
                </p>
              </div>
              <span className="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
                Total: {formatarMoeda(totalCompraPreview)}
              </span>
            </div>

            <form onSubmit={handleSalvarCompra} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fornecedor / Envasadora *</label>
                  <input
                    type="text"
                    required
                    value={fornecedorNome}
                    onChange={(e) => setFornecedorNome(e.target.value)}
                    placeholder="Ex: Distribuidora Central GLP / Fonte Água"
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nº Romaneio / Pedido Fornecedor</label>
                  <input
                    type="text"
                    value={numeroReferencia}
                    onChange={(e) => setNumeroReferencia(e.target.value)}
                    placeholder="Ex: ROM-2026-081"
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Forma de Pagamento</label>
                  <select
                    value={formaPagamentoCompra}
                    onChange={(e) => setFormaPagamentoCompra(e.target.value as FormaPagamento)}
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-bold"
                  >
                    <option value="PIX">PIX</option>
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="CARTAO_DEBITO">Cartão Débito</option>
                    <option value="CARTAO_CREDITO">Cartão Crédito</option>
                    <option value="A_PRAZO_FIADO">Boleto / A Prazo</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">Itens da Carga</span>
                  <button
                    type="button"
                    onClick={handleAdicionarLinhaCompra}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Item</span>
                  </button>
                </div>

                {itensCompra.map((item, idx) => {
                  const prodSel = produtos.find((p) => p.id === item.produtoId);
                  const estAnt = Math.max(0, Number(prodSel?.estoqueCheio || 0));
                  const cstAnt = Math.max(0, Number(prodSel?.precoCusto || 0));
                  const qtdEnt = Math.max(0, Number(item.quantidadeCheio) || 0);
                  const cstNovo = Math.max(0, Number(item.custoUnitario) || 0);
                  const custoMedioPrevisto =
                    qtdEnt > 0 && cstNovo > 0
                      ? estAnt + qtdEnt > 0 && cstAnt > 0
                        ? (estAnt * cstAnt + qtdEnt * cstNovo) / (estAnt + qtdEnt)
                        : cstNovo
                      : cstAnt;

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 items-end"
                    >
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Produto</label>
                        <select
                          value={item.produtoId}
                          onChange={(e) => handleAtualizarLinhaCompra(idx, { produtoId: e.target.value })}
                          className="w-full p-2 rounded-lg border border-slate-300 bg-white font-bold"
                        >
                          {produtos.map((p) => (
                            <option key={p.id} value={p.id}>
                              {rotuloProduto(p)} (Cheio: {p.estoqueCheio})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-emerald-700 mb-0.5">Entrada Cheios</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.quantidadeCheio}
                          onChange={(e) => handleAtualizarLinhaCompra(idx, { quantidadeCheio: Number(e.target.value) || 0 })}
                          className="w-full p-2 rounded-lg border border-emerald-300 bg-white font-mono font-bold"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-amber-700 mb-0.5">Vazios Devolvidos</label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={prodSel?.tipoVasilhame === 'NENHUM'}
                          value={item.quantidadeVazioDevolvido}
                          onChange={(e) =>
                            handleAtualizarLinhaCompra(idx, { quantidadeVazioDevolvido: Number(e.target.value) || 0 })
                          }
                          className="w-full p-2 rounded-lg border border-amber-300 bg-white font-mono font-bold disabled:opacity-40"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Custo Unit. (R$)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.custoUnitario}
                          onChange={(e) => handleAtualizarLinhaCompra(idx, { custoUnitario: Number(e.target.value) || 0 })}
                          className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono font-bold"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center justify-between gap-2">
                        <div className="text-[10px] text-slate-600">
                          <span className="block">CMP Prev.:</span>
                          <strong className="text-blue-700">{formatarMoeda(custoMedioPrevisto)}</strong>
                        </div>
                        {itensCompra.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItensCompra((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gerarContaPagar}
                    onChange={(e) => setGerarContaPagar(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span>Gerar título automático no Contas a Pagar</span>
                </label>

                {gerarContaPagar && (
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Vencimento do Título</label>
                    <input
                      type="date"
                      value={dataVencimentoCompra}
                      onChange={(e) => setDataVencimentoCompra(e.target.value)}
                      className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Observações</label>
                  <input
                    type="text"
                    value={observacoesCompra}
                    onChange={(e) => setObservacoesCompra(e.target.value)}
                    placeholder="Opcional..."
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={salvandoCompra}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{salvandoCompra ? 'Processando...' : 'Confirmar Entrada de Carga'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Histórico de Compras Gerenciais */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">Últimas Compras Registradas</h4>
              <button onClick={carregarCompras} className="text-slate-400 hover:text-slate-700">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
            {comprasHistorico.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">Nenhuma compra registrada ainda.</div>
            ) : (
              <div>
                <div className="p-2 empty:hidden">
                  <ExcelFilterBadgeBar grid={excelCompras} />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className={TABLE_THEAD_CLASS}>
                      <tr>
                        <ExcelTh label="Data" colKey="data" grid={excelCompras} />
                        <ExcelTh label="Fornecedor" colKey="fornecedor" grid={excelCompras} />
                        <ExcelTh label="Referência" colKey="referencia" grid={excelCompras} />
                        <ExcelTh label="Itens" colKey="itens" grid={excelCompras} />
                        <ExcelTh label="Valor Total" colKey="valor" grid={excelCompras} align="right" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {excelCompras.pagedRows.length === 0 ? (
                        <TableEmptyRow
                          colSpan={5}
                          hasActiveFilters={excelCompras.hasActiveFilters}
                          onClearFilters={excelCompras.clearAllFilters}
                          emptyMessage="Nenhuma compra encontrada."
                        />
                      ) : excelCompras.pagedRows.map((c) => (
                      <tr key={c.id} className={TABLE_TR_CLASS}>
                        <td className={`${TABLE_TD_CLASS} font-mono tabular-nums text-slate-600 dark:text-slate-300`}>{formatarDataHora(c.criadoEm)}</td>
                        <td className={`${TABLE_TD_CLASS} font-bold text-slate-900 dark:text-slate-100`}>{c.fornecedorNome}</td>
                        <td className={`${TABLE_TD_CLASS} font-mono text-slate-500 dark:text-slate-400`}>{c.numeroReferencia || '-'}</td>
                        <td className={`${TABLE_TD_CLASS} text-slate-700 dark:text-slate-300 max-w-[240px] truncate`} title={c.itens.map((it) => `${it.quantidadeCheio}x ${nomeItemComCodigo(it, produtos)}`).join(', ')}>
                          {c.itens.map((it) => `${it.quantidadeCheio}x ${nomeItemComCodigo(it, produtos)}`).join(', ')}
                        </td>
                        <td className={`${TABLE_TD_CLASS} text-right font-black tabular-nums text-emerald-700 dark:text-emerald-400`}>{formatarMoeda(c.valorTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DataTableFooter
                grid={excelCompras}
                exportFilename="compras-estoque"
                exportColumns={[
                  { label: 'Data', colKey: 'data' },
                  { label: 'Fornecedor', colKey: 'fornecedor' },
                  { label: 'Referência', colKey: 'referencia' },
                  { label: 'Itens', colKey: 'itens' },
                  { label: 'Valor Total', colKey: 'valor' },
                ]}
              />
              </div>
            )}
          </div>
        </div>
      )}

      {/* VISÃO: INVENTÁRIO CÍCLICO (CONTAGEM CEGA) */}
      {modoVisao === 'inventario' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-purple-600" />
                <span>Inventário Cíclico — Contagem Física Cega</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Digite apenas as quantidades contadas no galpão/depósito. Campos em branco não serão alterados.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOcultarSaldoSistema((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5"
            >
              {ocultarSaldoSistema ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{ocultarSaldoSistema ? 'Revelar Saldo Sistema' : 'Modo Cego (Ocultar Saldo)'}</span>
            </button>
          </div>

          <form onSubmit={handleProcessarInventario} className="space-y-4 text-xs">
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={TABLE_THEAD_CLASS}>
                  <tr>
                    <th scope="col" className={TABLE_TH_CLASS}>Produto</th>
                    <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Unid.</th>
                    {!ocultarSaldoSistema && <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Sistema (Cheio / Vazio)</th>}
                    <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Contagem Física Cheio</th>
                    <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Contagem Física Vazio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {produtosFiltrados.map((prod) => (
                    <tr key={prod.id} className="hover:bg-slate-50/60">
                      <td className="p-2.5 font-bold text-slate-900">
                        <span className="font-mono text-[10px] text-slate-500 mr-1.5">{prod.codigo}</span>
                        {prod.nome}
                        {prod.tipoVasilhame !== 'NENHUM' && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-mono">
                            {prod.tipoVasilhame}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-center font-mono text-slate-600">{prod.unidadeMedida || 'UN'}</td>
                      {!ocultarSaldoSistema && (
                        <td className="p-2.5 text-center font-mono text-slate-600">
                          {prod.estoqueCheio ?? 0} / {prod.tipoVasilhame !== 'NENHUM' ? prod.estoqueVazio ?? 0 : '-'}
                        </td>
                      )}
                      <td className="p-2.5 text-center">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Não contado"
                          value={contagensCheio[prod.id] ?? ''}
                          onChange={(e) => setContagensCheio((prev) => ({ ...prev, [prod.id]: e.target.value }))}
                          className="w-28 p-1.5 rounded-lg border border-slate-300 text-center font-mono font-bold bg-white"
                        />
                      </td>
                      <td className="p-2.5 text-center">
                        {prod.tipoVasilhame !== 'NENHUM' ? (
                          <input
                            type="number"
                            min="0"
                            step="1"
                            placeholder="Não contado"
                            value={contagensVazio[prod.id] ?? ''}
                            onChange={(e) => setContagensVazio((prev) => ({ ...prev, [prod.id]: e.target.value }))}
                            className="w-28 p-1.5 rounded-lg border border-amber-300 text-center font-mono font-bold bg-white"
                          />
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-end justify-between">
              <div className="flex-1 w-full">
                <label className="block font-bold text-slate-700 mb-1">Observações da Conferência</label>
                <input
                  type="text"
                  value={obsInventario}
                  onChange={(e) => setObsInventario(e.target.value)}
                  placeholder="Ex: Contagem semanal de sexta-feira..."
                  className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50"
                />
              </div>
              <button
                type="submit"
                disabled={salvandoInventario}
                className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black flex items-center gap-1.5 shadow-sm disabled:opacity-50 shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{salvandoInventario ? 'Processando...' : 'Processar Contagem & Ajustar'}</span>
              </button>
            </div>
          </form>

          {resultadoInventario && (
            <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 space-y-2 text-xs">
              <div className="font-black text-purple-900">
                Resultado da Apuração: {resultadoInventario.totalConferidos} conferido(s) •{' '}
                {resultadoInventario.totalDivergencias} divergência(s) ajustada(s)
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {resultadoInventario.ajustes.map((aj) => (
                  <div key={aj.produtoId} className="flex items-center justify-between bg-white p-2 rounded-lg border border-purple-100">
                    <span className="font-bold text-slate-800">{nomeItemComCodigo(aj, produtos)}</span>
                    <span className="font-mono">
                      Cheio: {aj.cheioSistema} ➔ {aj.cheioContado} (
                      <strong className={aj.diferencaCheio === 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {aj.diferencaCheio > 0 ? `+${aj.diferencaCheio}` : aj.diferencaCheio}
                      </strong>
                      )
                      {aj.diferencaVazio !== 0 && (
                        <span className="ml-2">
                          | Vazio: {aj.vazioSistema} ➔ {aj.vazioContado} ({aj.diferencaVazio > 0 ? `+${aj.diferencaVazio}` : aj.diferencaVazio})
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VISÃO: HISTÓRICO DE MOVIMENTAÇÕES */}
      {modoVisao === 'historico' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">Histórico Recente de Movimentações</h3>
            </div>
            <button onClick={carregarHistorico} className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {historicoMovimentos.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs">
              Nenhuma movimentação de estoque registrada até o momento.
            </div>
          ) : (
            <div>
              <div className="p-2 empty:hidden">
                <ExcelFilterBadgeBar grid={excelMovimentos} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <ExcelTh label="Data/Hora" colKey="data" grid={excelMovimentos} />
                      <ExcelTh label="Produto" colKey="produto" grid={excelMovimentos} />
                      <ExcelTh label="Tipo" colKey="tipo" grid={excelMovimentos} />
                      <ExcelTh label="Qtd Cheio" colKey="qtdCheio" grid={excelMovimentos} align="right" />
                      <ExcelTh label="Saldo Cheio" colKey="saldoCheio" grid={excelMovimentos} align="right" />
                      <ExcelTh label="Qtd Vazio" colKey="qtdVazio" grid={excelMovimentos} align="right" />
                      <ExcelTh label="Saldo Vazio" colKey="saldoVazio" grid={excelMovimentos} align="right" />
                      <ExcelTh label="Motivo" colKey="motivo" grid={excelMovimentos} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {excelMovimentos.pagedRows.length === 0 ? (
                      <TableEmptyRow
                        colSpan={8}
                        hasActiveFilters={excelMovimentos.hasActiveFilters}
                        onClearFilters={excelMovimentos.clearAllFilters}
                        emptyMessage="Nenhuma movimentação encontrada."
                      />
                    ) : excelMovimentos.pagedRows.map((mov) => {
                    const deltaCheioReal =
                      typeof mov.estoqueCheioAtual === 'number' && typeof mov.estoqueCheioAnterior === 'number'
                        ? mov.estoqueCheioAtual - mov.estoqueCheioAnterior
                        : mov.tipoMovimentacao === 'ENTRADA' ||
                          mov.tipoMovimentacao === 'CANCELAMENTO_ESTORNO' ||
                          mov.tipoMovimentacao === 'RETORNO_ROTA'
                        ? Number(mov.quantidadeCheio || 0)
                        : -Number(mov.quantidadeCheio || 0);

                    const deltaVazioReal =
                      typeof mov.estoqueVazioAtual === 'number' && typeof mov.estoqueVazioAnterior === 'number'
                        ? mov.estoqueVazioAtual - mov.estoqueVazioAnterior
                        : Number(mov.quantidadeVazio || 0);

                    const isPositivo = deltaCheioReal > 0 || (deltaCheioReal === 0 && deltaVazioReal > 0);
                    const isNegativo = deltaCheioReal < 0 || (deltaCheioReal === 0 && deltaVazioReal < 0);

                    return (
                      <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3 text-slate-600 font-mono">{formatarDataHora(mov.timestamp)}</td>
                        <td className="p-3 font-bold text-slate-900">{nomeItemComCodigo(mov, produtos)}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase border ${
                              isPositivo
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isNegativo
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {mov.tipoMovimentacao}
                          </span>
                        </td>
                        <td className="p-3 text-right font-black font-mono">
                          <span className={deltaCheioReal > 0 ? 'text-emerald-600' : deltaCheioReal < 0 ? 'text-rose-600' : 'text-slate-400'}>
                            {deltaCheioReal > 0 ? `+${deltaCheioReal}` : deltaCheioReal}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono text-slate-600">
                          {mov.estoqueCheioAnterior} ➔ <strong className="text-slate-900">{mov.estoqueCheioAtual}</strong>
                        </td>
                        <td className="p-3 text-right font-black font-mono">
                          <span className={deltaVazioReal > 0 ? 'text-amber-700' : deltaVazioReal < 0 ? 'text-rose-600' : 'text-slate-400'}>
                            {deltaVazioReal > 0 ? `+${deltaVazioReal}` : deltaVazioReal}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono text-slate-600">
                          {mov.estoqueVazioAnterior ?? 0} ➔ <strong className="text-slate-900">{mov.estoqueVazioAtual ?? 0}</strong>
                        </td>
                        <td className="p-3 text-slate-500 italic max-w-xs truncate">
                          {mov.motivo || mov.usuarioResponsavel || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <DataTableFooter
              grid={excelMovimentos}
              exportFilename="movimentacoes-estoque"
              exportColumns={[
                { label: 'Data/Hora', colKey: 'data' },
                { label: 'Produto', colKey: 'produto' },
                { label: 'Tipo', colKey: 'tipo' },
                { label: 'Qtd Cheio', colKey: 'qtdCheio' },
                { label: 'Saldo Cheio', colKey: 'saldoCheio' },
                { label: 'Qtd Vazio', colKey: 'qtdVazio' },
                { label: 'Saldo Vazio', colKey: 'saldoVazio' },
                { label: 'Motivo', colKey: 'motivo' },
              ]}
            />
            </div>
          )}
        </div>
      )}

      {/* VISÃO: GRADE DE PRODUTOS */}
      {modoVisao === 'grade' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {produtosFiltrados.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Boxes className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="text-sm font-bold text-slate-800">Nenhum item encontrado</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Cadastre insumos, farinha, óleo, carnes ou produtos finais na Central de Cadastros para acompanhar o estoque.
              </p>
              <button
                onClick={() => setActiveTab('cad_produtos')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs transition-all shadow-xs"
              >
                <span>Ir para Central de Cadastros</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div>
              <div className="p-2 empty:hidden">
                <ExcelFilterBadgeBar grid={excelEstoque} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <ExcelTh label="Código" colKey="codigo" grid={excelEstoque} />
                      <ExcelTh label="Produto" colKey="nome" grid={excelEstoque} />
                      <ExcelTh label="Categoria" colKey="categoria" grid={excelEstoque} />
                      <ExcelTh label="Saldo Cheio" colKey="saldoCheio" grid={excelEstoque} align="right" />
                      <ExcelTh label="Saldo Vazio" colKey="saldoVazio" grid={excelEstoque} align="right" />
                      <ExcelTh label={podeVerComprasECustos ? 'Custo' : 'Preço'} colKey="preco" grid={excelEstoque} align="right" />
                      <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Ações Rápidas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {excelEstoque.pagedRows.length === 0 ? (
                      <TableEmptyRow
                        colSpan={7}
                        hasActiveFilters={excelEstoque.hasActiveFilters}
                        onClearFilters={excelEstoque.clearAllFilters}
                        emptyMessage="Nenhum produto encontrado."
                      />
                    ) : excelEstoque.pagedRows.map((prod) => {
                      const saldo = prod.estoqueCheio ?? 0;
                      const minimo = Number(prod.estoqueMinimo ?? 5);
                      const isCritico = saldo <= 0;
                      const isAlerta = saldo > 0 && saldo <= minimo;

                      return (
                        <tr key={prod.id} className={TABLE_TR_CLASS}>
                          <td className={`${TABLE_TD_CLASS} font-mono text-[11px] font-bold text-slate-500`}>
                            {prod.codigo}
                          </td>
                          <td className={`${TABLE_TD_CLASS} font-extrabold text-slate-900 dark:text-slate-100 max-w-[200px] truncate`} title={prod.nome}>
                            {prod.nome}
                          </td>
                          <td className={`${TABLE_TD_CLASS} text-slate-600 dark:text-slate-300 font-medium`}>{prod.categoria}</td>
                          <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                            <span
                              className={`font-black font-mono text-xs ${
                                isCritico ? 'text-rose-600' : isAlerta ? 'text-amber-600' : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {saldo}
                            </span>
                          </td>
                          <td className={`${TABLE_TD_CLASS} text-right font-mono tabular-nums text-slate-600 dark:text-slate-300`}>
                            {prod.tipoVasilhame !== 'NENHUM' ? prod.estoqueVazio ?? 0 : '—'}
                          </td>
                          <td className={`${TABLE_TD_CLASS} text-right font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200`}>
                            {podeVerComprasECustos && prod.precoCusto
                              ? formatarMoeda(prod.precoCusto)
                              : formatarMoeda(prod.precoCompleto || prod.precoRecarga || 0)}
                          </td>
                        <td className={`${TABLE_TD_CLASS} text-center`}>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => abrirModalMovimento(prod, 'ENTRADA')}
                              className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded text-[11px] font-bold transition-colors inline-flex items-center gap-1 active:scale-95 cursor-pointer"
                              title="Registrar Entrada de Estoque"
                            >
                              <Plus className="w-3 h-3 stroke-[3]" />
                              <span>Entrada</span>
                            </button>

                            <button
                              onClick={() => abrirModalMovimento(prod, 'SAIDA_VENDA')}
                              className="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-bold transition-colors inline-flex items-center gap-1 active:scale-95 cursor-pointer"
                              title="Registrar Saída / Descarte"
                            >
                              <Minus className="w-3 h-3 stroke-[3]" />
                              <span>Saída</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <DataTableFooter
              grid={excelEstoque}
              exportFilename="estoque-produtos"
              exportColumns={[
                { label: 'Código', colKey: 'codigo' },
                { label: 'Produto', colKey: 'nome' },
                { label: 'Categoria', colKey: 'categoria' },
                { label: 'Saldo Cheio', colKey: 'saldoCheio' },
                { label: 'Saldo Vazio', colKey: 'saldoVazio' },
                { label: podeVerComprasECustos ? 'Custo' : 'Preço', colKey: 'preco' },
              ]}
            />
            </div>
          )}
        </div>
      )}

      {/* Modal de Movimentação de Estoque */}
      {modalAberto && produtoMovimento && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Movimentação Manual de Estoque</h3>
                  <p className="text-[11px] text-slate-400 truncate max-w-xs">{produtoMovimento.nome}</p>
                </div>
              </div>
              <button onClick={() => setModalAberto(false)} className="text-slate-400 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarMovimentacao} className="p-4 space-y-4">
              {erroModalMovimento && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{erroModalMovimento}</span>
                </div>
              )}

              {/* Produto Info */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Produto:</span>
                  <select
                    value={produtoMovimento.id}
                    onChange={(e) => {
                      const p = produtos.find((pr) => pr.id === e.target.value);
                      if (p) setProdutoMovimento(p);
                    }}
                    className="font-bold text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs max-w-[200px]"
                  >
                    {produtos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {rotuloProduto(p)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Saldo Atual:</span>
                  <span className="font-mono font-black text-slate-900 text-sm">
                    {produtoMovimento.estoqueCheio ?? 0} {produtoMovimento.unidadeMedida || 'UN'} (Mín:{' '}
                    {produtoMovimento.estoqueMinimo ?? 5})
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tipo de Movimentação *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTipoMovimento('ENTRADA')}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all flex items-center gap-2 ${
                      tipoMovimento === 'ENTRADA'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-400/30'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Plus className="w-4 h-4 text-emerald-600 stroke-[3]" />
                    <div>
                      <div>Entrada</div>
                      <div className="text-[10px] font-normal text-slate-500">Abastecimento / Reposição</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTipoMovimento('SAIDA_VENDA')}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all flex items-center gap-2 ${
                      tipoMovimento === 'SAIDA_VENDA'
                        ? 'border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-400/30'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Minus className="w-4 h-4 text-rose-600 stroke-[3]" />
                    <div>
                      <div>Saída / Ajuste</div>
                      <div className="text-[10px] font-normal text-slate-500">Consumo ou Baixa</div>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Quantidade ({produtoMovimento.unidadeMedida || 'UN'}) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={quantidadeMovimento}
                  onChange={(e) => setQuantidadeMovimento(Number(e.target.value))}
                  required
                  className="w-full text-sm bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-black focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Motivo / Justificativa</label>
                <input
                  type="text"
                  value={motivoMovimento}
                  onChange={(e) => setMotivoMovimento(e.target.value)}
                  placeholder="Ex: Ajuste de balanço físico, consumo interno..."
                  className="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoMovimento}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-all shadow-sm disabled:opacity-50"
                >
                  {salvandoMovimento ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirmar Movimentação</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
