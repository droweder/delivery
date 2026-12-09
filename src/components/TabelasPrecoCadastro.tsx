import React, { useMemo, useState } from 'react';
import { Calculator, Edit, Plus, Tags, Trash2, X } from 'lucide-react';
import { Empresa, Produto, TabelaPrecoConfig } from '../types';
import { rotuloProduto } from '../lib/produto';
import { useFeedback } from './FeedbackSystem';
import { SegmentedTabs } from './SegmentedTabs';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { DataTableFooter, TABLE_TD_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS, TableEmptyRow } from './DataTable';
import { useExcelGrid } from '../lib/excelGrid';
import { obterPrecoProdutoTabela, obterTabelasPrecoEmpresa } from '../lib/tabelasPreco';

type MetodoPreco = 'MARKUP' | 'MARGEM' | 'ACRESCIMO' | 'DESCONTO_VENDA';
type ArredondamentoPreco = 'CENTAVOS' | 'NOVENTA' | 'NOVENTA_NOVE' | 'INTEIRO';

interface RascunhoLinha {
  preco: string;
  qtdMin: string;
}

interface Props {
  produtos: Produto[];
  podeEditar: boolean;
  busca?: string;
  empresaAtual?: Empresa | null;
  onAtualizarEmpresa?: (dadosEmpresa: any) => Promise<any>;
  onSalvarProduto: (produto: Partial<Produto> & { id?: string }) => Promise<Produto | void>;
}

const METODOS: Array<{ id: MetodoPreco; label: string }> = [
  { id: 'MARKUP', label: 'Markup sobre o custo' },
  { id: 'MARGEM', label: 'Margem sobre a venda' },
  { id: 'ACRESCIMO', label: 'Acréscimo em R$' },
  { id: 'DESCONTO_VENDA', label: 'Desconto sobre a venda' },
];

function linhaDoProduto(produto: Produto, tabelaId: string): RascunhoLinha {
  const val = obterPrecoProdutoTabela(produto, tabelaId);
  if (tabelaId === 'ATACADO') {
    return {
      preco: val != null ? String(val) : '',
      qtdMin: produto.qtdMinimaAtacado != null ? String(produto.qtdMinimaAtacado) : '',
    };
  }
  return { preco: val != null ? String(val) : '', qtdMin: '' };
}

