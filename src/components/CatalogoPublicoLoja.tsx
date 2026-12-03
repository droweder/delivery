import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  Ticket,
  Trash2,
  Truck,
} from 'lucide-react';
import type { CategoriaProduto, FormaPagamento, Pedido, PromocaoComercial, TipoEntrega, TipoVendaItem, TipoVasilhame } from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { aplicarPromocao, dataNoFuso, fusoDaEmpresa, quantidadesTotaisPorProduto } from '../lib/operacaoRegras';
import { gerarUrlQrCodePix } from '../lib/pixPayload';
import { consultarCep, formatarCep, formatarTelefone, isCepValido } from '../services/consultaApi';
import { gerarLinkWhatsApp } from '../utils/whatsapp';

interface Props {
  slug?: string;
  onAbrirRastreio?: (token: string) => void;
}

interface ProdutoPublico {
  id: string;
  codigo: string;
  nome: string;
  marca?: string;
  categoria: CategoriaProduto;
  tipoVasilhame: TipoVasilhame;
  unidadeMedida?: string;
  precoRecarga: number;
  precoCompleto: number;
  permiteVendaCasco: boolean;
  imagemUrl?: string;
  maisUtilizado?: boolean;
  estoqueDisponivel?: number;
  ehCombo?: boolean;
  itensCombo?: Array<{ produtoId: string; produtoNome?: string; quantidade: number }>;
  promocaoRotulo?: string | null;
}

interface BairroPublico {
  id: string;
  nome: string;
  taxaEntrega: number;
  tempoMedioMin: number;
}

interface EmpresaPublica {
  id: string;
  nomeFantasia: string;
  slug: string;
  telefone: string;
  cidade: string;
  estado: string;
  endereco: string;
  numero?: string;
  bairro?: string;
  pixDisponivel: boolean;
  configuracoes?: {
    logoUrl?: string;
    corTema?: string;
    cobrarTaxaEntregaPadrao?: number;
    percentualCashback?: number;
    promocoes?: PromocaoComercial[];
  };
}

interface ItemCarrinhoPublico {
  produto: ProdutoPublico;
  tipoVenda: TipoVendaItem;
  quantidade: number;
}

