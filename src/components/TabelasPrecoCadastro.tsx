import React, { useMemo, useState } from 'react';
import { Calculator, Tags } from 'lucide-react';
import { Produto } from '../types';
import { useFeedback } from './FeedbackSystem';
import { SegmentedTabs } from './SegmentedTabs';
import { TopBarActions, TopBarTabs } from './TopBarPortal';

type TabelaPrecoId = 'DELIVERY' | 'BALCAO' | 'ATACADO';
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
  onSalvarProduto: (produto: Partial<Produto> & { id?: string }) => Promise<Produto | void>;
}

const METODOS: Array<{ id: MetodoPreco; label: string }> = [
  { id: 'MARKUP', label: 'Markup sobre o custo' },
  { id: 'MARGEM', label: 'Margem sobre a venda' },
  { id: 'ACRESCIMO', label: 'Acréscimo em R$' },
  { id: 'DESCONTO_VENDA', label: 'Desconto sobre a venda' },
];

function linhaDoProduto(produto: Produto, tabela: TabelaPrecoId): RascunhoLinha {
  if (tabela === 'DELIVERY') {
    return { preco: produto.precoRecarga != null ? String(produto.precoRecarga) : '', qtdMin: '' };
  }
  if (tabela === 'BALCAO') {
    return { preco: produto.precoBalcao != null ? String(produto.precoBalcao) : '', qtdMin: '' };
  }
  return {
    preco: produto.precoAtacado != null ? String(produto.precoAtacado) : '',
    qtdMin: produto.qtdMinimaAtacado != null ? String(produto.qtdMinimaAtacado) : '',
  };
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

export const TabelasPrecoCadastro: React.FC<Props> = ({ produtos, podeEditar, busca = '', onSalvarProduto }) => {
  const { toast } = useFeedback();
  const [tabela, setTabela] = useState<TabelaPrecoId>('BALCAO');
  const [rascunho, setRascunho] = useState<Record<string, RascunhoLinha>>({});
  const [salvando, setSalvando] = useState(false);
  const [metodo, setMetodo] = useState<MetodoPreco>('MARKUP');
  const [parametroTexto, setParametroTexto] = useState('30');
  const [arredondamento, setArredondamento] = useState<ArredondamentoPreco>('CENTAVOS');
  const [somenteVazios, setSomenteVazios] = useState(false);

  const termo = busca.trim().toLowerCase();
  const visiveis = useMemo(
    () =>
      produtos.filter((produto) => {
        if (!termo) return true;
        return (
          produto.nome.toLowerCase().includes(termo) ||
          (produto.marca || '').toLowerCase().includes(termo) ||
          (produto.codigoBarras || '').toLowerCase().includes(termo) ||
          (produto.codigo || '').toLowerCase().includes(termo)
        );
      }),
    [produtos, termo]
  );

  const lerLinha = (produto: Produto) => rascunho[produto.id] || linhaDoProduto(produto, tabela);

  const alterados = produtos.filter((produto) => {
    const atual = linhaDoProduto(produto, tabela);
    const editado = rascunho[produto.id];
    if (!editado) return false;
    return editado.preco !== atual.preco || editado.qtdMin !== atual.qtdMin;
  });

  const atualizar = (produto: Produto, patch: Partial<RascunhoLinha>) => {
    setRascunho((prev) => ({
      ...prev,
      [produto.id]: { ...(prev[produto.id] || linhaDoProduto(produto, tabela)), ...patch },
    }));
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
    visiveis.forEach((produto) => {
      const atual = linhaDoProduto(produto, tabela);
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
        if (tabela === 'DELIVERY') {
          payload.precoRecarga = Number(linha.preco) || 0;
        } else if (tabela === 'BALCAO') {
          payload.precoBalcao = linha.preco === '' ? null : Number(linha.preco) || 0;
        } else {
          payload.precoAtacado = linha.preco === '' ? null : Number(linha.preco) || 0;
          payload.qtdMinimaAtacado = linha.qtdMin === '' ? null : Math.max(1, Number(linha.qtdMin) || 1);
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

  const textoTabela =
    tabela === 'DELIVERY'
      ? 'Preço de venda usado no delivery. O preço de entrada ajuda a compor esse valor.'
      : tabela === 'BALCAO'
        ? 'Preço de retirada no balcão. Vazio faz o PDV usar o preço de venda.'
        : 'Preço de atacado e a quantidade mínima para ele valer. Vazio usa o preço de venda.';

  const rotuloParametro =
    metodo === 'MARKUP' ? 'Markup (%)' : metodo === 'MARGEM' ? 'Margem (%)' : metodo === 'ACRESCIMO' ? 'Acréscimo (R$)' : 'Desconto (%)';

  return (
    <div className="space-y-3 text-xs">
      <TopBarTabs>
        <SegmentedTabs
          tabs={[
            { id: 'DELIVERY', label: 'Delivery' },
            { id: 'BALCAO', label: 'Balcão' },
            { id: 'ATACADO', label: 'Atacado' },
          ]}
          activeTab={tabela}
          onChange={(id) => {
            setTabela(id);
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
        <div className="flex items-center gap-2">
          <Tags className="w-4 h-4 text-amber-700" />
          <h3 className="font-black text-slate-900 dark:text-white">
            Tabela {tabela === 'DELIVERY' ? 'Delivery' : tabela === 'BALCAO' ? 'Balcão' : 'Atacado'}
          </h3>
        </div>
        <p className="text-[11px] text-slate-500">{textoTabela}</p>

        {visiveis.length === 0 ? (
          <p className="py-8 text-center text-slate-500">Nenhum produto encontrado para esta tabela.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-2">Produto</th>
                  <th className="py-2 pr-2">Preço de entrada</th>
                  {tabela !== 'DELIVERY' && <th className="py-2 pr-2">Preço de venda</th>}
                  <th className="py-2 pr-2">Preço nesta tabela</th>
                  <th className="py-2 pr-2">Markup</th>
                  <th className="py-2 pr-2">Margem</th>
                  <th className="py-2 pr-2">Lucro</th>
                  {tabela === 'ATACADO' && <th className="py-2 pr-2">Qtd. mínima</th>}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((produto) => {
                  const linha = lerLinha(produto);
                  const custo = custoDoProduto(produto);
                  const preco = Number(linha.preco);
                  const indicadores = Number.isFinite(preco) ? indicadoresPreco(custo, preco) : null;
                  const abaixoDoCusto = indicadores != null && indicadores.lucro < 0;
                  return (
                    <tr key={produto.id} className="border-t border-slate-200 dark:border-slate-800">
                      <td className="py-2 pr-2">
                        <p className="font-black text-slate-900 dark:text-white">{produto.nome}</p>
                        <p className="text-[10px] text-slate-500">{produto.categoria}</p>
                      </td>
                      <td className="py-2 pr-2">
                        {custo > 0 ? (
                          <span className="font-bold text-slate-700 dark:text-slate-200">{formatarReais(custo)}</span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700">Sem custo</span>
                        )}
                      </td>
                      {tabela !== 'DELIVERY' && (
                        <td className="py-2 pr-2 font-bold text-slate-600 dark:text-slate-300">
                          {formatarReais(Number(produto.precoRecarga) || 0)}
                        </td>
                      )}
                      <td className="py-2 pr-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!podeEditar}
                          value={linha.preco}
                          onChange={(e) => atualizar(produto, { preco: e.target.value })}
                          aria-label={`Preço de ${produto.nome}`}
                          placeholder={tabela === 'DELIVERY' ? '0,00' : 'Usa o preço de venda'}
                          className="w-28 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                        />
                      </td>
                      <td className={`py-2 pr-2 font-bold ${abaixoDoCusto ? 'text-rose-700' : 'text-slate-700 dark:text-slate-200'}`}>
                        {indicadores ? formatarPercentual(indicadores.markup) : '—'}
                      </td>
                      <td className={`py-2 pr-2 font-bold ${abaixoDoCusto ? 'text-rose-700' : 'text-slate-700 dark:text-slate-200'}`}>
                        {indicadores ? formatarPercentual(indicadores.margem) : '—'}
                      </td>
                      <td className={`py-2 pr-2 font-bold ${abaixoDoCusto ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {indicadores ? formatarReais(indicadores.lucro) : '—'}
                      </td>
                      {tabela === 'ATACADO' && (
                        <td className="py-2 pr-2">
                          <input
                            type="number"
                            min={1}
                            disabled={!podeEditar}
                            value={linha.qtdMin}
                            onChange={(e) => atualizar(produto, { qtdMin: e.target.value })}
                            aria-label={`Quantidade mínima de ${produto.nome}`}
                            placeholder="1"
                            className="w-20 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
