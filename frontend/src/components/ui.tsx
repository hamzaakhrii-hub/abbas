import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { LuCircleAlert, LuCircleCheck, LuInfo, LuLoaderCircle, LuX, LuInbox, LuTriangleAlert } from 'react-icons/lu';
import type { IconType } from 'react-icons';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------------- Button ----------------
type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'white';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand hover:bg-brand-dark text-white hover:brightness-105',
  secondary: 'bg-ice text-brand hover:bg-sky-100',
  outline: 'border border-slate-200 bg-white text-navy hover:border-sky hover:text-brand',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-navy',
  danger: 'bg-danger text-white hover:bg-red-600',
  success: 'bg-success text-white hover:bg-green-600',
  white: 'bg-white text-brand shadow-lg hover:bg-ice',
};
const SIZES = { sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg', md: 'h-10 px-4 text-sm gap-2 rounded-xl', lg: 'h-12 px-6 text-base gap-2 rounded-xl' };

export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, children, className, disabled, ...rest }:
  { variant?: Variant; size?: keyof typeof SIZES; loading?: boolean; icon?: IconType } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx('inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-60', VARIANTS[variant], SIZES[size], className)}
    >
      {loading ? <LuLoaderCircle className="animate-spin" /> : Icon ? <Icon className="text-[1.1em]" /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className, ...rest }: { icon: IconType; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button aria-label={label} title={label} {...rest} className={cx('inline-flex size-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-sky-50 hover:text-brand active:scale-95 disabled:opacity-40', className)}>
      <Icon className="text-lg" />
    </button>
  );
}

// ---------------- Form fields ----------------
interface FieldProps { label?: string; error?: string; hint?: string; required?: boolean; className?: string }

function FieldShell({ id, label, error, hint, required, className, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="label">{label}{required && <span className="text-danger"> *</span>}</label>}
      {children}
      {error ? <p id={`${id}-err`} role="alert" className="mt-1.5 text-xs font-medium text-danger">{error}</p> : hint ? <p className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Input({ label, error, hint, required, className, ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <FieldShell id={id} {...{ label, error, hint, required, className }}>
      <input id={id} required={required} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...rest} className={cx('input', error && 'input-error')} />
    </FieldShell>
  );
}

export function Select({ label, error, hint, required, className, children, ...rest }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <FieldShell id={id} {...{ label, error, hint, required, className }}>
      <select id={id} required={required} aria-invalid={!!error} {...rest} className={cx('input select-input', error && 'input-error')}>
        {children}
      </select>
    </FieldShell>
  );
}

export function Textarea({ label, error, hint, required, className, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <FieldShell id={id} {...{ label, error, hint, required, className }}>
      <textarea id={id} required={required} aria-invalid={!!error} rows={4} {...rest} className={cx('input resize-y', error && 'input-error')} />
    </FieldShell>
  );
}

export function Checkbox({ label, checked, onChange, hint }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl p-1 select-none">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 border-slate-300 transition peer-checked:border-brand peer-checked:bg-brand peer-focus-visible:ring-4 peer-focus-visible:ring-sky/30">
        <svg viewBox="0 0 16 16" className={cx('size-3.5 text-white transition', checked ? 'scale-100' : 'scale-0')}><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span className="text-sm"><span className="font-medium text-navy">{label}</span>{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
    </label>
  );
}

// ---------------- Badges, cards, misc ----------------
const TONES = {
  sky: 'bg-ice text-brand ring-sky-200', green: 'bg-green-50 text-green-700 ring-green-200', amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200', slate: 'bg-slate-100 text-slate-600 ring-slate-200', violet: 'bg-violet-50 text-violet-700 ring-violet-200', navy: 'bg-navy text-white ring-navy',
};
export type Tone = keyof typeof TONES;
export function Badge({ tone = 'sky', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset', TONES[tone], className)}>{children}</span>;
}

const STATUS_TONE: Record<string, Tone> = {
  present: 'green', absent: 'red', late: 'amber', leave: 'slate', paid: 'green', partial: 'amber', unpaid: 'sky', overdue: 'red',
  pending: 'amber', under_review: 'violet', approved: 'green', rejected: 'red', enrolled: 'sky', published: 'green', marking: 'amber', scheduled: 'slate',
  graded: 'green', submitted: 'sky', ok: 'green', error: 'red', never: 'slate', running: 'amber', active: 'green', inactive: 'slate',
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? 'slate'}>{status.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}</Badge>;
}

