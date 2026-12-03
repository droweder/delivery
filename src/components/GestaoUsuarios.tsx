import React, { useState } from 'react';
import { Colaborador, Entregador, PerfilUsuario, PermissoesUsuario, Usuario } from '../types';
import {
  Users,
  Shield,
  UserCheck,
  UserX,
  KeyRound,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  Lock,
  Unlock,
  Sliders,
  Sparkles,
  FileCheck,
  Phone,
  Mail,
  Smartphone,
  Truck,
  RotateCcw,
  ShoppingBag,
  Database,
  BarChart3,
  Search,
  Filter,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  Briefcase,
} from 'lucide-react';
import { formatarDataHora } from '../lib/thermalPrinter';
import { GestaoCargos } from './GestaoCargos';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';

interface Props {
  usuarios: Usuario[];
  colaboradores?: Colaborador[];
  entregadores: Entregador[];
  usuarioLogado: Usuario;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onSalvarUsuario: (usuario: Partial<Usuario> & { id?: string }) => Promise<void>;
  onToggleAtivo: (id: string) => Promise<void>;
  onExcluirUsuario: (id: string) => Promise<void>;
  onTrocarUsuarioAtivo?: (usuario: Usuario) => void;
  embeddedInCadastros?: boolean;
  buscaExterna?: string;
  forcedTab?: AbaUsuarios;
}

const PERFIS_INFO: Record<
  PerfilUsuario,
  { label: string; badgeClass: string; desc: string; icon: React.ComponentType<any> }
> = {
  SUPER_ADMIN: {
    label: 'Super Admin (Criador)',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
    desc: 'Criador da plataforma com acesso irrestrito global e gestão multi-tenant de todas as empresas.',
    icon: Shield,
  },
  ADMIN: {
    label: 'Administrador Geral',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/60',
    desc: 'Acesso irrestrito a todos os módulos, cadastros, relatórios e gestão de usuários da empresa.',
    icon: Shield,
  },
  GERENTE: {
    label: 'Gerente da Conveniência',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
    desc: 'Controle de vendas, estoque, acertos de caixa, despachos e auditoria de pedidos.',
    icon: Sliders,
  },
  ATENDENTE_PDV: {
    label: 'Atendente / Operador PDV',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
    desc: 'Emissão ágil de pedidos, cadastro de novos clientes e correção de devoluções.',
    icon: ShoppingBag,
  },
  ENTREGADOR: {
    label: 'Entregador / Motorista',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    desc: 'Execução de entregas no app móvel, baixa offline e devolução de pedidos p/ correção.',
    icon: Truck,
  },
};

export const LISTA_PERMISSOES_DETALHADAS: Array<{
  chave: keyof PermissoesUsuario;
  titulo: string;
  descricao: string;
  categoria: 'Vendas & PDV' | 'Operação & Frota' | 'Financeiro & Estoque' | 'Sistema & Cadastros';
}> = [
  {
    chave: 'emitirPedidos',
    titulo: 'Emitir Pedidos no PDV',
    descricao: 'Permite abrir novos pedidos rápidos e vincular itens e clientes.',
    categoria: 'Vendas & PDV',
  },
  {
    chave: 'editarPedidos',
    titulo: 'Editar e Corrigir Pedidos',
    descricao: 'Permite alterar endereços, itens, formas de pagamento e observações de pedidos.',
    categoria: 'Vendas & PDV',
  },
  {
    chave: 'cancelarPedidos',
    titulo: 'Cancelar Pedidos com Estorno',
    descricao: 'Permite cancelar pedidos e efetuar o estorno de mercadorias no estoque.',
    categoria: 'Vendas & PDV',
  },
  {
    chave: 'despacharPedidos',
    titulo: 'Despacho & Atribuição de Rotas',
    descricao: 'Permite atribuir pedidos a entregadores e emitir rotas no Kanban.',
    categoria: 'Operação & Frota',
  },
  {
    chave: 'devolverPedidos',
    titulo: 'Devolver Pedidos para Correção',
    descricao: 'Permite ao entregador/operador devolver pedidos divergentes para o emitente.',
    categoria: 'Operação & Frota',
  },
  {
    chave: 'realizarAcertoCaixa',
    titulo: 'Acerto de Caixa de Entregadores',
    descricao: 'Permite conferir valores recebidos, maquininhas PIX e fechar caixa de motoristas.',
    categoria: 'Financeiro & Estoque',
  },
  {
    chave: 'ajustarEstoque',
    titulo: 'Ajustar Estoque de Vasilhames & Gás',
    descricao: 'Permite alterar contagem de cascos cheios, vazios e produtos da conveniência.',
    categoria: 'Financeiro & Estoque',
  },
  {
    chave: 'verDashboardGerencial',
    titulo: 'Dashboard Gerencial & Métricas',
    descricao: 'Visualização de faturamento, ticket médio, gráficos e ranking de entregadores.',
    categoria: 'Financeiro & Estoque',
  },
  {
    chave: 'acessarCadastros',
    titulo: 'Acessar Central de Cadastros',
    descricao: 'Visualizar e gerenciar cadastros de produtos, clientes, bairros e colaboradores.',
    categoria: 'Sistema & Cadastros',
  },
  {
    chave: 'gerenciarUsuarios',
    titulo: 'Gestão de Usuários & Permissões',
    descricao: 'Criar novos usuários, alterar senhas e definir acessos de cada operador.',
    categoria: 'Sistema & Cadastros',
  },
  {
    chave: 'importarErp',
    titulo: 'Importação de Catálogo ERP',
    descricao: 'Importar planilhas e arquivos JSON de produtos do ERP da conveniência.',
    categoria: 'Sistema & Cadastros',
  },
];

