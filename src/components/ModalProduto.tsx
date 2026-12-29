import React, { useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  Check,
  ChefHat,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Plus,
  Sparkles,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ItemEstruturaProduto,
  Produto,
  Role,
  TabelaPrecoConfig,
  TipoItemProduto,
  TipoVasilhame,
} from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { normalizarCodigoProduto, rotuloProduto } from '../lib/produto';
import { obterPrecoProdutoTabela } from '../lib/tabelasPreco';
import {
  fatorUnidadeInsumo,
  quantidadePorUnidadeComRendimento,
  unidadesCompativeis,
} from '../lib/producao';
import { useFeedback } from './FeedbackSystem';
import { useIsTabActive } from '../contexts/ActiveTabContext';

export type AbaModalProduto = 'dados' | 'precos' | 'catalogo' | 'composicao';

const UNIDADES_MEDIDA = ['CENTO', 'UN', 'KG', 'G', 'L', 'ML', 'PACOTE', 'CX', 'GL'];

interface ModalProdutoProps {
  produto: Partial<Produto> | null;
  initialTab?: AbaModalProduto;
  produtos: Produto[];
  tabelasPreco: TabelaPrecoConfig[];
  rolesProducao: Role[];
  temProducao: boolean;
  temVasilhames: boolean;
  podeEditarRegras: boolean;
  onClose: () => void;
  onSave: (produto: Partial<Produto> & { id?: string }) => Promise<Produto | void>;
}

function calcularCustoLinhaInsumo(
  insumo: Produto | undefined,
  qtdNaUnidadeReceita: number,
  unidadeReceita: string
): number {
  if (!insumo) return 0;
  const custoUnidade = Number(insumo.precoCusto ?? insumo.precoRecarga ?? 0);
  if (!Number.isFinite(custoUnidade) || custoUnidade <= 0) return 0;
  const fator = fatorUnidadeInsumo(unidadeReceita, insumo.unidadeMedida);
  return Number((custoUnidade * Math.max(0, Number(qtdNaUnidadeReceita) || 0) * fator).toFixed(4));
}

