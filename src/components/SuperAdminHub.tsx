import React, { useState, useEffect, useRef } from 'react';
import { DataTable, DataTableColumn } from './DataTable';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  DollarSign,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Power,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  TrendingUp,
  Unlock,
  Upload,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  BillingEvento,
  Empresa,
  FaturaSaas,
  ModuloSistema,
  PlanoEmpresa,
  SolicitacaoUpgrade,
  StatusEmpresa,
  Usuario,
} from '../types';
import {
  CATALOGO_MODULOS,
  PLANOS_PRESETS,
  VALOR_BASE_CORE,
  calcularValorSugeridoModulos,
  normalizarModulosComDependencias,
  obterModuloCatalogo,
  removerModuloComDependentes,
  resolverModulosAtivosEmpresa,
} from '../config/modulesCatalog';
import {
  apenasDigitos,
  consultarCep,
  consultarCnpj,
  formatarCep,
  formatarCnpj,
  formatarCpfCnpj,
  formatarTelefone,
  isCepValido,
  validarCpf,
  validarCnpj,
} from '../services/consultaApi';
import { useFeedback } from './FeedbackSystem';
import { MatrizPermissoes } from './MatrizPermissoes';

interface SuperAdminHubProps {
  usuarioSuperAdmin: Usuario;
  empresas: Empresa[];
  carregando?: boolean;
  onSelecionarEmpresa: (empresa: Empresa) => void;
  onSalvarEmpresa: (empresa: any) => Promise<any>;
  onExcluirEmpresa: (id: string) => Promise<void>;
  onLogout: () => void;
  onRecarregar: () => void;
}

