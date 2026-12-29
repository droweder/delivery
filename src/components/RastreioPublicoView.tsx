import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  MessageCircle,
  PackageCheck,
  QrCode,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { formatarDataHora, formatarMoeda } from '../lib/thermalPrinter';
import { abrirWhatsApp } from '../utils/whatsapp';

interface DadosRastreioPublico {
  codigo: string;
  status: string;
  etapaRota?: string;
  clientePrimeiroNome: string;
  bairroNome?: string;
  entregadorNome?: string;
  previsaoMinutos?: number;
  criadoEm: string;
  despachadoEm?: string;
  aceitoEntregadorEm?: string;
  chegadaClienteEm?: string;
  entregueEm?: string;
  concluidoEm?: string;
  pixStatus?: string;
  pixCopiaCola?: string;
  total?: number;
  itens: Array<{ nomeProduto: string; quantidade: number; tipoVenda: string }>;
  empresa: {
    nomeFantasia: string;
    telefone?: string;
  };
}

interface Props {
  token: string;
}

export const RastreioPublicoView: React.FC<Props> = ({ token }) => {
  const [dados, setDados] = useState<DadosRastreioPublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [qrUrl, setQrUrl] = useState('');
  const [copiado, setCopiado] = useState(false);

  const carregar = async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      const res = await fetch(`/api/public/rastreio/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Pedido não localizado.');
      setDados(data);
      setErro(null);
    } catch (err: any) {
      setErro(err.message || 'Erro ao carregar rastreio.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregar();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        carregar(true);
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [token]);

  useEffect(() => {
    let ativo = true;
    if (!dados?.pixCopiaCola || dados.pixStatus === 'PAGO') {
      setQrUrl('');
      return;
    }
    QRCode.toDataURL(dados.pixCopiaCola, { width: 200, margin: 1 })
      .then((u) => {
        if (ativo) setQrUrl(u);
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [dados?.pixCopiaCola, dados?.pixStatus]);

  const etapaAtualIndex = (() => {
    if (!dados) return 0;
    if (dados.status === 'ENTREGUE' || dados.status === 'CONCLUIDO') return 3;
    if (dados.status === 'EM_ROTA') {
      return dados.etapaRota === 'NO_LOCAL' ? 2 : 1;
    }
    return 0;
  })();

  const etapas = [
    { titulo: 'Pedido Recebido', sub: dados?.criadoEm ? formatarDataHora(dados.criadoEm) : '', icon: PackageCheck },
    { titulo: 'Saiu para Entrega', sub: dados?.despachadoEm ? formatarDataHora(dados.despachadoEm) : 'Aguardando rota', icon: Truck },
    { titulo: 'Entregador no Local', sub: dados?.chegadaClienteEm ? formatarDataHora(dados.chegadaClienteEm) : 'A caminho', icon: MapPin },
    { titulo: 'Entregue', sub: dados?.entregueEm ? formatarDataHora(dados.entregueEm) : 'Previsão em andamento', icon: CheckCircle2 },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        {carregando ? (
          <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
            <RefreshCw className="w-7 h-7 mx-auto animate-spin text-blue-400" />
            <p className="text-xs font-semibold text-slate-300">Carregando rastreio em tempo real...</p>
          </div>
        ) : erro || !dados ? (
          <div className="p-8 rounded-2xl bg-slate-900 border border-rose-900/60 text-center space-y-3">
            <XCircle className="w-8 h-8 mx-auto text-rose-400" />
            <h1 className="text-base font-black">Rastreio indisponível</h1>
            <p className="text-xs text-slate-400">{erro || 'Pedido não encontrado.'}</p>
          </div>
        ) : (
          <div className="rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
            <div className="p-5 bg-gradient-to-r from-blue-600/20 to-emerald-600/15 border-b border-slate-800 flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                  {dados.empresa.nomeFantasia}
                </span>
                <h1 className="text-lg font-black text-white mt-0.5">
                  Olá, {dados.clientePrimeiroNome}! Pedido {dados.codigo}
                </h1>
                {dados.bairroNome && (
                  <p className="text-xs text-slate-300 flex items-center gap-1 mt-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Bairro: {dados.bairroNome}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => carregar()}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title="Atualizar agora"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {dados.status === 'CANCELADO' ? (
                <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs font-bold flex items-center gap-2">
                  <XCircle className="w-5 h-5 shrink-0 text-rose-400" />
                  <span>Este pedido foi cancelado. Entre em contato com a loja se precisar de ajuda.</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {etapas.map((et, idx) => {
                    const concluida = idx <= etapaAtualIndex;
                    const Icon = et.icon;
                    return (
                      <div key={et.titulo} className="flex items-start gap-3">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                            concluida
                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                              : 'bg-slate-800 border-slate-700 text-slate-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 pt-0.5">
                          <div className={`text-xs font-black ${concluida ? 'text-white' : 'text-slate-500'}`}>
                            {et.titulo}
                          </div>
                          <div className="text-[11px] text-slate-400">{et.sub}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {(dados.entregadorNome || dados.previsaoMinutos) && (
                <div className="p-3 rounded-2xl bg-slate-800/70 border border-slate-700/80 text-xs space-y-1">
                  {dados.entregadorNome && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Entregador:</span>
                      <strong className="text-white">{dados.entregadorNome}</strong>
                    </div>
                  )}
                  {dados.previsaoMinutos && dados.status !== 'ENTREGUE' && dados.status !== 'CONCLUIDO' && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Previsão estimada:
                      </span>
                      <strong className="text-amber-300">~{dados.previsaoMinutos} min</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase text-slate-400">Itens do Pedido</span>
                <div className="space-y-1">
                  {dados.itens.map((it, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/50 text-xs"
                    >
                      <span className="font-semibold text-slate-200">
                        {it.quantidade}x {it.nomeProduto}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {it.tipoVenda === 'COMPLETO' ? 'Casco Novo' : 'Recarga'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {dados.pixCopiaCola && dados.pixStatus !== 'PAGO' && (
                <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-800/60 space-y-2.5 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-black text-emerald-300">
                    <QrCode className="w-4 h-4" />
                    <span>Pague com PIX {dados.total ? `(${formatarMoeda(dados.total)})` : ''}</span>
                  </div>
                  {qrUrl && (
                    <div className="inline-block p-2 bg-white rounded-xl">
                      <img src={qrUrl} alt="QR Code PIX" className="w-36 h-36" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(dados.pixCopiaCola || '');
                        setCopiado(true);
                        window.setTimeout(() => setCopiado(false), 2000);
                      } catch {}
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiado ? 'PIX Copiado!' : 'Copiar PIX Copia e Cola'}</span>
                  </button>
                </div>
              )}

              {dados.empresa.telefone && (
                <button
                  type="button"
                  onClick={() =>
                    abrirWhatsApp(
                      dados.empresa.telefone || '',
                      `Olá! Gostaria de falar sobre o pedido ${dados.codigo}.`
                    )
                  }
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Falar com {dados.empresa.nomeFantasia} no WhatsApp</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
