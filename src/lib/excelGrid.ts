import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type ExcelPrimitive = string | number | boolean | null | undefined;
export type ExcelColumnType = 'text' | 'number' | 'currency' | 'date' | 'boolean';

export interface ExcelColumnDef<T = any> {
  getter: (row: T) => ExcelPrimitive;
  type?: ExcelColumnType;
}

export type ExcelColumnInput<T = any> =
  | ((row: T) => ExcelPrimitive)
  | ExcelColumnDef<T>;

export interface ExcelSort {
  colKey: string;
  dir: 'asc' | 'desc';
}

export interface UseExcelGridOptions {
  columnTypes?: Record<string, ExcelColumnType>;
  defaultPageSize?: number | 'all';
}

export interface ExcelGridResult<T> {
  processedRows: T[];
  pagedRows: T[];
  totalCount: number;
  filteredCount: number;
  filters: Record<string, string[]>;
  sort: ExcelSort | null;
  page: number;
  pageSize: number | 'all';
  totalPages: number;
  setPage: (page: number) => void;
  setPageSize: (size: number | 'all') => void;
  setColumnFilter: (colKey: string, selected: string[] | null) => void;
  setSort: (colKey: string, dir: 'asc' | 'desc' | null) => void;
  toggleSort: (colKey: string) => void;
  getDistinctValues: (colKey: string) => Array<{ value: string; count: number }>;
  getColumnType: (colKey: string) => ExcelColumnType;
  isColumnFiltered: (colKey: string) => boolean;
  clearAllFilters: () => void;
  hasActiveFilters: boolean;
  exportCsv: (filename: string, columns: Array<{ label: string; colKey: string }>) => void;
}

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const numberFmt = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 4,
});

