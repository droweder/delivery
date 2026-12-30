import React, { useEffect, useMemo, useState } from 'react';
import { Check, IdCard, Link2, ShieldAlert, Truck, UserPlus, X } from 'lucide-react';
import { Colaborador, Entregador, Role, Veiculo } from '../types';
import { dataHojeLocalIso, nomeSemComplementoParenteses } from '../lib/vinculoRh';
import { apenasDigitos, formatarCpfCnpj, formatarTelefone } from '../services/consultaApi';
import { useFeedback } from './FeedbackSystem';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  entregadorAlvo: Entregador | null;
  colaboradores: Colaborador[];
  entregadores: Entregador[];
  veiculos: Veiculo[];
  onSalvarColaborador: (
    colab: Partial<Colaborador> & {
      entregadorIdParaVincular?: string;
      veiculo?: string;
      placa?: string;
      capacidadeP13?: number;
      capacidadeP20l?: number;
      capacidadeP45?: number;
    }
  ) => Promise<Colaborador | void>;
  onSalvarEntregador: (entregador: Partial<Entregador> & { id?: string }) => Promise<void>;
}

type ModoVinculo = 'VINCULAR_EXISTENTE' | 'CRIAR_NOVO_RH';

export const ModalVinculoRhEntregador: React.FC<Props> = ({
  isOpen,
  onClose,
  entregadorAlvo,
  colaboradores,
  entregadores,
  veiculos,
  onSalvarColaborador,
  onSalvarEntregador,
}) => {
  const { toast } = useFeedback();
  const [modo, setModo] = useState<ModoVinculo>('CRIAR_NOVO_RH');
  const [salvando, setSalvando] = useState(false);
  const [rolesDisponiveis, setRolesDisponiveis] = useState<Role[]>([]);

  // Modo Vincular Existente
  const [colaboradorIdSel, setColaboradorIdSel] = useState('');

  // Modo Criar Novo no RH
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cpf, setCpf] = useState('');
  const [rg, setRg] = useState('');
  const [cnh, setCnh] = useState('');
  const [categoriaCnh, setCategoriaCnh] = useState('AB');
  const [validadeCnh, setValidadeCnh] = useState('');
  const [cargo, setCargo] = useState('Entregador de Rota');
  const [dataAdmissao, setDataAdmissao] = useState(dataHojeLocalIso());

  // Campos operacionais de frota (quando criando novo entregador)
  const [veiculo, setVeiculo] = useState('Moto (Padrão)');
  const [placa, setPlaca] = useState('');
  const [capacidadeP13, setCapacidadeP13] = useState<number | undefined>(undefined);
  const [capacidadeP20l, setCapacidadeP20l] = useState<number | undefined>(undefined);

  const colaboradoresDisponiveis = useMemo(() => {
    const hoje = dataHojeLocalIso();
    return colaboradores.filter((c) => {
      if (c.status !== 'ATIVO') return false;
      if (c.dataDemissao && c.dataDemissao <= hoje) return false;
      const jaVinculadoAOutro = entregadores.some(
        (e) => e.id !== entregadorAlvo?.id && e.colaboradorId === c.id
      );
      return !jaVinculadoAOutro;
    });
  }, [colaboradores, entregadores, entregadorAlvo?.id]);

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/roles')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setRolesDisponiveis(Array.isArray(data) ? data.filter((r: Role) => r.isActive) : []))
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setModo(colaboradoresDisponiveis.length > 0 ? 'VINCULAR_EXISTENTE' : 'CRIAR_NOVO_RH');
    setColaboradorIdSel(colaboradoresDisponiveis[0]?.id || '');

    if (entregadorAlvo) {
      setNome(nomeSemComplementoParenteses(entregadorAlvo.nome));
      setTelefone(entregadorAlvo.telefone || '');
      setCpf(entregadorAlvo.cpf || '');
      setRg(entregadorAlvo.rg || '');
      setCnh(entregadorAlvo.cnh || '');
      setCategoriaCnh(entregadorAlvo.categoriaCnh || 'AB');
      setValidadeCnh(entregadorAlvo.validadeCnh || '');
      setVeiculo(entregadorAlvo.veiculo || 'Moto (Padrão)');
      setPlaca(entregadorAlvo.placa || '');
      setCapacidadeP13(entregadorAlvo.capacidadeP13);
      setCapacidadeP20l(entregadorAlvo.capacidadeP20l);
    } else {
      setNome('');
      setTelefone('');
      setCpf('');
      setRg('');
      setCnh('');
      setCategoriaCnh('AB');
      setValidadeCnh('');
      setVeiculo('Moto (Padrão)');
      setPlaca('');
      setCapacidadeP13(undefined);
      setCapacidadeP20l(undefined);
    }
    setCargo('Entregador de Rota');
    setDataAdmissao(dataHojeLocalIso());
  }, [isOpen, entregadorAlvo]);

  if (!isOpen) return null;

  const colabSelecionado = colaboradoresDisponiveis.find((c) => c.id === colaboradorIdSel);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSalvando(true);
      if (modo === 'VINCULAR_EXISTENTE') {
        if (!colabSelecionado) {
          toast.aviso('Selecione um colaborador ativo do RH.');
          return;
        }
        if (entregadorAlvo) {
          await onSalvarEntregador({
            ...entregadorAlvo,
            colaboradorId: colabSelecionado.id,
            cpf: colabSelecionado.cpf || entregadorAlvo.cpf,
            rg: colabSelecionado.rg || entregadorAlvo.rg,
            cnh: colabSelecionado.cnh || entregadorAlvo.cnh,
            categoriaCnh: colabSelecionado.categoriaCnh || entregadorAlvo.categoriaCnh,
            validadeCnh: colabSelecionado.validadeCnh || entregadorAlvo.validadeCnh,
            usuarioIdVinculado: colabSelecionado.usuarioIdVinculado || entregadorAlvo.usuarioIdVinculado,
          });
          toast.sucesso(`Entregador "${entregadorAlvo.nome}" vinculado a "${colabSelecionado.nome}" no RH!`);
        } else {
          await onSalvarEntregador({
            colaboradorId: colabSelecionado.id,
            nome: colabSelecionado.nome,
            telefone: colabSelecionado.telefone,
            veiculo: veiculo.trim() || 'Moto (Padrão)',
            placa: placa.trim().toUpperCase() || 'A SELECIONAR',
            capacidadeP13,
            capacidadeP20l,
            status: 'DISPONIVEL',
            bateriaNivel: 100,
          });
          toast.sucesso(`Entregador habilitado a partir de "${colabSelecionado.nome}"!`);
        }
      } else {
        if (!nome.trim() || !telefone.trim()) {
          toast.aviso('Nome completo e telefone são obrigatórios no RH.');
          return;
        }
        await onSalvarColaborador({
          nome: nome.trim(),
          telefone: telefone.trim(),
          cpf: cpf.trim(),
          rg: rg.trim(),
          cnh: cnh.trim(),
          categoriaCnh,
          validadeCnh,
          cargo: cargo.trim() || 'Entregador de Rota',
          dataAdmissao,
          status: 'ATIVO',
          atuaComoEntregador: true,
          entregadorIdParaVincular: entregadorAlvo?.id,
          ...(entregadorAlvo
            ? {}
            : {
                veiculo: veiculo.trim() || 'Moto (Padrão)',
                placa: placa.trim().toUpperCase() || 'A SELECIONAR',
                capacidadeP13,
                capacidadeP20l,
              }),
        });
        toast.sucesso(
          entregadorAlvo
            ? `Colaborador "${nome.trim()}" criado no RH e vinculado a "${entregadorAlvo.nome}"!`
            : `Colaborador "${nome.trim()}" cadastrado no RH e habilitado como entregador!`
        );
      }
      onClose();
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao vincular/cadastrar colaborador no RH.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
      <div className="bg-[#eaecf0] dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400">
              <IdCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                {entregadorAlvo
                  ? `Regularizar RH: ${entregadorAlvo.nome}`
                  : 'Novo Entregador via RH'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Todo entregador precisa estar vinculado a um colaborador ativo em Colaboradores (RH)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/50 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setModo('VINCULAR_EXISTENTE')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              modo === 'VINCULAR_EXISTENTE'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Vincular Colaborador ({colaboradoresDisponiveis.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setModo('CRIAR_NOVO_RH')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              modo === 'CRIAR_NOVO_RH'
                ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs border border-slate-200 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Cadastrar Novo no RH</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto">
          {entregadorAlvo && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                O entregador <strong>{entregadorAlvo.nome}</strong> está marcado como <strong>Sem RH</strong>. Vincule-o a um colaborador já cadastrado ou crie seu registro no RH abaixo.
              </span>
            </div>
          )}

          {modo === 'VINCULAR_EXISTENTE' ? (
            colaboradoresDisponiveis.length === 0 ? (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center space-y-2">
                <p className="font-bold text-slate-700 dark:text-slate-200">
                  Nenhum colaborador ativo disponível para vínculo.
                </p>
                <p className="text-[11px] text-slate-500">
                  Todos os colaboradores ativos já possuem vínculo com um entregador ou não há colaboradores cadastrados.
                </p>
                <button
                  type="button"
                  onClick={() => setModo('CRIAR_NOVO_RH')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Cadastrar Novo no RH</span>
                </button>
              </div>
            ) : (
              <>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Colaborador Ativo (RH) *
                  </label>
                  <select
                    value={colaboradorIdSel}
                    onChange={(e) => setColaboradorIdSel(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    {colaboradoresDisponiveis.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} — {c.cargo || 'Sem cargo'} {c.cnh ? `(CNH ${c.categoriaCnh || ''})` : '(Sem CNH)'}
                      </option>
                    ))}
                  </select>
                </div>

                {colabSelecionado && (
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500">Telefone: </span>
                      <strong className="text-slate-900 dark:text-white">{colabSelecionado.telefone || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">CPF: </span>
                      <strong className="font-mono text-slate-900 dark:text-white">{colabSelecionado.cpf || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">CNH: </span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {colabSelecionado.cnh ? `${colabSelecionado.cnh} (${colabSelecionado.categoriaCnh || 'N/A'})` : 'Não informada'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Validade: </span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {colabSelecionado.validadeCnh ? colabSelecionado.validadeCnh.split('-').reverse().join('/') : '—'}
                      </strong>
                    </div>
                  </div>
                )}
              </>
            )
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nome Completo (RH) *</label>
                  <input
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex: Lucas Gabriel Santos"
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Telefone / WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={telefone}
                    onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
                    placeholder="(11) 99999-9999"
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Cargo / Função</label>
                  {rolesDisponiveis.length > 0 ? (
                    <select
                      value={rolesDisponiveis.some((r) => r.name === cargo) ? cargo : '__CUSTOM__'}
                      onChange={(e) => {
                        if (e.target.value !== '__CUSTOM__') setCargo(e.target.value);
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {rolesDisponiveis.map((r) => (
                        <option key={r.id} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                      {!rolesDisponiveis.some((r) => r.name === cargo) && (
                        <option value="__CUSTOM__">{cargo}</option>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={cargo}
                      onChange={(e) => setCargo(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">CPF</label>
                  <input
                    type="text"
                    value={cpf}
                    onChange={(e) => setCpf(formatarCpfCnpj(e.target.value))}
                    placeholder="000.000.000-00"
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">RG</label>
                  <input
                    type="text"
                    value={rg}
                    onChange={(e) => setRg(e.target.value.toUpperCase())}
                    placeholder="00.000.000-0"
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nº CNH</label>
                  <input
                    type="text"
                    value={cnh}
                    onChange={(e) => setCnh(apenasDigitos(e.target.value).slice(0, 11))}
                    placeholder="00000000000"
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Cat. CNH</label>
                    <select
                      value={categoriaCnh}
                      onChange={(e) => setCategoriaCnh(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="AB">AB</option>
                      <option value="C">C</option>
                      <option value="D">D</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Validade CNH</label>
                    <input
                      type="date"
                      value={validadeCnh}
                      onChange={(e) => setValidadeCnh(e.target.value)}
                      className="w-full p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {!entregadorAlvo && (modo === 'CRIAR_NOVO_RH' || colaboradoresDisponiveis.length > 0) && (
            <div className="p-3 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 text-[11px]">
                <Truck className="w-3.5 h-3.5 text-blue-600" />
                <span>Dados Operacionais na Frota (Opcional)</span>
              </div>
              {veiculos.length > 0 && (
                <select
                  value={veiculos.find((v) => v.placa === placa)?.id || ''}
                  onChange={(e) => {
                    const vec = veiculos.find((v) => v.id === e.target.value);
                    if (vec) {
                      setVeiculo(`${vec.modelo} (${vec.tipo})`);
                      setPlaca(vec.placa);
                    }
                  }}
                  className="w-full p-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-slate-900 text-slate-900 dark:text-white font-semibold"
                >
                  <option value="">-- Selecionar veículo da frota ou preencher abaixo --</option>
                  {veiculos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.modelo} ({v.tipo}) • {v.placa}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={veiculo}
                  onChange={(e) => setVeiculo(e.target.value)}
                  placeholder="Veículo (Ex: Moto Honda 160)"
                  className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={placa}
                  onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                  placeholder="Placa (Ex: ABC-1234)"
                  className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white uppercase font-mono"
                />
                <input
                  type="number"
                  min={0}
                  value={capacidadeP13 ?? ''}
                  onChange={(e) => setCapacidadeP13(e.target.value === '' ? undefined : Number(e.target.value))}
                  placeholder="Cap. P13 (vazio = livre)"
                  className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={capacidadeP20l ?? ''}
                  onChange={(e) => setCapacidadeP20l(e.target.value === '' ? undefined : Number(e.target.value))}
                  placeholder="Cap. P20L (vazio = livre)"
                  className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || (modo === 'VINCULAR_EXISTENTE' && !colabSelecionado)}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-black shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{salvando ? 'Salvando...' : entregadorAlvo ? 'Regularizar Vínculo RH' : 'Confirmar Entregador'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
