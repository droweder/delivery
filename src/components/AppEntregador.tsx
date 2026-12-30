import React, { useState, useEffect, useRef } from 'react';
import {
  CascoItemRecolhimento,
  ComprovanteEntrega,
  Entregador,
  FormaPagamento,
  ItemPedido,
  NotificacaoPush,
  PagamentoItem,
  Pedido,
  SyncQueueItem,
  Usuario,
} from '../types';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';
import { nomeItemComCodigo } from '../lib/produto';
import { pedidoDentroDaJanela } from '../lib/operacaoRegras';
import { ModalBaixaEntrega } from './ModalBaixaEntrega';
import {
  darBaixaOffline,
  devolverPedidoOffline,
  enfileirarGpsOffline,
  isDeviceOffline,
  obterFilaSyncOffline,
  obterPedidosEntregadorOffline,
  salvarCargaOffline,
  sincronizarFilaComServidor,
  sincronizarGpsOffline,
} from '../lib/offlineDb';
import { abrirWhatsApp, gerarMensagemChegueiNoLocal, gerarMensagemWhatsApp } from '../utils/whatsapp';
import {
  playPushChime,
  triggerPushVibration,
  requestPushPermission,
  showNativePushNotification,
  registerPushDeviceOnServer,
  getHistoricoNotificacoes,
  
  markPushNotificationAsRead,
} from '../lib/supabasePush';
import {
  Smartphone,
  Wifi,
  WifiOff,
  RefreshCw,
  Navigation,
  Phone,
  MessageSquare,
  MessageCircle,
  CheckCircle2,
  AlertTriangle,
  DollarSign,
  Layers,
  MapPin,
  Clock,
  ChevronDown,
  ShieldCheck,
  Zap,
  Bell,
  BellRing,
  Volume2,
  VolumeX,
  X,
  Radio,
  DownloadCloud,
  Check,
  RotateCcw,
  CalendarClock,
  Split,
  Plus,
  Trash2,
  Coins,
  Compass,
  QrCode,
  ArrowUp,
  ArrowDown,
  BatteryCharging,
  ThumbsUp,
  ThumbsDown,
  Flag,
  Package,
} from 'lucide-react';
import { ModalDevolverPedido } from './ModalDevolverPedido';
import { PixQrModal } from './PixQrModal';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';

