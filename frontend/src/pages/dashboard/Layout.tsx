import { useEffect, useRef, useState, type ReactNode } from 'react';
import { InstallAppButton } from '../../components/installApp';
import type { IconType } from 'react-icons';
import { LuBell, LuCheckCheck, LuChevronDown, LuExternalLink, LuKeyRound, LuLogOut, LuMenu, LuPanelLeftClose, LuPanelLeftOpen, LuX, LuMegaphone, LuClipboardCheck, LuAward, LuWallet, LuNotebookPen, LuGraduationCap, LuInfo } from 'react-icons/lu';
import { Link, navigate, useLocation } from '../../lib/router';
import { useAuth, type User } from '../../lib/auth';
import { api, post } from '../../lib/api';
import { useLocalState } from '../../lib/hooks';
import { timeAgo } from '../../lib/format';
import { LogoMark } from '../../components/brand';
import { Avatar, cx } from '../../components/ui';

export interface NavItem { to: string; label: string; icon: IconType; section?: string }

const NOTE_ICON: Record<string, IconType> = { announcement: LuMegaphone, attendance: LuClipboardCheck, result: LuAward, fee: LuWallet, homework: LuNotebookPen, admission: LuGraduationCap, system: LuInfo };
const NOTE_TONE: Record<string, string> = { announcement: 'bg-ice text-brand', attendance: 'bg-amber-50 text-warning', result: 'bg-green-50 text-success', fee: 'bg-red-50 text-danger', homework: 'bg-violet-50 text-violet-600', admission: 'bg-sky-50 text-sky-600', system: 'bg-slate-100 text-slate-600' };

interface Note { id: number; type: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }

