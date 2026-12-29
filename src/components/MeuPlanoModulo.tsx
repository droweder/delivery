import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  Empresa,
  MainTab,
  ModuloSistema,
  PlanoEmpresa,
  QuotasEmpresa,
  SolicitacaoUpgrade,
  TrialModuloResumo,
  Usuario,
} from '../types';
import {
  CATALOGO_MODULOS,
  DIAS_TRIAL_PADRAO,
  PLANOS_PRESETS,
  VALOR_BASE_CORE,
  calcularValorSugeridoModulos,
  normalizarModulosComDependencias,
  obterModuloCatalogo,
  removerModuloComDependentes,
} from '../config/modulesCatalog';
import { useTenant } from '../contexts/TenantContext';
import { useFeedback } from './FeedbackSystem';
import { ModuloHeader } from './ModuloHeader';
import { TopBarActions } from './TopBarPortal';

interface Props {
  usuarioLogado: Usuario;
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
}

interface ModuloResumoApi {
  codigo: ModuloSistema;
  nome: string;
  nomeCurto: string;
  descricao: string;
  categoria: 'CORE' | 'OPERACAO' | 'VERTICAL' | 'GESTAO' | 'INTEGRACAO';
  precoMensalSugerido: number;
  obrigatorio: boolean;
  dependencias: ModuloSistema[];
  status: 'INCLUSO_CORE' | 'CONTRATADO' | 'TRIAL' | 'EXPIRADO' | 'DISPONIVEL';
  ativoAgora: boolean;
  validoAte: string | null;
  diasRestantes: number | null;
  podeIniciarTrial: boolean;
  jaUsouTrial: boolean;
}

interface ResumoPlanoApi {
  empresa: Empresa;
  quotas: QuotasEmpresa;
  valorBaseCore: number;
  valorSugeridoAtual: number;
  valorSugeridoComTrials: number;
  modulos: ModuloResumoApi[];
  trialsAtivos: TrialModuloResumo[];
  solicitacoes: SolicitacaoUpgrade[];
}

const BADGES_STATUS_MODULO: Record<
  ModuloResumoApi['status'],
  { label: string; className: string }
