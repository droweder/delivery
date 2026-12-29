import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Link2,
  Loader2,
  Lock,
  Package,
  QrCode,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { DataTable, DataTableColumn } from './DataTable';
import {
  Empresa,
  FaturaSaas,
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

const BADGE_ASSINATURA: Record<string, { label: string; className: string }> = {
  ATIVA: { label: 'Assinatura Ativa', className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  TRIAL: { label: 'Período Trial', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  ATRASADA: { label: 'Pagamento em Atraso', className: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
  SUSPENSA: { label: 'Suspensa', className: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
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

  const [abaInterna, setAbaInterna] = useState<'plano' | 'faturas'>('plano');
  const [resumo, setResumo] = useState<ResumoPlanoApi | null>(null);
  const [faturas, setFaturas] = useState<FaturaSaas[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [carregandoFaturas, setCarregandoFaturas] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('TODOS');
  const [ativandoTrialCodigo, setAtivandoTrialCodigo] = useState<ModuloSistema | null>(null);

  // Modal de solicitação de alteração (Upgrade / Downgrade)
  const [modalUpgradeAberto, setModalUpgradeAberto] = useState(false);
  const [modulosSelecionadosUpgrade, setModulosSelecionadosUpgrade] = useState<ModuloSistema[]>([]);
  const [planoDesejado, setPlanoDesejado] = useState<PlanoEmpresa | ''>('');
  const [contatoWhatsApp, setContatoWhatsApp] = useState('');
  const [observacaoUpgrade, setObservacaoUpgrade] = useState('');
  const [enviandoUpgrade, setEnviandoUpgrade] = useState(false);

  // Faturas & PIX Checkout
  const [gerandoFatura, setGerandoFatura] = useState(false);
  const [gerandoPixFaturaId, setGerandoPixFaturaId] = useState<string | null>(null);
  const [pixModal, setPixModal] = useState<{
    fatura: FaturaSaas;
    pixCopiaCola: string;
    qrCodeBase64?: string;
    provedor?: string;
  } | null>(null);

  const podeIniciarTrialAdmin = isSuperAdmin || usuarioLogado.perfil === 'ADMIN';

  const carregarFaturas = useCallback(async () => {
    try {
      setCarregandoFaturas(true);
      const res = await fetch('/api/meu-plano/faturas');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setFaturas(data);
      }
    } catch {
      // silencioso
    } finally {
      setCarregandoFaturas(false);
    }
  }, []);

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
    carregarFaturas();
  }, [carregarResumo, carregarFaturas]);

  // Mapeia dependências transitivas liberadas automaticamente por módulos em Trial
  const dependenciasDeTrials = useMemo<Map<ModuloSistema, string[]>>(() => {
    const mapa = new Map<ModuloSistema, string[]>();
    if (!resumo) return mapa;
    const contratados = new Set(
      resumo.modulos
        .filter((m) => m.status === 'INCLUSO_CORE' || m.status === 'CONTRATADO')
        .map((m) => m.codigo)
    );

    const visitarDeps = (cod: ModuloSistema, origemNome: string, visitados: Set<ModuloSistema>) => {
      const def = obterModuloCatalogo(cod);
      if (!def) return;
      for (const dep of def.dependencias) {
        if (visitados.has(dep)) continue;
        visitados.add(dep);
        if (!contratados.has(dep) && dep !== 'core_pdv') {
          const lista = mapa.get(dep) || [];
          if (!lista.includes(origemNome)) lista.push(origemNome);
          mapa.set(dep, lista);
        }
        visitarDeps(dep, origemNome, visitados);
      }
    };

    for (const tr of resumo.trialsAtivos) {
      const origemNome = obterModuloCatalogo(tr.moduloCodigo)?.nomeCurto || tr.moduloCodigo;
      visitarDeps(tr.moduloCodigo, origemNome, new Set([tr.moduloCodigo]));
    }
    return mapa;
  }, [resumo]);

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

  const baseContratadosAtuais = useMemo(() => {
    if (!resumo) return ['core_pdv'] as ModuloSistema[];
    return normalizarModulosComDependencias(
      resumo.modulos
        .filter((m) => m.status === 'INCLUSO_CORE' || m.status === 'CONTRATADO')
        .map((m) => m.codigo)
    );
  }, [resumo]);

  const abrirModalUpgrade = (moduloInicial?: ModuloSistema) => {
    if (!resumo) return;
    const lista = moduloInicial
      ? normalizarModulosComDependencias([...baseContratadosAtuais, moduloInicial])
      : baseContratadosAtuais;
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
      const iguais =
        presetMods.length === selecionadosNorm.length &&
        presetMods.every((c) => selecionadosNorm.includes(c));
      if (iguais) {
        return PLANOS_PRESETS[planoDesejado].valorMensalidade;
      }
    }
    return calcularValorSugeridoModulos(modulosSelecionadosUpgrade);
  }, [modulosSelecionadosUpgrade, planoDesejado]);

  const tipoMovimentacaoPlano = useMemo(() => {
    const atual = Number(resumo?.empresa.valorMensalidade || 0);
    const diff = valorEstimadoUpgrade - atual;
    const removidos = baseContratadosAtuais.filter((m) => !modulosSelecionadosUpgrade.includes(m));
    const adicionados = modulosSelecionadosUpgrade.filter((m) => !baseContratadosAtuais.includes(m));
    if (diff < -0.01 || (removidos.length > 0 && adicionados.length === 0)) {
      return { tipo: 'DOWNGRADE' as const, diff, removidos, adicionados };
    }
    if (diff > 0.01 || adicionados.length > 0) {
      return { tipo: 'UPGRADE' as const, diff, removidos, adicionados };
    }
    return { tipo: 'AJUSTE' as const, diff, removidos, adicionados };
  }, [resumo, valorEstimadoUpgrade, baseContratadosAtuais, modulosSelecionadosUpgrade]);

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
        tipoMovimentacaoPlano.tipo === 'DOWNGRADE'
          ? 'Solicitação de downgrade registrada e enviada para análise!'
          : 'Sua solicitação foi registrada e enviada ao administrador da plataforma!',
        'Solicitação Enviada'
      );
      setModalUpgradeAberto(false);
      await carregarResumo();
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao enviar solicitação.');
    } finally {
      setEnviandoUpgrade(false);
    }
  };

  const handleGerarFaturaMes = async () => {
    try {
      setGerandoFatura(true);
      const res = await fetch('/api/meu-plano/faturas/gerar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível gerar fatura.');
      toast.sucesso(
        data.existente ? 'Fatura do mês localizada.' : 'Fatura gerada com sucesso!'
      );
      await carregarFaturas();
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao gerar fatura.');
    } finally {
      setGerandoFatura(false);
    }
  };

  const handlePagarPixFatura = async (fat: FaturaSaas) => {
    try {
      setGerandoPixFaturaId(fat.id);
      const res = await fetch(`/api/meu-plano/faturas/${fat.id}/pagar-pix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar PIX da fatura.');
      setPixModal({
        fatura: data.fatura || fat,
        pixCopiaCola: data.pixCopiaCola,
        qrCodeBase64: data.qrCodeBase64,
        provedor: data.provedor,
      });
      await carregarFaturas();
    } catch (err: any) {
      toast.erro(err?.message || 'Não foi possível gerar o código PIX.');
    } finally {
      setGerandoPixFaturaId(null);
    }
  };

  const modulosFiltrados = useMemo(() => {
    if (!resumo) return [];
    if (categoriaFiltro === 'TODOS') return resumo.modulos;
    return resumo.modulos.filter((m) => m.categoria === categoriaFiltro);
  }, [resumo, categoriaFiltro]);

  const faturasEmAbertoCount = faturas.filter(
    (f) => f.status === 'PENDENTE' || f.status === 'ATRASADA'
  ).length;

  const getQuotaBarColor = (pct: number) => {
    if (pct >= 100) return 'bg-rose-600';
    if (pct >= 80) return 'bg-amber-500';
    return 'bg-emerald-600';
  };

  const assinaturaBadge =
    BADGE_ASSINATURA[resumo?.empresa.assinaturaStatus || 'ATIVA'] || BADGE_ASSINATURA.ATIVA;

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <button
          type="button"
          onClick={() => {
            carregarResumo();
            carregarFaturas();
          }}
          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando || carregandoFaturas ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Atualizar</span>
        </button>
        <button
          type="button"
          onClick={() => abrirModalUpgrade()}
          disabled={!resumo}
          className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Alterar Plano / Módulos</span>
        </button>
      </TopBarActions>

      <ModuloHeader
        titulo="Meu Plano, Quotas & Faturas"
        descricao="Acompanhe consumo da conta, ative testes grátis, faça upgrade ou downgrade de módulos e pague suas faturas via PIX"
        icone={Sparkles}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isSuperAdmin={isSuperAdmin}
        pedidosPendentesCount={pedidosPendentesCount}
        pedidosEmRotaCount={pedidosEmRotaCount}
        pedidosEntreguesCount={pedidosEntreguesCount}
      />

      {/* Sub-abas: Plano & Módulos | Faturas & Pagamentos */}
      <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setAbaInterna('plano')}
          className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
            abaInterna === 'plano'
              ? 'bg-slate-900 text-white shadow'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Plano & Módulos</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setAbaInterna('faturas');
            carregarFaturas();
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
            abaInterna === 'faturas'
              ? 'bg-slate-900 text-white shadow'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Faturas & Pagamentos</span>
          {faturasEmAbertoCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-slate-950">
              {faturasEmAbertoCount}
            </span>
          )}
        </button>
      </div>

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
      ) : resumo && abaInterna === 'faturas' ? (
        /* ABA FATURAS & PAGAMENTOS */
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span>Portal de Faturas & Checkout PIX SaaS</span>
              </h3>
              <p className="text-xs text-slate-500">
                Mensalidade atual:{' '}
                <strong className="text-slate-800">
                  R$ {Number(resumo.empresa.valorMensalidade || 0).toFixed(2).replace('.', ',')}
                </strong>
                {resumo.empresa.proximoVencimento && (
                  <>
                    {' '}
                    • Próximo vencimento:{' '}
                    <strong className="text-slate-800">
                      {new Date(`${resumo.empresa.proximoVencimento.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR')}
                    </strong>
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={gerandoFatura}
              onClick={handleGerarFaturaMes}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              {gerandoFatura ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Receipt className="w-3.5 h-3.5" />}
              <span>Gerar Fatura do Mês</span>
            </button>
          </div>

          {carregandoFaturas && faturas.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">Carregando faturas...</div>
          ) : (
            <DataTable
              rows={faturas}
              rowKey={(fat) => fat.id}
              exportFilename="minhas-faturas"
              emptyMessage="Nenhuma fatura gerada até o momento."
              columns={[
                {
                  key: 'competencia',
                  label: 'Competência',
                  getter: (fat) => fat.competencia,
                  tdClassName: 'font-bold text-slate-900 dark:text-slate-100',
                  render: (fat) => fat.competencia,
                },
                {
                  key: 'vencimento',
                  label: 'Vencimento',
                  type: 'date',
                  getter: (fat) => fat.vencimento,
                  tdClassName: 'font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap',
                  render: (fat) => new Date(`${fat.vencimento.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR'),
                },
                {
                  key: 'valor',
                  label: 'Valor',
                  type: 'currency',
                  align: 'right',
                  getter: (fat) => Number(fat.valor) || 0,
                  tdClassName: 'font-black text-slate-900 dark:text-slate-100 whitespace-nowrap',
                  render: (fat) => `R$ ${fat.valor.toFixed(2).replace('.', ',')}`,
                },
                {
                  key: 'metodo',
                  label: 'Método',
                  getter: (fat) => fat.metodoPagamento,
                  tdClassName: 'text-slate-600 dark:text-slate-300 font-semibold',
                  render: (fat) => fat.metodoPagamento,
                },
                {
                  key: 'status',
                  label: 'Status',
                  getter: (fat) => fat.status,
                  render: (fat) => (
                    <>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                          fat.status === 'PAGA'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : fat.status === 'ATRASADA'
                            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                            : fat.status === 'CANCELADA'
                            ? 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                            : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        {fat.status}
                      </span>
                      {fat.pagoEm && (
                        <span className="block text-[10px] text-slate-400 mt-0.5">
                          Pago em {new Date(fat.pagoEm).toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </>
                  ),
                },
                {
                  key: 'acao',
                  label: 'Ação',
                  align: 'right',
                  filterable: false,
                  exportable: false,
                  render: (fat) =>
                    fat.status === 'PENDENTE' || fat.status === 'ATRASADA' ? (
                      <button
                        type="button"
                        disabled={gerandoPixFaturaId === fat.id}
                        onClick={() => handlePagarPixFatura(fat)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        {gerandoPixFaturaId === fat.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <QrCode className="w-3.5 h-3.5" />
                        )}
                        <span>{fat.pixCopiaCola ? 'Ver PIX Copia e Cola' : 'Pagar com PIX'}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">Quitada</span>
                    ),
                },
              ] as DataTableColumn<any>[]}
            />
          )}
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
                  <h3 className="text-xl font-black mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>Plano {resumo.empresa.plano}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold border ${assinaturaBadge.className}`}>
                      {assinaturaBadge.label}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">{resumo.empresa.nomeFantasia}</p>
                  {resumo.empresa.proximoVencimento && (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Vencimento:{' '}
                      <strong className="text-slate-200">
                        {new Date(`${resumo.empresa.proximoVencimento.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR')}
                      </strong>
                    </p>
                  )}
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
                <div className="text-xs text-amber-950 space-y-1">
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
                  {dependenciasDeTrials.size > 0 && (
                    <div className="text-[11px] text-sky-900 font-semibold">
                      Dependências liberadas temporariamente via trial:{' '}
                      {(Array.from(dependenciasDeTrials.keys()) as ModuloSistema[])
                        .map((dep) => obterModuloCatalogo(dep)?.nomeCurto || dep)
                        .join(', ')}
                    </div>
                  )}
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
                const liberadoPorTrialDe = dependenciasDeTrials.get(mod.codigo) || [];
                const ehDependenciaDeTrial =
                  mod.ativoAgora &&
                  mod.status !== 'INCLUSO_CORE' &&
                  mod.status !== 'CONTRATADO' &&
                  mod.status !== 'TRIAL' &&
                  liberadoPorTrialDe.length > 0;

                return (
                  <div
                    key={mod.codigo}
                    className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                      ehDependenciaDeTrial
                        ? 'bg-sky-50/70 border-sky-300'
                        : mod.ativoAgora
                        ? 'bg-slate-50/70 border-emerald-200'
                        : 'bg-white border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                            ehDependenciaDeTrial
                              ? 'bg-sky-100 text-sky-800 border-sky-300'
                              : badge.className
                          }`}
                        >
                          {ehDependenciaDeTrial
                            ? 'Liberado via Dependência Trial'
                            : mod.status === 'TRIAL' && mod.diasRestantes !== undefined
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
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                ehDependenciaDeTrial ? 'text-sky-600' : 'text-emerald-600'
                              }`}
                            />
                          ) : (
                            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span>{mod.nome}</span>
                        </h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{mod.descricao}</p>
                      </div>

                      {ehDependenciaDeTrial && (
                        <div className="p-2 rounded-xl bg-sky-100/70 border border-sky-200 text-[10px] font-bold text-sky-900 flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 shrink-0 text-sky-600" />
                          <span>
                            Ativo temporariamente por exigência do trial de: {liberadoPorTrialDe.join(', ')}
                          </span>
                        </div>
                      )}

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
                          {mod.podeIniciarTrial && podeIniciarTrialAdmin && !ehDependenciaDeTrial && (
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
                            <span>
                              {mod.status === 'TRIAL' || ehDependenciaDeTrial ? 'Efetivar' : 'Contratar'}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Histórico de Solicitações de Upgrade / Downgrade */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-sm font-black text-slate-900">Solicitações de Alteração de Plano & Módulos</h3>
            {resumo.solicitacoes.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhuma solicitação enviada até o momento.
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

      {/* Modal de Solicitação de Upgrade / Downgrade */}
      {modalUpgradeAberto && resumo && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-black">Alterar Plano / Módulos (Upgrade ou Downgrade)</h3>
                  <p className="text-[11px] text-slate-400">
                    Marque ou desmarque módulos e pacotes conforme a necessidade da sua operação
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalUpgradeAberto(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEnviarSolicitacaoUpgrade} className="p-4 space-y-4 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Atalho por Pacote (Upgrade ou Downgrade)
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

              {tipoMovimentacaoPlano.tipo === 'DOWNGRADE' && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-semibold flex items-start gap-2">
                  <ArrowDownRight className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Downgrade selecionado: ao aprovar, os módulos desmarcados (e seus dependentes) serão desativados na sua conta.
                  </span>
                </div>
              )}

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
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">Novo Valor Mensal Estimado</span>
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.2 rounded flex items-center gap-0.5 ${
                        tipoMovimentacaoPlano.tipo === 'DOWNGRADE'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {tipoMovimentacaoPlano.tipo === 'DOWNGRADE' ? (
                        <ArrowDownRight className="w-3 h-3" />
                      ) : (
                        <ArrowUpRight className="w-3 h-3" />
                      )}
                      {tipoMovimentacaoPlano.tipo}
                    </span>
                  </div>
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
                  placeholder="Ex: Preciso liberar o módulo de Produção ou ajustar meu plano para o pacote Básico..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalUpgradeAberto(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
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

      {/* Modal PIX Copia e Cola da Fatura SaaS */}
      {pixModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-black">Pagamento PIX — Fatura {pixModal.fatura.competencia}</h3>
                  <p className="text-[11px] text-slate-400">
                    Valor: R$ {pixModal.fatura.valor.toFixed(2).replace('.', ',')}
                    {pixModal.provedor ? ` • Via ${pixModal.provedor}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPixModal(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs">
              {pixModal.qrCodeBase64 && (
                <div className="flex justify-center">
                  <img
                    src={`data:image/png;base64,${pixModal.qrCodeBase64}`}
                    alt="QR Code PIX"
                    className="w-44 h-44 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700">PIX Copia e Cola (EMV)</label>
                <textarea
                  readOnly
                  rows={4}
                  value={pixModal.pixCopiaCola}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-[11px]"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(pixModal.pixCopiaCola);
                    toast.sucesso('Código PIX Copia e Cola copiado!');
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Código PIX</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await Promise.all([carregarFaturas(), carregarResumo()]);
                    setPixModal(null);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                >
                  Atualizar Status
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
