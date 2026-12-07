import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { InstallAppButton } from '../../components/installApp';
import type { IconType } from 'react-icons';
import { LuBell, LuCheckCheck, LuChevronDown, LuChevronLeft, LuLayoutGrid, LuExternalLink, LuKeyRound, LuLogOut, LuPanelLeftClose, LuPanelLeftOpen, LuX, LuMegaphone, LuClipboardCheck, LuAward, LuWallet, LuNotebookPen, LuGraduationCap, LuInfo } from 'react-icons/lu';
import { Link, navigate, useLocation } from '../../lib/router';
import { useAuth, type User } from '../../lib/auth';
import { api, post } from '../../lib/api';
import { useLocalState } from '../../lib/hooks';
import { timeAgo } from '../../lib/format';
import { LogoMark } from '../../components/brand';
import { Avatar, cx } from '../../components/ui';

export interface NavItem { to: string; label: string; icon: IconType; section?: string; tab?: boolean; short?: string; tone?: number }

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

// Each feature gets its own colour, so the app reads like a phone's home screen.
const TILES = ['from-sky-400 to-blue-600', 'from-violet-400 to-purple-600', 'from-emerald-400 to-teal-600', 'from-amber-400 to-orange-500', 'from-rose-400 to-pink-600',
  'from-indigo-400 to-indigo-600', 'from-cyan-400 to-sky-600', 'from-lime-500 to-green-600', 'from-fuchsia-400 to-pink-600', 'from-orange-400 to-red-500'];
const CHIPS = ['bg-sky-500/15 text-sky-300', 'bg-violet-500/15 text-violet-300', 'bg-emerald-500/15 text-emerald-300', 'bg-amber-500/15 text-amber-300', 'bg-rose-500/15 text-rose-300',
  'bg-indigo-500/15 text-indigo-300', 'bg-cyan-500/15 text-cyan-300', 'bg-lime-500/15 text-lime-300', 'bg-fuchsia-500/15 text-fuchsia-300', 'bg-orange-500/15 text-orange-300'];
export const toneOf = (label: string) => [...label].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % TILES.length;

export function AppTile({ item, index = 0 }: { item: NavItem; index?: number }) {
  const Icon = item.icon;
  return (
    <Link to={item.to} className="app-tile group flex flex-col items-center gap-1.5 text-center" style={{ animationDelay: `${Math.min(index, 14) * 25}ms` }}>
      <span className={cx('flex size-14 items-center justify-center rounded-[1.15rem] bg-gradient-to-br text-[1.6rem] text-white shadow-[0_8px_18px_-8px_rgb(15_23_42/0.45)] ring-1 ring-white/30 transition duration-200 group-active:scale-90', TILES[item.tone ?? toneOf(item.label)])}><Icon /></span>
      <span className="line-clamp-2 text-[11.5px] leading-tight font-medium text-slate-700">{item.short ?? item.label}</span>
    </Link>
  );
}

function MoreSheet({ open, onClose, user, nav }: { open: boolean; onClose: () => void; user: User; nav: NavItem[] }) {
  const { logout } = useAuth();
  const sections = [...new Set(nav.map((n) => n.section ?? ''))].filter(Boolean);
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  }, [open, onClose]);
  return (
    <div className={cx('no-print fixed inset-0 z-[55] lg:hidden', open ? 'visible' : 'invisible')} aria-hidden={!open}>
      <div className={cx('absolute inset-0 bg-navy/45 backdrop-blur-[2px] transition-opacity duration-300', open ? 'opacity-100' : 'opacity-0')} onClick={onClose} />
      <div role="dialog" aria-label="All features" className={cx('absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[1.75rem] bg-white shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', open ? 'translate-y-0' : 'translate-y-full')}>
        <div className="flex justify-center pt-2.5 pb-1"><span className="h-1.5 w-11 rounded-full bg-slate-200" /></div>
        <div className="flex items-center gap-3 px-5 pt-2 pb-4">
          <Avatar name={user.full_name} />
          <div className="min-w-0 flex-1"><p className="truncate font-display font-semibold text-navy">{user.full_name}</p><p className="text-xs text-slate-500 capitalize">{user.role} · @{user.username}</p></div>
          <button onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 active:scale-90"><LuX /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {open && sections.map((sec) => (
            <section key={sec} className="mb-5">
              <h3 className="mb-3 text-[11px] font-semibold tracking-widest text-slate-400 uppercase">{sec}</h3>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4">
                {nav.filter((n) => n.section === sec).map((n, i) => <AppTile key={n.to} item={n} index={i} />)}
              </div>
            </section>
          ))}
          <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
            <Link to="/" className="flex items-center justify-center gap-2 rounded-2xl bg-mist py-3 text-sm font-medium text-slate-700 active:scale-[0.98]"><LuExternalLink /> School website</Link>
            <button onClick={logout} className="flex items-center justify-center gap-2 rounded-2xl bg-red-50 py-3 text-sm font-semibold text-danger active:scale-[0.98]"><LuLogOut /> Sign out</button>
          </div>
          <InstallAppButton className="mt-2 w-full justify-center" />
        </div>
      </div>
    </div>
  );
}

