import React, { useEffect, useState } from 'react';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { DataTableFooter, RowActionItem, RowActionMenu, TABLE_TD_CLASS, TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS, TableEmptyRow } from './DataTable';
import { useExcelGrid } from '../lib/excelGrid';
import {
  Briefcase,
  Plus,
  Edit2,
  History,
  ArrowRightLeft,
  UserCheck,
  AlertTriangle,
  Calendar,
  Clock,
  CheckCircle2,
  X,
  Search,
  Shield,
  Users,
  XCircle,
  Trash2,
} from 'lucide-react';
import {
  AssignmentType,
  PermissoesUsuario,
  Role,
  RoleHolderResolution,
  UserRoleAssignment,
  Usuario,
} from '../types';
import { useFeedback } from './FeedbackSystem';
import { TopBarActions } from './TopBarPortal';

interface Props {
  usuarios: Usuario[];
  usuarioLogado: Usuario;
  buscaExterna?: string;
  onRolesChanged?: () => Promise<void> | void;
}

const PERMISSOES_GRUPOS: Array<{
  titulo: string;
  itens: Array<{ key: keyof PermissoesUsuario; label: string }>;
}> = [
  {
    titulo: 'Vendas & PDV',
    itens: [
      { key: 'emitirPedidos', label: 'Emitir Pedidos / OPs' },
      { key: 'editarPedidos', label: 'Editar Pedidos' },
      { key: 'cancelarPedidos', label: 'Cancelar Pedidos' },
    ],
  },
  {
    titulo: 'Operação & Frota',
    itens: [
      { key: 'despacharPedidos', label: 'Despachar Entregas' },
      { key: 'devolverPedidos', label: 'Devolver p/ Correção' },
      { key: 'gerenciarJornadas', label: 'Jornadas de Frota' },
      { key: 'operarCaixaBalcao', label: 'Caixa de Balcão' },
      { key: 'realizarAcertoCaixa', label: 'Acerto de Entregadores' },
    ],
  },
  {
    titulo: 'Financeiro & Estoque',
    itens: [
      { key: 'gerenciarContasPagar', label: 'Contas a Pagar' },
      { key: 'gerenciarContasReceber', label: 'Contas a Receber / Fiado' },
      { key: 'verDreFinanceiro', label: 'DRE & Fechamento' },
      { key: 'ajustarEstoque', label: 'Ajustar Estoque' },
      { key: 'verDashboardGerencial', label: 'Dashboard Gerencial' },
    ],
  },
  {
    titulo: 'Sistema & Cadastros',
    itens: [
      { key: 'acessarCadastros', label: 'Acessar Cadastros' },
      { key: 'gerenciarUsuarios', label: 'Gerenciar Usuários & Cargos' },
      { key: 'configurarRegrasNegocio', label: 'Regras de Negócio' },
      { key: 'importarErp', label: 'Importar ERP' },
    ],
  },
];

const SETORES_SUGERIDOS = [
  'Diretoria',
  'Operações',
  'Comercial / PDV',
  'Logística',
  'PCP',
  'Produção',
  'Financeiro',
  'Geral',
];

