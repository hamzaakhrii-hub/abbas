export const money = (n: number | null | undefined) => `Rs ${Math.round(Number(n ?? 0)).toLocaleString('en-PK')}`;
export const pct = (n: number | null | undefined, digits = 1) => (n == null ? '—' : `${Number(n).toFixed(digits).replace(/\.0+$/, '')}%`);

function parse(d: string) { return new Date(d.length === 10 ? d + 'T00:00:00' : d.replace(' ', 'T') + (d.includes('Z') || d.length === 10 ? '' : 'Z')); }

export const fmtDate = (d?: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  d ? parse(d).toLocaleDateString('en-GB', opts) : '—';
export const fmtDateTime = (d?: string | null) => d ? parse(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export function timeAgo(d: string) {
  const s = (Date.now() - parse(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(d);
}

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const initials = (name: string) => name.replace(/^(Mr|Ms|Mrs|Dr)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