export type AbaUsuarios = 'TODOS' | 'ADMIN' | 'GERENTE' | 'ATENDENTE_PDV' | 'ENTREGADOR' | 'CARGOS';

export const PERMISSOES_PADRAO_PERFIL: Record<PerfilUsuario, Partial<Record<keyof PermissoesUsuario, boolean>>> = {
  SUPER_ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    realizarAcertoCaixa: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    importarErp: true,
  },
  ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    realizarAcertoCaixa: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    importarErp: true,
  },
  GERENTE: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    realizarAcertoCaixa: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: false,
    importarErp: true,
  },
  ATENDENTE_PDV: {
    emitirPedidos: true,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: true,
    devolverPedidos: false,
    realizarAcertoCaixa: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: true,
    gerenciarUsuarios: false,
    importarErp: false,
  },
  ENTREGADOR: {
    emitirPedidos: false,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: false,
    devolverPedidos: true,
    realizarAcertoCaixa: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    importarErp: false,
  },
};

export const GestaoUsuarios: React.FC<Props> = ({
  usuarios,
  colaboradores = [],
  entregadores,
  usuarioLogado,
  activeTab = 'cad_usuarios',
  setActiveTab = () => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onSalvarUsuario,
  onToggleAtivo,
  onExcluirUsuario,
  onTrocarUsuarioAtivo,
  embeddedInCadastros = false,
  buscaExterna,
  forcedTab,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const [busca, setBusca] = useState('');
  const [abaAtivaState, setAbaAtiva] = useState<AbaUsuarios>(forcedTab || 'TODOS');
  const abaAtiva = forcedTab || abaAtivaState;
  const termoBuscaRaw = embeddedInCadastros && buscaExterna !== undefined ? buscaExterna : busca;
  const termoBusca = termoBuscaRaw.toLowerCase();
  const [usuarioModal, setUsuarioModal] = useState<Partial<Usuario> | null>(null);
  const [abaModalUsuario, setAbaModalUsuario] = useState<'dados' | 'perfil' | 'permissoes'>('dados');
  const [isEditando, setIsEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [mostrarSenhaModal, setMostrarSenhaModal] = useState(false);
  const [mostrarSenhaDireta, setMostrarSenhaDireta] = useState(false);
  const [modalTrocarSenhaUser, setModalTrocarSenhaUser] = useState<Usuario | null>(null);
  const [novaSenhaDireta, setNovaSenhaDireta] = useState('');
  const [confirmarSenhaDireta, setConfirmarSenhaDireta] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [templatesCustom, setTemplatesCustom] = useState<Partial<Record<PerfilUsuario, Partial<PermissoesUsuario>>>>({});
  const [assumindoId, setAssumindoId] = useState<string | null>(null);

  React.useEffect(() => {
    fetch('/api/permissoes/perfil-templates')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.efetivos) {
          setTemplatesCustom(data.efetivos);
        }
      })
      .catch(() => {});
  }, []);

  const handleAssumirSessao = async (u: Usuario) => {
    try {
      setAssumindoId(u.id);
      const res = await fetch(`/api/usuarios/${u.id}/assumir-sessao`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível assumir a sessão deste usuário.');
      }
      if (data.token) {
        localStorage.setItem('delivery_auth_token', data.token);
      }
      if (data.usuario) {
        localStorage.setItem('delivery_auth_user', JSON.stringify(data.usuario));
      }
      toast.sucesso(`Sessão alternada para ${u.nome}.`);
      if (onTrocarUsuarioAtivo) {
        onTrocarUsuarioAtivo(data.usuario || u);
      } else {
        window.setTimeout(() => window.location.reload(), 300);
      }
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Assumir Sessão',
        mensagem: err?.message || 'Falha ao assumir sessão do usuário.',
        nivel: 'alerta',
      });
    } finally {
      setAssumindoId(null);
    }
  };

  const funcaoDe = (u: Usuario) => {
    const vinculo = colaboradores.find((c) => c.usuarioIdVinculado === u.id);
    return (vinculo?.cargo || u.cargo || '').trim();
  };

  const usuariosFiltrados = usuarios.filter((u) => {
    const funcao = funcaoDe(u);
    const matchBusca =
      !termoBusca ||
      u.nome.toLowerCase().includes(termoBusca) ||
      u.login.toLowerCase().includes(termoBusca) ||
      funcao.toLowerCase().includes(termoBusca) ||
      (u.cargo && u.cargo.toLowerCase().includes(termoBusca)) ||
      (u.email && u.email.toLowerCase().includes(termoBusca)) ||
      (u.telefone && u.telefone.includes(termoBuscaRaw));
    const matchPerfil = abaAtiva === 'TODOS' || u.perfil === abaAtiva;
    return matchBusca && matchPerfil;
  });

  const abrirModalNovo = () => {
    setUsuarioModal({
      nome: '',
      login: '',
      email: '',
      telefone: '',
      cargo: 'Atendente',
      perfil: 'ATENDENTE_PDV',
      ativo: true,
      senha: '',
      pinAcesso: '',
      permissoes: {
        emitirPedidos: true,
        despacharPedidos: false,
        cancelarPedidos: false,
        editarPedidos: true,
        devolverPedidos: false,
        realizarAcertoCaixa: false,
        ajustarEstoque: false,
        verDashboardGerencial: false,
        acessarCadastros: true,
        gerenciarUsuarios: false,
        importarErp: false,
      },
    });
    setMostrarSenhaModal(false);
    setIsEditando(false);
    setAbaModalUsuario('dados');
    setMensagemErro(null);
  };

  const abrirModalEditar = (u: Usuario) => {
    setUsuarioModal({ ...u, cargo: funcaoDe(u) || u.cargo, senha: '', pinAcesso: '', permissoes: { ...u.permissoes } });
    setMostrarSenhaModal(false);
    setIsEditando(true);
    setAbaModalUsuario('dados');
    setMensagemErro(null);
  };

  const handleConfirmarTrocaSenhaDireta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTrocarSenhaUser) return;
    if (novaSenhaDireta.trim().length < 6) {
      toast.aviso('A nova senha deve conter pelo menos 6 caracteres.');
      return;
    }
    if (novaSenhaDireta.trim() !== confirmarSenhaDireta.trim()) {
      toast.aviso('As senhas digitadas não conferem.');
      return;
    }
    setTrocandoSenha(true);
    try {
      const res = await fetch(`/api/usuarios/${modalTrocarSenhaUser.id}/alterar-senha`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novaSenha: novaSenhaDireta.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao alterar senha');
      }
      setModalTrocarSenhaUser(null);
      setNovaSenhaDireta('');
      setConfirmarSenhaDireta('');
      setMensagemSucesso(data.mensagem || 'Senha alterada com sucesso!');
      setTimeout(() => setMensagemSucesso(null), 4000);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Alterar Senha',
        mensagem: err?.message || 'Erro ao alterar senha.',
        nivel: 'critico',
      });
    } finally {
      setTrocandoSenha(false);
    }
  };

  const fecharModal = () => {
    setUsuarioModal(null);
    setIsEditando(false);
    setMensagemErro(null);
  };

  const handlePerfilChange = (novoPerfil: PerfilUsuario) => {
    if (!usuarioModal) return;

    const basePadrao = PERMISSOES_PADRAO_PERFIL[novoPerfil] || PERMISSOES_PADRAO_PERFIL.ATENDENTE_PDV;
    const customPerfil = templatesCustom[novoPerfil] || {};
    const novasPermissoes: PermissoesUsuario = {
      emitirPedidos: Boolean(customPerfil.emitirPedidos ?? basePadrao.emitirPedidos),
      despacharPedidos: Boolean(customPerfil.despacharPedidos ?? basePadrao.despacharPedidos),
      cancelarPedidos: Boolean(customPerfil.cancelarPedidos ?? basePadrao.cancelarPedidos),
      editarPedidos: Boolean(customPerfil.editarPedidos ?? basePadrao.editarPedidos),
      devolverPedidos: Boolean(customPerfil.devolverPedidos ?? basePadrao.devolverPedidos),
      realizarAcertoCaixa: Boolean(customPerfil.realizarAcertoCaixa ?? basePadrao.realizarAcertoCaixa),
      ajustarEstoque: Boolean(customPerfil.ajustarEstoque ?? basePadrao.ajustarEstoque),
      verDashboardGerencial: Boolean(customPerfil.verDashboardGerencial ?? basePadrao.verDashboardGerencial),
      acessarCadastros: Boolean(customPerfil.acessarCadastros ?? basePadrao.acessarCadastros),
      gerenciarUsuarios: Boolean(customPerfil.gerenciarUsuarios ?? basePadrao.gerenciarUsuarios),
      importarErp: Boolean(customPerfil.importarErp ?? basePadrao.importarErp),
    };

    setUsuarioModal({
      ...usuarioModal,
      perfil: novoPerfil,
      // O cargo/função não é alterado aqui: é gerenciado em "Cargos & Ocupação".
      // Apenas novos usuários recebem um cargo inicial sugerido pelo perfil.
      cargo: isEditando
        ? usuarioModal.cargo
        : novoPerfil === 'ADMIN'
        ? 'Administrador'
        : novoPerfil === 'GERENTE'
        ? 'Gerente Geral'
        : novoPerfil === 'ENTREGADOR'
        ? 'Entregador'
        : 'Atendente de Caixa',
      permissoes: novasPermissoes,
    });
  };

  const togglePermissao = (chave: keyof PermissoesUsuario) => {
    if (!usuarioModal || !usuarioModal.permissoes) return;
    setUsuarioModal({
      ...usuarioModal,
      permissoes: {
        ...usuarioModal.permissoes,
        [chave]: !usuarioModal.permissoes[chave],
      },
    });
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuarioModal?.nome || !usuarioModal?.login) {
      setMensagemErro('Nome e login são campos obrigatórios.');
      return;
    }
    const senhaInformada = String(usuarioModal.senha || '').trim();
    if (!isEditando && senhaInformada.length < 6) {
      setMensagemErro('Informe uma senha de acesso com pelo menos 6 caracteres para o novo usuário.');
      return;
    }
    if (isEditando && senhaInformada.length > 0 && senhaInformada.length < 6) {
      setMensagemErro('Se desejar alterar a senha, informe pelo menos 6 caracteres.');
      return;
    }

    try {
      setSalvando(true);
      setMensagemErro(null);
      await onSalvarUsuario(usuarioModal);
      setMensagemSucesso(
        isEditando ? 'Usuário atualizado com sucesso!' : 'Novo usuário cadastrado com sucesso!'
      );
      fecharModal();
      setTimeout(() => setMensagemSucesso(null), 4000);
    } catch (err: any) {
      setMensagemErro(err.message || 'Erro ao salvar usuário');
    } finally {
      setSalvando(false);
    }
  };

  const tabsUsuarios: TabItem<AbaUsuarios>[] = [
    { id: 'TODOS', label: 'Todos os Usuários', badge: usuarios.length, icon: Users },
    { id: 'ADMIN', label: 'Admins', badge: usuarios.filter((u) => u.perfil === 'ADMIN').length, icon: Shield },
    { id: 'GERENTE', label: 'Gerentes', badge: usuarios.filter((u) => u.perfil === 'GERENTE').length, icon: Sliders },
    { id: 'ATENDENTE_PDV', label: 'Atendentes PDV', badge: usuarios.filter((u) => u.perfil === 'ATENDENTE_PDV').length, icon: ShoppingBag },
    { id: 'ENTREGADOR', label: 'Entregadores', badge: usuarios.filter((u) => u.perfil === 'ENTREGADOR').length, icon: Truck },
    ...(!embeddedInCadastros
      ? [
          { id: 'CARGOS' as AbaUsuarios, label: 'Cargos & Ocupação', icon: Briefcase },
        ]
      : []),
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      {embeddedInCadastros && (
        <TopBarActions>
          <button
            onClick={abrirModalNovo}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Usuário</span>
          </button>
        </TopBarActions>
      )}

      {!embeddedInCadastros && (
        <>
          {/* Ações e Pesquisa Contextuais Montadas Diretamente na Barra Superior */}
          <TopBarActions>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, login, cargo..."
                className="w-36 sm:w-56 pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-800 border border-slate-700 focus:border-blue-500 text-white placeholder-slate-400 focus:outline-none transition-all shadow-inner"
              />
              {busca && (
                <button
                  onClick={() => setBusca('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>

            <button
              onClick={abrirModalNovo}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Usuário</span>
            </button>
          </TopBarActions>

          <TopBarTabs>
            <SegmentedTabs
              tabs={tabsUsuarios}
              activeTab={abaAtiva}
              onChange={(tab) => {
                setAbaAtiva(tab);
                setBusca('');
              }}
              variant="topbar"
              size="sm"
            />
          </TopBarTabs>
        </>
      )}

      {embeddedInCadastros && !forcedTab && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            tabs={tabsUsuarios}
            activeTab={abaAtiva}
            onChange={(tab) => {
              setAbaAtiva(tab);
              setBusca('');
            }}
            size="sm"
          />
          <button
            type="button"
            onClick={abrirModalNovo}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Usuário</span>
          </button>
        </div>
      )}

      {mensagemSucesso && (
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold flex items-center gap-2 animate-fade-in shadow-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{mensagemSucesso}</span>
        </div>
      )}

      {abaAtiva === 'CARGOS' && (
        <GestaoCargos usuarios={usuarios} usuarioLogado={usuarioLogado} />
      )}

      {/* ========================================================================= */}
      {/* ABA: TABELA DE USUÁRIOS (TODOS OU FILTRADO POR PERFIL)                    */}
      {/* ========================================================================= */}
      {abaAtiva !== 'CARGOS' && (
        usuariosFiltrados.length === 0 ? (
          <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
            <Users className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-base font-bold text-slate-700 dark:text-slate-200">
              Nenhum colaborador encontrado
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Ajuste os filtros de pesquisa ou cadastre um novo colaborador.
            </p>
          </div>
        ) : (
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-2 px-3">Colaborador / Acesso</th>
                    <th className="py-2 px-3">Perfil / Nível</th>
                    <th className="py-2 px-3">Cargo / Função</th>
                    <th className="py-2 px-3">Contato</th>
                    <th className="py-2 px-3">Cadastro</th>
                    <th className="py-2 px-3 text-center">Senha</th>
                    <th className="py-2 px-3 text-center">Permissões</th>
                    <th className="py-2 px-3 text-center">Status</th>
                    <th className="py-2 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {usuariosFiltrados.map((u) => {
                    const perfilInfo = PERFIS_INFO[u.perfil] || PERFIS_INFO.ATENDENTE_PDV;
                    const PerfilIcon = perfilInfo.icon;
                    const isCurrentUser = usuarioLogado?.id === u.id;
                    const totalPermissoesAtivas = Object.values(u.permissoes || {}).filter(Boolean).length;

                    return (
                      <tr
                        key={u.id}
                        className={`hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors group ${
                          isCurrentUser ? 'bg-blue-50/20 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        {/* Colaborador / Acesso */}
                        <td className="py-1.5 px-3">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-[11px] text-white shadow-xs shrink-0 ${
                                u.perfil === 'SUPER_ADMIN'
                                  ? 'bg-gradient-to-br from-amber-500 to-amber-600 text-slate-950'
                                  : u.perfil === 'ADMIN'
                                  ? 'bg-gradient-to-br from-purple-600 to-indigo-700'
                                  : u.perfil === 'GERENTE'
                                  ? 'bg-gradient-to-br from-blue-600 to-cyan-700'
                                  : u.perfil === 'ENTREGADOR'
                                  ? 'bg-gradient-to-br from-amber-500 to-orange-600'
                                  : 'bg-gradient-to-br from-emerald-500 to-teal-700'
                              }`}
                            >
                              {u.nome
                                .split(' ')
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join('')
                                .toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-white truncate">
                                  {u.nome}
                                </span>
                                {isCurrentUser && (
                                  <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 text-[9px] font-black shrink-0">
                                    VOCÊ
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                @{u.login}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Perfil / Nível */}
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${perfilInfo.badgeClass}`}
                          >
                            <PerfilIcon className="w-3 h-3 shrink-0" />
                            <span>{perfilInfo.label}</span>
                          </span>
                        </td>

                        {/* Cargo / Função */}
                        <td className="py-1.5 px-3 text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-xs">{funcaoDe(u) || 'Não especificado'}</span>
                        </td>

                        {/* Contato */}
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          {u.telefone || u.email ? (
                            <div className="space-y-0.5 text-[11px]">
                              {u.telefone && (
                                <div className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  <span>{u.telefone}</span>
                                </div>
                              )}
                              {u.email && (
                                <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                  <Mail className="w-3 h-3 text-slate-400" />
                                  <span className="truncate max-w-[150px]">{u.email}</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </td>

                        <td className="py-1.5 px-3 whitespace-nowrap">
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            {formatarDataHora(u.criadoEm)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Acesso {formatarDataHora(u.ultimoAcesso)}
                          </div>
                        </td>

                        {/* Senha */}
                        <td className="py-1.5 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setModalTrocarSenhaUser(u);
                              setNovaSenhaDireta('');
                              setConfirmarSenhaDireta('');
                              setMostrarSenhaDireta(false);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/60 text-slate-700 hover:text-blue-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer transition-colors"
                            title="Definir ou alterar senha de acesso"
                          >
                            <KeyRound className="w-3 h-3 text-blue-500" />
                            <span>Trocar Senha</span>
                          </button>
                        </td>

                        {/* Permissões */}
                        <td className="py-1.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                              totalPermissoesAtivas >= 10
                                ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                                : totalPermissoesAtivas >= 6
                                ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <Shield className="w-3 h-3 shrink-0" />
                            <span>{totalPermissoesAtivas} de {LISTA_PERMISSOES_DETALHADAS.length}</span>
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-1.5 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isCurrentUser}
                            onClick={async () => {
                              try {
                                await onToggleAtivo(u.id);
                              } catch (err: any) {
                                await priorityAlert({
                                  titulo: 'Operação Não Permitida',
                                  mensagem: err?.message || 'Erro ao alterar status do usuário.',
                                  nivel: 'alerta',
                                });
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-all ${
                              isCurrentUser
                                ? 'opacity-60 cursor-not-allowed'
                                : 'cursor-pointer active:scale-95'
                            } ${
                              u.ativo
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                            }`}
                            title={
                              isCurrentUser
                                ? 'Você não pode desativar sua própria conta logada'
                                : u.ativo
                                ? 'Clique para desativar acesso'
                                : 'Clique para ativar acesso'
                            }
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${u.ativo ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                            <span>{u.ativo ? 'Ativo' : 'Inativo'}</span>
                          </button>
                        </td>

                        {/* Ações */}
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {!isCurrentUser &&
                              u.ativo &&
                              (onTrocarUsuarioAtivo ||
                                usuarioLogado.perfil === 'ADMIN' ||
                                usuarioLogado.perfil === 'SUPER_ADMIN' ||
                                usuarioLogado.permissoes?.gerenciarUsuarios) && (
                                <button
                                  type="button"
                                  disabled={assumindoId === u.id}
                                  onClick={() => handleAssumirSessao(u)}
                                  className="px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                                  title="Assumir sessão deste usuário"
                                >
                                  {assumindoId === u.id ? '...' : 'Assumir'}
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => abrirModalEditar(u)}
                              className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Editar usuário e permissões"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {usuarios.length > 1 && !isCurrentUser && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirmDialog({
                                    titulo: 'Excluir Usuário?',
                                    mensagem: `Deseja realmente excluir o colaborador "${u.nome}"?`,
                                    textoConfirmar: 'Excluir',
                                    variante: 'perigo',
                                  });
                                  if (ok) {
                                    try {
                                      await onExcluirUsuario(u.id);
                                    } catch (err: any) {
                                      await priorityAlert({
                                        titulo: 'Erro ao Excluir',
                                        mensagem: err?.message || 'Não foi possível excluir este usuário.',
                                        nivel: 'alerta',
                                      });
                                    }
                                  }
                                }}
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Excluir colaborador"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="py-3 px-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
              <span>
                Mostrando <strong>{usuariosFiltrados.length}</strong> de <strong>{usuarios.length}</strong> colaboradores cadastrados
              </span>
              <span className="text-[11px] text-slate-400">
                Dica: Clique no Status do usuário para ativar ou bloquear o acesso imediatamente.
              </span>
            </div>
          </div>
        )
      )}


      {/* Modal de Criação / Edição de Usuário */}
      {usuarioModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                    {isEditando ? `Editar Usuário: ${usuarioModal.nome}` : 'Cadastrar Novo Colaborador'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dados de acesso, perfil base e permissões operacionais
                  </p>
                </div>
              </div>
              <button
                onClick={fecharModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSalvar} className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              {mensagemErro && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-600 dark:text-rose-300 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{mensagemErro}</span>
                </div>
              )}

              {/* Guias do Modal */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 w-fit">
                {([
                  { id: 'dados', label: 'Dados & Acesso', icon: Users },
                  { id: 'perfil', label: 'Perfil de Acesso', icon: Shield },
                  { id: 'permissoes', label: 'Permissões', icon: KeyRound },
                ] as const).map((t) => {
                  const TabIcon = t.icon;
                  const ativa = abaModalUsuario === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAbaModalUsuario(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                        ativa
                          ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <TabIcon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Guia 1: Dados Pessoais & Acesso */}
              {abaModalUsuario === 'dados' && (
              <div className="space-y-3">
                <h4 className="font-black text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                  Dados Pessoais & Acesso
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nome Completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={usuarioModal.nome || ''}
                      onChange={(e) => setUsuarioModal({ ...usuarioModal, nome: e.target.value })}
                      placeholder="Ex: João da Silva"
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>E-mail de Acesso (Login Supabase) *</span>
                      <span className="text-[10px] text-blue-500 font-normal">Identificador único</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={usuarioModal.email || usuarioModal.login || ''}
                      onChange={(e) => {
                        const val = e.target.value.toLowerCase().trim();
                        setUsuarioModal({ ...usuarioModal, email: val, login: val });
                      }}
                      placeholder="Ex: joao@empresa.com.br"
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>Cargo / Função Atual</span>
                      <span className="text-[10px] text-slate-400 font-normal">Somente leitura</span>
                    </label>
                    <div className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-2 cursor-not-allowed select-none">
                      <Briefcase className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span className="truncate">{usuarioModal.cargo || 'Sem cargo atribuído'}</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      A função é a mesma do cadastro em Colaboradores (RH).
                    </p>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>Senha de Acesso {isEditando ? '' : '*'}</span>
                      <span className="text-[10px] text-slate-400">
                        {isEditando ? 'Em branco mantém a atual' : 'Mín. 6 caracteres'}
                      </span>
                    </label>
                    <div className="relative">
                      <input
                        type={mostrarSenhaModal ? 'text' : 'password'}
                        value={usuarioModal.senha ?? ''}
                        onChange={(e) =>
                          setUsuarioModal({
                            ...usuarioModal,
                            senha: e.target.value,
                          })
                        }
                        placeholder={isEditando ? '•••••• (mantém a atual)' : 'Digite a senha de login'}
                        className="w-full p-2.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono focus:outline-hidden focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarSenhaModal(!mostrarSenhaModal)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={mostrarSenhaModal ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {mostrarSenhaModal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>PIN Rápido PDV (Opcional)</span>
                      <span className="text-[10px] text-slate-400">4 a 6 dígitos numéricos</span>
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={usuarioModal.pinAcesso || ''}
                      onChange={(e) =>
                        setUsuarioModal({
                          ...usuarioModal,
                          pinAcesso: e.target.value.replace(/\D/g, ''),
                        })
                      }
                      placeholder={isEditando ? 'Em branco mantém PIN atual' : 'Ex: 1234'}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono tracking-widest focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={usuarioModal.telefone || ''}
                      onChange={(e) => setUsuarioModal({ ...usuarioModal, telefone: e.target.value })}
                      placeholder="(11) 98888-7777"
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Vincular a Entregador da Frota (Opcional)
                    </label>
                    <select
                      value={usuarioModal.entregadorIdVinculado || ''}
                      onChange={(e) =>
                        setUsuarioModal({ ...usuarioModal, entregadorIdVinculado: e.target.value || undefined })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                    >
                      <option value="">Nenhum vínculo (Não é motorista)</option>
                      {entregadores.map((ent) => (
                        <option key={ent.id} value={ent.id}>
                          {ent.nome} - {ent.veiculo} ({ent.placa})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              )}

              {/* Guia 2: Perfil de Acesso Base */}
              {abaModalUsuario === 'perfil' && (
              <div className="space-y-3">
                <h4 className="font-black text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                  Perfil de Acesso Base
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['ATENDENTE_PDV', 'GERENTE', 'ADMIN', 'ENTREGADOR'] as PerfilUsuario[]).map((perfilKey) => {
                    const info = PERFIS_INFO[perfilKey];
                    const isSelected = usuarioModal.perfil === perfilKey;
                    const Icon = info.icon;

                    return (
                      <button
                        type="button"
                        key={perfilKey}
                        onClick={() => handlePerfilChange(perfilKey)}
                        className={`p-3 rounded-xl border text-left transition-all flex items-start gap-3 ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 ring-2 ring-blue-500/20'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div
                          className={`p-2 rounded-lg shrink-0 ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-black text-xs text-slate-900 dark:text-white block">
                            {info.label}
                          </span>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                            {info.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Guia 3: Permissões Granulares */}
              {abaModalUsuario === 'permissoes' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                    Permissões Granulares
                  </h4>
                  <span className="text-[10px] text-slate-400">
                    Personalize os privilégios específicos
                  </span>
                </div>

                <div className="space-y-2">
                  {LISTA_PERMISSOES_DETALHADAS.map((perm) => {
                    const ativa = usuarioModal.permissoes?.[perm.chave] || false;
                    return (
                      <div
                        key={perm.chave}
                        onClick={() => togglePermissao(perm.chave)}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                          ativa
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/60'
                            : 'bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-60'
                        }`}
                      >
                        <div className="space-y-0.5 pr-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900 dark:text-white">
                              {perm.titulo}
                            </span>
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold">
                              {perm.categoria}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">{perm.descricao}</p>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                            ativa ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Modal Footer */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={fecharModal}
                  disabled={salvando}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black shadow-md transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{salvando ? 'Salvando...' : isEditando ? 'Salvar Alterações' : 'Criar Colaborador'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mini-Modal Direto de Troca de Senha */}
      {modalTrocarSenhaUser && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/80">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-xs text-slate-900 dark:text-white">
                  Alterar Senha — {modalTrocarSenhaUser.nome}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalTrocarSenhaUser(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleConfirmarTrocaSenhaDireta} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span>Nova Senha (mín. 6 caracteres) *</span>
                  <button
                    type="button"
                    onClick={() => setMostrarSenhaDireta(!mostrarSenhaDireta)}
                    className="text-[10px] text-blue-500 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {mostrarSenhaDireta ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{mostrarSenhaDireta ? 'Ocultar' : 'Mostrar'}</span>
                  </button>
                </label>
                <input
                  type={mostrarSenhaDireta ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={novaSenhaDireta}
                  onChange={(e) => setNovaSenhaDireta(e.target.value)}
                  placeholder="Digite a nova senha (mín. 6 chars)"
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Confirmar Nova Senha *
                </label>
                <input
                  type={mostrarSenhaDireta ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmarSenhaDireta}
                  onChange={(e) => setConfirmarSenhaDireta(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalTrocarSenhaUser(null)}
                  className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={trocandoSenha}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black cursor-pointer disabled:opacity-50"
                >
                  {trocandoSenha ? 'Salvando...' : 'Confirmar Nova Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
