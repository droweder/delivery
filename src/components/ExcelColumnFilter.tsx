import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  ArrowUpZA,
  Check,
  Filter,
  Search,
  X,
} from 'lucide-react';
import { ExcelColumnType, ExcelGridResult } from '../lib/excelGrid';
import { useIsTabActive } from '../contexts/ActiveTabContext';

interface ExcelThProps {
  label: string;
  colKey: string;
  grid: ExcelGridResult<any>;
  align?: 'left' | 'center' | 'right';
  className?: string;
}

function getSortLabels(type: ExcelColumnType): { asc: string; desc: string } {
  switch (type) {
    case 'number':
    case 'currency':
      return { asc: 'Menor → Maior', desc: 'Maior → Menor' };
    case 'date':
      return { asc: 'Mais antigo', desc: 'Mais recente' };
    case 'boolean':
      return { asc: 'Não → Sim', desc: 'Sim → Não' };
    default:
      return { asc: 'A → Z', desc: 'Z → A' };
  }
}

export function ExcelTh({
  label,
  colKey,
  grid,
  align = 'left',
  className = '',
}: ExcelThProps) {
  const isTabActive = useIsTabActive();
  const [aberto, setAberto] = useState(false);
  const [buscaValor, setBuscaValor] = useState('');
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const distintos = useMemo(
    () => (aberto ? grid.getDistinctValues(colKey) : []),
    [aberto, grid, colKey]
  );
  const filtrada = grid.isColumnFiltered(colKey);
  const sortAtual = grid.sort?.colKey === colKey ? grid.sort.dir : null;
  const colType = grid.getColumnType(colKey);
  const sortLabels = getSortLabels(colType);

  const updatePosition = useCallback(() => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popW = 248;
    const popH = 340;
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - popW - 12));
    const fitsBelow = rect.bottom + 6 + popH <= window.innerHeight - 8;
    const top = fitsBelow
      ? rect.bottom + 6
      : Math.max(8, rect.top - popH - 6);
    setPos({ top, left });
  }, []);

  useEffect(() => {
    if (!aberto || !isTabActive) return;
    const ativos = grid.filters[colKey];
    setSelecionados(ativos ? [...ativos] : distintos.map((d) => d.value));
    setBuscaValor('');
    updatePosition();
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, isTabActive, colKey]);

  useEffect(() => {
    if (!isTabActive) {
      setAberto(false);
      return;
    }
    if (!aberto) return;
    const handleClickFora = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setAberto(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        btnRef.current?.focus();
      }
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleClickFora);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      document.removeEventListener('mousedown', handleClickFora);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [aberto, isTabActive, updatePosition]);

  const visiveis = useMemo(() => {
    const q = buscaValor.trim().toLowerCase();
    if (!q) return distintos;
    return distintos.filter((d) => d.value.toLowerCase().includes(q));
  }, [distintos, buscaValor]);

  const todosMarcados = distintos.length > 0 && selecionados.length === distintos.length;

  const toggleValor = (val: string) => {
    setSelecionados((prev) =>
      prev.includes(val) ? prev.filter((v) => v !== val) : [...prev, val]
    );
  };

  const aplicar = () => {
    if (selecionados.length === distintos.length) {
      grid.setColumnFilter(colKey, null);
    } else {
      grid.setColumnFilter(colKey, selecionados);
    }
    setAberto(false);
  };

  const limpar = () => {
    grid.setColumnFilter(colKey, null);
    if (sortAtual) grid.setSort(colKey, null);
    setAberto(false);
  };

  const alignClass =
    align === 'right'
      ? 'justify-end text-right'
      : align === 'center'
      ? 'justify-center text-center'
      : 'justify-start text-left';

  const ariaSort =
    sortAtual === 'asc' ? 'ascending' : sortAtual === 'desc' ? 'descending' : 'none';

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`py-1.5 px-2.5 whitespace-nowrap select-none text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 ${className}`}
    >
      <div className={`flex items-center gap-1 ${alignClass}`}>
        <button
          type="button"
          onClick={() => grid.toggleSort(colKey)}
          title={`Ordenar por ${label}`}
          className={`inline-flex items-center gap-1 rounded px-1 py-0.5 -ml-1 transition-colors cursor-pointer hover:bg-slate-200/70 dark:hover:bg-slate-700/70 ${
            sortAtual ? 'text-amber-600 dark:text-amber-400 font-extrabold' : ''
          }`}
        >
          <span>{label}</span>
          {sortAtual === 'asc' && <ArrowUp className="w-3 h-3 shrink-0" />}
          {sortAtual === 'desc' && <ArrowDown className="w-3 h-3 shrink-0" />}
        </button>

        <button
          ref={btnRef}
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-haspopup="dialog"
          title={`Filtrar ou ordenar coluna ${label}`}
          className={`p-1 rounded-md border transition-colors cursor-pointer ${
            filtrada
              ? 'bg-amber-500/20 border-amber-500/60 text-amber-600 dark:text-amber-400'
              : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
          }`}
        >
          <Filter className="w-3 h-3" />
        </button>
      </div>

      {aberto &&
        isTabActive &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`Filtrar ${label}`}
            style={{ top: pos.top, left: pos.left, width: 248 }}
            className="fixed z-[9999] rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 text-xs text-slate-800 dark:text-slate-100 space-y-2"
          >
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-800">
              <span className="font-black text-[11px] uppercase tracking-wide text-slate-600 dark:text-slate-300 truncate">
                {label}
              </span>
              <button
                type="button"
                onClick={() => setAberto(false)}
                aria-label="Fechar filtro"
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  grid.setSort(colKey, sortAtual === 'asc' ? null : 'asc');
                  setAberto(false);
                }}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  sortAtual === 'asc'
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <ArrowDownAZ className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{sortLabels.asc}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  grid.setSort(colKey, sortAtual === 'desc' ? null : 'desc');
                  setAberto(false);
                }}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  sortAtual === 'desc'
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <ArrowUpZA className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{sortLabels.desc}</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
              <input
                ref={searchInputRef}
                type="text"
                value={buscaValor}
                onChange={(e) => setBuscaValor(e.target.value)}
                placeholder="Pesquisar..."
                className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div className="max-h-40 overflow-y-auto space-y-0.5 pr-1 border-y border-slate-100 dark:border-slate-800 py-1">
              <label className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer font-bold text-[11px]">
                <input
                  type="checkbox"
                  checked={todosMarcados}
                  onChange={() =>
                    setSelecionados(todosMarcados ? [] : distintos.map((d) => d.value))
                  }
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                <span>(Selecionar Tudo)</span>
              </label>

              {visiveis.map((item) => (
                <label
                  key={item.value}
                  className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-[11px]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={selecionados.includes(item.value)}
                      onChange={() => toggleValor(item.value)}
                      className="rounded border-slate-300 dark:border-slate-600 shrink-0"
                    />
                    <span className="truncate">{item.value}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                    {item.count}
                  </span>
                </label>
              ))}
              {visiveis.length === 0 && (
                <p className="text-center text-[11px] text-slate-400 py-2">Sem valores</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={limpar}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold text-[11px] cursor-pointer transition-colors"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={aplicar}
                className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Check className="w-3 h-3" />
                <span>Aplicar</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </th>
  );
}

export function ExcelFilterBadgeBar({ grid }: { grid: ExcelGridResult<any> }) {
  if (!grid.hasActiveFilters) return null;
  const qtdFiltros = Object.keys(grid.filters).length + (grid.sort ? 1 : 0);
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs">
      <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
        <Filter className="w-3.5 h-3.5 shrink-0" />
        <span>
          {qtdFiltros} filtro(s)/ordenação ativo(s) • {grid.filteredCount} de {grid.totalCount} registro(s)
        </span>
      </span>
      <button
        type="button"
        onClick={grid.clearAllFilters}
        className="px-2.5 py-0.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer transition-colors shrink-0"
      >
        Limpar tudo
      </button>
    </div>
  );
}
