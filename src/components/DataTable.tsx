import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, FilterX, MoreVertical } from 'lucide-react';
import {
  ExcelColumnInput,
  ExcelColumnType,
  ExcelGridResult,
  ExcelPrimitive,
  useExcelGrid,
} from '../lib/excelGrid';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { useIsTabActive } from '../contexts/ActiveTabContext';

export const TABLE_THEAD_CLASS =
  'sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-800/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300';

export const TABLE_TH_CLASS =
  'py-1.5 px-2.5 whitespace-nowrap text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300';

export const TABLE_TR_CLASS =
  'hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors';

export const TABLE_TD_CLASS = 'py-1 px-2.5 whitespace-nowrap';

export interface RowActionItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: 'default' | 'danger' | 'success' | 'warning';
  disabled?: boolean;
}

export function RowActionMenu({
  primary,
  items = [],
}: {
  primary?: {
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
    title?: string;
    className?: string;
    disabled?: boolean;
  };
  items?: RowActionItem[];
}) {
  const isTabActive = useIsTabActive();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const updatePos = useCallback(() => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuW = 184;
    const menuH = Math.min(260, Math.max(80, items.length * 32 + 12));
    const left = Math.min(Math.max(8, rect.right - menuW), Math.max(8, window.innerWidth - menuW - 8));
    const fitsBelow = rect.bottom + 4 + menuH <= window.innerHeight - 8;
    const top = fitsBelow ? rect.bottom + 4 : Math.max(8, rect.top - menuH - 4);
    setPos({ top, left });
  }, [items.length]);

  useEffect(() => {
    if (!isTabActive) {
      setOpen(false);
      return;
    }
    if (!open) return;
    updatePos();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, isTabActive, updatePos]);

  const variantCls = (v?: RowActionItem['variant']) => {
    switch (v) {
      case 'danger':
        return 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50';
      case 'success':
        return 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50';
      case 'warning':
        return 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50';
      default:
        return 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800';
    }
  };

  return (
    <div className="inline-flex items-center justify-end gap-1">
      {primary && (
        <button
          type="button"
          disabled={primary.disabled}
          onClick={(e) => {
            e.stopPropagation();
            primary.onClick();
          }}
          title={primary.title || primary.label}
          className={
            primary.className ||
            'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50'
          }
        >
          {primary.icon}
          <span>{primary.label}</span>
        </button>
      )}
      {items.length > 0 && (
        <button
          ref={btnRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
          aria-expanded={open}
          aria-haspopup="menu"
          title="Mais ações"
          className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
        >
          <MoreVertical className="w-3.5 h-3.5" />
        </button>
      )}
      {open &&
        isTabActive &&
        items.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: pos.top, left: pos.left, width: 184 }}
            className="fixed z-[9999] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs"
          >
            {items.map((item, idx) => (
              <button
                key={idx}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`w-full px-3 py-1.5 text-left font-semibold flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-40 ${variantCls(
                  item.variant
                )}`}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}

export interface DataTableColumn<T> {
  key: string;
  label: string;
  type?: ExcelColumnType;
  align?: 'left' | 'center' | 'right';
  getter?: (row: T) => ExcelPrimitive;
  render: (row: T, index: number) => React.ReactNode;
  thClassName?: string;
  tdClassName?: string;
  filterable?: boolean;
  exportable?: boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T, index: number) => string;
  defaultPageSize?: number | 'all';
  paginate?: boolean;
  exportFilename?: string;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
  maxHeightClassName?: string;
  className?: string;
  rowClassName?: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  toolbarLeft?: React.ReactNode;
  toolbarRight?: React.ReactNode;
  externalGrid?: ExcelGridResult<T>;
}

const PAGE_SIZE_OPTIONS: Array<number | 'all'> = [10, 25, 50, 100, 'all'];

export function DataTableFooter({
  grid,
  exportFilename,
  exportColumns,
}: {
  grid: ExcelGridResult<any>;
  exportFilename?: string;
  exportColumns?: Array<{ label: string; colKey: string }>;
}) {
  const total = grid.filteredCount;
  const pageSizeNum = grid.pageSize === 'all' ? total : grid.pageSize;
  const start = total === 0 ? 0 : (grid.page - 1) * pageSizeNum + 1;
  const end = total === 0 ? 0 : Math.min(total, grid.page * pageSizeNum);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-[11px] text-slate-600 dark:text-slate-400">
      <div className="flex items-center gap-2">
        <span className="tabular-nums font-medium">
          Mostrando <strong className="text-slate-900 dark:text-slate-100">{start}–{end}</strong> de{' '}
          <strong className="text-slate-900 dark:text-slate-100">{total}</strong>
          {grid.filteredCount !== grid.totalCount && (
            <span className="text-slate-400"> (de {grid.totalCount})</span>
          )}
        </span>

        {exportFilename && exportColumns && exportColumns.length > 0 && (
          <button
            type="button"
            onClick={() => grid.exportCsv(exportFilename, exportColumns)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer transition-colors"
            title="Exportar linhas atuais para CSV"
          >
            <Download className="w-3 h-3" />
            <span>CSV</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5">
          <span>Por página:</span>
          <select
            value={String(grid.pageSize)}
            onChange={(e) => {
              const val = e.target.value;
              grid.setPageSize(val === 'all' ? 'all' : Number(val));
            }}
            className="px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold cursor-pointer"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={String(opt)} value={String(opt)}>
                {opt === 'all' ? 'Todos' : opt}
              </option>
            ))}
          </select>
        </label>

        {grid.pageSize !== 'all' && grid.totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={grid.page <= 1}
              onClick={() => grid.setPage(grid.page - 1)}
              aria-label="Página anterior"
              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-bold tabular-nums text-slate-700 dark:text-slate-200">
              {grid.page} / {grid.totalPages}
            </span>
            <button
              type="button"
              disabled={grid.page >= grid.totalPages}
              onClick={() => grid.setPage(grid.page + 1)}
              aria-label="Próxima página"
              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function TableEmptyRow({
  colSpan,
  hasActiveFilters,
  onClearFilters,
  emptyMessage = 'Nenhum registro encontrado.',
  emptyAction,
}: {
  colSpan: number;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-col items-center justify-center gap-2">
          <FilterX className="w-6 h-6 text-slate-300 dark:text-slate-600" />
          <p className="font-medium">
            {hasActiveFilters ? 'Nenhum registro corresponde aos filtros aplicados.' : emptyMessage}
          </p>
          {hasActiveFilters && onClearFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer transition-colors"
            >
              Limpar filtros
            </button>
          ) : (
            emptyAction
          )}
        </div>
      </td>
    </tr>
  );
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  defaultPageSize = 25,
  paginate = true,
  exportFilename,
  emptyMessage = 'Nenhum registro encontrado.',
  emptyAction,
  maxHeightClassName = '',
  className = '',
  rowClassName,
  onRowClick,
  toolbarLeft,
  toolbarRight,
  externalGrid,
}: DataTableProps<T>) {
  const columnMap = useMemo(() => {
    const map: Record<string, ExcelColumnInput<T>> = {};
    for (const col of columns) {
      if (col.getter) {
        map[col.key] = { getter: col.getter, type: col.type };
      }
    }
    return map;
  }, [columns]);

  const internalGrid = useExcelGrid(rows, columnMap, {
    defaultPageSize: paginate ? defaultPageSize : 'all',
  });
  const grid = externalGrid ?? internalGrid;

  const displayRows = paginate ? grid.pagedRows : grid.processedRows;

  const exportCols = useMemo(
    () =>
      columns
        .filter((c) => c.getter && c.exportable !== false)
        .map((c) => ({ label: c.label, colKey: c.key })),
    [columns]
  );

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm ${className}`}
    >
      {(toolbarLeft || toolbarRight || grid.hasActiveFilters) && (
        <div className="p-2.5 space-y-2 border-b border-slate-100 dark:border-slate-800">
          {(toolbarLeft || toolbarRight) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>{toolbarLeft}</div>
              <div>{toolbarRight}</div>
            </div>
          )}
          <ExcelFilterBadgeBar grid={grid} />
        </div>
      )}

      <div className={`overflow-x-auto ${maxHeightClassName}`}>
        <table className="w-full text-left text-xs border-collapse">
          <thead className={TABLE_THEAD_CLASS}>
            <tr>
              {columns.map((col) => {
                const canFilter = col.filterable !== false && Boolean(col.getter);
                if (canFilter) {
                  return (
                    <React.Fragment key={col.key}>
                      <ExcelTh
                        label={col.label}
                        colKey={col.key}
                        grid={grid}
                        align={col.align}
                        className={col.thClassName}
                      />
                    </React.Fragment>
                  );
                }
                const alignCls =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                    ? 'text-center'
                    : 'text-left';
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`${TABLE_TH_CLASS} ${alignCls} ${col.thClassName || ''}`}
                  >
                    {col.label}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-200">
            {displayRows.length === 0 ? (
              <TableEmptyRow
                colSpan={columns.length}
                hasActiveFilters={grid.hasActiveFilters}
                onClearFilters={grid.clearAllFilters}
                emptyMessage={emptyMessage}
                emptyAction={emptyAction}
              />
            ) : (
              displayRows.map((row, idx) => (
                <tr
                  key={rowKey(row, idx)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`${TABLE_TR_CLASS} ${onRowClick ? 'cursor-pointer' : ''} ${
                    rowClassName ? rowClassName(row, idx) : ''
                  }`}
                >
                  {columns.map((col) => {
                    const alignCls =
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left';
                    const tabularCls =
                      col.type === 'number' || col.type === 'currency' || col.type === 'date'
                        ? 'tabular-nums'
                        : '';
                    return (
                      <td
                        key={col.key}
                        className={`${TABLE_TD_CLASS} ${alignCls} ${tabularCls} ${
                          col.tdClassName || ''
                        }`}
                      >
                        {col.render(row, idx)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(paginate || exportFilename) && (
        <DataTableFooter
          grid={grid}
          exportFilename={exportFilename}
          exportColumns={exportCols}
        />
      )}
    </div>
  );
}