export const ModalProduto: React.FC<ModalProdutoProps> = ({
  produto,
  initialTab = 'dados',
  produtos,
  tabelasPreco,
  rolesProducao,
  temProducao,
  temVasilhames,
  podeEditarRegras,
  onClose,
  onSave,
}) => {
  const { toast } = useFeedback();
  const isTabActive = useIsTabActive();

  const [aba, setAba] = useState<AbaModalProduto>(initialTab);
  const [form, setForm] = useState<Partial<Produto>>({});
  const [salvando, setSalvando] = useState(false);

  // Combo state
  const [comboProdutoId, setComboProdutoId] = useState('');
  const [comboQtd, setComboQtd] = useState(1);

  // Image state
  const [buscandoImagem, setBuscandoImagem] = useState(false);
  const [importandoImagem, setImportandoImagem] = useState(false);
  const [imagensBuscadas, setImagensBuscadas] = useState<
    Array<{ url: string; thumbUrl: string; title: string; source: string }>
  >([]);
  const [consultaImagemCustom, setConsultaImagemCustom] = useState('');

  // Composição / Ficha técnica state
  const [itensEstrutura, setItensEstrutura] = useState<ItemEstruturaProduto[]>([]);
  const [estruturaCarregada, setEstruturaCarregada] = useState(false);
  const [carregandoEstrutura, setCarregandoEstrutura] = useState(false);
  const [novoInsumoId, setNovoInsumoId] = useState('');
  const [novaQtdInsumo, setNovaQtdInsumo] = useState<number>(1);
  const [novaUnidadeInsumo, setNovaUnidadeInsumo] = useState('KG');
  const [novaPerdaInsumo, setNovaPerdaInsumo] = useState<number>(0);

  // Initialize form state when `produto` opens/changes
  useEffect(() => {
    if (!produto) return;
    const tipoItemPadrao: TipoItemProduto =
      produto.tipoItem || (temProducao && !produto.id ? 'PRODUTO_FINAL' : 'REVENDA');
    const unidadePadrao =
      produto.unidadeMedida || (tipoItemPadrao === 'PRODUTO_FINAL' ? 'CENTO' : 'UN');
    const categoriaPadrao = produto.categoria || (temVasilhames ? 'GAS' : 'CONVENIENCIA');

    setForm({
      ...produto,
      tipoItem: tipoItemPadrao,
      unidadeMedida: unidadePadrao,
      categoria: categoriaPadrao,
      tipoVasilhame: produto.tipoVasilhame || 'NENHUM',
      permiteVendaCasco: Boolean(produto.permiteVendaCasco),
      exibirNoCatalogo: produto.exibirNoCatalogo !== false,
      maisUtilizado: Boolean(produto.maisUtilizado),
      ehCombo: Boolean(produto.ehCombo),
      itensCombo: produto.itensCombo ? [...produto.itensCombo] : [],
      precosTabelas: produto.precosTabelas ? { ...produto.precosTabelas } : {},
    });
    setAba(initialTab === 'composicao' && !temProducao ? 'dados' : initialTab);
    setImagensBuscadas([]);
    setConsultaImagemCustom('');
    setComboProdutoId('');
    setComboQtd(1);
    setNovoInsumoId('');
    setNovaQtdInsumo(1);
    setNovaPerdaInsumo(0);

    if (temProducao && produto.id) {
      setCarregandoEstrutura(true);
      fetch(`/api/produtos/${produto.id}/estrutura`, {
        headers: { 'Content-Type': 'application/json' },
      })
        .then((res) => (res.ok ? res.json() : []))
        .then((data) => {
          setItensEstrutura(Array.isArray(data) ? data : []);
          setEstruturaCarregada(true);
        })
        .catch(() => {
          setItensEstrutura([]);
          setEstruturaCarregada(false);
        })
        .finally(() => setCarregandoEstrutura(false));
    } else {
      setItensEstrutura([]);
      setEstruturaCarregada(false);
      setCarregandoEstrutura(false);
    }
  }, [produto, initialTab, temProducao, temVasilhames]);

  // Close on Escape
  useEffect(() => {
    if (!produto || !isTabActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !salvando) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [produto, salvando, onClose, isTabActive]);

  const resumoCombo = useMemo(() => {
    const lista = form.itensCombo || [];
    let somaPreco = 0;
    let somaCusto = 0;
    for (const ic of lista) {
      const p = produtos.find((item) => item.id === ic.produtoId);
      if (!p) continue;
      const q = Number(ic.quantidade) || 0;
      somaPreco += (Number(p.precoRecarga) || 0) * q;
      somaCusto += (Number(p.precoCusto) || 0) * q;
    }
    return { somaPreco, somaCusto };
  }, [form.itensCombo, produtos]);

  if (!produto) return null;

  const isEdicao = Boolean(form.id);
  const temCasco = (form.tipoVasilhame || 'NENHUM') !== 'NENHUM';
  const custoAtual = Number(form.precoCusto ?? 0);
  const temReceita = temProducao && itensEstrutura.length > 0;

  const setPrecoTabela = (tabelaId: string, rawVal: string) => {
    const num = rawVal === '' ? undefined : Math.max(0, Number(rawVal) || 0);
    if (tabelaId === 'DELIVERY') {
      setForm((prev) => ({ ...prev, precoRecarga: num ?? 0 }));
    } else if (tabelaId === 'BALCAO') {
      setForm((prev) => ({ ...prev, precoBalcao: num }));
    } else if (tabelaId === 'ATACADO') {
      setForm((prev) => ({ ...prev, precoAtacado: num }));
    } else {
      setForm((prev) => {
        const nextMap = { ...(prev.precosTabelas || {}) };
        if (num === undefined) {
          delete nextMap[tabelaId];
        } else {
          nextMap[tabelaId] = num;
        }
        return { ...prev, precosTabelas: nextMap };
      });
    }
  };

  const buscarImagens = async (termoManual?: string) => {
    setBuscandoImagem(true);
    try {
      const res = await fetch('/api/produtos/buscar-imagens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: termoManual ?? consultaImagemCustom.trim(),
          nome: form.nome,
          marca: form.marca,
          categoria: form.categoria,
          descricao: form.descricao,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao buscar imagens.');
      setImagensBuscadas(Array.isArray(data.imagens) ? data.imagens : []);
      if (!data.imagens?.length) {
        toast.aviso('Nenhuma imagem encontrada. Tente ajustar o termo de busca.');
      }
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao buscar imagens na internet.');
    } finally {
      setBuscandoImagem(false);
    }
  };

  const importarImagem = async (origem: { url?: string; dataUrl?: string }) => {
    setImportandoImagem(true);
    try {
      const res = await fetch('/api/produtos/importar-imagem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...origem,
          produtoId: form.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Não foi possível importar a imagem.');
      setForm((prev) => ({ ...prev, imagemUrl: data.imagemUrl }));
      toast.sucesso(
        data.hospedada ? 'Imagem importada e hospedada no catálogo!' : 'Imagem vinculada ao produto!'
      );
    } catch (err: any) {
      toast.erro(err?.message || 'Falha ao importar imagem.');
    } finally {
      setImportandoImagem(false);
    }
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nome?.trim()) {
      setAba('dados');
      toast.erro('Informe o nome do produto.');
      return;
    }
    const codigoNormalizado = normalizarCodigoProduto(form.codigo);
    if (
      codigoNormalizado &&
      produtos.some(
        (p) => p.id !== form.id && normalizarCodigoProduto(p.codigo) === codigoNormalizado
      )
    ) {
      setAba('dados');
      toast.erro('Já existe um produto com este código.');
      return;
    }
    if (form.ehCombo && (!form.itensCombo || form.itensCombo.length === 0)) {
      setAba('dados');
      toast.erro('Adicione pelo menos 1 componente ao Kit / Combo ou desmarque a opção.');
      return;
    }

    try {
      setSalvando(true);
      const rendimento = Math.max(0.0001, Number(form.rendimentoReceita) || 1);
      let custoCalculado = Number(form.precoCusto ?? 0);

      const estruturaAtualizada = itensEstrutura.map((it) => {
        const insumo = produtos.find((p) => p.id === it.insumoId);
        const bruta =
          it.quantidadeBrutaLote != null
            ? Number(it.quantidadeBrutaLote)
            : Number(it.quantidadeNecessaria) * rendimento;
        const perdaPct = Math.max(0, Number(it.perdaPercentual ?? 0) || 0);
        const qtdPorUnidade = quantidadePorUnidadeComRendimento(bruta, rendimento, perdaPct);
        const custoLinha = calcularCustoLinhaInsumo(insumo, qtdPorUnidade, it.unidadeMedida);
        return {
          ...it,
          quantidadeBrutaLote: bruta,
          rendimentoLote: rendimento,
          perdaPercentual: perdaPct,
          quantidadeNecessaria: qtdPorUnidade,
          custoEstimado: custoLinha || it.custoEstimado || 0,
        };
      });

      if (temProducao && estruturaAtualizada.length > 0) {
        const somaReceitaUnit = estruturaAtualizada.reduce(
          (acc, it) => acc + (Number(it.custoEstimado) || 0),
          0
        );
        if (somaReceitaUnit > 0) {
          custoCalculado = Number(somaReceitaUnit.toFixed(2));
        }
      }

      const temComposicao = estruturaAtualizada.length > 0;
      const payloadProduto: Partial<Produto> = {
        ...form,
        nome: form.nome.trim(),
        precoCusto: custoCalculado,
        geraOpAutomatica: Boolean(form.geraOpAutomatica) && temComposicao,
        itensCombo: form.ehCombo ? form.itensCombo || [] : [],
        permiteVendaCasco: temCasco ? Boolean(form.permiteVendaCasco) : false,
      };
      if (codigoNormalizado) payloadProduto.codigo = codigoNormalizado;
      else delete payloadProduto.codigo;

      const prodSalvo = await onSave(payloadProduto);
      const targetId = form.id || (prodSalvo as Produto | undefined)?.id;

      if (temProducao && targetId && (estruturaCarregada || temComposicao)) {
        const resEst = await fetch(`/api/produtos/${targetId}/estrutura`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itens: estruturaAtualizada }),
        });
        if (!resEst.ok) {
          throw new Error('Produto salvo, mas houve erro ao gravar a Ficha Técnica.');
        }
      }

      toast.sucesso(
        temProducao && temComposicao
          ? 'Produto e ficha técnica salvos com sucesso!'
          : 'Produto salvo com sucesso!'
      );
      onClose();
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao salvar produto.');
    } finally {
      setSalvando(false);
    }
  };

  const abas: Array<{ id: AbaModalProduto; label: string; icon: React.ReactNode }> = [
    { id: 'dados', label: 'Dados & Estoque', icon: <Package className="w-3.5 h-3.5" /> },
    { id: 'precos', label: 'Preços', icon: <Tags className="w-3.5 h-3.5" /> },
    { id: 'catalogo', label: 'Catálogo & Foto', icon: <ImageIcon className="w-3.5 h-3.5" /> },
    ...(temProducao
      ? [{ id: 'composicao' as const, label: 'Composição', icon: <ChefHat className="w-3.5 h-3.5" /> }]
      : []),
  ];

  const inputClass =
    'w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/40';
  const labelClass = 'block font-bold text-slate-700 dark:text-slate-300 mb-1 text-[11px]';

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
      onClick={() => !salvando && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdicao ? `Editar: ${form.nome}` : 'Cadastrar Novo Produto'}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#eaecf0] dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
      >
        {/* Header fixo */}
        <div className="bg-slate-50 dark:bg-slate-800/90 px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate">
              {isEdicao ? `Editar: ${form.nome || 'Produto'}` : 'Cadastrar Novo Produto'}
            </h3>
            {isEdicao && form.codigo && (
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                Código: {form.codigo}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={salvando}
            aria-label="Fechar modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de abas fixa */}
        <div className="px-4 pt-3 pb-2 bg-[#eaecf0] dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800">
            {abas.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAba(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                  aba === tab.id
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSalvar} className="flex flex-col flex-1 min-h-0">
          {/* Corpo rolável */}
          <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
            {/* ABA 1: DADOS & ESTOQUE */}
            {aba === 'dados' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Nome do Produto / Insumo *</label>
                    <input
                      type="text"
                      value={form.nome || ''}
                      onChange={(e) => setForm({ ...form, nome: e.target.value })}
                      placeholder={
                        form.tipoItem === 'PRODUTO_FINAL'
                          ? 'Ex: Coxinha de Frango com Catupiry (Cento)'
                          : form.tipoItem === 'INSUMO_MATERIA_PRIMA'
                          ? 'Ex: Farinha de Trigo Especial 1kg'
                          : 'Ex: Gás de Cozinha P13'
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Código do produto</label>
                    <input
                      type="text"
                      value={form.codigo || ''}
                      onChange={(e) =>
                        setForm({ ...form, codigo: normalizarCodigoProduto(e.target.value) })
                      }
                      placeholder="Ex: GAS-P13 (opcional)"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Código de Barras (EAN / GTIN)</label>
                    <input
                      type="text"
                      value={form.codigoBarras || ''}
                      onChange={(e) => setForm({ ...form, codigoBarras: e.target.value })}
                      placeholder="Ex: 7891234567890"
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Marca / Fornecedor</label>
                    <input
                      type="text"
                      value={form.marca || ''}
                      onChange={(e) => setForm({ ...form, marca: e.target.value })}
                      placeholder="Ex: Dona Benta, Ultragaz"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Categoria *</label>
                    <select
                      value={form.categoria || 'CONVENIENCIA'}
                      onChange={(e) => setForm({ ...form, categoria: e.target.value as any })}
                      className={inputClass}
                    >
                      <option value="GAS">🔥 Gás GLP</option>
                      <option value="AGUA">💧 Água Mineral</option>
                      <option value="BEBIDAS">🍺 Bebidas</option>
                      <option value="CONVENIENCIA">🛒 Conveniência</option>
                      <option value="SALGADOS">🥟 Salgados</option>
                      <option value="ALIMENTOS">🍽️ Alimentos</option>
                      <option value="INSUMOS">🌾 Insumos</option>
                      <option value="OUTROS">📦 Outros</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelClass}>Unidade de Medida</label>
                    <select
                      value={form.unidadeMedida || 'UN'}
                      onChange={(e) => setForm({ ...form, unidadeMedida: e.target.value })}
                      className={inputClass}
                    >
                      {!UNIDADES_MEDIDA.includes(form.unidadeMedida || 'UN') && (
                        <option value={form.unidadeMedida}>{form.unidadeMedida}</option>
                      )}
                      <option value="UN">UN (Unidade)</option>
                      <option value="CENTO">CENTO (100 un)</option>
                      <option value="KG">KG (Quilo)</option>
                      <option value="G">G (Grama)</option>
                      <option value="L">L (Litro)</option>
                      <option value="ML">ML (Mililitro)</option>
                      <option value="PACOTE">PACOTE</option>
                      <option value="CX">CX (Caixa)</option>
                      <option value="GL">GL (Galão)</option>
                    </select>
                  </div>

                  {temProducao && (
                    <div>
                      <label className={labelClass}>Tipo do Item</label>
                      <select
                        value={form.tipoItem || 'REVENDA'}
                        onChange={(e) =>
                          setForm({ ...form, tipoItem: e.target.value as TipoItemProduto })
                        }
                        className={inputClass}
                      >
                        <option value="REVENDA">Revenda Padrão</option>
                        <option value="PRODUTO_FINAL">Produto Final (Produção Própria)</option>
                        <option value="INSUMO_MATERIA_PRIMA">Insumo / Matéria-Prima</option>
                      </select>
                    </div>
                  )}

                  {temVasilhames && (
                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label className={labelClass}>Vasilhame / Casco Retornável</label>
                        <select
                          value={form.tipoVasilhame || 'NENHUM'}
                          onChange={(e) => {
                            const novo = e.target.value as TipoVasilhame;
                            setForm({
                              ...form,
                              tipoVasilhame: novo,
                              permiteVendaCasco: novo !== 'NENHUM' ? form.permiteVendaCasco ?? true : false,
                            });
                          }}
                          className={inputClass}
                        >
                          <option value="NENHUM">Nenhum (Sem casco retornável)</option>
                          <option value="P13">Botijão P13 (GLP 13kg)</option>
                          <option value="P20L">Galão 20L (Água Mineral)</option>
                          <option value="P45">Cilindro P45 (GLP 45kg)</option>
                        </select>
                      </div>

                      {temCasco && (
                        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(form.permiteVendaCasco)}
                            onChange={(e) =>
                              setForm({ ...form, permiteVendaCasco: e.target.checked })
                            }
                            className="rounded text-blue-600"
                          />
                          <span>Permite venda completo (com casco)</span>
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Estoque */}
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-xs">
                      <Boxes className="w-4 h-4 text-emerald-600" />
                      <span>Controle de Estoque</span>
                    </span>
                    {isEdicao && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Saldos são ajustados pelo módulo de Estoque (auditoria)
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={labelClass}>
                        {isEdicao ? 'Saldo Atual (Cheio)' : 'Estoque Inicial (Cheio)'}
                      </label>
                      {isEdicao ? (
                        <div className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 font-mono font-black text-slate-700 dark:text-slate-200">
                          {form.estoqueCheio ?? 0} {form.unidadeMedida || 'UN'}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={form.estoqueCheio ?? 0}
                          onChange={(e) =>
                            setForm({ ...form, estoqueCheio: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className={`${inputClass} font-mono font-bold`}
                        />
                      )}
                    </div>

                    {temVasilhames && temCasco && (
                      <div>
                        <label className={labelClass}>
                          {isEdicao ? 'Saldo Atual (Vazio)' : 'Estoque Inicial (Vazio)'}
                        </label>
                        {isEdicao ? (
                          <div className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 font-mono font-black text-slate-700 dark:text-slate-200">
                            {form.estoqueVazio ?? 0} un
                          </div>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={form.estoqueVazio ?? 0}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                estoqueVazio: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={`${inputClass} font-mono font-bold`}
                          />
                        )}
                      </div>
                    )}

                    <div>
                      <label className={labelClass}>Estoque Mínimo (Alerta)</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={form.estoqueMinimo ?? 5}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            estoqueMinimo: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inputClass} font-mono font-bold`}
                      />
                    </div>
                  </div>
                </div>

                {/* Kit / Combo */}
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.ehCombo)}
                        onChange={(e) => setForm({ ...form, ehCombo: e.target.checked })}
                        className="rounded text-indigo-600"
                      />
                      <Layers className="w-3.5 h-3.5 text-indigo-600" />
                      <span>É Kit / Combo Promocional</span>
                    </label>
                    {form.ehCombo && (form.itensCombo?.length || 0) > 0 && (
                      <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        Soma Delivery: {formatarMoeda(resumoCombo.somaPreco)}
                        {podeEditarRegras && resumoCombo.somaCusto > 0
                          ? ` • Custo: ${formatarMoeda(resumoCombo.somaCusto)}`
                          : ''}
                      </span>
                    )}
                  </div>

                  {form.ehCombo && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="text-[11px] font-bold text-indigo-800 dark:text-indigo-300">
                        Componentes do Combo (baixados automaticamente na venda):
                      </div>
                      {(form.itensCombo || []).map((ic, idx) => (
                        <div
                          key={`${ic.produtoId}-${idx}`}
                          className="flex items-center justify-between gap-2 p-1.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700"
                        >
                          <span className="font-semibold truncate flex-1">
                            {rotuloProduto(
                              produtos.find((p) => p.id === ic.produtoId),
                              ic.produtoNome || ic.produtoId
                            )}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="number"
                              min="1"
                              value={ic.quantidade}
                              onChange={(e) => {
                                const q = Math.max(1, Number(e.target.value) || 1);
                                setForm((prev) => ({
                                  ...prev,
                                  itensCombo: (prev.itensCombo || []).map((item, i) =>
                                    i === idx ? { ...item, quantidade: q } : item
                                  ),
                                }));
                              }}
                              aria-label="Quantidade do item no combo"
                              className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-right tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setForm({
                                  ...form,
                                  itensCombo: (form.itensCombo || []).filter((_, i) => i !== idx),
                                })
                              }
                              className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                              title="Remover componente"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                      <div className="flex gap-2">
                        <select
                          value={comboProdutoId}
                          onChange={(e) => setComboProdutoId(e.target.value)}
                          className="flex-1 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        >
                          <option value="">Selecionar componente...</option>
                          {produtos
                            .filter(
                              (p) =>
                                p.id !== form.id &&
                                !p.ehCombo &&
                                !(form.itensCombo || []).some((ic) => ic.produtoId === p.id)
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {rotuloProduto(p)}
                              </option>
                            ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          value={comboQtd}
                          onChange={(e) => setComboQtd(Math.max(1, Number(e.target.value) || 1))}
                          className="w-16 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-right"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!comboProdutoId) return;
                            const comp = produtos.find((p) => p.id === comboProdutoId);
                            const listaAtual = form.itensCombo || [];
                            setForm({
                              ...form,
                              itensCombo: [
                                ...listaAtual,
                                { produtoId: comboProdutoId, produtoNome: comp?.nome, quantidade: comboQtd },
                              ],
                            });
                            setComboProdutoId('');
                            setComboQtd(1);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs cursor-pointer"
                        >
                          + Item
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ABA 2: PREÇOS */}
            {aba === 'precos' && (
              <div className="space-y-4">
                {podeEditarRegras && (
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-end justify-between gap-3">
                    <div className="w-full sm:w-56">
                      <label className={labelClass}>Preço de Custo (R$)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={temReceita}
                        value={form.precoCusto ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            precoCusto: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        placeholder="0,00"
                        className={`${inputClass} font-mono font-bold text-right disabled:opacity-60`}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex-1">
                      {temReceita
                        ? 'Custo calculado automaticamente pela Ficha Técnica (aba Composição).'
                        : 'Informe o custo unitário para acompanhar margem e lucro em tempo real.'}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {tabelasPreco.map((tab) => {
                    const val = obterPrecoProdutoTabela(form as Produto, tab.id);
                    const precoNum = val != null ? Number(val) : 0;
                    const lucro = precoNum > 0 && custoAtual > 0 ? precoNum - custoAtual : null;
                    const margem = lucro !== null && precoNum > 0 ? (lucro / precoNum) * 100 : null;
                    const abaixoDoCusto = lucro !== null && lucro < 0;

                    return (
                      <div
                        key={tab.id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-slate-900 dark:text-white text-xs">
                            {tab.nome}
                            {tab.id === 'DELIVERY' ? ' (Padrão)' : ''}
                          </span>
                          {podeEditarRegras && margem !== null && (
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                                abaixoDoCusto
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              }`}
                            >
                              Margem {margem.toFixed(1)}% ({formatarMoeda(lucro!)})
                            </span>
                          )}
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={val ?? ''}
                          onChange={(e) => setPrecoTabela(tab.id, e.target.value)}
                          placeholder={tab.id === 'DELIVERY' ? '0,00' : 'Vazio usa Delivery'}
                          className={`${inputClass} font-mono font-black text-right`}
                        />
                        {tab.id === 'ATACADO' && (
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                              Qtd. mínima atacado:
                            </span>
                            <input
                              type="number"
                              min="1"
                              value={form.qtdMinimaAtacado ?? ''}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  qtdMinimaAtacado:
                                    e.target.value === ''
                                      ? undefined
                                      : Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              placeholder="Ex: 5"
                              className="w-24 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-right tabular-nums"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {temVasilhames && form.permiteVendaCasco && (
                    <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-blue-900 dark:text-blue-200 text-xs">
                          Completo (Produto + Casco {form.tipoVasilhame})
                        </span>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.precoCompleto ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            precoCompleto:
                              e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        placeholder="0,00"
                        className={`${inputClass} font-mono font-black text-right`}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ABA 3: CATÁLOGO & FOTO */}
            {aba === 'catalogo' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.exibirNoCatalogo !== false}
                      onChange={(e) => setForm({ ...form, exibirNoCatalogo: e.target.checked })}
                      className="rounded text-emerald-600"
                    />
                    <span>Exibir no Catálogo Online</span>
                  </label>
                  <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.maisUtilizado)}
                      onChange={(e) => setForm({ ...form, maisUtilizado: e.target.checked })}
                      className="rounded text-amber-500"
                    />
                    <span>Fixar nos Mais Utilizados ⭐</span>
                  </label>
                </div>

                <div>
                  <label className={labelClass}>Descrição para o Catálogo Online</label>
                  <textarea
                    rows={3}
                    value={form.descricao || ''}
                    onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                    placeholder="Ex: Botijão de gás 13kg com lacre original, entrega rápida na sua região."
                    className={inputClass}
                  />
                </div>

                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-blue-600" />
                      <span>Imagem do Produto</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-bold text-[11px] cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1">
                        <Upload className="w-3 h-3" />
                        <span>Enviar Arquivo</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result === 'string') {
                                importarImagem({ dataUrl: reader.result });
                              }
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={buscandoImagem || !form.nome?.trim()}
                        onClick={() => buscarImagens()}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        {buscandoImagem ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        <span>{buscandoImagem ? 'Buscando...' : 'Buscar na Internet'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="w-16 h-16 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                      {form.imagemUrl ? (
                        <img
                          src={form.imagemUrl}
                          alt={form.nome || 'Produto'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-300 dark:text-slate-600" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <input
                        type="url"
                        value={form.imagemUrl || ''}
                        onChange={(e) => setForm({ ...form, imagemUrl: e.target.value })}
                        placeholder="URL da imagem ou busque pela descrição..."
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={consultaImagemCustom}
                          onChange={(e) => setConsultaImagemCustom(e.target.value)}
                          placeholder="Termo opcional para refinar a busca (ex: botijão gás 13kg)"
                          className="flex-1 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                        />
                        {form.imagemUrl && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, imagemUrl: '' })}
                            className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-bold text-[11px] hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {imagensBuscadas.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-slate-700">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Clique em uma imagem para importar e hospedar no catálogo:</span>
                        {importandoImagem && (
                          <span className="text-blue-600 font-bold">Importando...</span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2 max-h-44 overflow-y-auto">
                        {imagensBuscadas.map((img, i) => (
                          <button
                            key={img.url + i}
                            type="button"
                            disabled={importandoImagem}
                            onClick={() => importarImagem({ url: img.url })}
                            className={`group relative rounded-lg overflow-hidden border bg-white dark:bg-slate-900 text-left cursor-pointer transition-all ${
                              form.imagemUrl === img.url
                                ? 'border-blue-600 ring-2 ring-blue-400'
                                : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                            }`}
                            title={`${img.title} (${img.source})`}
                          >
                            <img
                              src={img.thumbUrl}
                              alt={img.title}
                              className="w-full h-16 object-cover"
                            />
                            <span className="block px-1 py-0.5 text-[9px] font-bold text-slate-600 dark:text-slate-300 truncate bg-slate-50 dark:bg-slate-800">
                              {img.source}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ABA 4: COMPOSIÇÃO / FICHA TÉCNICA */}
            {aba === 'composicao' && temProducao && (() => {
              const rendimentoAtual = Math.max(0.0001, Number(form.rendimentoReceita) || 1);
              const custoLote = itensEstrutura.reduce((acc, it) => {
                const ins = produtos.find((p) => p.id === it.insumoId);
                const bruta =
                  it.quantidadeBrutaLote != null
                    ? Number(it.quantidadeBrutaLote)
                    : Number(it.quantidadeNecessaria) * rendimentoAtual;
                const perdaPct = Math.max(0, Number(it.perdaPercentual ?? 0) || 0);
                return (
                  acc +
                  calcularCustoLinhaInsumo(ins, bruta * (1 + perdaPct / 100), it.unidadeMedida)
                );
              }, 0);
              const custoUnit = custoLote / rendimentoAtual;
              const precoVendaRef = Number(form.precoRecarga ?? 0);
              const margemPct =
                precoVendaRef > 0 && custoUnit > 0
                  ? ((precoVendaRef - custoUnit) / precoVendaRef) * 100
                  : null;

              const atualizarCustoModal = (
                lista: ItemEstruturaProduto[],
                rend = rendimentoAtual
              ) => {
                const totalUnit = lista.reduce((acc, it) => {
                  const pIns = produtos.find((p) => p.id === it.insumoId);
                  const bruta =
                    it.quantidadeBrutaLote != null
                      ? Number(it.quantidadeBrutaLote)
                      : Number(it.quantidadeNecessaria) * rend;
                  const perdaPct = Math.max(0, Number(it.perdaPercentual ?? 0) || 0);
                  const qtdUnit = quantidadePorUnidadeComRendimento(bruta, rend, perdaPct);
                  return acc + calcularCustoLinhaInsumo(pIns, qtdUnit, it.unidadeMedida);
                }, 0);
                setForm((prev) => ({
                  ...prev,
                  precoCusto: Number(totalUnit.toFixed(2)),
                  geraOpAutomatica: lista.length > 0 && Boolean(prev.geraOpAutomatica),
                }));
              };

              return (
                <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-800/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200 font-extrabold text-xs">
                      <ChefHat className="w-4 h-4 text-amber-600" />
                      <span>Ficha Técnica &amp; Receita (Estrutura do Produto)</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                      <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-md">
                        Lote: {formatarMoeda(custoLote)}
                      </span>
                      <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
                        Unitário: {formatarMoeda(custoUnit)}
                        {margemPct !== null && ` • Margem ${margemPct.toFixed(1)}%`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Rendimento da receita ({form.unidadeMedida || 'UN'})
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={form.rendimentoReceita ?? 1}
                        onChange={(e) => {
                          const novoRend = Math.max(0.01, Number(e.target.value) || 1);
                          setForm({ ...form, rendimentoReceita: novoRend });
                          atualizarCustoModal(itensEstrutura, novoRend);
                        }}
                        className="mt-1 w-full p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-black"
                      />
                    </label>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Lote mínimo p/ OP (opcional)
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="Usa padrão empresa"
                        value={form.loteMinimoProducao ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            loteMinimoProducao:
                              e.target.value === '' ? undefined : Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      />
                    </label>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Setor / Cargo padrão da OP
                      <select
                        value={form.roleIdProducaoPadrao || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            roleIdProducaoPadrao: e.target.value || undefined,
                          })
                        }
                        className="mt-1 w-full p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      >
                        <option value="">Padrão (Cozinha / Produção)</option>
                        {rolesProducao.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Modo de preparo / Instruções padrão para a Ordem de Produção
                    <input
                      type="text"
                      value={form.instrucoesProducao || ''}
                      onChange={(e) =>
                        setForm({ ...form, instrucoesProducao: e.target.value })
                      }
                      placeholder="Ex: Fritar a 180°C por 4 min; embalar em caixas de 50..."
                      className="mt-1 w-full p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                  </label>

                  <label
                    className={`flex items-center gap-2 font-bold ${
                      itensEstrutura.length === 0
                        ? 'text-slate-400'
                        : 'text-slate-700 dark:text-slate-300 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={itensEstrutura.length === 0}
                      checked={Boolean(form.geraOpAutomatica) && itensEstrutura.length > 0}
                      onChange={(e) => setForm({ ...form, geraOpAutomatica: e.target.checked })}
                      className="rounded text-amber-600"
                    />
                    <span>Gerar ordem de produção automaticamente ao vender</span>
                  </label>

                  {carregandoEstrutura ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs text-amber-800 dark:text-amber-300 font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Carregando ficha técnica...</span>
                    </div>
                  ) : itensEstrutura.length > 0 ? (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {itensEstrutura.map((item, index) => {
                        const ins = produtos.find((p) => p.id === item.insumoId);
                        const bruta =
                          item.quantidadeBrutaLote != null
                            ? Number(item.quantidadeBrutaLote)
                            : Number(
                                (Number(item.quantidadeNecessaria) * rendimentoAtual).toFixed(4)
                              );
                        const perdaPct = Number(item.perdaPercentual ?? 0);
                        const unCompativel = unidadesCompativeis(
                          item.unidadeMedida,
                          ins?.unidadeMedida
                        );
                        const custoLinha = calcularCustoLinhaInsumo(
                          ins,
                          bruta * (1 + perdaPct / 100),
                          item.unidadeMedida
                        );
                        return (
                          <div
                            key={item.id || index}
                            className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-xs"
                          >
                            <div className="min-w-[140px] flex-1">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {rotuloProduto(ins, item.insumoNome || 'Insumo')}
                              </div>
                              <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-2">
                                <span>
                                  Est: {ins?.estoqueCheio ?? 0} {ins?.unidadeMedida || 'UN'}
                                </span>
                                <span>• {formatarMoeda(custoLinha)}</span>
                                {!unCompativel && (
                                  <span className="text-rose-600 font-bold">
                                    ⚠ Unidade {item.unidadeMedida} ≠ {ins?.unidadeMedida}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0.0001"
                                step="any"
                                value={bruta}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 0;
                                  const novaLista = itensEstrutura.map((it, idx) =>
                                    idx === index
                                      ? {
                                          ...it,
                                          quantidadeBrutaLote: v,
                                          quantidadeNecessaria:
                                            quantidadePorUnidadeComRendimento(
                                              v,
                                              rendimentoAtual,
                                              perdaPct
                                            ),
                                        }
                                      : it
                                  );
                                  setItensEstrutura(novaLista);
                                  atualizarCustoModal(novaLista);
                                }}
                                className="w-16 p-1 rounded border border-slate-300 dark:border-slate-600 text-xs font-mono font-bold text-right"
                                title="Quantidade para o rendimento da receita"
                              />
                              <select
                                value={item.unidadeMedida}
                                onChange={(e) => {
                                  const un = e.target.value;
                                  const novaLista = itensEstrutura.map((it, idx) =>
                                    idx === index ? { ...it, unidadeMedida: un } : it
                                  );
                                  setItensEstrutura(novaLista);
                                  atualizarCustoModal(novaLista);
                                }}
                                className="p-1 rounded border border-slate-300 dark:border-slate-600 text-xs bg-white dark:bg-slate-800"
                              >
                                {!UNIDADES_MEDIDA.includes(item.unidadeMedida) && (
                                  <option value={item.unidadeMedida}>{item.unidadeMedida}</option>
                                )}
                                {UNIDADES_MEDIDA.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={perdaPct}
                                onChange={(e) => {
                                  const p = Math.max(0, Number(e.target.value) || 0);
                                  const novaLista = itensEstrutura.map((it, idx) =>
                                    idx === index
                                      ? {
                                          ...it,
                                          perdaPercentual: p,
                                          quantidadeNecessaria:
                                            quantidadePorUnidadeComRendimento(
                                              bruta,
                                              rendimentoAtual,
                                              p
                                            ),
                                        }
                                      : it
                                  );
                                  setItensEstrutura(novaLista);
                                  atualizarCustoModal(novaLista);
                                }}
                                className="w-12 p-1 rounded border border-slate-300 dark:border-slate-600 text-[11px] text-right"
                                title="Perda/quebra (%)"
                              />
                              <span className="text-[10px] text-slate-400">%</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const novaLista = itensEstrutura.filter(
                                    (_, idx) => idx !== index
                                  );
                                  setItensEstrutura(novaLista);
                                  atualizarCustoModal(novaLista);
                                }}
                                className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                                title="Remover insumo da receita"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-2 text-slate-400 italic text-[11px]">
                      Nenhum insumo adicionado a esta receita ainda.
                    </div>
                  )}

                  <div className="pt-2 border-t border-amber-200/60 dark:border-amber-800/60 flex flex-wrap items-center gap-2">
                    <select
                      value={novoInsumoId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setNovoInsumoId(id);
                        const escolhido = produtos.find((p) => p.id === id);
                        if (escolhido?.unidadeMedida) setNovaUnidadeInsumo(escolhido.unidadeMedida);
                      }}
                      className="flex-1 min-w-[140px] p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                    >
                      <option value="">Selecione o Insumo / Matéria-Prima...</option>
                      {produtos
                        .filter((p) => p.id !== form.id && !p.ehCombo)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {rotuloProduto(p)} ({p.unidadeMedida} • Est: {p.estoqueCheio ?? 0}
                            {podeEditarRegras ? ` • ${formatarMoeda(p.precoCusto || 0)}` : ''})
                          </option>
                        ))}
                    </select>

                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      placeholder="Qtd"
                      value={novaQtdInsumo}
                      onChange={(e) => setNovaQtdInsumo(Number(e.target.value))}
                      className="w-16 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold"
                      title="Quantidade para o rendimento informado"
                    />

                    <select
                      value={novaUnidadeInsumo}
                      onChange={(e) => setNovaUnidadeInsumo(e.target.value)}
                      className="w-20 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                    >
                      {!UNIDADES_MEDIDA.includes(novaUnidadeInsumo) && (
                        <option value={novaUnidadeInsumo}>{novaUnidadeInsumo}</option>
                      )}
                      {UNIDADES_MEDIDA.map((unidade) => (
                        <option key={unidade} value={unidade}>
                          {unidade}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder="Perda%"
                      value={novaPerdaInsumo}
                      onChange={(e) => setNovaPerdaInsumo(Math.max(0, Number(e.target.value) || 0))}
                      className="w-14 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                      title="Perda/quebra (%)"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        if (!novoInsumoId) {
                          toast.aviso('Selecione um insumo para adicionar.');
                          return;
                        }
                        if (novaQtdInsumo <= 0) {
                          toast.aviso('Informe uma quantidade válida.');
                          return;
                        }
                        if (itensEstrutura.some((it) => it.insumoId === novoInsumoId)) {
                          toast.aviso(
                            'Este insumo já está na receita. Edite a quantidade diretamente na lista acima.'
                          );
                          return;
                        }
                        const prodInsumo = produtos.find((p) => p.id === novoInsumoId);
                        const qtdUnit = quantidadePorUnidadeComRendimento(
                          novaQtdInsumo,
                          rendimentoAtual,
                          novaPerdaInsumo
                        );
                        const custoConvertido = calcularCustoLinhaInsumo(
                          prodInsumo,
                          qtdUnit,
                          novaUnidadeInsumo
                        );
                        const novoItem: ItemEstruturaProduto = {
                          id: `est_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                          produtoPaiId: form.id || '',
                          insumoId: novoInsumoId,
                          insumoNome: prodInsumo?.nome || 'Insumo',
                          quantidadeNecessaria: qtdUnit,
                          quantidadeBrutaLote: novaQtdInsumo,
                          rendimentoLote: rendimentoAtual,
                          perdaPercentual: novaPerdaInsumo,
                          unidadeMedida: novaUnidadeInsumo,
                          custoEstimado: custoConvertido,
                        };
                        const novaLista = [...itensEstrutura, novoItem];
                        setItensEstrutura(novaLista);
                        atualizarCustoModal(novaLista);
                        setNovoInsumoId('');
                        setNovaPerdaInsumo(0);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Rodapé fixo */}
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/90 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
              {temProducao && itensEstrutura.length > 0
                ? `${itensEstrutura.length} insumo(s) na ficha técnica`
                : 'Esc para fechar'}
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={salvando}
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-200/80 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-black shadow-md flex items-center gap-1.5 text-xs cursor-pointer transition-colors"
              >
                {salvando ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>{salvando ? 'Salvando...' : 'Salvar Produto'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