> = {
  INCLUSO_CORE: {
    label: 'Incluso no Core',
    className: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  CONTRATADO: {
    label: 'Contratado',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  TRIAL: {
    label: 'Teste Grátis',
    className: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  EXPIRADO: {
    label: 'Teste Expirado',
    className: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  DISPONIVEL: {
    label: 'Disponível',
    className: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export const MeuPlanoModulo: React.FC<Props> = ({
  usuarioLogado,
  activeTab,
  setActiveTab,
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
}) => {
  const { refreshTenantContext } = useTenant();
  const { toast, confirmDialog } = useFeedback();

  const [resumo, setResumo] = useState<ResumoPlanoApi | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('TODOS');
  const [ativandoTrialCodigo, setAtivandoTrialCodigo] = useState<ModuloSistema | null>(null);

  // Modal de solicitação de upgrade
  const [modalUpgradeAberto, setModalUpgradeAberto] = useState(false);
  const [modulosSelecionadosUpgrade, setModulosSelecionadosUpgrade] = useState<ModuloSistema[]>([]);
  const [planoDesejado, setPlanoDesejado] = useState<PlanoEmpresa | ''>('');
  const [contatoWhatsApp, setContatoWhatsApp] = useState('');
  const [observacaoUpgrade, setObservacaoUpgrade] = useState('');
  const [enviandoUpgrade, setEnviandoUpgrade] = useState(false);

  const podeIniciarTrialAdmin = isSuperAdmin || usuarioLogado.perfil === 'ADMIN';

  const carregarResumo = useCallback(async () => {
    try {
      setCarregando(true);
      setErro(null);
      const res = await fetch('/api/meu-plano/resumo');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Falha ao carregar resumo do plano.');
      }
      const data: ResumoPlanoApi = await res.json();
      setResumo(data);
      setContatoWhatsApp((prev) => prev || data.empresa?.telefone || '');
    } catch (e: any) {
      setErro(e.message || 'Erro ao carregar informações do plano.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarResumo();
  }, [carregarResumo]);

  const handleIniciarTrial = async (mod: ModuloResumoApi) => {
    const ok = await confirmDialog({
      titulo: `Ativar Teste Grátis de ${DIAS_TRIAL_PADRAO} Dias?`,
      mensagem: `O módulo "${mod.nome}" será liberado imediatamente por ${DIAS_TRIAL_PADRAO} dias sem custo adicional para avaliação da sua equipe.`,
      textoConfirmar: 'Ativar Agora',
      variante: 'padrao',
    });
    if (!ok) return;

    try {
      setAtivandoTrialCodigo(mod.codigo);
      const res = await fetch('/api/meu-plano/iniciar-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduloCodigo: mod.codigo }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível iniciar o trial.');
      }
      toast.sucesso(
        `${mod.nomeCurto} liberado por ${DIAS_TRIAL_PADRAO} dias!`,
        'Teste Grátis Ativado'
      );
      await refreshTenantContext();
      await carregarResumo();
    } catch (e: any) {
      toast.erro(e.message || 'Erro ao iniciar teste grátis.');
    } finally {
      setAtivandoTrialCodigo(null);
    }
  };

  const abrirModalUpgrade = (moduloInicial?: ModuloSistema) => {
    if (!resumo) return;
    const baseContratados = resumo.modulos
      .filter((m) => m.status === 'INCLUSO_CORE' || m.status === 'CONTRATADO')
      .map((m) => m.codigo);
    const lista = moduloInicial
      ? normalizarModulosComDependencias([...baseContratados, moduloInicial])
      : normalizarModulosComDependencias(baseContratados);
    setModulosSelecionadosUpgrade(lista);
    setPlanoDesejado('');
    setContatoWhatsApp(resumo.empresa.telefone || '');
    setObservacaoUpgrade(
      moduloInicial
        ? `Solicito habilitação definitiva do módulo ${obterModuloCatalogo(moduloInicial)?.nomeCurto || moduloInicial}.`
        : ''
    );
    setModalUpgradeAberto(true);
  };

  const valorEstimadoUpgrade = useMemo(() => {
    if (planoDesejado && PLANOS_PRESETS[planoDesejado]) {
      const presetMods = normalizarModulosComDependencias(PLANOS_PRESETS[planoDesejado].modulos);
      const selecionadosNorm = normalizarModulosComDependencias(modulosSelecionadosUpgrade);
      const extras = selecionadosNorm.filter((c) => !presetMods.includes(c));
      if (extras.length === 0) {
        return PLANOS_PRESETS[planoDesejado].valorMensalidade;
      }
    }
    return calcularValorSugeridoModulos(modulosSelecionadosUpgrade);
  }, [modulosSelecionadosUpgrade, planoDesejado]);

  const handleEnviarSolicitacaoUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modulosSelecionadosUpgrade.length === 0 && !planoDesejado) {
      toast.aviso('Selecione ao menos um módulo ou plano para solicitar.');
      return;
    }
    if (!contatoWhatsApp.trim()) {
      toast.aviso('Informe um telefone/WhatsApp para contato.');
      return;
    }
    try {
      setEnviandoUpgrade(true);
      const res = await fetch('/api/meu-plano/solicitar-upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modulosDesejados: modulosSelecionadosUpgrade,
          planoDesejado: planoDesejado || undefined,
          contatoWhatsApp,
          observacao: observacaoUpgrade,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao enviar solicitação.');
      }
      toast.sucesso(
        'Sua solicitação foi registrada e enviada ao administrador da plataforma!',
        'Solicitação Enviada'
      );
      setModalUpgradeAberto(false);
      await carregarResumo();
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao enviar solicitação de upgrade.');
    } finally {
      setEnviandoUpgrade(false);
    }
  };

  const modulosFiltrados = useMemo(() => {
    if (!resumo) return [];
    if (categoriaFiltro === 'TODOS') return resumo.modulos;
    return resumo.modulos.filter((m) => m.categoria === categoriaFiltro);
  }, [resumo, categoriaFiltro]);

  const getQuotaBarColor = (pct: number) => {
    if (pct >= 100) return 'bg-rose-600';
    if (pct >= 80) return 'bg-amber-500';
    return 'bg-emerald-600';
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <button
          type="button"
          onClick={carregarResumo}
          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Atualizar</span>
        </button>
        <button
          type="button"
          onClick={() => abrirModalUpgrade()}
          disabled={!resumo}
          className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Solicitar Upgrade</span>
        </button>
      </TopBarActions>

      <ModuloHeader
        titulo="Meu Plano, Quotas & Módulos"
        descricao="Acompanhe o consumo da conta, ative períodos de teste grátis por 7 dias e solicite novos módulos sob demanda"
        icone={Sparkles}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isSuperAdmin={isSuperAdmin}
        pedidosPendentesCount={pedidosPendentesCount}
        pedidosEmRotaCount={pedidosEmRotaCount}
        pedidosEntreguesCount={pedidosEntreguesCount}
      />

      {erro && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{erro}</span>
        </div>
      )}

      {carregando && !resumo ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-500">Carregando detalhes da assinatura...</p>
        </div>
      ) : resumo && (
        <>
          {/* Resumo do Plano & Quotas */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Card Plano Atual */}
            <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white rounded-2xl p-5 border border-slate-800 shadow-lg flex flex-col justify-between space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                    Assinatura Atual
                  </span>
                  <h3 className="text-xl font-black mt-0.5 flex items-center gap-2">
                    <span>Plano {resumo.empresa.plano}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                        resumo.empresa.status === 'ATIVO'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {resumo.empresa.status}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">{resumo.empresa.nomeFantasia}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300">
                  <Crown className="w-5 h-5" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-white/10 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block">Mensalidade Atual</span>
                  <strong className="text-base font-black text-white">
                    R$ {Number(resumo.empresa.valorMensalidade || 0).toFixed(2).replace('.', ',')}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Módulos Liberados</span>
                  <strong className="text-base font-black text-amber-300">
                    {resumo.modulos.filter((m) => m.ativoAgora).length} / {resumo.modulos.length}
                  </strong>
                </div>
              </div>
            </div>

            {/* Quota 1: Usuários Ativos */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      Usuários Ativos
                    </h4>
                    <p className="text-[11px] text-slate-500">Contas com acesso simultâneo</p>
                  </div>
                </div>
                <span className="text-lg font-black text-slate-900 font-mono">
                  {resumo.quotas.usuariosAtivos}/{resumo.quotas.limiteUsuarios}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className={`h-full transition-all ${getQuotaBarColor(resumo.quotas.percentualUsuarios)}`}
                    style={{ width: `${resumo.quotas.percentualUsuarios}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>{resumo.quotas.percentualUsuarios}% utilizado</span>
                  {resumo.quotas.percentualUsuarios >= 80 && (
                    <span className="text-amber-700 font-bold">Próximo do limite</span>
                  )}
                </div>
              </div>
            </div>

            {/* Quota 2: Pedidos no Mês */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      Pedidos no Mês
                    </h4>
                    <p className="text-[11px] text-slate-500">Volume mensal de vendas</p>
                  </div>
                </div>
                <span className="text-lg font-black text-slate-900 font-mono">
                  {resumo.quotas.pedidosMesAtual}/{resumo.quotas.limitePedidosMes}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className={`h-full transition-all ${getQuotaBarColor(resumo.quotas.percentualPedidos)}`}
                    style={{ width: `${resumo.quotas.percentualPedidos}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>{resumo.quotas.percentualPedidos}% utilizado neste mês</span>
                  {resumo.quotas.percentualPedidos >= 80 && (
                    <span className="text-amber-700 font-bold">Considere ampliar cota</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Banner de Trials Ativos */}
          {resumo.trialsAtivos.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start gap-2.5">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 space-y-0.5">
                  <div className="font-black">
                    Você possui {resumo.trialsAtivos.length} módulo(s) em período de avaliação gratuita:
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] text-amber-800 font-semibold">
                    {resumo.trialsAtivos.map((t) => {
                      const info = obterModuloCatalogo(t.moduloCodigo);
                      return (
                        <span
                          key={t.moduloCodigo}
                          className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 font-bold"
                        >
                          {info?.nomeCurto || t.moduloCodigo}: {t.diasRestantes} dia(s) restante(s)
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => abrirModalUpgrade(resumo.trialsAtivos[0].moduloCodigo)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shrink-0 cursor-pointer"
              >
                Contratar Definitivo
              </button>
            </div>
          )}

          {/* Vitrine de Módulos */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-blue-600" />
                  <span>Catálogo de Módulos & Add-ons</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Base Core a partir de R$ {VALOR_BASE_CORE},00/mês + módulos ativados conforme sua operação.
                </p>
              </div>

              <div className="flex flex-wrap gap-1">
                {[
                  ['TODOS', 'Todos'],
                  ['CORE', 'Core'],
                  ['OPERACAO', 'Operação'],
                  ['VERTICAL', 'Verticais'],
                  ['GESTAO', 'Gestão'],
                  ['INTEGRACAO', 'Integrações'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategoriaFiltro(key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      categoriaFiltro === key
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {modulosFiltrados.map((mod) => {
                const badge = BADGES_STATUS_MODULO[mod.status];
                const emAndamento = ativandoTrialCodigo === mod.codigo;

                return (
                  <div
                    key={mod.codigo}
                    className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                      mod.ativoAgora
                        ? 'bg-slate-50/70 border-emerald-200'
                        : 'bg-white border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${badge.className}`}
                        >
                          {mod.status === 'TRIAL' && mod.diasRestantes !== undefined
                            ? `Teste Grátis (${mod.diasRestantes}d)`
                            : badge.label}
                        </span>
                        <span className="text-xs font-black text-slate-900">
                          {mod.precoMensalSugerido === 0
                            ? 'Incluso'
                            : `+ R$ ${mod.precoMensalSugerido.toFixed(2).replace('.', ',')}/mês`}
                        </span>
                      </div>

                      <div>
                        <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                          {mod.ativoAgora ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span>{mod.nome}</span>
                        </h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{mod.descricao}</p>
                      </div>

                      {mod.dependencias.length > 0 && (
                        <div className="text-[10px] text-slate-500 font-semibold">
                          Requer:{' '}
                          {mod.dependencias
                            .map((d) => obterModuloCatalogo(d)?.nomeCurto || d)
                            .join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
                      {mod.status === 'INCLUSO_CORE' || mod.status === 'CONTRATADO' ? (
                        <div className="w-full py-1.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center justify-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Ativo no seu plano</span>
                        </div>
                      ) : (
                        <>
                          {mod.podeIniciarTrial && podeIniciarTrialAdmin && (
                            <button
                              type="button"
                              disabled={Boolean(ativandoTrialCodigo)}
                              onClick={() => handleIniciarTrial(mod)}
                              className="flex-1 py-1.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {emAndamento ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Zap className="w-3.5 h-3.5" />
                              )}
                              <span>Testar {DIAS_TRIAL_PADRAO} dias</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => abrirModalUpgrade(mod.codigo)}
                            className="flex-1 py-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>{mod.status === 'TRIAL' ? 'Efetivar' : 'Contratar'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Histórico de Solicitações de Upgrade */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-sm font-black text-slate-900">Solicitações de Upgrade e Contratação</h3>
            {resumo.solicitacoes.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhuma solicitação de upgrade enviada até o momento.
              </p>
            ) : (
              <div className="space-y-2">
                {resumo.solicitacoes.map((sol) => (
                  <div
                    key={sol.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            sol.status === 'APROVADA'
                              ? 'bg-emerald-100 text-emerald-800'
                              : sol.status === 'RECUSADA'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {sol.status}
                        </span>
                        <span className="font-bold text-slate-800">
                          {sol.modulosDesejados.length} módulo(s) • Estimado R${' '}
                          {sol.valorEstimado.toFixed(2).replace('.', ',')}/mês
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(sol.criadoEm).toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Módulos:{' '}
                        {sol.modulosDesejados
                          .map((c) => obterModuloCatalogo(c)?.nomeCurto || c)
                          .join(', ')}
                      </div>
                      {sol.motivoDecisao && (
                        <div className="text-[11px] text-slate-500 italic">
                          Retorno: {sol.motivoDecisao}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal de Solicitação de Upgrade */}
      {modalUpgradeAberto && resumo && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-black">Solicitar Upgrade de Plano / Módulos</h3>
                  <p className="text-[11px] text-slate-400">
                    Escolha os recursos desejados para liberação na sua empresa
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalUpgradeAberto(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEnviarSolicitacaoUpgrade} className="p-4 space-y-4 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Atalho por Pacote (Opcional)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['BASICO', 'PRO', 'ENTERPRISE'] as PlanoEmpresa[]).map((pl) => {
                    const preset = PLANOS_PRESETS[pl];
                    return (
                      <button
                        key={pl}
                        type="button"
                        onClick={() => {
                          setPlanoDesejado(pl);
                          setModulosSelecionadosUpgrade(
                            normalizarModulosComDependencias(preset.modulos)
                          );
                        }}
                        className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                          planoDesejado === pl
                            ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/20'
                            : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                        }`}
                      >
                        <div className="font-black text-slate-900">{pl}</div>
                        <div className="text-[10px] text-slate-500">
                          R$ {preset.valorMensalidade}/mês • {preset.modulos.length} mód.
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Módulos Desejados ({modulosSelecionadosUpgrade.length}/{CATALOGO_MODULOS.length})
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                  {CATALOGO_MODULOS.map((m) => {
                    const marcado = modulosSelecionadosUpgrade.includes(m.codigo);
                    return (
                      <button
                        key={m.codigo}
                        type="button"
                        disabled={m.obrigatorio}
                        onClick={() => {
                          setPlanoDesejado('');
                          setModulosSelecionadosUpgrade((prev) =>
                            prev.includes(m.codigo)
                              ? removerModuloComDependentes(prev, m.codigo)
                              : normalizarModulosComDependencias([...prev, m.codigo])
                          );
                        }}
                        className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          marcado
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        } ${m.obrigatorio ? 'opacity-80 cursor-not-allowed' : ''}`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">{m.nomeCurto}</div>
                          <div className="text-[10px] text-slate-500">
                            {m.precoMensalSugerido === 0
                              ? 'Core incluso'
                              : `+ R$ ${m.precoMensalSugerido}/mês`}
                          </div>
                        </div>
                        {marcado && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">WhatsApp p/ Contato</label>
                  <input
                    type="text"
                    value={contatoWhatsApp}
                    onChange={(e) => setContatoWhatsApp(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900 text-white flex flex-col justify-center">
                  <span className="text-[10px] text-slate-400">Valor Mensal Estimado</span>
                  <strong className="text-base font-black text-amber-300">
                    R$ {valorEstimadoUpgrade.toFixed(2).replace('.', ',')}/mês
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={observacaoUpgrade}
                  onChange={(e) => setObservacaoUpgrade(e.target.value)}
                  placeholder="Ex: Preciso liberar o módulo de Produção e aumentar para 15 usuários..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalUpgradeAberto(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviandoUpgrade}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {enviandoUpgrade ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>Enviar Solicitação</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
