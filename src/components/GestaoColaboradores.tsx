import React, { useState, useRef, useEffect } from 'react';
import { Colaborador, Role, Usuario } from '../types';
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
} from 'lucide-react';
import { TopBarActions } from './TopBarPortal';
import { useFeedback } from './FeedbackSystem';

interface Props {
  colaboradores: Colaborador[];
  usuarios: Usuario[];
  buscaExterno?: string;
  onSaveColaborador: (colab: Partial<Colaborador>) => Promise<void>;
  onDeleteColaborador: (id: string, excluirUsuario?: boolean) => Promise<void>;
}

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
  buscaExterno,
  onSaveColaborador,
  onDeleteColaborador,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');
  const [filtroCargo, setFiltroCargo] = useState<string>('TODOS');
  const [isModalOpen, setIsModalOpen] = useState(false);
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
  const [usuarioIdVinculado, setUsuarioIdVinculado] = useState('');
  const [status, setStatus] = useState<'ATIVO' | 'INATIVO' | 'AFASTADO'>('ATIVO');
  const [observacoes, setObservacoes] = useState('');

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
    setDataAdmissao(new Date().toISOString().split('T')[0]);
    setDataDemissao('');
    const primeiroComVaga = rolesDisponiveis.find((r) => {
      const disp = r.vagasDisponiveis ?? Math.max(0, (r.quantidadeVagas || 1) - (r.vagasOcupadas ?? 0));
      return disp > 0;
    });
    setCargo(primeiroComVaga?.name || 'Entregador de Rota');
    setUsuarioIdVinculado('');
    setStatus('ATIVO');
    setObservacoes('');
    setOcrSuccessMsg('');
    setOcrErrorMsg('');
    setIsModalOpen(true);
  };

  const handleProcessarDocumento = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOcrLoading(true);
    setOcrErrorMsg('');
    setOcrSuccessMsg('');

    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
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
        if (d.cargoSugerido) setCargo(d.cargoSugerido);

        setOcrSuccessMsg('Documento pessoal (CNH/RG) lido com sucesso pela IA! Verifique os dados abaixo.');
      };

      reader.readAsDataURL(file);
    } catch (err: any) {
      console.error('Erro no OCR do colaborador:', err);
      setOcrErrorMsg('Não foi possível extrair os dados do documento: ' + (err.message || 'Erro desconhecido'));
    } finally {
      setOcrLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const abrirModalEdicao = (c: Colaborador) => {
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
    setUsuarioIdVinculado(c.usuarioIdVinculado || '');
    setStatus(c.status);
    setObservacoes(c.observacoes || '');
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
        usuarioIdVinculado,
        status,
        observacoes: observacoes.trim(),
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
    return matchBusca && matchStatus && matchCargo;
  });

  const cargosUnicos = Array.from(new Set(colaboradores.map((c) => c.cargo).filter(Boolean)));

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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                  <th className="py-2 px-3">Colaborador / Cargo</th>
                  <th className="py-2 px-3 text-center">Status</th>
                  <th className="py-2 px-3">Telefone</th>
                  <th className="py-2 px-3">Documentos (CPF / CNH)</th>
                  <th className="py-2 px-3">Usuário App Vinculado</th>
                  <th className="py-2 px-3 text-center">Admissão</th>
                  <th className="py-2 px-3 text-center">Demissão</th>
                  <th className="py-2 px-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                {colaboradoresFiltrados.map((c) => {
                  const usuarioVinculado = usuarios.find((u) => u.id === c.usuarioIdVinculado);

                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors group"
                    >
                      <td className="py-1.5 px-3">
                        <div>
                          <span className="font-bold text-slate-900 dark:text-white text-xs block">
                            {c.nome}
                          </span>
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            {c.cargo}
                          </span>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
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
                      <td className="py-1.5 px-3">
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">
                          {c.telefone || 'Sem telefone'}
                        </span>
                      </td>
                      <td className="py-1.5 px-3">
                        <div className="flex flex-col gap-0.5">
                          {c.cpf && (
                            <span className="font-mono text-slate-700 dark:text-slate-300">
                              CPF: {c.cpf}
                            </span>
                          )}
                          {c.cnh && (
                            <span className="font-mono text-slate-500 dark:text-slate-400 text-[10px]">
                              CNH: {c.cnh} ({c.categoriaCnh || 'N/I'})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-3">
                        {usuarioVinculado ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                            <UserCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>{usuarioVinculado.nome}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>
                      <td className="py-1.5 px-3 text-center whitespace-nowrap">
                        <span className="text-slate-600 dark:text-slate-300 text-xs">
                          {formatarDataPtBr(c.dataAdmissao)}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-center whitespace-nowrap">
                        <span className={`text-xs ${c.dataDemissao ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-400'}`}>
                          {formatarDataPtBr(c.dataDemissao)}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => abrirModalEdicao(c)}
                            title="Editar colaborador"
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleExcluir(c)}
                            title="Excluir colaborador"
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="py-2 px-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
            <span>
              Mostrando <strong>{colaboradoresFiltrados.length}</strong> de <strong>{colaboradores.length}</strong> colaboradores cadastrados
            </span>
          </div>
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
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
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
                    <div className="sm:col-span-6">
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
                              return (
                                <option key={r.id} value={r.name} disabled={lotado}>
                                  {r.name} ({r.department || 'Geral'}) —{' '}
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

                    <div className="sm:col-span-3">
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

                    <div className="sm:col-span-3">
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

                    <div className="sm:col-span-12">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Usuário do Sistema Vinculado
                      </label>
                      <select
                        value={usuarioIdVinculado}
                        onChange={(e) => setUsuarioIdVinculado(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Nenhum (Sem acesso ao sistema)</option>
                        {usuarios.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.nome} — @{u.login} ({u.ativo ? 'Ativo' : 'Inativo'})
                          </option>
                        ))}
                      </select>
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