function BottomTabs({ tabs, isActive, onMore, moreOpen }: { tabs: NavItem[]; isActive: (to: string) => boolean; onMore: () => void; moreOpen: boolean }) {
  const anyActive = tabs.some((t) => isActive(t.to));
  const Tab = ({ active, icon: Icon, label }: { active: boolean; icon: IconType; label: string }) => (
    <>
      <span className={cx('relative flex h-8 w-14 items-center justify-center rounded-full text-[1.3rem] transition-all duration-300', active ? 'bg-ice text-brand' : 'text-slate-500')}>
        <Icon className={cx('transition-transform duration-300', active && 'scale-110')} />
      </span>
      <span className={cx('text-[11px] leading-none transition-colors', active ? 'font-semibold text-brand' : 'font-medium text-slate-500')}>{label}</span>
    </>
  );
  return (
    <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/70 bg-white/92 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(15_23_42/0.18)] backdrop-blur-xl lg:hidden">
      <ul className="mx-auto flex max-w-lg items-stretch justify-around px-1">
        {tabs.map((t) => (
          <li key={t.to} className="flex-1">
            <Link to={t.to} aria-current={isActive(t.to) ? 'page' : undefined} className="flex flex-col items-center gap-1 py-2 active:scale-95"><Tab active={isActive(t.to) && !moreOpen} icon={t.icon} label={t.short ?? t.label} /></Link>
          </li>
        ))}
        <li className="flex-1">
          <button onClick={onMore} aria-expanded={moreOpen} className="flex w-full flex-col items-center gap-1 py-2 active:scale-95"><Tab active={moreOpen || !anyActive} icon={LuLayoutGrid} label="More" /></button>
        </li>
      </ul>
    </nav>
  );
}