function resolverSlugAtual(propSlug?: string): string {
  if (propSlug && propSlug.trim()) return propSlug.trim();
  if (typeof window === 'undefined') return '';
  const match = window.location.pathname.match(/\/loja\/([^/?#]+)/i);
  if (match && match[1]) return decodeURIComponent(match[1]);
  const query = new URLSearchParams(window.location.search).get('slug');
  return query ? query.trim() : '';
}

export const CatalogoPublicoLoja: React.FC<Props> = ({ slug: slugProp, onAbrirRastreio }) => {
  const slug = resolverSlugAtual(slugProp);

  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<EmpresaPublica | null>(null);
  const [produtos, setProdutos] = useState<ProdutoPublico[]>([]);
  const [bairros, setBairros] = useState<BairroPublico[]>([]);
  const [formasAceitas, setFormasAceitas] = useState<FormaPagamento[]>(['PIX', 'DINHEIRO', 'CARTAO_DEBITO', 'CARTAO_CREDITO']);

  // Catálogo e carrinho
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string>('TODOS');
  const [carrinho, setCarrinho] = useState<ItemCarrinhoPublico[]>([]);
  const [etapa, setEtapa] = useState<'CATALOGO' | 'CHECKOUT' | 'SUCESSO'>('CATALOGO');

  // Checkout
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cep, setCep] = useState('');
  const [endereco, setEndereco] = useState('');
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairroId, setBairroId] = useState('');
  const [referencia, setReferencia] = useState('');
  const [tipoEntrega, setTipoEntrega] = useState<TipoEntrega>('IMEDIATA');
  const [dataAgendada, setDataAgendada] = useState('');
  const [horaAgendada, setHoraAgendada] = useState('10:00');
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('PIX');
  const [trocoPara, setTrocoPara] = useState('');
  const [observacoes, setObservacoes] = useState('');

  // Cupom
  const [cupomInput, setCupomInput] = useState('');
  const [cupomAplicado, setCupomAplicado] = useState<{ codigo: string; desconto: number; tipo: string; valor: number } | null>(null);
  const [erroCupom, setErroCupom] = useState<string | null>(null);
  const [validandoCupom, setValidandoCupom] = useState(false);

  // Envio e resultado
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [resultadoPedido, setResultadoPedido] = useState<{
    pedido: Pedido;
    rastreioToken: string;
    pixCopiaCola?: string;
    pixTxid?: string;
  } | null>(null);
  const [copiadoPix, setCopiadoPix] = useState(false);

  useEffect(() => {
    if (!slug) {
      setErroCarga('Loja não informada na URL.');
      setCarregando(false);
      return;
    }
    let ativo = true;
    setCarregando(true);
    setErroCarga(null);
    fetch(`/api/public/loja/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Loja não encontrada.');
        return data;
      })
      .then((data) => {
        if (!ativo) return;
        setEmpresa(data.empresa);
        setProdutos(Array.isArray(data.produtos) ? data.produtos : []);
        const listaBairros: BairroPublico[] = Array.isArray(data.bairros) ? data.bairros : [];
        setBairros(listaBairros);
        if (listaBairros.length > 0) setBairroId(listaBairros[0].id);
        if (Array.isArray(data.formasPagamentoAceitas) && data.formasPagamentoAceitas.length > 0) {
          setFormasAceitas(data.formasPagamentoAceitas);
          setFormaPagamento(data.formasPagamentoAceitas[0]);
        }
      })
      .catch((err: any) => {
        if (ativo) setErroCarga(err?.message || 'Erro ao carregar catálogo da loja.');
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [slug]);

  const fuso = fusoDaEmpresa(empresa);
  const hoje = dataNoFuso(new Date(), fuso);
  const promocoes = empresa?.configuracoes?.promocoes || [];
  const qtdsCarrinho = useMemo(() => quantidadesTotaisPorProduto(carrinho), [carrinho]);

  const precoUnitarioItem = (prod: ProdutoPublico, tipoVenda: TipoVendaItem, qtd: number) => {
    const qtdTotal = Math.max(qtd, qtdsCarrinho.get(prod.id) || 0);
    const base = tipoVenda === 'COMPLETO' && prod.permiteVendaCasco ? prod.precoCompleto : prod.precoRecarga;
    return aplicarPromocao(base, prod.id, qtd, promocoes, hoje, {
      precoLiquido: prod.precoRecarga,
      quantidadeTotalProduto: qtdTotal,
    });
  };

  const subtotal = useMemo(
    () =>
      Number(
        carrinho
          .reduce((acc, it) => acc + precoUnitarioItem(it.produto, it.tipoVenda, it.quantidade).preco * it.quantidade, 0)
          .toFixed(2)
      ),
    [carrinho, qtdsCarrinho, promocoes, hoje]
  );

  const bairroSelecionado = bairros.find((b) => b.id === bairroId);
  const taxaEntrega =
    tipoEntrega === 'RETIRADA_BALCAO'
      ? 0
      : bairroSelecionado
      ? Number(bairroSelecionado.taxaEntrega || 0)
      : Number(empresa?.configuracoes?.cobrarTaxaEntregaPadrao ?? 0);

  const descontoCupom = useMemo(() => {
    if (!cupomAplicado) return 0;
    if (cupomAplicado.tipo === 'PERCENTUAL') {
      return Number(((subtotal * Math.min(100, cupomAplicado.valor)) / 100).toFixed(2));
    }
    return Math.min(subtotal, Math.max(0, Number(cupomAplicado.desconto || cupomAplicado.valor || 0)));
  }, [cupomAplicado, subtotal]);

  const total = Math.max(0, Number((subtotal + taxaEntrega - descontoCupom).toFixed(2)));
  const totalItens = carrinho.reduce((acc, it) => acc + it.quantidade, 0);

  const categoriasDisponiveis = useMemo(() => {
    const cats = Array.from(new Set(produtos.map((p) => p.categoria)));
    return ['TODOS', ...cats];
  }, [produtos]);

  const produtosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return produtos.filter((p) => {
      if (categoria !== 'TODOS' && p.categoria !== categoria) return false;
      if (q) {
        return (
          p.nome.toLowerCase().includes(q) ||
          (p.marca || '').toLowerCase().includes(q) ||
          p.codigo.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [produtos, categoria, busca]);

  const adicionarItem = (produto: ProdutoPublico, tipoVenda: TipoVendaItem) => {
    setCarrinho((prev) => {
      const idx = prev.findIndex((it) => it.produto.id === produto.id && it.tipoVenda === tipoVenda);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = { ...clone[idx], quantidade: clone[idx].quantidade + 1 };
        return clone;
      }
      return [...prev, { produto, tipoVenda, quantidade: 1 }];
    });
  };

  const alterarQtd = (produtoId: string, tipoVenda: TipoVendaItem, delta: number) => {
    setCarrinho((prev) =>
      prev
        .map((it) =>
          it.produto.id === produtoId && it.tipoVenda === tipoVenda
            ? { ...it, quantidade: it.quantidade + delta }
            : it
        )
        .filter((it) => it.quantidade > 0)
    );
  };

  const quantidadeNoCarrinho = (produtoId: string, tipoVenda: TipoVendaItem) =>
    carrinho.find((it) => it.produto.id === produtoId && it.tipoVenda === tipoVenda)?.quantidade || 0;

  const handleBuscarCep = async (valorCep: string) => {
    if (!isCepValido(valorCep)) return;
    try {
      const res = await consultarCep(valorCep);
      if (res.logradouro) setEndereco(res.logradouro);
      if (res.bairro && bairros.length > 0) {
        const match = bairros.find(
          (b) =>
            b.nome.toLowerCase().includes(res.bairro!.toLowerCase()) ||
            res.bairro!.toLowerCase().includes(b.nome.toLowerCase())
        );
        if (match) setBairroId(match.id);
      }
    } catch {
      // Usuário preenche manualmente se CEP falhar
    }
  };

  const handleValidarCupom = async () => {
    const cod = cupomInput.trim().toUpperCase();
    if (!cod) return;
    setValidandoCupom(true);
    setErroCupom(null);
    try {
      const res = await fetch(`/api/public/loja/${encodeURIComponent(slug)}/validar-cupom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: cod, subtotal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valido) {
        setErroCupom(data.error || 'Cupom inválido.');
        return;
      }
      setCupomAplicado({
        codigo: data.cupom.codigo,
        desconto: Number(data.desconto || 0),
        tipo: data.cupom.tipo,
        valor: Number(data.cupom.valor || 0),
      });
    } catch {
      setErroCupom('Não foi possível validar o cupom.');
    } finally {
      setValidandoCupom(false);
    }
  };

  const handleFinalizarPedido = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroEnvio(null);
    if (carrinho.length === 0) {
      setErroEnvio('Seu carrinho está vazio.');
      return;
    }
    setEnviando(true);
    try {
      const dataHoraEntregaAgendada =
        tipoEntrega === 'AGENDADA' && dataAgendada
          ? `${dataAgendada}T${horaAgendada || '10:00'}:00`
          : undefined;

      const res = await fetch(`/api/public/loja/${encodeURIComponent(slug)}/pedidos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nome.trim(),
          telefone: telefone.trim(),
          cep: cep.trim() || undefined,
          endereco: endereco.trim(),
          numero: numero.trim(),
          complemento: complemento.trim() || undefined,
          bairroId: bairroSelecionado?.id || undefined,
          bairroNome: bairroSelecionado?.nome || undefined,
          referencia: referencia.trim() || undefined,
          tipoEntrega,
          dataHoraEntregaAgendada,
          formaPagamentoPrevista: formaPagamento,
          trocoPara: formaPagamento === 'DINHEIRO' && trocoPara ? Number(trocoPara) : undefined,
          observacoes: observacoes.trim() || undefined,
          cupomCodigo: cupomAplicado?.codigo || undefined,
          itens: carrinho.map((it) => ({
            produtoId: it.produto.id,
            tipoVenda: it.tipoVenda,
            quantidade: it.quantidade,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível concluir o pedido.');
      }
      setResultadoPedido(data);
      setCarrinho([]);
      setCupomAplicado(null);
      setEtapa('SUCESSO');
    } catch (err: any) {
      setErroEnvio(err?.message || 'Erro ao enviar pedido.');
    } finally {
      setEnviando(false);
    }
  };

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center gap-3 p-4">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <p className="text-sm font-bold text-slate-600">Carregando catálogo da loja...</p>
      </div>
    );
  }

  if (erroCarga || !empresa) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900">Catálogo indisponível</h1>
          <p className="text-xs text-slate-600">{erroCarga || 'Não foi possível localizar esta loja.'}</p>
        </div>
      </div>
    );
  }

  const corTema = empresa.configuracoes?.corTema || '#1d4ed8';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-24">
      {/* Cabeçalho da Loja */}
      <header className="text-white shadow-md" style={{ backgroundColor: corTema }}>
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {empresa.configuracoes?.logoUrl ? (
              <img
                src={empresa.configuracoes.logoUrl}
                alt={empresa.nomeFantasia}
                className="w-11 h-11 rounded-xl object-cover bg-white p-0.5"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                <Store className="w-6 h-6 text-white" />
              </div>
            )}
            <div>
              <h1 className="text-lg font-black tracking-tight leading-tight">{empresa.nomeFantasia}</h1>
              <p className="text-xs text-white/85 flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {empresa.cidade} - {empresa.estado}
                {empresa.configuracoes?.percentualCashback ? (
                  <span className="ml-2 px-1.5 py-0.2 rounded bg-white/20 font-bold text-[10px]">
                    +{empresa.configuracoes.percentualCashback}% Cashback
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {empresa.telefone && (
            <a
              href={gerarLinkWhatsApp(empresa.telefone, `Olá ${empresa.nomeFantasia}! Vim pelo catálogo online.`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black shadow-xs"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Falar no WhatsApp</span>
            </a>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5">
        {etapa === 'SUCESSO' && resultadoPedido ? (
          <div className="max-w-lg mx-auto bg-white rounded-2xl border border-slate-200 p-6 shadow-md space-y-5 text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">
                Pedido {resultadoPedido.pedido.codigo} recebido!
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Total: <strong className="text-slate-900">{formatarMoeda(resultadoPedido.pedido.total)}</strong> ·{' '}
                Pagamento: <strong>{resultadoPedido.pedido.formaPagamentoPrevista.replace(/_/g, ' ')}</strong>
              </p>
            </div>

            {resultadoPedido.pixCopiaCola && (
              <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 space-y-3 text-left">
                <div className="flex items-center gap-2 font-black text-teal-900 text-xs">
                  <QrCode className="w-4 h-4 text-teal-700" />
                  <span>Pague agora via PIX (txid: {resultadoPedido.pixTxid})</span>
                </div>
                <div className="flex justify-center">
                  <img
                    src={gerarUrlQrCodePix(resultadoPedido.pixCopiaCola, 200)}
                    alt="QR Code PIX"
                    className="w-44 h-44 rounded-lg border border-teal-200 bg-white p-1.5"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={resultadoPedido.pixCopiaCola}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white font-mono text-[10px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(resultadoPedido.pixCopiaCola!);
                      setCopiadoPix(true);
                      setTimeout(() => setCopiadoPix(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 text-white font-bold text-xs cursor-pointer"
                  >
                    {copiadoPix ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiadoPix ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
              {resultadoPedido.rastreioToken && (
                <a
                  href={`/rastreio/${resultadoPedido.rastreioToken}`}
                  onClick={(e) => {
                    if (onAbrirRastreio) {
                      e.preventDefault();
                      onAbrirRastreio(resultadoPedido.rastreioToken);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shadow-sm"
                >
                  <Truck className="w-4 h-4" />
                  <span>Acompanhar Entrega ao Vivo</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setResultadoPedido(null);
                  setEtapa('CATALOGO');
                }}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs cursor-pointer"
              >
                Fazer Novo Pedido
              </button>
            </div>
          </div>
        ) : etapa === 'CHECKOUT' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form onSubmit={handleFinalizarPedido} className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-black text-slate-900">Finalizar Pedido</h2>
                <button
                  type="button"
                  onClick={() => setEtapa('CATALOGO')}
                  className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  ← Voltar ao catálogo
                </button>
              </div>

              {erroEnvio && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{erroEnvio}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="font-bold text-slate-700">
                  Seu Nome *
                  <input
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Nome completo"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </label>
                <label className="font-bold text-slate-700">
                  WhatsApp / Telefone *
                  <input
                    type="tel"
                    required
                    value={telefone}
                    onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
                    placeholder="(11) 99999-9999"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['IMEDIATA', 'Entrega Rápida', Truck],
                    ['AGENDADA', 'Agendar Horário', Clock],
                    ['RETIRADA_BALCAO', 'Retirar na Loja', Store],
                  ] as const
                ).map(([tipo, label, Icon]) => (
                  <button
                    key={tipo}
                    type="button"
                    onClick={() => setTipoEntrega(tipo)}
                    className={`flex-1 min-w-[120px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-bold cursor-pointer ${
                      tipoEntrega === tipo
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {tipoEntrega === 'AGENDADA' && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <label className="font-bold text-amber-900">
                    Data
                    <input
                      type="date"
                      required
                      value={dataAgendada}
                      onChange={(e) => setDataAgendada(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white"
                    />
                  </label>
                  <label className="font-bold text-amber-900">
                    Horário
                    <input
                      type="time"
                      required
                      value={horaAgendada}
                      onChange={(e) => setHoraAgendada(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white"
                    />
                  </label>
                </div>
              )}

              {tipoEntrega !== 'RETIRADA_BALCAO' && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="font-bold text-slate-700">
                      CEP
                      <input
                        type="text"
                        value={cep}
                        onChange={(e) => {
                          const v = formatarCep(e.target.value);
                          setCep(v);
                          if (isCepValido(v)) void handleBuscarCep(v);
                        }}
                        placeholder="00000-000"
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700 sm:col-span-2">
                      Bairro *
                      <select
                        value={bairroId}
                        onChange={(e) => setBairroId(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
                      >
                        {bairros.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.nome} ({b.taxaEntrega === 0 ? 'Grátis' : formatarMoeda(b.taxaEntrega)} · ~{b.tempoMedioMin}min)
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <label className="font-bold text-slate-700 sm:col-span-3">
                      Rua / Avenida *
                      <input
                        type="text"
                        required
                        value={endereco}
                        onChange={(e) => setEndereco(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      Número *
                      <input
                        type="text"
                        required
                        value={numero}
                        onChange={(e) => setNumero(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="font-bold text-slate-700">
                      Complemento
                      <input
                        type="text"
                        value={complemento}
                        onChange={(e) => setComplemento(e.target.value)}
                        placeholder="Apto, bloco..."
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      Ponto de referência
                      <input
                        type="text"
                        value={referencia}
                        onChange={(e) => setReferencia(e.target.value)}
                        placeholder="Portão azul..."
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <span className="font-bold text-slate-700 block">Forma de Pagamento</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {formasAceitas.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormaPagamento(f)}
                      className={`py-2 px-2 rounded-xl border font-bold text-[11px] cursor-pointer ${
                        formaPagamento === f
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {f.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
                {formaPagamento === 'DINHEIRO' && (
                  <label className="block font-bold text-slate-700">
                    Troco para quanto? (Opcional)
                    <input
                      type="number"
                      min={total}
                      step="1"
                      value={trocoPara}
                      onChange={(e) => setTrocoPara(e.target.value)}
                      placeholder="Ex: 150.00"
                      className="mt-1 w-full sm:w-48 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                    />
                  </label>
                )}
              </div>

              <label className="block font-bold text-slate-700">
                Observações do pedido
                <textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex: Tocar campainha, botijão na área externa..."
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                />
              </label>

              <button
                type="submit"
                disabled={enviando}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md disabled:opacity-50 cursor-pointer"
              >
                {enviando ? 'Enviando Pedido...' : `Confirmar Pedido • ${formatarMoeda(total)}`}
              </button>
            </form>

            {/* Resumo lateral do carrinho */}
            <aside className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs h-fit text-xs">
              <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-blue-600" />
                Resumo do Carrinho ({totalItens})
              </h3>
              <div className="divide-y divide-slate-100 space-y-2">
                {carrinho.map((it) => {
                  const unit = precoUnitarioItem(it.produto, it.tipoVenda, it.quantidade).preco;
                  return (
                    <div key={`${it.produto.id}-${it.tipoVenda}`} className="pt-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">{it.produto.nome}</div>
                        <div className="text-[11px] text-slate-500">
                          {it.quantidade}x {formatarMoeda(unit)}
                          {it.produto.permiteVendaCasco ? ` (${it.tipoVenda === 'COMPLETO' ? 'Com Casco' : 'Recarga'})` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold">{formatarMoeda(unit * it.quantidade)}</span>
                        <button
                          type="button"
                          onClick={() => alterarQtd(it.produto.id, it.tipoVenda, -it.quantidade)}
                          className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Ticket className="w-3.5 h-3.5 text-indigo-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={cupomInput}
                      onChange={(e) => setCupomInput(e.target.value.toUpperCase())}
                      placeholder="Cupom promocional"
                      disabled={Boolean(cupomAplicado)}
                      className="w-full pl-8 pr-2 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-bold uppercase"
                    />
                  </div>
                  {cupomAplicado ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCupomAplicado(null);
                        setCupomInput('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-100 text-rose-700 font-bold cursor-pointer"
                    >
                      Remover
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={validandoCupom || !cupomInput.trim()}
                      onClick={handleValidarCupom}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {validandoCupom ? '...' : 'Aplicar'}
                    </button>
                  )}
                </div>
                {erroCupom && <p className="text-[11px] font-bold text-rose-600">{erroCupom}</p>}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 font-mono">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span>{formatarMoeda(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Taxa de Entrega:</span>
                  <span>{taxaEntrega === 0 ? 'Grátis' : formatarMoeda(taxaEntrega)}</span>
                </div>
                {descontoCupom > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Cupom ({cupomAplicado?.codigo}):</span>
                    <span>-{formatarMoeda(descontoCupom)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-base text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>TOTAL</span>
                  <span>{formatarMoeda(total)}</span>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Busca e Filtros */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar gás, água, bebidas..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm shadow-2xs"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categoriasDisponiveis.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoria(cat)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                      categoria === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {cat === 'TODOS' ? 'Todos' : cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Grid de Produtos */}
            {produtosFiltrados.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 space-y-2">
                <Package className="w-10 h-10 mx-auto text-slate-300" />
                <p className="font-bold text-sm">Nenhum produto disponível neste filtro.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {produtosFiltrados.map((prod) => {
                  const qtdRec = quantidadeNoCarrinho(prod.id, 'RECARGA');
                  const qtdComp = quantidadeNoCarrinho(prod.id, 'COMPLETO');
                  const temCasco = prod.permiteVendaCasco && prod.tipoVasilhame !== 'NENHUM';
                  const promoRec = precoUnitarioItem(prod, 'RECARGA', Math.max(1, qtdRec)).preco;
                  const promoComp = precoUnitarioItem(prod, 'COMPLETO', Math.max(1, qtdComp)).preco;

                  return (
                    <div
                      key={prod.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-2xs hover:shadow-md transition-shadow"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-black text-slate-900 text-sm leading-snug">{prod.nome}</h3>
                            <p className="text-[11px] text-slate-500">
                              {prod.marca || 'Tradicional'} {prod.unidadeMedida ? `· ${prod.unidadeMedida}` : ''}
                            </p>
                          </div>
                          {prod.ehCombo && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-black inline-flex items-center gap-0.5 shrink-0">
                              <Layers className="w-3 h-3" /> COMBO
                            </span>
                          )}
                        </div>
                        {prod.promocaoRotulo && (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                            <Tag className="w-3 h-3" /> {prod.promocaoRotulo}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {/* Opção Recarga / Unitário */}
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold text-slate-500 uppercase block">
                              {temCasco ? 'Recarga (Troca Casco)' : 'Preço'}
                            </span>
                            <span className="text-base font-black text-blue-700 font-mono">
                              {formatarMoeda(promoRec)}
                            </span>
                          </div>
                          {qtdRec > 0 ? (
                            <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1 border border-slate-200">
                              <button
                                type="button"
                                onClick={() => alterarQtd(prod.id, 'RECARGA', -1)}
                                className="w-7 h-7 rounded-lg bg-white text-slate-800 flex items-center justify-center shadow-2xs cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-6 text-center font-black text-xs">{qtdRec}</span>
                              <button
                                type="button"
                                onClick={() => alterarQtd(prod.id, 'RECARGA', 1)}
                                className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => adicionarItem(prod, 'RECARGA')}
                              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs cursor-pointer"
                            >
                              + Adicionar
                            </button>
                          )}
                        </div>

                        {/* Opção Completo (com casco) */}
                        {temCasco && (
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-slate-200">
                            <div>
                              <span className="text-[10px] font-bold text-amber-700 uppercase block">
                                Completo (c/ Casco {prod.tipoVasilhame})
                              </span>
                              <span className="text-sm font-black text-amber-800 font-mono">
                                {formatarMoeda(promoComp)}
                              </span>
                            </div>
                            {qtdComp > 0 ? (
                              <div className="flex items-center gap-1 bg-amber-50 rounded-xl p-1 border border-amber-200">
                                <button
                                  type="button"
                                  onClick={() => alterarQtd(prod.id, 'COMPLETO', -1)}
                                  className="w-7 h-7 rounded-lg bg-white text-slate-800 flex items-center justify-center shadow-2xs cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-6 text-center font-black text-xs">{qtdComp}</span>
                                <button
                                  type="button"
                                  onClick={() => alterarQtd(prod.id, 'COMPLETO', 1)}
                                  className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-2xs cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => adicionarItem(prod, 'COMPLETO')}
                                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer"
                              >
                                + c/ Casco
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Barra Flutuante do Carrinho */}
      {etapa === 'CATALOGO' && totalItens > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-2xl p-3">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-500">{totalItens} item(ns) no carrinho</div>
                <div className="text-base font-black text-slate-900 font-mono">{formatarMoeda(subtotal)}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEtapa('CHECKOUT')}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm shadow-md cursor-pointer"
            >
              Continuar Pedido →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CatalogoPublicoLoja;