export const SuperAdminHub: React.FC<SuperAdminHubProps> = ({
  usuarioSuperAdmin,
  empresas,
  carregando = false,
  onSelecionarEmpresa,
  onSalvarEmpresa,
  onExcluirEmpresa,
  onLogout,
  onRecarregar,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();

  type VisaoSuperAdmin = 'empresas' | 'upgrades' | 'faturas' | 'billing' | 'permissoes';
  const [visaoHub, setVisaoHub] = useState<VisaoSuperAdmin>('empresas');
  const [solicitacoesUpgrade, setSolicitacoesUpgrade] = useState<SolicitacaoUpgrade[]>([]);
  const [billingEventos, setBillingEventos] = useState<BillingEvento[]>([]);
  const [faturasSaas, setFaturasSaas] = useState<FaturaSaas[]>([]);
  const [resumoFaturas, setResumoFaturas] = useState<{
    totalRecebido: number;
    totalPendente: number;
    totalAtrasado: number;
    qtdAtrasadas: number;
    qtdPendentes: number;
  }>({ totalRecebido: 0, totalPendente: 0, totalAtrasado: 0, qtdAtrasadas: 0, qtdPendentes: 0 });
  const [filtroStatusFatura, setFiltroStatusFatura] = useState<string>('TODOS');
  const [diasCarenciaDunning, setDiasCarenciaDunning] = useState<number>(5);
  const [suspenderAposCarencia, setSuspenderAposCarencia] = useState<boolean>(true);
  const [executandoDunning, setExecutandoDunning] = useState<boolean>(false);
  const [confirmandoFaturaId, setConfirmandoFaturaId] = useState<string | null>(null);
  const [metricasSaas, setMetricasSaas] = useState<{
    totalPedidosRealizados: number;
    pedidosPorEmpresa: Record<string, number>;
    mrrBruto: number;
    mrrLiquido: number;
    trialsAtivos: number;
    trialsConvertidos: number;
    taxaConversaoTrials: number;
  } | null>(null);
  const [webhookConfigurado, setWebhookConfigurado] = useState(false);
  const [carregandoComercializacao, setCarregandoComercializacao] = useState(false);
  const [processandoUpgradeId, setProcessandoUpgradeId] = useState<string | null>(null);

  const carregarComercializacao = async () => {
    const token = localStorage.getItem('delivery_auth_token');
    if (!token) return;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    try {
      setCarregandoComercializacao(true);
      const [resUp, resBil, resFat, resMet] = await Promise.all([
        fetch('/api/superadmin/solicitacoes-upgrade', { headers }),
        fetch('/api/superadmin/billing-eventos', { headers }),
        fetch('/api/superadmin/faturas', { headers }),
        fetch('/api/superadmin/metricas', { headers }),
      ]);
      if (resUp.ok) {
        const dataUp = await resUp.json();
        if (Array.isArray(dataUp)) setSolicitacoesUpgrade(dataUp);
      }
      if (resBil.ok) {
        const dataBil = await resBil.json();
        setWebhookConfigurado(Boolean(dataBil?.webhookConfigurado));
        if (Array.isArray(dataBil?.eventos)) setBillingEventos(dataBil.eventos);
      }
      if (resFat.ok) {
        const dataFat = await resFat.json();
        if (Array.isArray(dataFat?.faturas)) setFaturasSaas(dataFat.faturas);
        if (dataFat?.resumo) setResumoFaturas(dataFat.resumo);
      }
      if (resMet.ok) {
        const dataMet = await resMet.json();
        if (dataMet && typeof dataMet.totalPedidosRealizados === 'number') {
          setMetricasSaas(dataMet);
        }
      }
    } catch {
      // Silencioso em offline/cold start
    } finally {
      setCarregandoComercializacao(false);
    }
  };

  const handleConfirmarFaturaSaas = async (fat: FaturaSaas) => {
    const ok = await confirmDialog({
      titulo: 'Confirmar Pagamento da Fatura?',
      mensagem: `Dar baixa na fatura ${fat.competencia} de "${fat.empresaNome}" (R$ ${fat.valor.toFixed(2).replace('.', ',')}), renovar o vencimento (+30 dias) e ativar a assinatura?`,
      textoConfirmar: 'Confirmar Pagamento',
      variante: 'padrao',
    });
    if (!ok) return;

    try {
      setConfirmandoFaturaId(fat.id);
      const res = await fetch(`/api/superadmin/faturas/${fat.id}/confirmar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao confirmar fatura.');
      toast.sucesso(
        data.upgradeAplicado
          ? `Fatura paga, vencimento renovado e upgrade aplicado em ${fat.empresaNome}!`
          : `Pagamento confirmado e vencimento renovado para ${fat.empresaNome}!`
      );
      await carregarComercializacao();
      onRecarregar();
    } catch (e: any) {
      toast.erro(e.message || 'Falha ao confirmar fatura.');
    } finally {
      setConfirmandoFaturaId(null);
    }
  };

  const handleExecutarDunning = async () => {
    try {
      setExecutandoDunning(true);
      const res = await fetch('/api/superadmin/dunning-verificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diasCarencia: diasCarenciaDunning,
          suspenderAposCarencia,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao executar verificação de inadimplência.');
      toast.sucesso(
        `Dunning concluído: ${data.faturasMarcadasAtrasadas} fatura(s) atrasada(s), ${data.empresasEmAtraso} em atraso, ${data.empresasSuspensas} suspensa(s).`
      );
      await carregarComercializacao();
      onRecarregar();
    } catch (e: any) {
      toast.erro(e.message || 'Erro no dunning.');
    } finally {
      setExecutandoDunning(false);
    }
  };

  // Garante o carregamento das empresas e comercialização ao montar o painel
  useEffect(() => {
    if (onRecarregar && empresas.length === 0) {
      onRecarregar();
    }
    carregarComercializacao();
  }, []);

  const handleAprovarSolicitacao = async (sol: SolicitacaoUpgrade) => {
    const ok = await confirmDialog({
      titulo: 'Aprovar Solicitação de Upgrade?',
      mensagem: `Ativar ${sol.modulosDesejados.length} módulo(s) em "${sol.empresaNome}" com mensalidade de R$ ${sol.valorEstimado.toFixed(2).replace('.', ',')}/mês?`,
      textoConfirmar: 'Aprovar & Ativar',
      variante: 'padrao',
    });
    if (!ok) return;

    try {
      setProcessandoUpgradeId(sol.id);
      const res = await fetch(`/api/superadmin/solicitacoes-upgrade/${sol.id}/aprovar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ valorMensalidade: sol.valorEstimado }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao aprovar solicitação.');
      toast.sucesso(`Módulos liberados para ${sol.empresaNome}!`, 'Upgrade Aprovado');
      await carregarComercializacao();
      onRecarregar();
    } catch (e: any) {
      toast.erro(e.message || 'Falha ao aprovar upgrade.');
    } finally {
      setProcessandoUpgradeId(null);
    }
  };

  const handleRecusarSolicitacao = async (sol: SolicitacaoUpgrade) => {
    const ok = await confirmDialog({
      titulo: 'Recusar Solicitação?',
      mensagem: `Deseja marcar como recusada a solicitação de "${sol.empresaNome}"?`,
      textoConfirmar: 'Recusar',
      variante: 'perigo',
    });
    if (!ok) return;

    try {
      setProcessandoUpgradeId(sol.id);
      const res = await fetch(`/api/superadmin/solicitacoes-upgrade/${sol.id}/recusar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivoDecisao: 'Recusado pelo administrador da plataforma.' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao recusar solicitação.');
      toast.aviso(`Solicitação de ${sol.empresaNome} recusada.`, 'Solicitação Recusada');
      await carregarComercializacao();
    } catch (e: any) {
      toast.erro(e.message || 'Falha ao recusar solicitação.');
    } finally {
      setProcessandoUpgradeId(null);
    }
  };

  const [busca, setBusca] = useState('');
  const [filtroPlano, setFiltroPlano] = useState<string>('TODOS');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');

  // Modal Cadastro / Edição
  const [modalAberto, setModalAberto] = useState(false);
  const [empresaEditando, setEmpresaEditando] = useState<Empresa | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);

  // Form State da Empresa
  const [formRazaoSocial, setFormRazaoSocial] = useState('');
  const [formNomeFantasia, setFormNomeFantasia] = useState('');
  const [formCnpj, setFormCnpj] = useState('');
  const [formTelefone, setFormTelefone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCep, setFormCep] = useState('');
  const [formCidade, setFormCidade] = useState('');
  const [formEstado, setFormEstado] = useState('SP');
  const [formEndereco, setFormEndereco] = useState('');
  const [formNumero, setFormNumero] = useState('');
  const [formBairro, setFormBairro] = useState('');
  const [formComplemento, setFormComplemento] = useState('');
  const [formPlano, setFormPlano] = useState<PlanoEmpresa>('PRO');
  const [formStatus, setFormStatus] = useState<StatusEmpresa>('ATIVO');
  const [formLimiteUsuarios, setFormLimiteUsuarios] = useState(10);
  const [formLimitePedidosMes, setFormLimitePedidosMes] = useState(5000);
  const [formValorMensalidade, setFormValorMensalidade] = useState(199);
  const [formObservacoes, setFormObservacoes] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formLogoUrl, setFormLogoUrl] = useState('');
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [formCorTema, setFormCorTema] = useState('#1d4ed8');
  const [formChavePix, setFormChavePix] = useState('');
  const [formWebhookWhatsappUrl, setFormWebhookWhatsappUrl] = useState('');
  const [formAssinaturaStatus, setFormAssinaturaStatus] = useState<'ATIVA' | 'ATRASADA' | 'SUSPENSA' | 'TRIAL'>('ATIVA');
  const [formProximoVencimento, setFormProximoVencimento] = useState('');
  const [formModulosAtivos, setFormModulosAtivos] = useState<ModuloSistema[]>(PLANOS_PRESETS.PRO.modulos);

  // Form State do Administrador (Acesso da Empresa)
  const [formAdminNome, setFormAdminNome] = useState('');
  const [formAdminLogin, setFormAdminLogin] = useState('');
  const [formAdminEmail, setFormAdminEmail] = useState('');
  const [formAdminSenha, setFormAdminSenha] = useState('');
  const [formAdminPin, setFormAdminPin] = useState('');
  const [formAdminTelefone, setFormAdminTelefone] = useState('');
  const [mostrarSenhaAdmin, setMostrarSenhaAdmin] = useState(false);
  const [carregandoAdminEdicao, setCarregandoAdminEdicao] = useState(false);

  // Guia / Aba Ativa no Modal de Empresa
  type AbaModalEmpresa = 'empresa' | 'endereco' | 'plano' | 'modulos' | 'admin';
  const [abaAtivaModal, setAbaAtivaModal] = useState<AbaModalEmpresa>('empresa');

  // Modal de Credenciais de Acesso da Empresa Criada / Atualizada
  const [credenciaisModal, setCredenciaisModal] = useState<{
    empresa: Empresa;
    usuarioAdmin?: any;
    credenciais: {
      nome: string;
      login: string;
      email: string;
      senha: string;
      pinAcesso: string;
      perfil: string;
      cargo: string;
      empresaNome: string;
      empresaCnpj: string;
      empresaId: string;
    };
  } | null>(null);

  const [copiadoFeedback, setCopiadoFeedback] = useState(false);
  const [toastMensagem, setToastMensagem] = useState<string | null>(null);

  // Status de Consulta Externa
  const [consultandoCnpj, setConsultandoCnpj] = useState(false);
  const [consultandoCep, setConsultandoCep] = useState(false);
  const [cnpjInfo, setCnpjInfo] = useState<{ situacao?: string; cnae?: string; abertura?: string } | null>(null);
  const [erroCnpj, setErroCnpj] = useState<string | null>(null);

  const gerarSenhaForte = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    let pass = '';
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pass;
  };

  const gerarSenhaAleatoria = () => {
    const pass = gerarSenhaForte();
    setFormAdminSenha(pass);
    const pin = Math.floor(1000 + Math.random() * 9000).toString();
    setFormAdminPin(pin);
  };

  const abrirModalNovo = () => {
    setEmpresaEditando(null);
    setFormRazaoSocial('');
    setFormNomeFantasia('');
    setFormCnpj('');
    setFormTelefone('');
    setFormEmail('');
    setFormCep('');
    setFormCidade('São Paulo');
    setFormEstado('SP');
    setFormEndereco('');
    setFormNumero('');
    setFormBairro('');
    setFormComplemento('');
    setFormPlano('PRO');
    setFormStatus('ATIVO');
    setFormLimiteUsuarios(10);
    setFormLimitePedidosMes(5000);
    setFormValorMensalidade(199);
    setFormObservacoes('');
    setFormSlug('');
    setFormLogoUrl('');
    setFormCorTema('#1d4ed8');
    setFormChavePix('');
    setFormWebhookWhatsappUrl('');
    setFormAssinaturaStatus('ATIVA');
    setFormProximoVencimento('');
    setFormModulosAtivos([...PLANOS_PRESETS.PRO.modulos]);
    
    // Reset Admin Inicial com senha forte gerada aleatoriamente
    setFormAdminNome('');
    setFormAdminLogin('');
    setFormAdminEmail('');
    setFormAdminSenha(gerarSenhaForte());
    setFormAdminPin(Math.floor(1000 + Math.random() * 9000).toString());
    setFormAdminTelefone('');
    setMostrarSenhaAdmin(true);

    setCnpjInfo(null);
    setErroCnpj(null);
    setAbaAtivaModal('empresa');
    setModalAberto(true);
  };

  const abrirModalEdicao = async (emp: Empresa, abaInicial: AbaModalEmpresa = 'empresa') => {
    setEmpresaEditando(emp);
    setAbaAtivaModal(abaInicial);
    setFormRazaoSocial(emp.razaoSocial || emp.nomeFantasia);
    setFormNomeFantasia(emp.nomeFantasia);
    setFormCnpj(emp.cnpj);
    setFormTelefone(emp.telefone || '');
    setFormEmail(emp.email || '');
    setFormCep(emp.cep || '');
    setFormCidade(emp.cidade || 'São Paulo');
    setFormEstado(emp.estado || 'SP');
    setFormEndereco(emp.endereco || '');
    setFormNumero(emp.numero || '');
    setFormBairro(emp.bairro || '');
    setFormComplemento(emp.complemento || '');
    setFormPlano(emp.plano || 'PRO');
    setFormStatus(emp.status || 'ATIVO');
    setFormLimiteUsuarios(emp.limiteUsuarios || 10);
    setFormLimitePedidosMes(emp.limitePedidosMes || 5000);
    setFormValorMensalidade(emp.valorMensalidade || 199);
    setFormObservacoes(emp.observacoes || '');
    setFormSlug(emp.slug || '');
    setFormLogoUrl(emp.configuracoes?.logoUrl || '');
    setFormCorTema(emp.configuracoes?.corTema || '#1d4ed8');
    setFormChavePix(emp.chavePix || '');
    setFormWebhookWhatsappUrl(emp.webhookWhatsappUrl || '');
    setFormAssinaturaStatus(emp.assinaturaStatus || (emp.status === 'ATIVO' ? 'ATIVA' : 'SUSPENSA'));
    setFormProximoVencimento(emp.proximoVencimento ? String(emp.proximoVencimento).slice(0, 10) : '');
    setFormModulosAtivos(resolverModulosAtivosEmpresa(emp));
    setCnpjInfo(null);
    setErroCnpj(null);

    // Carrega dados atuais do Administrador Master desta empresa
    const cleanFantasia = emp.nomeFantasia.toLowerCase().replace(/[^a-z0-9]/g, '');
    const emailSugestao = emp.email?.includes('@') ? emp.email : `admin@${cleanFantasia || emp.id}.com.br`;
    setFormAdminNome(`Admin ${emp.nomeFantasia}`);
    setFormAdminLogin(emailSugestao);
    setFormAdminEmail(emailSugestao);
    setFormAdminSenha(''); // Vazio por padrão na edição: indica manter a mesma se não preenchido
    setFormAdminPin('');
    setFormAdminTelefone(emp.telefone || '');
    setMostrarSenhaAdmin(false);

    setModalAberto(true);

    if (adminFetchAbortRef.current) {
      adminFetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    adminFetchAbortRef.current = controller;

    try {
      setCarregandoAdminEdicao(true);
      const token = localStorage.getItem('delivery_auth_token');
      const res = await fetch(`/api/empresas/${emp.id}/admin`, {
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(usuarioSuperAdmin?.id ? { 'x-user-id': usuarioSuperAdmin.id } : {}),
        },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.usuario) {
          if (json.usuario.nome) setFormAdminNome(json.usuario.nome);
          const emailEncontrado = json.usuario.email || (json.usuario.login?.includes('@') ? json.usuario.login : '');
          if (emailEncontrado) {
            setFormAdminEmail(emailEncontrado);
            setFormAdminLogin(emailEncontrado);
          } else if (json.usuario.login) {
            setFormAdminLogin(json.usuario.login);
          }
          if (json.usuario.telefone) setFormAdminTelefone(json.usuario.telefone);
          if (json.usuario.pinAcesso) setFormAdminPin(json.usuario.pinAcesso);
        }
      }
    } catch (e) {
      console.warn('Não foi possível carregar dados do admin:', e);
    } finally {
      setCarregandoAdminEdicao(false);
    }
  };

  const handleConsultarCnpjEmpresa = async (cnpjParam?: string) => {
    const raw = cnpjParam || formCnpj;
    const clean = apenasDigitos(raw);
    if (clean.length !== 14) {
      return;
    }

    try {
      setConsultandoCnpj(true);
      setCnpjInfo(null);
      setErroCnpj(null);
      const res = await consultarCnpj(clean);

      setFormCnpj(res.cnpjFormatado);
      if (res.razaoSocial) setFormRazaoSocial(res.razaoSocial);
      if (res.nomeFantasia) setFormNomeFantasia(res.nomeFantasia);
      if (res.telefone) setFormTelefone(formatarTelefone(res.telefone));
      if (res.email) setFormEmail(res.email);
      if (res.cepFormatado) setFormCep(res.cepFormatado);
      if (res.logradouro) setFormEndereco(res.logradouro);
      if (res.numero) setFormNumero(res.numero);
      if (res.complemento) setFormComplemento(res.complemento);
      if (res.bairro) setFormBairro(res.bairro);
      if (res.cidade) setFormCidade(res.cidade);
      if (res.estado) setFormEstado(res.estado);

      // Preenche sugestões para o Administrador Inicial caso ainda estejam vazios
      if (!formAdminNome) {
        setFormAdminNome(`Administrador - ${res.nomeFantasia || res.razaoSocial || 'Empresa'}`);
      }
      if (!formAdminEmail && res.email) {
        setFormAdminEmail(res.email);
      }
      if (!formAdminTelefone && res.telefone) {
        setFormAdminTelefone(formatarTelefone(res.telefone));
      }
      if (!formAdminLogin) {
        const cleanNome = (res.nomeFantasia || res.razaoSocial || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        setFormAdminLogin(cleanNome ? `admin_${cleanNome}` : 'admin');
      }

      setCnpjInfo({
        situacao: res.situacao,
        cnae: res.cnae,
        abertura: res.abertura,
      });
      setErroCnpj(null);
    } catch (err: any) {
      const msg = err.message || 'CNPJ não localizado na Receita Federal.';
      setErroCnpj(msg);
      setCnpjInfo(null);
    } finally {
      setConsultandoCnpj(false);
    }
  };

  const handleConsultarCepEmpresa = async (cepParam?: string) => {
    const raw = cepParam || formCep;
    const clean = apenasDigitos(raw);
    if (clean.length !== 8) {
      if (!cepParam) toast.aviso('Informe um CEP com 8 dígitos.');
      return;
    }

    try {
      setConsultandoCep(true);
      const res = await consultarCep(clean);
      setFormCep(res.cepFormatado);
      if (res.localizado === false) {
        toast.aviso(res.mensagem || 'CEP não localizado nos Correios. Preencha os campos manualmente.');
        return;
      }
      if (res.logradouro) setFormEndereco(res.logradouro);
      if (res.bairro) setFormBairro(res.bairro);
      if (res.cidade) setFormCidade(res.cidade);
      if (res.estado) setFormEstado(res.estado);
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao consultar CEP. Preencha os campos manualmente.');
    } finally {
      setConsultandoCep(false);
    }
  };

  const gerarSlugEmpresa = (nome: string) =>
    nome
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const copiarLinkLoja = async (slug: string) => {
    const clean = slug.trim();
    if (!clean) return;
    const url = `${window.location.origin}/${clean}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.sucesso(`Link copiado: /${clean}`);
    } catch {
      toast.aviso(`Copie manualmente: ${url}`);
    }
  };

  const comprimirLogoSeNecessario = async (file: File): Promise<string> => {
    const dataUrlOriginal = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
      reader.readAsDataURL(file);
    });

    // SVGs e imagens pequenas (até 300 KB) são enviadas sem recompressão
    if (file.type === 'image/svg+xml' || file.size <= 300 * 1024) {
      return dataUrlOriginal;
    }

    return new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrlOriginal);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const targetType = file.type === 'image/png' ? 'image/png' : 'image/webp';
        let compressed = canvas.toDataURL(targetType, 0.85);
        // Se PNG ainda ficar grande (> 1.5MB em base64), converte para WebP com transparência
        if (compressed.length > 1.5 * 1024 * 1024) {
          compressed = canvas.toDataURL('image/webp', 0.82);
        }
        resolve(compressed.length < dataUrlOriginal.length ? compressed : dataUrlOriginal);
      };
      img.onerror = () => resolve(dataUrlOriginal);
      img.src = dataUrlOriginal;
    });
  };

  const handleUploadLogoArquivo = async (file: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.erro('O logotipo deve ter no máximo 5 MB.');
      return;
    }
    setEnviandoLogo(true);
    try {
      const dataUrl = await comprimirLogoSeNecessario(file);

      const res = await fetch('/api/superadmin/empresas/logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, empresaId: empresaEditando?.id || 'nova' }),
      });
      const rawText = await res.text();
      let json: any = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = {};
      }
      if (!res.ok) {
        throw new Error(
          json?.error ||
            (res.status === 413
              ? 'Imagem muito grande para envio. Tente uma imagem menor ou otimizada.'
              : 'Falha ao enviar logotipo.')
        );
      }
      if (json.logoUrl) {
        setFormLogoUrl(json.logoUrl);
        toast.sucesso(
          json.hospedada
            ? 'Logotipo salvo no Supabase Storage!'
            : 'Logotipo carregado (armazenamento local).'
        );
      }
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao enviar logotipo.');
    } finally {
      setEnviandoLogo(false);
    }
  };

  const handleHospedarLogoUrl = async () => {
    const raw = formLogoUrl.trim();
    if (!/^https?:\/\//i.test(raw)) {
      toast.aviso('Informe uma URL http:// ou https:// válida para hospedar no Supabase.');
      return;
    }
    setEnviandoLogo(true);
    try {
      const res = await fetch('/api/superadmin/empresas/logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw, empresaId: empresaEditando?.id || 'nova' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Falha ao hospedar logotipo.');
      if (json.logoUrl) {
        setFormLogoUrl(json.logoUrl);
        toast.sucesso(
          json.hospedada
            ? 'Logotipo importado e salvo no Supabase Storage!'
            : 'URL mantida (Storage indisponível).'
        );
      }
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao hospedar logotipo.');
    } finally {
      setEnviandoLogo(false);
    }
  };

  const handleSubmeterForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNomeFantasia.trim() || !formCnpj.trim()) {
      toast.aviso('Preencha pelo menos o Nome Fantasia e o CNPJ da empresa.');
      return;
    }

    // Validação do E-mail de Acesso do Administrador Master (Supabase Auth)
    const cleanFantasia = formNomeFantasia.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const emailAdminFinal = (
      formAdminEmail.trim() ||
      formEmail.trim() ||
      formAdminLogin.trim() ||
      `admin@${cleanFantasia || 'empresa'}.com.br`
    ).toLowerCase();

    if (formAdminSenha.trim() && formAdminSenha.trim().length < 6) {
      await priorityAlert({
        titulo: 'Senha Muito Curta',
        mensagem: 'A senha do administrador deve ter pelo menos 6 caracteres.',
        nivel: 'alerta',
      });
      setAbaAtivaModal('admin');
      return;
    }

    if ((!emailAdminFinal || !emailAdminFinal.includes('@') || !emailAdminFinal.includes('.'))) {
      await priorityAlert({
        titulo: 'E-mail de Acesso Obrigatório',
        mensagem:
          'O login do sistema exige um e-mail válido para autenticação no Supabase Auth (ex: admin@empresa.com.br ou contato@dominio.com). Por favor, preencha o E-mail de Acesso na aba "Acesso Master".',
        nivel: 'alerta',
      });
      setAbaAtivaModal('admin');
      return;
    }

    const docDigitos = apenasDigitos(formCnpj);
    if (docDigitos.length === 11 && !validarCpf(docDigitos)) {
      await priorityAlert({ titulo: 'CPF Inválido', mensagem: 'Confira os dígitos do CPF informado.', nivel: 'alerta' });
      setAbaAtivaModal('empresa');
      return;
    }
    if (docDigitos.length === 14 && !validarCnpj(docDigitos)) {
      await priorityAlert({ titulo: 'CNPJ Inválido', mensagem: 'Confira os dígitos do CNPJ informado.', nivel: 'alerta' });
      setAbaAtivaModal('empresa');
      return;
    }

    setSalvando(true);
    try {
      const slugLimpo = formSlug
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');

      const payload: any = {
        id: empresaEditando?.id,
        razaoSocial: formRazaoSocial.trim() || formNomeFantasia.trim(),
        nomeFantasia: formNomeFantasia.trim(),
        cnpj: formCnpj.trim(),
        telefone: formTelefone.trim(),
        email: formEmail.trim().toLowerCase(),
        cep: formCep.trim(),
        cidade: formCidade.trim(),
        estado: formEstado.trim(),
        endereco: formEndereco.trim(),
        numero: formNumero.trim(),
        bairro: formBairro.trim(),
        complemento: formComplemento.trim(),
        plano: formPlano,
        status: formStatus,
        limiteUsuarios: Number(formLimiteUsuarios),
        limitePedidosMes: Number(formLimitePedidosMes),
        valorMensalidade: Number(formValorMensalidade),
        observacoes: formObservacoes.trim(),
        slug: slugLimpo || undefined,
        chavePix: formChavePix.trim() || undefined,
        webhookWhatsappUrl: formWebhookWhatsappUrl.trim() || undefined,
        assinaturaStatus: formAssinaturaStatus,
        proximoVencimento: formProximoVencimento || undefined,
        configuracoes: {
          ...(empresaEditando?.configuracoes || {}),
          logoUrl: formLogoUrl.trim() || '',
          corTema: formCorTema || '#1d4ed8',
        },
        modulosAtivos: normalizarModulosComDependencias(formModulosAtivos),
      };

      if (!empresaEditando) {
        const senhaGerada = formAdminSenha.trim() || gerarSenhaForte();
        if (senhaGerada.length < 6) {
          throw new Error('A senha inicial do administrador deve conter pelo menos 6 caracteres.');
        }
        payload.adminInicial = {
          nome: formAdminNome.trim() || `Admin ${formNomeFantasia.trim()}`,
          login: emailAdminFinal,
          email: emailAdminFinal,
          senha: senhaGerada,
          pinAcesso: formAdminPin.trim() || Math.floor(1000 + Math.random() * 9000).toString(),
          telefone: formAdminTelefone.trim() || formTelefone.trim(),
        };
      } else {
        if (formAdminSenha.trim() && formAdminSenha.trim().length < 6) {
          throw new Error('A nova senha do administrador deve conter pelo menos 6 caracteres.');
        }
        // Na edição, envia dados do admin se houver alterações ou nova senha informada
        payload.adminData = {
          nome: formAdminNome.trim() || `Admin ${formNomeFantasia.trim()}`,
          login: emailAdminFinal,
          email: emailAdminFinal,
          senha: formAdminSenha.trim() || undefined, // undefined se vazio para não sobrescrever
          pinAcesso: formAdminPin.trim() || undefined,
          telefone: formAdminTelefone.trim() || formTelefone.trim(),
        };
      }

      const res = await onSalvarEmpresa(payload);
      setModalAberto(false);
      setToastMensagem(empresaEditando ? `Dados da empresa "${formNomeFantasia.trim()}" gravados com sucesso!` : `Empresa "${formNomeFantasia.trim()}" cadastrada com sucesso!`);
      setTimeout(() => setToastMensagem(null), 4000);

      if (res?.credenciais && (!empresaEditando || Boolean(formAdminSenha.trim()))) {
        setCredenciaisModal({
          empresa: res.empresa || res,
          usuarioAdmin: res.usuarioAdmin,
          credenciais: res.credenciais,
        });
      }
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Salvar Empresa',
        mensagem: err.message || 'Erro ao salvar dados da empresa',
        nivel: 'critico',
      });
    } finally {
      setSalvando(false);
    }
  };

  const gerarTextoCredenciais = (cred: any) => {
    const urlSistema = window.location.origin;
    const emailLogin = cred.email || cred.login;
    return `🚀 *ACESSO AO SISTEMA DELIVERY & CONVENIÊNCIA*

Olá *${cred.nome}*, seu acesso de Administrador Master para a empresa *${cred.empresaNome}* foi liberado com sucesso!

📍 *Dados da Conta:*
• *Empresa:* ${cred.empresaNome} (CNPJ: ${cred.empresaCnpj})
• *Perfil:* Administrador Master
• *Painel de Acesso:* ${urlSistema}

🔑 *Credenciais de Acesso (Supabase Auth):*
• *E-mail de Login:* ${emailLogin}
• *Senha Inicial:* ${cred.senha}
• *PIN Rápido (PDV/Balcão):* ${cred.pinAcesso}

💡 *Primeiros Passos:*
1. Acesse o endereço acima no navegador do seu computador ou celular.
2. Faça login com seu e-mail (*${emailLogin}*) e a senha informada.
3. No painel, você já pode emitir pedidos, gerenciar seu estoque de gás/água, cadastrar entregadores e configurar taxas de entrega.

Em caso de dúvidas, estamos à disposição!`;
  };

  const adminFetchAbortRef = useRef<AbortController | null>(null);

  const handleCopiarCredenciais = async (cred: any) => {
    const texto = gerarTextoCredenciais(cred);
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoFeedback(true);
    } catch {
      toast.aviso('Não foi possível copiar automaticamente neste navegador.');
    }
    setTimeout(() => setCopiadoFeedback(false), 3000);
  };

  const handleEnviarWhatsApp = (cred: any) => {
    const tel = formAdminTelefone || formTelefone || cred.telefone || '';
    const numLimpo = apenasDigitos(tel);
    const texto = encodeURIComponent(gerarTextoCredenciais(cred));
    const url = numLimpo ? `https://wa.me/55${numLimpo}?text=${texto}` : `https://wa.me/?text=${texto}`;
    window.open(url, '_blank');
  };

  const handleToggleStatus = async (emp: Empresa) => {
    const novoStatus: StatusEmpresa = emp.status === 'ATIVO' ? 'BLOQUEADO' : 'ATIVO';
    try {
      await onSalvarEmpresa({ id: emp.id, status: novoStatus });
      toast.sucesso(`Status da empresa "${emp.nomeFantasia}" alterado para ${novoStatus}.`);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Alterar Status',
        mensagem: err.message || 'Erro ao alterar status da empresa',
        nivel: 'critico',
      });
    }
  };

  const handleExcluir = async (id: string, nome: string) => {
    const confirmado = await confirmDialog({
      titulo: `Excluir Empresa "${nome}"?`,
      mensagem: `Tem certeza que deseja excluir permanentemente a empresa "${nome}"? Todos os dados vinculados serão perdidos.`,
      textoConfirmar: 'Sim, Excluir Permanentemente',
      variante: 'perigo',
    });
    if (confirmado) {
      setExcluindoId(id);
      try {
        await onExcluirEmpresa(id);
        toast.sucesso(`Empresa "${nome}" excluída.`);
      } catch (err: any) {
        await priorityAlert({
          titulo: 'Erro ao Excluir Empresa',
          mensagem: err.message || 'Erro ao excluir empresa',
          nivel: 'critico',
        });
      } finally {
        setExcluindoId(null);
      }
    }
  };

  // Filtros
  const empresasFiltradas = empresas.filter((e) => {
    const matchBusca =
      !busca.trim() ||
      e.nomeFantasia.toLowerCase().includes(busca.toLowerCase()) ||
      e.razaoSocial.toLowerCase().includes(busca.toLowerCase()) ||
      e.cnpj.includes(busca) ||
      e.cidade.toLowerCase().includes(busca.toLowerCase()) ||
      e.email.toLowerCase().includes(busca.toLowerCase());

    const matchPlano = filtroPlano === 'TODOS' || e.plano === filtroPlano;
    const matchStatus = filtroStatus === 'TODOS' || e.status === filtroStatus;

    return matchBusca && matchPlano && matchStatus;
  });

  // Estatísticas do Painel (calculadas com dados reais do backend + empresas)
  const totalEmpresas = empresas.length;
  const empresasAtivas = empresas.filter((e) => e.status === 'ATIVO').length;
  const mrrBrutoCalculado =
    metricasSaas?.mrrBruto ??
    empresas.filter((e) => e.status === 'ATIVO').reduce((acc, e) => acc + (e.valorMensalidade || 0), 0);
  const mrrLiquidoCalculado =
    metricasSaas?.mrrLiquido ??
    empresas
      .filter((e) => e.status === 'ATIVO' && e.assinaturaStatus !== 'TRIAL' && e.assinaturaStatus !== 'SUSPENSA')
      .reduce((acc, e) => acc + (e.valorMensalidade || 0), 0);
  const totalPedidosSaaS =
    metricasSaas?.totalPedidosRealizados ??
    empresas.reduce((acc, e) => acc + (e.totalPedidosRealizados || 0), 0);
  const trialsAtivosCount =
    metricasSaas?.trialsAtivos ?? empresas.filter((e) => e.assinaturaStatus === 'TRIAL').length;
  const taxaConversaoTrials = metricasSaas?.taxaConversaoTrials ?? 0;
  const faturasEmAbertoOuAtraso = resumoFaturas.qtdAtrasadas + resumoFaturas.qtdPendentes;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950">
      {/* Top Header Super Admin */}
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-40 px-4 sm:px-6 py-3.5 shadow-xl">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <img
              src="https://phofwpyxbeulodrzfdjq.supabase.co/storage/v1/object/public/imagens_app/movedelivery_logo.png"
              alt="MoveDelivery"
              className="h-11 w-auto max-w-[150px] object-contain shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-black text-white tracking-tight flex items-center gap-1.5">
                  <span className="text-amber-400 font-bold">Painel Super Admin</span>
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Criador do Sistema
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Gestão Global de Empresas Clientes & Acesso Direto com Permissão Total
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => {
                onRecarregar();
                carregarComercializacao();
              }}
              title="Atualizar Dados"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors border border-slate-700"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={abrirModalNovo}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Empresa / Cliente</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-red-950/60 hover:text-red-300 text-slate-400 font-bold text-xs border border-slate-700 transition-all flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex-1 space-y-6">
        {/* Toast / Feedback de Sucesso */}
        {toastMensagem && (
          <div className="p-4 bg-emerald-950/80 border border-emerald-500/50 rounded-2xl flex items-center justify-between text-emerald-200 text-sm shadow-xl animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="font-bold text-white">{toastMensagem}</p>
                <p className="text-xs text-emerald-400/80">Dados gravados e sincronizados com sucesso no sistema.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToastMensagem(null)}
              className="p-1.5 rounded-lg hover:bg-emerald-900/50 text-emerald-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPI Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Empresas Cadastradas</span>
              <Building2 className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white">{totalEmpresas}</div>
            <p className="text-[11px] text-emerald-400 font-semibold mt-1">
              {empresasAtivas} empresas ativas
            </p>
          </div>

          <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">MRR Líquido Real</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-emerald-400">
              R$ {mrrLiquidoCalculado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Bruto: R$ {mrrBrutoCalculado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (exclui trials)
            </p>
          </div>

          <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Pedidos Transacionados</span>
              <TrendingUp className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-amber-300">
              {totalPedidosSaaS.toLocaleString('pt-BR')}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Pedidos reais válidos na plataforma</p>
          </div>

          <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Conversão Trials & Risco</span>
              <ShieldCheck className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-purple-300">
              {taxaConversaoTrials}%
            </div>
            <p className="text-[11px] text-slate-300 mt-1">
              {trialsAtivosCount} em trial •{' '}
              <span className={resumoFaturas.qtdAtrasadas > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
                {resumoFaturas.qtdAtrasadas} fatura(s) atrasada(s)
              </span>
            </p>
          </div>
        </div>

        {/* Seletor de Visão Comercial SaaS */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 border border-slate-800 p-1.5 rounded-2xl w-fit">
          <button
            type="button"
            onClick={() => setVisaoHub('empresas')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              visaoHub === 'empresas'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Empresas ({empresas.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVisaoHub('upgrades');
              carregarComercializacao();
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              visaoHub === 'upgrades'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Solicitações de Upgrade</span>
            {solicitacoesUpgrade.filter((s) => s.status === 'PENDENTE').length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                {solicitacoesUpgrade.filter((s) => s.status === 'PENDENTE').length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setVisaoHub('faturas');
              carregarComercializacao();
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              visaoHub === 'faturas'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Faturas & Dunning</span>
            {faturasEmAbertoOuAtraso > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  resumoFaturas.qtdAtrasadas > 0 ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
                }`}
              >
                {faturasEmAbertoOuAtraso}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setVisaoHub('billing');
              carregarComercializacao();
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              visaoHub === 'billing'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Billing & Webhook ({billingEventos.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setVisaoHub('permissoes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              visaoHub === 'permissoes'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Matriz de Permissões</span>
          </button>
        </div>

        {visaoHub === 'permissoes' && <MatrizPermissoes empresas={empresas} />}

        {visaoHub === 'faturas' && (
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-amber-400" />
                  <span>Gestão de Faturas SaaS & Inadimplência (Dunning)</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Recebido:{' '}
                  <strong className="text-emerald-400">
                    R$ {resumoFaturas.totalRecebido.toFixed(2).replace('.', ',')}
                  </strong>{' '}
                  • Pendente:{' '}
                  <strong className="text-amber-300">
                    R$ {resumoFaturas.totalPendente.toFixed(2).replace('.', ',')}
                  </strong>{' '}
                  • Em atraso:{' '}
                  <strong className="text-rose-400">
                    R$ {resumoFaturas.totalAtrasado.toFixed(2).replace('.', ',')}
                  </strong>
                </p>
              </div>

              {/* Controles de Dunning */}
              <div className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-2xl p-2 text-xs">
                <label className="flex items-center gap-1.5 text-slate-300">
                  <span>Carência (dias):</span>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={diasCarenciaDunning}
                    onChange={(e) => setDiasCarenciaDunning(Math.max(0, Number(e.target.value) || 0))}
                    className="w-14 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white text-center font-mono font-bold"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={suspenderAposCarencia}
                    onChange={(e) => setSuspenderAposCarencia(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  <span>Suspender após carência</span>
                </label>
                <button
                  type="button"
                  disabled={executandoDunning}
                  onClick={handleExecutarDunning}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black flex items-center gap-1.5 cursor-pointer"
                >
                  {executandoDunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>Verificar Inadimplência</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                {(['TODOS', 'PENDENTE', 'ATRASADA', 'PAGA'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFiltroStatusFatura(st)}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                      filtroStatusFatura === st
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {st === 'TODOS' ? 'Todas' : st}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={carregarComercializacao}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoComercializacao ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>

            {(() => {
              const listaFiltrada = faturasSaas.filter(
                (f) => filtroStatusFatura === 'TODOS' || f.status === filtroStatusFatura
              );
              return (
                <DataTable
                  rows={listaFiltrada}
                  rowKey={(fat) => fat.id}
                  exportFilename="faturas-saas"
                  emptyMessage="Nenhuma fatura encontrada para o filtro selecionado."
                  columns={[
                    {
                      key: 'empresa',
                      label: 'Empresa',
                      getter: (fat) => fat.empresaNome,
                      tdClassName: 'font-bold text-slate-900 dark:text-white',
                      render: (fat) => fat.empresaNome,
                    },
                    {
                      key: 'competencia',
                      label: 'Competência',
                      getter: (fat) => fat.competencia,
                      tdClassName: 'font-mono text-slate-600 dark:text-slate-300',
                      render: (fat) => fat.competencia,
                    },
                    {
                      key: 'vencimento',
                      label: 'Vencimento',
                      type: 'date',
                      getter: (fat) => fat.vencimento,
                      tdClassName: 'font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap',
                      render: (fat) => new Date(`${fat.vencimento.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR'),
                    },
                    {
                      key: 'valor',
                      label: 'Valor',
                      type: 'currency',
                      align: 'right',
                      getter: (fat) => Number(fat.valor) || 0,
                      tdClassName: 'font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap',
                      render: (fat) => `R$ ${fat.valor.toFixed(2).replace('.', ',')}`,
                    },
                    {
                      key: 'status',
                      label: 'Status',
                      getter: (fat) => fat.status,
                      render: (fat) => (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                            fat.status === 'PAGA'
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                              : fat.status === 'ATRASADA'
                              ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40'
                          }`}
                        >
                          {fat.status}
                        </span>
                      ),
                    },
                    {
                      key: 'acoes',
                      label: 'Ações',
                      align: 'right',
                      filterable: false,
                      exportable: false,
                      render: (fat) =>
                        fat.status !== 'PAGA' && fat.status !== 'CANCELADA' ? (
                          <button
                            type="button"
                            disabled={confirmandoFaturaId === fat.id}
                            onClick={() => handleConfirmarFaturaSaas(fat)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            {confirmandoFaturaId === fat.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Confirmar Pagamento</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {fat.pagoEm ? `Pago ${new Date(fat.pagoEm).toLocaleDateString('pt-BR')}` : 'Quitada'}
                          </span>
                        ),
                    },
                  ] as DataTableColumn<any>[]}
                />
              );
            })()}
          </div>
        )}

        {visaoHub === 'upgrades' && (
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>Fila de Solicitações de Upgrade & Add-ons</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Pedidos enviados diretamente pelos administradores dos tenants em "Meu Plano"
                </p>
              </div>
              <button
                type="button"
                onClick={carregarComercializacao}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoComercializacao ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>

            {solicitacoesUpgrade.length === 0 ? (
              <div className="p-10 text-center border border-dashed border-slate-700 rounded-2xl text-slate-400 text-xs">
                Nenhuma solicitação de upgrade recebida até o momento.
              </div>
            ) : (
              <div className="space-y-3">
                {solicitacoesUpgrade.map((sol) => (
                  <div
                    key={sol.id}
                    className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            sol.status === 'APROVADA'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : sol.status === 'RECUSADA'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}
                        >
                          {sol.status}
                        </span>
                        <strong className="text-sm text-white">{sol.empresaNome}</strong>
                        <span className="text-slate-400">
                          • Solicitante: {sol.usuarioSolicitanteNome || 'Admin'}
                        </span>
                        <span className="text-slate-500">
                          • {new Date(sol.criadoEm).toLocaleString('pt-BR')}
                        </span>
                      </div>

                      <div className="text-slate-300">
                        Módulos solicitados ({sol.modulosDesejados.length}):{' '}
                        <span className="text-amber-300 font-bold">
                          {sol.modulosDesejados
                            .map((c) => obterModuloCatalogo(c)?.nomeCurto || c)
                            .join(', ')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                        <span>
                          Atual: <strong className="text-slate-200">R$ {sol.valorAtual.toFixed(2)}</strong>
                        </span>
                        <span>→</span>
                        <span>
                          Novo estimado:{' '}
                          <strong className="text-emerald-400">R$ {sol.valorEstimado.toFixed(2)}/mês</strong>
                        </span>
                        {sol.contatoWhatsApp && <span>• WhatsApp: {sol.contatoWhatsApp}</span>}
                      </div>

                      {sol.observacao && (
                        <p className="text-[11px] text-slate-400 italic">"{sol.observacao}"</p>
                      )}
                    </div>

                    {sol.status === 'PENDENTE' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={processandoUpgradeId === sol.id}
                          onClick={() => handleAprovarSolicitacao(sol)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aprovar & Ativar</span>
                        </button>
                        <button
                          type="button"
                          disabled={processandoUpgradeId === sol.id}
                          onClick={() => handleRecusarSolicitacao(sol)}
                          className="px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-700 text-rose-200 font-bold cursor-pointer disabled:opacity-50"
                        >
                          Recusar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {visaoHub === 'billing' && (
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span>Auditoria de Cobrança Recorrente & Webhook</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Endpoint: <code className="text-amber-300">POST /api/billing/webhook</code> (header{' '}
                  <code className="text-slate-200">x-billing-secret</code> ou{' '}
                  <code className="text-slate-200">asaas-access-token</code>)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-black border ${
                    webhookConfigurado
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {webhookConfigurado
                    ? 'BILLING_WEBHOOK_SECRET configurado'
                    : 'BILLING_WEBHOOK_SECRET ausente (fail-closed)'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(`${window.location.origin}/api/billing/webhook`);
                      toast.sucesso('URL do webhook copiada!');
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar URL</span>
                </button>
              </div>
            </div>

            {billingEventos.length === 0 ? (
              <div className="p-10 text-center border border-dashed border-slate-700 rounded-2xl text-slate-400 text-xs">
                Nenhum evento de trial, upgrade ou webhook registrado ainda.
              </div>
            ) : (
              <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {billingEventos.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.2 rounded-full text-[10px] font-black ${
                            ev.status === 'PROCESSADO'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : ev.status === 'IGNORADO'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {ev.status}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-blue-300">{ev.tipoEvento}</span>
                        <span className="text-slate-400">({ev.provedor})</span>
                        {ev.empresaNome && <strong className="text-white">• {ev.empresaNome}</strong>}
                      </div>
                      <p className="text-slate-300">{ev.resumo}</p>
                    </div>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {new Date(ev.criadoEm).toLocaleString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {visaoHub === 'empresas' && (
          <>
        {/* Filter and Search Bar */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md">
          <div className="relative w-full sm:w-80">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, CNPJ, cidade ou email..."
              className="w-full pl-9 pr-3.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-500 text-[11px] px-2 font-bold">Plano:</span>
              {(['TODOS', 'BASICO', 'PRO', 'ENTERPRISE'] as const).map((plano) => (
                <button
                  key={plano}
                  type="button"
                  onClick={() => setFiltroPlano(plano)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all ${
                    filtroPlano === plano
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {plano === 'TODOS' ? 'Todos' : plano}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-500 text-[11px] px-2 font-bold">Status:</span>
              {(['TODOS', 'ATIVO', 'BLOQUEADO'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFiltroStatus(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all ${
                    filtroStatus === st
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st === 'TODOS' ? 'Todos' : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Empresas Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <span>
              Exibindo <strong className="text-white">{empresasFiltradas.length}</strong> de{' '}
              {empresas.length} empresas cadastradas
            </span>
            <span className="text-amber-400 font-semibold flex items-center gap-1">
              <Crown className="w-3.5 h-3.5" />
              Clique em "Acessar Sistema" para entrar como administrador total
            </span>
          </div>

          {carregando && empresas.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 space-y-3">
              <Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto" />
              <p className="text-sm font-bold text-slate-300">Carregando empresas cadastradas no Supabase...</p>
            </div>
          ) : empresasFiltradas.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-500 space-y-3">
              <Building2 className="w-12 h-12 text-slate-600 mx-auto opacity-50" />
              <p className="text-sm font-bold text-slate-400">Nenhuma empresa encontrada com os filtros atuais.</p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onRecarregar}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 transition-all"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Recarregar do Supabase</span>
                </button>
                <button
                  type="button"
                  onClick={abrirModalNovo}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition-all"
                >
                  Cadastrar Nova Empresa
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {empresasFiltradas.map((emp) => {
                const isBloqueado = emp.status === 'BLOQUEADO';

                return (
                  <div
                    key={emp.id}
                    className={`bg-slate-900/90 border rounded-2xl p-5 shadow-xl transition-all flex flex-col justify-between hover:border-slate-700 ${
                      isBloqueado ? 'border-red-800/60 bg-red-950/10' : 'border-slate-800'
                    }`}
                  >
                    <div>
                      {/* Card Top: Logo, Nome Fantasia & Badges */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {emp.configuracoes?.logoUrl ? (
                            <img
                              src={emp.configuracoes.logoUrl}
                              alt={emp.nomeFantasia}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-700 bg-slate-950 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                              <Building2 className="w-5 h-5 text-amber-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="text-base font-black text-white truncate">
                              {emp.nomeFantasia}
                            </h3>
                            <p className="text-xs text-slate-400 truncate">{emp.razaoSocial}</p>
                            {emp.slug && (
                              <button
                                type="button"
                                onClick={() => copiarLinkLoja(emp.slug!)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 hover:text-amber-300 mt-0.5"
                                title="Copiar link da loja online"
                              >
                                <Globe className="w-3 h-3" />
                                <span>/{emp.slug}</span>
                                <Copy className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                              emp.plano === 'ENTERPRISE'
                                ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                                : emp.plano === 'PRO'
                                ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            }`}
                          >
                            {emp.plano}
                          </span>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                              isBloqueado
                                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            }`}
                          >
                            {emp.status}
                          </span>

                          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-slate-800 text-sky-300 border border-slate-700">
                            {resolverModulosAtivosEmpresa(emp).length}/{CATALOGO_MODULOS.length} módulos
                          </span>

                          {emp.assinaturaStatus && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                                emp.assinaturaStatus === 'TRIAL'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  : emp.assinaturaStatus === 'ATRASADA'
                                  ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                                  : emp.assinaturaStatus === 'SUSPENSA'
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {emp.assinaturaStatus}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Informações Cadastrais */}
                      <div className="space-y-1.5 py-3 border-y border-slate-800/80 text-xs text-slate-300">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500 font-bold w-12">CNPJ:</span>
                          <span className="font-mono text-slate-200">{emp.cnpj}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="truncate">
                            {emp.cidade} - {emp.estado} {emp.endereco ? `• ${emp.endereco}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{emp.telefone || 'Não informado'}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="truncate">{emp.email || 'Não informado'}</span>
                        </div>
                      </div>

                      {/* Métricas do Tenant */}
                      <div className="grid grid-cols-3 gap-2 my-3 p-2.5 bg-slate-950/60 rounded-xl border border-slate-800/60 text-center">
                        <div>
                          <div className="text-[10px] text-slate-500 font-bold uppercase">Mensalidade</div>
                          <div className="text-sm font-black text-emerald-400">
                            R$ {(emp.valorMensalidade || 0).toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 font-bold uppercase">Pedidos</div>
                          <div className="text-sm font-black text-amber-300">
                            {(metricasSaas?.pedidosPorEmpresa?.[emp.id] ?? emp.totalPedidosRealizados ?? 0).toLocaleString('pt-BR')}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 font-bold uppercase">Limites</div>
                          <div className="text-[11px] font-bold text-slate-300">
                            {emp.limiteUsuarios || 10} usr • {emp.limitePedidosMes || 5000} ped
                          </div>
                        </div>
                      </div>

                      {emp.observacoes && (
                        <p className="text-[11px] text-slate-400 italic line-clamp-2 mb-3 bg-slate-950/40 p-2 rounded-lg border border-slate-800/40">
                          "{emp.observacoes}"
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-3 border-t border-slate-800 flex flex-col gap-2">
                      {/* Botão Primário: Acessar como Empresa */}
                      <button
                        type="button"
                        onClick={() => onSelecionarEmpresa(emp)}
                        className="w-full py-2.5 px-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-amber-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
                      >
                        <Crown className="w-4 h-4" />
                        <span>Acessar Sistema da Empresa</span>
                        <ArrowRight className="w-4 h-4 ml-1" />
                      </button>

                      {/* Ações Secundárias */}
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => abrirModalEdicao(emp)}
                          className="flex-1 py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1 border border-slate-700"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => abrirModalEdicao(emp, 'admin')}
                          title="Alterar senha e dados de login do Administrador da empresa"
                          className="py-1.5 px-2 bg-slate-800 hover:bg-amber-950/40 text-amber-300 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1 border border-amber-500/30"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Senha</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(emp)}
                          title={isBloqueado ? 'Desbloquear Empresa' : 'Bloquear Empresa'}
                          className={`p-1.5 rounded-lg border font-bold text-xs transition-colors flex items-center justify-center ${
                            isBloqueado
                              ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300 hover:bg-emerald-900/80'
                              : 'bg-amber-950/60 border-amber-800 text-amber-300 hover:bg-amber-900/80'
                          }`}
                        >
                          {isBloqueado ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          disabled={excluindoId === emp.id}
                          onClick={() => handleExcluir(emp.id, emp.nomeFantasia)}
                          title="Excluir Empresa"
                          className="p-1.5 bg-red-950/40 hover:bg-red-900/80 text-red-300 border border-red-800/80 rounded-lg transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
          </>
        )}
      </main>

      {/* Modal de Cadastro e Edição de Empresa com Abas */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700/80 rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col">
            {/* Header Modal (Fixo) */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <span>{empresaEditando ? 'Editar Empresa / Cliente' : 'Cadastrar Nova Empresa'}</span>
                    {empresaEditando && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                        {empresaEditando.cnpj}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Configuração multi-tenant para cliente da plataforma Delivery
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* TAB NAVIGATION BAR (Fixa) */}
            <div className="px-5 sm:px-6 pt-3 shrink-0">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1.5 bg-slate-950/80 border border-slate-800 rounded-2xl text-xs">
              <button
                type="button"
                onClick={() => setAbaAtivaModal('empresa')}
                className={`py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all ${
                  abaAtivaModal === 'empresa'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span className="truncate">1. Empresa</span>
              </button>

              <button
                type="button"
                onClick={() => setAbaAtivaModal('endereco')}
                className={`py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all ${
                  abaAtivaModal === 'endereco'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span className="truncate">2. Endereço</span>
              </button>

              <button
                type="button"
                onClick={() => setAbaAtivaModal('plano')}
                className={`py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all ${
                  abaAtivaModal === 'plano'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="truncate">3. Plano SaaS</span>
              </button>

              <button
                type="button"
                onClick={() => setAbaAtivaModal('modulos')}
                className={`py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all ${
                  abaAtivaModal === 'modulos'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">4. Módulos</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-black shrink-0 ${
                    abaAtivaModal === 'modulos'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-amber-400'
                  }`}
                >
                  {formModulosAtivos.length}/{CATALOGO_MODULOS.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAbaAtivaModal('admin')}
                className={`py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all col-span-2 sm:col-span-1 ${
                  abaAtivaModal === 'admin'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span className="truncate">5. Acesso Master</span>
              </button>
              </div>
            </div>

            {/* Form Wrapper (Corpo Rolável + Rodapé Fixo) */}
            <form onSubmit={handleSubmeterForm} noValidate className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 text-xs">
              {/* ABA 1: IDENTIFICAÇÃO E CNPJ */}
              {abaAtivaModal === 'empresa' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  {/* Bloco de Consulta Automática por CNPJ */}
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-amber-300 flex items-center gap-1.5 text-xs">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>CNPJ ou CPF da Empresa (Consulta Automática p/ CNPJ)</span>
                      </label>
                      {cnpjInfo?.situacao && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {cnpjInfo.situacao} {cnpjInfo.abertura ? `• Desde ${cnpjInfo.abertura}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <input
                        type="text"
                        required
                        value={formCnpj}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const formatted = formatarCpfCnpj(raw);
                          setFormCnpj(formatted);
                          const clean = apenasDigitos(raw);
                          if (erroCnpj) setErroCnpj(null);
                          if (clean.length === 14 && !consultandoCnpj) {
                            handleConsultarCnpjEmpresa(clean);
                          }
                        }}
                        placeholder="Digite CNPJ (14 dígitos) ou CPF (11 dígitos)"
                        className="w-full px-3 py-2 pr-12 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono font-bold"
                      />
                      {consultandoCnpj && (
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-amber-400">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span className="text-[10px] font-bold">Consultando Receita...</span>
                        </div>
                      )}
                    </div>

                    {erroCnpj && (
                      <div className="p-2 bg-amber-500/20 border border-amber-500/50 rounded-xl text-amber-200 flex items-center gap-2 text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{erroCnpj}</span>
                      </div>
                    )}
                    {cnpjInfo?.cnae && (
                      <p className="text-[10px] text-slate-400 truncate">
                        <span className="font-semibold text-slate-300">Atividade Principal:</span> {cnpjInfo.cnae}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Nome Fantasia *
                      </label>
                      <input
                        type="text"
                        required
                        value={formNomeFantasia}
                        onChange={(e) => setFormNomeFantasia(e.target.value.toUpperCase())}
                        placeholder="ex: Disk Gás & Água Express"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Razão Social
                      </label>
                      <input
                        type="text"
                        value={formRazaoSocial}
                        onChange={(e) => setFormRazaoSocial(e.target.value.toUpperCase())}
                        placeholder="ex: Disk Gás Comércio Ltda"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Telefone / WhatsApp Principal
                      </label>
                      <input
                        type="text"
                        value={formTelefone}
                        onChange={(e) => setFormTelefone(formatarTelefone(e.target.value))}
                        placeholder="(11) 98888-0000"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        E-mail de Contato / Financeiro
                      </label>
                      <input
                        type="email"
                        value={formEmail}
                        onChange={(e) => {
                          const val = e.target.value.toLowerCase().trim();
                          setFormEmail(val);
                          if (!empresaEditando && (!formAdminEmail || formAdminEmail.includes('@'))) {
                            setFormAdminEmail(val);
                            setFormAdminLogin(val);
                          }
                        }}
                        placeholder="contato@empresa.com.br"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  {/* Loja Online, Marca & Onboarding PIX / WhatsApp */}
                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-200 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-blue-400" />
                        Loja Online, Marca (Supabase Storage) e Integrações
                      </span>
                      {formSlug.trim() && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copiarLinkLoja(formSlug)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-300 hover:text-white bg-slate-800 px-2 py-0.5 rounded-md border border-slate-700"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copiar link</span>
                          </button>
                          <a
                            href={`/${formSlug.trim()}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 hover:underline"
                          >
                            <span>Abrir /{formSlug.trim()}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Logotipo da Empresa (Upload Supabase Storage + URL + Preview) */}
                    <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center gap-3">
                      <div className="w-16 h-16 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                        {formLogoUrl.trim() ? (
                          <img
                            src={formLogoUrl.trim()}
                            alt="Preview do logotipo"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-slate-600" />
                        )}
                      </div>

                      <div className="flex-1 w-full space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-300">Logotipo da Empresa (Supabase Storage)</span>
                          <div className="flex items-center gap-1.5">
                            <label className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg text-[11px] cursor-pointer inline-flex items-center gap-1 transition-colors">
                              {enviandoLogo ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Upload className="w-3 h-3" />
                              )}
                              <span>{enviandoLogo ? 'Enviando...' : 'Enviar Imagem'}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                disabled={enviandoLogo}
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadLogoArquivo(f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {formLogoUrl.trim() && (
                              <button
                                type="button"
                                onClick={() => setFormLogoUrl('')}
                                className="px-2 py-1 bg-red-950/60 hover:bg-red-900/80 text-red-300 border border-red-800/70 rounded-lg text-[11px] font-bold"
                              >
                                Remover
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex gap-1.5">
                          <input
                            type="url"
                            value={formLogoUrl}
                            onChange={(e) => setFormLogoUrl(e.target.value)}
                            placeholder="Ou cole uma URL externa: https://.../logo.png"
                            className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs"
                          />
                          {/^https?:\/\//i.test(formLogoUrl.trim()) && !formLogoUrl.includes('supabase.co/storage') && (
                            <button
                              type="button"
                              disabled={enviandoLogo}
                              onClick={handleHospedarLogoUrl}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-xl text-[11px] font-bold shrink-0 disabled:opacity-50"
                              title="Baixar URL externa e salvar no Supabase Storage"
                            >
                              Salvar no Supabase
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block font-bold text-slate-400">Slug da Loja (/...)</label>
                          <button
                            type="button"
                            onClick={() => {
                              const gerado = gerarSlugEmpresa(formNomeFantasia || formRazaoSocial);
                              if (gerado) setFormSlug(gerado);
                            }}
                            className="text-[10px] font-bold text-amber-400 hover:underline"
                          >
                            Gerar do Nome
                          </button>
                        </div>
                        <input
                          type="text"
                          value={formSlug}
                          onChange={(e) => setFormSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                          placeholder="minha-distribuidora"
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-400 mb-1">Cor da Loja</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={formCorTema}
                            onChange={(e) => setFormCorTema(e.target.value)}
                            className="h-8 w-12 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                          />
                          <span className="text-[11px] font-mono text-slate-300">{formCorTema}</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-400 mb-1">Chave PIX da Empresa</label>
                        <input
                          type="text"
                          value={formChavePix}
                          onChange={(e) => setFormChavePix(e.target.value)}
                          placeholder="CNPJ, telefone, e-mail ou aleatória"
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-400 mb-1">Webhook WhatsApp (URL)</label>
                        <input
                          type="url"
                          value={formWebhookWhatsappUrl}
                          onChange={(e) => setFormWebhookWhatsappUrl(e.target.value)}
                          placeholder="https://api.z-api.io/..."
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ABA 2: ENDEREÇO */}
              {abaAtivaModal === 'endereco' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-300 mb-1 flex items-center justify-between">
                        <span>CEP</span>
                        <span className="text-[9px] text-amber-400 font-normal">Automático</span>
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={formCep}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const formatted = formatarCep(raw);
                            setFormCep(formatted);
                            const clean = apenasDigitos(raw);
                            if (clean.length === 8 && !consultandoCep) {
                              handleConsultarCepEmpresa(clean);
                            }
                          }}
                          onBlur={() => {
                            if (formCep && isCepValido(formCep)) {
                              handleConsultarCepEmpresa();
                            }
                          }}
                          placeholder="01001-000"
                          className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => handleConsultarCepEmpresa()}
                          disabled={consultandoCep}
                          className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 rounded-xl transition-colors shrink-0"
                          title="Buscar CEP"
                        >
                          {consultandoCep ? <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" /> : <Search className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Cidade</label>
                      <input
                        type="text"
                        value={formCidade}
                        onChange={(e) => setFormCidade(e.target.value.toUpperCase())}
                        placeholder="São Paulo"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">UF (Estado)</label>
                      <input
                        type="text"
                        maxLength={2}
                        value={formEstado}
                        onChange={(e) => setFormEstado(e.target.value.toUpperCase())}
                        placeholder="SP"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 text-center font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-300 mb-1">
                      Logradouro / Rua / Avenida
                    </label>
                    <input
                      type="text"
                      value={formEndereco}
                      onChange={(e) => setFormEndereco(e.target.value.toUpperCase())}
                      placeholder="Av. Paulista"
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Número</label>
                      <input
                        type="text"
                        value={formNumero}
                        onChange={(e) => setFormNumero(e.target.value.toUpperCase())}
                        placeholder="1000"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Bairro</label>
                      <input
                        type="text"
                        value={formBairro}
                        onChange={(e) => setFormBairro(e.target.value.toUpperCase())}
                        placeholder="Bela Vista"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Complemento</label>
                      <input
                        type="text"
                        value={formComplemento}
                        onChange={(e) => setFormComplemento(e.target.value.toUpperCase())}
                        placeholder="Sala 102"
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ABA 3: PLANO SAAS E CONTRATO */}
              {abaAtivaModal === 'plano' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-slate-300">Plano SaaS</label>
                        <button
                          type="button"
                          onClick={() => {
                            const preset = PLANOS_PRESETS[formPlano];
                            if (!preset) return;
                            setFormValorMensalidade(preset.valorMensalidade);
                            setFormLimiteUsuarios(preset.limiteUsuarios);
                            setFormLimitePedidosMes(preset.limitePedidosMes);
                            setFormModulosAtivos([...preset.modulos]);
                            toast.sucesso(`Padrão do plano ${formPlano} aplicado (limites e módulos).`);
                          }}
                          className="text-[10px] font-bold text-amber-400 hover:text-amber-300 underline cursor-pointer"
                        >
                          Aplicar Padrão do Plano
                        </button>
                      </div>
                      <select
                        value={formPlano}
                        onChange={(e) => {
                          const novoPlano = e.target.value as PlanoEmpresa;
                          setFormPlano(novoPlano);
                          if (!empresaEditando) {
                            const preset = PLANOS_PRESETS[novoPlano];
                            if (preset) {
                              setFormValorMensalidade(preset.valorMensalidade);
                              setFormLimiteUsuarios(preset.limiteUsuarios);
                              setFormLimitePedidosMes(preset.limitePedidosMes);
                              setFormModulosAtivos([...preset.modulos]);
                            }
                          }
                        }}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        <option value="BASICO">Básico (Até 5 usuários / R$ 99/mês)</option>
                        <option value="PRO">Pro (Até 10 usuários / R$ 199/mês)</option>
                        <option value="ENTERPRISE">Enterprise (Até 25 usuários / R$ 399/mês)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Status da Conta</label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as StatusEmpresa)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        <option value="ATIVO">Ativo (Acesso Liberado)</option>
                        <option value="BLOQUEADO">Bloqueado (Inadimplente / Pausado)</option>
                        <option value="PENDENTE">Pendente (Aguardando Aprovação)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Status da Assinatura</label>
                      <select
                        value={formAssinaturaStatus}
                        onChange={(e) => setFormAssinaturaStatus(e.target.value as any)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        <option value="ATIVA">ATIVA</option>
                        <option value="TRIAL">TRIAL</option>
                        <option value="ATRASADA">ATRASADA</option>
                        <option value="SUSPENSA">SUSPENSA</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Próximo Vencimento</label>
                      <input
                        type="date"
                        value={formProximoVencimento}
                        onChange={(e) => setFormProximoVencimento(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Valor Mensalidade (R$)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={formValorMensalidade}
                        onChange={(e) => setFormValorMensalidade(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-bold font-mono"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Limite de Usuários
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={formLimiteUsuarios}
                          onChange={(e) => setFormLimiteUsuarios(Number(e.target.value))}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Limite Pedidos / Mês
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={formLimitePedidosMes}
                          onChange={(e) => setFormLimitePedidosMes(Number(e.target.value))}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-300 mb-1">
                      Observações Internas (Super Admin)
                    </label>
                    <textarea
                      rows={2}
                      value={formObservacoes}
                      onChange={(e) => setFormObservacoes(e.target.value.toUpperCase())}
                      placeholder="Notas sobre faturamento, contatos de emergência, particularidades..."
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                    />
                  </div>
                </div>
              )}

              {/* ABA 4: MÓDULOS CONTRATADOS */}
              {abaAtivaModal === 'modulos' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {CATALOGO_MODULOS.map((mod) => {
                      const ativo = formModulosAtivos.includes(mod.codigo);
                      const isCore = mod.obrigatorio;
                      return (
                        <button
                          key={mod.codigo}
                          type="button"
                          disabled={isCore}
                          onClick={() => {
                            if (isCore) return;
                            setFormModulosAtivos((prev) =>
                              ativo
                                ? removerModuloComDependentes(prev, mod.codigo)
                                : normalizarModulosComDependencias([...prev, mod.codigo])
                            );
                          }}
                          className={`text-left p-3 rounded-2xl border transition-all flex flex-col justify-between gap-2 ${
                            ativo
                              ? 'bg-amber-500/10 border-amber-500/50 text-white'
                              : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-700'
                          } ${isCore ? 'opacity-90 cursor-default' : 'cursor-pointer'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-black text-white">{mod.nome}</span>
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                                  {mod.categoria}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                                {mod.descricao}
                              </p>
                            </div>
                            <span
                              className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 border ${
                                ativo
                                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                                  : 'bg-slate-900 border-slate-700 text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[10px]">
                            <span className="font-bold text-emerald-400">
                              {isCore
                                ? `Incluso (Base R$ ${VALOR_BASE_CORE}/mês)`
                                : `+ R$ ${mod.precoMensalSugerido.toFixed(2).replace('.', ',')}/mês`}
                            </span>
                            {mod.dependencias.length > 0 && (
                              <span className="text-slate-400">
                                Requer:{' '}
                                {mod.dependencias
                                  .map((dep) => obterModuloCatalogo(dep)?.nomeCurto || dep)
                                  .join(', ')}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Barra Resumo de Módulos e Sugestão de Mensalidade */}
                  {(() => {
                    const valorSugerido = calcularValorSugeridoModulos(formModulosAtivos);
                    return (
                      <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                        <div className="text-xs">
                          <span className="font-black text-white">
                            {formModulosAtivos.length} de {CATALOGO_MODULOS.length} módulos selecionados
                          </span>
                          <p className="text-[11px] text-slate-400">
                            Composição sugerida: R$ {VALOR_BASE_CORE} base + add-ons ={' '}
                            <strong className="text-emerald-400 font-black">
                              R$ {valorSugerido.toFixed(2).replace('.', ',')}/mês
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFormValorMensalidade(valorSugerido);
                            toast.sucesso(`Mensalidade atualizada para R$ ${valorSugerido.toFixed(2)}.`);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] transition-colors shrink-0 cursor-pointer"
                        >
                          Aplicar Valor Sugerido na Mensalidade
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ABA 5: ACESSO & ADMINISTRADOR MASTER */}
              {abaAtivaModal === 'admin' && (
                <div className="p-3.5 bg-gradient-to-br from-slate-950 to-amber-950/20 border border-amber-500/40 rounded-2xl space-y-3 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg border border-amber-500/30">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                          <span>{empresaEditando ? 'Administrador Master & Credenciais' : 'Administrador Inicial & Primeiro Acesso'}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                            ADMIN Master
                          </span>
                        </h4>
                        <p className="text-[10px] text-slate-400">
                          {empresaEditando
                            ? 'Edite os dados de login ou gere uma nova senha caso o cliente tenha esquecido.'
                            : 'Usuário inicial com acesso irrestrito para gerenciar produtos, entregadores e PDV.'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={gerarSenhaAleatoria}
                      className="px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 shrink-0"
                      title="Gerar nova senha e PIN aleatórios"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>{empresaEditando ? 'Gerar Nova Senha/PIN' : 'Gerar Senha/PIN'}</span>
                    </button>
                  </div>

                  {carregandoAdminEdicao ? (
                    <div className="py-4 text-center text-slate-400 flex items-center justify-center gap-2 text-xs">
                      <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                      <span>Carregando dados de acesso do administrador...</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Nome do Administrador / Responsável
                        </label>
                        <input
                          type="text"
                          value={formAdminNome}
                          onChange={(e) => setFormAdminNome(e.target.value)}
                          placeholder="ex: João Silva (Diretor)"
                          className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-300 mb-1 flex items-center justify-between">
                          <span>E-mail de Acesso (Login Supabase) *</span>
                          <span className="text-[10px] text-amber-400 font-normal">Identificador único de entrada</span>
                        </label>
                        <div className="relative">
                          <input
                            type="email"
                            required
                            value={formAdminEmail || formAdminLogin}
                            onChange={(e) => {
                              const val = e.target.value.toLowerCase().trim();
                              setFormAdminEmail(val);
                              setFormAdminLogin(val);
                            }}
                            placeholder="ex: admin@empresa.com.br ou seu-email@dominio.com"
                            className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                          />
                          <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5 pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-300 mb-1 flex items-center justify-between">
                          <span>{empresaEditando ? 'Nova Senha (deixe em branco p/ manter)' : 'Senha de Acesso'}</span>
                          <button
                            type="button"
                            onClick={() => setMostrarSenhaAdmin(!mostrarSenhaAdmin)}
                            className="text-[10px] text-amber-400 font-normal hover:underline flex items-center gap-0.5"
                          >
                            {mostrarSenhaAdmin ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{mostrarSenhaAdmin ? 'Ocultar' : 'Mostrar'}</span>
                          </button>
                        </label>
                        <input
                          type={mostrarSenhaAdmin ? 'text' : 'password'}
                          value={formAdminSenha}
                          onChange={(e) => setFormAdminSenha(e.target.value)}
                          placeholder={empresaEditando ? 'Deixe em branco para manter a senha atual' : 'Senha de acesso'}
                          className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          PIN Numérico Rápido (4 dígitos)
                        </label>
                        <input
                          type="text"
                          maxLength={6}
                          value={formAdminPin}
                          onChange={(e) => setFormAdminPin(e.target.value.replace(/\D/g, ''))}
                          placeholder="PIN de 4-6 dígitos (vazio p/ manter)"
                          className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono font-bold text-center tracking-widest"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-bold text-slate-300 mb-1">
                          WhatsApp do Responsável (Para envio automático das credenciais)
                        </label>
                        <input
                          type="text"
                          value={formAdminTelefone}
                          onChange={(e) => setFormAdminTelefone(formatarTelefone(e.target.value))}
                          placeholder="(11) 99999-9999"
                          className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              </div>

              {/* Modal Actions (Rodapé Fixo) */}
              <div className="flex items-center justify-between gap-2 px-5 sm:px-6 py-3.5 border-t border-slate-800 bg-slate-900/95 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition-all"
                >
                  Cancelar
                </button>

                <div className="flex items-center gap-2">
                  {/* Botão Anterior se não for a primeira aba */}
                  {abaAtivaModal !== 'empresa' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (abaAtivaModal === 'endereco') setAbaAtivaModal('empresa');
                        else if (abaAtivaModal === 'plano') setAbaAtivaModal('endereco');
                        else if (abaAtivaModal === 'modulos') setAbaAtivaModal('plano');
                        else if (abaAtivaModal === 'admin') setAbaAtivaModal('modulos');
                      }}
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition-all flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Voltar</span>
                    </button>
                  )}

                  {/* Botão Próximo se não for a última aba */}
                  {abaAtivaModal !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (abaAtivaModal === 'empresa') setAbaAtivaModal('endereco');
                        else if (abaAtivaModal === 'endereco') setAbaAtivaModal('plano');
                        else if (abaAtivaModal === 'plano') setAbaAtivaModal('modulos');
                        else if (abaAtivaModal === 'modulos') setAbaAtivaModal('admin');
                      }}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border border-slate-700 rounded-xl font-bold text-xs transition-all flex items-center gap-1"
                    >
                      <span>Avançar</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Botão Salvar Primário */}
                  <button
                    type="submit"
                    disabled={salvando}
                    className="px-4 sm:px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-amber-500/20 flex items-center gap-1.5 transition-all disabled:opacity-50"
                  >
                    {salvando ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{empresaEditando ? 'Salvar Alterações' : 'Cadastrar Empresa'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE SUCESSO: ENTREGA DE CREDENCIAIS & BOAS-VINDAS */}
      {credenciaisModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-amber-500/40 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200 text-xs">
            {/* Header com Sucesso */}
            <div className="flex items-center gap-3">
              <div className="p-3 bg-gradient-to-tr from-amber-500 to-amber-600 rounded-2xl text-slate-950 font-black shadow-lg shadow-amber-500/20">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-1.5">
                  <span>Credenciais de Acesso Liberadas!</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </h3>
                <p className="text-xs text-slate-400">
                  O acesso do Administrador Master foi configurado. Você pode copiar ou enviar diretamente pelo WhatsApp.
                </p>
              </div>
            </div>

            {/* Cartão de Credenciais */}
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-500">Empresa Vinculada</div>
                  <div className="text-sm font-black text-white flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>{credenciaisModal.credenciais.empresaNome}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  ADMIN MASTER
                </span>
              </div>

              <div className="space-y-2 font-mono">
                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800/80">
                  <span className="text-slate-400 text-[11px]">Responsável:</span>
                  <span className="text-white font-bold text-[11px] font-sans">
                    {credenciaisModal.credenciais.nome}
                  </span>
                </div>

                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800/80">
                  <span className="text-slate-400 text-[11px]">E-mail de Acesso (Login):</span>
                  <span className="text-amber-300 font-bold text-[11px]">
                    {credenciaisModal.credenciais.email || credenciaisModal.credenciais.login}
                  </span>
                </div>

                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800/80">
                  <span className="text-slate-400 text-[11px]">Senha Inicial:</span>
                  <span className="text-emerald-400 font-bold text-[11px]">
                    {credenciaisModal.credenciais.senha}
                  </span>
                </div>

                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800/80">
                  <span className="text-slate-400 text-[11px]">PIN Rápido (PDV):</span>
                  <span className="text-purple-300 font-bold text-[11px] tracking-wider">
                    {credenciaisModal.credenciais.pinAcesso}
                  </span>
                </div>

                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800/80">
                  <span className="text-slate-400 text-[11px]">Link do Sistema:</span>
                  <span className="text-slate-300 text-[10px] truncate max-w-[200px]">
                    {window.location.origin}
                  </span>
                </div>
              </div>
            </div>

            {/* Ações de Envio e Compartilhamento */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {/* Copiar Texto Formatado */}
                <button
                  type="button"
                  onClick={() => handleCopiarCredenciais(credenciaisModal.credenciais)}
                  className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl border border-slate-700 transition-all flex items-center justify-center gap-1.5 shadow-sm"
                >
                  {copiadoFeedback ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copiado com Sucesso!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-amber-400" />
                      <span>Copiar Dados de Acesso</span>
                    </>
                  )}
                </button>

                {/* Enviar pelo WhatsApp */}
                <button
                  type="button"
                  onClick={() => handleEnviarWhatsApp(credenciaisModal.credenciais)}
                  className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Enviar por WhatsApp</span>
                </button>
              </div>

              {/* Botão Primário: Entrar no Sistema desta Empresa */}
              <button
                type="button"
                onClick={() => {
                  const emp = credenciaisModal.empresa;
                  setCredenciaisModal(null);
                  onSelecionarEmpresa(emp);
                }}
                className="w-full py-2.5 px-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5"
              >
                <Crown className="w-4 h-4" />
                <span>Acessar Painel desta Empresa Agora</span>
                <ArrowRight className="w-4 h-4 ml-1" />
              </button>

              <button
                type="button"
                onClick={() => setCredenciaisModal(null)}
                className="w-full py-2 text-slate-400 hover:text-slate-200 font-semibold text-center transition-colors"
              >
                Fechar e voltar ao Painel Super Admin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