export function DashboardLayout({ user, nav: rawNav, children, title }: { user: User; nav: NavItem[]; children: ReactNode; title: string }) {
  // neighbours always get different colours
  const nav = rawNav.map((n, i) => ({ ...n, tone: (i * 3) % TILES.length }));
  const { path } = useLocation();
  const [collapsed, setCollapsed] = useLocalState('aps.sidebar.collapsed', false);
  const [more, setMore] = useState(false);
  const closeMore = useCallback(() => setMore(false), []);
  useEffect(() => setMore(false), [path]);
  const home = `/${user.role}`;
  const isHome = path === home;
  const isActive = (to: string) => (to === home ? path === to : path === to || path.startsWith(to + '/'));
  const sections = [...new Set(nav.map((n) => n.section ?? ''))];
  const tabs = nav.filter((n) => n.tab);
  const quick = nav.filter((n) => n.to !== home && !n.tab).slice(0, 7);
  const first = user.full_name.replace(/^(Mr|Ms|Mrs|Dr)\.?\s+/i, '').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // Match the phone's status bar to the app header.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const prev = meta?.getAttribute('content');
    meta?.setAttribute('content', isHome ? '#0B2545' : '#FFFFFF');
    return () => { if (prev) meta?.setAttribute('content', prev); };
  }, [isHome]);

  const SideContent = ({ compact }: { compact: boolean }) => (
    <>
      <div className={cx('flex h-[72px] items-center gap-2.5 px-5', compact && 'justify-center px-0')}>
        <Link to="/" className="flex items-center gap-2.5" aria-label="School website"><LogoMark className="size-10 shrink-0 drop-shadow" />
          {!compact && <span className="leading-tight"><span className="block font-display text-[15px] font-bold text-white">Abbas Public School</span><span className="block text-[11px] text-sky-300/90 capitalize">{user.role} portal</span></span>}
        </Link>
      </div>
      {!compact && (
        <Link to={`/${user.role}/profile`} className="mx-3 mb-3 flex items-center gap-3 rounded-2xl bg-white/[0.06] p-2.5 ring-1 ring-white/10 transition hover:bg-white/10">
          <Avatar name={user.full_name} size="sm" />
          <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-semibold text-white">{user.full_name}</span><span className="block truncate text-[11px] text-slate-400">@{user.username}</span></span>
        </Link>
      )}
      <nav className="side-scroll flex-1 space-y-5 overflow-y-auto px-3 pt-1 pb-6" aria-label="Dashboard">
        {sections.map((sec) => (
          <div key={sec}>
            {sec && !compact && <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-[0.18em] text-slate-500 uppercase">{sec}</p>}
            <ul className="space-y-0.5">
              {nav.filter((n) => (n.section ?? '') === sec).map((n) => {
                const active = isActive(n.to);
                return (
                  <li key={n.to}>
                    <Link to={n.to} title={compact ? n.label : undefined} aria-current={active ? 'page' : undefined}
                      className={cx('group relative flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13.5px] font-medium transition-all duration-200', compact && 'justify-center px-0',
                        active ? 'bg-gradient-to-r from-brand to-sky-500 text-white shadow-[0_8px_20px_-10px_rgb(56_189_248/0.9)]' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white')}>
                      <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-lg text-[1.05rem] transition-transform duration-200 group-hover:scale-110', active ? 'bg-white/20 text-white' : CHIPS[n.tone ?? toneOf(n.label)])}><n.icon /></span>
                      {!compact && <span className="truncate">{n.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );

  return (
    <div className="app-shell min-h-dvh bg-[#F4F8FC]">
      {/* desktop sidebar */}
      <aside className={cx('no-print fixed inset-y-0 left-0 z-40 hidden flex-col bg-[radial-gradient(120%_60%_at_0%_0%,#123a6b_0%,#0B2545_45%,#0A1A33_100%)] transition-[width] duration-300 lg:flex', collapsed ? 'w-20' : 'w-[17rem]')}>
        <SideContent compact={collapsed} />
      </aside>

      <div className={cx('transition-[padding] duration-300', collapsed ? 'lg:pl-20' : 'lg:pl-[17rem]')}>
        {/* desktop top bar */}
        <header className="no-print sticky top-0 z-30 hidden h-16 items-center gap-3 border-b border-slate-200/60 bg-white/75 px-6 backdrop-blur-xl lg:flex">
          <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="flex size-10 items-center justify-center rounded-xl text-xl text-slate-500 hover:bg-sky-50 hover:text-brand">
            {collapsed ? <LuPanelLeftOpen /> : <LuPanelLeftClose />}
          </button>
          <p className="min-w-0 truncate font-display text-[17px] font-semibold text-navy">{title}</p>
          <div className="ml-auto flex items-center gap-2">
            <InstallAppButton />
            <NotificationCenter role={user.role} />
            <ProfileMenu user={user} />
          </div>
        </header>

        {/* phone: big welcome header on the home screen, slim bar with back button inside */}
        {isHome ? (
          <header className="no-print relative overflow-hidden rounded-b-[2rem] bg-[radial-gradient(130%_90%_at_100%_0%,#38BDF8_0%,#0284C7_38%,#0B2545_100%)] px-5 pt-[max(0.9rem,env(safe-area-inset-top))] pb-20 text-white lg:hidden">
            <span aria-hidden className="pointer-events-none absolute -top-10 -right-8 size-40 rounded-full bg-white/10" />
            <span aria-hidden className="pointer-events-none absolute top-24 -left-12 size-32 rounded-full bg-sky-300/10" />
            <div className="relative flex items-center gap-2.5">
              <LogoMark className="size-9 shrink-0 drop-shadow" />
              <p className="min-w-0 flex-1 leading-tight"><span className="block truncate font-display text-sm font-bold">Abbas Public School</span><span className="block text-[11px] text-sky-100/80 capitalize">{user.role} portal</span></p>
              <div className="app-bell-light"><NotificationCenter role={user.role} /></div>
              <Link to={`/${user.role}/profile`} aria-label="Profile" className="rounded-full ring-2 ring-white/40"><Avatar name={user.full_name} size="sm" /></Link>
            </div>
            <div className="relative mt-6">
              <p className="text-sm text-sky-100/90">{greeting} 👋</p>
              <h1 className="mt-0.5 font-display text-[1.65rem] leading-tight font-bold">{first}</h1>
              <p className="mt-1 text-xs text-sky-100/75">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            </div>
          </header>
        ) : (
          <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-slate-200/60 bg-white/85 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:hidden">
            <button onClick={() => (window.history.length > 1 ? window.history.back() : navigate(home))} aria-label="Back" className="flex size-10 items-center justify-center rounded-full text-[1.35rem] text-navy active:bg-slate-100"><LuChevronLeft /></button>
            <p className="min-w-0 flex-1 truncate text-center font-display text-[16px] font-semibold text-navy">{title}</p>
            <NotificationCenter role={user.role} />
          </header>
        )}

        {isHome && (
          <section aria-label="Quick access" className="no-print relative z-10 mx-4 -mt-14 rounded-[1.6rem] bg-white p-4 pb-3 shadow-[0_18px_40px_-22px_rgb(15_23_42/0.4)] ring-1 ring-slate-100 lg:hidden">
            <div className="grid grid-cols-4 gap-x-2 gap-y-4">
              {quick.map((n, i) => <AppTile key={n.to} item={n} index={i} />)}
              <button onClick={() => setMore(true)} className="app-tile group flex flex-col items-center gap-1.5" style={{ animationDelay: `${quick.length * 25}ms` }}>
                <span className="flex size-14 items-center justify-center rounded-[1.15rem] bg-slate-100 text-[1.5rem] text-slate-600 ring-1 ring-slate-200 transition group-active:scale-90"><LuLayoutGrid /></span>
                <span className="text-[11.5px] font-medium text-slate-700">All</span>
              </button>
            </div>
          </section>
        )}

        <main key={path} className={cx('app-page mx-auto w-full max-w-[1400px] px-4 pt-5 pb-28 sm:px-6 lg:p-8', isHome && 'app-home')}>{children}</main>
      </div>

      <BottomTabs tabs={tabs} isActive={isActive} onMore={() => setMore((m) => !m)} moreOpen={more} />
      <MoreSheet open={more} onClose={closeMore} user={user} nav={nav} />
    </div>
  );
}
