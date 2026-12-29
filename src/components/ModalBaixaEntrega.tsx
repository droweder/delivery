import React, { useState, useEffect, useRef } from 'react';
import {
  CascoItemRecolhimento,
  ComprovanteEntrega,
  EstadoCasco,
  FormaPagamento,
  ItemPedido,
  PagamentoItem,
  Pedido,
  Produto,
  TipoVasilhame,
} from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { nomeItemComCodigo } from '../lib/produto';
import {
  Flame,
  Droplet,
  Package,
  CheckCircle2,
  AlertTriangle,
  Coins,
  Split,
  Plus,
  Minus,
  Trash2,
  X,
  ShieldAlert,
  Sparkles,
  MessageCircle,
  MapPin,
  PenTool,
  Camera,
  Copy,
  QrCode,
  Check,
  Eraser,
} from 'lucide-react';
import { abrirWhatsApp, gerarMensagemWhatsApp } from '../utils/whatsapp';
import { useFeedback } from './FeedbackSystem';
import { useModules } from '../contexts/TenantContext';
import { regrasOperacaoDaEmpresa } from '../lib/operacaoRegras';

interface Props {
  pedido: Pedido | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirmarBaixa: (dados: {
    formaPagamentoRealizada: FormaPagamento;
    pagamentosRealizados?: PagamentoItem[];
    valorRecebido: number;
    trocoDevolvido: number;
    vasilhamesRecolhidos: { P13: number; P20L: number; P45?: number; [key: string]: number };
    vasilhamesPendentes: { P13: number; P20L: number; P45?: number; [key: string]: number };
    cascosDetalhados: CascoItemRecolhimento[];
    itensEntregues?: ItemPedido[];
    observacaoEntrega: string;
    totalAjustado?: number;
    valorCascoCobrado?: number;
    atualizarGpsCliente?: boolean;
    latConfirmacao?: number;
    lngConfirmacao?: number;
    comprovanteEntrega?: ComprovanteEntrega;
  }) => Promise<void>;
  nomeOperadorOuEntregador?: string;
  isOffline?: boolean;
  coordsGpsAtual?: { lat: number; lng: number } | null;
  produtos?: Produto[];
}

const MARCAS_GLP_POPULARES = [
  'Ultragaz',
  'Liquigás',
  'Nacional',
  'Supergasbras',
  'Consigaz',
  'Copagaz',
  'Outra Marca',
];

const VALORES_CASCO_PADRAO: Record<string, number> = {
  P13: 180,
  P45: 450,
  P20L: 35,
};

function calcularValorUnitarioCasco(
  casco: Pick<CascoItemRecolhimento, 'produtoId' | 'tipoVasilhame'>,
  produtos: Produto[]
): number {
  const prod = produtos.find((p) => p.id === casco.produtoId);
  if (prod) {
    const diff = Number(prod.precoCompleto || 0) - Number(prod.precoRecarga || 0);
    if (Number.isFinite(diff) && diff > 0) {
      return Number(diff.toFixed(2));
    }
  }
  return VALORES_CASCO_PADRAO[casco.tipoVasilhame] || 180;
}

// Extrai inteligentemente os cascos esperados de qualquer pedido
export function extrairCascosDoPedido(pedido: Pedido): CascoItemRecolhimento[] {
  const cascos: CascoItemRecolhimento[] = [];

  pedido.itens.forEach((it, idx) => {
    const nomeLower = (it.nomeProduto || '').toLowerCase();
    const isGas =
      it.categoria === 'GAS' ||
      nomeLower.includes('gás') ||
      nomeLower.includes('glp') ||
      it.tipoVasilhame === 'P13' ||
      it.tipoVasilhame === 'P45';
    const isAgua =
      it.categoria === 'AGUA' ||
      nomeLower.includes('água') ||
      nomeLower.includes('agua') ||
      nomeLower.includes('galao') ||
      nomeLower.includes('galão') ||
      it.tipoVasilhame === 'P20L';
    const isBebidaRetornavel =
      nomeLower.includes('retornável') ||
      nomeLower.includes('retornavel') ||
      nomeLower.includes('vasilhame') ||
      nomeLower.includes('litrão') ||
      nomeLower.includes('litrao') ||
      nomeLower.includes('600ml');

    const exigeCasco =
      it.vasilhamesRecolhidosEsperados > 0 ||
      (it.tipoVenda === 'RECARGA' &&
        (it.tipoVasilhame !== 'NENHUM' || isGas || isAgua || isBebidaRetornavel));

    if (exigeCasco) {
      let nomeCasco = 'Casco Retornável';
      let tipoV: TipoVasilhame | string = it.tipoVasilhame || 'OUTRO';

      if (
        it.tipoVasilhame === 'P45' ||
        nomeLower.includes('45kg') ||
        (isGas && nomeLower.includes('45'))
      ) {
        nomeCasco = 'Cilindro GLP 45kg (Casco P45)';
        tipoV = 'P45';
      } else if (
        it.tipoVasilhame === 'P13' ||
        nomeLower.includes('13kg') ||
        (isGas && !nomeLower.includes('45'))
      ) {
        nomeCasco = 'Botijão GLP 13kg (Casco P13)';
        tipoV = 'P13';
      } else if (it.tipoVasilhame === 'P20L' || isAgua || nomeLower.includes('20l')) {
        nomeCasco = 'Galão Mineral 20L (Casco 20L)';
        tipoV = 'P20L';
      } else if (isBebidaRetornavel) {
        nomeCasco = `Garrafa Retornável (${it.nomeProduto.split(' ')[0]})`;
        tipoV = 'OUTRO';
      }

      cascos.push({
        id: `casco_${it.id || idx}_${Date.now()}`,
        itemId: it.id,
        produtoId: it.produtoId,
        nomeProduto: it.nomeProduto,
        tipoVasilhame: tipoV,
        nomeCasco,
        quantidadeEsperada: it.quantidade,
        quantidadeRecolhida: it.quantidade,
        quantidadePendente: 0,
        estadoCasco: 'PERFEITO',
        marcaCasco: 'Padrão Base',
        motivoPendente: '',
        valorCascoCobrado: 0,
      });
    }
  });

  return cascos;
}

