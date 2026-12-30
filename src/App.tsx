import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  BairroTaxa,
  Cliente,
  Colaborador,
  Empresa,
  Entregador,
  MainTab,
  ModuloSistema,
  OrdemProducao,
  Pedido,
  Produto,
  QuotasEmpresa,
  TrialModuloResumo,
  TurnoEntregador,
  Usuario,
  Veiculo,
} from './types';
import { INITIAL_EMPRESAS, INITIAL_USUARIOS } from './data/initialData';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { ModuleLockedCard } from './components/ModuleLockedCard';
import { isDeviceOffline, setSimulatedOffline, limparCacheOffline, obterFilaSyncOffline } from './lib/offlineDb';
import { AberturaTurnoModal } from './components/AberturaTurnoModal';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { LoginScreen } from './components/LoginScreen';
import { registerServiceWorker } from './lib/registerSw';
import { imprimirComanda } from './lib/thermalPrinter';
import { useFeedback } from './components/FeedbackSystem';
import { PwaInstallBanner } from './components/PwaInstallBanner';
import { DIAS_TRIAL_PADRAO, empresaPossuiModulo, obterModuloCatalogo } from './config/modulesCatalog';
import {
  MODULE_TABS_BY_ID,
  RESERVED_APP_SEGMENTS,
  getFirstAllowedTab,
  isPublicAppUrl,
  parseTabFromUrl,
} from './config/moduleRegistry';
import { TenantProvider } from './contexts/TenantContext';
import { ActiveTabProvider } from './contexts/ActiveTabContext';
import { useOpenTabs } from './hooks/useOpenTabs';
import {
  buildOpenTabsStorageKey,
  clearPersistedTabsState,
  resolveDisplayTab,
} from './lib/openTabsEngine';

const PdvModulo = lazy(() => import('./components/PdvModulo').then((m) => ({ default: m.PdvModulo })));
const OrdensProducaoModulo = lazy(() =>
  import('./components/OrdensProducaoModulo').then((m) => ({ default: m.OrdensProducaoModulo }))
);
const DespachoKanban = lazy(() =>
  import('./components/DespachoKanban').then((m) => ({ default: m.DespachoKanban }))
);
const AppEntregador = lazy(() =>
  import('./components/AppEntregador').then((m) => ({ default: m.AppEntregador }))
);
const AcertoCaixa = lazy(() =>
  import('./components/AcertoCaixa').then((m) => ({ default: m.AcertoCaixa }))
);
const ContasPagarModulo = lazy(() =>
  import('./components/ContasPagarModulo').then((m) => ({ default: m.ContasPagarModulo }))
);
const ContasReceberModulo = lazy(() =>
  import('./components/ContasReceberModulo').then((m) => ({ default: m.ContasReceberModulo }))
);
const RegrasNegocioCadastro = lazy(() =>
  import('./components/RegrasNegocioCadastro').then((m) => ({ default: m.RegrasNegocioCadastro }))
);
const EstoqueGeralModulo = lazy(() =>
  import('./components/EstoqueGeralModulo').then((m) => ({ default: m.EstoqueGeralModulo }))
);
const EstoqueVasilhames = lazy(() =>
  import('./components/EstoqueVasilhames').then((m) => ({ default: m.EstoqueVasilhames }))
);
const DashboardGerente = lazy(() =>
  import('./components/DashboardGerente').then((m) => ({ default: m.DashboardGerente }))
);
const AnaliseVendas = lazy(() =>
  import('./components/AnaliseVendas').then((m) => ({ default: m.AnaliseVendas }))
);
const GestaoPedidos = lazy(() =>
  import('./components/GestaoPedidos').then((m) => ({ default: m.GestaoPedidos }))
);
const CadastrosHub = lazy(() =>
  import('./components/CadastrosHub').then((m) => ({ default: m.CadastrosHub }))
);
const MeuPlanoModulo = lazy(() =>
  import('./components/MeuPlanoModulo').then((m) => ({ default: m.MeuPlanoModulo }))
);
const SuperAdminHub = lazy(() =>
  import('./components/SuperAdminHub').then((m) => ({ default: m.SuperAdminHub }))
);
const CatalogoPublicoLoja = lazy(() =>
  import('./components/CatalogoPublicoLoja').then((m) => ({ default: m.CatalogoPublicoLoja }))
);
const RastreioPublicoPedido = lazy(() =>
  import('./components/RastreioPublicoPedido').then((m) => ({ default: m.RastreioPublicoPedido }))
);

function parsePublicRoute(): { tipo: 'loja'; slug: string } | { tipo: 'rastreio'; token: string } | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const lojaParam = params.get('loja');
  if (lojaParam) return { tipo: 'loja', slug: lojaParam };
  const rastreioParam = params.get('rastreio');
  if (rastreioParam) return { tipo: 'rastreio', token: rastreioParam };

  const parts = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts[0] === 'loja' && parts[1]) return { tipo: 'loja', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'rastreio' && parts[1]) return { tipo: 'rastreio', token: decodeURIComponent(parts[1]) };
  if (parts.length === 1 && !RESERVED_APP_SEGMENTS.has(parts[0].toLowerCase()) && !parseTabFromUrl()) {
    return { tipo: 'loja', slug: decodeURIComponent(parts[0]) };
  }
  return null;
}

const ModuleLoadingFallback = () => (
  <div className="flex flex-col items-center justify-center py-20 space-y-3">
    <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
    <p className="text-xs font-semibold text-slate-600">Carregando módulo...</p>
  </div>
);