const ASSIGNMENT_BADGE: Record<AssignmentType, { label: string; className: string }> = {
  titular: {
    label: 'Titular',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  interino: {
    label: 'Interino',
    className: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
  },
  transicao: {
    label: 'Transição',
    className: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
  },
};

function formatDateTimeBr(iso?: string | null): string {
  if (!iso) return 'Atual (em exercício)';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getVigenciaBadge(
  endDate?: string | null,
  assignmentType?: AssignmentType
): { label: string; className: string } {
  if (!endDate) {
    if (assignmentType === 'interino') {
      return {
        label: 'Interino vigente (sem prazo final)',
        className: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
      };
    }
    if (assignmentType === 'transicao') {
      return {
        label: 'Transição aberta (sem prazo final)',
        className: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
      };
    }
    return {
      label: 'Vigente (indeterminado)',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    };
  }

  const endMs = new Date(endDate).getTime();
  if (!Number.isFinite(endMs)) {
    return {
      label: `Até ${endDate}`,
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }

  const diffMs = endMs - Date.now();
  const dataCurta = new Date(endMs).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (diffMs <= 0) {
    return {
      label: `Expirado em ${dataCurta}`,
      className: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    };
  }

  const diasRestantes = Math.ceil(diffMs / 86400000);
  if (diffMs <= 3 * 86400000) {
    const horasRestantes = Math.max(1, Math.ceil(diffMs / 3600000));
    const tempo = diffMs < 86400000 ? `${horasRestantes}h` : `${diasRestantes}d`;
    return {
      label: `Expira em ${tempo} (${dataCurta})`,
      className: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
    };
  }

  return {
    label: `Vigente até ${dataCurta}`,
    className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
  };
}

function toLocalDateTimeInput(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const GestaoCargos: React.FC<Props> = ({ usuarios, usuarioLogado, buscaExterna, onRolesChanged }) => {
  const { toast, confirmDialog } = useFeedback();
  const [roles, setRoles] = useState<Role[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [busca, setBusca] = useState('');

  // Modal Criar/Editar Cargo
  const [modalRoleAberto, setModalRoleAberto] = useState(false);
  const [roleEditando, setRoleEditando] = useState<Role | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleDepartment, setRoleDepartment] = useState('Operações');
  const [roleQuantidadeVagas, setRoleQuantidadeVagas] = useState(1);
  const [roleIsActive, setRoleIsActive] = useState(true);
  const [roleRealizaEntregas, setRoleRealizaEntregas] = useState(false);
  const [roleAtuaNaProducao, setRoleAtuaNaProducao] = useState(false);
  const [rolePermissions, setRolePermissions] = useState<Partial<PermissoesUsuario>>({});
  const [salvandoRole, setSalvandoRole] = useState(false);

  // Modal Timeline & Handover
  const [roleTimeline, setRoleTimeline] = useState<Role | null>(null);
  const [timeline, setTimeline] = useState<UserRoleAssignment[]>([]);
  const [carregandoTimeline, setCarregandoTimeline] = useState(false);

  // Form Handover
  const [newUserId, setNewUserId] = useState('');
  const [transitionMode, setTransitionMode] = useState<'atribuir' | 'imediato' | 'transicao'>('atribuir');
  const [targetAssignmentId, setTargetAssignmentId] = useState('');
  const [releasePreviousRole, setReleasePreviousRole] = useState(true);
  const [assignmentType, setAssignmentType] = useState<AssignmentType>('titular');
  const [transitionDate, setTransitionDate] = useState(toLocalDateTimeInput());
  const [transitionEndDate, setTransitionEndDate] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [salvandoHandover, setSalvandoHandover] = useState(false);

  // Consulta Temporal Pontual
  const [consultaData, setConsultaData] = useState(toLocalDateTimeInput());
  const [consultaResultado, setConsultaResultado] = useState<RoleHolderResolution | null | undefined>(undefined);
  const [consultandoData, setConsultandoData] = useState(false);

  const podeGerenciar =
    usuarioLogado.perfil === 'SUPER_ADMIN' ||
    usuarioLogado.perfil === 'ADMIN' ||
    Boolean(usuarioLogado.permissoes?.gerenciarUsuarios);

  const carregarRoles = async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/roles');
      if (!res.ok) {
        let msg = `Falha ao carregar cargos (HTTP ${res.status})`;
        try {
          const errData = await res.json();
          if (errData?.error) msg = errData.error;
        } catch {}
        throw new Error(msg);
      }
      const data = await res.json();
      setRoles(Array.isArray(data) ? data : []);
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao carregar cargos.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarRoles();
  }, []);

  const abrirModalNovoRole = () => {
    setRoleEditando(null);
    setRoleName('');
    setRoleDepartment('Operações');
    setRoleQuantidadeVagas(1);
    setRoleIsActive(true);
    setRoleRealizaEntregas(false);
    setRoleAtuaNaProducao(false);
    setRolePermissions({});
    setModalRoleAberto(true);
  };

  const abrirModalEditarRole = (r: Role) => {
    setRoleEditando(r);
    setRoleName(r.name);
    setRoleDepartment(r.department || 'Geral');
    setRoleQuantidadeVagas(r.quantidadeVagas || 1);
    setRoleIsActive(r.isActive);
    setRoleRealizaEntregas(Boolean(r.realizaEntregas));
    setRoleAtuaNaProducao(Boolean(r.atuaNaProducao));
    setRolePermissions({ ...(r.permissions || {}) });
    setModalRoleAberto(true);
  };

  const handleSalvarRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) {
      toast.aviso('Informe o nome do cargo.');
      return;
    }
    setSalvandoRole(true);
    try {
      const url = roleEditando ? `/api/roles/${roleEditando.id}` : '/api/roles';
      const method = roleEditando ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: roleName.trim(),
          department: roleDepartment.trim(),
          quantidadeVagas: Math.max(1, Number(roleQuantidadeVagas) || 1),
          isActive: roleIsActive,
          realizaEntregas: roleRealizaEntregas,
          atuaNaProducao: roleAtuaNaProducao,
          permissions: rolePermissions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao salvar cargo');
      toast.sucesso(
        `Cargo "${roleName.trim()}" salvo com sucesso.`,
        roleEditando ? 'Cargo atualizado' : 'Cargo criado'
      );
      setModalRoleAberto(false);
      await carregarRoles();
      if (onRolesChanged) await onRolesChanged();
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao salvar cargo.');
    } finally {
      setSalvandoRole(false);
    }
  };

  const abrirTimeline = async (r: Role) => {
    setRoleTimeline(r);
    setConsultaResultado(undefined);
    setTransitionDate(toLocalDateTimeInput());
    setTransitionEndDate('');
    setHandoverNotes('');
    setNewUserId('');
    const vagasDisp = r.vagasDisponiveis ?? Math.max(0, (r.quantidadeVagas || 1) - (r.vagasOcupadas || 0));
    setTransitionMode(vagasDisp > 0 ? 'atribuir' : 'imediato');
    setTargetAssignmentId('');
    setReleasePreviousRole(true);
    setAssignmentType('titular');
    setCarregandoTimeline(true);
    try {
      const res = await fetch(`/api/roles/${r.id}/assignments`);
      if (!res.ok) throw new Error('Falha ao carregar linha do tempo');
      const data = await res.json();
      const apiTimeline: UserRoleAssignment[] = Array.isArray(data.timeline) ? data.timeline : [];
      const idsExistentes = new Set(apiTimeline.map((a) => a.id));
      const sinteticosColab: UserRoleAssignment[] = (r.activeHolders || [])
        .filter((h) => !idsExistentes.has(h.assignmentId))
        .map((h) => ({
          id: h.assignmentId,
          empresaId: r.empresaId,
          roleId: r.id,
          userId: h.userId,
          userName: h.userName,
          userAtivo: true,
          roleName: r.name,
          roleDepartment: r.department,
          startDate: h.startDate,
          endDate: h.endDate ?? null,
          assignmentType: h.assignmentType,
          notes: h.assignmentId.startsWith('colab_')
            ? 'Vínculo RH sem usuário vinculado'
            : undefined,
          createdAt: h.startDate,
        }));
      setTimeline([...sinteticosColab, ...apiTimeline]);
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao carregar linha do tempo.');
    } finally {
      setCarregandoTimeline(false);
    }
  };

  const handleEncerrarHolderDireto = async (role: Role, holder: RoleHolderResolution) => {
    const ok = await confirmDialog({
      titulo: 'Encerrar vínculo no cargo?',
      mensagem: `Deseja encerrar o vínculo de ${holder.userName} no cargo "${role.name}" agora?`,
      textoConfirmar: 'Encerrar Vínculo',
      variante: 'perigo',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/roles/${role.id}/assignments/${holder.assignmentId}/encerrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endDate: new Date().toISOString() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao encerrar vínculo');
      toast.sucesso(`Vínculo de ${holder.userName} encerrado.`, 'Cargo liberado');
      await carregarRoles();
      if (onRolesChanged) await onRolesChanged();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao encerrar vínculo.');
    }
  };

  const handleTransferirCargo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleTimeline || !newUserId) {
      toast.aviso('Selecione o novo colaborador.');
      return;
    }
    const parsedTransition = new Date(transitionDate);
    if (!transitionDate || !Number.isFinite(parsedTransition.getTime())) {
      toast.aviso('Informe uma data/hora válida para a movimentação.');
      return;
    }
    setSalvandoHandover(true);
    try {
      const res = await fetch(`/api/roles/${roleTimeline.id}/transferir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newUserId,
          transitionDate: parsedTransition.toISOString(),
          mode: transitionMode,
          transitionEndDate: transitionEndDate ? new Date(transitionEndDate).toISOString() : undefined,
          assignmentType: transitionMode === 'transicao' ? 'transicao' : assignmentType,
          targetAssignmentId: transitionMode === 'imediato' && targetAssignmentId ? targetAssignmentId : undefined,
          releasePreviousRole,
          notes: handoverNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao transferir cargo');
      toast.sucesso(
        'A linha do tempo de ocupação foi atualizada com sucesso.',
        'Movimentação registrada'
      );
      setHandoverNotes('');
      setNewUserId('');
      await carregarRoles();
      const roleAtualizada = data.role || roleTimeline;
      await abrirTimeline(roleAtualizada);
      if (onRolesChanged) await onRolesChanged();
    } catch (err: any) {
      toast.erro(err.message || 'Erro na transferência.');
    } finally {
      setSalvandoHandover(false);
    }
  };

  const handleEncerrarVinculo = async (assignment: UserRoleAssignment) => {
    if (!roleTimeline) return;
    const ok = await confirmDialog({
      titulo: 'Encerrar ocupação?',
      mensagem: `Deseja encerrar o vínculo de ${assignment.userName || 'colaborador'} no cargo ${roleTimeline.name} agora?`,
      textoConfirmar: 'Encerrar vínculo',
      variante: 'perigo',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/roles/${roleTimeline.id}/assignments/${assignment.id}/encerrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endDate: new Date().toISOString() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao encerrar vínculo');
      toast.sucesso('O cargo foi atualizado.', 'Vínculo encerrado');
      await carregarRoles();
      await abrirTimeline(data.role || roleTimeline);
      if (onRolesChanged) await onRolesChanged();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao encerrar vínculo.');
    }
  };

  const handleExcluirRole = async (role: Role) => {
    const ok = await confirmDialog({
      titulo: 'Excluir Cargo?',
      mensagem: `Deseja realmente excluir o cargo "${role.name}"? Esta ação removerá também seu histórico de ocupação.`,
      textoConfirmar: 'Excluir Cargo',
      variante: 'perigo',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/roles/${role.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao excluir cargo');
      toast.sucesso(`Cargo "${role.name}" excluído.`);
      await carregarRoles();
      if (onRolesChanged) await onRolesChanged();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao excluir cargo.');
    }
  };

  const handleConsultarData = async () => {
    if (!roleTimeline || !consultaData) return;
    setConsultandoData(true);
    try {
      const iso = new Date(consultaData).toISOString();
      const res = await fetch(`/api/roles/${roleTimeline.id}/holder?date=${encodeURIComponent(iso)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro na consulta temporal');
      setConsultaResultado(data.holder || null);
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao carregar linha do tempo.');
    } finally {
      setConsultandoData(false);
    }
  };

  const termoBusca = (buscaExterna !== undefined ? buscaExterna : busca).trim().toLowerCase();
  const rolesFiltrados = roles.filter((r) => {
    if (!termoBusca) return true;
    return (
      r.name.toLowerCase().includes(termoBusca) ||
      (r.department || '').toLowerCase().includes(termoBusca) ||
      (r.currentHolder?.userName || '').toLowerCase().includes(termoBusca) ||
      (r.activeHolders || []).some((h) => h.userName.toLowerCase().includes(termoBusca))
    );
  });

  const usuariosAtivos = usuarios.filter((u) => u.ativo && u.perfil !== 'SUPER_ADMIN');

  const totalCargos = rolesFiltrados.length;
  const totalVagasGeral = rolesFiltrados.reduce((acc, r) => acc + (r.quantidadeVagas || 1), 0);
  const totalOcupadasGeral = rolesFiltrados.reduce(
    (acc, r) => acc + (r.vagasOcupadas ?? (r.activeHolders || []).filter((h) => h.assignmentType === 'titular').length),
    0
  );
  const totalDisponiveisGeral = Math.max(0, totalVagasGeral - totalOcupadasGeral);

  const excelCargos = useExcelGrid(
    rolesFiltrados,
    {
      cargo: (r) => r.name,
      setor: (r) => r.department || 'Geral',
      ocupantes: (r) => {
        const holders = r.activeHolders || [];
        return holders.length > 0 ? holders.map((h) => h.userName).join(', ') : 'Vago';
      },
      vagas: (r) =>
        `${r.vagasOcupadas ?? (r.activeHolders || []).filter((h) => h.assignmentType === 'titular').length}/${r.quantidadeVagas || 1}`,
      status: (r) => (r.isActive ? 'Ativo' : 'Inativo'),
    },
    { defaultPageSize: 25 }
  );

  return (
    <div className="space-y-3">
      {podeGerenciar && (
        <TopBarActions>
          <button
            type="button"
            onClick={abrirModalNovoRole}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Cargo
          </button>
        </TopBarActions>
      )}
      {/* Resumo Compacto + Ação Novo Cargo */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Cargos:</span>
            <span className="font-black text-slate-900 dark:text-white">{totalCargos}</span>
          </div>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Total de Vagas:</span>
            <span className="font-black text-slate-900 dark:text-white">{totalVagasGeral}</span>
          </div>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-emerald-600 font-medium">Ocupadas:</span>
            <span className="font-black text-emerald-600">{totalOcupadasGeral}</span>
          </div>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-amber-600 font-medium">Disponíveis:</span>
            <span className="font-black text-amber-600">{totalDisponiveisGeral}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {buscaExterna === undefined && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar cargo, setor ou colaborador..."
                className="w-44 sm:w-56 pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}
        </div>
      </div>

      {/* Lista de Cargos */}
      {carregando ? (
        <div className="py-10 text-center text-xs text-slate-500">Carregando estrutura de cargos...</div>
      ) : rolesFiltrados.length === 0 ? (
        <div className="py-10 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          Nenhum cargo encontrado.
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Cargos & Ocupação ({rolesFiltrados.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Clique em Editar ou Vagas para gerenciar ocupantes e permissões
            </span>
          </div>
          <div className="p-2 empty:hidden">
            <ExcelFilterBadgeBar grid={excelCargos} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className={TABLE_THEAD_CLASS}>
                <tr>
                  <ExcelTh label="Cargo" colKey="cargo" grid={excelCargos} />
                  <ExcelTh label="Setor" colKey="setor" grid={excelCargos} />
                  <ExcelTh label="Ocupantes Atuais" colKey="ocupantes" grid={excelCargos} />
                  <ExcelTh label="Vagas" colKey="vagas" grid={excelCargos} align="center" />
                  <ExcelTh label="Status" colKey="status" grid={excelCargos} align="center" />
                  <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {excelCargos.pagedRows.length === 0 ? (
                  <TableEmptyRow
                    colSpan={6}
                    hasActiveFilters={excelCargos.hasActiveFilters}
                    onClearFilters={excelCargos.clearAllFilters}
                    emptyMessage="Nenhum cargo encontrado."
                  />
                ) : excelCargos.pagedRows.map((role) => {
                  const holders = role.activeHolders || [];
                  const totalVagas = role.quantidadeVagas || 1;
                  const ocupadas =
                    role.vagasOcupadas ??
                    holders.filter((h) => h.assignmentType === 'titular').length;
                  return (
                    <tr
                      key={role.id}
                      className={TABLE_TR_CLASS}
                    >
                      <td className={`${TABLE_TD_CLASS} font-bold text-slate-900 dark:text-slate-100`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{role.name}</span>
                          {role.realizaEntregas && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                              Entregas
                            </span>
                          )}
                          {role.atuaNaProducao && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold rounded-full bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
                              Produção
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-slate-600 dark:text-slate-400`}>
                        {role.department || 'Geral'}
                      </td>
                      <td className={TABLE_TD_CLASS}>
                        {holders.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => abrirModalEditarRole(role)}
                            className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 text-left cursor-pointer"
                            title="Clique para ver todos os ocupantes no modal"
                          >
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="truncate max-w-[240px]">
                              {holders.length <= 2
                                ? holders.map((h) => h.userName).join(', ')
                                : `${holders[0].userName}, ${holders[1].userName} (+${holders.length - 2})`}
                            </span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Vago (sem ocupante)
                          </span>
                        )}
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-center tabular-nums`}>
                        <button
                          type="button"
                          onClick={() => abrirModalEditarRole(role)}
                          title="Clique para ver ocupantes das vagas"
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full border cursor-pointer ${
                            ocupadas < totalVagas
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {ocupadas}/{totalVagas}
                        </button>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-center`}>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            role.isActive
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {role.isActive ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right`}>
                        {(() => {
                          const acoesCargo: RowActionItem[] = [];
                          if (podeGerenciar) {
                            acoesCargo.push(
                              {
                                label: 'Handover / Histórico',
                                icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
                                onClick: () => abrirTimeline(role),
                              },
                              {
                                label: 'Excluir Cargo',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                onClick: () => handleExcluirRole(role),
                              }
                            );
                          }
                          return (
                            <RowActionMenu
                              primary={{
                                label: podeGerenciar ? 'Editar / Vagas' : 'Histórico',
                                icon: podeGerenciar ? <Edit2 className="w-3 h-3" /> : <History className="w-3 h-3" />,
                                onClick: () => (podeGerenciar ? abrirModalEditarRole(role) : abrirTimeline(role)),
                                className:
                                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-[10px] font-semibold cursor-pointer',
                              }}
                              items={acoesCargo}
                            />
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataTableFooter
            grid={excelCargos}
            exportFilename="cargos-e-ocupacao"
            exportColumns={[
              { label: 'Cargo', colKey: 'cargo' },
              { label: 'Setor', colKey: 'setor' },
              { label: 'Ocupantes Atuais', colKey: 'ocupantes' },
              { label: 'Vagas', colKey: 'vagas' },
              { label: 'Status', colKey: 'status' },
            ]}
          />
        </div>
      )}

      {/* MODAL CRIAR / EDITAR CARGO */}
      {modalRoleAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    {roleEditando ? 'Editar Cargo' : 'Novo Cargo'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Defina vagas e permissões herdadas automaticamente pelos ocupantes desta função
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalRoleAberto(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarRole} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {/* Identificação & Capacidade */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Nome do Cargo *
                      </label>
                      <input
                        type="text"
                        required
                        value={roleName}
                        onChange={(e) => setRoleName(e.target.value)}
                        placeholder="Ex: Planejador de PCP"
                        className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Setor / Departamento
                      </label>
                      <input
                        type="text"
                        list="setores-cargo-sugeridos"
                        value={roleDepartment}
                        onChange={(e) => setRoleDepartment(e.target.value)}
                        placeholder="Ex: Operações, PCP"
                        className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <datalist id="setores-cargo-sugeridos">
                        {SETORES_SUGERIDOS.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Vagas *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={roleQuantidadeVagas}
                        onChange={(e) => setRoleQuantidadeVagas(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-black text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                    <div>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                        Cargo ativo para atribuições e filas operacionais
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Cargos inativos não aparecem para novas atribuições de colaboradores ou OPs
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRoleIsActive((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        roleIsActive ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                          roleIsActive ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Atividades da Função */}
                  <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60 space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                      Atividades Operacionais da Função
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer hover:border-blue-400 transition-colors">
                        <input
                          type="checkbox"
                          checked={roleRealizaEntregas}
                          onChange={(e) => setRoleRealizaEntregas(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <div className="text-[11px]">
                          <span className="font-bold text-slate-900 dark:text-white block">
                            Realiza Entregas / Rotas
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            Habilita colaboradores ativos deste cargo para abrir turnos e receber entregas.
                          </span>
                        </div>
                      </label>

                      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer hover:border-blue-400 transition-colors">
                        <input
                          type="checkbox"
                          checked={roleAtuaNaProducao}
                          onChange={(e) => setRoleAtuaNaProducao(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <div className="text-[11px]">
                          <span className="font-bold text-slate-900 dark:text-white block">
                            Atua na Produção / OPs
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            Disponibiliza esta função como responsável padrão em ordens de produção.
                          </span>
                        </div>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Colaboradores Ocupando as Vagas (quando editando) */}
                {roleEditando && (() => {
                  const ocupantes = roleEditando.activeHolders || [];
                  return (
                    <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-blue-600" />
                          Colaboradores Ocupando as Vagas ({ocupantes.length}/{roleQuantidadeVagas})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const alvo = roleEditando;
                            setModalRoleAberto(false);
                            abrirTimeline(alvo);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          Handover / Atribuir
                        </button>
                      </div>
                      {ocupantes.length === 0 ? (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          Nenhuma pessoa ocupando este cargo no momento.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-slate-700/60 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                          {ocupantes.map((h) => (
                            <div
                              key={h.assignmentId}
                              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                  {h.userName}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 text-[9px] font-bold rounded-full border ${
                                    ASSIGNMENT_BADGE[h.assignmentType]?.className || ''
                                  }`}
                                >
                                  {ASSIGNMENT_BADGE[h.assignmentType]?.label}
                                </span>
                                {String(h.assignmentId || '').startsWith('colab_') && (
                                  <span className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                    Sem login
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] text-slate-500 tabular-nums hidden sm:inline">
                                  Desde {formatDateTimeBr(h.startDate)}
                                </span>
                                {!String(h.assignmentId || '').startsWith('colab_') && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await handleEncerrarHolderDireto(roleEditando, h);
                                      setModalRoleAberto(false);
                                    }}
                                    className="px-2 py-0.5 text-[10px] font-semibold rounded bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 cursor-pointer"
                                  >
                                    Desvincular
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Matriz de Permissões Agrupada */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Permissões herdadas pelo ocupante
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800">
                        {Object.values(rolePermissions).filter(Boolean).length}/11 ativas
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const all: Partial<PermissoesUsuario> = {};
                          PERMISSOES_GRUPOS.forEach((g) => g.itens.forEach((i) => { all[i.key] = true; }));
                          setRolePermissions(all);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Marcar Todas
                      </button>
                      <button
                        type="button"
                        onClick={() => setRolePermissions({})}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {PERMISSOES_GRUPOS.map((grupo) => (
                      <div
                        key={grupo.titulo}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          {grupo.titulo}
                        </div>
                        <div className="space-y-1.5">
                          {grupo.itens.map((p) => {
                            const checked = Boolean(rolePermissions[p.key]);
                            return (
                              <label
                                key={p.key}
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-blue-50/70 border-blue-200 text-slate-900 dark:bg-blue-950/30 dark:border-blue-800/60 dark:text-slate-100 font-medium'
                                    : 'bg-slate-50/60 border-slate-200/70 text-slate-600 dark:bg-slate-800/30 dark:border-slate-800 dark:text-slate-400'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setRolePermissions((prev) => ({ ...prev, [p.key]: e.target.checked }))
                                  }
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span>{p.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <span className="text-[11px] text-slate-500">
                  Vagas configuradas: <strong className="text-slate-800 dark:text-slate-200">{roleQuantidadeVagas}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalRoleAberto(false)}
                    className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={salvandoRole}
                    className="px-5 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs disabled:opacity-60 cursor-pointer"
                  >
                    {salvandoRole ? 'Salvando...' : 'Salvar Cargo'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL LINHA DO TEMPO & HANDOVER */}
      {roleTimeline && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <ArrowRightLeft className="w-5 h-5 text-blue-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {roleTimeline.name} — Linha do Tempo & Handover
                  </h2>
                  <p className="text-xs text-slate-500">
                    Setor: {roleTimeline.department || 'Geral'} • Rastreabilidade histórica de ocupação
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRoleTimeline(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Consulta Temporal Rápida */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  Auditoria Temporal: Quem ocupava este cargo em uma data específica?
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="datetime-local"
                    value={consultaData}
                    onChange={(e) => setConsultaData(e.target.value)}
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleConsultarData}
                    disabled={consultandoData}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 cursor-pointer"
                  >
                    {consultandoData ? 'Consultando...' : 'Consultar Titular na Data'}
                  </button>
                  {consultaResultado !== undefined && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      {consultaResultado ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>
                            {consultaResultado.userName} ({ASSIGNMENT_BADGE[consultaResultado.assignmentType]?.label})
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-amber-500" />
                          <span>Cargo estava vago nesta data</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Formulário de Transferência (Handover) */}
              {podeGerenciar && (
                <form
                  onSubmit={handleTransferirCargo}
                  className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-200">
                    <Users className="w-4 h-4" />
                    Trocar Ocupante / Transferir Cargo (Handover)
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Novo Ocupante *
                      </label>
                      <select
                        required
                        value={newUserId}
                        onChange={(e) => setNewUserId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      >
                        <option value="">Selecione um colaborador ativo...</option>
                        {usuariosAtivos.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.nome} ({u.login})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Tipo de Movimentação
                      </label>
                      <select
                        value={transitionMode}
                        onChange={(e) => setTransitionMode(e.target.value as 'atribuir' | 'imediato' | 'transicao')}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      >
                        <option value="atribuir">
                          Atribuir a Vaga Livre ({roleTimeline.vagasDisponiveis ?? 0} disponível)
                        </option>
                        <option value="imediato">Substituição Imediata (encerra ocupante atual)</option>
                        <option value="transicao">Período de Transição (coexistência / passagem de bastão)</option>
                      </select>
                    </div>

                    {transitionMode === 'imediato' &&
                      (roleTimeline.activeHolders || []).length > 1 && (
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Qual ocupante atual será substituído? *
                          </label>
                          <select
                            required
                            value={targetAssignmentId}
                            onChange={(e) => setTargetAssignmentId(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">Selecione o ocupante a substituir...</option>
                            {(roleTimeline.activeHolders || []).map((h) => (
                              <option key={h.assignmentId} value={h.assignmentId}>
                                {h.userName} ({ASSIGNMENT_BADGE[h.assignmentType]?.label} • desde {formatDateTimeBr(h.startDate)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Data/Hora de Início *
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={transitionDate}
                        onChange={(e) => setTransitionDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {transitionMode === 'transicao' ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Fim Previsto da Transição (opcional)
                        </label>
                        <input
                          type="datetime-local"
                          value={transitionEndDate}
                          onChange={(e) => setTransitionEndDate(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Vínculo
                        </label>
                        <select
                          value={assignmentType}
                          onChange={(e) => setAssignmentType(e.target.value as AssignmentType)}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="titular">Titular (assume fila e encerra anterior)</option>
                          <option value="interino">Interino / Substituto Temporário (mantém titular)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={releasePreviousRole}
                      onChange={(e) => setReleasePreviousRole(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Liberar automaticamente a vaga anterior caso o colaborador já ocupe outro cargo</span>
                  </label>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={handoverNotes}
                      onChange={(e) => setHandoverNotes(e.target.value)}
                      placeholder="Motivo da movimentação (ex: Promoção, Desligamento, Férias)..."
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={salvandoHandover}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {salvandoHandover ? 'Transferindo...' : 'Confirmar Transferência'}
                    </button>
                  </div>
                </form>
              )}

              {/* Linha do Tempo */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Histórico Cronológico de Ocupação ({timeline.length})
                </h3>
                {carregandoTimeline ? (
                  <div className="py-6 text-center text-xs text-slate-500">Carregando histórico...</div>
                ) : timeline.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    Nenhuma ocupação registrada para este cargo ainda.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {timeline.map((item) => {
                      const ativoAgora = !item.endDate || new Date(item.endDate).getTime() >= Date.now();
                      const vig = getVigenciaBadge(item.endDate, item.assignmentType);
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            ativoAgora
                              ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                {item.userName}
                              </span>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${
                                  ASSIGNMENT_BADGE[item.assignmentType]?.className || ''
                                }`}
                              >
                                {ASSIGNMENT_BADGE[item.assignmentType]?.label}
                              </span>
                              <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${vig.className}`}>
                                {vig.label}
                              </span>
                              {ativoAgora && (
                                <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-600 text-white">
                                  Em exercício
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                              <Clock className="w-3.5 h-3.5" />
                              <span>
                                {formatDateTimeBr(item.startDate)} → {formatDateTimeBr(item.endDate)}
                              </span>
                            </div>
                            {item.notes && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                                "{item.notes}"
                                {item.createdByUserName ? ` — registrado por ${item.createdByUserName}` : ''}
                              </p>
                            )}
                          </div>

                          {podeGerenciar && ativoAgora && (
                            <button
                              type="button"
                              onClick={() => handleEncerrarVinculo(item)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                            >
                              Encerrar Vínculo
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