export function Card({ children, className, title, action, icon: Icon, padded = true }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; icon?: IconType; padded?: boolean }) {
  return (
    <section className={cx('card', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-navy">{Icon && <Icon className="text-brand" />}{title}</h3>
          {action}
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, icon: Icon, tone = 'sky', hint }: { label: string; value: ReactNode; icon: IconType; tone?: 'sky' | 'green' | 'amber' | 'red' | 'violet' | 'navy'; hint?: ReactNode; delay?: number }) {
  const c = { sky: 'text-brand bg-ice', green: 'text-green-700 bg-green-50', amber: 'text-amber-700 bg-amber-50', red: 'text-red-600 bg-red-50', violet: 'text-violet-700 bg-violet-50', navy: 'text-slate-700 bg-slate-100' }[tone];
  return (
    <div className="card stat-card relative overflow-hidden p-4 sm:p-5">
      <div className="flex flex-col-reverse items-start gap-2.5 sm:flex-row sm:justify-between sm:gap-3">
        <div className="min-w-0 w-full">
          <p className="truncate text-xs text-slate-500 sm:text-sm">{label}</p>
          <p className="mt-0.5 truncate font-display text-xl font-semibold text-navy sm:mt-1 sm:text-2xl">{value}</p>
          {hint && <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 sm:text-xs">{hint}</p>}
        </div>
        <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl text-lg sm:size-10', c)}><Icon /></span>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div>
        <h1 className="page-title font-display text-[1.35rem] font-bold text-navy sm:text-[1.7rem]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Branded full-page / section loader. */
export function Loader({ label = 'Loading…', full = false }: { label?: string; full?: boolean }) {
  return (
    <div role="status" className={cx('flex flex-col items-center justify-center gap-3 text-sm text-slate-500', full ? 'min-h-[70vh]' : 'py-16')}>
      <div className="boot-ring loader-mini">
        <span className="boot-orbit"><i /></span>
        <div className="boot-logo"><img src="/images/logo.svg?v=2" alt="" width={30} height={30} /></div>
      </div>
      <span className="font-medium text-slate-500">{label}</span>
    </div>
  );
}

/** Thin bar at the top of the screen while any request takes longer than a moment. */
export function TopProgress() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let t: number | undefined;
    const on = (e: Event) => {
      const n = (e as CustomEvent<number>).detail;
      clearTimeout(t);
      if (n > 0) t = window.setTimeout(() => setShow(true), 180);
      else setShow(false);
    };
    window.addEventListener('aps:loading', on);
    return () => { window.removeEventListener('aps:loading', on); clearTimeout(t); };
  }, []);
  return show ? <div className="top-progress" role="progressbar" aria-label="Loading" /> : null;
}

export function Skeleton({ className }: { className?: string }) { return <div className={cx('skeleton', className)} />; }
export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return <div className="space-y-3" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={cx('h-12', i === 0 && 'h-8 w-1/3')} />)}</div>;
}
export function LoadingCards({ n = 4 }: { n?: number }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-28 rounded-[var(--radius-card)]" />)}</div>;
}

