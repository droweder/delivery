import React, { useState } from 'react';
import { TurnoEntregador } from '../types';
import {
  History,
  Search,
  Calendar,
  Gauge,
  Bike,
  DollarSign,
  CheckCircle2,
  Clock,
  Filter,
  TrendingUp,
  PackageCheck,
  FileText,
  AlertTriangle,
  PlayCircle,
} from 'lucide-react';
import { formatarMoeda, formatarDataHora } from '../lib/thermalPrinter';
import { TopBarActions } from './TopBarPortal';
import { DataTable, DataTableColumn } from './DataTable';

interface Props {
  turnos: TurnoEntregador[];
  buscaExterno?: string;
  onAbrirTurno?: () => void;
  onIrParaAcerto?: () => void;
}

export const AbaHistoricoJornadas: React.FC<Props> = ({ turnos, buscaExterno, onAbrirTurno, onIrParaAcerto }) => {
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');
  const [dataFiltro, setDataFiltro] = useState<string>('');

  const turnosFiltrados = turnos.filter((t) => {
    const termo = (buscaExterno !== undefined ? buscaExterno : busca).toLowerCase();
    const matchBusca =
      t.entregadorNome.toLowerCase().includes(termo) ||
      t.veiculoPlaca.toLowerCase().includes(termo) ||
      t.veiculoModelo.toLowerCase().includes(termo);

    const matchStatus = filtroStatus === 'TODOS' || t.status === filtroStatus;

    let matchData = true;
    if (dataFiltro) {
      const dt = new Date(t.dataHoraAbertura);
      const dataAberturaStr = !Number.isNaN(dt.getTime())
        ? dt.toLocaleDateString('en-CA')
        : String(t.dataHoraAbertura || '').split('T')[0];
      matchData = dataAberturaStr === dataFiltro;
    }

    return matchBusca && matchStatus && matchData;
  });

  // Métricas acumuladas
  const kmTotal = turnosFiltrados.reduce((acc, t) => acc + (t.kmRodados || 0), 0);
  const entregasTotal = turnosFiltrados.reduce((acc, t) => acc + (t.totalEntregasRealizadas || 0), 0);
  const trocoTotal = turnosFiltrados.reduce((acc, t) => acc + (t.trocoInicial || 0), 0);
  const turnosAtivos = turnos.filter((t) => t.status === 'EM_ANDAMENTO');
  const turnosAtivosCount = turnosAtivos.length;
  const hojeLocal = new Date().toLocaleDateString('pt-BR');
  const turnosEsquecidos = turnosAtivos.filter((t) => {
    const horas = (Date.now() - new Date(t.dataHoraAbertura).getTime()) / 3600000;
    const diaAbertura = new Date(t.dataHoraAbertura).toLocaleDateString('pt-BR');
    return horas >= 12 || diaAbertura !== hojeLocal;
  });

  return (
    <div className="space-y-4 animate-fade-in">
      {turnosEsquecidos.length > 0 && (
        <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{turnosEsquecidos.length} turno(s) aberto(s) há mais de 12h ou de dias anteriores:</strong>{' '}
              {turnosEsquecidos.map((t) => `${t.entregadorNome} (${formatarDataHora(t.dataHoraAbertura)})`).join(', ')}.
            </span>
          </div>
          {onIrParaAcerto && (
            <button
              type="button"
              onClick={onIrParaAcerto}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs cursor-pointer"
            >
              Encerrar no Acerto
            </button>
          )}
        </div>
      )}
      {/* Ações no TopBar */}
      <TopBarActions>
        {buscaExterno === undefined && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por entregador, placa, modelo..."
              className="w-40 sm:w-60 pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-800 border border-slate-700 focus:border-blue-500 text-white placeholder-slate-400 focus:outline-none transition-all shadow-inner"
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
        )}

        {onAbrirTurno && (
          <button
            onClick={onAbrirTurno}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Iniciar Turno</span>
          </button>
        )}
      </TopBarActions>

      {/* KPI Cards Compactos */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#eaecf0] dark:bg-slate-900/90 p-3 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-blue-500" />
            KM Total Percorrido
          </span>
          <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
            {kmTotal.toLocaleString('pt-BR')} km
          </p>
        </div>

        <div className="bg-[#eaecf0] dark:bg-slate-900/90 p-3 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <PackageCheck className="w-3.5 h-3.5 text-emerald-500" />
            Entregas Realizadas
          </span>
          <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
            {entregasTotal} entregas
          </p>
        </div>

        <div className="bg-[#eaecf0] dark:bg-slate-900/90 p-3 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-amber-500" />
            Troco Concedido
          </span>
          <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
            {formatarMoeda(trocoTotal)}
          </p>
        </div>

        <div className="bg-[#eaecf0] dark:bg-slate-900/90 p-3 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-purple-500" />
            Total de Jornadas
          </span>
          <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
            {turnosFiltrados.length} registradas
          </p>
        </div>
      </div>

      {/* Filtros Secundários Rápidos */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="date"
              value={dataFiltro}
              onChange={(e) => setDataFiltro(e.target.value)}
              className="bg-transparent text-xs focus:outline-none"
            />
            {dataFiltro && (
              <button
                onClick={() => setDataFiltro('')}
                className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                ×
              </button>
            )}
          </div>

          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="TODOS">Todos os Status</option>
            <option value="EM_ANDAMENTO">Em Andamento (Ativos)</option>
            <option value="FECHADO">Fechados (Concluídos)</option>
          </select>
        </div>

        {turnosAtivosCount > 0 && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 rounded-full text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {turnosAtivosCount} {turnosAtivosCount === 1 ? 'Turno Ativo' : 'Turnos Ativos'} no Momento
          </div>
        )}
      </div>

      {/* Table of Turnos */}
      <div className="bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs overflow-hidden">
        <DataTable
          rows={turnosFiltrados}
          rowKey={(t) => t.id}
          exportFilename="historico-jornadas"
          emptyMessage="Nenhuma jornada encontrada."
          className="border-0 rounded-none shadow-none"
          columns={[
            {
              key: 'statusData',
              label: 'Status / Data',
              type: 'date',
              getter: (t) => t.dataHoraAbertura,
              render: (t) => (
                <div className="inline-flex items-center gap-1.5">
                  {t.status === 'EM_ANDAMENTO' ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      ABERTO
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      FECHADO
                    </span>
                  )}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatarDataHora(t.dataHoraAbertura)}
                  </span>
                </div>
              ),
            },
            {
              key: 'entregador',
              label: 'Entregador',
              getter: (t) => t.entregadorNome,
              tdClassName: 'font-bold text-slate-900 dark:text-white',
              render: (t) => t.entregadorNome,
            },
            {
              key: 'veiculo',
              label: 'Veículo & Placa',
              getter: (t) => `${t.veiculoModelo} ${t.veiculoPlaca}`,
              render: (t) => (
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white text-xs">
                  <Bike className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span className="truncate max-w-[140px]">{t.veiculoModelo}</span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    ({t.veiculoPlaca})
                  </span>
                </span>
              ),
            },
            {
              key: 'odometro',
              label: 'Odômetro (KM)',
              type: 'number',
              align: 'center',
              getter: (t) => Number(t.kmRodados ?? t.kmInicial ?? 0),
              tdClassName: 'font-mono text-xs',
              render: (t) =>
                t.kmFinal !== undefined ? (
                  <span title={`Inicial: ${t.kmInicial} km • Final: ${t.kmFinal} km`} className="font-bold text-emerald-600 dark:text-emerald-400">
                    {t.kmRodados} km
                  </span>
                ) : (
                  <span title={`Inicial: ${t.kmInicial} km`} className="text-slate-500">
                    {t.kmInicial} km (aberto)
                  </span>
                ),
            },
            {
              key: 'trocoInicial',
              label: 'Troco Inicial',
              type: 'currency',
              align: 'right',
              getter: (t) => Number(t.trocoInicial) || 0,
              tdClassName: 'font-bold text-slate-900 dark:text-white',
              render: (t) => formatarMoeda(t.trocoInicial),
            },
            {
              key: 'prestacao',
              label: 'Prestação / Diferença',
              type: 'currency',
              align: 'right',
              getter: (t) => (t.status === 'FECHADO' ? Number(t.totalDinheiroInformado || 0) : null),
              tdClassName: 'font-mono text-xs',
              render: (t) =>
                t.status === 'FECHADO' ? (
                  <span
                    title={
                      t.diferencaDinheiro !== undefined
                        ? `Diferença: ${t.diferencaDinheiro === 0 ? 'Exato' : formatarMoeda(t.diferencaDinheiro)}`
                        : undefined
                    }
                    className="inline-flex items-center gap-1.5"
                  >
                    <span className="text-slate-700 dark:text-slate-300 font-medium">
                      {formatarMoeda(t.totalDinheiroInformado || 0)}
                    </span>
                    {t.diferencaDinheiro !== undefined && (
                      <span
                        className={`font-bold text-[10px] ${
                          t.diferencaDinheiro === 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : t.diferencaDinheiro > 0
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        ({t.diferencaDinheiro === 0 ? 'Exato' : t.diferencaDinheiro > 0 ? `+${formatarMoeda(t.diferencaDinheiro)}` : formatarMoeda(t.diferencaDinheiro)})
                      </span>
                    )}
                  </span>
                ) : onIrParaAcerto ? (
                  <button
                    type="button"
                    onClick={onIrParaAcerto}
                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] transition-colors cursor-pointer font-sans"
                  >
                    Fechar Turno
                  </button>
                ) : (
                  <span className="text-slate-400 italic text-xs">Aberto</span>
                ),
            },
            {
              key: 'observacoes',
              label: 'Observações',
              align: 'center',
              getter: (t) => t.observacoes || '',
              render: (t) =>
                t.observacoes ? (
                  <span className="text-slate-600 dark:text-slate-300 text-xs italic block truncate max-w-xs" title={t.observacoes}>
                    {t.observacoes}
                  </span>
                ) : (
                  <span className="text-slate-400 text-xs">—</span>
                ),
            },
          ] as DataTableColumn<TurnoEntregador>[]}
        />
      </div>
    </div>
  );
};
