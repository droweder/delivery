import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  Truck,
  XCircle,
  Copy,
  Check,
  QrCode,
  Flag,
} from 'lucide-react';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';

interface RastreioPublicoResponse {
  codigo: string;
  status: string;
  etapaRota?: string;
  ordemRota?: number | null;
  previsaoMinutos?: number | null;
  tipoEntrega?: string;
  dataHoraEntregaAgendada?: string | null;
  criadoEm: string;
  despachadoEm?: string | null;
  aceitoEntregadorEm?: string | null;
  chegadaClienteEm?: string | null;
  entregueEm?: string | null;
  concluidoEm?: string | null;
  clienteNome: string;
  enderecoMascarado: string;
  itens: Array<{ nomeProduto: string; quantidade: number; tipoVenda: string }>;
  total: number;
  formaPagamentoPrevista: string;
  pixStatus?: string | null;
  pixCopiaCola?: string | null;
  entregador?: {
    nome: string;
    veiculo: string;
    posicao: {
      lat: number;
      lng: number;
      ultimaAtualizacaoGps: string | null;
    } | null;
  } | null;
  destinoCoords?: { lat: number; lng: number } | null;
  empresa: {
    nomeFantasia: string;
    cidade: string;
    estado: string;
    telefone: string;
  };
}

interface Props {
  token?: string;
}