export function EmptyState({ icon: Icon = LuInbox, title, message, action }: { icon?: IconType; title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-ice text-2xl text-brand"><Icon /></span>
      <h4 className="mt-4 font-display font-semibold text-navy">{title}</h4>
      {message && <p className="mt-1 max-w-sm text-sm text-slate-500">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: { message: string } | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <LuCircleAlert className="mt-0.5 shrink-0 text-lg" />
      <div className="flex-1">{error.message}</div>
      {onRetry && <button onClick={onRetry} className="font-semibold underline">Retry</button>}
    </div>
  );
}

export function Alert({ tone = 'sky', children, icon: Icon = LuInfo }: { tone?: 'sky' | 'amber' | 'green' | 'red'; children: ReactNode; icon?: IconType }) {
  const c = { sky: 'border-sky-200 bg-ice text-brand-dark', amber: 'border-amber-200 bg-amber-50 text-amber-800', green: 'border-green-200 bg-green-50 text-green-800', red: 'border-red-200 bg-red-50 text-red-700' }[tone];
  return <div className={cx('flex items-start gap-3 rounded-2xl border p-4 text-sm', c)}><Icon className="mt-0.5 shrink-0 text-lg" /><div className="flex-1">{children}</div></div>;
}

export function Progress({ value, tone }: { value: number; tone?: 'auto' | 'sky' }) {
  const v = Math.max(0, Math.min(100, value));
  const color = tone === 'sky' ? 'bg-brand' : v >= 85 ? 'bg-success' : v >= 75 ? 'bg-sky' : v >= 60 ? 'bg-warning' : 'bg-danger';
  return <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className={cx('bar-x h-full rounded-full', color)} style={{ width: `${v}%` }} /></div>;
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const ini = name.replace(/^(Mr|Ms|Mrs|Dr)\.?\s+/i, '').replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
  const bg = ['bg-sky-100 text-sky-800', 'bg-teal-100 text-teal-800', 'bg-indigo-100 text-indigo-800', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-800'][hue];
  const s = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-16 text-xl' }[size];
  return <span className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', bg, s)}>{ini}</span>;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="no-print inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-[var(--shadow-soft)] ring-1 ring-sky-100">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('relative rounded-xl px-3.5 py-2 text-sm font-medium whitespace-nowrap transition', value === t.id ? 'bg-brand hover:bg-brand-dark text-white shadow' : 'text-slate-600 hover:bg-sky-50 hover:text-brand')}>
          {t.label}{t.count != null && <span className={cx('ml-1.5 rounded-full px-1.5 text-xs', value === t.id ? 'bg-white/25' : 'bg-slate-100')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------- Modal ----------------
export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the open/close effect on every parent render
  // (re-running it moved focus away from the field being typed in, which closed phone keyboards).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onClose = () => closeRef.current();
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    // On phones, don't pop the keyboard open by itself; the person taps the field they want.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    setTimeout(() => { if (!touch) ref.current?.querySelector<HTMLElement>('input:not([type=hidden]),select,textarea,button')?.focus(); else ref.current?.focus(); }, 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 pb-[var(--kb,0px)] sm:items-center sm:p-4 sm:pb-[max(1rem,var(--kb,0px))] print:static print:block print:p-0" role="dialog" aria-modal="true">
      <div className="no-print absolute inset-0 animate-fade-in bg-navy/40 backdrop-blur-sm" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className={cx('relative flex max-h-[calc(92dvh-var(--kb,0px))] w-full outline-none animate-scale-in flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl print:max-h-none print:max-w-none print:shadow-none', w)}>
        <header className="no-print flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="font-display text-lg font-semibold text-navy">{title}</h2>
          <IconButton icon={LuX} label="Close" onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 print:overflow-visible print:p-0">{children}</div>
        {footer && <footer className="no-print flex flex-wrap justify-end gap-2 border-t border-slate-100 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', tone = 'danger', onConfirm, onClose }:
  { open: boolean; title: string; message: ReactNode; confirmLabel?: string; tone?: 'danger' | 'primary'; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={<>
      <Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button variant={tone} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } finally { setBusy(false); } }}>{confirmLabel}</Button>
    </>}>
      <div className="flex gap-3 text-sm text-slate-600"><LuTriangleAlert className={cx('mt-0.5 shrink-0 text-xl', tone === 'danger' ? 'text-danger' : 'text-brand')} /><div>{message}</div></div>
    </Modal>
  );
}

// ---------------- Toasts ----------------
interface Toast { id: number; tone: 'success' | 'error' | 'info'; message: string }
const ToastCtx = createContext<(m: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, tone, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed right-4 bottom-4 z-[70] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.tone === 'success' ? LuCircleCheck : t.tone === 'error' ? LuCircleAlert : LuInfo;
          return (
            <div key={t.id} className={cx('pointer-events-auto flex animate-slide-in items-start gap-3 rounded-2xl border bg-white p-4 text-sm shadow-xl', t.tone === 'error' ? 'border-red-200' : 'border-sky-100')}>
              <Icon className={cx('mt-0.5 shrink-0 text-lg', t.tone === 'success' ? 'text-success' : t.tone === 'error' ? 'text-danger' : 'text-brand')} />
              <p className="flex-1 text-navy">{t.message}</p>
              <button aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} className="text-slate-400 hover:text-navy"><LuX /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

/** Wraps an async action with success/error toasts. */
export function useAction() {
  const toast = useToast();
  return async function run<T>(fn: () => Promise<T>, success?: string): Promise<T | undefined> {
    try {
      const r = await fn();
      if (success) toast(success, 'success');
      return r;
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong.', 'error');
      return undefined;
    }
  };
}

// ---------------- Table helpers ----------------
export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  // On phones each row turns into a small card; every cell is labelled with its column name.
  const ref = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    const labels = [...t.querySelectorAll('thead th')].map((th) => (th.textContent ?? '').trim());
    const tag = () => t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => {
      const l = (td as HTMLElement).hasAttribute('colspan') ? '' : labels[i] ?? '';
      if ((td as HTMLElement).dataset.label !== l) (td as HTMLElement).dataset.label = l;
    }));
    tag();
    const mo = new MutationObserver(tag);
    mo.observe(t.tBodies[0] ?? t, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return (
    <div className="table-wrap bg-white">
      <table ref={ref} className="tbl tbl-cards">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <EmptyState title="Nothing to show yet" message="Records will appear here once they are added." />}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input w-full sm:w-64" />;
}

/** Shows a generated username/password exactly once after account creation or reset. */
export function CredentialsModal({ creds, onClose }: { creds: { title: string; rows: { label: string; username: string; password: string }[] } | null; onClose: () => void }) {
  return (
    <Modal open={!!creds} onClose={onClose} title={creds?.title ?? ''} size="sm" footer={<Button onClick={onClose}>Done</Button>}>
      <Alert tone="amber">Share these sign-in details privately. The password is shown only once — ask the user to change it after first sign-in.</Alert>
      <div className="mt-4 space-y-3">
        {creds?.rows.map((r) => (
          <div key={r.label} className="rounded-2xl bg-mist p-4 font-mono text-sm">
            <p className="mb-1 font-sans text-xs font-semibold text-slate-500 uppercase">{r.label}</p>
            <p>Username: <strong>{r.username}</strong></p>
            <p>Password: <strong>{r.password}</strong></p>
          </div>
        ))}
      </div>
    </Modal>
  );
}
