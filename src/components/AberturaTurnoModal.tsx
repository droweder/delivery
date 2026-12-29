import React, { useState, useEffect, useMemo } from 'react';
import { Entregador, Veiculo, TurnoEntregador, Colaborador, Usuario } from '../types';
import { encontrarColaboradorDoEntregador } from '../lib/vinculoRh';
import {
  Bike,
  DollarSign,
  Gauge,
  PlayCircle,
  X,
  AlertCircle,
  CheckCircle2,
  Clock,
  UserCheck,
  ArrowLeftRight,
  ShieldAlert,
  ShieldCheck,
  IdCard,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  entregadores: Entregador[];
  veiculos: Veiculo[];
  turnos?: TurnoEntregador[];
  colaboradores?: Colaborador[];
  usuarios?: Usuario[];
  onTurnoIniciado: (turno: TurnoEntregador) => void;
}

type ModoTurno = 'ABRIR' | 'ASSUMIR';

export const AberturaTurnoModal: React.FC<Props> = ({
  isOpen,
  onClose,
  entregadores,
  veiculos,
  turnos = [],
  colaboradores = [],
  usuarios = [],
  onTurnoIniciado,
}) => {
  const [modo, setModo] = useState<ModoTurno>('ABRIR');

  // Estados de Abertura de Turno Normal
  const [entregadorId, setEntregadorId] = useState<string>('');
  const [veiculoId, setVeiculoId] = useState<string>('');
  const [trocoInicial, setTrocoInicial] = useState<string>('100.00');
  const [kmInicial, setKmInicial] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');

  // Estados de Assunção de Turno
  const [turnoAssumirId, setTurnoAssumirId] = useState<string>('');
  const [entregadorAssumindoId, setEntregadorAssumindoId] = useState<string>('');
  const [motivoAssumir, setMotivoAssumir] = useState<string>('Troca de Turno / Plantão');
  const [obsAssumir, setObsAssumir] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Turnos atualmente ativos em andamento
  const turnosAtivos = useMemo(() => {
    return turnos.filter((t) => t.status === 'EM_ANDAMENTO');
  }, [turnos]);

  // IDs de entregadores que já possuem turno aberto
  const entregadoresComTurnoIds = useMemo(() => {
    const ids = new Set<string>();
    turnosAtivos.forEach((t) => ids.add(t.entregadorId));
    entregadores.forEach((e) => {
      if (e.turnoAtivoId) ids.add(e.id);
    });
    return ids;
  }, [turnosAtivos, entregadores]);

  // Entregadores disponíveis para abrir turno (sem turno ativo no momento)
  const entregadoresSemTurno = useMemo(() => {
    return entregadores.filter((e) => !entregadoresComTurnoIds.has(e.id));
  }, [entregadores, entregadoresComTurnoIds]);

  // Veículos disponíveis
  const veiculosDisponiveis = useMemo(() => {
    return veiculos.filter((v) => v.status === 'DISPONIVEL');
  }, [veiculos]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setTrocoInicial('100');
      setObservacoes('');
      setMotivoAssumir('');
      setObsAssumir('');
      setModo('abrir');
      if (entregadoresSemTurno.length > 0) {
        setEntregadorId(entregadoresSemTurno[0].id);
        setEntregadorAssumindoId(entregadoresSemTurno[0].id);
      } else {
        setEntregadorId('');
        setEntregadorAssumindoId('');
      }

      if (veiculosDisponiveis.length > 0) {
        const v = veiculosDisponiveis[0];
        setVeiculoId(v.id);
        setKmInicial(v.kmAtual.toString());
      } else {
        setVeiculoId('');
        setKmInicial('');
      }

      if (turnosAtivos.length > 0) {
        setTurnoAssumirId(turnosAtivos[0].id);
      } else {
        setTurnoAssumirId('');
      }
    }
  }, [isOpen]);

  // Atualiza KM inicial ao mudar veículo
  const handleVeiculoChange = (id: string) => {
    setVeiculoId(id);
    const vec = veiculos.find((v) => v.id === id);
    if (vec) {
      setKmInicial(vec.kmAtual.toString());
    }
  };

  // Obter colaborador de um entregador
  const getColaboradorDeEntregador = (ent?: Entregador): Colaborador | undefined => {
    if (!ent) return undefined;
    return encontrarColaboradorDoEntregador(ent, colaboradores, usuarios);
  };

  const entregadorSel = entregadores.find((e) => e.id === entregadorId);
  const colabSel = getColaboradorDeEntregador(entregadorSel);
  const veiculoSel = veiculos.find((v) => v.id === veiculoId);

  // Turno selecionado para assumir
  const turnoSelAssumir = turnosAtivos.find((t) => t.id === turnoAssumirId);
  const entregadorAssumindoSel = entregadores.find((e) => e.id === entregadorAssumindoId);
  const colabAssumindoSel = getColaboradorDeEntregador(entregadorAssumindoSel);

  const isBicicletaVeiculo = (tipo?: string, modelo?: string, placa?: string): boolean => {
    const t = String(tipo || '').toUpperCase();
    const m = String(modelo || '').toLowerCase();
    const p = String(placa || '').toUpperCase();
    return (
      t === 'BICICLETA' ||
      m.includes('bicicleta') ||
      m.includes('bike') ||
      p.startsWith('BIKE')
    );
  };

  const isMotoVeiculo = (tipo?: string, modelo?: string): boolean => {
    const t = String(tipo || '').toUpperCase();
    const m = String(modelo || '').toLowerCase();
    return (
      t === 'MOTO' ||
      t === 'TRICICLO' ||
      m.includes('moto') ||
      m.includes('fan') ||
      m.includes('titan') ||
      m.includes('cg') ||
      m.includes('fazer') ||
      m.includes('bros') ||
      m.includes('factor') ||
      m.includes('pcx') ||
      m.includes('biz')
    );
  };

  const veiculoSelecionadoEhBicicleta = isBicicletaVeiculo(
    veiculoSel?.tipo,
    veiculoSel?.modelo,
    veiculoSel?.placa
  );

  // Validação do Colaborador para Abertura de Turno
  const checagemAptidaoAbertura = useMemo(() => {
    if (!entregadorSel) return { apto: false, motivo: 'Selecione um entregador.' };
    if (entregadoresComTurnoIds.has(entregadorSel.id)) {
      return {
        apto: false,
        motivo: `O entregador ${entregadorSel.nome} já possui um turno ativo em andamento.`,
      };
    }
    if (!colabSel) {
      return {
        apto: false,
        motivo: `O entregador "${entregadorSel.nome}" não possui colaborador de RH cadastrado. Cadastre o colaborador antes de iniciar turno.`,
      };
    }
    if (colabSel.status !== 'ATIVO') {
      return {
        apto: false,
        motivo: `O colaborador "${colabSel.nome}" está com status "${colabSel.status}". Somente colaboradores ATIVOS podem abrir turno.`,
      };
    }
    const hojeLocal = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
    if (colabSel.dataDemissao) {
      if (colabSel.dataDemissao <= hojeLocal) {
        return {
          apto: false,
          motivo: `Colaborador desligado/demitido em ${colabSel.dataDemissao}.`,
        };
      }
    }

    if (veiculoSel && isBicicletaVeiculo(veiculoSel.tipo, veiculoSel.modelo, veiculoSel.placa)) {
      return { apto: true };
    }

    // CNH obrigatória para veículos motorizados
    const cnhNum = (colabSel.cnh || entregadorSel.cnh || '').trim();
    if (!cnhNum) {
      return {
        apto: false,
        motivo: `Colaborador "${colabSel.nome}" não possui número de CNH cadastrado.`,
      };
    }
    const validade = colabSel.validadeCnh || entregadorSel.validadeCnh || '';
    if (!validade) {
      return {
        apto: false,
        motivo: `Colaborador "${colabSel.nome}" não possui data de validade da CNH informada.`,
      };
    }
    if (validade < hojeLocal) {
      return {
        apto: false,
        motivo: `CNH do colaborador "${colabSel.nome}" está vencida desde ${validade}.`,
      };
    }

    // Compatibilidade CNH com veículo
    if (veiculoSel) {
      const isMoto = isMotoVeiculo(veiculoSel.tipo, veiculoSel.modelo);
      const cat = (colabSel.categoriaCnh || entregadorSel.categoriaCnh || '').toUpperCase();

      if (isMoto && !cat.includes('A')) {
        return {
          apto: false,
          motivo: `A CNH do colaborador (Cat. ${cat || 'N/A'}) não possui Categoria A exigida para moto.`,
        };
      }
      if (!isMoto && !['B', 'C', 'D', 'E'].some((c) => cat.includes(c))) {
        return {
          apto: false,
          motivo: `A CNH do colaborador (Cat. ${cat || 'N/A'}) não possui Categoria B para veículo de 4 rodas.`,
        };
      }
    }

    return { apto: true };
  }, [entregadorSel, colabSel, veiculoSel, entregadoresComTurnoIds]);

  const veiculoAssumir = useMemo(
    () => (turnoSelAssumir?.veiculoId ? veiculos.find((v) => v.id === turnoSelAssumir.veiculoId) : undefined),
    [turnoSelAssumir, veiculos]
  );

  // Validação do Colaborador para Assumir Turno
  const checagemAptidaoAssumir = useMemo(() => {
    if (!turnoSelAssumir) return { apto: false, motivo: 'Nenhum turno ativo em andamento selecionado para assumir.' };
    if (!entregadorAssumindoSel) return { apto: false, motivo: 'Selecione quem vai assumir o turno.' };
    if (entregadorAssumindoSel.id === turnoSelAssumir.entregadorId) {
      return { apto: false, motivo: 'O entregador que vai assumir deve ser diferente do entregador atual do turno.' };
    }
    if (entregadoresComTurnoIds.has(entregadorAssumindoSel.id)) {
      return {
        apto: false,
        motivo: `O entregador "${entregadorAssumindoSel.nome}" já possui outro turno aberto. Finalize o turno atual dele antes de assumir outro.`,
      };
    }
    if (!colabAssumindoSel) {
      return {
        apto: false,
        motivo: `O entregador "${entregadorAssumindoSel.nome}" não possui colaborador de RH vinculado.`,
      };
    }
    if (colabAssumindoSel.status !== 'ATIVO') {
      return {
        apto: false,
        motivo: `O colaborador "${colabAssumindoSel.nome}" está com status "${colabAssumindoSel.status}". Somente colaboradores ATIVOS podem assumir turno.`,
      };
    }
    const hojeLocal = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
    if (colabAssumindoSel.dataDemissao && colabAssumindoSel.dataDemissao <= hojeLocal) {
      return {
        apto: false,
        motivo: `Colaborador "${colabAssumindoSel.nome}" desligado/demitido em ${colabAssumindoSel.dataDemissao}.`,
      };
    }

    const ehBike = isBicicletaVeiculo(
      veiculoAssumir?.tipo,
      veiculoAssumir?.modelo || turnoSelAssumir.veiculoModelo,
      veiculoAssumir?.placa || turnoSelAssumir.veiculoPlaca
    );
    if (ehBike) {
      return { apto: true };
    }

    const cnhNum = (colabAssumindoSel.cnh || entregadorAssumindoSel.cnh || '').trim();
    if (!cnhNum) {
      return {
        apto: false,
        motivo: `O colaborador "${colabAssumindoSel.nome}" não possui número de CNH cadastrado.`,
      };
    }
    const validade = colabAssumindoSel.validadeCnh || entregadorAssumindoSel.validadeCnh || '';
    if (!validade || validade < hojeLocal) {
      return {
        apto: false,
        motivo: `A CNH do colaborador "${colabAssumindoSel.nome}" está vencida ou não cadastrada.`,
      };
    }

    const isMoto = isMotoVeiculo(
      veiculoAssumir?.tipo,
      veiculoAssumir?.modelo || turnoSelAssumir.veiculoModelo
    );
    const cat = (colabAssumindoSel.categoriaCnh || entregadorAssumindoSel.categoriaCnh || '').toUpperCase();
    if (isMoto && !cat.includes('A')) {
      return {
        apto: false,
        motivo: `A CNH do substituto "${colabAssumindoSel.nome}" (Cat. ${cat || 'N/A'}) não possui Categoria A exigida para este veículo.`,
      };
    }
    if (!isMoto && !['B', 'C', 'D', 'E'].some((c) => cat.includes(c))) {
      return {
        apto: false,
        motivo: `A CNH do substituto "${colabAssumindoSel.nome}" (Cat. ${cat || 'N/A'}) não possui Categoria B/C/D/E exigida para este veículo.`,
      };
    }

    return { apto: true };
  }, [turnoSelAssumir, entregadorAssumindoSel, colabAssumindoSel, entregadoresComTurnoIds, veiculoAssumir]);

  // Iniciar Novo Turno
  const handleIniciarTurno = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checagemAptidaoAbertura.apto) {
      setErrorMsg(checagemAptidaoAbertura.motivo || 'Entregador inapto para iniciar turno.');
      return;
    }
    if (!veiculoId) {
      setErrorMsg('Selecione um veículo disponível para a entrega.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/turnos/abrir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entregadorId,
          veiculoId,
          trocoInicial: Number(trocoInicial) || 0,
          kmInicial: Number(kmInicial) || 0,
          observacoes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao iniciar o turno');
      }

      onTurnoIniciado(data.turno);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Falha ao comunicar com o servidor');
    } finally {
      setSubmitting(false);
    }
  };

  // Assumir Turno de Outro Entregador
  const handleAssumirTurno = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checagemAptidaoAssumir.apto) {
      setErrorMsg(checagemAptidaoAssumir.motivo || 'Entregador inapto para assumir este turno.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/turnos/assumir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          turnoId: turnoAssumirId,
          entregadorOrigemId: turnoSelAssumir?.entregadorId,
          entregadorDestinoId: entregadorAssumindoId,
          motivo: motivoAssumir,
          observacoes: obsAssumir,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao assumir o turno');
      }

      onTurnoIniciado(data.turnoDestino || data.turno);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Falha ao comunicar com o servidor');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 dark:border-slate-700">
        {/* Header */}
        <div className="flex items-center justify-between p-4 px-5 border-b border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-100 dark:bg-blue-950/80 rounded-xl text-blue-600 dark:text-blue-400">
              <PlayCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                Turno de Entregador & Caixa Operacional
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Abertura de nova jornada ou assunção/troca de turno de outro entregador
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Guia de Seleção: Iniciar Novo Turno vs Assumir Turno */}
        <div className="flex border-b border-slate-200 dark:border-slate-700 bg-slate-100/50 dark:bg-slate-900/30 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setModo('ABRIR');
              setErrorMsg('');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              modo === 'ABRIR'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            <PlayCircle className="w-4 h-4" />
            <span>Iniciar Novo Turno</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setModo('ASSUMIR');
              setErrorMsg('');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              modo === 'ASSUMIR'
                ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs border border-slate-200 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Assumir Turno de Outro Entregador ({turnosAtivos.length})</span>
          </button>
        </div>

        {errorMsg && (
          <div className="m-4 mb-0 p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300 animate-shake">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span className="font-medium">{errorMsg}</span>
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* ABA 1: INICIAR NOVO TURNO */}
        {/* ---------------------------------------------------- */}
        {modo === 'ABRIR' && (
          <form onSubmit={handleIniciarTurno} className="p-5 space-y-4">
            {/* 1. Selecionar Entregador */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                  Entregador *
                </label>
                {entregadoresSemTurno.length === 0 && (
                  <span className="text-[11px] font-bold text-amber-600">
                    Todos os entregadores já estão em turno!
                  </span>
                )}
              </div>
              <select
                value={entregadorId}
                onChange={(e) => setEntregadorId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-blue-500"
              >
                {entregadores.map((e) => {
                  const emTurno = entregadoresComTurnoIds.has(e.id);
                  return (
                    <option key={e.id} value={e.id} disabled={emTurno}>
                      {e.nome} {emTurno ? '🔴 (Já está com turno aberto)' : '🟢 (Disponível)'}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Painel de Habilitação & RH do Colaborador Selecionado */}
            {entregadorSel && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/40 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                    <IdCard className="w-4 h-4 text-blue-600" />
                    <span>Conferência de RH & Cargo</span>
                  </div>
                  {colabSel ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        colabSel.status === 'ATIVO'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}
                    >
                      RH: {colabSel.status}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                      Sem Vínculo RH
                    </span>
                  )}
                </div>

                {colabSel ? (
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Cargo: </span>
                      <strong className="text-slate-900 dark:text-white">{colabSel.cargo || 'Não especificado'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">CNH: </span>
                      <strong className="text-slate-900 dark:text-white font-mono">
                        {colabSel.cnh || 'Não cadastrada'} (Cat. {colabSel.categoriaCnh || 'N/A'})
                      </strong>
                    </div>
                    <div className="col-span-2 flex items-center justify-between">
                      {veiculoSelecionadoEhBicicleta ? (
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          🚲 Veículo Bicicleta selecionado — CNH dispensada
                        </span>
                      ) : (
                        <>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">Validade CNH: </span>
                            <strong
                              className={
                                colabSel.validadeCnh && colabSel.validadeCnh >= new Date().toISOString().slice(0, 10)
                                  ? 'text-emerald-700 dark:text-emerald-400 font-mono font-bold'
                                  : 'text-rose-600 dark:text-rose-400 font-mono font-bold'
                              }
                            >
                              {colabSel.validadeCnh
                                ? colabSel.validadeCnh.split('-').reverse().join('/')
                                : 'Não informada'}
                            </strong>
                          </div>
                          {colabSel.validadeCnh && colabSel.validadeCnh < new Date().toISOString().slice(0, 10) && (
                            <span className="text-[10px] font-black text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                              CNH VENCIDA
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    Este entregador não possui cadastro correspondente na tela de Colaboradores. É obrigatório que o colaborador esteja ativo e cadastrado.
                  </p>
                )}
                {!checagemAptidaoAbertura.apto && checagemAptidaoAbertura.motivo && (
                  <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>{checagemAptidaoAbertura.motivo}</span>
                  </div>
                )}
              </div>
            )}

            {/* 2. Selecionar Veículo Disponível */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Bike className="w-3.5 h-3.5 text-emerald-600" />
                Veículo para a Jornada *
              </label>
              {veiculosDisponiveis.length === 0 ? (
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
                  Não há veículos cadastrados com status "Disponível". Libere um veículo ou realize a assunção de turno de um veículo já em rota.
                </div>
              ) : (
                <select
                  value={veiculoId}
                  onChange={(e) => handleVeiculoChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-blue-500"
                >
                  {veiculosDisponiveis.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.modelo} - Placa: {v.placa} ({v.kmAtual} km)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 3. Troco Inicial e Odômetro Inicial */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                  Troco Inicial (R$) *
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={trocoInicial}
                    onChange={(e) => setTrocoInicial(e.target.value)}
                    placeholder="100.00"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-blue-600" />
                  Odômetro Inicial (KM) *
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={kmInicial}
                  onChange={(e) => setKmInicial(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Observações de Abertura
              </label>
              <input
                type="text"
                placeholder="Ex: Capacete e pochete entregues, troco conferido"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Footer buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || !checagemAptidaoAbertura.apto || veiculosDisponiveis.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                {submitting ? 'Iniciando...' : 'Confirmar e Iniciar Turno'}
              </button>
            </div>
          </form>
        )}

        {/* ---------------------------------------------------- */}
        {/* ABA 2: ASSUMIR TURNO DE OUTRO ENTREGADOR */}
        {/* ---------------------------------------------------- */}
        {modo === 'ASSUMIR' && (
          <form onSubmit={handleAssumirTurno} className="p-5 space-y-4">
            {turnosAtivos.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>Nenhum turno em andamento</span>
                </div>
                <p>
                  Não há entregadores com turno ativo no momento para serem assumidos. Para iniciar o trabalho, use a aba <strong>"Iniciar Novo Turno"</strong>.
                </p>
              </div>
            ) : (
              <>
                {/* 1. Turno a Assumir */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    Turno em Andamento a ser Assumido *
                  </label>
                  <select
                    value={turnoAssumirId}
                    onChange={(e) => setTurnoAssumirId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-amber-500"
                  >
                    {turnosAtivos.map((t) => (
                      <option key={t.id} value={t.id}>
                        🛵 {t.entregadorNome} — {t.veiculoModelo} ({t.veiculoPlaca}) — Troco R$ {t.trocoInicial.toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Detalhes do Turno a ser Assumido */}
                {turnoSelAssumir && (
                  <div className="bg-amber-50/80 dark:bg-amber-950/30 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1">
                    <div className="flex justify-between text-amber-950 dark:text-amber-200">
                      <span>Entregador Atual (Cedente):</span>
                      <strong>{turnoSelAssumir.entregadorNome}</strong>
                    </div>
                    <div className="flex justify-between text-amber-950 dark:text-amber-200">
                      <span>Veículo / Placa:</span>
                      <strong>{turnoSelAssumir.veiculoModelo} ({turnoSelAssumir.veiculoPlaca})</strong>
                    </div>
                    <div className="flex justify-between text-amber-950 dark:text-amber-200">
                      <span>Troco Inicial Concedido:</span>
                      <strong className="text-emerald-700 dark:text-emerald-400 font-bold">
                        R$ {Number(turnoSelAssumir.trocoInicial || 0).toFixed(2)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-amber-950 dark:text-amber-200">
                      <span>Início da Jornada:</span>
                      <span>{new Date(turnoSelAssumir.dataHoraAbertura).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>
                )}

                {/* 2. Novo Entregador que vai assumir */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                    Novo Entregador que Assumirá o Turno *
                  </label>
                  <select
                    value={entregadorAssumindoId}
                    onChange={(e) => setEntregadorAssumindoId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-blue-500"
                  >
                    {entregadoresSemTurno.map((e) => (
                      <option key={e.id} value={e.id}>
                        🛵 {e.nome} (Disponível sem turno)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Conferência do Novo Entregador */}
                {entregadorAssumindoSel && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/40 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                      <span>Aptidão de {entregadorAssumindoSel.nome}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          colabAssumindoSel?.status === 'ATIVO'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                        }`}
                      >
                        {colabAssumindoSel?.status || 'Sem RH'}
                      </span>
                    </div>
                    {colabAssumindoSel && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5 pt-1">
                        <div>Cargo: <strong className="text-slate-900 dark:text-white">{colabAssumindoSel.cargo}</strong></div>
                        <div>
                          CNH: <strong className="text-slate-900 dark:text-white font-mono">{colabAssumindoSel.cnh || 'N/A'} (Cat. {colabAssumindoSel.categoriaCnh || 'N/A'})</strong>
                          {' • '}
                          Validade:{' '}
                          <strong
                            className={
                              colabAssumindoSel.validadeCnh && colabAssumindoSel.validadeCnh >= new Date().toISOString().slice(0, 10)
                                ? 'text-emerald-700 font-mono'
                                : 'text-rose-600 font-mono'
                            }
                          >
                            {colabAssumindoSel.validadeCnh ? colabAssumindoSel.validadeCnh.split('-').reverse().join('/') : 'N/A'}
                          </strong>
                        </div>
                      </div>
                    )}
                    {!checagemAptidaoAssumir.apto && checagemAptidaoAssumir.motivo && (
                      <div className="mt-1.5 p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>{checagemAptidaoAssumir.motivo}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Motivo da Assunção */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Motivo da Troca *
                    </label>
                    <select
                      value={motivoAssumir}
                      onChange={(e) => setMotivoAssumir(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="Troca de Turno / Plantão">Troca de Turno / Plantão</option>
                      <option value="Socorro Mecânico / Avaria">Socorro Mecânico / Avaria</option>
                      <option value="Rendição Programada de Expediente">Rendição Programada de Expediente</option>
                      <option value="Emergência Pessoal do Entregador">Emergência Pessoal do Entregador</option>
                      <option value="Outro Motivo Operacional">Outro Motivo Operacional</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Observação / Detalhe
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Entregador passou mal, moto repassada"
                      value={obsAssumir}
                      onChange={(e) => setObsAssumir(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {/* Footer buttons */}
                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !checagemAptidaoAssumir.apto}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    {submitting ? 'Transferindo...' : 'Confirmar e Assumir Turno'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