function parseDateMs(val: ExcelPrimitive): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const s = String(val).trim();
  if (!s) return null;

  // DD/MM/YYYY or DD/MM/YYYY HH:mm(:ss)
  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (brMatch) {
    const [, dd, mm, yyyy, hh = '0', min = '0', ss = '0'] = brMatch;
    return new Date(
      Number(yyyy),
      Number(mm) - 1,
      Number(dd),
      Number(hh),
      Number(min),
      Number(ss)
    ).getTime();
  }

  // YYYY-MM-DD (pure date -> local midnight to avoid TZ shift)
  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const [, yyyy, mm, dd] = isoDateOnly;
    return new Date(Number(yyyy), Number(mm) - 1, Number(dd)).getTime();
  }

  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseNumeric(val: ExcelPrimitive): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  const cleaned = String(val)
    .replace(/[R$\s]/g, '')
    .replace(/\.(?=\d{3}(?:,|$))/g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function formatExcelValue(val: ExcelPrimitive, type: ExcelColumnType = 'text'): string {
  if (val === null || val === undefined || val === '') return '(Vazio)';
  if (typeof val === 'boolean' || type === 'boolean') {
    if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
    const s = String(val).trim().toLowerCase();
    if (s === 'true' || s === 'sim' || s === '1') return 'Sim';
    if (s === 'false' || s === 'não' || s === 'nao' || s === '0') return 'Não';
    return String(val);
  }
  if (type === 'currency') {
    const num = parseNumeric(val);
    return num !== null ? currencyFmt.format(num) : String(val);
  }
  if (type === 'number') {
    const num = parseNumeric(val);
    return num !== null ? numberFmt.format(num) : String(val);
  }
  if (type === 'date') {
    const s = String(val).trim();
    const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoDateOnly) {
      return `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
    }
    const isoDateTime = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (isoDateTime) {
      return `${isoDateTime[3]}/${isoDateTime[2]}/${isoDateTime[1]} ${isoDateTime[4]}:${isoDateTime[5]}`;
    }
    return s;
  }
  return String(val);
}

function compareValues(
  a: ExcelPrimitive,
  b: ExcelPrimitive,
  type: ExcelColumnType = 'text'
): number {
  const emptyA = a === null || a === undefined || a === '';
  const emptyB = b === null || b === undefined || b === '';
  if (emptyA && emptyB) return 0;
  if (emptyA) return 1;
  if (emptyB) return -1;

  if (type === 'date') {
    const da = parseDateMs(a);
    const db = parseDateMs(b);
    if (da !== null && db !== null) return da - db;
    if (da !== null) return -1;
    if (db !== null) return 1;
  }

  if (type === 'number' || type === 'currency' || (typeof a === 'number' && typeof b === 'number')) {
    const na = parseNumeric(a);
    const nb = parseNumeric(b);
    if (na !== null && nb !== null) return na - nb;
    if (na !== null) return -1;
    if (nb !== null) return 1;
  }

  if (type === 'boolean' || (typeof a === 'boolean' && typeof b === 'boolean')) {
    const ba = formatExcelValue(a, 'boolean') === 'Sim' ? 1 : 0;
    const bb = formatExcelValue(b, 'boolean') === 'Sim' ? 1 : 0;
    return ba - bb;
  }

  return String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function resolveCol<T>(entry: ExcelColumnInput<T> | undefined, explicitType?: ExcelColumnType) {
  if (!entry) return null;
  if (typeof entry === 'function') {
    return { getter: entry, type: explicitType };
  }
  return { getter: entry.getter, type: entry.type ?? explicitType };
}

export function useExcelGrid<T = any>(
  rows: T[],
  columns: Record<string, ExcelColumnInput<T>>,
  options?: UseExcelGridOptions
): ExcelGridResult<T> {
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [sort, setSortState] = useState<ExcelSort | null>(null);
  const [page, setPageState] = useState<number>(1);
  const [pageSize, setPageSizeState] = useState<number | 'all'>(options?.defaultPageSize ?? 'all');

  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const getCol = useCallback((colKey: string) => {
    return resolveCol(columnsRef.current[colKey], optionsRef.current?.columnTypes?.[colKey]);
  }, []);

  const getColumnType = useCallback(
    (colKey: string): ExcelColumnType => {
      const col = getCol(colKey);
      if (col?.type) return col.type;
      if (!col) return 'text';
      for (const row of rows) {
        const val = col.getter(row);
        if (val !== null && val !== undefined && val !== '') {
          if (typeof val === 'number') return 'number';
          if (typeof val === 'boolean') return 'boolean';
          return 'text';
        }
      }
      return 'text';
    },
    [getCol, rows]
  );

  const setColumnFilter = useCallback((colKey: string, selected: string[] | null) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (!selected) {
        delete next[colKey];
      } else {
        next[colKey] = selected;
      }
      return next;
    });
    setPageState(1);
  }, []);

  const setSort = useCallback((colKey: string, dir: 'asc' | 'desc' | null) => {
    if (!dir) {
      setSortState((prev) => (prev?.colKey === colKey ? null : prev));
    } else {
      setSortState({ colKey, dir });
    }
    setPageState(1);
  }, []);

  const toggleSort = useCallback((colKey: string) => {
    setSortState((prev) => {
      if (prev?.colKey !== colKey) return { colKey, dir: 'asc' };
      if (prev.dir === 'asc') return { colKey, dir: 'desc' };
      return null;
    });
    setPageState(1);
  }, []);

  const clearAllFilters = useCallback(() => {
    setFilters({});
    setSortState(null);
    setPageState(1);
  }, []);

  const getDistinctValues = useCallback(
    (colKey: string) => {
      const col = getCol(colKey);
      if (!col) return [];
      const colType = getColumnType(colKey);

      // Cascading filter: apply all OTHER active column filters
      const otherFilters = Object.entries(filters).filter(
        ([k, vals]) => k !== colKey && Array.isArray(vals)
      );

      const scopedRows =
        otherFilters.length === 0
          ? rows
          : rows.filter((row) =>
              otherFilters.every(([otherKey, allowed]) => {
                const otherCol = getCol(otherKey);
                if (!otherCol) return true;
                const otherType = getColumnType(otherKey);
                const formatted = formatExcelValue(otherCol.getter(row), otherType);
                return Array.isArray(allowed) ? allowed.includes(formatted) : true;
              })
            );

      const counts = new Map<string, { raw: ExcelPrimitive; count: number }>();
      for (const row of scopedRows) {
        const raw = col.getter(row);
        const label = formatExcelValue(raw, colType);
        const existing = counts.get(label);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(label, { raw, count: 1 });
        }
      }

      // Keep any currently checked values for this column even if other filters hid them
      const activeSelected = filters[colKey];
      if (Array.isArray(activeSelected)) {
        for (const val of activeSelected) {
          if (!counts.has(val)) {
            counts.set(val, { raw: val === '(Vazio)' ? '' : val, count: 0 });
          }
        }
      }

      return Array.from(counts.entries())
        .map(([value, meta]) => ({ value, count: meta.count, raw: meta.raw }))
        .sort((a, b) => compareValues(a.raw, b.raw, colType))
        .map(({ value, count }) => ({ value, count }));
    },
    [filters, getCol, getColumnType, rows]
  );

  const processedRows = useMemo<T[]>(() => {
    const activeEntries = Object.entries(filters).filter(([, vals]) => Array.isArray(vals));
    let result: T[] =
      activeEntries.length === 0
        ? rows
        : rows.filter((row) =>
            activeEntries.every(([colKey, allowed]) => {
              const col = getCol(colKey);
              if (!col) return true;
              const colType = getColumnType(colKey);
              const formatted = formatExcelValue(col.getter(row), colType);
              return Array.isArray(allowed) ? allowed.includes(formatted) : true;
            })
          );

    if (sort) {
      const col = getCol(sort.colKey);
      if (col) {
        const colType = getColumnType(sort.colKey);
        const factor = sort.dir === 'asc' ? 1 : -1;
        result = [...result].sort(
          (ra, rb) => compareValues(col.getter(ra), col.getter(rb), colType) * factor
        );
      }
    }

    return result;
  }, [rows, filters, sort, getCol, getColumnType]);

  const totalPages = useMemo(() => {
    if (pageSize === 'all') return 1;
    return Math.max(1, Math.ceil(processedRows.length / pageSize));
  }, [processedRows.length, pageSize]);

  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page !== safePage) setPageState(safePage);
  }, [page, safePage]);

  const pagedRows = useMemo<T[]>(() => {
    if (pageSize === 'all') return processedRows;
    const start = (safePage - 1) * pageSize;
    return processedRows.slice(start, start + pageSize);
  }, [processedRows, pageSize, safePage]);

  const setPage = useCallback((nextPage: number) => {
    setPageState(Math.max(1, nextPage));
  }, []);

  const setPageSize = useCallback((nextSize: number | 'all') => {
    setPageSizeState(nextSize);
    setPageState(1);
  }, []);

  const isColumnFiltered = useCallback(
    (colKey: string) => Array.isArray(filters[colKey]),
    [filters]
  );

  const hasActiveFilters = Object.keys(filters).length > 0 || sort !== null;

  const exportCsv = useCallback(
    (filename: string, exportCols: Array<{ label: string; colKey: string }>) => {
      if (typeof window === 'undefined') return;
      const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
      const header = exportCols.map((c) => escapeCell(c.label)).join(';');
      const lines = processedRows.map((row) =>
        exportCols
          .map(({ colKey }) => {
            const col = getCol(colKey);
            if (!col) return '""';
            const colType = getColumnType(colKey);
            const raw = col.getter(row);
            if (raw === null || raw === undefined || raw === '') return '""';
            return escapeCell(formatExcelValue(raw, colType));
          })
          .join(';')
      );
      const csv = '\uFEFF' + [header, ...lines].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    [processedRows, getCol, getColumnType]
  );

  return {
    processedRows,
    pagedRows,
    totalCount: rows.length,
    filteredCount: processedRows.length,
    filters,
    sort,
    page: safePage,
    pageSize,
    totalPages,
    setPage,
    setPageSize,
    setColumnFilter,
    setSort,
    toggleSort,
    getDistinctValues,
    getColumnType,
    isColumnFiltered,
    clearAllFilters,
    hasActiveFilters,
    exportCsv,
  };
}
