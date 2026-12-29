import React, { useEffect, useRef, useState } from 'react';
import { TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS } from './DataTable';
import {
  X,
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Download,
  Layers,
  Database,
  ArrowRight,
  Info,
} from 'lucide-react';
import { CategoriaProduto, TipoItemProduto, TipoVasilhame } from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { useFeedback } from './FeedbackSystem';

interface Props {
  aberto?: boolean;
  isOpen?: boolean;
  onFechar?: () => void;
  onClose?: () => void;
  onProdutosImportados?: () => void;
  onImportar?: (produtosImportados: any[]) => Promise<void> | void;
}

interface ItemImportacao {
  codigo?: string;
  codigoBarras?: string;
  nome: string;
  marca?: string;
  preco: number;
  precoCompleto?: number;
  precoCusto?: number;
  unidadeMedida?: string;
  categoria?: CategoriaProduto;
  tipoItem?: TipoItemProduto;
  tipoVasilhame?: TipoVasilhame;
  permiteVendaCasco?: boolean;
  estoqueCheio: number;
  maisUtilizado?: boolean;
  valido: boolean;
  erro?: string;
}

const MODELO_EXEMPLO_TEXTO = `codigo;codigoBarras;nome;marca;preco;precoCompleto;precoCusto;unidadeMedida;categoria;tipoItem;tipoVasilhame;permiteVendaCasco;estoque;maisUtilizado
GAS-P13;7891000010011;Gás de Cozinha 13kg;Ultragaz;110.00;290.00;78.00;UN;GAS;REVENDA;P13;SIM;50;SIM
AGUA-20L;7891000020027;Água Mineral 20L Galão;Fonte Ibirá;14.00;38.00;5.50;Galão 20L;AGUA;REVENDA;P20L;SIM;90;SIM
BEB-HEIN-LN;7891000030033;"Cerveja Heineken Long Neck 330ml; Pack";Heineken;7.50;7.50;4.20;UN;BEBIDAS;REVENDA;NENHUM;NAO;120;SIM
CONV-GELO-5K;;Gelo em Cubos Filtrado 5kg;Gelo Polar;16.00;16.00;6.00;Saco 5kg;CONVENIENCIA;PRODUTO_FINAL;NENHUM;NAO;0;NAO`;

/** Parser RFC-4180 para CSV/TSV/ponto-e-vírgula respeitando aspas e quebras de linha internas. */
function parseTabelaRfc4180(texto: string, delimitador: string): string[][] {
  const linhas: string[][] = [];
  let linhaAtual: string[] = [];
  let campoAtual = '';
  let emAspas = false;

  const conteudo = texto.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < conteudo.length; i++) {
    const ch = conteudo[i];
    const prox = conteudo[i + 1];

    if (emAspas) {
      if (ch === '"') {
        if (prox === '"') {
          campoAtual += '"';
          i++;
        } else {
          emAspas = false;
        }
      } else {
        campoAtual += ch;
      }
      continue;
    }

    if (ch === '"') {
      emAspas = true;
    } else if (ch === delimitador) {
      linhaAtual.push(campoAtual.trim());
      campoAtual = '';
    } else if (ch === '\n') {
      linhaAtual.push(campoAtual.trim());
      if (linhaAtual.some((c) => c !== '')) {
        linhas.push(linhaAtual);
      }
      linhaAtual = [];
      campoAtual = '';
    } else {
      campoAtual += ch;
    }
  }

  linhaAtual.push(campoAtual.trim());
  if (linhaAtual.some((c) => c !== '')) {
    linhas.push(linhaAtual);
  }
  return linhas;
}

function parseBoolPt(raw?: string): boolean | undefined {
  if (!raw) return undefined;
  const v = raw.trim().toUpperCase();
  if (v === 'SIM' || v === 'TRUE' || v === '1' || v === 'S' || v === 'YES') return true;
  if (v === 'NAO' || v === 'NÃO' || v === 'FALSE' || v === '0' || v === 'N' || v === 'NO') return false;
  return undefined;
}