function NotificationCenter({ role }: { role: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ items: Note[]; unread: number }>({ items: [], unread: 0 });
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const ref = useRef<HTMLDivElement>(null);
  const load = () => api<{ items: Note[]; unread: number }>('/api/notifications').then(setData).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000); // light polling for new in-app notifications
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const markRead = async (n: Note) => {
    if (!n.read_at) {
      await post(`/api/notifications/${n.id}/read`).catch(() => {});
      setData((d) => ({ unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) }));
    }
  };
  const toggleRead = async (n: Note) => {
    if (n.read_at) {
      await post(`/api/notifications/${n.id}/unread`).catch(() => {});
      setData((d) => ({ unread: d.unread + 1, items: d.items.map((x) => (x.id === n.id ? { ...x, read_at: null } : x)) }));
    } else markRead(n);
  };
  const open1 = async (n: Note) => {
    await markRead(n);
    setOpen(false);
    if (n.link) {
      // Links are stored role-agnostic for students/parents; route to the right portal.
      const link = n.link.startsWith('/student/') && role === 'parent' ? n.link.replace('/student/', '/parent/') : n.link === '/notices' || n.link === '/calendar' || n.link === '/leave' ? `/${role}${n.link}` : n.link;
      navigate(link.startsWith(`/${role}`) ? link : `/${role}`);
    }
  };
  const items = data.items.filter((n) => filter === 'all' || !n.read_at);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`} aria-expanded={open}
        className="relative flex size-10 items-center justify-center rounded-xl text-xl text-slate-600 transition hover:bg-sky-50 hover:text-brand">
        <LuBell />
        {data.unread > 0 && <span className="absolute top-1.5 right-1.5 flex h-4.5 min-w-4.5 animate-scale-in items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-white">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-[68px] z-50 animate-slide-in sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-[400px]">
          <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h3 className="font-display font-semibold">Notifications</h3>
              <div className="flex items-center gap-1">
                {(['all', 'unread'] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={cx('rounded-lg px-2.5 py-1 text-xs font-medium', filter === f ? 'bg-ice text-brand' : 'text-slate-500 hover:bg-slate-50')}>{f === 'all' ? 'All' : `Unread (${data.unread})`}</button>)}
                <button onClick={async () => { await post('/api/notifications/read-all'); load(); }} title="Mark all as read" aria-label="Mark all as read" className="ml-1 rounded-lg p-1.5 text-slate-500 hover:bg-slate-50 hover:text-brand"><LuCheckCheck /></button>
              </div>
            </div>
            <ul className="max-h-[60vh] divide-y divide-slate-50 overflow-y-auto">
              {!items.length && <li className="px-4 py-10 text-center text-sm text-slate-500">You’re all caught up.</li>}
              {items.map((n, i) => {
                const Icon = NOTE_ICON[n.type] ?? LuInfo;
                return (
                  <li key={n.id} className={cx('group flex animate-slide-in gap-3 px-4 py-3 transition hover:bg-mist', !n.read_at && 'bg-sky-50/50')} style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                    <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', NOTE_TONE[n.type])}><Icon /></span>
                    <button onClick={() => open1(n)} className="min-w-0 flex-1 text-left">
                      <p className={cx('text-sm', n.read_at ? 'text-slate-600' : 'font-semibold text-navy')}>{n.title}</p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</p>}
                      <p className="mt-1 text-[11px] text-slate-400">{timeAgo(n.created_at)}</p>
                    </button>
                    <button onClick={() => toggleRead(n)} title={n.read_at ? 'Mark as unread' : 'Mark as read'} aria-label={n.read_at ? 'Mark as unread' : 'Mark as read'} className="mt-1 size-2.5 shrink-0 rounded-full ring-2 ring-offset-2 transition" style={{ background: n.read_at ? 'transparent' : '#0284C7', boxShadow: 'none' }} />
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileMenu({ user }: { user: User }) {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', on);
    return () => document.removeEventListener('mousedown', on);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 rounded-xl py-1 pr-2 pl-1 transition hover:bg-sky-50">
        <Avatar name={user.full_name} size="sm" />
        <span className="hidden text-left leading-tight md:block"><span className="block text-sm font-semibold text-navy">{user.full_name}</span><span className="block text-xs text-slate-500 capitalize">{user.role}</span></span>
        <LuChevronDown className={cx('hidden text-slate-400 transition md:block', open && 'rotate-180')} />
      </button>
      <div role="menu" className={cx('absolute top-12 right-0 z-50 w-56 origin-top-right rounded-2xl border border-sky-100 bg-white p-2 shadow-xl transition duration-200', open ? 'visible scale-100 opacity-100' : 'invisible scale-95 opacity-0')}>
        <div className="border-b border-slate-100 px-3 pt-1 pb-3"><p className="truncate text-sm font-semibold">{user.full_name}</p><p className="truncate text-xs text-slate-500">@{user.username}</p></div>
        <Link to={`/${user.role}/profile`} onClick={() => setOpen(false)} role="menuitem" className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-sky-50"><LuKeyRound /> Profile & password</Link>
        <Link to="/" role="menuitem" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-sky-50"><LuExternalLink /> School website</Link>
        <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-danger hover:bg-red-50"><LuLogOut /> Sign out</button>
      </div>
    </div>
  );
}

export function DashboardLayout({ user, nav, children, title }: { user: User; nav: NavItem[]; children: ReactNode; title: string }) {
  const { path } = useLocation();
  const [collapsed, setCollapsed] = useLocalState('aps.sidebar.collapsed', false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => setMobile(false), [path]);
  const isActive = (to: string) => (to === `/${user.role}` ? path === to : path === to || path.startsWith(to + '/'));
  const sections = [...new Set(nav.map((n) => n.section ?? ''))];

  const SideContent = ({ compact }: { compact: boolean }) => (
    <>
      <div className={cx('flex h-16 items-center gap-2.5 px-4', compact && 'justify-center px-0')}>
        <Link to="/" className="flex items-center gap-2.5" aria-label="School website"><LogoMark className="size-9 shrink-0" />
          {!compact && <span className="leading-tight"><span className="block font-display text-sm font-bold text-white">Abbas Public School</span><span className="block text-[11px] text-sky-300 capitalize">{user.role} portal</span></span>}
        </Link>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pt-2 pb-6" aria-label="Dashboard">
        {sections.map((sec) => (
          <div key={sec}>
            {sec && !compact && <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">{sec}</p>}
            <ul className="space-y-0.5">
              {nav.filter((n) => (n.section ?? '') === sec).map((n) => (
                <li key={n.to}>
                  <Link to={n.to} title={compact ? n.label : undefined} aria-current={isActive(n.to) ? 'page' : undefined}
                    className={cx('group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200', compact && 'justify-center px-0',
                      isActive(n.to) ? 'bg-brand hover:bg-brand-dark text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white')}>
                    <n.icon className={cx('shrink-0 text-lg transition-transform group-hover:scale-110')} />
                    {!compact && <span className="truncate">{n.label}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );

  return (
    <div className="min-h-screen bg-mist">
      {/* desktop sidebar */}
      <aside className={cx('no-print fixed inset-y-0 left-0 z-40 hidden flex-col bg-navy transition-[width] duration-300 lg:flex', collapsed ? 'w-20' : 'w-64')}>
        <SideContent compact={collapsed} />
      </aside>
      {/* mobile drawer */}
      <div className={cx('no-print fixed inset-0 z-50 lg:hidden', mobile ? 'visible' : 'invisible')}>
        <div className={cx('absolute inset-0 bg-navy/50 backdrop-blur-sm transition-opacity duration-300', mobile ? 'opacity-100' : 'opacity-0')} onClick={() => setMobile(false)} />
        <aside className={cx('absolute inset-y-0 left-0 flex w-72 flex-col bg-navy shadow-2xl transition-transform duration-300', mobile ? 'translate-x-0' : '-translate-x-full')}>
          <button onClick={() => setMobile(false)} aria-label="Close menu" className="absolute top-4 right-3 rounded-lg p-2 text-slate-300 hover:bg-white/10"><LuX /></button>
          <SideContent compact={false} />
        </aside>
      </div>

      <div className={cx('transition-[padding] duration-300', collapsed ? 'lg:pl-20' : 'lg:pl-64')}>
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-sky-100/70 bg-white/80 px-4 backdrop-blur-xl sm:px-6">
          <button onClick={() => setMobile(true)} aria-label="Open menu" className="flex size-10 items-center justify-center rounded-xl text-xl text-slate-600 hover:bg-sky-50 lg:hidden"><LuMenu /></button>
          <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="hidden size-10 items-center justify-center rounded-xl text-xl text-slate-500 hover:bg-sky-50 hover:text-brand lg:flex">
            {collapsed ? <LuPanelLeftOpen /> : <LuPanelLeftClose />}
          </button>
          <p className="min-w-0 truncate font-display font-semibold text-navy">{title}</p>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <InstallAppButton className="hidden sm:inline-flex" />
            <NotificationCenter role={user.role} />
            <ProfileMenu user={user} />
          </div>
        </header>
        <main key={path} className="page-enter mx-auto w-full max-w-[1400px] p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