function calcularTelemetriaRuralOffline(
  origem: { lat: number; lng: number } | null,
  destinoLat?: number,
  destinoLng?: number
): {
  temCoords: boolean;
  latFmt: string;
  lngFmt: string;
  distanciaTexto: string;
  direcaoCardeal: string;
} {
  const latNum = Number(destinoLat);
  const lngNum = Number(destinoLng);
  const temCoords =
    typeof destinoLat === 'number' &&
    typeof destinoLng === 'number' &&
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    (latNum !== 0 || lngNum !== 0);

  if (!temCoords) {
    return {
      temCoords: false,
      latFmt: '--',
      lngFmt: '--',
      distanciaTexto: '',
      direcaoCardeal: '',
    };
  }

  let distanciaTexto = '';
  let direcaoCardeal = '';
  if (origem && Number.isFinite(origem.lat) && Number.isFinite(origem.lng)) {
    const rad = Math.PI / 180;
    const dLat = (latNum - origem.lat) * rad;
    const dLng = (lngNum - origem.lng) * rad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(origem.lat * rad) * Math.cos(latNum * rad) * Math.sin(dLng / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distKm = 6371 * c;
    distanciaTexto = distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`;

    const y = Math.sin(dLng) * Math.cos(latNum * rad);
    const x =
      Math.cos(origem.lat * rad) * Math.sin(latNum * rad) -
      Math.sin(origem.lat * rad) * Math.cos(latNum * rad) * Math.cos(dLng);
    const brng = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    const pontos = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
    direcaoCardeal = pontos[Math.round(brng / 45) % 8];
  }

  return {
    temCoords: true,
    latFmt: latNum.toFixed(5),
    lngFmt: lngNum.toFixed(5),
    distanciaTexto,
    direcaoCardeal,
  };
}

interface Props {
  entregadores: Entregador[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onPedidoAtualizadoNoServidor?: () => void;
}

export const AppEntregador: React.FC<Props> = ({
  entregadores,
  usuarioLogado,
  activeTab = 'entregador',
  setActiveTab = () => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onPedidoAtualizadoNoServidor,
}) => {
  const { priorityAlert, promptDialog, toast } = useFeedback();
  const [entregadorAtualId, setEntregadorAtualId] = useState<string>(
    () => usuarioLogado?.entregadorIdVinculado || entregadores[0]?.id || ''
  );
  const [pedidoDestacadoId, setPedidoDestacadoId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('pedido');
    } catch {
      return null;
    }
  });
  const [bateriaDispositivo, setBateriaDispositivo] = useState<number | null>(null);
  const bateriaDispositivoRef = useRef<number | null>(null);
  const [processandoEtapaId, setProcessandoEtapaId] = useState<string | null>(null);

  useEffect(() => {
    if (usuarioLogado?.entregadorIdVinculado) {
      setEntregadorAtualId(usuarioLogado.entregadorIdVinculado);
    } else if ((!entregadorAtualId || !entregadores.some((e) => e.id === entregadorAtualId)) && entregadores.length > 0) {
      setEntregadorAtualId(entregadores[0].id);
    }
  }, [usuarioLogado?.entregadorIdVinculado, entregadores, entregadorAtualId]);
  const [pedidosLocais, setPedidosLocais] = useState<Pedido[]>([]);
  const [filaSync, setFilaSync] = useState<SyncQueueItem[]>([]);
  const [carregandoCarga, setCarregandoCarga] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [isOffline, setIsOffline] = useState(isDeviceOffline());
  const [modoMolduraCelular, setModoMolduraCelular] = useState(true);
  const [navegadorPreferido, setNavegadorPreferido] = useState<'maps' | 'waze'>(() => {
    try {
      return localStorage.getItem('entregador-navegador') === 'waze' ? 'waze' : 'maps';
    } catch {
      return 'maps';
    }
  });
  const [notificacao, setNotificacao] = useState<{ tipo: 'sucesso' | 'info' | 'erro'; texto: string } | null>(null);

  // Push Notifications State
  const [pushPermissao, setPushPermissao] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );
  const [historicoPush, setHistoricoPush] = useState<NotificacaoPush[]>([]);
  const [pushPopUpAtivo, setPushPopUpAtivo] = useState<NotificacaoPush | null>(null);
  const [modalPushAberto, setModalPushAberto] = useState(false);
  const [modalRomaneioAberto, setModalRomaneioAberto] = useState(false);
  const [somHabilitado, setSomHabilitado] = useState(true);

  // GPS Tracking State
  const [gpsAtivo, setGpsAtivo] = useState(true);
  const [gpsStatus, setGpsStatus] = useState<'ATIVO' | 'BUSCANDO' | 'NEGADO' | 'INDISPONIVEL' | 'ERRO_AUTH'>('BUSCANDO');
  const [coordsGps, setCoordsGps] = useState<{ lat: number; lng: number } | null>(null);
  const [ultimaAtualizacaoGpsStr, setUltimaAtualizacaoGpsStr] = useState<string>('');
  const coordsGpsRef = useRef<{ lat: number; lng: number; velocidade?: number; precisao?: number } | null>(null);
  const ultimoEnvioGpsRef = useRef<{ lat: number; lng: number; timestamp: number } | null>(null);
  const notifsProcessadasRef = useRef<Set<string>>(new Set());
  const pedidosLocaisRef = useRef<Pedido[]>(pedidosLocais);
  const entregadoresRef = useRef<Entregador[]>(entregadores);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const ehPerfilEntregador = Boolean(usuarioLogado?.entregadorIdVinculado || usuarioLogado?.cargo === 'ENTREGADOR');
  const usarLayoutMobileNativo = isMobileViewport || ehPerfilEntregador;

  useEffect(() => {
    pedidosLocaisRef.current = pedidosLocais;
  }, [pedidosLocais]);

  useEffect(() => {
    entregadoresRef.current = entregadores;
  }, [entregadores]);

  // Leitura real da bateria do dispositivo via Battery Status API (sem hardcode 88)
  useEffect(() => {
    let batteryManager: any = null;
    let mounted = true;
    const atualizarNivel = () => {
      if (!mounted || !batteryManager) return;
      const pct = Math.round(Number(batteryManager.level || 0) * 100);
      if (Number.isFinite(pct)) {
        bateriaDispositivoRef.current = pct;
        setBateriaDispositivo(pct);
      }
    };

    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (nav && typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bm: any) => {
          if (!mounted || !bm) return;
          batteryManager = bm;
          atualizarNivel();
          bm.addEventListener?.('levelchange', atualizarNivel);
        })
        .catch(() => {});
    }

    return () => {
      mounted = false;
      batteryManager?.removeEventListener?.('levelchange', atualizarNivel);
    };
  }, []);

  // Wake Lock API: mantém a tela ativa enquanto houver entrega EM_ROTA
  const temEntregaEmAndamento = pedidosLocais.some((p) => p.status === 'EM_ROTA');
  useEffect(() => {
    if (!temEntregaEmAndamento) return;
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (!nav || !('wakeLock' in nav) || !nav.wakeLock?.request) return;

    let wakeLockSentinel: any = null;
    let ativo = true;

    const solicitarWakeLock = async () => {
      if (!ativo || document.visibilityState !== 'visible') return;
      try {
        wakeLockSentinel = await nav.wakeLock.request('screen');
      } catch {
        // Permissão ou economia de bateria pode recusar silenciosamente
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void solicitarWakeLock();
      }
    };

    void solicitarWakeLock();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      ativo = false;
      document.removeEventListener('visibilitychange', onVisibility);
      wakeLockSentinel?.release?.().catch(() => {});
    };
  }, [temEntregaEmAndamento]);

  // Auto GPS Tracking Effect (com fila offline no IndexedDB)
  useEffect(() => {
    if (!gpsAtivo || !entregadorAtualId) return;

    const calcularDistMetros = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const rad = Math.PI / 180;
      const dLat = (lat2 - lat1) * rad;
      const dLng = (lng2 - lng1) * rad;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
      return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const enviarPosicaoGps = async (
      lat: number,
      lng: number,
      velocidade?: number,
      precisao?: number,
      forcarEnvio = false
    ) => {
      coordsGpsRef.current = { lat, lng, velocidade, precisao };
      setCoordsGps({ lat, lng });

      const ultimo = ultimoEnvioGpsRef.current;
      const agora = Date.now();
      if (!forcarEnvio && ultimo) {
        const dist = calcularDistMetros(ultimo.lat, ultimo.lng, lat, lng);
        if (dist < 15 && agora - ultimo.timestamp < 15000) {
          return;
        }
      }

      setUltimaAtualizacaoGpsStr(new Date().toLocaleTimeString());

      const pedidoAtivo = pedidosLocaisRef.current.find((p) => p.status === 'EM_ROTA');
      const entAtual = entregadoresRef.current.find((e) => e.id === entregadorAtualId);
      const bateriaReal =
        bateriaDispositivoRef.current !== null
          ? bateriaDispositivoRef.current
          : entAtual?.bateriaNivel;

      const payloadPing = {
        lat,
        lng,
        velocidadeKmh: velocidade !== undefined ? velocidade : 0,
        bateriaNivel: bateriaReal ?? 100,
        precisaoMetros: precisao ?? 10,
        pedidoIdEmAndamento: pedidoAtivo?.id,
        pedidoCodigoEmAndamento: pedidoAtivo?.codigo,
      };

      if (isDeviceOffline()) {
        await enfileirarGpsOffline(entregadorAtualId, payloadPing).catch(() => {});
        return;
      }

      try {
        const res = await fetch(`/api/entregadores/${entregadorAtualId}/localizacao`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payloadPing),
        });
        if (res.status === 401 || res.status === 403) {
          setGpsStatus('ERRO_AUTH');
          return;
        }
        if (!res.ok) {
          await enfileirarGpsOffline(entregadorAtualId, payloadPing).catch(() => {});
          return;
        }
        setGpsStatus('ATIVO');
        ultimoEnvioGpsRef.current = { lat, lng, timestamp: agora };
      } catch (e) {
        console.warn('[GPS Tracking] Offline/falha, enfileirando ping:', e);
        await enfileirarGpsOffline(entregadorAtualId, payloadPing).catch(() => {});
      }
    };

    let watchId: number | null = null;
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      setGpsStatus('BUSCANDO');
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const vel = pos.coords.speed !== null && Number.isFinite(pos.coords.speed)
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
          enviarPosicaoGps(pos.coords.latitude, pos.coords.longitude, vel, pos.coords.accuracy);
        },
        (err) => {
          console.warn('[GPS Geolocation] Não foi possível obter localização real do dispositivo:', err.message);
          if (err.code === 1) {
            setGpsStatus('NEGADO');
            setUltimaAtualizacaoGpsStr('Permissão GPS negada');
          } else {
            setGpsStatus('INDISPONIVEL');
            setUltimaAtualizacaoGpsStr('Sinal GPS indisponível');
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
      );
    } else {
      setGpsStatus('INDISPONIVEL');
      setUltimaAtualizacaoGpsStr('GPS não suportado');
    }

    const interval = setInterval(() => {
      // Heartbeat periódico (45s) apenas se houver posição real e autorização válida
      const ultimaPosicao = coordsGpsRef.current;
      if (ultimaPosicao) {
        enviarPosicaoGps(
          ultimaPosicao.lat,
          ultimaPosicao.lng,
          ultimaPosicao.velocidade,
          ultimaPosicao.precisao,
          true
        );
      }
    }, 45000);

    return () => {
      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      clearInterval(interval);
    };
  }, [gpsAtivo, entregadorAtualId]);

  // Delivery Confirmation Modal State
  const [pedidoParaBaixa, setPedidoParaBaixa] = useState<Pedido | null>(null);
  const [pedidoParaDevolucao, setPedidoParaDevolucao] = useState<Pedido | null>(null);
  const [modoMultiploBaixa, setModoMultiploBaixa] = useState(false);
  const [formaPagtoRealizada, setFormaPagtoRealizada] = useState<FormaPagamento>('DINHEIRO');
  const [pagamentosBaixa, setPagamentosBaixa] = useState<PagamentoItem[]>([]);
  const [valorRecebido, setValorRecebido] = useState<number>(0);
  const [cascosP13Recolhidos, setCascosP13Recolhidos] = useState<number>(0);
  const [cascosP13Pendentes, setCascosP13Pendentes] = useState<number>(0);
  const [cascosP20LRecolhidos, setCascosP20LRecolhidos] = useState<number>(0);
  const [cascosP20LPendentes, setCascosP20LPendentes] = useState<number>(0);
  const [obsEntrega, setObsEntrega] = useState('');

  const entregadorAtual = entregadores.find((e) => e.id === entregadorAtualId) || entregadores[0];

  // Carrega dados locais do IndexedDB
  const carregarDadosDoIndexedDB = async () => {
    try {
      const pedidos = await obterPedidosEntregadorOffline(entregadorAtualId);
      setPedidosLocais(pedidos);
      const fila = await obterFilaSyncOffline(entregadorAtualId);
      setFilaSync(fila);
    } catch (e) {
      console.error('Erro ao ler do IndexedDB:', e);
    }
  };

  // Carrega histórico de notificações push
  const carregarHistoricoPush = async () => {
    const historico = await getHistoricoNotificacoes(entregadorAtualId);
    setHistoricoPush(historico);
  };

  // Solicita permissão e registra dispositivo
  const handleAtivarPush = async () => {
    const permissao = await requestPushPermission();
    setPushPermissao(permissao);
    if (permissao === 'granted') {
      await registerPushDeviceOnServer(entregadorAtualId);
      if (somHabilitado) playPushChime('NORMAL');
      triggerPushVibration([100, 50, 100]);
      setNotificacao({
        tipo: 'sucesso',
        texto: '🔔 Notificações Push Ativadas! Seu celular receberá alertas com som e vibração a cada novo pedido despachado.',
      });
    } else {
      setNotificacao({
        tipo: 'info',
        texto: 'Permissão no navegador pendente. Os alertas sonoros e pop-ups no app continuarão funcionando normalmente.',
      });
    }
  };

  // Baixa Carga de Dados no Wi-Fi da Base
  const baixarCargaDaBase = async (silencioso = false) => {
    if (isOffline) {
      if (!silencioso) {
        setNotificacao({
          tipo: 'erro',
          texto: 'Você está Offline! Conecte-se ao Wi-Fi da base para atualizar a carga de rotas.',
        });
      }
      return;
    }

    setCarregandoCarga(true);
    try {
      const res = await fetch(`/api/entregador/${entregadorAtualId}/carga`);
      if (!res.ok) throw new Error('Falha ao obter carga do servidor');
      const data = await res.json();

      await salvarCargaOffline(entregadorAtualId, data.pedidos || []);
      setPedidosLocais(data.pedidos || []);
      const fila = await obterFilaSyncOffline(entregadorAtualId);
      setFilaSync(fila);

      if (!silencioso) {
        setNotificacao({
          tipo: 'sucesso',
          texto: `Carga baixada! ${data.pedidos?.length || 0} pedidos sincronizados no IndexedDB.`,
        });
      }
    } catch (err: any) {
      console.error(err);
      if (!silencioso) {
        setNotificacao({ tipo: 'erro', texto: 'Erro ao baixar carga: ' + err.message });
      }
    } finally {
      setCarregandoCarga(false);
    }
  };

  // Sincronizar Fila Offline com o Servidor
  const sincronizarFila = async () => {
    if (isOffline) {
      setNotificacao({
        tipo: 'info',
        texto: 'Dispositivo sem rede. A fila de baixas permanecerá segura no IndexedDB e sincronizará quando voltar o sinal.',
      });
      return;
    }

    setSincronizando(true);
    try {
      const resultado = await sincronizarFilaComServidor(entregadorAtualId);
      await sincronizarGpsOffline(entregadorAtualId).catch(() => 0);
      await carregarDadosDoIndexedDB();
      if (onPedidoAtualizadoNoServidor) onPedidoAtualizadoNoServidor();

      if (resultado.erros > 0) {
        setNotificacao({
          tipo: 'erro',
          texto: `Sincronização parcial: ${resultado.sincronizados} concluída(s), ${resultado.erros} com erro (${resultado.detalhes[resultado.detalhes.length - 1] || 'verifique os pedidos'}).`,
        });
      } else {
        setNotificacao({
          tipo: 'sucesso',
          texto: `Sincronização concluída: ${resultado.sincronizados} baixas registradas no servidor.`,
        });
      }
    } catch (err: any) {
      setNotificacao({ tipo: 'erro', texto: 'Falha na sincronização: ' + err.message });
    } finally {
      setSincronizando(false);
    }
  };

  // Disparo / Recepção de Push Notification no App (deduplicado entre SW e SSE)
  const processarNovaNotificacaoRecebida = (novaNotif: NotificacaoPush, origem: 'SSE' | 'SW' = 'SSE') => {
    const dedupKey = novaNotif.id || `${novaNotif.pedidoId || ''}:${novaNotif.titulo}`;
    if (notifsProcessadasRef.current.has(dedupKey)) {
      return;
    }
    notifsProcessadasRef.current.add(dedupKey);
    if (notifsProcessadasRef.current.size > 50) {
      const firstKey = notifsProcessadasRef.current.values().next().value;
      if (firstKey) notifsProcessadasRef.current.delete(firstKey);
    }

    if (somHabilitado) {
      playPushChime(novaNotif.prioridade);
    }
    triggerPushVibration(novaNotif.prioridade === 'URGENTE' ? [300, 100, 300, 100, 400] : [200, 100, 200]);

    // Só dispara notificação nativa do SO se veio do SSE com a aba em segundo plano
    if (origem !== 'SW' && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      showNativePushNotification(novaNotif);
    }

    // Pop-up in-app
    setPushPopUpAtivo(novaNotif);
    setTimeout(() => {
      setPushPopUpAtivo((curr) => (curr?.id === novaNotif.id ? null : curr));
    }, 8000);

    // Atualiza carga offline e histórico
    baixarCargaDaBase(true);
    carregarHistoricoPush();
  };

  // Efeitos de escuta de rede, IndexedDB e Push Event Source (SSE / Supabase)
  useEffect(() => {
    carregarDadosDoIndexedDB();
    carregarHistoricoPush();
    registerPushDeviceOnServer(entregadorAtualId);

    const handleNetwork = () => {
      const off = isDeviceOffline();
      setIsOffline(off);
      if (!off) {
        void sincronizarGpsOffline(entregadorAtualId).catch(() => 0);
        sincronizarFilaComServidor(entregadorAtualId).then(() => {
          carregarDadosDoIndexedDB();
          if (onPedidoAtualizadoNoServidor) onPedidoAtualizadoNoServidor();
        });
      }
    };

    const handleDbUpdated = () => {
      carregarDadosDoIndexedDB();
    };

    // Escuta eventos vindos do Service Worker
    const handleServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_NOTIFICATION_RECEIVED') {
        processarNovaNotificacaoRecebida(event.data.payload, 'SW');
      } else if (event.data?.type === 'TRIGGER_OFFLINE_SYNC') {
        sincronizarFila();
      } else if (event.data?.type === 'NAVIGATE_TO_PEDIDO' && event.data?.pedidoId) {
        setAbaMobile('ROTA');
        setPedidoDestacadoId(String(event.data.pedidoId));
        baixarCargaDaBase(true);
      }
    };

    // Conecta ao canal de Push SSE do servidor (Supabase Realtime Stream) com Token JWT
    const tokenAuth = localStorage.getItem('delivery_auth_token');
    const sseUrl = `/api/push/stream?entregadorId=${encodeURIComponent(entregadorAtualId)}${
      tokenAuth ? `&token=${encodeURIComponent(tokenAuth)}` : ''
    }`;
    const eventSource = new EventSource(sseUrl);
    eventSource.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.titulo && payload.corpo) {
          processarNovaNotificacaoRecebida(payload, 'SSE');
        }
      } catch (err) {
        // Ignora
      }
    };

    window.addEventListener('network-status-changed', handleNetwork);
    window.addEventListener('online', handleNetwork);
    window.addEventListener('offline', handleNetwork);
    window.addEventListener('offline-db-updated', handleDbUpdated);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    }

    // Busca carga inicial automaticamente ao abrir/trocar entregador
    baixarCargaDaBase(true);

    // Sincronização e carga automática contínua em segundo plano (sem precisar de botão manual)
    const autoSyncTimer = setInterval(async () => {
      if (!isDeviceOffline()) {
        try {
          await sincronizarGpsOffline(entregadorAtualId).catch(() => 0);
          const resSync = await sincronizarFilaComServidor(entregadorAtualId);
          if (resSync.sincronizados > 0) {
            await carregarDadosDoIndexedDB();
            if (onPedidoAtualizadoNoServidor) onPedidoAtualizadoNoServidor();
          }
          await baixarCargaDaBase(true);
        } catch {}
      }
    }, 15000);

    return () => {
      clearInterval(autoSyncTimer);
      eventSource.close();
      window.removeEventListener('network-status-changed', handleNetwork);
      window.removeEventListener('online', handleNetwork);
      window.removeEventListener('offline', handleNetwork);
      window.removeEventListener('offline-db-updated', handleDbUpdated);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
      }
    };
  }, [entregadorAtualId]);

  // Abre Modal de Baixa
  const abrirModalBaixa = (pedido: Pedido) => {
    setPedidoParaBaixa(pedido);
  };

  // Confirmação de Baixa com dinâmica completa de recolhimento de cascos, itens parciais, POD e GPS
  const handleConfirmarBaixaModal = async (dados: {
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
  }) => {
    if (!pedidoParaBaixa) return;

    try {
      const { sincronizadoImediato } = await darBaixaOffline(pedidoParaBaixa.id, entregadorAtualId, {
        formaPagamentoRealizada: dados.formaPagamentoRealizada,
        pagamentosRealizados: dados.pagamentosRealizados,
        valorRecebido: dados.valorRecebido,
        trocoDevolvido: dados.trocoDevolvido,
        vasilhamesRecolhidos: dados.vasilhamesRecolhidos,
        vasilhamesPendentes: dados.vasilhamesPendentes,
        cascosDetalhados: dados.cascosDetalhados,
        itensEntregues: dados.itensEntregues,
        observacaoEntrega: dados.observacaoEntrega,
        totalAjustado: dados.totalAjustado,
        valorCascoCobrado: dados.valorCascoCobrado,
        atualizarGpsCliente: dados.atualizarGpsCliente,
        latConfirmacao: dados.latConfirmacao,
        lngConfirmacao: dados.lngConfirmacao,
        comprovanteEntrega: dados.comprovanteEntrega,
      });

      const codPedido = pedidoParaBaixa.codigo;
      const totalRecolhidos = dados.cascosDetalhados.reduce((acc, c) => acc + c.quantidadeRecolhida, 0);
      const totalPendentes = dados.cascosDetalhados.reduce((acc, c) => acc + c.quantidadePendente, 0);

      setPedidoParaBaixa(null);
      await carregarDadosDoIndexedDB();
      if (onPedidoAtualizadoNoServidor) onPedidoAtualizadoNoServidor();

      let resumoExtras = '';
      if (dados.itensEntregues) resumoExtras += ' [Entrega parcial ajustada]';
      if (dados.atualizarGpsCliente) resumoExtras += ' [GPS atualizado]';
      if (totalRecolhidos > 0) resumoExtras += ` (${totalRecolhidos} casco(s) recolhido(s))`;
      if (totalPendentes > 0) resumoExtras += ` [⚠️ ${totalPendentes} Vale-Casco pendente gerado]`;

      if (sincronizadoImediato) {
        setNotificacao({
          tipo: 'sucesso',
          texto: `Pedido ${codPedido} entregue e sincronizado com o servidor!${resumoExtras}`,
        });
      } else {
        setNotificacao({
          tipo: 'info',
          texto: `Pedido ${codPedido} gravado OFFLINE no celular (IndexedDB)!${resumoExtras}`,
        });
      }
    } catch (e: any) {
      await priorityAlert({
        titulo: 'Erro ao Dar Baixa na Entrega',
        mensagem: e.message || 'Falha inesperada ao finalizar a entrega.',
        nivel: 'critico',
      });
    }
  };

  const handleConfirmarDevolucao = async (pedidoId: string, motivo: string, observacao: string) => {
    try {
      const { sincronizadoImediato } = await devolverPedidoOffline(pedidoId, entregadorAtualId, {
        motivoDevolucao: motivo,
        observacao,
      });

      await carregarDadosDoIndexedDB();
      if (sincronizadoImediato && onPedidoAtualizadoNoServidor) {
        onPedidoAtualizadoNoServidor();
      }

      setNotificacao({
        tipo: sincronizadoImediato ? 'sucesso' : 'info',
        texto: sincronizadoImediato
          ? 'Pedido devolvido e sincronizado! O atendente do balcão já recebeu para correção.'
          : 'Devolução gravada OFFLINE no aparelho (IndexedDB)! Será enviada ao balcão assim que voltar o sinal.',
      });
    } catch (err: any) {
      setNotificacao({ tipo: 'erro', texto: err.message || 'Erro ao devolver pedido' });
      throw err;
    }
  };

  const handleEtapaRota = async (
    pedido: Pedido,
    etapa: 'ACEITAR' | 'RECUSAR' | 'NO_CLIENTE'
  ) => {
    if (etapa === 'ACEITAR' && !pedidoDentroDaJanela(pedido)) {
      toast.aviso(
        `Pedido ${pedido.codigo} possui entrega futura (${formatarDataHora(pedido.dataHoraEntregaAgendada)}). Não é possível aceitar antes da janela de entrega.`
      );
      return;
    }

    let motivoRecusa: string | undefined;
    if (etapa === 'RECUSAR') {
      const m = await promptDialog({
        titulo: `Recusar Rota ${pedido.codigo}`,
        mensagem: 'Informe o motivo para devolver este pedido para revisão no PDV:',
        placeholder: 'Ex: Veículo sem espaço, região distante, cliente errado...',
        textoConfirmar: 'Recusar Rota',
        obrigatorio: true,
      });
      if (!m) return;
      motivoRecusa = m;
    }

    if (isOffline) {
      if (etapa === 'ACEITAR' || etapa === 'NO_CLIENTE') {
        const novaEtapa = etapa === 'ACEITAR' ? 'EM_DESLOCAMENTO' : 'NO_CLIENTE';
        setPedidosLocais((prev) =>
          prev.map((p) =>
            p.id === pedido.id
              ? { ...p, status: etapa === 'ACEITAR' ? 'EM_ROTA' : p.status, etapaRota: novaEtapa }
              : p
          )
        );
        toast.info('Etapa registrada localmente no modo offline.');
      } else {
        toast.aviso('Para recusar uma rota e enviar para revisão no PDV, conecte-se ou utilize Devolver.');
      }
      return;
    }

    setProcessandoEtapaId(pedido.id);
    try {
      const res = await fetch(`/api/entregador/pedidos/${pedido.id}/etapa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          etapa,
          entregadorId: entregadorAtualId,
          motivo: motivoRecusa,
          notificarCliente: etapa === 'NO_CLIENTE',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao atualizar etapa da rota');
      }

      if (etapa === 'RECUSAR') {
        setPedidosLocais((prev) => prev.filter((p) => p.id !== pedido.id));
        toast.info(`Pedido ${pedido.codigo} recusado e enviado para revisão no PDV.`);
      } else {
        const novaEtapa = etapa === 'ACEITAR' ? 'EM_DESLOCAMENTO' : 'NO_CLIENTE';
        setPedidosLocais((prev) =>
          prev.map((p) =>
            p.id === pedido.id
              ? { ...p, status: 'EM_ROTA', etapaRota: novaEtapa }
              : p
          )
        );
        toast.sucesso(
          etapa === 'ACEITAR'
            ? `Rota ${pedido.codigo} aceita! Pedido agora está Em Rota.`
            : `Chegada registrada no pedido ${pedido.codigo}!`
        );
      }

      if (onPedidoAtualizadoNoServidor) onPedidoAtualizadoNoServidor();
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao atualizar etapa');
    } finally {
      setProcessandoEtapaId(null);
    }
  };

  const [abaMobile, setAbaMobile] = useState<'ROTA' | 'CONCLUIDAS'>('ROTA');
  const [pedidoParaPix, setPedidoParaPix] = useState<Pedido | null>(null);

  // Filtros de Pedidos Ativos (PENDENTE aguardando aceite + EM_ROTA) vs Entregues
  const pedidosPendentesNaRota = pedidosLocais
    .filter((p) => p.status === 'EM_ROTA' || p.status === 'PENDENTE')
    .slice()
    .sort((a, b) => (a.ordemRota ?? 9999) - (b.ordemRota ?? 9999));

  const handleMoverOrdemRota = async (idxAtual: number, direcao: -1 | 1) => {
    const novoIdx = idxAtual + direcao;
    if (novoIdx < 0 || novoIdx >= pedidosPendentesNaRota.length) return;
    const novaOrdem = [...pedidosPendentesNaRota];
    const [item] = novaOrdem.splice(idxAtual, 1);
    novaOrdem.splice(novoIdx, 0, item);
    const ordemMap = new Map(novaOrdem.map((p, i) => [p.id, i + 1]));
    setPedidosLocais((prev) =>
      prev.map((p) => (ordemMap.has(p.id) ? { ...p, ordemRota: ordemMap.get(p.id) } : p))
    );
    if (!isOffline) {
      try {
        await fetch('/api/entregador/reordenar-rota', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entregadorId: entregadorAtualId,
            ordemIds: novaOrdem.map((p) => p.id),
          }),
        });
      } catch {}
    }
  };
  const pedidosEntreguesNaRota = pedidosLocais.filter((p) => p.status === 'ENTREGUE');
  const pedidosConcluidosNaRota = pedidosLocais.filter((p) => p.status === 'CONCLUIDO');
  const pedidosHistoricoEntregues = pedidosLocais.filter((p) => p.status === 'ENTREGUE' || p.status === 'CONCLUIDO');
  const totalNaoLidas = historicoPush.filter((n) => !n.lida).length;

  return (
    <div className={usarLayoutMobileNativo ? 'space-y-2' : 'space-y-4'}>
      {/* Header Info apenas para visão desktop de gerentes/admins */}
      {!usarLayoutMobileNativo && (
        <ModuloHeader
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          usuarioLogado={usuarioLogado}
          isSuperAdmin={isSuperAdmin}
          pedidosPendentesCount={pedidosPendentesCount}
          pedidosEmRotaCount={pedidosEmRotaCount}
          pedidosEntreguesCount={pedidosEntreguesCount}
          moduloNumero="3"
          moduloCor="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
          titulo="PWA Mobile Entregador • Offline-First + Push"
          subtitulo="Simulação desktop da visão do entregador em campo."
        >
          <div className="flex items-center flex-wrap gap-2">
            <select
              id="select-entregador-ativo"
              value={entregadorAtualId}
              onChange={(e) => setEntregadorAtualId(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 text-xs shadow-xs"
            >
              {entregadores.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  🛵 {ent.nome} ({ent.veiculo?.split(' ')[0]})
                </option>
              ))}
            </select>

            <button
              onClick={() => setModoMolduraCelular(!modoMolduraCelular)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs border border-slate-300 dark:border-slate-700 transition-all"
            >
              {modoMolduraCelular ? 'Modo Expandido' : 'Modo Celular'}
            </button>
          </div>
        </ModuloHeader>
      )}

      {/* Toast / Notification Banner */}
      {notificacao && (
        <div
          className={`p-2.5 rounded-lg text-xs font-bold flex items-center justify-between ${
            notificacao.tipo === 'sucesso'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : notificacao.tipo === 'erro'
              ? 'bg-red-50 text-red-900 border border-red-200'
              : 'bg-blue-50 text-blue-900 border border-blue-200'
          }`}
        >
          <span>{notificacao.texto}</span>
          <button onClick={() => setNotificacao(null)} className="text-slate-400 hover:text-slate-700 ml-2">
            ✕
          </button>
        </div>
      )}

      {/* Main Screen Layout (Nativo Full-Screen no Celular ou Moldura no Desktop) */}
      <div
        className={`mx-auto transition-all ${
          usarLayoutMobileNativo ? 'w-full' : modoMolduraCelular ? 'max-w-md' : 'max-w-4xl'
        }`}
      >
        <div
          className={
            usarLayoutMobileNativo
              ? 'bg-slate-950 rounded-2xl p-2.5 text-slate-100 border border-slate-800'
              : 'bg-slate-900 rounded-3xl p-3 shadow-2xl border-4 border-slate-800 text-slate-100 relative overflow-hidden'
          }
        >
          {/* Top Speaker Notch apenas na simulação desktop */}
          {!usarLayoutMobileNativo && modoMolduraCelular && (
            <div className="w-24 h-4 bg-slate-800 rounded-full mx-auto mb-2 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-slate-700 mr-2"></div>
              <div className="w-8 h-1 rounded bg-slate-700"></div>
            </div>
          )}

          {/* In-App Push Alert Pop-up (Floats on top of screen) */}
          {pushPopUpAtivo && (
            <div className="mb-2.5 p-3 bg-gradient-to-r from-blue-700 to-indigo-800 text-white rounded-2xl shadow-xl border border-blue-400/50 animate-bounce-short">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-xl bg-[#eaecf0]/20">
                    <BellRing className="w-4 h-4 text-amber-300 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="font-black text-xs text-white">{pushPopUpAtivo.titulo}</h4>
                    <p className="text-[11px] text-blue-100 line-clamp-2 mt-0.5">{pushPopUpAtivo.corpo}</p>
                  </div>
                </div>
                <button
                  onClick={() => setPushPopUpAtivo(null)}
                  className="text-white/70 hover:text-white p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between text-[10px]">
                <span className="font-bold text-amber-300">
                  {pushPopUpAtivo.valorTotal ? formatarMoeda(pushPopUpAtivo.valorTotal) : 'Novo Pedido'}
                </span>
                <button
                  onClick={() => {
                    setPushPopUpAtivo(null);
                    baixarCargaDaBase(true);
                  }}
                  className="px-2.5 py-1 bg-[#eaecf0] text-blue-900 font-black rounded-lg hover:bg-blue-50"
                >
                  Ver na Rota
                </button>
              </div>
            </div>
          )}

          {/* Barra Superior Unificada e Compacta */}
          <div className="flex items-center justify-between gap-2 px-1.5 py-1.5 border-b border-slate-800 mb-2.5">
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-xs font-black text-white truncate">
                🛵 {entregadorAtual?.nome?.split(' ')[0]}
              </span>
              {entregadorAtual?.turnoAtivoId ? (
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-950/80 border border-emerald-700/50 text-[10px] font-bold text-emerald-300 truncate">
                  {entregadorAtual.placa}
                  {entregadorAtual.trocoInicialAtual ? ` • Troco ${formatarMoeda(entregadorAtual.trocoInicialAtual)}` : ''}
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-950/80 border border-amber-700/50 text-[10px] font-bold text-amber-300">
                  Sem turno
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* GPS Status Pill */}
              <span
                title={
                  gpsStatus === 'ATIVO'
                    ? `GPS Ativo (${ultimaAtualizacaoGpsStr || 'ok'})`
                    : ultimaAtualizacaoGpsStr || 'Buscando sinal GPS...'
                }
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${
                  gpsStatus === 'ATIVO'
                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/50'
                    : gpsStatus === 'BUSCANDO'
                    ? 'bg-amber-950/80 text-amber-300 border-amber-700/50'
                    : 'bg-rose-950/80 text-rose-300 border-rose-700/50'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    gpsStatus === 'ATIVO'
                      ? 'bg-emerald-400 animate-pulse'
                      : gpsStatus === 'BUSCANDO'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-rose-400'
                  }`}
                />
                <span>GPS</span>
              </span>

              {/* Push Status / Ativar */}
              {pushPermissao === 'granted' ? (
                <span
                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-blue-950/80 border border-blue-700/50 text-[10px] font-bold text-blue-300"
                  title="Push ativo"
                >
                  <Radio className="w-2.5 h-2.5 text-blue-400" />
                  <span>Push</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleAtivarPush}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black cursor-pointer"
                  title="Ativar notificações push"
                >
                  <BellRing className="w-2.5 h-2.5" />
                  <span>Ativar Push</span>
                </button>
              )}

              {/* Network Dot */}
              <span
                className={`p-1 rounded-full border ${
                  isOffline
                    ? 'text-amber-400 bg-amber-950/80 border-amber-700/50'
                    : 'text-emerald-400 bg-emerald-950/80 border-emerald-700/50'
                }`}
                title={isOffline ? 'Sem conexão (Modo Offline)' : 'Online'}
              >
                {isOffline ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
              </span>

              {/* Sound Toggle */}
              <button
                type="button"
                onClick={() => {
                  setSomHabilitado(!somHabilitado);
                  if (!somHabilitado) playPushChime('NORMAL');
                }}
                className={`p-1 rounded-lg border transition-all cursor-pointer ${
                  somHabilitado
                    ? 'bg-slate-800 text-amber-300 border-slate-700'
                    : 'bg-slate-900 text-slate-500 border-slate-800'
                }`}
                title={somHabilitado ? 'Som Ativado' : 'Som Mudo'}
              >
                {somHabilitado ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>

              {/* Romaneio de Carga */}
              <button
                type="button"
                onClick={() => setModalRomaneioAberto(true)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-black cursor-pointer"
                title="Ver Romaneio de Carga (produtos para carregar)"
              >
                <Package className="w-3 h-3" />
                <span>Carga</span>
              </button>

              {/* Bell / Notifications Drawer */}
              <button
                type="button"
                onClick={() => setModalPushAberto(true)}
                className="relative p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                title="Histórico de Notificações"
              >
                <Bell className="w-3.5 h-3.5" />
                {totalNaoLidas > 0 && (
                  <span className="absolute -top-1 -right-1 px-1 min-w-[14px] h-3.5 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center">
                    {totalNaoLidas}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Faixa condicional de Offline / Pendências de Sincronização */}
          {(isOffline || filaSync.length > 0) && (
            <div className="mb-2.5 p-2 bg-amber-950/60 border border-amber-600/50 rounded-xl text-[11px] text-amber-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">
                  {filaSync.length > 0
                    ? `${filaSync.length} entrega(s) aguardando sincronização`
                    : 'Modo offline ativo (dados salvos no aparelho)'}
                </span>
              </div>
              {filaSync.length > 0 && !isOffline && (
                <button
                  type="button"
                  onClick={sincronizarFila}
                  disabled={sincronizando}
                  className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[10px] shrink-0 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${sincronizando ? 'animate-spin' : ''}`} />
                  <span>{sincronizando ? 'Enviando...' : 'Sincronizar'}</span>
                </button>
              )}
            </div>
          )}

          {/* Tab Navigation in Mobile App padronizada */}
          <div className="mb-3">
            <SegmentedTabs<'ROTA' | 'CONCLUIDAS'>
              className="w-full justify-center"
              tabs={[
                { id: 'ROTA', label: 'Rota Ativa', badge: pedidosPendentesNaRota.length },
                { id: 'CONCLUIDAS', label: 'Concluídas', badge: pedidosHistoricoEntregues.length },
              ]}
              activeTab={abaMobile}
              onChange={(tab) => setAbaMobile(tab)}
            />
          </div>

          {/* Deliveries List */}
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {abaMobile === 'ROTA' ? (
              pedidosPendentesNaRota.length === 0 ? (
                <div className="p-6 text-center text-slate-500 space-y-2">
                  <CheckCircle2 className="w-10 h-10 mx-auto text-slate-600" />
                  <p className="text-xs font-bold text-slate-400">Nenhum pedido pendente na rota atual.</p>
                  <p className="text-[10px]">Aguardando novo despacho da base ou teste de notificação push.</p>
                </div>
              ) : (
                pedidosPendentesNaRota.map((pedido, idx) => {
                  const etapaAtual = pedido.status === 'PENDENTE' ? 'AGUARDANDO_ACEITE' : (pedido.etapaRota || 'AGUARDANDO_ACEITE');
                  const entregaFuturaBloqueada = !pedidoDentroDaJanela(pedido);
                  const isDestacado = pedidoDestacadoId === pedido.id;

                  return (
                  <div
                    key={pedido.id}
                    className={`bg-slate-800/90 border rounded-2xl p-3 space-y-2.5 transition-all shadow-md ${
                      isDestacado
                        ? 'border-amber-400 ring-2 ring-amber-400/40'
                        : 'border-slate-700 hover:border-emerald-500/50'
                    }`}
                  >
                    {/* Order Top Bar */}
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-black text-[10px] flex items-center justify-center">
                            {pedido.ordemRota || idx + 1}
                          </span>
                          {pedidosPendentesNaRota.length > 1 && (
                            <span className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoverOrdemRota(idx, -1)}
                                className="p-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 disabled:opacity-30 cursor-pointer"
                                title="Subir prioridade na rota"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === pedidosPendentesNaRota.length - 1}
                                onClick={() => handleMoverOrdemRota(idx, 1)}
                                className="p-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 disabled:opacity-30 cursor-pointer"
                                title="Descer prioridade na rota"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </span>
                          )}
                          <span className="font-black text-sm text-white">{pedido.codigo}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded font-bold text-[9px] ${
                              etapaAtual === 'NO_CLIENTE'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : etapaAtual === 'EM_DESLOCAMENTO'
                                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            }`}
                          >
                            {etapaAtual === 'NO_CLIENTE'
                              ? '📍 No Cliente'
                              : etapaAtual === 'EM_DESLOCAMENTO'
                              ? '🛵 Em Deslocamento'
                              : '⏳ Aguardando Aceite'}
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-blue-900/60 text-blue-300 font-bold text-[9px]">
                            {pedido.cliente.bairroNome}
                          </span>

                          {pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-[9px] flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" />
                              <span>
                                {formatarDataHora(pedido.dataHoraEntregaAgendada)}
                              </span>
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.2 rounded bg-slate-700/60 text-slate-300 font-bold text-[9px] flex items-center gap-0.5">
                              <Zap className="w-2.5 h-2.5 text-blue-400" />
                              <span>Imediata</span>
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-xs text-slate-200 mt-1">{pedido.cliente.nome}</h4>
                      </div>

                      <div className="text-right">
                        <span className="font-black text-sm text-emerald-400">{formatarMoeda(pedido.total)}</span>
                        <div className="text-[10px] text-slate-400 font-bold">
                          {pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 1 ? (
                            <span className="text-purple-300 flex items-center justify-end gap-0.5">
                              <Split className="w-2.5 h-2.5" />
                              <span>{pedido.pagamentosPrevistos.length} formas</span>
                            </span>
                          ) : (
                            <span className="uppercase">{pedido.formaPagamentoPrevista}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Detalhe de pagamentos múltiplos previstos */}
                    {pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 1 && (
                      <div className="p-1.5 rounded-lg bg-purple-950/40 border border-purple-800/40 text-[10px] text-purple-200 flex flex-wrap gap-2">
                        <span className="font-bold text-purple-300 flex items-center gap-1">
                          <Coins className="w-3 h-3" />
                          Previsto:
                        </span>
                        {pedido.pagamentosPrevistos.map((pg, pIdx) => (
                          <span key={pIdx} className="bg-purple-900/60 px-1.5 py-0.5 rounded font-mono">
                            {pg.forma}: {formatarMoeda(pg.valor)}
                            {pg.forma === 'DINHEIRO' && pg.trocoPara ? ` (Troco R$ ${pg.trocoPara})` : ''}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Address & GPS Satellite Rural Navigation */}
                    {(() => {
                      const telemetria = calcularTelemetriaRuralOffline(
                        coordsGps,
                        pedido.cliente.lat,
                        pedido.cliente.lng
                      );
                      const mapsUrl = telemetria.temCoords
                        ? `https://www.google.com/maps/dir/?api=1&destination=${pedido.cliente.lat},${pedido.cliente.lng}`
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            `${pedido.cliente.endereco}, ${pedido.cliente.numero}, ${pedido.cliente.bairroNome}`
                          )}`;
                      const wazeUrl = telemetria.temCoords
                        ? `https://waze.com/ul?ll=${pedido.cliente.lat},${pedido.cliente.lng}&navigate=yes`
                        : `https://waze.com/ul?q=${encodeURIComponent(
                            `${pedido.cliente.endereco}, ${pedido.cliente.numero}`
                          )}&navigate=yes`;

                      return (
                        <div className="p-2 rounded-xl bg-slate-900/80 border border-slate-700/60 text-xs space-y-1.5">
                          <div className="flex items-start gap-1.5 text-slate-300">
                            <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <span className="font-bold">
                                {pedido.cliente.endereco}, {pedido.cliente.numero}
                              </span>
                              {pedido.cliente.complemento && (
                                <span className="text-[10px] text-slate-400 block">
                                  Comp: {pedido.cliente.complemento}
                                </span>
                              )}
                              {pedido.cliente.referencia && (
                                <span className="text-[10px] text-amber-300 block">
                                  Ref: {pedido.cliente.referencia}
                                </span>
                              )}
                            </div>
                          </div>

                          {telemetria.distanciaTexto && (
                            <div className="flex items-center justify-end text-[10px] font-bold text-amber-300">
                              <span>📡 {telemetria.distanciaTexto} • {telemetria.direcaoCardeal}</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800 text-xs flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {pedido.cliente.telefone && (
                                <a
                                  href={`tel:${String(pedido.cliente.telefone).replace(/\D/g, '')}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold"
                                  title={`Ligar para ${pedido.cliente.telefone}`}
                                >
                                  <Phone className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>Ligar</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setPedidoParaPix(pedido)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white font-bold cursor-pointer"
                                title="Mostrar QR Code PIX na hora da entrega"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>{pedido.pixStatus === 'PAGO' ? 'PIX Pago' : 'PIX'}</span>
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <a
                                href={navegadorPreferido === 'waze' ? wazeUrl : mapsUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold"
                                title={navegadorPreferido === 'waze' ? 'Abrir no Waze' : 'Abrir no Maps'}
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>{navegadorPreferido === 'waze' ? 'Waze' : 'Maps'}</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  const proximo = navegadorPreferido === 'waze' ? 'maps' : 'waze';
                                  setNavegadorPreferido(proximo);
                                  try {
                                    localStorage.setItem('entregador-navegador', proximo);
                                  } catch {
                                    /* preferência local */
                                  }
                                }}
                                className="text-[10px] text-slate-400 underline cursor-pointer"
                              >
                                trocar
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Items to deliver */}
                    <div className="space-y-1 text-xs">
                      {pedido.itens.map((it) => (
                        <div
                          key={it.id}
                          className="flex items-center justify-between text-[11px] bg-slate-900/40 px-2 py-1 rounded-lg"
                        >
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="font-bold text-white">{it.quantidade}x</span>
                            <span>{nomeItemComCodigo(it)}</span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {it.tipoVenda === 'RECARGA' ? '🔄 Troca Casco' : '📦 Vasilhame Novo'}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Workflow da Entrega: Aceitar/Recusar -> Cheguei no Cliente (+ WhatsApp) -> Dar Baixa (POD) */}
                    <div className="space-y-2 pt-1">
                      {etapaAtual === 'AGUARDANDO_ACEITE' ? (
                        <div className="space-y-1.5">
                          {entregaFuturaBloqueada && (
                            <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/70 border border-amber-700/60 text-amber-200 text-[10px] font-bold flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>
                                Entrega futura ({formatarDataHora(pedido.dataHoraEntregaAgendada)}) — aceite bloqueado até a janela.
                              </span>
                            </div>
                          )}
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={processandoEtapaId === pedido.id || entregaFuturaBloqueada}
                              onClick={() => handleEtapaRota(pedido, 'ACEITAR')}
                              className="py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <ThumbsUp className="w-4 h-4" />
                              <span>{entregaFuturaBloqueada ? 'Agendado' : 'Aceitar Rota'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={processandoEtapaId === pedido.id}
                              onClick={() => handleEtapaRota(pedido, 'RECUSAR')}
                              className="py-2.5 bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 text-rose-300 border border-rose-500/50 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <ThumbsDown className="w-4 h-4" />
                              <span>Recusar</span>
                            </button>
                          </div>
                        </div>
                      ) : etapaAtual === 'EM_DESLOCAMENTO' ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={processandoEtapaId === pedido.id}
                            onClick={() => handleEtapaRota(pedido, 'NO_CLIENTE')}
                            className="py-2.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Flag className="w-4 h-4" />
                            <span>Cheguei no Cliente</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              abrirWhatsApp(
                                pedido.cliente.telefone,
                                gerarMensagemWhatsApp(pedido, 'ROTA')
                              )
                            }
                            className="py-2.5 bg-emerald-700/40 hover:bg-emerald-700/60 text-emerald-200 border border-emerald-600/50 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" />
                            <span>WhatsApp</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-emerald-950/50 border border-emerald-700/50 text-[11px]">
                          <span className="font-bold text-emerald-300 flex items-center gap-1">
                            <Flag className="w-3.5 h-3.5" /> No endereço do cliente
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              abrirWhatsApp(
                                pedido.cliente.telefone,
                                `Olá, *${pedido.cliente.nome}*! Cheguei com o seu pedido *${pedido.codigo}* no endereço.`
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>Avisar Chegada</span>
                          </button>
                        </div>
                      )}

                      {pedido.status === 'EM_ROTA' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            onClick={() => abrirModalBaixa(pedido)}
                            className="sm:col-span-2 py-3 bg-blue-600 hover:bg-blue-500 text-white font-black text-sm rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-5 h-5" />
                            <span>Dar Baixa (POD)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPedidoParaDevolucao(pedido)}
                            className="py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50 font-bold text-xs rounded-xl flex items-center justify-center gap-1 transition-all active:scale-98 cursor-pointer"
                            title="Devolver pedido para o emitente corrigir"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Devolver</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })
              )
            ) : (
              /* CONCLUIDAS TAB */
              pedidosHistoricoEntregues.length === 0 ? (
                <div className="p-6 text-center text-slate-500 space-y-2">
                  <CheckCircle2 className="w-10 h-10 mx-auto text-slate-600" />
                  <p className="text-xs font-bold text-slate-400">Nenhum pedido entregue ou concluído até o momento.</p>
                </div>
              ) : (
                pedidosHistoricoEntregues.map((pedido) => (
                  <div
                    key={pedido.id}
                    className="bg-slate-800/80 border border-slate-700 rounded-2xl p-3 space-y-2 transition-all shadow-xs"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-sm text-white">{pedido.codigo}</span>
                          {pedido.status === 'CONCLUIDO' ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold text-[9px] flex items-center gap-1">
                              🏁 Concluído (Caixa Fechado)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-[9px] flex items-center gap-1">
                              🟢 Entregue (Aguardando Acerto)
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-xs text-slate-300 mt-1">{pedido.cliente.nome}</h4>
                      </div>

                      <div className="text-right">
                        <span className="font-black text-sm text-emerald-400">{formatarMoeda(pedido.total)}</span>
                        <div className="text-[10px] text-slate-400 font-bold uppercase">
                          {pedido.formaPagamentoRealizada || pedido.formaPagamentoPrevista}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400">
                      {pedido.cliente.endereco}, {pedido.cliente.numero} ({pedido.cliente.bairroNome})
                    </div>

                    <div className="p-1.5 bg-slate-900/60 rounded-lg text-[10px] text-slate-400 flex items-center justify-between font-mono">
                      <span>Data: {formatarDataHora(pedido.entregueEm || pedido.criadoEm)}</span>
                      <span>Itens: {pedido.itens.map((it) => `${it.quantidade}x ${nomeItemComCodigo(it)}`).join(', ')}</span>
                    </div>

                    {/* Resumo de Cascos Recolhidos do Pedido */}
                    {pedido.cascosRecolhidos && pedido.cascosRecolhidos.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        {pedido.cascosRecolhidos.map((c, cIdx) => (
                          <span
                            key={cIdx}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 ${
                              c.quantidadeRecolhida > 0
                                ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/80'
                                : 'bg-amber-950/60 text-amber-300 border border-amber-800/80'
                            }`}
                          >
                            📦 {c.quantidadeRecolhida}x {c.nomeCasco} {c.quantidadePendente > 0 ? `(⚠️ ${c.quantidadePendente} pendente)` : '✓'}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )
            )}
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL DE ROMANEIO DE CARGA DO ENTREGADOR                              */}
      {/* ---------------------------------------------------------------------- */}
      {modalRomaneioAberto && (() => {
        const mapaCarga = new Map<
          string,
          { nome: string; pendente: number; emRota: number; total: number }
        >();
        for (const p of pedidosPendentesNaRota) {
          for (const it of p.itens || []) {
            const chave = `${it.produtoId}__${it.tipoVenda}`;
            const rotulo = `${nomeItemComCodigo(it)} (${it.tipoVenda === 'RECARGA' ? 'Troca' : 'Novo'})`;
            const cur = mapaCarga.get(chave) || { nome: rotulo, pendente: 0, emRota: 0, total: 0 };
            const qtd = Number(it.quantidade) || 0;
            if (p.status === 'PENDENTE') cur.pendente += qtd;
            else cur.emRota += qtd;
            cur.total += qtd;
            mapaCarga.set(chave, cur);
          }
        }
        const itensCarga = Array.from(mapaCarga.values());
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3">
            <div className="bg-slate-900 border border-slate-700 text-slate-100 rounded-2xl w-full max-w-md p-4 space-y-3 shadow-2xl max-h-[85vh] flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                    <Package className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-white">Romaneio de Carga</h3>
                    <p className="text-[11px] text-slate-400">
                      Produtos para carregar ({pedidosPendentesNaRota.length} pedido(s))
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalRomaneioAberto(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {itensCarga.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-xs">
                    Nenhum produto pendente ou em rota para carregar no momento.
                  </div>
                ) : (
                  itensCarga.map((item, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-800/80 border border-slate-700"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-white truncate">{item.nome}</p>
                        <p className="text-[10px] text-slate-400">
                          {item.emRota > 0 ? `${item.emRota} em rota` : ''}
                          {item.emRota > 0 && item.pendente > 0 ? ' • ' : ''}
                          {item.pendente > 0 ? `${item.pendente} aguardando aceite` : ''}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-black text-sm shrink-0">
                        {item.total}x
                      </span>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => setModalRomaneioAberto(false)}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        );
      })()}

      {/* MODAL DE HISTÓRICO DE NOTIFICAÇÕES PUSH (DRAWER)                       */}
      {/* ---------------------------------------------------------------------- */}
      {modalPushAberto && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] rounded-2xl max-w-lg w-full p-4 shadow-2xl border border-slate-200 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-100 text-blue-700">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-sm sm:text-base">Histórico de Notificações Push</h3>
                  <p className="text-[11px] text-slate-500">Supabase Realtime & Web Push Dispatched Log</p>
                </div>
              </div>
              <button
                onClick={() => setModalPushAberto(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Notifications List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {historicoPush.length === 0 ? (
                <div className="p-6 text-center text-slate-400 text-xs">
                  Nenhuma notificação registrada ainda.
                </div>
              ) : (
                historicoPush.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => {
                      markPushNotificationAsRead(notif.id);
                      setHistoricoPush((prev) =>
                        prev.map((n) => (n.id === notif.id ? { ...n, lida: true } : n))
                      );
                    }}
                    className={`p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                      notif.lida
                        ? 'bg-slate-50 border-slate-200 text-slate-600'
                        : 'bg-blue-50/80 border-blue-300 text-blue-950 font-medium shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-black text-slate-900">{notif.titulo}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(notif.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{notif.corpo}</p>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-200/60">
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 font-bold uppercase">
                        {notif.canal}
                      </span>
                      {notif.valorTotal && (
                        <span className="font-bold text-emerald-700">{formatarMoeda(notif.valorTotal)}</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
              <button
                onClick={() => {
                  playPushChime('NORMAL');
                  triggerPushVibration();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Testar Som de Alerta</span>
              </button>
              <button
                onClick={() => setModalPushAberto(false)}
                className="px-4 py-1.5 bg-slate-900 text-white font-bold rounded-lg text-xs hover:bg-slate-800"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL DE SIMULAÇÃO DE PUSH NOTIFICATIONS                                */}
      

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL DE BAIXA E RECOLHIMENTO DE CASCOS                               */}
      {/* ---------------------------------------------------------------------- */}
      <ModalBaixaEntrega
        pedido={pedidoParaBaixa}
        isOpen={Boolean(pedidoParaBaixa)}
        onClose={() => setPedidoParaBaixa(null)}
        onConfirmarBaixa={handleConfirmarBaixaModal}
        nomeOperadorOuEntregador={entregadorAtual?.nome || 'Entregador'}
        isOffline={isOffline}
        coordsGpsAtual={coordsGps}
      />

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL DE DEVOLUÇÃO DE PEDIDO (ONLINE / OFFLINE)                        */}
      {/* ---------------------------------------------------------------------- */}
      <ModalDevolverPedido
        pedido={pedidoParaDevolucao}
        isOpen={Boolean(pedidoParaDevolucao)}
        onClose={() => setPedidoParaDevolucao(null)}
        onConfirmarDevolucao={handleConfirmarDevolucao}
        nomeEntregador={entregadorAtual?.nome || 'Entregador'}
      />

      <PixQrModal
        pedido={pedidoParaPix}
        onClose={() => setPedidoParaPix(null)}
        onPedidoAtualizado={(pedAtualizado) => {
          setPedidosLocais((prev) => prev.map((p) => (p.id === pedAtualizado.id ? pedAtualizado : p)));
          onPedidoAtualizadoNoServidor?.();
        }}
      />
    </div>
  );
};
