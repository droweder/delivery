import React, { useState, useRef, useEffect } from 'react';
import { Colaborador, Entregador, PerfilUsuario, PermissoesUsuario, Role, Usuario } from '../types';
import { colaboradorAtuaComoEntregador, dataHojeLocalIso, ehCargoDeEntrega } from '../lib/vinculoRh';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { DataTableFooter, RowActionMenu, TABLE_TD_CLASS, TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS, TableEmptyRow } from './DataTable';
import { useExcelGrid } from '../lib/excelGrid';
import {
  Users,
  UserPlus,
  Search,
  Edit2,
  Trash2,
  ShieldCheck,
  Phone,
  Mail,
  Calendar,
  FileText,
  MapPin,
  CheckCircle2,
  XCircle,
  X,
  CreditCard,
  UserCheck,
  Info,
  Sparkles,
  Upload,
  Loader2,
  AlertCircle,
  KeyRound,
  Shield,
  Eye,
  EyeOff,
} from 'lucide-react';
import { TopBarActions } from './TopBarPortal';
import { useFeedback } from './FeedbackSystem';

interface Props {
  colaboradores: Colaborador[];
  usuarios: Usuario[];
  entregadores?: Entregador[];
  buscaExterno?: string;
  onSaveColaborador: (colab: Partial<Colaborador> & { acessoUsuario?: any }) => Promise<Colaborador | void>;
  onDeleteColaborador: (id: string, excluirUsuario?: boolean) => Promise<void>;
}

const PERMISSOES_ACESSO_LISTA: Array<{ key: keyof PermissoesUsuario; label: string }> = [
  { key: 'emitirPedidos', label: 'Emitir Pedidos / OPs' },
  { key: 'editarPedidos', label: 'Editar Pedidos' },
  { key: 'cancelarPedidos', label: 'Cancelar Pedidos' },
  { key: 'despacharPedidos', label: 'Despachar Entregas' },
  { key: 'gerenciarJornadas', label: 'Jornadas de Frota' },
  { key: 'operarCaixaBalcao', label: 'Caixa de Balcão' },
  { key: 'realizarAcertoCaixa', label: 'Acerto de Entregadores' },
  { key: 'gerenciarContasPagar', label: 'Contas a Pagar' },
  { key: 'gerenciarContasReceber', label: 'Contas a Receber / Fiado' },
  { key: 'ajustarEstoque', label: 'Ajustar Estoque' },
  { key: 'verDashboardGerencial', label: 'Dashboard Gerencial' },
  { key: 'verDreFinanceiro', label: 'DRE & Fechamento' },
  { key: 'acessarCadastros', label: 'Acessar Cadastros' },
  { key: 'gerenciarUsuarios', label: 'Gerenciar Equipe & Cargos' },
  { key: 'configurarRegrasNegocio', label: 'Regras de Negócio' },
  { key: 'importarErp', label: 'Importar ERP' },
];

function formatarDataPtBr(val?: string): string {
  if (!val) return '—';
  const raw = String(val).trim();
  if (!raw) return '—';
  // YYYY-MM-DD ou YYYY-MM-DDTHH:mm...
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  // Já está em DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('pt-BR');
}

