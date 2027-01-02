export const date = (v?: string | Date) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (v?: string | Date) => (v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
export const lpa = (v?: number) => (v === undefined ? '—' : `₹${v} LPA`);
export const title = (s = '') => (s === 'hr' ? 'HR' : s.charAt(0).toUpperCase() + s.slice(1));
export const ago = (v: string) => {
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return s < 7 * 86400 ? `${Math.floor(s / 86400)}d ago` : date(v);
};
/** Value for <input type="datetime-local"> in the viewer's own time zone. */
export const localInput = (v?: string) => {
  if (!v) return '';
  const d = new Date(v);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
