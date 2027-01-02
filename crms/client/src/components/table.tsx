import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from 'lucide-react';
import { qs } from '../lib/api';
import { useDebounced, useFetch } from '../lib/hooks';
import { Empty, ErrorState, Skeleton } from './ui';

export interface Column<T = any> { key: string; label: string; sortable?: boolean; render?: (row: T) => ReactNode }
export interface Filter { name: string; label: string; options: (string | { value: string; label: string })[] }

interface Props<T> {
  endpoint: string;
  columns?: Column<T>[];
  /** Render rows as a card grid instead of a table. */
  card?: (row: T, reload: () => void) => ReactNode;
  filters?: Filter[];
  actions?: (row: T, reload: () => void) => ReactNode;
  bulk?: (ids: string[], done: () => void) => ReactNode;
  onRowClick?: (row: T) => void;
  emptyText: string;
  searchLabel: string;
  sortOptions?: { value: string; label: string }[];
  version?: number;
  limit?: number;
}

export function ResourceTable<T extends { _id: string }>({ endpoint, columns = [], card, filters = [], actions, bulk, onRowClick, emptyText, searchLabel, sortOptions, version = 0, limit = 10 }: Props<T>) {
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ sort: string; order: 'asc' | 'desc' }>({ sort: '', order: 'desc' });
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(filters.map((f) => [f.name, params.get(f.name) ?? ''])));
  const [selected, setSelected] = useState<string[]>([]);
  const debounced = useDebounced(q);
  const fixed = Object.fromEntries([...params].filter(([k]) => !filters.some((f) => f.name === k)));
  const url = endpoint + qs({ ...fixed, ...values, q: debounced, page, limit, ...(sort.sort && sort) });
  const { data, error, loading, reload } = useFetch<{ items: T[]; total: number; pages: number }>(url);

  useEffect(() => { if (version) reload(); }, [version, reload]);
  useEffect(() => setSelected([]), [url]);
  // Deleting the last row of a page must not strand the viewer on an empty one.
  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [data, page]);

  const items = data?.items ?? [];
  const toggleSort = (key: string) => { setPage(1); setSort((s) => ({ sort: key, order: s.sort === key && s.order === 'asc' ? 'desc' : 'asc' })); };
  const select = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const sortIcon = (key: string) => (sort.sort !== key ? <ChevronsUpDown size={13} /> : sort.order === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />);
  const cell = (c: Column<T>, row: T) => (c.render ? c.render(row) : String((row as any)[c.key] ?? '—'));
  const checkbox = (id: string) => <input type="checkbox" className="size-4 accent-brand" aria-label="Select row" checked={selected.includes(id)} onClick={(e) => e.stopPropagation()} onChange={() => select(id)} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <div className="relative min-w-0 flex-1 sm:min-w-56">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="field !pl-9" placeholder={searchLabel} aria-label={searchLabel} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        {filters.map((f) => (
          <select key={f.name} className="field sm:!w-auto" aria-label={f.label} value={values[f.name]} onChange={(e) => { setValues((v) => ({ ...v, [f.name]: e.target.value })); setPage(1); }}>
            <option value="">{f.label}: All</option>
            {f.options.map((o) => { const v = typeof o === 'string' ? o : o.value; return <option key={v} value={v}>{typeof o === 'string' ? o.charAt(0).toUpperCase() + o.slice(1) : o.label}</option>; })}
          </select>
        ))}
        {(sortOptions ?? columns.filter((c) => c.sortable).map((c) => ({ value: c.key, label: c.label }))).length > 0 && (
          <select className={`field sm:!w-auto ${sortOptions ? '' : 'md:!hidden'}`} aria-label="Sort by" value={sort.sort ? `${sort.sort}:${sort.order}` : ''}
            onChange={(e) => { const [s, o] = e.target.value.split(':'); setSort({ sort: s, order: (o as 'asc') ?? 'desc' }); setPage(1); }}>
            <option value="">Sort: Newest</option>
            {(sortOptions ?? columns.filter((c) => c.sortable).map((c) => ({ value: c.key, label: c.label }))).flatMap((o) => [
              <option key={`${o.value}a`} value={`${o.value}:asc`}>{o.label} ↑</option>, <option key={`${o.value}d`} value={`${o.value}:desc`}>{o.label} ↓</option>,
            ])}
          </select>
        )}
      </div>

      {bulk && selected.length > 0 && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="glass flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
          <strong>{selected.length} selected</strong>{bulk(selected, () => { setSelected([]); reload(); })}
        </motion.div>
      )}

      {error ? <ErrorState message={error} retry={reload} />
        : loading && !data ? <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        : !items.length ? <div className="glass"><Empty text={emptyText} /></div>
        : card ? (
          <div className={`grid gap-4 md:grid-cols-2 xl:grid-cols-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {items.map((row, i) => <motion.div key={row._id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>{card(row, reload)}</motion.div>)}
          </div>
        ) : (
          <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <div className="glass hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted">
                  <tr className="border-b border-line">
                    {bulk && <th className="w-10 px-4 py-3"><input type="checkbox" className="size-4 accent-brand" aria-label="Select all on this page"
                      checked={selected.length === items.length} onChange={(e) => setSelected(e.target.checked ? items.map((r) => r._id) : [])} /></th>}
                    {columns.map((c) => (
                      <th key={c.key} className="px-4 py-3 font-semibold">
                        {c.sortable ? <button className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-white" onClick={() => toggleSort(c.key)}>{c.label}{sortIcon(c.key)}</button> : c.label}
                      </th>
                    ))}
                    {actions && <th className="px-4 py-3 text-right font-semibold">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr key={row._id} onClick={onRowClick && (() => onRowClick(row))} className={`border-b border-line/60 last:border-0 hover:bg-white/[0.04] ${onRowClick ? 'cursor-pointer' : ''}`}>
                      {bulk && <td className="px-4 py-3">{checkbox(row._id)}</td>}
                      {columns.map((c) => <td key={c.key} className="px-4 py-3">{cell(c, row)}</td>)}
                      {actions && <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><div className="flex justify-end gap-1.5">{actions(row, reload)}</div></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-3 md:hidden">
              {items.map((row) => (
                <div key={row._id} className="glass p-4" onClick={onRowClick && (() => onRowClick(row))}>
                  {bulk && <div className="mb-2">{checkbox(row._id)}</div>}
                  <dl className="space-y-1.5 text-sm">
                    {columns.map((c) => <div key={c.key} className="flex justify-between gap-4"><dt className="text-muted">{c.label}</dt><dd className="min-w-0 break-words text-right">{cell(c, row)}</dd></div>)}
                  </dl>
                  {actions && <div className="mt-3 flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>{actions(row, reload)}</div>}
                  {onRowClick && <button className="btn btn-ghost btn-sm mt-3 w-full">Open</button>}
                </div>
              ))}
            </div>
          </div>
        )}

      {data && data.total > 0 && (
        <div className="flex items-center justify-between gap-3 text-sm text-muted">
          <span>{data.total} result{data.total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
            <span>Page {page} of {data.pages}</span>
            <button className="btn btn-ghost btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