function formatarReais(valor: number) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarPercentual(valor: number) {
  return `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function custoDoProduto(produto: Produto) {
  const custo = Number(produto.precoCusto);
  return Number.isFinite(custo) && custo > 0 ? custo : 0;
}

function arredondarPreco(valor: number, modo: ArredondamentoPreco) {
  const base = Math.max(0, valor);
  if (modo === 'INTEIRO') return Math.ceil(base - 1e-9);
  if (modo === 'CENTAVOS') return Math.round(base * 100) / 100;
  const sufixo = modo === 'NOVENTA' ? 0.9 : 0.99;
  const inteiro = Math.floor(base + 1e-9);
  const candidato = inteiro + sufixo;
  const ajustado = candidato + 1e-6 >= base ? candidato : inteiro + 1 + sufixo;
  return Math.round(ajustado * 100) / 100;
}

function sugerirPreco(
  produto: Produto,
  metodo: MetodoPreco,
  parametro: number,
  arredondamento: ArredondamentoPreco
) {
  const custo = custoDoProduto(produto);
  const venda = Number(produto.precoRecarga) || 0;
  let bruto: number | null = null;
  if (metodo === 'MARKUP') {
    if (!(custo > 0)) return null;
    bruto = custo * (1 + parametro / 100);
  } else if (metodo === 'MARGEM') {
    if (!(custo > 0)) return null;
    bruto = custo / (1 - parametro / 100);
  } else if (metodo === 'ACRESCIMO') {
    if (!(custo > 0)) return null;
    bruto = custo + parametro;
  } else if (!(venda > 0)) {
    return null;
  } else {
    bruto = venda * (1 - parametro / 100);
  }
  return arredondarPreco(bruto, arredondamento);
}

function indicadoresPreco(custo: number, preco: number) {
  if (!(custo > 0) || !(preco > 0)) return null;
  return {
    markup: ((preco - custo) / custo) * 100,
    margem: ((preco - custo) / preco) * 100,
    lucro: preco - custo,
  };
}

function textoDoMetodo(metodo: MetodoPreco) {
  if (metodo === 'MARKUP') return 'O lucro é uma porcentagem do preço de entrada. Markup de 50% em um custo de R$ 10 gera R$ 15.';
  if (metodo === 'MARGEM') return 'O lucro é uma porcentagem do preço de venda. Margem de 30% em um custo de R$ 10 gera R$ 14,29.';
  if (metodo === 'ACRESCIMO') return 'Soma um valor fixo ao preço de entrada. Acréscimo de R$ 2 em um custo de R$ 10 gera R$ 12.';
  return 'Aplica um desconto sobre o preço de venda atual do produto. Desconto de 10% em R$ 20 gera R$ 18.';
}

export const TabelasPrecoCadastro: React.FC<Props> = ({
  produtos,
  podeEditar,
  busca = '',
  empresaAtual,
  onAtualizarEmpresa,
  onSalvarProduto,
}) => {
  const { toast, confirmDialog } = useFeedback();
  const tabelas = useMemo(() => obterTabelasPrecoEmpresa(empresaAtual), [empresaAtual]);
  const [tabelaId, setTabelaId] = useState<string>('BALCAO');
  const [rascunho, setRascunho] = useState<Record<string, RascunhoLinha>>({});
  const [salvando, setSalvando] = useState(false);
  const [metodo, setMetodo] = useState<MetodoPreco>('MARKUP');
  const [parametroTexto, setParametroTexto] = useState('30');
  const [arredondamento, setArredondamento] = useState<ArredondamentoPreco>('CENTAVOS');
  const [somenteVazios, setSomenteVazios] = useState(false);

  // Modal Criar / Editar Tabela de Preço
  const [modalTabelaAberto, setModalTabelaAberto] = useState(false);
  const [tabelaEditando, setTabelaEditando] = useState<TabelaPrecoConfig | null>(null);
  const [formTabelaNome, setFormTabelaNome] = useState('');
  const [formTabelaDescricao, setFormTabelaDescricao] = useState('');
  const [salvandoTabela, setSalvandoTabela] = useState(false);

  const tabelaAtiva = useMemo(
    () => tabelas.find((t) => t.id === tabelaId) || tabelas[0],
    [tabelas, tabelaId]
  );

  const termo = busca.trim().toLowerCase();
  const visiveis = useMemo(
    () =>
      produtos.filter((produto) => {
        if (!termo) return true;
        return (
          produto.nome.toLowerCase().includes(termo) ||
          (produto.marca || '').toLowerCase().includes(termo) ||
          (produto.categoria || '').toLowerCase().includes(termo) ||
          (produto.codigoBarras || '').toLowerCase().includes(termo) ||
          (produto.codigo || '').toLowerCase().includes(termo)
        );
      }),
    [produtos, termo]
  );

  const lerLinha = (produto: Produto) => rascunho[produto.id] || linhaDoProduto(produto, tabelaAtiva.id);

  const excelGrid = useExcelGrid(
    visiveis,
    {
      codigo: (p) => p.codigo,
      nome: (p) => p.nome,
      categoria: (p) => p.categoria,
      custo: (p) => custoDoProduto(p),
      venda: (p) => Number(p.precoRecarga) || 0,
      precoTabela: (p) => {
        const l = lerLinha(p);
        return l.preco === '' ? null : Number(l.preco);
      },
      markup: (p) => {
        const l = lerLinha(p);
        const ind = l.preco !== '' ? indicadoresPreco(custoDoProduto(p), Number(l.preco)) : null;
        return ind ? Number(ind.markup.toFixed(1)) : null;
      },
      margem: (p) => {
        const l = lerLinha(p);
        const ind = l.preco !== '' ? indicadoresPreco(custoDoProduto(p), Number(l.preco)) : null;
        return ind ? Number(ind.margem.toFixed(1)) : null;
      },
      lucro: (p) => {
        const l = lerLinha(p);
        const ind = l.preco !== '' ? indicadoresPreco(custoDoProduto(p), Number(l.preco)) : null;
        return ind ? Number(ind.lucro.toFixed(2)) : null;
      },
      qtdMin: (p) => {
        const l = lerLinha(p);
        return l.qtdMin === '' ? null : Number(l.qtdMin);
      },
    },
    {
      columnTypes: {
        custo: 'currency',
        venda: 'currency',
        precoTabela: 'currency',
        markup: 'number',
        margem: 'number',
        lucro: 'currency',
        qtdMin: 'number',
      },
      defaultPageSize: 25,
    }
  );

  const alterados = produtos.filter((produto) => {
    const atual = linhaDoProduto(produto, tabelaAtiva.id);
    const editado = rascunho[produto.id];
    if (!editado) return false;
    return editado.preco !== atual.preco || editado.qtdMin !== atual.qtdMin;
  });

  const atualizar = (produto: Produto, patch: Partial<RascunhoLinha>) => {
    setRascunho((prev) => ({
      ...prev,
      [produto.id]: { ...(prev[produto.id] || linhaDoProduto(produto, tabelaAtiva.id)), ...patch },
    }));
  };

  const abrirCriarTabela = () => {
    setTabelaEditando(null);
    setFormTabelaNome('');
    setFormTabelaDescricao('');
    setModalTabelaAberto(true);
  };

  const abrirEditarTabela = (tab: TabelaPrecoConfig) => {
    setTabelaEditando(tab);
    setFormTabelaNome(tab.nome);
    setFormTabelaDescricao(tab.descricao || '');
    setModalTabelaAberto(true);
  };

  const salvarConfigTabela = async (e: React.FormEvent) => {
    e.preventDefault();
    const nomeLimpo = formTabelaNome.trim();
    if (!nomeLimpo) {
      toast.aviso('Informe o nome da tabela de preço.');
      return;
    }
    if (!empresaAtual || !onAtualizarEmpresa) {
      toast.erro('Contexto da empresa não disponível para salvar a tabela.');
      return;
    }

    setSalvandoTabela(true);
    try {
      let novasTabelas: TabelaPrecoConfig[];
      let alvoId = tabelaEditando?.id;

      if (tabelaEditando) {
        novasTabelas = tabelas.map((t) =>
          t.id === tabelaEditando.id
            ? { ...t, nome: nomeLimpo, descricao: formTabelaDescricao.trim() || undefined }
            : t
        );
      } else {
        const slugId = nomeLimpo
          .toUpperCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '');
        alvoId = tabelas.some((t) => t.id === slugId) ? `${slugId}_${Date.now().toString().slice(-4)}` : slugId || `TAB_${Date.now()}`;
        novasTabelas = [
          ...tabelas,
          {
            id: alvoId,
            nome: nomeLimpo,
            descricao: formTabelaDescricao.trim() || undefined,
            fixa: false,
          },
        ];
      }

      await onAtualizarEmpresa({
        id: empresaAtual.id,
        configuracoes: {
          ...(empresaAtual.configuracoes || {}),
          tabelasPreco: novasTabelas,
        },
      });

      if (alvoId) {
        setTabelaId(alvoId);
        setRascunho({});
      }
      setModalTabelaAberto(false);
      toast.sucesso(tabelaEditando ? 'Tabela de preço atualizada!' : 'Nova tabela de preço criada!');
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao salvar configuração da tabela.');
    } finally {
      setSalvandoTabela(false);
    }
  };

  const excluirTabelaCustomizada = async (tab: TabelaPrecoConfig) => {
    if (tab.fixa || !empresaAtual || !onAtualizarEmpresa) return;
    const ok = await confirmDialog({
      titulo: 'Excluir Tabela de Preço?',
      mensagem: `Deseja remover a tabela "${tab.nome}"? Os preços personalizados vinculados a ela deixarão de ser exibidos.`,
      textoConfirmar: 'Excluir',
      variante: 'perigo',
    });
    if (!ok) return;
    try {
      const novasTabelas = tabelas.filter((t) => t.id !== tab.id);
      await onAtualizarEmpresa({
        id: empresaAtual.id,
        configuracoes: {
          ...(empresaAtual.configuracoes || {}),
          tabelasPreco: novasTabelas,
        },
      });
      setTabelaId('DELIVERY');
      setRascunho({});
      toast.sucesso(`Tabela "${tab.nome}" excluída.`);
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao excluir tabela.');
    }
  };

  const parametro = Number(parametroTexto.replace(',', '.'));
  const exemplo = useMemo(() => {
    if (!Number.isFinite(parametro) || parametro < 0) return null;
    if ((metodo === 'MARGEM' || metodo === 'DESCONTO_VENDA') && parametro >= 100) return null;
    const amostra: Produto = {
      id: 'amostra',
      codigo: '',
      nome: 'Amostra',
      categoria: 'OUTROS',
      tipoVasilhame: 'NENHUM',
      precoRecarga: 20,
      precoCompleto: 0,
      precoCusto: 10,
      estoqueCheio: 0,
      estoqueVazio: 0,
      estoqueMinimo: 0,
      permiteVendaCasco: false,
    };
    const preco = sugerirPreco(amostra, metodo, parametro, arredondamento);
    if (preco == null) return null;
    return { preco, indicadores: indicadoresPreco(10, preco) };
  }, [arredondamento, metodo, parametro]);

  const aplicarCalculo = () => {
    if (!Number.isFinite(parametro) || parametro < 0) {
      toast.aviso('Informe um valor válido para o cálculo.');
      return;
    }
    if (metodo === 'MARGEM' && parametro >= 100) {
      toast.aviso('A margem precisa ser menor que 100%.');
      return;
    }
    if (metodo === 'DESCONTO_VENDA' && parametro >= 100) {
      toast.aviso('O desconto precisa ser menor que 100%.');
      return;
    }

    let aplicados = 0;
    let semBase = 0;
    const proximo = { ...rascunho };
    excelGrid.processedRows.forEach((produto) => {
      const atual = linhaDoProduto(produto, tabelaAtiva.id);
      if (somenteVazios && atual.preco !== '') return;
      const sugerido = sugerirPreco(produto, metodo, parametro, arredondamento);
      if (sugerido == null) {
        semBase += 1;
        return;
      }
      const linha = proximo[produto.id] || atual;
      proximo[produto.id] = { ...linha, preco: String(sugerido) };
      aplicados += 1;
    });
    setRascunho(proximo);
    if (aplicados === 0) {
      toast.aviso(
        semBase > 0
          ? 'Nenhum produto tinha a base necessária para este cálculo.'
          : 'Nenhum produto visível estava elegível para o cálculo.'
      );
      return;
    }
    toast.sucesso(
      semBase > 0
        ? `Preço calculado em ${aplicados} produto(s). ${semBase} ficaram de fora por falta de base.`
        : `Preço calculado em ${aplicados} produto(s). Revise a tabela e salve.`
    );
  };

  const salvar = async () => {
    if (alterados.length === 0) {
      toast.aviso('Nenhum preço foi alterado nesta tabela.');
      return;
    }
    setSalvando(true);
    try {
      const montarPayload = (produto: Produto) => {
        const linha = rascunho[produto.id];
        const payload: Record<string, unknown> = { id: produto.id };
        if (tabelaAtiva.id === 'DELIVERY') {
          payload.precoRecarga = Number(linha.preco) || 0;
        } else if (tabelaAtiva.id === 'BALCAO') {
          payload.precoBalcao = linha.preco === '' ? null : Number(linha.preco) || 0;
        } else if (tabelaAtiva.id === 'ATACADO') {
          payload.precoAtacado = linha.preco === '' ? null : Number(linha.preco) || 0;
          payload.qtdMinimaAtacado = linha.qtdMin === '' ? null : Math.max(1, Number(linha.qtdMin) || 1);
        } else {
          const mapaAtual = { ...(produto.precosTabelas || {}) };
          if (linha.preco === '') {
            delete mapaAtual[tabelaAtiva.id];
          } else {
            mapaAtual[tabelaAtiva.id] = Number(linha.preco) || 0;
          }
          payload.precosTabelas = mapaAtual;
        }
        return payload;
      };
      const anteriores = alterados.slice(0, -1);
      const ultimo = alterados[alterados.length - 1];
      await Promise.all(
        anteriores.map(async (produto) => {
          const res = await fetch(`/api/produtos/${produto.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(montarPayload(produto)),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Erro ao salvar preço.');
        })
      );
      await onSalvarProduto(montarPayload(ultimo) as Partial<Produto> & { id: string });
      setRascunho({});
      toast.sucesso(
        alterados.length === 1
          ? 'Preço atualizado na tabela.'
          : `${alterados.length} preços atualizados na tabela.`
      );
    } catch (err: unknown) {
      const mensagem = err instanceof Error ? err.message : 'Não foi possível salvar a tabela de preço.';
      toast.erro(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  const rotuloParametro =
    metodo === 'MARKUP' ? 'Markup (%)' : metodo === 'MARGEM' ? 'Margem (%)' : metodo === 'ACRESCIMO' ? 'Acréscimo (R$)' : 'Desconto (%)';

  return (
    <div className="space-y-3 text-xs">
      <TopBarTabs>
        <SegmentedTabs
          tabs={tabelas.map((t) => ({ id: t.id, label: t.nome }))}
          activeTab={tabelaAtiva.id}
          onChange={(id) => {
            setTabelaId(id);
            setRascunho({});
          }}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {podeEditar && (
        <TopBarActions>
          <button
            type="button"
            onClick={abrirCriarTabela}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-xs flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Tabela</span>
          </button>
          <button
            type="button"
            onClick={() => void salvar()}
            disabled={salvando || alterados.length === 0}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs disabled:opacity-50"
          >
            {salvando ? 'Salvando...' : alterados.length > 0 ? `Salvar tabela (${alterados.length})` : 'Salvar tabela'}
          </button>
        </TopBarActions>
      )}

      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <Calculator className="w-4 h-4 text-amber-700 mt-0.5" />
            <div>
              <h3 className="font-black text-slate-900 dark:text-white">Compor preço de venda</h3>
              <p className="text-[11px] text-slate-500 mt-0.5 max-w-3xl">{textoDoMetodo(metodo)}</p>
            </div>
          </div>
          {exemplo && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 min-w-44">
              <p className="text-[10px] uppercase tracking-wide text-slate-500 font-bold">Exemplo · entrada R$ 10</p>
              <p className="font-black text-slate-900 dark:text-white">{formatarReais(exemplo.preco)}</p>
              {exemplo.indicadores && (
                <p className="text-[10px] text-slate-500">
                  Markup {formatarPercentual(exemplo.indicadores.markup)} · Margem {formatarPercentual(exemplo.indicadores.margem)}
                </p>
              )}
            </div>
          )}
        </div>

        <SegmentedTabs tabs={METODOS} activeTab={metodo} onChange={setMetodo} size="sm" />

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wide text-slate-500 font-bold">{rotuloParametro}</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={parametroTexto}
              onChange={(e) => setParametroTexto(e.target.value)}
              className="w-28 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wide text-slate-500 font-bold">Arredondamento</span>
            <select
              value={arredondamento}
              onChange={(e) => setArredondamento(e.target.value as ArredondamentoPreco)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
            >
              <option value="CENTAVOS">Centavos exatos</option>
              <option value="NOVENTA">Terminar em ,90</option>
              <option value="NOVENTA_NOVE">Terminar em ,99</option>
              <option value="INTEIRO">Real inteiro, para cima</option>
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-slate-600 dark:text-slate-300 font-bold">
            <input
              type="checkbox"
              checked={somenteVazios}
              onChange={(e) => setSomenteVazios(e.target.checked)}
              className="rounded border-slate-300"
            />
            Só onde o preço desta tabela está vazio
          </label>
          {podeEditar && (
            <button
              type="button"
              onClick={aplicarCalculo}
              className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black"
            >
              Calcular preços
            </button>
          )}
        </div>
      </section>

      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tags className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="font-black text-slate-900 dark:text-white">Tabela {tabelaAtiva.nome}</h3>
              {tabelaAtiva.descricao && (
                <p className="text-[11px] text-slate-500">{tabelaAtiva.descricao}</p>
              )}
            </div>
          </div>

          {podeEditar && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => abrirEditarTabela(tabelaAtiva)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1 hover:bg-slate-100"
              >
                <Edit className="w-3 h-3" />
                <span>Editar Tabela</span>
              </button>
              {!tabelaAtiva.fixa && (
                <button
                  type="button"
                  onClick={() => void excluirTabelaCustomizada(tabelaAtiva)}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-[11px] flex items-center gap-1 hover:bg-rose-100"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Excluir</span>
                </button>
              )}
            </div>
          )}
        </div>

        <ExcelFilterBadgeBar grid={excelGrid} />

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse">
            <thead className={TABLE_THEAD_CLASS}>
              <tr>
                <ExcelTh label="Código" colKey="codigo" grid={excelGrid} />
                <ExcelTh label="Produto" colKey="nome" grid={excelGrid} />
                <ExcelTh label="Categoria" colKey="categoria" grid={excelGrid} />
                <ExcelTh label="Entrada" colKey="custo" grid={excelGrid} align="right" />
                {tabelaAtiva.id !== 'DELIVERY' && (
                  <ExcelTh label="Venda Delivery" colKey="venda" grid={excelGrid} align="right" />
                )}
                <ExcelTh label="Preço Tabela" colKey="precoTabela" grid={excelGrid} align="right" />
                <ExcelTh label="Markup" colKey="markup" grid={excelGrid} align="right" />
                <ExcelTh label="Margem" colKey="margem" grid={excelGrid} align="right" />
                <ExcelTh label="Lucro" colKey="lucro" grid={excelGrid} align="right" />
                {tabelaAtiva.id === 'ATACADO' && (
                  <ExcelTh label="Qtd. Mín." colKey="qtdMin" grid={excelGrid} align="right" />
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {excelGrid.pagedRows.length === 0 ? (
                <TableEmptyRow
                  colSpan={tabelaAtiva.id === 'DELIVERY' ? 8 : tabelaAtiva.id === 'ATACADO' ? 10 : 9}
                  hasActiveFilters={excelGrid.hasActiveFilters}
                  onClearFilters={excelGrid.clearAllFilters}
                  emptyMessage="Nenhum produto encontrado para esta tabela."
                />
              ) : (
                excelGrid.pagedRows.map((produto) => {
                  const linha = lerLinha(produto);
                  const custo = custoDoProduto(produto);
                  const preco = Number(linha.preco);
                  const indicadores = Number.isFinite(preco) && linha.preco !== '' ? indicadoresPreco(custo, preco) : null;
                  const abaixoDoCusto = indicadores != null && indicadores.lucro < 0;
                  return (
                    <tr key={produto.id} className={TABLE_TR_CLASS}>
                      <td className={`${TABLE_TD_CLASS} font-mono text-[11px] font-bold text-slate-500`}>
                        {produto.codigo}
                      </td>
                      <td className={`${TABLE_TD_CLASS} font-black text-slate-900 dark:text-white max-w-[200px] truncate`} title={produto.nome}>
                        {produto.nome}
                      </td>
                      <td className={TABLE_TD_CLASS}>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px] uppercase">
                          {produto.categoria || 'OUTROS'}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                        {custo > 0 ? (
                          <span className="font-bold text-slate-700 dark:text-slate-200">{formatarReais(custo)}</span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700">Sem custo</span>
                        )}
                      </td>
                      {tabelaAtiva.id !== 'DELIVERY' && (
                        <td className={`${TABLE_TD_CLASS} text-right tabular-nums font-bold text-slate-600 dark:text-slate-300`}>
                          {formatarReais(Number(produto.precoRecarga) || 0)}
                        </td>
                      )}
                      <td className={`${TABLE_TD_CLASS} text-right`}>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!podeEditar}
                          value={linha.preco}
                          onChange={(e) => atualizar(produto, { preco: e.target.value })}
                          aria-label={`Preço de ${rotuloProduto(produto)}`}
                          placeholder={tabelaAtiva.id === 'DELIVERY' ? '0,00' : 'Usa Delivery'}
                          className="w-24 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-right text-xs"
                        />
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right tabular-nums font-bold ${abaixoDoCusto ? 'text-rose-700' : 'text-slate-700 dark:text-slate-200'}`}>
                        {indicadores ? formatarPercentual(indicadores.markup) : '—'}
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right tabular-nums font-bold ${abaixoDoCusto ? 'text-rose-700' : 'text-slate-700 dark:text-slate-200'}`}>
                        {indicadores ? formatarPercentual(indicadores.margem) : '—'}
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right tabular-nums font-bold ${abaixoDoCusto ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {indicadores ? formatarReais(indicadores.lucro) : '—'}
                      </td>
                      {tabelaAtiva.id === 'ATACADO' && (
                        <td className={`${TABLE_TD_CLASS} text-right`}>
                          <input
                            type="number"
                            min={1}
                            disabled={!podeEditar}
                            value={linha.qtdMin}
                            onChange={(e) => atualizar(produto, { qtdMin: e.target.value })}
                            aria-label={`Quantidade mínima de ${rotuloProduto(produto)}`}
                            placeholder="1"
                            className="w-16 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-right text-xs"
                          />
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
              </tbody>
            </table>
          <DataTableFooter
            grid={excelGrid}
            exportFilename={`tabela-preco-${tabelaAtiva.nome.toLowerCase().replace(/\s+/g, '-')}`}
            exportColumns={[
              { label: 'Código', colKey: 'codigo' },
              { label: 'Produto', colKey: 'nome' },
              { label: 'Categoria', colKey: 'categoria' },
              { label: 'Entrada', colKey: 'custo' },
              { label: 'Preço Tabela', colKey: 'precoTabela' },
              { label: 'Markup (%)', colKey: 'markup' },
              { label: 'Margem (%)', colKey: 'margem' },
              { label: 'Lucro', colKey: 'lucro' },
            ]}
          />
        </div>
      </section>

      {modalTabelaAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={salvarConfigTabela}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Tags className="w-4 h-4 text-amber-600" />
                <span>{tabelaEditando ? 'Editar Tabela de Preço' : 'Nova Tabela de Preço'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setModalTabelaAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nome da Tabela *</label>
                <input
                  type="text"
                  required
                  value={formTabelaNome}
                  onChange={(e) => setFormTabelaNome(e.target.value)}
                  placeholder="Ex: iFood, Parceiros, VIP"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Descrição (Opcional)</label>
                <input
                  type="text"
                  value={formTabelaDescricao}
                  onChange={(e) => setFormTabelaDescricao(e.target.value)}
                  placeholder="Ex: Preços especiais para clientes recorrentes"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setModalTabelaAberto(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoTabela}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black disabled:opacity-50"
              >
                {salvandoTabela ? 'Salvando...' : tabelaEditando ? 'Salvar Tabela' : 'Criar Tabela'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