function parseNumeroMoeda(raw?: string): number {
  if (!raw) return NaN;
  let limpo = raw.replace(/R\$/gi, '').replace(/\s/g, '').trim();
  if (limpo.includes(',') && limpo.includes('.')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.');
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.');
  }
  return parseFloat(limpo);
}

export const ModalImportarProdutosErp: React.FC<Props> = ({
  aberto,
  isOpen,
  onFechar,
  onClose,
  onProdutosImportados,
  onImportar,
}) => {
  const { toast, priorityAlert } = useFeedback();
  const visivel = isOpen !== undefined ? isOpen : Boolean(aberto);
  const fechar = onClose || onFechar || (() => {});

  const [textoColado, setTextoColado] = useState('');
  const [itensPrevia, setItensPrevia] = useState<ItemImportacao[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [mensagemStatus, setMensagemStatus] = useState<string | null>(null);
  const [marcarTodosComoMaisUtilizados, setMarcarTodosComoMaisUtilizados] = useState(false);
  const [modoSubstituir, setModoSubstituir] = useState(false);
  const [modoAba, setModoAba] = useState<'colar' | 'arquivo'>('colar');
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!visivel) {
      setTextoColado('');
      setItensPrevia([]);
      setMensagemStatus(null);
      setMarcarTodosComoMaisUtilizados(false);
      setModoAba('colar');
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    }
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [visivel]);

  if (!visivel) return null;

  const processarTextoParaItens = (texto: string) => {
    setTextoColado(texto);
    if (!texto.trim()) {
      setItensPrevia([]);
      return;
    }

    const primeiraLinhaBruta = texto.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    let delimitador = ';';
    if (primeiraLinhaBruta.includes('\t')) delimitador = '\t';
    else if (primeiraLinhaBruta.includes(';') && !primeiraLinhaBruta.includes(',')) delimitador = ';';
    else if (primeiraLinhaBruta.includes(',') && !primeiraLinhaBruta.includes(';')) delimitador = ',';
    else if ((primeiraLinhaBruta.match(/;/g) || []).length >= (primeiraLinhaBruta.match(/,/g) || []).length) {
      delimitador = ';';
    } else {
      delimitador = ',';
    }

    const linhasCols = parseTabelaRfc4180(texto, delimitador);
    if (linhasCols.length === 0) {
      setItensPrevia([]);
      return;
    }

    const primeiraLinhaColunas = linhasCols[0].map((c) =>
      c
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    );
    const temCabecalho = primeiraLinhaColunas.some(
      (c) =>
        c.includes('nome') ||
        c.includes('desc') ||
        c.includes('produto') ||
        c.includes('marca') ||
        c.includes('preco') ||
        c.includes('barras') ||
        c.includes('ean')
    );

    const indices = {
      codigo: -1,
      codigoBarras: -1,
      nome: -1,
      marca: -1,
      preco: -1,
      precoCompleto: -1,
      precoCusto: -1,
      unidadeMedida: -1,
      categoria: -1,
      tipoItem: -1,
      tipoVasilhame: -1,
      permiteVendaCasco: -1,
      estoque: -1,
      maisUtilizado: -1,
    };

    if (temCabecalho) {
      primeiraLinhaColunas.forEach((col, idx) => {
        if (col.includes('barras') || col === 'ean' || col === 'gtin' || col === 'codigobarras') indices.codigoBarras = idx;
        else if (col === 'codigo' || col === 'cod' || col === 'sku' || col === 'id') indices.codigo = idx;
        else if (col.includes('nome') || col.includes('desc') || col.includes('prod')) indices.nome = idx;
        else if (col.includes('marca') || col.includes('fabricante')) indices.marca = idx;
        else if (col.includes('completo') || col.includes('com_casco')) indices.precoCompleto = idx;
        else if (col.includes('custo') || col.includes('compra')) indices.precoCusto = idx;
        else if (col.includes('prec') || col.includes('valor') || col.includes('price')) indices.preco = idx;
        else if (col.includes('unid') || col.includes('medida') || col === 'um' || col === 'un') indices.unidadeMedida = idx;
        else if (col.includes('tipoitem') || col === 'tipo_item') indices.tipoItem = idx;
        else if (col.includes('cat') || col.includes('secao') || col.includes('grupo')) indices.categoria = idx;
        else if (col.includes('permite') || col.includes('vendacasco')) indices.permiteVendaCasco = idx;
        else if (col.includes('vasilhame') || col.includes('casco') || col.includes('botijao') || col.includes('galao')) indices.tipoVasilhame = idx;
        else if (col.includes('estoque') || col.includes('qtd') || col.includes('saldo')) indices.estoque = idx;
        else if (col.includes('utilizado') || col.includes('destaque') || col.includes('favorito') || col.includes('top')) indices.maisUtilizado = idx;
      });
    }

    if (indices.nome === -1) {
      indices.codigo = 0;
      indices.nome = 1;
      indices.marca = 2;
      indices.preco = 3;
      indices.unidadeMedida = 4;
      indices.categoria = 5;
      indices.tipoVasilhame = 6;
      indices.estoque = 7;
      indices.maisUtilizado = 8;
    }

    const linhasParaProcessar = temCabecalho ? linhasCols.slice(1) : linhasCols;

    const itens: ItemImportacao[] = linhasParaProcessar.map((colunas, index) => {
      const col = (i: number) => (i >= 0 && i < colunas.length ? colunas[i] : '');
      const nome = col(indices.nome) || colunas[0] || '';
      const codigo = col(indices.codigo) || `ERP-${1000 + index}`;
      const codigoBarras = col(indices.codigoBarras) || undefined;
      const marca = col(indices.marca) || 'Conveniência';
      const unidadeMedida = col(indices.unidadeMedida) || 'UN';

      const precoNum = parseNumeroMoeda(col(indices.preco) || colunas[1]);
      const precoLimpo = Number.isFinite(precoNum) ? precoNum : 0;

      const precoCustoNum = parseNumeroMoeda(col(indices.precoCusto));
      const precoCusto = Number.isFinite(precoCustoNum) && precoCustoNum >= 0 ? precoCustoNum : undefined;

      const catRaw = col(indices.categoria).toUpperCase();
      let categoria: CategoriaProduto = 'CONVENIENCIA';
      if (catRaw.includes('INSUM')) categoria = 'INSUMOS';
      else if (catRaw.includes('ALIM')) categoria = 'ALIMENTOS';
      else if (catRaw.includes('SALG')) categoria = 'SALGADOS';
      else if (catRaw.includes('GAS') || catRaw.includes('GÁS') || nome.toLowerCase().includes('gás') || nome.toLowerCase().includes('p13')) {
        categoria = 'GAS';
      } else if (catRaw.includes('AGUA') || catRaw.includes('ÁGUA') || nome.toLowerCase().includes('água') || nome.toLowerCase().includes('mineral')) {
        categoria = 'AGUA';
      } else if (
        catRaw.includes('BEB') ||
        catRaw.includes('CERV') ||
        catRaw.includes('REFRIG') ||
        nome.toLowerCase().includes('cerveja') ||
        nome.toLowerCase().includes('coca') ||
        nome.toLowerCase().includes('heineken') ||
        nome.toLowerCase().includes('amstel') ||
        nome.toLowerCase().includes('refrigerante') ||
        nome.toLowerCase().includes('vodka') ||
        nome.toLowerCase().includes('whisky')
      ) {
        categoria = 'BEBIDAS';
      }

      const tipoItemRaw = col(indices.tipoItem).toUpperCase();
      let tipoItem: TipoItemProduto = 'REVENDA';
      if (tipoItemRaw.includes('INSUMO') || tipoItemRaw.includes('MATERIA') || categoria === 'INSUMOS') {
        tipoItem = 'INSUMO_MATERIA_PRIMA';
      } else if (tipoItemRaw.includes('FINAL') || tipoItemRaw.includes('PROD')) {
        tipoItem = 'PRODUTO_FINAL';
      }

      const vasilhameRaw = col(indices.tipoVasilhame).toUpperCase();
      let tipoVasilhame: TipoVasilhame = 'NENHUM';
      if (vasilhameRaw.includes('P13') || nome.toLowerCase().includes('p13') || nome.toLowerCase().includes('13kg')) {
        tipoVasilhame = 'P13';
      } else if (vasilhameRaw.includes('P45') || nome.toLowerCase().includes('p45') || nome.toLowerCase().includes('45kg')) {
        tipoVasilhame = 'P45';
      } else if (vasilhameRaw.includes('P20L') || vasilhameRaw.includes('20L') || nome.toLowerCase().includes('20l') || nome.toLowerCase().includes('galão')) {
        tipoVasilhame = 'P20L';
      }

      const permiteCascoBool = parseBoolPt(col(indices.permiteVendaCasco));
      const permiteVendaCasco =
        permiteCascoBool !== undefined ? permiteCascoBool : tipoVasilhame !== 'NENHUM';

      const precoCompNum = parseNumeroMoeda(col(indices.precoCompleto));
      const precoCompleto =
        Number.isFinite(precoCompNum) && precoCompNum > 0
          ? precoCompNum
          : precoLimpo;

      // Preserva estoque 0 explicitamente
      const estRaw = col(indices.estoque);
      const estParsed = estRaw !== '' ? parseInt(estRaw, 10) : 0;
      const estoqueCheio = Number.isFinite(estParsed) && estParsed >= 0 ? estParsed : 0;

      const maisUtilizado = Boolean(parseBoolPt(col(indices.maisUtilizado)));

      let valido = true;
      let erro: string | undefined;
      if (!nome) {
        valido = false;
        erro = 'Nome do produto ausente';
      } else if (precoLimpo <= 0) {
        valido = false;
        erro = 'Preço zerado ou inválido';
      }

      return {
        codigo,
        codigoBarras,
        nome,
        marca,
        preco: precoLimpo,
        precoCompleto,
        precoCusto,
        unidadeMedida,
        categoria,
        tipoItem,
        tipoVasilhame,
        permiteVendaCasco,
        estoqueCheio,
        maisUtilizado,
        valido,
        erro,
      };
    });

    setItensPrevia(itens);
  };

  const handleCarregarArquivo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const conteudo = event.target?.result as string;
      if (conteudo) {
        processarTextoParaItens(conteudo);
        setModoAba('colar');
      }
    };
    reader.onerror = () => {
      toast.erro('Não foi possível ler o arquivo selecionado.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob(['\uFEFF' + MODELO_EXEMPLO_TEXTO], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'modelo_importacao_produtos_erp.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmarImportacao = async () => {
    const itensValidos = itensPrevia.filter((it) => it.valido);
    if (itensValidos.length === 0) {
      toast.aviso('Nenhum item válido encontrado para importação.');
      return;
    }

    setSalvando(true);
    try {
      const itensFormatados = itensValidos.map((it) => ({
        codigo: it.codigo,
        codigoBarras: it.codigoBarras,
        nome: it.nome,
        marca: it.marca || 'Conveniência',
        preco: it.preco,
        precoRecarga: it.preco,
        precoCompleto: it.precoCompleto ?? it.preco,
        precoCusto: it.precoCusto ?? 0,
        unidadeMedida: it.unidadeMedida || 'UN',
        categoria: it.categoria || 'CONVENIENCIA',
        tipoItem: it.tipoItem || 'REVENDA',
        tipoVasilhame: it.tipoVasilhame || 'NENHUM',
        permiteVendaCasco: Boolean(it.permiteVendaCasco),
        estoqueCheio: it.estoqueCheio ?? 0,
        maisUtilizado: marcarTodosComoMaisUtilizados ? true : Boolean(it.maisUtilizado),
      }));

      if (onImportar && !modoSubstituir) {
        await onImportar(itensFormatados);
      } else {
        const res = await fetch('/api/produtos/importar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itens: itensFormatados,
            produtos: itensFormatados,
            modoSubstituir,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Erro ao importar produtos');
        }
      }

      setMensagemStatus(
        `Sucesso! ${itensFormatados.length} produto(s) importado(s)${modoSubstituir ? ' (catálogo substituído)' : ''}.`
      );
      if (onProdutosImportados) {
        onProdutosImportados();
      }

      closeTimerRef.current = window.setTimeout(() => {
        fechar();
      }, 1200);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro na Importação ERP',
        mensagem: err.message,
        nivel: 'critico',
      });
    } finally {
      setSalvando(false);
    }
  };

  const totalValidos = itensPrevia.filter((it) => it.valido).length;
  const totalErros = itensPrevia.filter((it) => !it.valido).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-[#eaecf0] rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-fade-in">
        {/* Top Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-xs">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black tracking-tight">
                  Importação de Catálogo do ERP
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-black bg-blue-500/30 text-blue-200 border border-blue-400/30 uppercase">
                  CSV RFC-4180
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Suporta Código de Barras, Preço Recarga/Completo, Preço Custo, Tipo de Item, Vasilhame e Estoque (inclusive 0).
              </p>
            </div>
          </div>

          <button
            onClick={fechar}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector & Presets */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 bg-slate-200/80 p-0.5 rounded-lg font-bold">
            <button
              onClick={() => setModoAba('colar')}
              className={`px-3 py-1 rounded-md transition-all ${
                modoAba === 'colar' ? 'bg-[#eaecf0] text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Colar Dados / Texto
            </button>
            <button
              onClick={() => setModoAba('arquivo')}
              className={`px-3 py-1 rounded-md transition-all ${
                modoAba === 'arquivo' ? 'bg-[#eaecf0] text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Upload Arquivo CSV/Excel
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadTemplate}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 transition-colors shadow-2xs"
              title="Baixar planilha modelo em formato CSV para preenchimento"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>Baixar Modelo CSV Completo</span>
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {modoAba === 'colar' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label className="font-bold text-slate-800 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-blue-600" />
                  Cole as linhas do seu ERP/planilha (ponto e vírgula, vírgula ou Tab — aceita aspas RFC-4180):
                </label>
              </div>
              <textarea
                rows={5}
                value={textoColado}
                onChange={(e) => processarTextoParaItens(e.target.value)}
                placeholder="Cole aqui o conteúdo preenchido com base no modelo baixado..."
                className="w-full font-mono text-[11px] p-3 rounded-lg border border-slate-300 bg-slate-50 focus:bg-[#eaecf0] focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-800"
              />
            </div>
          )}

          {modoAba === 'arquivo' && (
            <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:border-blue-500 transition-colors bg-slate-50">
              <UploadCloud className="w-8 h-8 text-blue-600 mx-auto mb-2" />
              <h4 className="font-bold text-slate-800 text-sm">Selecione o arquivo CSV, TSV ou TXT preenchido</h4>
              <p className="text-slate-500 text-xs mt-1 mb-3">
                Baixe o modelo CSV pelo botão acima, preencha os dados e faça o upload aqui.
              </p>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer shadow-xs transition-colors">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Escolher Arquivo do Computador</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={handleCarregarArquivo}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* Prévia em Tabela dos Produtos Processados */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-slate-900 text-sm">Prévia da Importação</h4>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-black text-[11px]">
                  {totalValidos} válidos
                </span>
                {totalErros > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-black text-[11px]">
                    {totalErros} com erro
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 select-none">
                  <input
                    type="checkbox"
                    checked={marcarTodosComoMaisUtilizados}
                    onChange={(e) => setMarcarTodosComoMaisUtilizados(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
                  />
                  <span>Marcar todos como Favoritos</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer font-bold text-rose-800 select-none">
                  <input
                    type="checkbox"
                    checked={modoSubstituir}
                    onChange={(e) => setModoSubstituir(e.target.checked)}
                    className="rounded text-rose-600 focus:ring-rose-500 w-3.5 h-3.5"
                  />
                  <span>Substituir catálogo atual (limpar antigos)</span>
                </label>
              </div>
            </div>

            {itensPrevia.length === 0 ? (
              <div className="border border-slate-200 rounded-xl p-8 text-center text-slate-400 bg-slate-50">
                <Database className="w-8 h-8 mx-auto stroke-1 mb-2 opacity-50" />
                <p className="font-medium text-slate-600">Nenhum produto na prévia.</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Baixe o modelo CSV completo no topo ou cole os dados do seu ERP.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto shadow-xs max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <th scope="col" className={TABLE_TH_CLASS}>Código / EAN</th>
                      <th scope="col" className={TABLE_TH_CLASS}>Nome</th>
                      <th scope="col" className={TABLE_TH_CLASS}>Preço</th>
                      <th scope="col" className={TABLE_TH_CLASS}>Completo</th>
                      <th scope="col" className={TABLE_TH_CLASS}>Custo</th>
                      <th scope="col" className={TABLE_TH_CLASS}>Categoria / Tipo</th>
                      <th scope="col" className={TABLE_TH_CLASS}>Casco</th>
                      <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Estoque</th>
                      <th scope="col" className={`${TABLE_TH_CLASS} text-center`}>Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {itensPrevia.map((item, idx) => (
                      <tr
                        key={idx}
                        className={`${TABLE_TR_CLASS} ${
                          !item.valido ? 'bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200' : ''
                        }`}
                      >
                        <td className="py-1.5 px-2.5 font-mono font-bold text-slate-700">
                          <div>{item.codigo || '-'}</div>
                          {item.codigoBarras && (
                            <div className="text-[10px] text-slate-500 font-normal">{item.codigoBarras}</div>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <div className="font-bold text-slate-900">{item.nome}</div>
                          <div className="text-[10px] text-slate-500">
                            {item.marca} · {item.unidadeMedida}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5 font-black text-emerald-700 whitespace-nowrap">
                          {formatarMoeda(item.preco)}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {item.precoCompleto ? formatarMoeda(item.precoCompleto) : '-'}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {item.precoCusto != null ? formatarMoeda(item.precoCusto) : '-'}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-black uppercase bg-slate-200 text-slate-800">
                            {item.categoria}
                          </span>
                          <div className="text-[9px] text-slate-500 mt-0.5">{item.tipoItem}</div>
                        </td>
                        <td className="py-1.5 px-2.5">
                          {item.tipoVasilhame && item.tipoVasilhame !== 'NENHUM' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-700 text-[11px]">
                              <Layers className="w-3 h-3" /> {item.tipoVasilhame}
                              {item.permiteVendaCasco ? ' (Venda)' : ''}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-mono font-bold text-slate-800">
                          {item.estoqueCheio}
                        </td>
                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                          {item.valido ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-xs">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Válido
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-bold text-xs" title={item.erro}>
                              <AlertTriangle className="w-3.5 h-3.5" /> {item.erro}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {mensagemStatus && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-emerald-900 font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{mensagemStatus}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="bg-slate-100 border-t border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-slate-500 text-[11px] font-medium flex items-center gap-1.5">
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              {modoSubstituir
                ? 'Atenção: o modo substituir removerá os produtos anteriores da empresa antes de importar.'
                : 'Produtos com mesmo código ou nome serão atualizados com os novos preços e estoque.'}
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={fechar}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-[#eaecf0] text-slate-700 hover:bg-slate-50 font-bold text-xs transition-colors"
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={salvando || totalValidos === 0}
              onClick={handleConfirmarImportacao}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition-all"
            >
              {salvando ? (
                <span>Salvando Catálogo...</span>
              ) : (
                <>
                  <span>Importar {totalValidos} Produtos no Catálogo</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