const courierIcon = L.divIcon({
  className: 'public-courier-pin',
  html: `
    <div style="background:#0284c7;color:#fff;width:36px;height:36px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;box-shadow:0 4px 10px rgba(0,0,0,0.35);font-size:18px;">
      🛵
    </div>
  `,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

const destinoIcon = L.divIcon({
  className: 'public-dest-pin',
  html: `
    <div style="background:#10b981;color:#fff;width:32px;height:32px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;box-shadow:0 4px 10px rgba(0,0,0,0.3);font-size:16px;">
      📍
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

function AjustarMapa({ pontos }: { pontos: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (pontos.length > 1) {
      map.fitBounds(L.latLngBounds(pontos), { padding: [40, 40] });
    } else if (pontos.length === 1) {
      map.setView(pontos[0], 15);
    }
  }, [pontos, map]);
  return null;
}

function extrairTokenDaUrl(tokenProp?: string): string {
  if (tokenProp) return tokenProp;
  if (typeof window === 'undefined') return '';
  const match = window.location.pathname.match(/\/rastreio\/([^/?#]+)/i);
  if (match && match[1]) return decodeURIComponent(match[1]);
  const query = new URLSearchParams(window.location.search).get('rastreio');
  return query || '';
}

export const RastreioPublicoPedido: React.FC<Props> = ({ token: tokenProp }) => {
  const token = extrairTokenDaUrl(tokenProp);
  const [dados, setDados] = useState<RastreioPublicoResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string>('');
  const [pixCopiado, setPixCopiado] = useState(false);

  const buscarRastreio = async (silencioso = false) => {
    if (!token) {
      setErro('Token de rastreamento inválido.');
      setCarregando(false);
      return;
    }
    if (!silencioso) setCarregando(true);
    try {
      const res = await fetch(`/api/public/rastreio/${encodeURIComponent(token)}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Pedido não encontrado.');
      }
      setDados(json);
      setErro(null);
      setUltimaAtualizacao(new Date().toLocaleTimeString('pt-BR'));
    } catch (err: any) {
      setErro(err.message || 'Erro ao consultar rastreamento');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void buscarRastreio(false);
    const timer = setInterval(() => {
      void buscarRastreio(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [token]);

  const copiarPix = async () => {
    if (!dados?.pixCopiaCola) return;
    try {
      await navigator.clipboard.writeText(dados.pixCopiaCola);
      setPixCopiado(true);
      setTimeout(() => setPixCopiado(false), 2500);
    } catch {
      // Silencioso
    }
  };

  if (carregando && !dados) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="text-center space-y-2">
          <RefreshCw className="w-8 h-8 animate-spin text-sky-400 mx-auto" />
          <p className="text-sm font-bold">Carregando rastreio do pedido...</p>
        </div>
      </div>
    );
  }

  if (erro || !dados) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <XCircle className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-lg font-black">Rastreamento Indisponível</h1>
          <p className="text-xs text-slate-400">{erro || 'Link inválido ou expirado.'}</p>
        </div>
      </div>
    );
  }

  const cancelado = dados.status === 'CANCELADO';
  const entregue = dados.status === 'ENTREGUE' || dados.status === 'CONCLUIDO';
  const emRota = dados.status === 'EM_ROTA';
  const noCliente = emRota && dados.etapaRota === 'NO_CLIENTE';

  const etapaIdx = cancelado ? -1 : entregue ? 4 : noCliente ? 3 : emRota ? 2 : 1;

  const pontosMapa: [number, number][] = [];
  if (dados.entregador?.posicao) {
    pontosMapa.push([dados.entregador.posicao.lat, dados.entregador.posicao.lng]);
  }
  if (dados.destinoCoords) {
    pontosMapa.push([dados.destinoCoords.lat, dados.destinoCoords.lng]);
  }

  const foneEmpresaLimpo = (dados.empresa.telefone || '').replace(/\D/g, '');
  const foneEmpresaWhats =
    foneEmpresaLimpo.length <= 11 && foneEmpresaLimpo.length > 0
      ? `55${foneEmpresaLimpo}`
      : foneEmpresaLimpo;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-4 px-3 sm:px-4">
      <div className="max-w-lg mx-auto space-y-4">
        {/* Header da Loja */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
              Rastreio ao Vivo
            </span>
            <h1 className="text-base font-black text-white">{dados.empresa.nomeFantasia}</h1>
            <p className="text-[11px] text-slate-400">
              Pedido <strong className="text-white">{dados.codigo}</strong> • {dados.clienteNome}
            </p>
          </div>
          <button
            type="button"
            onClick={() => buscarRastreio(true)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 cursor-pointer"
            title="Atualizar agora"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {/* Status Principal / Timeline Visual */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          {cancelado ? (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200 flex items-center gap-2 text-xs font-bold">
              <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span>Este pedido foi cancelado. Entre em contato com a loja para mais detalhes.</span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white">Progresso da Entrega</span>
                {dados.previsaoMinutos && !entregue && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[10px] font-bold flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Previsão ~{dados.previsaoMinutos} min
                  </span>
                )}
              </div>

              <div className="space-y-2.5 text-xs">
                {[
                  {
                    step: 1,
                    titulo: 'Pedido Recebido',
                    sub: formatarDataHora(dados.criadoEm),
                    icon: Package,
                  },
                  {
                    step: 2,
                    titulo: dados.ordemRota
                      ? `Saiu para Entrega (Parada #${dados.ordemRota})`
                      : 'Saiu para Entrega',
                    sub: dados.despachadoEm
                      ? formatarDataHora(dados.despachadoEm)
                      : 'Aguardando despacho',
                    icon: Truck,
                  },
                  {
                    step: 3,
                    titulo: 'Entregador Chegou ao Local',
                    sub: dados.chegadaClienteEm
                      ? formatarDataHora(dados.chegadaClienteEm)
                      : 'A caminho do endereço',
                    icon: Flag,
                  },
                  {
                    step: 4,
                    titulo: 'Pedido Entregue',
                    sub:
                      dados.entregueEm || dados.concluidoEm
                        ? formatarDataHora(dados.entregueEm || dados.concluidoEm || undefined)
                        : 'Aguardando conclusão',
                    icon: CheckCircle2,
                  },
                ].map((item) => {
                  const concluido = etapaIdx >= item.step;
                  const atual = etapaIdx === item.step;
                  const Icon = item.icon;
                  return (
                    <div key={item.step} className="flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                          concluido
                            ? atual
                              ? 'bg-sky-600 border-sky-400 text-white animate-pulse'
                              : 'bg-emerald-600 border-emerald-400 text-white'
                            : 'bg-slate-800 border-slate-700 text-slate-500'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-bold ${
                            concluido ? 'text-white' : 'text-slate-500'
                          }`}
                        >
                          {item.titulo}
                        </div>
                        <div className="text-[10px] text-slate-400">{item.sub}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Mapa Leaflet ao vivo quando EM_ROTA e houver coordenadas */}
        {emRota && pontosMapa.length > 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Navigation className="w-4 h-4 text-sky-400" />
                <span>Localização do Entregador ({dados.entregador?.nome || 'Em rota'})</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-bold">● Ao vivo (10s)</span>
            </div>
            <div className="h-64 w-full">
              <MapContainer
                center={pontosMapa[0]}
                zoom={15}
                className="w-full h-full z-0"
                scrollWheelZoom={false}
              >
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <AjustarMapa pontos={pontosMapa} />
                {dados.entregador?.posicao && (
                  <Marker
                    position={[dados.entregador.posicao.lat, dados.entregador.posicao.lng]}
                    icon={courierIcon}
                  >
                    <Popup>
                      <strong>{dados.entregador.nome}</strong>
                      <br />
                      {dados.entregador.veiculo}
                    </Popup>
                  </Marker>
                )}
                {dados.destinoCoords && (
                  <Marker
                    position={[dados.destinoCoords.lat, dados.destinoCoords.lng]}
                    icon={destinoIcon}
                  >
                    <Popup>Região de entrega</Popup>
                  </Marker>
                )}
                {pontosMapa.length >= 2 && (
                  <Polyline
                    positions={pontosMapa}
                    pathOptions={{ color: '#38bdf8', weight: 4, dashArray: '6 8' }}
                  />
                )}
              </MapContainer>
            </div>
          </div>
        )}

        {/* PIX Copia e Cola pendente (se houver) */}
        {dados.pixCopiaCola && dados.pixStatus === 'PENDENTE' && !cancelado && (
          <div className="bg-teal-950/50 border border-teal-700/60 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-teal-300 text-xs font-black">
              <QrCode className="w-4 h-4" />
              <span>PIX Copia e Cola para Pagamento</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={dados.pixCopiaCola}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-teal-800 text-[11px] font-mono text-teal-100"
              />
              <button
                type="button"
                onClick={copiarPix}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {pixCopiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{pixCopiado ? 'Copiado!' : 'Copiar'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Resumo do Pedido & Endereço Mascarado */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex items-start gap-2 text-slate-300">
            <MapPin className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">
                Destino da Entrega
              </span>
              <span className="font-semibold text-white">{dados.enderecoMascarado}</span>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-2.5 space-y-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">
              Itens do Pedido
            </span>
            {dados.itens.map((it, idx) => (
              <div key={idx} className="flex items-center justify-between text-slate-200">
                <span>
                  <strong>{it.quantidade}x</strong> {it.nomeProduto}
                </span>
                <span className="text-[10px] text-slate-400">
                  {it.tipoVenda === 'RECARGA' ? 'Troca de Casco' : 'Completo'}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800 font-black text-sm text-emerald-400">
              <span>Total ({dados.formaPagamentoPrevista})</span>
              <span className="font-mono">{formatarMoeda(dados.total)}</span>
            </div>
          </div>
        </div>

        {/* Contato Loja & Atualização */}
        <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
          <span>Atualizado às {ultimaAtualizacao || '--:--'}</span>
          {foneEmpresaWhats && (
            <a
              href={`https://wa.me/${foneEmpresaWhats}?text=${encodeURIComponent(
                `Olá! Gostaria de falar sobre o pedido ${dados.codigo}.`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Falar com a Loja</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};

export default RastreioPublicoPedido;
