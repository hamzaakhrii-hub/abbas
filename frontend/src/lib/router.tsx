import { createContext, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';

interface Loc { path: string; search: URLSearchParams; hash: string }
const read = (): Loc => ({ path: window.location.pathname, search: new URLSearchParams(window.location.search), hash: window.location.hash });

const RouterCtx = createContext<Loc>(read());

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === window.location.pathname + window.location.search + window.location.hash) return;
  window.history[opts.replace ? 'replaceState' : 'pushState']({}, '', to);
  window.dispatchEvent(new Event('aps:navigate'));
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState(read);
  useEffect(() => {
    const on = () => {
      const next = read();
      setLoc((prev) => {
        if (prev.path !== next.path) {
          if (next.hash) setTimeout(() => document.getElementById(next.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 60);
          else window.scrollTo({ top: 0 });
        } else if (next.hash) document.getElementById(next.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
        return next;
      });
    };
    window.addEventListener('popstate', on);
    window.addEventListener('aps:navigate', on);
    return () => { window.removeEventListener('popstate', on); window.removeEventListener('aps:navigate', on); };
  }, []);
  return <RouterCtx.Provider value={loc}>{children}</RouterCtx.Provider>;
}

export const useLocation = () => useContext(RouterCtx);

/** Matches "/admin/students/:id" style patterns. Returns params or null. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function Link({ to, children, onClick, ...rest }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      href={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || rest.target === '_blank') return;
        if (/^(https?:|mailto:|tel:)/.test(to)) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