export const GestaoColaboradores: React.FC<Props> = ({
  colaboradores,
  usuarios,
  entregadores = [],
  buscaExterno,
  onSaveColaborador,
  onDeleteColaborador,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');
  const [filtroCargo, setFiltroCargo] = useState<string>('TODOS');
  const [filtroVinculo, setFiltroVinculo] = useState<string>('TODOS');
  const [filtroAcesso, setFiltroAcesso] = useState<string>('TODOS');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [abaModal, setAbaModal] = useState<'DADOS' | 'ACESSO'>('DADOS');
  const [colabEditando, setColabEditando] = useState<Colaborador | null>(null);
  const [loading, setLoading] = useState(false);
  const [rolesDisponiveis, setRolesDisponiveis] = useState<Role[]>([]);

  useEffect(() => {
    fetch('/api/roles')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setRolesDisponiveis(Array.isArray(data) ? data.filter((r: Role) => r.isActive) : []))
      .catch(() => {});
  }, [isModalOpen]);

  // OCR State
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrSuccessMsg, setOcrSuccessMsg] = useState('');
  const [ocrErrorMsg, setOcrErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [rg, setRg] = useState('');
  const [cnh, setCnh] = useState('');
  const [categoriaCnh, setCategoriaCnh] = useState('AB');
  const [validadeCnh, setValidadeCnh] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [endereco, setEndereco] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [dataAdmissao, setDataAdmissao] = useState('');
  const [dataDemissao, setDataDemissao] = useState('');
  const [cargo, setCargo] = useState('Entregador de Rota');
  const [tipoVinculo, setTipoVinculo] = useState<'CLT' | 'FREELANCER'>('CLT');
  const [usuarioIdVinculado, setUsuarioIdVinculado] = useState('');
  const [status, setStatus] = useState<'ATIVO' | 'INATIVO' | 'AFASTADO'>('ATIVO');
  const [observacoes, setObservacoes] = useState('');

  // Acesso ao sistema (guia unificada)
  const [acessoHabilitado, setAcessoHabilitado] = useState(false);
  const [acessoModo, setAcessoModo] = useState<'NOVO' | 'EXISTENTE'>('NOVO');
  const [acessoLogin, setAcessoLogin] = useState('');
  const [acessoSenha, setAcessoSenha] = useState('');
  const [acessoMostrarSenha, setAcessoMostrarSenha] = useState(false);
  const [acessoPin, setAcessoPin] = useState('');
  const [acessoPerfil, setAcessoPerfil] = useState<PerfilUsuario>('ATENDENTE_PDV');
  const [acessoAtivo, setAcessoAtivo] = useState(true);
  const [acessoPermissoes, setAcessoPermissoes] = useState<Partial<PermissoesUsuario>>({});

  const getRolePorNome = (nomeCargo: string) =>
    rolesDisponiveis.find((r) => r.name.trim().toLowerCase() === nomeCargo.trim().toLowerCase());

  const isCargoLotadoParaColaborador = (nomeCargo: string): boolean => {
    if (status !== 'ATIVO') return false;
    const role = getRolePorNome(nomeCargo);
    if (!role) return false;
    const mesmoCargoAtivoEdicao = Boolean(
      colabEditando &&
        colabEditando.status === 'ATIVO' &&
        (colabEditando.cargo || '').trim().toLowerCase() === role.name.trim().toLowerCase()
    );
    if (mesmoCargoAtivoEdicao) return false;
    const ocupadas = role.vagasOcupadas ?? 0;
    const total = role.quantidadeVagas || 1;
    const disp = role.vagasDisponiveis ?? Math.max(0, total - ocupadas);
    return disp <= 0;
  };

  const abrirModalNovo = () => {
    setColabEditando(null);
    setNome('');
    setCpf('');
    setRg('');
    setCnh('');
    setCategoriaCnh('AB');
    setValidadeCnh('');
    setTelefone('');
    setEmail('');
    setEndereco('');
    setBairro('');
    setCidade('');
    setDataNascimento('');
    setDataAdmissao(dataHojeLocalIso());
    setDataDemissao('');
    const primeiroComVaga = rolesDisponiveis.find((r) => {
      const disp = r.vagasDisponiveis ?? Math.max(0, (r.quantidadeVagas || 1) - (r.vagasOcupadas ?? 0));
      return disp > 0;
    });
    const cargoInicial = primeiroComVaga?.name || 'Entregador de Rota';
    setCargo(cargoInicial);
    setTipoVinculo('CLT');
    setUsuarioIdVinculado('');
    setStatus('ATIVO');
    setObservacoes('');
    setAbaModal('DADOS');
    setAcessoHabilitado(false);
    setAcessoModo('NOVO');
    setAcessoLogin('');
    setAcessoSenha('');
    setAcessoMostrarSenha(false);
    setAcessoPin('');
    const roleIni = getRolePorNome(cargoInicial);
    setAcessoPerfil(roleIni?.realizaEntregas ? 'ENTREGADOR' : 'ATENDENTE_PDV');
    setAcessoAtivo(true);
    setAcessoPermissoes(roleIni?.permissions ? { ...roleIni.permissions } : {});
    setOcrSuccessMsg('');
    setOcrErrorMsg('');
    setIsModalOpen(true);
  };

  const handleProcessarDocumento = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOcrLoading(true);
    setOcrErrorMsg('');
    setOcrSuccessMsg('');

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const base64Data = evt.target?.result as string;
        if (!base64Data) {
          throw new Error('Falha ao ler arquivo do documento');
        }

        const res = await fetch('/api/ocr/colaborador', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64Data, mimeType: file.type }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || data.message || 'Erro ao processar documento');
        }

        const d = data.dados || {};
        if (!isModalOpen) {
          abrirModalNovo();
        }

        if (d.nome) setNome(d.nome);
        if (d.cpf) setCpf(d.cpf);
        if (d.rg) setRg(d.rg);
        if (d.cnh) setCnh(d.cnh);
        if (d.categoriaCnh) setCategoriaCnh(d.categoriaCnh);
        if (d.validadeCnh) setValidadeCnh(d.validadeCnh);
        if (d.dataNascimento) setDataNascimento(d.dataNascimento);
        if (d.telefone) setTelefone(d.telefone);
        if (d.cargoSugerido) {
          setCargo(d.cargoSugerido);
        }

        setOcrSuccessMsg('Documento pessoal (CNH/RG) lido com sucesso pela IA! Verifique os dados abaixo.');
      } catch (err: any) {
        console.error('Erro no OCR do colaborador:', err);
        setOcrErrorMsg('Não foi possível extrair os dados do documento: ' + (err.message || 'Erro desconhecido'));
      } finally {
        setOcrLoading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setOcrErrorMsg('Não foi possível ler o arquivo selecionado.');
      setOcrLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  const abrirModalEdicao = (c: Colaborador) => {
    setOcrErrorMsg('');
    setOcrSuccessMsg('');
    setColabEditando(c);
    setNome(c.nome);
    setCpf(c.cpf || '');
    setRg(c.rg || '');
    setCnh(c.cnh || '');
    setCategoriaCnh(c.categoriaCnh || 'AB');
    setValidadeCnh(c.validadeCnh || '');
    setTelefone(c.telefone || '');
    setEmail(c.email || '');
    setEndereco(c.endereco || '');
    setBairro(c.bairro || '');
    setCidade(c.cidade || '');
    setDataNascimento(c.dataNascimento || '');
    setDataAdmissao(c.dataAdmissao || '');
    setDataDemissao(c.dataDemissao || '');
    setCargo(c.cargo || 'Entregador de Rota');
    setTipoVinculo(c.tipoVinculo === 'FREELANCER' ? 'FREELANCER' : 'CLT');
    setUsuarioIdVinculado(c.usuarioIdVinculado || '');
    setStatus(c.status);
    setObservacoes(c.observacoes || '');
    setAbaModal('DADOS');
    const usr = usuarios.find((u) => u.id === c.usuarioIdVinculado);
    const roleAtual = getRolePorNome(c.cargo || '');
    if (usr) {
      setAcessoHabilitado(true);
      setAcessoModo('EXISTENTE');
      setAcessoLogin(usr.login || usr.email || '');
      setAcessoSenha('');
      setAcessoPin(usr.pinAcesso || '');
      setAcessoPerfil(usr.perfil || 'ATENDENTE_PDV');
      setAcessoAtivo(usr.ativo !== false);
      setAcessoPermissoes({ ...(usr.permissoes || {}) });
    } else {
      setAcessoHabilitado(false);
      setAcessoModo('NOVO');
      setAcessoLogin(c.email || '');
      setAcessoSenha('');
      setAcessoPin('');
      setAcessoPerfil(roleAtual?.realizaEntregas ? 'ENTREGADOR' : 'ATENDENTE_PDV');
      setAcessoAtivo(true);
      setAcessoPermissoes(roleAtual?.permissions ? { ...roleAtual.permissions } : {});
    }
    setAcessoMostrarSenha(false);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || !telefone.trim()) {
      toast.aviso('Nome e Telefone são obrigatórios!');
      return;
    }

    if (isCargoLotadoParaColaborador(cargo)) {
      const roleLotado = getRolePorNome(cargo);
      const total = roleLotado?.quantidadeVagas || 1;
      const ocupadas = roleLotado?.vagasOcupadas ?? total;
      await priorityAlert({
        titulo: 'Cargo Sem Vagas Disponíveis',
        mensagem: `O cargo "${cargo}" está lotado (${ocupadas}/${total} vagas ocupadas). Selecione outro cargo com vaga livre ou amplie o limite de vagas em Cargos & Ocupação.`,
        nivel: 'alerta',
      });
      return;
    }

    if (acessoHabilitado && acessoModo === 'NOVO') {
      if (!acessoLogin.trim()) {
        setAbaModal('ACESSO');
        toast.aviso('Informe o Login / E-mail na guia Acesso ao Sistema.');
        return;
      }
      if (acessoSenha.trim().length < 6) {
        setAbaModal('ACESSO');
        toast.aviso('Informe uma senha com no mínimo 6 caracteres na guia Acesso ao Sistema.');
        return;
      }
    }

    setLoading(true);
    try {
      await onSaveColaborador({
        id: colabEditando ? colabEditando.id : undefined,
        nome: nome.trim(),
        cpf: cpf.trim(),
        rg: rg.trim(),
        cnh: cnh.trim(),
        categoriaCnh,
        validadeCnh,
        telefone: telefone.trim(),
        email: email.trim(),
        endereco: endereco.trim(),
        bairro: bairro.trim(),
        cidade: cidade.trim(),
        dataNascimento,
        dataAdmissao,
        dataDemissao,
        cargo,
        tipoVinculo,
        usuarioIdVinculado: acessoHabilitado ? usuarioIdVinculado : '',
        status,
        observacoes: observacoes.trim(),
        acessoUsuario: acessoHabilitado
          ? {
              habilitado: true,
              usuarioId: acessoModo === 'EXISTENTE' ? usuarioIdVinculado : undefined,
              login: acessoLogin.trim().toLowerCase(),
              email: email.trim() || (acessoLogin.includes('@') ? acessoLogin.trim().toLowerCase() : ''),
              senha: acessoSenha.trim() || undefined,
              pinAcesso: acessoPin.trim(),
              perfil: acessoPerfil,
              permissoes: acessoPermissoes,
              ativo: acessoAtivo,
            }
          : { habilitado: false },
      });
      toast.sucesso('Colaborador salvo com sucesso!');
      setIsModalOpen(false);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Salvar Colaborador',
        mensagem: err.message || String(err),
        nivel: 'critico',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleExcluir = async (c: Colaborador) => {
    const confirmado = await confirmDialog({
      titulo: 'Excluir Colaborador?',
      mensagem: `Tem certeza que deseja excluir o cadastro do colaborador ${c.nome}?`,
      textoConfirmar: 'Excluir',
      variante: 'perigo',
    });
    if (!confirmado) return;

    let excluirUsuarioVinculado = false;
    const usuarioVinculado = c.usuarioIdVinculado
      ? usuarios.find((u) => u.id === c.usuarioIdVinculado)
      : undefined;

    if (usuarioVinculado) {
      excluirUsuarioVinculado = await confirmDialog({
        titulo: 'Excluir Usuário Vinculado?',
        mensagem: `O colaborador ${c.nome} está vinculado ao usuário "${usuarioVinculado.nome}" (@${usuarioVinculado.login}). Deseja excluir também o usuário de acesso ao sistema?`,
        textoConfirmar: 'Sim, excluir usuário também',
        textoCancelar: 'Não, manter usuário',
        variante: 'aviso',
      });
    }

    try {
      await onDeleteColaborador(c.id, excluirUsuarioVinculado);
      toast.sucesso(
        excluirUsuarioVinculado
          ? `Colaborador ${c.nome} e usuário vinculado excluídos.`
          : `Colaborador ${c.nome} excluído.`
      );
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Excluir Colaborador',
        mensagem: err.message || String(err),
        nivel: 'critico',
      });
    }
  };

  const colaboradoresFiltrados = colaboradores.filter((c) => {
    const termo = (buscaExterno !== undefined ? buscaExterno : busca).toLowerCase();
    const matchBusca =
      c.nome.toLowerCase().includes(termo) ||
      (c.cpf && c.cpf.toLowerCase().includes(termo)) ||
      (c.cnh && c.cnh.toLowerCase().includes(termo)) ||
      (c.telefone && c.telefone.toLowerCase().includes(termo));
    const matchStatus = filtroStatus === 'TODOS' || c.status === filtroStatus;
    const matchCargo = filtroCargo === 'TODOS' || c.cargo === filtroCargo;
    const vinculoEfetivo = c.tipoVinculo === 'FREELANCER' ? 'FREELANCER' : 'CLT';
    const matchVinculo = filtroVinculo === 'TODOS' || vinculoEfetivo === filtroVinculo;
    const temAcesso = Boolean(c.usuarioIdVinculado && usuarios.some((u) => u.id === c.usuarioIdVinculado));
    const matchAcesso =
      filtroAcesso === 'TODOS' ||
      (filtroAcesso === 'COM_ACESSO' && temAcesso) ||
      (filtroAcesso === 'SEM_ACESSO' && !temAcesso);
    return matchBusca && matchStatus && matchCargo && matchVinculo && matchAcesso;
  });

  const cargosUnicos = Array.from(new Set(colaboradores.map((c) => c.cargo).filter(Boolean)));

  const excelColab = useExcelGrid(
    colaboradoresFiltrados,
    {
      nome: (c) => c.nome,
      cargo: (c) => c.cargo || '',
      vinculo: (c) => (c.tipoVinculo === 'FREELANCER' ? 'Freelancer' : 'CLT'),
      status: (c) => c.status,
      telefone: (c) => c.telefone || '',
      usuario: (c) => usuarios.find((u) => u.id === c.usuarioIdVinculado)?.nome || '',
    },
    { defaultPageSize: 25 }
  );

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Hidden File Input for OCR */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleProcessarDocumento}
        accept="image/*,application/pdf"
        className="hidden"
      />

      {/* Ações Contextuais no TopBar */}
      <TopBarActions>
        <button
          onClick={abrirModalNovo}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Novo Colaborador</span>
        </button>
      </TopBarActions>

      {/* Filtros Secundários Rápidos */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex items-center gap-2">
          <select
            value={filtroCargo}
            onChange={(e) => setFiltroCargo(e.target.value)}
            className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="TODOS">Todos os Cargos ({colaboradores.length})</option>
            {cargosUnicos.map((cg) => (
              <option key={cg} value={cg}>
                {cg}
              </option>
            ))}
          </select>

          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="TODOS">Todos os Status</option>
            <option value="ATIVO">Ativos</option>
            <option value="INATIVO">Inativos</option>
            <option value="AFASTADO">Afastados</option>
          </select>

          <select
            value={filtroVinculo}
            onChange={(e) => setFiltroVinculo(e.target.value)}
            className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="TODOS">Todos os Vínculos</option>
            <option value="CLT">CLT</option>
            <option value="FREELANCER">Freelancer</option>
          </select>

          <select
            value={filtroAcesso}
            onChange={(e) => setFiltroAcesso(e.target.value)}
            className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="TODOS">Todos os Acessos</option>
            <option value="COM_ACESSO">Com acesso</option>
            <option value="SEM_ACESSO">Sem acesso</option>
          </select>
        </div>

        {ocrSuccessMsg && (
          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> {ocrSuccessMsg}
          </span>
        )}
        {ocrErrorMsg && (
          <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> {ocrErrorMsg}
          </span>
        )}
      </div>

      {/* Collaborators List Grid */}
      {colaboradoresFiltrados.length === 0 ? (
        <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
          <Users className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum colaborador encontrado</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Cadastre entregadores e equipe para rastreabilidade nos fechamentos diários.
          </p>
        </div>
      ) : (
        <div className="bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-2 empty:hidden">
            <ExcelFilterBadgeBar grid={excelColab} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className={TABLE_THEAD_CLASS}>
                <tr>
                  <ExcelTh label="Colaborador" colKey="nome" grid={excelColab} />
                  <ExcelTh label="Cargo" colKey="cargo" grid={excelColab} />
                  <ExcelTh label="Vínculo" colKey="vinculo" grid={excelColab} align="center" />
                  <ExcelTh label="Status" colKey="status" grid={excelColab} align="center" />
                  <ExcelTh label="Telefone" colKey="telefone" grid={excelColab} />
                  <ExcelTh label="Usuário App" colKey="usuario" grid={excelColab} />
                  <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                {excelColab.pagedRows.length === 0 ? (
                  <TableEmptyRow
                    colSpan={7}
                    hasActiveFilters={excelColab.hasActiveFilters}
                    onClearFilters={excelColab.clearAllFilters}
                    emptyMessage="Nenhum colaborador encontrado."
                  />
                ) : excelColab.pagedRows.map((c) => {
                  const usuarioVinculado = usuarios.find((u) => u.id === c.usuarioIdVinculado);
                  const entVinculado = entregadores.find((e) => e.colaboradorId === c.id);
                  const atuaEntregador = colaboradorAtuaComoEntregador(c) || Boolean(entVinculado);

                  return (
                    <tr
                      key={c.id}
                      className={`${TABLE_TR_CLASS} group`}
                    >
                      <td className={TABLE_TD_CLASS}>
                        <span className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[180px] block" title={c.nome}>
                          {c.nome}
                        </span>
                      </td>
                      <td className={TABLE_TD_CLASS}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            {c.cargo || '—'}
                          </span>
                          {atuaEntregador && entVinculado && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[9px] font-black ${
                                entVinculado.status === 'EM_ROTA'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                  : entVinculado.status === 'DISPONIVEL'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {entVinculado.status === 'EM_ROTA'
                                ? `Em rota (${entVinculado.pedidosAtivosCount || 0})`
                                : entVinculado.status === 'DISPONIVEL'
                                ? 'Disponível'
                                : entVinculado.status}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-center`}>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            c.tipoVinculo === 'FREELANCER'
                              ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {c.tipoVinculo === 'FREELANCER' ? 'Freelancer' : 'CLT'}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-center`}>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            c.status === 'ATIVO'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                              : c.status === 'INATIVO'
                              ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                          }`}
                        >
                          {c.status === 'ATIVO' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {c.status}
                        </span>
                      </td>
                      <td className={TABLE_TD_CLASS}>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">
                          {c.telefone || 'Sem telefone'}
                        </span>
                      </td>
                      <td className={TABLE_TD_CLASS}>
                        {usuarioVinculado ? (
                          <div className="flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                              @{usuarioVinculado.login}
                            </span>
                            {!usuarioVinculado.ativo && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold">
                                Inativo
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Sem acesso</span>
                        )}
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right`}>
                        <RowActionMenu
                          primary={{
                            label: 'Editar',
                            icon: <Edit2 className="w-3 h-3" />,
                            onClick: () => abrirModalEdicao(c),
                          }}
                          items={[
                            {
                              label: 'Excluir Colaborador',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              variant: 'danger',
                              onClick: () => handleExcluir(c),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <DataTableFooter
            grid={excelColab}
            exportFilename="colaboradores"
            exportColumns={[
              { label: 'Colaborador', colKey: 'nome' },
              { label: 'Cargo', colKey: 'cargo' },
              { label: 'Vínculo', colKey: 'vinculo' },
              { label: 'Status', colKey: 'status' },
              { label: 'Telefone', colKey: 'telefone' },
              { label: 'Usuário App', colKey: 'usuario' },
            ]}
          />
        </div>
      )}

      {/* Modal Cadastro / Edição Colaborador */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                    {colabEditando ? 'Editar Colaborador' : 'Novo Colaborador'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dados cadastrais de RH, cargo padrão, vínculo de acesso e habilitação
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
              {/* Guias do Modal */}
              <div className="px-5 pt-3 pb-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAbaModal('DADOS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    abaModal === 'DADOS'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Dados & Cargo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAbaModal('ACESSO')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    abaModal === 'ACESSO'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Acesso ao Sistema</span>
                  {acessoHabilitado && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                  )}
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {abaModal === 'DADOS' && (
                  <>
                {/* OCR Document Import Banner */}
                <div className="bg-blue-50/60 dark:bg-blue-950/20 border border-dashed border-blue-300 dark:border-blue-800 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-lg shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Importar Documento Pessoal (CNH/RG/CPF)
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Envie foto ou PDF para preencher Nome, CPF, CNH, Categoria e Validade com IA.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-all shrink-0 flex items-center gap-1.5 cursor-pointer"
                  >
                    {ocrLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Lendo...
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        Enviar Foto/PDF
                      </>
                    )}
                  </button>
                </div>

                {ocrSuccessMsg && (
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{ocrSuccessMsg}</span>
                  </div>
                )}

                {ocrErrorMsg && (
                  <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{ocrErrorMsg}</span>
                  </div>
                )}

                {/* Seção 1: Dados Pessoais & Contato */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" />
                    Dados Pessoais & Contato
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Marcos Vinicius da Silva"
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Status RH
                      </label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as any)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="ATIVO">Ativo</option>
                        <option value="INATIVO">Inativo</option>
                        <option value="AFASTADO">Afastado</option>
                      </select>
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Telefone / WhatsApp *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="(11) 99999-9999"
                        value={telefone}
                        onChange={(e) => setTelefone(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        E-mail
                      </label>
                      <input
                        type="email"
                        placeholder="colaborador@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        CPF
                      </label>
                      <input
                        type="text"
                        placeholder="000.000.000-00"
                        value={cpf}
                        onChange={(e) => setCpf(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        RG
                      </label>
                      <input
                        type="text"
                        placeholder="00.000.000-0"
                        value={rg}
                        onChange={(e) => setRg(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Seção 2: Cargo, Acesso & Admissão */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Cargo, Acesso & Admissão
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-12">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Cargo / Função Padrão
                      </label>
                      {rolesDisponiveis.length > 0 ? (
                        <div className="space-y-1.5">
                          <select
                            value={rolesDisponiveis.some((r) => r.name === cargo) ? cargo : '__CUSTOM__'}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__CUSTOM__') return;
                              if (isCargoLotadoParaColaborador(val)) {
                                toast.aviso(`O cargo "${val}" não possui vagas disponíveis.`);
                                return;
                              }
                              setCargo(val);
                            }}
                            className={`w-full px-3 py-1.5 bg-white dark:bg-slate-900 border rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                              isCargoLotadoParaColaborador(cargo)
                                ? 'border-rose-500 focus:ring-rose-500'
                                : 'border-slate-200 dark:border-slate-700 focus:ring-blue-500'
                            }`}
                          >
                            {rolesDisponiveis.map((r) => {
                              const ocupadas = r.vagasOcupadas ?? 0;
                              const total = r.quantidadeVagas || 1;
                              const disp = r.vagasDisponiveis ?? Math.max(0, total - ocupadas);
                              const lotado = isCargoLotadoParaColaborador(r.name);
                              const atividades = [
                                r.realizaEntregas ? 'Entregas' : '',
                                r.atuaNaProducao ? 'Produção' : '',
                              ].filter(Boolean);
                              return (
                                <option key={r.id} value={r.name} disabled={lotado}>
                                  {r.name} ({r.department || 'Geral'}
                                  {atividades.length > 0 ? ` • ${atividades.join(', ')}` : ''}) —{' '}
                                  {disp > 0 ? `${disp} vaga(s) livre(s)` : 'LOTADO (sem vagas)'} [{ocupadas}/{total}]
                                </option>
                              );
                            })}
                            {!rolesDisponiveis.some((r) => r.name === cargo) && cargo && (
                              <option value="__CUSTOM__">{cargo} (Personalizado)</option>
                            )}
                          </select>
                          {isCargoLotadoParaColaborador(cargo) && (
                            <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>Cargo sem vagas disponíveis. Escolha outro ou ajuste as vagas em Cargos & Ocupação.</span>
                            </p>
                          )}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Ex: Entregador de Rota"
                          value={cargo}
                          onChange={(e) => setCargo(e.target.value)}
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      )}
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Vínculo
                      </label>
                      <select
                        value={tipoVinculo}
                        onChange={(e) => setTipoVinculo(e.target.value === 'FREELANCER' ? 'FREELANCER' : 'CLT')}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="CLT">CLT</option>
                        <option value="FREELANCER">Freelancer</option>
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Data de Admissão
                      </label>
                      <input
                        type="date"
                        value={dataAdmissao}
                        onChange={(e) => setDataAdmissao(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Data de Demissão
                      </label>
                      <input
                        type="date"
                        value={dataDemissao}
                        onChange={(e) => setDataDemissao(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Seção 3: Habilitação (CNH) */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Habilitação (CNH)
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Número da CNH
                      </label>
                      <input
                        type="text"
                        placeholder="00000000000"
                        value={cnh}
                        onChange={(e) => setCnh(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Categoria CNH
                      </label>
                      <select
                        value={categoriaCnh}
                        onChange={(e) => setCategoriaCnh(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="A">A (Moto)</option>
                        <option value="B">B (Carro)</option>
                        <option value="AB">AB (Moto e Carro)</option>
                        <option value="C">C (Caminhão)</option>
                        <option value="D">D (Passageiros)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Validade da CNH
                      </label>
                      <input
                        type="date"
                        value={validadeCnh}
                        onChange={(e) => setValidadeCnh(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Observações */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Observações Gerais
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Anotações gerais sobre o colaborador..."
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  />
                </div>
                  </>
                )}

                {abaModal === 'ACESSO' && (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-slate-900 dark:text-white block">
                          Possui acesso ao sistema / aplicativo
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Nome, telefone e cargo ({cargo || '—'}) são herdados automaticamente deste colaborador.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAcessoHabilitado((prev) => !prev)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          acessoHabilitado ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                            acessoHabilitado ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {acessoHabilitado && (
                      <>
                        {usuarios.filter((u) => u.perfil !== 'SUPER_ADMIN').length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAcessoModo('NOVO');
                                setUsuarioIdVinculado('');
                                setAcessoLogin(email || '');
                                setAcessoSenha('');
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                acessoModo === 'NOVO'
                                  ? 'bg-blue-50 border-blue-400 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Criar Novo Usuário
                            </button>
                            <button
                              type="button"
                              onClick={() => setAcessoModo('EXISTENTE')}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                acessoModo === 'EXISTENTE'
                                  ? 'bg-blue-50 border-blue-400 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Vincular / Editar Usuário Existente
                            </button>
                          </div>
                        )}

                        {acessoModo === 'EXISTENTE' && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Selecionar Usuário Existente
                            </label>
                            <select
                              value={usuarioIdVinculado}
                              onChange={(e) => {
                                const uid = e.target.value;
                                setUsuarioIdVinculado(uid);
                                const usr = usuarios.find((u) => u.id === uid);
                                if (usr) {
                                  setAcessoLogin(usr.login || usr.email || '');
                                  setAcessoSenha('');
                                  setAcessoPin(usr.pinAcesso || '');
                                  setAcessoPerfil(usr.perfil || 'ATENDENTE_PDV');
                                  setAcessoAtivo(usr.ativo !== false);
                                  setAcessoPermissoes({ ...(usr.permissoes || {}) });
                                }
                              }}
                              className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Escolha um usuário --</option>
                              {usuarios
                                .filter((u) => u.perfil !== 'SUPER_ADMIN')
                                .map((u) => {
                                  const outroColab = colaboradores.find(
                                    (col) => col.id !== colabEditando?.id && col.usuarioIdVinculado === u.id
                                  );
                                  return (
                                    <option key={u.id} value={u.id}>
                                      {u.nome} — @{u.login} ({u.ativo ? 'Ativo' : 'Inativo'})
                                      {outroColab ? ` • vinculado a ${outroColab.nome}` : ''}
                                    </option>
                                  );
                                })}
                            </select>
                          </div>
                        )}

                        <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Login / E-mail de Acesso *
                              </label>
                              <input
                                type="text"
                                placeholder="Ex: joao@empresa.com.br ou joao.pdv"
                                value={acessoLogin}
                                onChange={(e) => setAcessoLogin(e.target.value.toLowerCase().trim())}
                                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                {acessoModo === 'EXISTENTE' && usuarioIdVinculado
                                  ? 'Nova Senha (em branco mantém atual)'
                                  : 'Senha de Acesso * (mín. 6 caracteres)'}
                              </label>
                              <div className="relative">
                                <input
                                  type={acessoMostrarSenha ? 'text' : 'password'}
                                  placeholder={acessoModo === 'EXISTENTE' ? '••••••' : 'Digite a senha'}
                                  value={acessoSenha}
                                  onChange={(e) => setAcessoSenha(e.target.value)}
                                  className="w-full px-3 py-1.5 pr-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => setAcessoMostrarSenha((p) => !p)}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  {acessoMostrarSenha ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Perfil de Acesso
                              </label>
                              <select
                                value={acessoPerfil}
                                onChange={(e) => setAcessoPerfil(e.target.value as PerfilUsuario)}
                                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="ADMIN">Administrador</option>
                                <option value="GERENTE">Gerente</option>
                                <option value="ATENDENTE_PDV">Atendente PDV</option>
                                <option value="ENTREGADOR">Entregador</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                PIN Rápido PDV (4-6 dígitos)
                              </label>
                              <input
                                type="text"
                                maxLength={6}
                                placeholder="Ex: 1234"
                                value={acessoPin}
                                onChange={(e) => setAcessoPin(e.target.value.replace(/\D/g, ''))}
                                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          </div>

                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={acessoAtivo}
                              onChange={(e) => setAcessoAtivo(e.target.checked)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span>Conta de acesso ativa (pode fazer login)</span>
                          </label>
                        </div>

                        <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                              <Shield className="w-3.5 h-3.5" />
                              Permissões Operacionais
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const roleAtual = getRolePorNome(cargo);
                                if (roleAtual?.permissions) {
                                  setAcessoPermissoes({ ...roleAtual.permissions });
                                  toast.info(`Permissões copiadas do cargo "${roleAtual.name}".`);
                                }
                              }}
                              className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                            >
                              Copiar do Cargo
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {PERMISSOES_ACESSO_LISTA.map((p) => (
                              <label
                                key={p.key}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(acessoPermissoes[p.key])}
                                  onChange={(e) =>
                                    setAcessoPermissoes((prev) => ({ ...prev, [p.key]: e.target.checked }))
                                  }
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span>{p.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Salvando...' : colabEditando ? 'Atualizar Colaborador' : 'Salvar Colaborador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
