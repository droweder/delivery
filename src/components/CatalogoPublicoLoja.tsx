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
  X,
  Star,
  User,
  LogIn,
  LogOut,
  History,
  Repeat,
} from 'lucide-react';
import type { CategoriaProduto, FormaPagamento, Pedido, PromocaoComercial, TipoEntrega, TipoVendaItem, TipoVasilhame } from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { rotuloProduto } from '../lib/produto';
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
  descricao?: string;
  maisUtilizado?: boolean;
  estoqueDisponivel?: number;
  esgotado?: boolean;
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
  const parts = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts.length === 1 && parts[0]) return decodeURIComponent(parts[0]);
  const query = new URLSearchParams(window.location.search).get('slug') || new URLSearchParams(window.location.search).get('loja');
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
  const [produtoDetalhe, setProdutoDetalhe] = useState<ProdutoPublico | null>(null);

  // Sessão do Cliente na Loja
  const [clienteToken, setClienteToken] = useState<string>(() => {
    try {
      return localStorage.getItem(`loja_cliente_token_${slug}`) || '';
    } catch {
      return '';
    }
  });
  const [clienteConta, setClienteConta] = useState<any | null>(null);
  const [pedidosCliente, setPedidosCliente] = useState<any[]>([]);
  const [usarCashbackCheckout, setUsarCashbackCheckout] = useState(false);
  const [modalAuthAberto, setModalAuthAberto] = useState(false);
  const [abaAuth, setAbaAuth] = useState<'LOGIN' | 'CADASTRO'>('LOGIN');
  const [authNome, setAuthNome] = useState('');
  const [authTelefone, setAuthTelefone] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authSenha, setAuthSenha] = useState('');
  const [authErro, setAuthErro] = useState<string | null>(null);
  const [authCarregando, setAuthCarregando] = useState(false);
  const [modalMinhaContaAberto, setModalMinhaContaAberto] = useState(false);
  const [abaConta, setAbaConta] = useState<'PEDIDOS' | 'DADOS'>('PEDIDOS');
  const [salvandoDadosConta, setSalvandoDadosConta] = useState(false);
  const [msgDadosConta, setMsgDadosConta] = useState<string | null>(null);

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

  const descontoCashback = useMemo(() => {
    if (!clienteConta || !usarCashbackCheckout) return 0;
    const saldo = Number(clienteConta.saldoCashback || 0);
    if (saldo <= 0) return 0;
    return Number(Math.min(saldo, Math.max(0, subtotal - descontoCupom)).toFixed(2));
  }, [clienteConta, usarCashbackCheckout, subtotal, descontoCupom]);

  const total = Math.max(0, Number((subtotal + taxaEntrega - descontoCupom - descontoCashback).toFixed(2)));
  const totalItens = carrinho.reduce((acc, it) => acc + it.quantidade, 0);

  const preencherCheckoutComCliente = (cli: any) => {
    if (!cli) return;
    if (cli.nome) setNome(cli.nome);
    if (cli.telefone) setTelefone(cli.telefone);
    if (cli.cep) setCep(cli.cep);
    if (cli.endereco) setEndereco(cli.endereco);
    if (cli.numero) setNumero(cli.numero);
    if (cli.complemento !== undefined) setComplemento(cli.complemento || '');
    if (cli.bairroId) setBairroId(cli.bairroId);
    if (cli.referencia !== undefined) setReferencia(cli.referencia || '');
  };

  const carregarMinhaConta = async (tokenOverride?: string) => {
    const tk = tokenOverride ?? clienteToken;
    if (!tk || !slug) return;
    try {
      const res = await fetch(`/api/public/loja/${encodeURIComponent(slug)}/minha-conta`, {
        headers: { Authorization: `Bearer ${tk}` },
      });
      if (!res.ok) {
        if (res.status === 401) {
          setClienteToken('');
          setClienteConta(null);
          setPedidosCliente([]);
          try { localStorage.removeItem(`loja_cliente_token_${slug}`); } catch {}
        }
        return;
      }
      const data = await res.json();
      if (data.cliente) {
        setClienteConta(data.cliente);
        preencherCheckoutComCliente(data.cliente);
      }
      if (Array.isArray(data.pedidos)) {
        setPedidosCliente(data.pedidos);
      }
    } catch {}
  };

  useEffect(() => {
    if (clienteToken) {
      carregarMinhaConta(clienteToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, clienteToken]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErro(null);
    setAuthCarregando(true);
    try {
      const endpoint = abaAuth === 'LOGIN' ? 'auth/login' : 'auth/cadastro';
      const payload =
        abaAuth === 'LOGIN'
          ? { telefone: authTelefone, senha: authSenha }
          : {
              nome: authNome,
              telefone: authTelefone,
              email: authEmail || undefined,
              senha: authSenha,
              cep: cep || undefined,
              endereco: endereco || undefined,
              numero: numero || undefined,
              complemento: complemento || undefined,
              bairroId: bairroId || undefined,
              referencia: referencia || undefined,
            };
      const res = await fetch(`/api/public/loja/${encodeURIComponent(slug)}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Não foi possível autenticar.');
      setClienteToken(data.token);
      setClienteConta(data.cliente);
      preencherCheckoutComCliente(data.cliente);
      try {
        localStorage.setItem(`loja_cliente_token_${slug}`, data.token);
      } catch {}
      setModalAuthAberto(false);
      setAuthSenha('');
      await carregarMinhaConta(data.token);
    } catch (err: any) {
      setAuthErro(err?.message || 'Erro ao autenticar.');
    } finally {
      setAuthCarregando(false);
    }
  };

  const handleLogoutCliente = () => {
    setClienteToken('');
    setClienteConta(null);
    setPedidosCliente([]);
    setUsarCashbackCheckout(false);
    setModalMinhaContaAberto(false);
    try {
      localStorage.removeItem(`loja_cliente_token_${slug}`);
    } catch {}
  };

  const handleSalvarDadosConta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteToken) return;
    setSalvandoDadosConta(true);
    setMsgDadosConta(null);
    try {
      const res = await fetch(`/api/public/loja/${encodeURIComponent(slug)}/minha-conta`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clienteToken}`,
        },
        body: JSON.stringify({
          nome,
          email: clienteConta?.email || '',
          cep,
          endereco,
          numero,
          complemento,
          bairroId,
          referencia,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar.');
      setClienteConta(data.cliente);
      setMsgDadosConta('Dados e endereço atualizados!');
    } catch (err: any) {
      setMsgDadosConta(err?.message || 'Erro ao salvar.');
    } finally {
      setSalvandoDadosConta(false);
    }
  };

  const handlePedirNovamente = (ped: any) => {
    const novos: ItemCarrinhoPublico[] = [];
    for (const it of ped.itens || []) {
      const p = produtos.find((x) => x.id === it.produtoId);
      if (p) {
        novos.push({
          produto: p,
          tipoVenda: it.tipoVenda || 'RECARGA',
          quantidade: Number(it.quantidade) || 1,
        });
      }
    }
    if (novos.length > 0) {
      setCarrinho(novos);
      setModalMinhaContaAberto(false);
      setEtapa('CATALOGO');
    }
  };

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
        headers: {
          'Content-Type': 'application/json',
          ...(clienteToken ? { Authorization: `Bearer ${clienteToken}` } : {}),
        },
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
          usarCashback: usarCashbackCheckout,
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
      setUsarCashbackCheckout(false);
      setEtapa('SUCESSO');
      if (clienteToken) carregarMinhaConta();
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

          <div className="flex flex-wrap items-center gap-2">
            {clienteConta ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAbaConta('PEDIDOS');
                    setModalMinhaContaAberto(true);
                    carregarMinhaConta();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{String(clienteConta.nome || '').split(' ')[0]}</span>
                  {Number(clienteConta.saldoCashback || 0) > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-amber-400 text-slate-950 text-[10px]">
                      {formatarMoeda(clienteConta.saldoCashback)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleLogoutCliente}
                  title="Sair da conta"
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthErro(null);
                  setModalAuthAberto(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-black shadow-xs cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar / Criar Conta</span>
              </button>
            )}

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

              {!clienteConta ? (
                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">Já comprou aqui antes? Entre para preencher seu endereço e usar cashback.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthErro(null);
                      setModalAuthAberto(true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black text-[11px] cursor-pointer"
                  >
                    Entrar / Criar Conta
                  </button>
                </div>
              ) : Number(clienteConta.saldoCashback || 0) > 0 && (
                <label className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-center justify-between gap-2 cursor-pointer">
                  <span className="font-bold">
                    Usar saldo de Cashback disponível ({formatarMoeda(clienteConta.saldoCashback)})
                  </span>
                  <input
                    type="checkbox"
                    checked={usarCashbackCheckout}
                    onChange={(e) => setUsarCashbackCheckout(e.target.checked)}
                    className="rounded text-amber-600"
                  />
                </label>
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
                        <div className="font-bold text-slate-900">{rotuloProduto(it.produto)}</div>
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
                {descontoCashback > 0 && (
                  <div className="flex justify-between text-amber-700 font-bold">
                    <span>Cashback usado:</span>
                    <span>-{formatarMoeda(descontoCashback)}</span>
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
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setProdutoDetalhe(prod)}
                          className="w-full h-44 rounded-xl bg-white border border-slate-200/80 overflow-hidden relative flex items-center justify-center group cursor-pointer"
                        >
                          {prod.imagemUrl ? (
                            <img
                              src={prod.imagemUrl}
                              alt={prod.nome}
                              className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                          ) : (
                            <Package className="w-10 h-10 text-slate-300" />
                          )}
                          {prod.maisUtilizado && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black inline-flex items-center gap-1 shadow-xs">
                              <Star className="w-3 h-3 fill-slate-950" /> Mais pedido
                            </span>
                          )}
                          {prod.esgotado && (
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black shadow-xs">
                              Esgotado
                            </span>
                          )}
                          {prod.ehCombo && (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-purple-600 text-white text-[10px] font-black inline-flex items-center gap-0.5 shadow-xs">
                              <Layers className="w-3 h-3" /> COMBO
                            </span>
                          )}
                        </button>

                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-[10px] font-bold text-slate-400">{prod.codigo}</p>
                              <button
                                type="button"
                                onClick={() => setProdutoDetalhe(prod)}
                                className="font-black text-slate-900 text-sm leading-snug text-left hover:text-blue-700 cursor-pointer"
                              >
                                {prod.nome}
                              </button>
                              <p className="text-[11px] text-slate-500">
                                {prod.marca || 'Tradicional'} {prod.unidadeMedida ? `· ${prod.unidadeMedida}` : ''}
                              </p>
                            </div>
                          </div>
                          {prod.descricao && (
                            <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                              {prod.descricao}
                            </p>
                          )}
                          {prod.promocaoRotulo && (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                              <Tag className="w-3 h-3" /> {prod.promocaoRotulo}
                            </div>
                          )}
                        </div>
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
                              disabled={Boolean(prod.esgotado)}
                              onClick={() => adicionarItem(prod, 'RECARGA')}
                              className={`px-3.5 py-2 rounded-xl font-black text-xs ${
                                prod.esgotado
                                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                  : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                              }`}
                            >
                              {prod.esgotado ? 'Esgotado' : '+ Adicionar'}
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
                                disabled={Boolean(prod.esgotado)}
                                onClick={() => adicionarItem(prod, 'COMPLETO')}
                                className={`px-3 py-1.5 rounded-xl font-bold text-xs ${
                                  prod.esgotado
                                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                    : 'bg-amber-600 hover:bg-amber-700 text-white cursor-pointer'
                                }`}
                              >
                                {prod.esgotado ? 'Esgotado' : '+ c/ Casco'}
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

      {produtoDetalhe && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="relative h-64 bg-white border-b border-slate-100 flex items-center justify-center">
              {produtoDetalhe.imagemUrl ? (
                <img
                  src={produtoDetalhe.imagemUrl}
                  alt={produtoDetalhe.nome}
                  className="w-full h-full object-contain p-3"
                />
              ) : (
                <Package className="w-16 h-16 text-slate-300" />
              )}
              <button
                type="button"
                onClick={() => setProdutoDetalhe(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/75 text-white hover:bg-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              {produtoDetalhe.promocaoRotulo && (
                <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1 shadow-sm">
                  <Tag className="w-3.5 h-3.5" /> {produtoDetalhe.promocaoRotulo}
                </span>
              )}
            </div>
            <div className="p-5 space-y-4">
              <div>
                <p className="font-mono text-[11px] font-bold text-slate-400">{produtoDetalhe.codigo}</p>
                <h3 className="text-lg font-black text-slate-900">{produtoDetalhe.nome}</h3>
                <p className="text-xs text-slate-500">
                  {produtoDetalhe.marca || 'Tradicional'}
                  {produtoDetalhe.unidadeMedida ? ` · ${produtoDetalhe.unidadeMedida}` : ''}
                </p>
              </div>
              {produtoDetalhe.descricao && (
                <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                  {produtoDetalhe.descricao}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">
                    {produtoDetalhe.permiteVendaCasco && produtoDetalhe.tipoVasilhame !== 'NENHUM' ? 'Recarga' : 'Preço'}
                  </span>
                  <span className="text-lg font-black text-blue-700 font-mono">
                    {formatarMoeda(precoUnitarioItem(produtoDetalhe, 'RECARGA', 1).preco)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(produtoDetalhe.esgotado)}
                    onClick={() => {
                      adicionarItem(produtoDetalhe, 'RECARGA');
                      setProdutoDetalhe(null);
                    }}
                    className={`px-4 py-2.5 rounded-xl font-black text-xs ${
                      produtoDetalhe.esgotado
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                    }`}
                  >
                    {produtoDetalhe.esgotado
                      ? 'Produto Esgotado'
                      : `+ Adicionar ${produtoDetalhe.permiteVendaCasco && produtoDetalhe.tipoVasilhame !== 'NENHUM' ? 'Recarga' : 'ao Pedido'}`}
                  </button>
                  {produtoDetalhe.permiteVendaCasco && produtoDetalhe.tipoVasilhame !== 'NENHUM' && !produtoDetalhe.esgotado && (
                    <button
                      type="button"
                      onClick={() => {
                        adicionarItem(produtoDetalhe, 'COMPLETO');
                        setProdutoDetalhe(null);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs cursor-pointer"
                    >
                      + Completo ({formatarMoeda(precoUnitarioItem(produtoDetalhe, 'COMPLETO', 1).preco)})
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {modalAuthAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                <User className="w-4 h-4 text-blue-600" />
                {abaAuth === 'LOGIN' ? 'Entrar na Minha Conta' : 'Criar Conta na Loja'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAuthAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => { setAbaAuth('LOGIN'); setAuthErro(null); }}
                  className={`py-1.5 rounded-lg font-black cursor-pointer ${abaAuth === 'LOGIN' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                >
                  Já tenho conta
                </button>
                <button
                  type="button"
                  onClick={() => { setAbaAuth('CADASTRO'); setAuthErro(null); }}
                  className={`py-1.5 rounded-lg font-black cursor-pointer ${abaAuth === 'CADASTRO' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                >
                  Criar Conta
                </button>
              </div>

              {authErro && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                  {authErro}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {abaAuth === 'CADASTRO' && (
                  <label className="block font-bold text-slate-700">
                    Seu Nome *
                    <input
                      type="text"
                      required
                      value={authNome}
                      onChange={(e) => setAuthNome(e.target.value)}
                      placeholder="Nome completo"
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                    />
                  </label>
                )}
                <label className="block font-bold text-slate-700">
                  WhatsApp / Telefone *
                  <input
                    type="tel"
                    required
                    value={authTelefone}
                    onChange={(e) => setAuthTelefone(formatarTelefone(e.target.value))}
                    placeholder="(11) 99999-9999"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                  />
                </label>
                {abaAuth === 'CADASTRO' && (
                  <label className="block font-bold text-slate-700">
                    E-mail (opcional)
                    <input
                      type="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="voce@email.com"
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                    />
                  </label>
                )}
                <label className="block font-bold text-slate-700">
                  Senha *
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={authSenha}
                    onChange={(e) => setAuthSenha(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                  />
                </label>
                <button
                  type="submit"
                  disabled={authCarregando}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black cursor-pointer disabled:opacity-50"
                >
                  {authCarregando
                    ? 'Aguarde...'
                    : abaAuth === 'LOGIN'
                    ? 'Entrar'
                    : 'Cadastrar e Entrar'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {modalMinhaContaAberto && clienteConta && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-slate-900">Minha Conta — {clienteConta.nome}</h3>
                <p className="text-[11px] text-slate-500">
                  Cashback disponível: <strong className="text-emerald-700">{formatarMoeda(clienteConta.saldoCashback || 0)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMinhaContaAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 pt-3 flex gap-1">
              <button
                type="button"
                onClick={() => setAbaConta('PEDIDOS')}
                className={`px-3 py-1.5 rounded-xl font-black flex items-center gap-1.5 cursor-pointer ${
                  abaConta === 'PEDIDOS' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Meus Pedidos ({pedidosCliente.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setAbaConta('DADOS')}
                className={`px-3 py-1.5 rounded-xl font-black flex items-center gap-1.5 cursor-pointer ${
                  abaConta === 'DADOS' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Meus Dados &amp; Endereço</span>
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {abaConta === 'PEDIDOS' ? (
                pedidosCliente.length === 0 ? (
                  <p className="text-center py-8 text-slate-400">Você ainda não fez pedidos nesta loja.</p>
                ) : (
                  <div className="space-y-2.5">
                    {pedidosCliente.map((ped) => (
                      <div key={ped.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-black text-slate-900">{ped.codigo}</span>
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[10px]">
                              {ped.status}
                            </span>
                          </div>
                          <span className="font-black text-slate-900 font-mono">{formatarMoeda(ped.total)}</span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          {(ped.itens || []).map((it: any) => `${it.quantidade}x ${it.nomeProduto}`).join(', ')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {ped.rastreioToken && (
                            <a
                              href={`/rastreio/${ped.rastreioToken}`}
                              onClick={(e) => {
                                if (onAbrirRastreio) {
                                  e.preventDefault();
                                  setModalMinhaContaAberto(false);
                                  onAbrirRastreio(ped.rastreioToken);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px]"
                            >
                              <Truck className="w-3 h-3" />
                              <span>Acompanhar</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePedirNovamente(ped)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                          >
                            <Repeat className="w-3 h-3" />
                            <span>Pedir novamente</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <form onSubmit={handleSalvarDadosConta} className="space-y-3">
                  {msgDadosConta && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                      {msgDadosConta}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="font-bold text-slate-700">
                      Nome *
                      <input
                        type="text"
                        required
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      E-mail
                      <input
                        type="email"
                        value={clienteConta.email || ''}
                        onChange={(e) => setClienteConta({ ...clienteConta, email: e.target.value })}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      CEP
                      <input
                        type="text"
                        value={cep}
                        onChange={(e) => {
                          const v = formatarCep(e.target.value);
                          setCep(v);
                          handleBuscarCep(v);
                        }}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      Bairro
                      <select
                        value={bairroId}
                        onChange={(e) => setBairroId(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      >
                        {bairros.map((b) => (
                          <option key={b.id} value={b.id}>{b.nome}</option>
                        ))}
                      </select>
                    </label>
                    <label className="font-bold text-slate-700 sm:col-span-2">
                      Rua / Avenida
                      <input
                        type="text"
                        value={endereco}
                        onChange={(e) => setEndereco(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      Número
                      <input
                        type="text"
                        value={numero}
                        onChange={(e) => setNumero(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                    <label className="font-bold text-slate-700">
                      Complemento / Ref.
                      <input
                        type="text"
                        value={complemento}
                        onChange={(e) => setComplemento(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={salvandoDadosConta}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {salvandoDadosConta ? 'Salvando...' : 'Salvar Endereço e Dados'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CatalogoPublicoLoja;