export default function App() {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const [initialUrlTab] = useState<MainTab | null>(() => parseTabFromUrl());
  const [publicRoute, setPublicRoute] = useState(parsePublicRoute);
  const [empresas, setEmpresas] = useState<Empresa[]>(INITIAL_EMPRESAS);
  const [empresaAtual, setEmpresaAtual] = useState<Empresa | null>(() => {
    const salvo = localStorage.getItem('delivery_auth_empresa');
    if (salvo) {
      try {
        return JSON.parse(salvo);
      } catch (e) {
        return null;
      }
    }
    return INITIAL_EMPRESAS[0] || null;
  });

  const [empresaNome, setEmpresaNome] = useState<string>(() => {
    return localStorage.getItem('delivery_empresa_nome') || 'Disk Entrega & Conveniência';
  });

  // Autenticação
  const [usuarioLogado, setUsuarioLogado] = useState<Usuario | null>(() => {
    if (!localStorage.getItem('delivery_auth_token')) {
      localStorage.removeItem('delivery_auth_user');
      localStorage.removeItem('delivery_auth_empresa');
      return null;
    }
    const salvo = localStorage.getItem('delivery_auth_user');
    if (salvo) {
      try {
        return JSON.parse(salvo);
      } catch (e) {
        return null;
      }
    }
    return null;
  });

  const [modoSuperAdminHub, setModoSuperAdminHub] = useState<boolean>(() => {
    const salvo = localStorage.getItem('delivery_auth_user');
    if (salvo) {
      try {
        const u = JSON.parse(salvo);
        return u.perfil === 'SUPER_ADMIN' && !localStorage.getItem('delivery_auth_empresa');
      } catch (e) {
        return false;
      }
    }
    return false;
  });

  const {
    openTabs,
    activeTab,
    displayTab,
    equipeSubTab,
    openOrFocusTab,
    closeTab,
    closeOtherTabs,
    syncFromUrlTab,
    resetPersistedTabs,
  } = useOpenTabs({
    usuarioLogado,
    empresaAtual,
    isSuperAdmin: usuarioLogado?.perfil === 'SUPER_ADMIN',
    modoSuperAdminHub,
    initialUrlTab,
    isPublicRoute: Boolean(publicRoute),
    onLimitReached: () =>
      toast.aviso('Limite de 6 guias abertas atingido. Feche uma guia antes de abrir outra.'),
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const nextPublic = parsePublicRoute();
      setPublicRoute(nextPublic);
      if (!nextPublic) {
        syncFromUrlTab(parseTabFromUrl());
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [syncFromUrlTab]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NAVIGATE_TO_PEDIDO') {
        const opened = openOrFocusTab('entregador');
        const podeAcessarEntregador = Boolean(
          usuarioLogado &&
            MODULE_TABS_BY_ID.entregador.canUserAccess(
              usuarioLogado,
              usuarioLogado.perfil === 'SUPER_ADMIN'
            )
        );
        if (
          opened &&
          podeAcessarEntregador &&
          event.data?.pedidoId &&
          typeof window !== 'undefined'
        ) {
          window.history.replaceState(
            { tab: 'entregador' },
            '',
            `/entregador?pedido=${encodeURIComponent(event.data.pedidoId)}`
          );
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [openOrFocusTab, usuarioLogado]);

  const [bairros, setBairros] = useState<BairroTaxa[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [entregadores, setEntregadores] = useState<Entregador[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>(INITIAL_USUARIOS);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [turnos, setTurnos] = useState<TurnoEntregador[]>([]);
  const [ordensProducao, setOrdensProducao] = useState<OrdemProducao[]>([]);

  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [pedidoComandaModal, setPedidoComandaModal] = useState<Pedido | null>(null);
  const [modalAberturaTurnoApp, setModalAberturaTurnoApp] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [sessaoConfirmada, setSessaoConfirmada] = useState(false);
  const [erroSessao, setErroSessao] = useState<string | null>(null);
  const cargaEmAndamento = useRef(false);
  const [sincronizandoAgora, setSincronizandoAgora] = useState(false);
  const [quotasEmpresa, setQuotasEmpresa] = useState<QuotasEmpresa | null>(null);
  const [trialsAtivosEmpresa, setTrialsAtivosEmpresa] = useState<TrialModuloResumo[]>([]);
  const [bannerAlertaDispensado, setBannerAlertaDispensado] = useState(false);
  const [iniciandoTrialModulo, setIniciandoTrialModulo] = useState(false);

  // Estados do Menu Lateral (Sidebar) & Conectividade
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [offlineMode, setOfflineMode] = useState(isDeviceOffline());

  const toggleOfflineSimulation = () => {
    const next = !offlineMode;
    setSimulatedOffline(next);
    setOfflineMode(next);
  };

  useEffect(() => {
    const handleNetworkChange = () => {
      setOfflineMode(isDeviceOffline());
    };
    window.addEventListener('network-status-changed', handleNetworkChange);
    window.addEventListener('online', handleNetworkChange);
    window.addEventListener('offline', handleNetworkChange);
    return () => {
      window.removeEventListener('network-status-changed', handleNetworkChange);
      window.removeEventListener('online', handleNetworkChange);
      window.removeEventListener('offline', handleNetworkChange);
    };
  }, []);

  // Helper para requisições autenticadas com contexto de Tenant e Token JWT
  const authFetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const token = localStorage.getItem('delivery_auth_token');
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> || {}),
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (empresaAtual?.id) {
      headers['x-empresa-id'] = empresaAtual.id;
    }
    if (usuarioLogado?.id) {
      headers['x-user-id'] = usuarioLogado.id;
    }
    return fetch(input, { ...init, headers });
  };

  const resetBrowserUrlToRoot = () => {
    if (typeof window === 'undefined') return;
    const { pathname } = window.location;
    if (isPublicAppUrl() || pathname.startsWith('/rastreio/') || pathname.startsWith('/loja/')) {
      return;
    }
    if (pathname !== '/' || window.location.search) {
      window.history.replaceState({}, '', '/');
    }
  };

  const encerrarSessaoLocal = () => {
    localStorage.removeItem('delivery_auth_token');
    localStorage.removeItem('delivery_auth_user');
    localStorage.removeItem('delivery_auth_empresa');
    localStorage.removeItem('delivery_empresa_nome');
    setUsuarioLogado(null);
    setEmpresaAtual(null);
    setModoSuperAdminHub(false);
    setSessaoConfirmada(false);
    setCarregando(false);
    resetBrowserUrlToRoot();
  };

  // Carrega todos os dados do backend
  const carregarDadosServidor = async (
    forceOrOptions:
      | boolean
      | {
          forceSupabaseSync?: boolean;
          tokenOverride?: string;
          usuarioOverride?: Usuario | null;
          empresaOverride?: Empresa | null;
        } = false
  ) => {
    const opts =
      typeof forceOrOptions === 'boolean' ? { forceSupabaseSync: forceOrOptions } : forceOrOptions || {};
    const forceSupabaseSync = Boolean(opts.forceSupabaseSync);
    const token = opts.tokenOverride || localStorage.getItem('delivery_auth_token');
    const usuarioContexto = opts.usuarioOverride !== undefined ? opts.usuarioOverride : usuarioLogado;
    const empresaContexto =
      opts.empresaOverride !== undefined
        ? opts.empresaOverride
        : usuarioContexto?.perfil === 'SUPER_ADMIN' && modoSuperAdminHub
          ? null
          : empresaAtual;

    // Sem token não há sessão. A tela de login não consulta as APIs privadas.
    if (!token) {
      setCarregando(false);
      setSessaoConfirmada(false);
      return;
    }
    if (cargaEmAndamento.current && !forceSupabaseSync) return;
    cargaEmAndamento.current = true;
    setErroSessao(null);

    try {
      if (forceSupabaseSync) {
        setSincronizandoAgora(true);
        try {
          const syncRes = await authFetch('/api/supabase/sync', { method: 'POST' });
          if (syncRes.ok) {
            const syncData = await syncRes.json();
            if (syncData.success) {
              toast.sucesso(
                syncData.mensagem || 'Sincronizado com sucesso com o Supabase (Schema: delivery)!',
                'Sincronização Concluída'
              );
            } else if (syncData.error) {
              await priorityAlert({
                titulo: 'Falha na Sincronização com Supabase',
                mensagem: `Erro no Supabase: ${syncData.error}`,
                nivel: 'alerta',
              });
            }
          }
        } catch (e: any) {
          console.warn('Erro ao chamar sync do Supabase:', e);
        } finally {
          setSincronizandoAgora(false);
        }
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };
      if (empresaContexto?.id) {
        headers['x-empresa-id'] = empresaContexto.id;
      }
      if (usuarioContexto?.id) {
        headers['x-user-id'] = usuarioContexto.id;
      }

      const parseSafeJson = async (res: Response) => {
        if (!res.ok) return null;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          console.warn(`[API] Resposta para ${res.url} não é JSON (${contentType})`);
          return null;
        }
        try {
          return await res.json();
        } catch (err) {
          console.warn(`[API] Erro ao decodificar JSON de ${res.url}:`, err);
          return null;
        }
      };

      // 1. Atualiza contexto da sessão e entitlements atuais da empresa
      let empresaResolvida: Empresa | null = empresaContexto;
      const resCtx = await fetch('/api/me/context', { headers });
      if (!resCtx.ok) {
        if (resCtx.status === 401) {
          encerrarSessaoLocal();
          return;
        }
        let msgErro = `Não foi possível validar sua sessão (HTTP ${resCtx.status}).`;
        try {
          const errBody = await resCtx.json();
          if (errBody?.error) msgErro = String(errBody.error);
        } catch {}
        setErroSessao(msgErro);
        return;
      }
      const dataCtx = await parseSafeJson(resCtx);
      const usuarioEnriquecidoCtx: Usuario | null = dataCtx?.usuario || null;
      if (usuarioEnriquecidoCtx) {
        setUsuarioLogado(usuarioEnriquecidoCtx);
        localStorage.setItem('delivery_auth_user', JSON.stringify(usuarioEnriquecidoCtx));
      }
      if (dataCtx?.empresa) {
        empresaResolvida = dataCtx.empresa;
        setEmpresaAtual(dataCtx.empresa);
        setEmpresaNome(dataCtx.empresa.nomeFantasia || 'Disk Entrega & Conveniência');
        localStorage.setItem('delivery_auth_empresa', JSON.stringify(dataCtx.empresa));
        localStorage.setItem('delivery_empresa_nome', dataCtx.empresa.nomeFantasia || 'Disk Entrega & Conveniência');
      }
      if (dataCtx?.quotas) {
        setQuotasEmpresa(dataCtx.quotas);
      }
      if (Array.isArray(dataCtx?.trialsAtivos)) {
        setTrialsAtivosEmpresa(dataCtx.trialsAtivos);
      }

      const modulosConhecidos = Array.isArray(empresaResolvida?.modulosAtivos);
      const temDelivery = modulosConhecidos && empresaPossuiModulo(empresaResolvida, 'delivery_rotas');
      const temFrota = modulosConhecidos && empresaPossuiModulo(empresaResolvida, 'frota_jornadas');
      const temProducao = modulosConhecidos && empresaPossuiModulo(empresaResolvida, 'producao');

      const [
        resBairros,
        resProdutos,
        resClientes,
        resEntregadores,
        resPedidos,
        resUsuarios,
        resEmpresas,
        resVeiculos,
        resColaboradores,
        resTurnos,
        resProducao,
      ] = await Promise.all([
        temDelivery ? fetch('/api/bairros', { headers }) : Promise.resolve(null),
        fetch('/api/produtos', { headers }),
        fetch('/api/clientes', { headers }),
        temDelivery ? fetch('/api/entregadores', { headers }) : Promise.resolve(null),
        fetch('/api/pedidos', { headers }),
        fetch('/api/usuarios', { headers }),
        fetch('/api/empresas', { headers }),
        temFrota ? fetch('/api/veiculos', { headers }) : Promise.resolve(null),
        (temFrota || temDelivery) ? fetch('/api/colaboradores', { headers }) : Promise.resolve(null),
        temFrota ? fetch('/api/turnos/historico', { headers }) : Promise.resolve(null),
        temProducao ? fetch('/api/producao/ordens', { headers }) : Promise.resolve(null),
      ]);

      // Se a sessão expirou ou o token for inválido, limpa a sessão de forma suave
      if (!resUsuarios?.ok || !resProdutos?.ok) {
        if (resUsuarios?.status === 401 || resProdutos?.status === 401) {
          encerrarSessaoLocal();
          return;
        }
      }
      setSessaoConfirmada(true);

      const dataBairros = resBairros ? await parseSafeJson(resBairros) : [];
      if (Array.isArray(dataBairros)) setBairros(dataBairros);

      const dataProdutos = await parseSafeJson(resProdutos);
      if (dataProdutos) setProdutos(dataProdutos);

      const dataClientes = await parseSafeJson(resClientes);
      if (dataClientes) setClientes(dataClientes);

      const dataEntregadores = resEntregadores ? await parseSafeJson(resEntregadores) : [];
      if (dataEntregadores) setEntregadores(dataEntregadores);

      const dataPedidos = await parseSafeJson(resPedidos);
      if (dataPedidos) setPedidos(dataPedidos);

      const dataEmpresas = await parseSafeJson(resEmpresas);
      if (dataEmpresas) {
        setEmpresas(dataEmpresas);
        if (empresaResolvida?.id && Array.isArray(dataEmpresas)) {
          const empresaAtualizada = dataEmpresas.find((e: Empresa) => e.id === empresaResolvida!.id);
          if (empresaAtualizada) {
            setEmpresaAtual(empresaAtualizada);
            setEmpresaNome(empresaAtualizada.nomeFantasia || 'Disk Entrega & Conveniência');
            localStorage.setItem('delivery_auth_empresa', JSON.stringify(empresaAtualizada));
            localStorage.setItem('delivery_empresa_nome', empresaAtualizada.nomeFantasia || 'Disk Entrega & Conveniência');
          }
        }
      }

      const dataVeiculos = resVeiculos ? await parseSafeJson(resVeiculos) : [];
      if (Array.isArray(dataVeiculos)) setVeiculos(dataVeiculos);

      const dataColaboradores = resColaboradores ? await parseSafeJson(resColaboradores) : [];
      if (dataColaboradores) setColaboradores(dataColaboradores);

      const dataTurnos = resTurnos ? await parseSafeJson(resTurnos) : [];
      if (dataTurnos) setTurnos(dataTurnos);

      const dataProducao = resProducao ? await parseSafeJson(resProducao) : [];
      if (dataProducao && Array.isArray(dataProducao)) setOrdensProducao(dataProducao);

      const dataUsuarios = await parseSafeJson(resUsuarios);
      if (dataUsuarios) {
        setUsuarios(dataUsuarios);
        if (!usuarioEnriquecidoCtx && usuarioLogado) {
          setUsuarioLogado((prev) => (prev ? dataUsuarios.find((u: Usuario) => u.id === prev.id) || prev : null));
        }
      }
    } catch (err) {
      console.error('Erro ao buscar dados do servidor:', err);
      if (localStorage.getItem('delivery_auth_token')) setSessaoConfirmada(true);
    } finally {
      cargaEmAndamento.current = false;
      setCarregando(false);
    }
  };

  const carregarDadosRef = useRef(carregarDadosServidor);
  carregarDadosRef.current = carregarDadosServidor;

  useEffect(() => {
    registerServiceWorker();

    if (parsePublicRoute()) {
      setCarregando(false);
    } else if (localStorage.getItem('delivery_auth_token')) {
      carregarDadosRef.current();
    } else {
      setCarregando(false);
    }

    const handleSyncComplete = () => {
      if (!parsePublicRoute() && localStorage.getItem('delivery_auth_token')) {
        carregarDadosRef.current();
      }
    };
    const handleAuthUnauthorized = () => {
      if (!parsePublicRoute()) {
        encerrarSessaoLocal();
      }
    };
    window.addEventListener('sync-completed', handleSyncComplete);
    window.addEventListener('auth-unauthorized', handleAuthUnauthorized);

    // Atualização automática em tempo real no Hub Desktop (a cada 20s quando visível e online)
    const pollInterval = window.setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        !parsePublicRoute() &&
        localStorage.getItem('delivery_auth_token')
      ) {
        carregarDadosRef.current();
      }
    }, 20000);

    return () => {
      window.removeEventListener('sync-completed', handleSyncComplete);
      window.removeEventListener('auth-unauthorized', handleAuthUnauthorized);
      window.clearInterval(pollInterval);
    };
  }, []);

  // Handler de Login Sucesso
  const handleLoginSucesso = async (usuario: Usuario, empresa?: Empresa | null, token?: string) => {
    setUsuarioLogado(usuario);
    localStorage.setItem('delivery_auth_user', JSON.stringify(usuario));
    if (token) {
      localStorage.setItem('delivery_auth_token', token);
    }

    let empresaParaCarga: Empresa | null = null;
    if (usuario.perfil === 'SUPER_ADMIN') {
      if (empresa) {
        empresaParaCarga = empresa;
        setEmpresaAtual(empresa);
        setEmpresaNome(empresa.nomeFantasia);
        setModoSuperAdminHub(false);
        localStorage.setItem('delivery_auth_empresa', JSON.stringify(empresa));
        localStorage.setItem('delivery_empresa_nome', empresa.nomeFantasia);
      } else {
        empresaParaCarga = null;
        setEmpresaAtual(null);
        setModoSuperAdminHub(true);
        localStorage.removeItem('delivery_auth_empresa');
      }
    } else {
      const emp = empresa || empresas.find((e) => e.id === usuario.empresaId) || empresas[0] || null;
      empresaParaCarga = emp;
      setEmpresaAtual(emp);
      setEmpresaNome(emp?.nomeFantasia || 'Disk Entrega & Conveniência');
      setModoSuperAdminHub(false);
      if (emp) {
        localStorage.setItem('delivery_auth_empresa', JSON.stringify(emp));
        localStorage.setItem('delivery_empresa_nome', emp.nomeFantasia);
      }
    }

    setSessaoConfirmada(false);
    // Carrega imediatamente os dados do servidor com a nova sessão autenticada
    await carregarDadosServidor({
      tokenOverride: token,
      usuarioOverride: usuario,
      empresaOverride: empresaParaCarga,
    });
  };

  // Super Admin seleciona uma empresa para acessar com o contexto dos módulos da empresa
  const handleSelecionarEmpresaSuperAdmin = (empresa: Empresa) => {
    setEmpresaAtual(empresa);
    setEmpresaNome(empresa.nomeFantasia);
    setModoSuperAdminHub(false);
    localStorage.setItem('delivery_auth_empresa', JSON.stringify(empresa));
    localStorage.setItem('delivery_empresa_nome', empresa.nomeFantasia);
    void carregarDadosServidor({ empresaOverride: empresa });
  };

  // Super Admin volta para o painel de empresas
  const handleVoltarSuperAdmin = () => {
    resetPersistedTabs();
    setModoSuperAdminHub(true);
    setEmpresaAtual(null);
    localStorage.removeItem('delivery_auth_empresa');
    resetBrowserUrlToRoot();
  };

  // Limpa guias persistidas e URL antes da recarga por troca rápida de operador (PIN)
  const handleBeforeOperatorSwitch = (nextUsuarioId?: string, nextEmpresaId?: string | null) => {
    resetPersistedTabs();
    if (nextUsuarioId && typeof window !== 'undefined') {
      try {
        clearPersistedTabsState(
          window.localStorage,
          buildOpenTabsStorageKey(nextEmpresaId ?? empresaAtual?.id, nextUsuarioId)
        );
      } catch {
        // Ignore storage access errors
      }
    }
    resetBrowserUrlToRoot();
  };

  // Logout seguro (protege fila offline pendente contra descarte acidental)
  const handleLogout = async () => {
    try {
      const filaPendente = await obterFilaSyncOffline();
      if (filaPendente.length > 0) {
        const confirmarPerda = await confirmDialog({
          titulo: 'Pendências Offline Não Sincronizadas',
          mensagem: `Existem ${filaPendente.length} baixa(s)/devolução(ões) salvas apenas neste aparelho aguardando conexão.\n\nSair agora apagará esses registros locais permanentemente. Deseja sair mesmo assim?`,
          textoConfirmar: 'Sair e Descartar Fila',
          variante: 'perigo',
        });
        if (!confirmarPerda) return;
      }
    } catch {}

    authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    resetPersistedTabs();
    encerrarSessaoLocal();
    setQuotasEmpresa(null);
    setTrialsAtivosEmpresa([]);
    setBannerAlertaDispensado(false);
    limparCacheOffline().catch(() => {});
    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
    }
  };

  // Super Admin CRUD Empresa
  const handleSalvarEmpresa = async (dadosEmpresa: any) => {
    const isEdicao = Boolean(dadosEmpresa.id);
    const url = isEdicao ? `/api/empresas/${dadosEmpresa.id}` : '/api/empresas';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dadosEmpresa),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar empresa');
    }

    const saved = await res.json();
    const empresaSalva: Empresa = saved.empresa || saved;
    const empId = empresaSalva?.id || saved.id;
    if (empresaSalva && empId) {
      setEmpresas((prev) => {
        const existe = prev.some((e) => e.id === empId);
        if (existe) {
          return prev.map((e) => (e.id === empId ? { ...e, ...empresaSalva } : e));
        }
        return [empresaSalva, ...prev];
      });
    }
    if (empresaAtual && empresaAtual.id === empId) {
      setEmpresaAtual(empresaSalva);
      setEmpresaNome(empresaSalva.nomeFantasia);
    }
    await carregarDadosServidor();
    return saved;
  };

  const handleExcluirEmpresa = async (id: string) => {
    const res = await authFetch(`/api/empresas/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir empresa');
    }
    setEmpresas((prev) => prev.filter((e) => e.id !== id));
    await carregarDadosServidor();
  };

  // Criação de Pedido no PDV
  const handlePedidoCriado = (novoPedido: Pedido, imprimirImediato = false) => {
    setPedidos((prev) => [novoPedido, ...prev]);
    if (imprimirImediato) {
      imprimirComanda(novoPedido);
    }
  };

  // Cadastro de Novo Cliente
  const handleNovoCliente = (novoCliente: Cliente) => {
    setClientes((prev) => [novoCliente, ...prev]);
  };

  // Despacho de Pedidos
  const handleDespacharPedidos = async (
    pedidosIds: string[],
    entregadorId: string,
    imprimir = false
  ) => {
    const res = await authFetch('/api/despacho/atribuir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pedidosIds, entregadorId }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao despachar pedidos');
    }

    const { pedidos: pedidosAtualizados } = await res.json();
    setPedidos((prev) =>
      prev.map((p) => {
        const at = pedidosAtualizados.find((x: Pedido) => x.id === p.id);
        return at || p;
      })
    );

    if (imprimir) {
      pedidosAtualizados.forEach((p: Pedido) => imprimirComanda(p));
    }
  };

  // Handlers de Cadastros Hub
  const handleSalvarProduto = async (prod: Partial<Produto> & { id?: string }): Promise<Produto> => {
    const isEdicao = Boolean(prod.id && produtos.some((p) => p.id === prod.id));
    const url = isEdicao ? `/api/produtos/${prod.id}` : '/api/produtos';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...prod, empresaId: prod.empresaId || empresaAtual?.id || 'emp1' }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar produto');
    }
    const produtoSalvo: Produto = await res.json();
    await carregarDadosServidor();
    return produtoSalvo;
  };

  const handleExcluirProduto = async (id: string) => {
    const res = await authFetch(`/api/produtos/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir produto');
    }
    await carregarDadosServidor();
  };

  const handleSalvarCliente = async (cliente: Cliente) => {
    const isEdicao = Boolean(cliente.id && clientes.some((c) => c.id === cliente.id));
    const url = isEdicao ? `/api/clientes/${cliente.id}` : '/api/clientes';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...cliente, empresaId: cliente.empresaId || empresaAtual?.id || 'emp1' }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar cliente');
    }
    await carregarDadosServidor();
  };

  const handleExcluirCliente = async (id: string) => {
    const res = await authFetch(`/api/clientes/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir cliente');
    }
    await carregarDadosServidor();
  };

  const handleSalvarEntregador = async (entregador: Partial<Entregador> & { id?: string }) => {
    const isEdicao = Boolean(entregador.id && entregadores.some((e) => e.id === entregador.id));
    const url = isEdicao ? `/api/entregadores/${entregador.id}` : '/api/entregadores';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...entregador, empresaId: entregador.empresaId || empresaAtual?.id || 'emp1' }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar entregador');
    }
    await carregarDadosServidor();
  };

  const handleExcluirEntregador = async (id: string) => {
    const res = await authFetch(`/api/entregadores/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir entregador');
    }
    await carregarDadosServidor();
  };

  const handleSalvarBairro = async (bairro: BairroTaxa) => {
    const isEdicao = Boolean(bairro.id && bairros.some((b) => b.id === bairro.id));
    const url = isEdicao ? `/api/bairros/${bairro.id}` : '/api/bairros';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...bairro, empresaId: bairro.empresaId || empresaAtual?.id || 'emp1' }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar bairro');
    }
    await carregarDadosServidor();
  };

  const handleExcluirBairro = async (id: string) => {
    const res = await authFetch(`/api/bairros/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir bairro');
    }
    await carregarDadosServidor();
  };

  const handleImportarBairrosCidade = async (params?: {
    cidade?: string;
    estado?: string;
    taxaEntrega?: number;
    tempoMedioMin?: number;
  }) => {
    const res = await authFetch('/api/bairros/importar-cidade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cidade: params?.cidade || empresaAtual?.cidade,
        estado: params?.estado || empresaAtual?.estado,
        taxaEntrega:
          params?.taxaEntrega ??
          empresaAtual?.configuracoes?.cobrarTaxaEntregaPadrao ??
          5,
        tempoMedioMin: params?.tempoMedioMin ?? 25,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao importar bairros da cidade');
    }
    await carregarDadosServidor();
    return data as {
      sucesso: boolean;
      cidade: string;
      estado: string;
      encontrados: number;
      importados: number;
      ignorados: number;
    };
  };

  const handleSalvarUsuario = async (usuario: Partial<Usuario> & { id?: string }) => {
    const isEdicao = Boolean(usuario.id && usuarios.some((u) => u.id === usuario.id));
    const url = isEdicao ? `/api/usuarios/${usuario.id}` : '/api/usuarios';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...usuario, empresaId: usuario.empresaId || empresaAtual?.id || 'emp1' }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar usuário');
    }
    await carregarDadosServidor();
  };

  const handleToggleAtivoUsuario = async (id: string) => {
    try {
      const res = await authFetch(`/api/usuarios/${id}/toggle-ativo`, { method: 'PUT' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao alterar status do usuário');
      }
      toast.sucesso('Status de acesso do usuário atualizado.');
      await carregarDadosServidor();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Operação Bloqueada',
        mensagem: err?.message || 'Erro ao alterar status do usuário.',
        nivel: 'alerta',
      });
    }
  };

  const handleExcluirUsuario = async (id: string) => {
    try {
      const res = await authFetch(`/api/usuarios/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao excluir usuário');
      }
      toast.sucesso('Usuário removido com sucesso.');
      await carregarDadosServidor();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Não Foi Possível Excluir',
        mensagem: err?.message || 'Erro ao excluir usuário.',
        nivel: 'alerta',
      });
    }
  };

  const handleSalvarVeiculo = async (veiculo: Partial<Veiculo>) => {
    const isEdicao = Boolean(veiculo.id);
    const url = isEdicao ? `/api/veiculos/${veiculo.id}` : '/api/veiculos';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(veiculo),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar veículo');
    }
    await carregarDadosServidor();
  };

  const handleExcluirVeiculo = async (id: string) => {
    const res = await authFetch(`/api/veiculos/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir veículo');
    }
    await carregarDadosServidor();
  };

  const handleSalvarColaborador = async (
    colaborador: Partial<Colaborador> & {
      entregadorIdParaVincular?: string;
      veiculo?: string;
      placa?: string;
      capacidadeP13?: number;
      capacidadeP20l?: number;
      capacidadeP45?: number;
    }
  ): Promise<Colaborador> => {
    const isEdicao = Boolean(colaborador.id);
    const url = isEdicao ? `/api/colaboradores/${colaborador.id}` : '/api/colaboradores';
    const method = isEdicao ? 'PUT' : 'POST';

    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(colaborador),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao salvar colaborador');
    }
    const salvo = (await res.json()) as Colaborador;
    await carregarDadosServidor();
    return salvo;
  };

  const handleExcluirColaborador = async (id: string, excluirUsuario?: boolean) => {
    const url = excluirUsuario
      ? `/api/colaboradores/${id}?excluirUsuario=true`
      : `/api/colaboradores/${id}`;
    const res = await authFetch(url, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao excluir colaborador');
    }
    await carregarDadosServidor();
  };

  const handleImportarProdutosErp = async (produtosImportados: any[]) => {
    const res = await authFetch('/api/produtos/importar-erp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ produtos: produtosImportados }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao importar produtos');
    }
    await carregarDadosServidor();
  };

  const handleIniciarTrialRapido = async (modulo: ModuloSistema) => {
    try {
      setIniciandoTrialModulo(true);
      const res = await authFetch('/api/meu-plano/iniciar-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduloCodigo: modulo }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível ativar o período de teste.');
      }
      const modInfo = obterModuloCatalogo(modulo);
      toast.sucesso(
        `${modInfo?.nomeCurto || modulo} liberado gratuitamente por ${DIAS_TRIAL_PADRAO} dias!`,
        'Teste Grátis Ativado'
      );
      await carregarDadosServidor();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao iniciar teste gratuito.');
    } finally {
      setIniciandoTrialModulo(false);
    }
  };

  // Rotas públicas (Catálogo Web da loja e Rastreio de entrega)
  if (publicRoute?.tipo === 'loja') {
    return (
      <Suspense fallback={<ModuleLoadingFallback />}>
        <CatalogoPublicoLoja
          slug={publicRoute.slug}
          onAbrirRastreio={(token) => {
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', `/rastreio/${encodeURIComponent(token)}`);
            }
            setPublicRoute({ tipo: 'rastreio', token });
          }}
        />
      </Suspense>
    );
  }
  if (publicRoute?.tipo === 'rastreio') {
    return (
      <Suspense fallback={<ModuleLoadingFallback />}>
        <RastreioPublicoPedido token={publicRoute.token} />
      </Suspense>
    );
  }

  // Se o usuário não está autenticado, renderiza a tela de login
  if (!usuarioLogado) {
    return (
      <>
        <PwaInstallBanner />
        <LoginScreen onLoginSucesso={handleLoginSucesso} />
      </>
    );
  }

  if (!sessaoConfirmada) {
    if (erroSessao) {
      return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-slate-200">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-white">Acesso indisponível</h2>
              <p className="text-xs text-slate-300 leading-relaxed">{erroSessao}</p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => carregarDadosServidor()}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 cursor-pointer"
              >
                Tentar novamente
              </button>
              <button
                type="button"
                onClick={encerrarSessaoLocal}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
              >
                Sair / Trocar de conta
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-3 text-slate-300">
        <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold">Confirmando sessão...</p>
        <button
          type="button"
          onClick={encerrarSessaoLocal}
          className="mt-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          Cancelar e sair
        </button>
      </div>
    );
  }

  // Se o usuário é Super Admin e está no modo Painel Geral de Empresas
  if (usuarioLogado.perfil === 'SUPER_ADMIN' && modoSuperAdminHub) {
    return (
      <>
        <PwaInstallBanner />
        <Suspense fallback={<ModuleLoadingFallback />}>
          <SuperAdminHub
            usuarioSuperAdmin={usuarioLogado}
            empresas={empresas}
            carregando={carregando}
            onSelecionarEmpresa={handleSelecionarEmpresaSuperAdmin}
            onSalvarEmpresa={handleSalvarEmpresa}
            onExcluirEmpresa={handleExcluirEmpresa}
            onLogout={handleLogout}
            onRecarregar={() => carregarDadosServidor()}
          />
        </Suspense>
      </>
    );
  }

  // Contadores para o menu superior
  const pendentesCount = pedidos.filter((p) => p.status === 'PENDENTE').length;
  const emRotaCount = pedidos.filter((p) => p.status === 'EM_ROTA').length;
  const entreguesCount = pedidos.filter((p) => p.status === 'ENTREGUE').length;
  const devolvidosCount = pedidos.filter((p) => p.devolvidoParaCorrecao).length;

  const isSuperAdminAtivo = usuarioLogado.perfil === 'SUPER_ADMIN';
  const podeGerenciarPlano =
    isSuperAdminAtivo || usuarioLogado.perfil === 'ADMIN' || usuarioLogado.perfil === 'GERENTE';
  const podeIniciarTrial = isSuperAdminAtivo || usuarioLogado.perfil === 'ADMIN';

  const alertaQuotaOuTrial = (() => {
    if (!podeGerenciarPlano || bannerAlertaDispensado) return null;
    const trialExpirando = trialsAtivosEmpresa.find((t) => t.diasRestantes <= 2);
    if (trialExpirando) {
      const info = obterModuloCatalogo(trialExpirando.moduloCodigo);
      return `Seu teste grátis de "${info?.nomeCurto || trialExpirando.moduloCodigo}" expira em ${trialExpirando.diasRestantes} dia(s).`;
    }
    if (quotasEmpresa && quotasEmpresa.percentualPedidos >= 80) {
      return `Uso mensal de pedidos em ${quotasEmpresa.percentualPedidos}% (${quotasEmpresa.pedidosMesAtual}/${quotasEmpresa.limitePedidosMes}).`;
    }
    if (quotasEmpresa && quotasEmpresa.percentualUsuarios >= 85) {
      return `Limite de usuários em ${quotasEmpresa.percentualUsuarios}% (${quotasEmpresa.usuariosAtivos}/${quotasEmpresa.limiteUsuarios}).`;
    }
    return null;
  })();

  const renderTabModule = (tabKey: MainTab) => {
    const tabDef = MODULE_TABS_BY_ID[tabKey];
    if (tabDef && !empresaPossuiModulo(empresaAtual, tabDef.requiredModule)) {
      const lockedModCodigo = tabDef.requiredModule;
      const jaUsouTrialLocked = Boolean(
        empresaAtual?.configuracoes?.modulosTrials?.[lockedModCodigo]
      );
      const podeIniciarTrialLocked = Boolean(
        podeIniciarTrial &&
          lockedModCodigo !== 'core_pdv' &&
          !jaUsouTrialLocked
      );

      return (
        <ModuleLockedCard
          moduloCodigo={lockedModCodigo}
          onVoltarInicio={() =>
            openOrFocusTab(getFirstAllowedTab(usuarioLogado, empresaAtual, isSuperAdminAtivo))
          }
          onAbrirMeuPlano={podeGerenciarPlano ? () => openOrFocusTab('plano') : undefined}
          onIniciarTrial={podeIniciarTrialLocked ? handleIniciarTrialRapido : undefined}
          podeIniciarTrial={podeIniciarTrialLocked}
          jaUsouTrial={jaUsouTrialLocked}
          iniciandoTrial={iniciandoTrialModulo}
        />
      );
    }

    const tabActiveProp =
      tabKey === 'cad_colaboradores'
        ? resolveDisplayTab('cad_colaboradores', equipeSubTab)
        : tabKey;

    if (tabKey === 'pdv') {
      return (
        <PdvModulo
          clientes={clientes}
          produtos={produtos}
          bairros={bairros}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onPedidoCriado={handlePedidoCriado}
          onNovoCliente={handleNovoCliente}
          onSalvarCliente={handleSalvarCliente}
          onProdutosAtualizados={carregarDadosServidor}
          pedidos={pedidos}
          entregadores={entregadores}
          turnos={turnos}
          onDespacharPedidos={handleDespacharPedidos}
          onVisualizarComanda={(p) => setPedidoComandaModal(p)}
          onPedidoAtualizado={carregarDadosServidor}
          onAbrirTurnoModal={() => setModalAberturaTurnoApp(true)}
        />
      );
    }

    if (tabKey === 'producao') {
      return (
        <OrdensProducaoModulo
          produtos={produtos}
          clientes={clientes}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onProducaoAtualizada={carregarDadosServidor}
          onEstoqueAtualizado={carregarDadosServidor}
        />
      );
    }

    if (tabKey === 'pedidos') {
      return (
        <GestaoPedidos
          pedidos={pedidos}
          produtos={produtos}
          bairros={bairros}
          entregadores={entregadores}
          clientes={clientes}
          usuarioLogado={usuarioLogado}
          empresa={empresaAtual}
          onPedidoAtualizado={carregarDadosServidor}
          onVisualizarComanda={(p) => setPedidoComandaModal(p)}
        />
      );
    }

    if (tabKey === 'despacho') {
      return (
        <DespachoKanban
          pedidos={pedidos}
          entregadores={entregadores}
          turnos={turnos}
          colaboradores={colaboradores}
          usuarios={usuarios}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onDespacharPedidos={handleDespacharPedidos}
          onVisualizarComanda={(p) => setPedidoComandaModal(p)}
          onPedidoAtualizado={carregarDadosServidor}
          onAbrirTurnoModal={() => setModalAberturaTurnoApp(true)}
        />
      );
    }

    if (tabKey === 'acerto') {
      return (
        <AcertoCaixa
          pedidos={pedidos}
          entregadores={entregadores}
          veiculos={veiculos}
          turnos={turnos}
          colaboradores={colaboradores}
          usuarios={usuarios}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onAcertoConcluido={() => carregarDadosServidor()}
          onTurnoIniciado={() => carregarDadosServidor()}
          onTurnoFechado={() => carregarDadosServidor()}
        />
      );
    }

    if (tabKey === 'contas_pagar') {
      return <ContasPagarModulo />;
    }

    if (tabKey === 'contas_receber') {
      return (
        <ContasReceberModulo
          pedidos={pedidos}
          usuarioLogado={usuarioLogado}
          empresa={empresaAtual}
          onClienteAtualizado={() => carregarDadosServidor()}
        />
      );
    }

    if (tabKey === 'estoque') {
      return (
        <EstoqueGeralModulo
          produtos={produtos}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onEstoqueAtualizado={carregarDadosServidor}
        />
      );
    }

    if (tabKey === 'vasilhames') {
      return (
        <EstoqueVasilhames
          produtos={produtos}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onEstoqueAtualizado={carregarDadosServidor}
        />
      );
    }

    if (tabKey === 'gerencia' || tabKey === 'ger_produtividade' || tabKey === 'ger_dre') {
      return (
        <DashboardGerente
          pedidos={pedidos}
          produtos={produtos}
          bairros={bairros}
          entregadores={entregadores}
          clientes={clientes}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onPedidoAtualizado={carregarDadosServidor}
          secao={
            tabKey === 'ger_produtividade'
              ? 'entregadores'
              : tabKey === 'ger_dre'
              ? 'financeiro'
              : 'dashboard'
          }
        />
      );
    }

    if (tabKey === 'analise_vendas') {
      return <AnaliseVendas produtos={produtos} />;
    }

    if (
      tabKey === 'cad_produtos' ||
      tabKey === 'cad_tabelas' ||
      tabKey === 'cad_clientes' ||
      tabKey === 'cad_colaboradores' ||
      tabKey === 'cad_veiculos' ||
      tabKey === 'cad_bairros'
    ) {
      return (
        <CadastrosHub
          secao={
            tabKey === 'cad_tabelas'
              ? 'TABELAS'
              : tabKey === 'cad_clientes'
              ? 'CLIENTES'
              : tabKey === 'cad_colaboradores'
              ? 'EQUIPE'
              : tabKey === 'cad_veiculos'
              ? 'VEICULOS'
              : tabKey === 'cad_bairros'
              ? 'BAIRROS'
              : 'PRODUTOS'
          }
          subSecao={tabKey === 'cad_colaboradores' ? equipeSubTab : undefined}
          produtos={produtos}
          clientes={clientes}
          entregadores={entregadores}
          bairros={bairros}
          pedidos={pedidos}
          veiculos={veiculos}
          colaboradores={colaboradores}
          usuarios={usuarios}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onSalvarProduto={handleSalvarProduto}
          onExcluirProduto={handleExcluirProduto}
          onSalvarCliente={handleSalvarCliente}
          onExcluirCliente={handleExcluirCliente}
          onSalvarEntregador={handleSalvarEntregador}
          onExcluirEntregador={handleExcluirEntregador}
          onSalvarBairro={handleSalvarBairro}
          onExcluirBairro={handleExcluirBairro}
          onImportarBairrosCidade={handleImportarBairrosCidade}
          onSalvarVeiculo={handleSalvarVeiculo}
          onExcluirVeiculo={handleExcluirVeiculo}
          onSalvarColaborador={handleSalvarColaborador}
          onExcluirColaborador={handleExcluirColaborador}
          onSalvarUsuario={handleSalvarUsuario}
          onToggleAtivoUsuario={handleToggleAtivoUsuario}
          onExcluirUsuario={handleExcluirUsuario}
          onImportarProdutosErp={handleImportarProdutosErp}
          onClienteAtualizado={carregarDadosServidor}
        />
      );
    }

    if (tabKey === 'config_regras') {
      return (
        <RegrasNegocioCadastro
          produtos={produtos}
          podeEditar={Boolean(
            isSuperAdminAtivo ||
              usuarioLogado?.perfil === 'ADMIN' ||
              usuarioLogado?.perfil === 'SUPER_ADMIN' ||
              usuarioLogado?.permissoes?.configurarRegrasNegocio
          )}
        />
      );
    }

    if (tabKey === 'plano') {
      return (
        <MeuPlanoModulo
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
        />
      );
    }

    if (tabKey === 'entregador') {
      return (
        <AppEntregador
          entregadores={entregadores}
          usuarioLogado={usuarioLogado}
          activeTab={tabActiveProp}
          setActiveTab={openOrFocusTab}
          isSuperAdmin={isSuperAdminAtivo}
          empresaAtual={empresaAtual}
          onAtualizarEmpresa={handleSalvarEmpresa}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          onPedidoAtualizadoNoServidor={carregarDadosServidor}
        />
      );
    }

    return null;
  };

  return (
    <TenantProvider
      empresa={empresaAtual}
      isSuperAdmin={isSuperAdminAtivo}
      quotas={quotasEmpresa}
      trialsAtivos={trialsAtivosEmpresa}
      refreshTenantContext={() => carregarDadosServidor(false)}
    >
      <div className="min-h-dvh min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row font-sans selection:bg-blue-600 selection:text-white">
        <PwaInstallBanner />
        {/* Sidebar Navigation */}
        <Sidebar
          activeTab={displayTab}
          setActiveTab={openOrFocusTab}
          openTabs={openTabs}
          onCloseTab={closeTab}
          onCloseOtherTabs={closeOtherTabs}
          pedidosPendentesCount={pendentesCount}
          pedidosEmRotaCount={emRotaCount}
          pedidosEntreguesCount={entreguesCount}
          pedidosDevolvidosCount={devolvidosCount}
          usuarioLogado={usuarioLogado}
          empresaNome={empresaNome}
          isSuperAdmin={isSuperAdminAtivo}
          onVoltarSuperAdmin={isSuperAdminAtivo ? handleVoltarSuperAdmin : undefined}
          onBeforeOperatorSwitch={handleBeforeOperatorSwitch}
          onLogout={handleLogout}
          onRefreshAll={() => carregarDadosServidor(true)}
          offlineMode={offlineMode}
          toggleOfflineSimulation={toggleOfflineSimulation}
          collapsed={sidebarCollapsed}
          setCollapsed={setSidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          setMobileOpen={setMobileSidebarOpen}
        />

        {/* Main Content Workspace Container */}
        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          {/* Fixed Contextual TopBar aligned with Sidebar */}
          <TopBar
            activeTab={displayTab}
            empresaNome={empresaNome}
            operadorNome={usuarioLogado.nome}
            turnosNaRua={turnos.filter((turno) => turno.status === 'EM_ANDAMENTO').length}
            setMobileSidebarOpen={setMobileSidebarOpen}
            pedidosPendentesCount={pendentesCount}
            pedidosEmRotaCount={emRotaCount}
            pedidosEntreguesCount={entreguesCount}
          />

          {/* Main Content Area */}
          <main className="flex-1 w-full p-2.5 sm:p-4 lg:p-5 overflow-x-hidden">
            {alertaQuotaOuTrial && displayTab !== 'plano' && (
              <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2 shadow-2xs">
                <span className="font-bold">⚡ {alertaQuotaOuTrial}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openOrFocusTab('plano')}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer"
                  >
                    Gerenciar Plano
                  </button>
                  <button
                    type="button"
                    onClick={() => setBannerAlertaDispensado(true)}
                    className="px-1.5 py-0.5 rounded text-amber-700 hover:text-amber-950 font-bold text-[11px] cursor-pointer"
                  >
                    Ocultar
                  </button>
                </div>
              </div>
            )}
            {carregando ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-3">
                <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Carregando sistema de distribuição e conveniência...
                </p>
              </div>
            ) : (
              openTabs.map((tabKey) => {
                const isActive = tabKey === activeTab;
                return (
                  <div key={tabKey} className={isActive ? 'block' : 'hidden'}>
                    <ActiveTabProvider isActive={isActive}>
                      <Suspense fallback={<ModuleLoadingFallback />}>
                        {renderTabModule(tabKey)}
                      </Suspense>
                    </ActiveTabProvider>
                  </div>
                );
              })
            )}
          </main>
        </div>

        {/* Thermal Receipt Preview Modal */}
        <ThermalReceiptModal pedido={pedidoComandaModal} onClose={() => setPedidoComandaModal(null)} />

        {/* Global Shift / Cash Register Opening Modal */}
        <AberturaTurnoModal
          isOpen={modalAberturaTurnoApp}
          onClose={() => setModalAberturaTurnoApp(false)}
          entregadores={entregadores}
          veiculos={veiculos}
          turnos={turnos}
          colaboradores={colaboradores}
          usuarios={usuarios}
          onTurnoIniciado={() => {
            carregarDadosServidor();
            setModalAberturaTurnoApp(false);
          }}
        />
      </div>
    </TenantProvider>
  );
}
