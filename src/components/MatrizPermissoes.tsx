import React, { useCallback, useEffect, useState } from 'react';
import { TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS } from './DataTable';
import {
  Activity,
  Building2,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShoppingBag,
  Sliders,
  Truck,
  XCircle,
} from 'lucide-react';
import { AuditLogRegistro, Empresa, PerfilUsuario, PermissoesUsuario } from '../types';
import { LISTA_PERMISSOES_DETALHADAS, PERMISSOES_PADRAO_PERFIL } from './GestaoUsuarios';
import { useFeedback } from './FeedbackSystem';

interface MatrizPermissoesProps {
  empresaId?: string;
  empresas?: Empresa[];
}

export const MatrizPermissoes: React.FC<MatrizPermissoesProps> = ({
  empresaId: empresaIdProp,
  empresas = [],
}) => {
  const { toast } = useFeedback();
  const [subAba, setSubAba] = useState<'templates' | 'auditoria'>('templates');
  const [empresaSelecionadaId, setEmpresaSelecionadaId] = useState<string>(
    empresaIdProp || empresas[0]?.id || ''
  );

  // Templates State
  const [empresaNomeAlvo, setEmpresaNomeAlvo] = useState('');
  const [customizados, setCustomizados] = useState<
    Partial<Record<PerfilUsuario, Partial<PermissoesUsuario>>>
  >({});
  const [carregandoTemplates, setCarregandoTemplates] = useState(false);
  const [salvandoTemplates, setSalvandoTemplates] = useState(false);
  const [alteracoesPendentes, setAlteracoesPendentes] = useState(false);

  // Auditoria State
  const [logs, setLogs] = useState<AuditLogRegistro[]>([]);
  const [carregandoLogs, setCarregandoLogs] = useState(false);
  const [filtroEntidade, setFiltroEntidade] = useState('');
  const [filtroAcao, setFiltroAcao] = useState('');
  const [buscaLog, setBuscaLog] = useState('');

  useEffect(() => {
    if (empresaIdProp) {
      setEmpresaSelecionadaId(empresaIdProp);
    } else if (!empresaSelecionadaId && empresas.length > 0) {
      setEmpresaSelecionadaId(empresas[0].id);
    }
  }, [empresaIdProp, empresas]);

  const colunas: Array<{ label: string; perfil: PerfilUsuario; editavel: boolean }> = [
    { label: 'Super Admin', perfil: 'SUPER_ADMIN', editavel: false },
    { label: 'Admin', perfil: 'ADMIN', editavel: true },
    { label: 'Gerente', perfil: 'GERENTE', editavel: true },
    { label: 'Atendente PDV', perfil: 'ATENDENTE_PDV', editavel: true },
    { label: 'Entregador', perfil: 'ENTREGADOR', editavel: true },
  ];

  const carregarTemplates = useCallback(async () => {
    setCarregandoTemplates(true);
    try {
      const headers: Record<string, string> = {};
      if (empresaSelecionadaId) headers['x-empresa-id'] = empresaSelecionadaId;
      const res = await fetch('/api/permissoes/perfil-templates', { headers });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao carregar templates de permissões.');
      }
      const data = await res.json();
      setCustomizados(data.customizados || {});
      setEmpresaNomeAlvo(data.empresaNome || '');
      setAlteracoesPendentes(false);
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao carregar matriz de permissões.');
    } finally {
      setCarregandoTemplates(false);
    }
  }, [empresaSelecionadaId]);

  const carregarAuditLogs = useCallback(async () => {
    setCarregandoLogs(true);
    try {
      const params = new URLSearchParams();
      if (empresaSelecionadaId) params.set('empresaId', empresaSelecionadaId);
      if (filtroEntidade) params.set('entidade', filtroEntidade);
      if (filtroAcao.trim()) params.set('acao', filtroAcao.trim());
      if (buscaLog.trim()) params.set('busca', buscaLog.trim());
      params.set('limit', '150');

      const headers: Record<string, string> = {};
      if (empresaSelecionadaId) headers['x-empresa-id'] = empresaSelecionadaId;

      const res = await fetch(`/api/auditoria/logs?${params.toString()}`, { headers });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao carregar trilha de auditoria.');
      }
      const data = await res.json();
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao consultar auditoria.');
    } finally {
      setCarregandoLogs(false);
    }
  }, [empresaSelecionadaId, filtroEntidade, filtroAcao, buscaLog]);

  useEffect(() => {
    if (subAba === 'templates') {
      carregarTemplates();
    } else {
      carregarAuditLogs();
    }
  }, [subAba, carregarTemplates, carregarAuditLogs]);

  const getValorPermissao = (perfil: PerfilUsuario, chave: keyof PermissoesUsuario): boolean => {
    const custom = customizados[perfil]?.[chave];
    if (typeof custom === 'boolean') return custom;
    return Boolean(PERMISSOES_PADRAO_PERFIL[perfil]?.[chave]);
  };

  const isCustomizado = (perfil: PerfilUsuario, chave: keyof PermissoesUsuario): boolean => {
    const custom = customizados[perfil]?.[chave];
    if (typeof custom !== 'boolean') return false;
    return custom !== Boolean(PERMISSOES_PADRAO_PERFIL[perfil]?.[chave]);
  };

  const togglePermissaoTemplate = (perfil: PerfilUsuario, chave: keyof PermissoesUsuario) => {
    if (perfil === 'SUPER_ADMIN') return;
    const valorAtual = getValorPermissao(perfil, chave);
    const novoValor = !valorAtual;
    const padrao = Boolean(PERMISSOES_PADRAO_PERFIL[perfil]?.[chave]);

    setCustomizados((prev) => {
      const nextPerfil = { ...(prev[perfil] || {}) };
      if (novoValor === padrao) {
        delete nextPerfil[chave];
      } else {
        nextPerfil[chave] = novoValor;
      }
      const next = { ...prev };
      if (Object.keys(nextPerfil).length === 0) {
        delete next[perfil];
      } else {
        next[perfil] = nextPerfil;
      }
      return next;
    });
    setAlteracoesPendentes(true);
  };

  const handleSalvarTemplates = async () => {
    setSalvandoTemplates(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (empresaSelecionadaId) headers['x-empresa-id'] = empresaSelecionadaId;

      const res = await fetch('/api/permissoes/perfil-templates', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ permissoesCustomPerfil: customizados }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao salvar templates.');
      }
      setAlteracoesPendentes(false);
      toast.sucesso('Templates de permissão salvos para a empresa!');
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao salvar templates.');
    } finally {
      setSalvandoTemplates(false);
    }
  };

  const handleRestaurarPadroes = () => {
    setCustomizados({});
    setAlteracoesPendentes(true);
  };

  const entidadesDisponiveis = Array.from(new Set(logs.map((l) => l.entidade).filter(Boolean)));

  return (
    <div className="space-y-4">
      {/* Barra Superior: Sub-abas + Seletor de Tenant (se disponível) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
        <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 w-fit">
          <button
            type="button"
            onClick={() => setSubAba('templates')}
            className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              subAba === 'templates'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Templates de Permissão</span>
          </button>
          <button
            type="button"
            onClick={() => setSubAba('auditoria')}
            className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              subAba === 'auditoria'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Trilha de Auditoria</span>
          </button>
        </div>

        {empresas.length > 0 && !empresaIdProp && (
          <div className="flex items-center gap-2 text-xs">
            <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-slate-400 font-bold">Empresa:</span>
            <select
              value={empresaSelecionadaId}
              onChange={(e) => setEmpresaSelecionadaId(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {empresas.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.nomeFantasia}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* SUB-ABA 1: EDITOR DE TEMPLATES DE PERMISSÃO */}
      {subAba === 'templates' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-800/40">
            <div>
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400" />
                <span>
                  Editor de Permissões por Perfil
                  {empresaNomeAlvo ? ` — ${empresaNomeAlvo}` : ''}
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Clique nas permissões para customizar o padrão aplicado a novos usuários e cargos desta empresa.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {alteracoesPendentes && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Alterações não salvas
                </span>
              )}
              <button
                type="button"
                onClick={handleRestaurarPadroes}
                disabled={salvandoTemplates}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Padrões</span>
              </button>
              <button
                type="button"
                onClick={handleSalvarTemplates}
                disabled={salvandoTemplates || carregandoTemplates}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
              >
                {salvandoTemplates ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Salvar Templates</span>
              </button>
            </div>
          </div>

          {carregandoTemplates ? (
            <div className="p-10 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Carregando matriz de permissões...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={TABLE_THEAD_CLASS}>
                  <tr>
                    <th scope="col" className={TABLE_TH_CLASS}>Funcionalidade / Regra</th>
                    <th scope="col" className={TABLE_TH_CLASS}>Categoria</th>
                    {colunas.map((c) => (
                      <th key={c.perfil} scope="col" className={`${TABLE_TH_CLASS} text-center`}>
                        <div>{c.label}</div>
                        {!c.editavel && (
                          <span className="text-[9px] text-slate-500 font-normal lowercase">fixo</span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-medium">
                  {LISTA_PERMISSOES_DETALHADAS.map((perm) => (
                    <tr key={perm.chave} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-2 px-3">
                        <div className="font-bold text-white text-xs">{perm.titulo}</div>
                        <div className="text-[10px] text-slate-400">{perm.descricao}</div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                          {perm.categoria}
                        </span>
                      </td>
                      {colunas.map((c) => {
                        const ativo = getValorPermissao(c.perfil, perm.chave);
                        const custom = isCustomizado(c.perfil, perm.chave);
                        return (
                          <td key={c.perfil} className="py-2 px-3 text-center">
                            {c.editavel ? (
                              <button
                                type="button"
                                onClick={() => togglePermissaoTemplate(c.perfil, perm.chave)}
                                title={
                                  custom
                                    ? 'Customizado pela empresa (clique para alternar)'
                                    : 'Clique para personalizar'
                                }
                                className={`inline-flex items-center justify-center w-8 h-8 rounded-xl border transition-all cursor-pointer ${
                                  ativo
                                    ? 'bg-emerald-500/15 border-emerald-500/40 hover:bg-emerald-500/25'
                                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
                                } ${custom ? 'ring-2 ring-amber-400/70' : ''}`}
                              >
                                {ativo ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-slate-500" />
                                )}
                              </button>
                            ) : (
                              <span className="inline-flex items-center justify-center w-8 h-8 opacity-80">
                                {ativo ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-slate-600" />
                                )}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 2: TRILHA DE AUDITORIA */}
      {subAba === 'auditoria' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-800/40">
            <div>
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-400" />
                <span>Trilha de Auditoria & Segurança</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Registro imutável de ações sensíveis: alterações de permissão, faturas, senhas, sessões e vendas.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buscaLog}
                  onChange={(e) => setBuscaLog(e.target.value)}
                  placeholder="Buscar usuário, ação, detalhe..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <select
                value={filtroEntidade}
                onChange={(e) => setFiltroEntidade(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold"
              >
                <option value="">Todas entidades</option>
                {entidadesDisponiveis.map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={filtroAcao}
                onChange={(e) => setFiltroAcao(e.target.value)}
                placeholder="Filtrar ação..."
                className="w-32 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500"
              />

              <button
                type="button"
                onClick={carregarAuditLogs}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoLogs ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>
          </div>

          {carregandoLogs ? (
            <div className="p-10 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Consultando logs de auditoria...</span>
            </div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs">
              Nenhum evento de auditoria encontrado para os filtros atuais.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={TABLE_THEAD_CLASS}>
                  <tr>
                    <th scope="col" className={TABLE_TH_CLASS}>Data / Hora</th>
                    <th scope="col" className={TABLE_TH_CLASS}>Usuário</th>
                    <th scope="col" className={TABLE_TH_CLASS}>Ação</th>
                    <th scope="col" className={TABLE_TH_CLASS}>Entidade</th>
                    <th scope="col" className={TABLE_TH_CLASS}>Detalhes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {logs.map((log) => (
                    <tr key={log.id} className={TABLE_TR_CLASS}>
                      <td className="py-2 px-3 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        {new Date(log.criadoEm).toLocaleString('pt-BR')}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-bold text-white">
                        {log.usuarioNome || log.usuarioId || 'Sistema'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500/15 text-blue-300 border border-blue-500/30 font-mono">
                          {log.acao}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="text-amber-300 font-semibold">{log.entidade}</span>
                        {log.entidadeId && (
                          <span className="text-[10px] text-slate-500 ml-1 font-mono">
                            #{log.entidadeId.slice(0, 14)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-300 max-w-md truncate">
                        {log.detalhes ? JSON.stringify(log.detalhes) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Resumo de Responsabilidades Operacionais */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3">
          Rastreabilidade de Responsabilidades no Sistema
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-blue-400 font-bold text-xs">
              <ShoppingBag className="w-4 h-4" />
              <span>Quem Emitiu o Pedido</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Vinculado ao atendente/caixa logado no momento da venda.
            </p>
          </div>
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-indigo-400 font-bold text-xs">
              <Sliders className="w-4 h-4" />
              <span>Quem Despachou</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Registrado na atribuição da rota no Kanban pelo gerente.
            </p>
          </div>
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
              <Truck className="w-4 h-4" />
              <span>Quem Entregou</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Registrado na baixa de entrega com GPS e cascos recolhidos.
            </p>
          </div>
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs">
              <RotateCcw className="w-4 h-4" />
              <span>Devolução p/ Correção</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Permite ao entregador devolver pedidos com motivo para o emitente.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