async function comprimirImagemBase64(file: File, maxWidth = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(ev.target?.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ModalBaixaEntrega: React.FC<Props> = ({
  pedido,
  isOpen,
  onClose,
  onConfirmarBaixa,
  isOffline = false,
  coordsGpsAtual = null,
  produtos: produtosProp,
}) => {
  const { toast, priorityAlert } = useFeedback();
  const { empresa } = useModules();
  const regrasOp = React.useMemo(() => regrasOperacaoDaEmpresa(empresa), [empresa]);

  // Todos os Hooks declarados ANTES de qualquer return condicional (Rules of Hooks)
  const [modoMultiploBaixa, setModoMultiploBaixa] = useState(false);
  const [formaPagtoRealizada, setFormaPagtoRealizada] = useState<FormaPagamento>('DINHEIRO');
  const [pagamentosBaixa, setPagamentosBaixa] = useState<PagamentoItem[]>([]);
  const [valorRecebido, setValorRecebido] = useState<number>(0);
  const [obsEntrega, setObsEntrega] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [enviarWhatsApp, setEnviarWhatsApp] = useState(false);

  // Produtos para diferença real de casco (precoCompleto - precoRecarga)
  const [produtosCatalogo, setProdutosCatalogo] = useState<Produto[]>(produtosProp || []);

  // Itens Entregues (Ajuste na Porta) e GPS
  const [itensEntregues, setItensEntregues] = useState<ItemPedido[]>([]);
  const [atualizarGpsCliente, setAtualizarGpsCliente] = useState(false);

  // Cascos
  const [cascosLista, setCascosLista] = useState<CascoItemRecolhimento[]>([]);

  // PIX Copia e Cola
  const [pixCopiaCola, setPixCopiaCola] = useState<string>('');
  const [pixStatus, setPixStatus] = useState<string>('PENDENTE');
  const [gerandoPix, setGerandoPix] = useState(false);
  const [pixCopiado, setPixCopiado] = useState(false);

  // Prova de Entrega (POD)
  const [recebedorNome, setRecebedorNome] = useState('');
  const [recebedorDocumento, setRecebedorDocumento] = useState('');
  const [assinaturaBase64, setAssinaturaBase64] = useState('');
  const [fotoBase64, setFotoBase64] = useState('');
  const [podAberto, setPodAberto] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const desenhandoRef = useRef(false);
  const fotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (produtosProp && produtosProp.length > 0) {
      setProdutosCatalogo(produtosProp);
    }
  }, [produtosProp]);

  useEffect(() => {
    if (!isOpen || isOffline || (produtosProp && produtosProp.length > 0)) return;
    let cancelado = false;
    fetch('/api/produtos')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelado && Array.isArray(data)) {
          setProdutosCatalogo(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [isOpen, isOffline, produtosProp]);

  // Inicialização ao abrir modal
  useEffect(() => {
    if (!isOpen || !pedido) return;

    setItensEntregues(pedido.itens.map((it) => ({ ...it })));
    setAtualizarGpsCliente(false);

    if (pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0) {
      setPagamentosBaixa(pedido.pagamentosPrevistos.map((p) => ({ ...p })));
      setModoMultiploBaixa(pedido.pagamentosPrevistos.length > 1);
      setFormaPagtoRealizada(pedido.pagamentosPrevistos[0]?.forma || pedido.formaPagamentoPrevista);
      const primeiroDinheiro = pedido.pagamentosPrevistos.find((p) => p.forma === 'DINHEIRO');
      setValorRecebido(primeiroDinheiro?.trocoPara || pedido.total);
    } else {
      setPagamentosBaixa([
        {
          id: 'pg_1',
          forma: pedido.formaPagamentoPrevista,
          valor: pedido.total,
          trocoPara: pedido.trocoPara,
        },
      ]);
      setModoMultiploBaixa(false);
      setFormaPagtoRealizada(pedido.formaPagamentoPrevista);
      setValorRecebido(pedido.trocoPara || pedido.total);
    }

    setCascosLista(extrairCascosDoPedido(pedido));
    setObsEntrega('');
    setPixCopiaCola(pedido.pixCopiaCola || '');
    setPixStatus(pedido.pixStatus || 'PENDENTE');
    setPixCopiado(false);

    setPodAberto(Boolean(pedido.comprovanteEntrega?.recebedorNome));
  }, [isOpen, pedido]);

  if (!isOpen || !pedido) return null;

  const calcularTotais = (itensAtuais: ItemPedido[], cascosAtuais: CascoItemRecolhimento[]) => {
    const cascosCob = cascosAtuais.reduce(
      (acc, c) => acc + (Number(c.valorCascoCobrado) || 0),
      0
    );
    const sub = itensAtuais.reduce(
      (acc, it) => acc + (Number(it.precoUnitario) || 0) * (Number(it.quantidade) || 0),
      0
    );
    const base =
      itensAtuais.length > 0
        ? Math.max(0, sub + (pedido.taxaEntrega || 0) - (pedido.desconto || 0))
        : pedido.total;
    return {
      valorTotalCascosCobrados: Number(cascosCob.toFixed(2)),
      totalFinalPedido: Number((base + cascosCob).toFixed(2)),
    };
  };

  const { valorTotalCascosCobrados, totalFinalPedido } = calcularTotais(
    itensEntregues,
    cascosLista
  );

  const sincronizarPagamentoUnico = (novoTotal: number) => {
    if (!modoMultiploBaixa) {
      setValorRecebido(novoTotal);
      setPagamentosBaixa([{ id: 'pg_bx_1', forma: formaPagtoRealizada, valor: novoTotal }]);
    } else if (pagamentosBaixa.length === 1) {
      setPagamentosBaixa([{ ...pagamentosBaixa[0], valor: novoTotal }]);
    }
  };

  const houveAjusteItens = itensEntregues.some((it, idx) => {
    const orig = pedido.itens[idx];
    return orig && it.quantidade !== orig.quantidade;
  });

  const alterarQuantidadeItemEntregue = (index: number, novaQtd: number) => {
    const itemAtual = itensEntregues[index];
    if (!itemAtual) return;
    const itemOriginal = pedido.itens[index];
    const qtdLimpa = Math.max(0, novaQtd);
    if (itemOriginal && qtdLimpa > itemOriginal.quantidade) {
      toast.aviso(`Quantidade máxima carregada no pedido original: ${itemOriginal.quantidade} un.`);
      return;
    }

    const novosItens = itensEntregues.map((it, idx) =>
      idx === index
        ? {
            ...it,
            quantidade: qtdLimpa,
            subtotal: (Number(it.precoUnitario) || 0) * qtdLimpa,
          }
        : it
    );

    const somaQtds = novosItens.reduce((acc, it) => acc + (Number(it.quantidade) || 0), 0);
    if (somaQtds <= 0) {
      toast.aviso(
        'Para recusar todos os produtos do pedido, utilize o botão "Devolver" na tela da entrega.'
      );
      return;
    }

    const novosCascos = cascosLista.map((c) => {
      if (c.itemId === itemAtual.id || c.produtoId === itemAtual.produtoId) {
        const novaRec = Math.min(c.quantidadeRecolhida, qtdLimpa);
        const novoPend = Math.max(0, qtdLimpa - novaRec);
        const cobravaCasco = (c.valorCascoCobrado || 0) > 0;
        const unit = calcularValorUnitarioCasco(c, produtosCatalogo);
        return {
          ...c,
          quantidadeEsperada: qtdLimpa,
          quantidadeRecolhida: novaRec,
          quantidadePendente: novoPend,
          ...(novoPend === 0
            ? { motivoPendente: '', valorCascoCobrado: 0 }
            : cobravaCasco
            ? { valorCascoCobrado: Number((unit * novoPend).toFixed(2)) }
            : {}),
        };
      }
      return c;
    });

    setItensEntregues(novosItens);
    setCascosLista(novosCascos);
    const { totalFinalPedido: novoTotal } = calcularTotais(novosItens, novosCascos);
    sincronizarPagamentoUnico(novoTotal);
  };

  // Funções de manipulação de cascos
  const alterarQtdRecolhida = (index: number, novaQtd: number) => {
    const clone = [...cascosLista];
    const item = { ...clone[index] };
    const qtdValida = Math.max(0, novaQtd);
    const cobravaAntes = (item.valorCascoCobrado || 0) > 0;
    item.quantidadeRecolhida = qtdValida;
    item.quantidadePendente = Math.max(0, item.quantidadeEsperada - qtdValida);

    if (item.quantidadePendente === 0) {
      item.motivoPendente = '';
      item.valorCascoCobrado = 0;
    } else if (cobravaAntes) {
      const unit = calcularValorUnitarioCasco(item, produtosCatalogo);
      item.valorCascoCobrado = Number((unit * item.quantidadePendente).toFixed(2));
      item.motivoPendente = `Casco cobrado no ato do cliente (+ ${formatarMoeda(item.valorCascoCobrado)})`;
    }

    clone[index] = item;
    setCascosLista(clone);
    const { totalFinalPedido: novoTotal } = calcularTotais(itensEntregues, clone);
    sincronizarPagamentoUnico(novoTotal);
  };

  const alterarEstadoCasco = (index: number, estado: EstadoCasco) => {
    setCascosLista((prev) => {
      const clone = [...prev];
      clone[index] = { ...clone[index], estadoCasco: estado };
      return clone;
    });
  };

  const alterarMarcaCasco = (index: number, marca: string) => {
    setCascosLista((prev) => {
      const clone = [...prev];
      clone[index] = { ...clone[index], marcaCasco: marca };
      return clone;
    });
  };

  const alterarMotivoPendente = (index: number, motivo: string) => {
    setCascosLista((prev) => {
      const clone = [...prev];
      clone[index] = { ...clone[index], motivoPendente: motivo };
      return clone;
    });
  };

  const toggleCobrarCascoNoAto = (index: number, cobrar: boolean) => {
    const clone = [...cascosLista];
    const item = { ...clone[index] };
    if (cobrar) {
      const valorUnitario = calcularValorUnitarioCasco(item, produtosCatalogo);
      item.valorCascoCobrado = Number((valorUnitario * item.quantidadePendente).toFixed(2));
      item.motivoPendente = `Casco cobrado no ato do cliente (+ ${formatarMoeda(item.valorCascoCobrado)})`;
    } else {
      item.valorCascoCobrado = 0;
      item.motivoPendente = 'Vale-Casco gerado (recolher na próxima rota)';
    }
    clone[index] = item;
    setCascosLista(clone);

    const { totalFinalPedido: novoTotal } = calcularTotais(itensEntregues, clone);
    sincronizarPagamentoUnico(novoTotal);
  };

  const recolherTodosCascos100 = () => {
    const novos = cascosLista.map((c) => ({
      ...c,
      quantidadeRecolhida: c.quantidadeEsperada,
      quantidadePendente: 0,
      motivoPendente: '',
      valorCascoCobrado: 0,
      estadoCasco: 'PERFEITO' as EstadoCasco,
    }));
    setCascosLista(novos);
    const { totalFinalPedido: novoTotal } = calcularTotais(itensEntregues, novos);
    sincronizarPagamentoUnico(novoTotal);
  };

  // Pagamentos múltiplos
  const handleAddPagamentoBaixa = (formaPadrao: FormaPagamento = 'PIX') => {
    const somaAtual = pagamentosBaixa.reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
    const restante = Math.max(0, parseFloat((totalFinalPedido - somaAtual).toFixed(2)));
    setPagamentosBaixa((prev) => [
      ...prev,
      {
        id: `pg_bx_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        forma: formaPadrao,
        valor: restante,
        trocoPara: undefined,
      },
    ]);
  };

  const handleRemoverPagamentoBaixa = (index: number) => {
    if (pagamentosBaixa.length <= 1) return;
    setPagamentosBaixa((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAlterarPagamentoBaixa = (
    index: number,
    campo: keyof PagamentoItem,
    valor: any
  ) => {
    setPagamentosBaixa((prev) => {
      const clone = [...prev];
      clone[index] = { ...clone[index], [campo]: valor };
      return clone;
    });
  };

  const handlePreencherRestanteBaixa = (index: number) => {
    const outrosSoma = pagamentosBaixa.reduce(
      (acc, p, i) => (i === index ? acc : acc + (Number(p.valor) || 0)),
      0
    );
    const restante = Math.max(0, totalFinalPedido - outrosSoma);
    handleAlterarPagamentoBaixa(index, 'valor', parseFloat(restante.toFixed(2)));
  };

  // PIX Copia e Cola
  const envolvePix =
    (!modoMultiploBaixa && formaPagtoRealizada === 'PIX') ||
    (modoMultiploBaixa && pagamentosBaixa.some((p) => p.forma === 'PIX'));

  const handleGerarPix = async () => {
    if (isOffline) {
      toast.aviso('Sem internet para gerar novo QR/Copia e Cola PIX.');
      return;
    }
    setGerandoPix(true);
    try {
      const valorPix = modoMultiploBaixa
        ? pagamentosBaixa
            .filter((p) => p.forma === 'PIX')
            .reduce((acc, p) => acc + (Number(p.valor) || 0), 0) || totalFinalPedido
        : totalFinalPedido;
      const res = await fetch('/api/pix/gerar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedidoId: pedido.id, valor: valorPix }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível gerar PIX Copia e Cola.');
      }
      if (data.pixCopiaCola) {
        setPixCopiaCola(data.pixCopiaCola);
        setPixStatus(data.pixStatus || 'PENDENTE');
        toast.sucesso('Código PIX Copia e Cola gerado!');
      }
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao gerar PIX');
    } finally {
      setGerandoPix(false);
    }
  };

  const handleCopiarPix = async () => {
    if (!pixCopiaCola) return;
    try {
      await navigator.clipboard.writeText(pixCopiaCola);
      setPixCopiado(true);
      setTimeout(() => setPixCopiado(false), 2500);
    } catch {
      toast.aviso('Não foi possível copiar automaticamente; selecione e copie o código.');
    }
  };

  // Assinatura digital (Canvas POD)
  const obterPosicaoCanvas = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const iniciarAssinatura = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    desenhandoRef.current = true;
    const pos = obterPosicaoCanvas(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const moverAssinatura = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!desenhandoRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = obterPosicaoCanvas(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const finalizarAssinatura = () => {
    if (!desenhandoRef.current || !canvasRef.current) return;
    desenhandoRef.current = false;
    setAssinaturaBase64(canvasRef.current.toDataURL('image/png'));
  };

  const limparAssinatura = () => {
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setAssinaturaBase64('');
  };

  const handleSelecionarFotoPod = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const comprimida = await comprimirImagemBase64(file, 640);
      setFotoBase64(comprimida);
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao processar foto');
    } finally {
      if (fotoInputRef.current) fotoInputRef.current.value = '';
    }
  };

  // Submissão da Baixa
  const handleSubmitBaixa = async () => {
    if (regrasOp.exigirComprovanteEntrega && !assinaturaBase64 && !fotoBase64) {
      setPodAberto(true);
      toast.aviso('Regra da empresa: anexe uma foto ou colete a assinatura do recebedor para concluir a entrega.');
      return;
    }
    if (
      regrasOp.exigirCascoOuValeNaRecarga &&
      cascosLista.some(
        (c) =>
          c.quantidadeEsperada > 0 &&
          Number(c.quantidadeRecolhida || 0) + Number(c.quantidadePendente || 0) < c.quantidadeEsperada
      )
    ) {
      toast.aviso('Regra da empresa: informe todos os cascos recolhidos ou gere pendência/vale-casco na entrega de recarga.');
      return;
    }
    setSalvando(true);
    try {
      let pagamentosRealizadosPayload: PagamentoItem[] | undefined = undefined;
      let formaRealizadaFinal: FormaPagamento = formaPagtoRealizada;
      let trocoFinal = 0;

      if (modoMultiploBaixa) {
        const validos = pagamentosBaixa.filter((p) => Number(p.valor) > 0);
        if (validos.length === 0) {
          toast.aviso('Informe ao menos uma forma de pagamento com valor!');
          setSalvando(false);
          return;
        }
        const somaPagamentos = validos.reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
        if (Math.abs(somaPagamentos - totalFinalPedido) > 0.05) {
          toast.aviso(
            `A soma dos pagamentos (${formatarMoeda(somaPagamentos)}) precisa fechar com o total da entrega (${formatarMoeda(totalFinalPedido)}).`
          );
          setSalvando(false);
          return;
        }
        pagamentosRealizadosPayload = validos.map((p) => ({
          forma: p.forma,
          valor: Number(p.valor),
          trocoPara: p.forma === 'DINHEIRO' && p.trocoPara ? Number(p.trocoPara) : undefined,
          observacao: p.observacao,
        }));
        formaRealizadaFinal = pagamentosRealizadosPayload[0]?.forma || 'DINHEIRO';
        const dinheiroItem = pagamentosRealizadosPayload.find((p) => p.forma === 'DINHEIRO');
        if (dinheiroItem && dinheiroItem.trocoPara) {
          trocoFinal = Math.max(0, dinheiroItem.trocoPara - dinheiroItem.valor);
        }
      } else {
        formaRealizadaFinal = formaPagtoRealizada;
        trocoFinal =
          formaPagtoRealizada === 'DINHEIRO'
            ? Math.max(0, (Number(valorRecebido) || 0) - totalFinalPedido)
            : 0;
        pagamentosRealizadosPayload = [
          {
            forma: formaPagtoRealizada,
            valor: totalFinalPedido,
            trocoPara:
              formaPagtoRealizada === 'DINHEIRO' && valorRecebido > totalFinalPedido
                ? Number(valorRecebido)
                : undefined,
          },
        ];
      }

      let p13Rec = 0;
      let p13Pend = 0;
      let p20Rec = 0;
      let p20Pend = 0;
      let p45Rec = 0;
      let p45Pend = 0;

      cascosLista.forEach((c) => {
        if (c.tipoVasilhame === 'P13') {
          p13Rec += c.quantidadeRecolhida;
          p13Pend += c.quantidadePendente;
        } else if (c.tipoVasilhame === 'P20L') {
          p20Rec += c.quantidadeRecolhida;
          p20Pend += c.quantidadePendente;
        } else if (c.tipoVasilhame === 'P45') {
          p45Rec += c.quantidadeRecolhida;
          p45Pend += c.quantidadePendente;
        }
      });

      const temPod = Boolean(
        recebedorNome.trim() || recebedorDocumento.trim() || assinaturaBase64 || fotoBase64
      );
      const comprovanteEntrega: ComprovanteEntrega | undefined = temPod
        ? {
            recebedorNome: recebedorNome.trim() || undefined,
            recebedorDocumento: recebedorDocumento.trim() || undefined,
            assinaturaBase64: assinaturaBase64 || undefined,
            fotoBase64: fotoBase64 || undefined,
            observacoes: obsEntrega.trim() || undefined,
            registradoEm: new Date().toISOString(),
          }
        : undefined;

      await onConfirmarBaixa({
        formaPagamentoRealizada: formaRealizadaFinal,
        pagamentosRealizados: pagamentosRealizadosPayload,
        valorRecebido: Number(valorRecebido) || totalFinalPedido,
        trocoDevolvido: trocoFinal,
        vasilhamesRecolhidos: { P13: p13Rec, P20L: p20Rec, P45: p45Rec },
        vasilhamesPendentes: { P13: p13Pend, P20L: p20Pend, P45: p45Pend },
        cascosDetalhados: cascosLista,
        itensEntregues: houveAjusteItens ? itensEntregues.filter((it) => it.quantidade > 0) : undefined,
        observacaoEntrega: obsEntrega,
        totalAjustado: totalFinalPedido,
        valorCascoCobrado: valorTotalCascosCobrados,
        atualizarGpsCliente,
        latConfirmacao: coordsGpsAtual?.lat,
        lngConfirmacao: coordsGpsAtual?.lng,
        comprovanteEntrega,
      });

      if (enviarWhatsApp && pedido.cliente?.telefone) {
        abrirWhatsApp(pedido.cliente.telefone, gerarMensagemWhatsApp(pedido, 'CONCLUIDO'));
      }

      onClose();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Confirmar Baixa',
        mensagem: err.message || String(err),
        nivel: 'critico',
      });
    } finally {
      setSalvando(false);
    }
  };

  const totalCascosEsperados = cascosLista.reduce((acc, c) => acc + c.quantidadeEsperada, 0);
  const totalCascosRecolhidos = cascosLista.reduce((acc, c) => acc + c.quantidadeRecolhida, 0);
  const totalCascosPendentes = cascosLista.reduce((acc, c) => acc + c.quantidadePendente, 0);

  const clienteTemDebitoAnterior =
    (pedido.cliente.vasilhamesPendentes?.P13 || 0) > 0 ||
    (pedido.cliente.vasilhamesPendentes?.P20L || 0) > 0 ||
    (pedido.cliente.vasilhamesPendentes?.P45 || 0) > 0;

  return (
    <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center font-black">
              ✓
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-black text-[10px] tracking-wide">
                  BAIXA & RECOLHIMENTO
                </span>
                {isOffline && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                    ⚡ Modo Offline
                  </span>
                )}
              </div>
              <h3 className="font-black text-slate-900 dark:text-white text-base">
                Baixa do Pedido {pedido.codigo}
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto space-y-3.5 text-xs">
          {/* Informações do Cliente */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                {pedido.cliente.nome}
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 font-bold">
                {pedido.cliente.telefone}
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-400 text-xs">
              {pedido.cliente.endereco}, {pedido.cliente.numero} •{' '}
              <strong>{pedido.cliente.bairroNome}</strong>
            </div>

            {clienteTemDebitoAnterior && (
              <div className="mt-1.5 p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 flex items-center gap-1.5 font-bold text-[11px]">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Cliente possui <strong>{pedido.cliente.vasilhamesPendentes?.P13 || 0}x P13</strong>,{' '}
                  <strong>{pedido.cliente.vasilhamesPendentes?.P20L || 0}x 20L</strong> e{' '}
                  <strong>{pedido.cliente.vasilhamesPendentes?.P45 || 0}x P45</strong> pendentes!
                </span>
              </div>
            )}
          </div>

          {/* SEÇÃO 1: PRODUTOS ENTREGUES NA PORTA */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
              <span className="font-black text-slate-900 dark:text-white text-xs sm:text-sm flex items-center gap-1.5">
                <Package className="w-4 h-4 text-emerald-600" />
                <span>Produtos Entregues na Porta</span>
              </span>
              {houveAjusteItens && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold text-[10px]">
                  Entrega Parcial Ajustada
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              {itensEntregues.map((it, idx) => {
                const qtdOrig = pedido.itens[idx]?.quantidade ?? it.quantidade;
                const qtdDevolvida = Math.max(0, qtdOrig - it.quantidade);
                return (
                  <div
                    key={it.id || idx}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 dark:text-white text-xs truncate">
                        {nomeItemComCodigo(it, produtosCatalogo)}{' '}
                        <span className="text-[10px] font-semibold text-slate-500">
                          ({formatarMoeda(it.precoUnitario)}/un)
                        </span>
                      </div>
                      {qtdDevolvida > 0 && (
                        <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          ↩️ {qtdDevolvida} un voltará cheia para o estoque da base
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => alterarQuantidadeItemEntregue(idx, it.quantidade - 1)}
                        className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-white flex items-center justify-center font-black cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono font-black text-xs text-slate-900 dark:text-white">
                        {it.quantidade}
                      </span>
                      <button
                        type="button"
                        onClick={() => alterarQuantidadeItemEntregue(idx, it.quantidade + 1)}
                        disabled={it.quantidade >= qtdOrig}
                        className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 disabled:opacity-40 text-slate-800 dark:text-white flex items-center justify-center font-black cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SEÇÃO 2: CONTROLE & RECOLHIMENTO DE CASCOS */}
          <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-slate-800/80 border border-blue-200 dark:border-blue-900/60 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-blue-200 dark:border-blue-900/40">
              <div className="flex items-center gap-1.5">
                <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-black text-slate-900 dark:text-white text-xs sm:text-sm">
                  Controle & Recolhimento de Cascos
                </span>
              </div>

              {totalCascosEsperados > 0 && (
                <button
                  type="button"
                  onClick={recolherTodosCascos100}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] shadow-xs cursor-pointer transition-all active:scale-95"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>100% Recolhido</span>
                </button>
              )}
            </div>

            {cascosLista.length === 0 ? (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-bold">Sem Cascos Retornáveis</div>
                  <div className="text-[11px] opacity-90">
                    Este pedido não contém produtos com vasilhames retornáveis para recolhimento.
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {cascosLista.map((casco, idx) => {
                  const isGas = casco.tipoVasilhame === 'P13' || casco.tipoVasilhame === 'P45';
                  const isAgua = casco.tipoVasilhame === 'P20L';
                  const valorUnitCasco = calcularValorUnitarioCasco(casco, produtosCatalogo);

                  return (
                    <div
                      key={casco.id || idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              isGas
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                                : isAgua
                                ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                                : 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300'
                            }`}
                          >
                            {isGas ? (
                              <Flame className="w-4 h-4" />
                            ) : isAgua ? (
                              <Droplet className="w-4 h-4" />
                            ) : (
                              <Package className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="font-black text-slate-900 dark:text-white text-xs">
                              {casco.nomeCasco}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Produto: {nomeItemComCodigo(casco, produtosCatalogo)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-extrabold text-[10px]">
                            Esperado: {casco.quantidadeEsperada} un
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60">
                        <span className="font-bold text-slate-700 dark:text-slate-300 text-xs">
                          Cascos Recolhidos do Cliente:
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => alterarQtdRecolhida(idx, casco.quantidadeRecolhida - 1)}
                            className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 font-black text-sm flex items-center justify-center text-slate-800 dark:text-slate-200 transition-colors"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={casco.quantidadeRecolhida}
                            onChange={(e) =>
                              alterarQtdRecolhida(idx, parseInt(e.target.value, 10) || 0)
                            }
                            className="w-12 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-center font-black text-slate-900 dark:text-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => alterarQtdRecolhida(idx, casco.quantidadeRecolhida + 1)}
                            className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 font-black text-sm flex items-center justify-center text-slate-800 dark:text-slate-200 transition-colors"
                          >
                            +
                          </button>

                          <button
                            type="button"
                            onClick={() => alterarQtdRecolhida(idx, casco.quantidadeEsperada)}
                            className="px-2 py-1 rounded bg-blue-100 hover:bg-blue-200 text-blue-800 dark:bg-blue-950 dark:text-blue-300 font-bold text-[10px] transition-colors"
                          >
                            Todos ({casco.quantidadeEsperada})
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px]">
                        {casco.quantidadeRecolhida >= casco.quantidadeEsperada ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-extrabold flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            100% dos cascos recolhidos ({casco.quantidadeRecolhida} de{' '}
                            {casco.quantidadeEsperada})
                          </span>
                        ) : (
                          <span className="text-amber-800 dark:text-amber-300 font-extrabold flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            Falta recolher {casco.quantidadePendente} casco(s)!
                          </span>
                        )}
                      </div>

                      {casco.quantidadePendente > 0 && (
                        <div className="p-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/80 space-y-2">
                          <div className="font-bold text-amber-900 dark:text-amber-200 text-[11px] flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            <span>Ação para os {casco.quantidadePendente} casco(s) faltante(s):</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleCobrarCascoNoAto(idx, false)}
                              className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                                !casco.valorCascoCobrado
                                  ? 'bg-amber-100 dark:bg-amber-900/60 border-amber-500 text-amber-950 dark:text-amber-100 font-bold shadow-2xs'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <div className="font-extrabold text-[11px]">📋 Gerar Vale-Casco</div>
                              <div className="text-[10px] opacity-80">
                                Débito na ficha do cliente para recolher depois
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleCobrarCascoNoAto(idx, true)}
                              className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                                (casco.valorCascoCobrado || 0) > 0
                                  ? 'bg-emerald-100 dark:bg-emerald-950 border-emerald-500 text-emerald-950 dark:text-emerald-100 font-bold shadow-2xs'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <div className="font-extrabold text-[11px]">
                                💰 Cobrar Casco (+{' '}
                                {formatarMoeda(valorUnitCasco * casco.quantidadePendente)})
                              </div>
                              <div className="text-[10px] opacity-80">
                                Diferença real ({formatarMoeda(valorUnitCasco)}/un) somada ao total
                              </div>
                            </button>
                          </div>

                          {!casco.valorCascoCobrado && (
                            <div className="space-y-1 pt-1 border-t border-amber-200 dark:border-amber-900/40">
                              <label className="text-[10px] font-bold text-amber-900 dark:text-amber-200">
                                Motivo do não recolhimento:
                              </label>
                              <select
                                value={casco.motivoPendente || 'Cliente devolverá na base'}
                                onChange={(e) => alterarMotivoPendente(idx, e.target.value)}
                                className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-amber-300 dark:border-amber-700 font-bold text-slate-800 dark:text-slate-200 text-xs"
                              >
                                <option value="Cliente devolverá na base">
                                  Cliente prometeu levar o casco na base
                                </option>
                                <option value="Não tinha casco no momento (recolher na próxima rota)">
                                  Não tinha casco no momento (recolher na próxima entrega)
                                </option>
                                <option value="Emprestado / Comprovante emitido">
                                  Emprestado / Comprovante emitido
                                </option>
                                <option value="Casco danificado recusado pelo entregador">
                                  Casco do cliente furado/danificado (recusado pelo entregador)
                                </option>
                              </select>
                            </div>
                          )}
                        </div>
                      )}

                      {casco.quantidadeRecolhida > 0 && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 dark:text-slate-400">
                            <span>Estado do Casco Recolhido:</span>
                            <span>Marca / Bandeira:</span>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(
                              [
                                [
                                  'PERFEITO',
                                  '🟢 Perfeito',
                                  'bg-emerald-50 text-emerald-800 border-emerald-300',
                                ],
                                [
                                  'OUTRA_MARCA',
                                  '🟡 Outra Marca (Troca)',
                                  'bg-amber-50 text-amber-800 border-amber-300',
                                ],
                                [
                                  'AVARIADO',
                                  '🔴 Avariado / Amassado',
                                  'bg-rose-50 text-rose-800 border-rose-300',
                                ],
                                [
                                  'VENCIDO',
                                  '⏰ Vencido (+3 anos)',
                                  'bg-purple-50 text-purple-800 border-purple-300',
                                ],
                              ] as const
                            ).map(([est, label, classes]) => (
                              <button
                                key={est}
                                type="button"
                                onClick={() => alterarEstadoCasco(idx, est)}
                                className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-all ${
                                  casco.estadoCasco === est
                                    ? 'ring-2 ring-blue-500 font-black shadow-xs ' + classes
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          {casco.estadoCasco === 'OUTRA_MARCA' && isGas && (
                            <div className="flex items-center gap-1 flex-wrap pt-1">
                              <span className="text-[10px] text-slate-500 font-bold">
                                Marca recebida:
                              </span>
                              {MARCAS_GLP_POPULARES.map((marca) => (
                                <button
                                  key={marca}
                                  type="button"
                                  onClick={() => alterarMarcaCasco(idx, marca)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                                    casco.marcaCasco === marca
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {marca}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SEÇÃO 3: PAGAMENTO & COBRANÇA + PIX */}
          <div className="space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-emerald-600" />
                <span>Forma de Pagamento Recebida:</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  const novoModo = !modoMultiploBaixa;
                  setModoMultiploBaixa(novoModo);
                  if (novoModo && pagamentosBaixa.length === 0) {
                    setPagamentosBaixa([
                      { id: 'pg_bx_1', forma: formaPagtoRealizada, valor: totalFinalPedido },
                    ]);
                  }
                }}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                  modoMultiploBaixa
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:bg-slate-100'
                }`}
              >
                <Split className="w-3 h-3" />
                <span>{modoMultiploBaixa ? '✓ Múltiplas Formas' : '+ Dividir / Alterar'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold">
              <span className="text-slate-700 dark:text-slate-300">Total Final a Cobrar:</span>
              <div className="text-right">
                <span className="font-black text-emerald-600 dark:text-emerald-400 text-base font-mono">
                  {formatarMoeda(totalFinalPedido)}
                </span>
                {valorTotalCascosCobrados > 0 && (
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block font-bold">
                    (Inclui {formatarMoeda(valorTotalCascosCobrados)} de cascos comprados no ato)
                  </span>
                )}
              </div>
            </div>

            {!modoMultiploBaixa ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                  {(
                    [
                      ['DINHEIRO', 'Dinheiro'],
                      ['PIX', 'Pix'],
                      ['CARTAO_DEBITO', 'Débito'],
                      ['CARTAO_CREDITO', 'Crédito'],
                      ['A_PRAZO_FIADO', 'Fiado'],
                      ['VALE_PRE_PAGO', 'Vale-Gás'],
                    ] as const
                  ).map(([tipo, label]) => (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => {
                        setFormaPagtoRealizada(tipo);
                        setValorRecebido(totalFinalPedido);
                        setPagamentosBaixa([
                          { id: 'pg_bx_1', forma: tipo, valor: totalFinalPedido },
                        ]);
                      }}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        formaPagtoRealizada === tipo
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {formaPagtoRealizada === 'DINHEIRO' && (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-900 dark:text-amber-200">
                        Valor Recebido em Dinheiro:
                      </span>
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-amber-800 dark:text-amber-300">R$</span>
                        <input
                          type="number"
                          value={valorRecebido || ''}
                          onChange={(e) => setValorRecebido(Number(e.target.value))}
                          className="w-24 px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-amber-300 dark:border-amber-700 font-black text-right text-slate-900 dark:text-white text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between font-bold text-amber-900 dark:text-amber-200 pt-1 border-t border-amber-200 dark:border-amber-800/40">
                      <span>Troco a Devolver:</span>
                      <span className="text-sm font-black text-amber-800 dark:text-amber-300 font-mono">
                        {formatarMoeda(Math.max(0, valorRecebido - totalFinalPedido))}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-purple-900 dark:text-purple-200">
                  <span>Valores Recebidos por Forma:</span>
                  <span className="font-mono">Total: {formatarMoeda(totalFinalPedido)}</span>
                </div>

                <div className="space-y-1.5">
                  {pagamentosBaixa.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-purple-200 dark:border-purple-800/50 shadow-2xs space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <select
                          value={item.forma}
                          onChange={(e) =>
                            handleAlterarPagamentoBaixa(
                              idx,
                              'forma',
                              e.target.value as FormaPagamento
                            )
                          }
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 text-xs font-bold bg-slate-50 dark:bg-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500 shrink-0"
                        >
                          <option value="DINHEIRO">Dinheiro</option>
                          <option value="PIX">Pix</option>
                          <option value="CARTAO_DEBITO">Débito</option>
                          <option value="CARTAO_CREDITO">Crédito</option>
                          <option value="A_PRAZO_FIADO">Fiado</option>
                          <option value="VALE_PRE_PAGO">Vale Pré-Pago</option>
                        </select>

                        <div className="relative flex-1">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-[10px]">
                            R$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.valor || ''}
                            onChange={(e) =>
                              handleAlterarPagamentoBaixa(
                                idx,
                                'valor',
                                parseFloat(e.target.value) || 0
                              )
                            }
                            placeholder="0,00"
                            className="w-full pl-7 pr-2 py-1 rounded border border-slate-300 dark:border-slate-600 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handlePreencherRestanteBaixa(idx)}
                          className="px-2 py-1 rounded bg-purple-100 dark:bg-purple-900/60 hover:bg-purple-200 text-purple-900 dark:text-purple-200 text-[10px] font-bold border border-purple-300 dark:border-purple-700 shrink-0 transition-colors"
                        >
                          Restante
                        </button>

                        {pagamentosBaixa.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoverPagamentoBaixa(idx)}
                            className="text-slate-400 hover:text-rose-600 p-1 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {item.forma === 'DINHEIRO' && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-700 text-[10px]">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">
                            Nota recebida (Troco):
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="font-bold text-slate-500">R$</span>
                            <input
                              type="number"
                              value={item.trocoPara || ''}
                              onChange={(e) =>
                                handleAlterarPagamentoBaixa(
                                  idx,
                                  'trocoPara',
                                  e.target.value ? Number(e.target.value) : undefined
                                )
                              }
                              placeholder="0,00"
                              className="w-16 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 text-[10px] font-bold bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => handleAddPagamentoBaixa('PIX')}
                    className="flex items-center gap-1 text-[10px] font-bold text-purple-700 dark:text-purple-300 hover:text-purple-900"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Adicionar outra forma</span>
                  </button>

                  {(() => {
                    const soma = pagamentosBaixa.reduce(
                      (acc, p) => acc + (Number(p.valor) || 0),
                      0
                    );
                    const dif = totalFinalPedido - soma;
                    return (
                      <div className="text-[10px] font-bold font-mono">
                        {Math.abs(dif) < 0.01 ? (
                          <span className="text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            100% Cobrado ({formatarMoeda(soma)})
                          </span>
                        ) : dif > 0 ? (
                          <span className="text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded">
                            Falta {formatarMoeda(dif)}
                          </span>
                        ) : (
                          <span className="text-rose-700 bg-rose-100 px-2 py-0.5 rounded">
                            Excesso {formatarMoeda(Math.abs(dif))}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Painel PIX Copia e Cola quando pagamento inclui PIX */}
            {envolvePix && (
              <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black text-teal-900 dark:text-teal-200 text-[11px] flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-teal-600" />
                    <span>PIX Copia e Cola</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {pixStatus && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                          pixStatus === 'PAGO'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {pixStatus}
                      </span>
                    )}
                    {!isOffline && (
                      <button
                        type="button"
                        disabled={gerandoPix}
                        onClick={handleGerarPix}
                        className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-700 text-white font-bold text-[10px] cursor-pointer disabled:opacity-50"
                      >
                        {gerandoPix ? 'Gerando...' : pixCopiaCola ? 'Atualizar PIX' : 'Gerar PIX'}
                      </button>
                    )}
                  </div>
                </div>

                {pixCopiaCola ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={pixCopiaCola}
                      className="flex-1 px-2 py-1 rounded bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 font-mono text-[10px] text-slate-700 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={handleCopiarPix}
                      className="px-2.5 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {pixCopiado ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{pixCopiado ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-[10px] text-teal-800 dark:text-teal-300">
                    Clique em <strong>Gerar PIX</strong> para emitir o código Copia e Cola para o cliente pagar na porta.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* SEÇÃO 4: PROVA DE ENTREGA (POD - ASSINATURA / FOTO) */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPodAberto(!podAberto)}
                className="font-black text-slate-900 dark:text-white text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5 text-indigo-600" />
                <span>Prova de Entrega (POD — Assinatura / Foto Opcional)</span>
              </button>
              <button
                type="button"
                onClick={() => setPodAberto(!podAberto)}
                className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {podAberto ? 'Ocultar' : 'Adicionar POD'}
              </button>
            </div>

            {podAberto && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 block mb-0.5">
                      Nome de quem recebeu
                    </label>
                    <input
                      type="text"
                      value={recebedorNome}
                      onChange={(e) => setRecebedorNome(e.target.value)}
                      placeholder="Ex: Maria (Portaria)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 block mb-0.5">
                      Documento / Vínculo (Opcional)
                    </label>
                    <input
                      type="text"
                      value={recebedorDocumento}
                      onChange={(e) => setRecebedorDocumento(e.target.value)}
                      placeholder="Ex: Porteiro / RG final 42"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                    />
                  </div>
                </div>

                {/* Canvas de Assinatura Digital */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 dark:text-slate-400">
                    <span>Assinatura Digital (dedo ou mouse):</span>
                    {assinaturaBase64 && (
                      <button
                        type="button"
                        onClick={limparAssinatura}
                        className="text-rose-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>Limpar</span>
                      </button>
                    )}
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={460}
                    height={120}
                    onPointerDown={iniciarAssinatura}
                    onPointerMove={moverAssinatura}
                    onPointerUp={finalizarAssinatura}
                    onPointerCancel={finalizarAssinatura}
                    className="w-full h-24 rounded-lg border border-dashed border-slate-400 bg-white touch-none cursor-crosshair"
                  />
                </div>

                {/* Upload / Câmera de Foto Comprimida */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <input
                    ref={fotoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleSelecionarFotoPod}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fotoInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{fotoBase64 ? 'Trocar Foto Comprovante' : 'Anexar Foto da Entrega'}</span>
                  </button>

                  {fotoBase64 && (
                    <div className="flex items-center gap-2">
                      <img
                        src={fotoBase64}
                        alt="Comprovante"
                        className="w-10 h-10 object-cover rounded-lg border border-slate-300"
                      />
                      <button
                        type="button"
                        onClick={() => setFotoBase64('')}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Remover foto
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Observação da Entrega + Cravar GPS Rural */}
          <div className="space-y-2">
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Observação da Baixa (Opcional):
              </label>
              <input
                type="text"
                placeholder="Ex: Entregue na portaria, deixado com dona Maria..."
                value={obsEntrega}
                onChange={(e) => setObsEntrega(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
              />
            </div>

            {coordsGpsAtual && (
              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] font-bold text-blue-900 dark:text-blue-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={atualizarGpsCliente}
                  onChange={(e) => setAtualizarGpsCliente(e.target.checked)}
                  className="rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                />
                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>
                  Cravar/atualizar GPS do cliente com minha posição atual de satélite (
                  {coordsGpsAtual.lat.toFixed(5)}, {coordsGpsAtual.lng.toFixed(5)})
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between shrink-0 gap-2 flex-wrap">
          <div className="space-y-0.5">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
              {totalCascosEsperados > 0 ? (
                <span>
                  📦 <strong>{totalCascosRecolhidos}</strong> de {totalCascosEsperados} cascos recolhidos
                  {totalCascosPendentes > 0 && (
                    <span className="text-amber-600 font-extrabold ml-1">
                      ({totalCascosPendentes} Vale-Casco)
                    </span>
                  )}
                </span>
              ) : (
                <span>✓ Sem vasilhames retornáveis</span>
              )}
            </div>
            <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono">
              Total: {formatarMoeda(totalFinalPedido)}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enviarWhatsApp}
                onChange={(e) => setEnviarWhatsApp(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5 cursor-pointer"
              />
              <span className="flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>Avisar no WhatsApp</span>
              </span>
            </label>

            <button
              type="button"
              onClick={onClose}
              disabled={salvando}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 font-bold text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmitBaixa}
              disabled={salvando}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{salvando ? 'Salvando...' : 'CONFIRMAR BAIXA'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
