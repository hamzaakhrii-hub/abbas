import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { FaWhatsapp } from 'react-icons/fa';
import { SiteHelpers } from '../../components/assistant';
import { InstallAppButton } from '../../components/installApp';
import { SCHOOL, whatsappUrl } from '../../../../shared/school';
import { LuHouse, LuInfo, LuBookOpen, LuSchool, LuClipboardPen, LuMegaphone, LuImage, LuChevronRight, LuChevronDown, LuClock, LuFacebook, LuInstagram, LuYoutube, LuMail, LuMenu, LuPhone, LuX, LuLogIn, LuMapPin, LuLayoutDashboard, LuMessageCircle, LuTwitter } from 'react-icons/lu';
import { Link, useLocation } from '../../lib/router';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Logo } from '../../components/brand';
import { cx } from '../../components/ui';

export interface SiteData {
  school: { name: string; tagline: string; phone: string; email: string; address: string; hours: string; socials: Record<string, string>; maps_embed_url: string; founded_year: number | null };
  stats: { students: number; teachers: number; classes: number; years: number };
  demo?: boolean;
  classes: { id: number; grade: number; name: string; description: string; subjects: string[] }[];
  notices: { id: number; title: string; body: string; category: string; is_pinned: number; is_important: number; event_date: string | null; published_at: string }[];
  gallery: { id: number; title: string; category: string; image_url: string }[];
}

const SiteCtx = createContext<{ site: SiteData | null; loading: boolean; reload: () => void }>({ site: null, loading: true, reload: () => {} });
export const useSite = () => useContext(SiteCtx);

const NAV = [
  { to: '/', label: 'Home', icon: LuHouse },
  { to: '/about', label: 'About Us', icon: LuInfo },
  { to: '/academics', label: 'Academics', icon: LuBookOpen },
  { to: '/classes', label: 'Classes', dropdown: true, icon: LuSchool },
  { to: '/admissions', label: 'Admissions', icon: LuClipboardPen },
  { to: '/notices', label: 'Notice Board', icon: LuMegaphone },
  { to: '/gallery', label: 'Gallery', icon: LuImage },
  { to: '/contact', label: 'Contact Us', icon: LuPhone, whatsapp: true },
];

const isPlaceholder = (s: string) => s.startsWith('[');

export function SocialLinks({ socials, className = '' }: { socials: Record<string, string>; className?: string }) {
  const items = [
    { k: 'facebook', icon: LuFacebook, label: 'Facebook' }, { k: 'instagram', icon: LuInstagram, label: 'Instagram' },
    { k: 'youtube', icon: LuYoutube, label: 'YouTube' }, { k: 'x', icon: LuTwitter, label: 'X' }, { k: 'whatsapp', icon: LuMessageCircle, label: 'WhatsApp' },
  ].filter((i) => socials?.[i.k]);
  return (
    <div className={cx('flex items-center gap-1.5', className)}>
      {items.map(({ k, icon: Icon, label }) => (
        <a key={k} href={socials[k]} target="_blank" rel="noopener noreferrer" aria-label={label} className="flex size-8 items-center justify-center rounded-full transition hover:scale-110 hover:bg-white/15"><Icon /></a>
      ))}
    </div>
  );
}

function TopBar({ site }: { site: SiteData | null }) {
  const s = site?.school;
  return (
    <div className="hidden bg-navy text-[0.8rem] text-sky-100 md:block">
      <div className="container-x flex h-10 items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <span className="flex items-center gap-1.5"><LuPhone className="text-sky" />{s ? (isPlaceholder(s.phone) ? <em className="not-italic opacity-80">{s.phone}</em> : <a href={`tel:${s.phone}`} className="hover:text-white">{s.phone}</a>) : '…'}</span>
          <span className="flex items-center gap-1.5"><LuMail className="text-sky" />{s ? (isPlaceholder(s.email) ? <em className="not-italic opacity-80">{s.email}</em> : <a href={`mailto:${s.email}`} className="hover:text-white">{s.email}</a>) : '…'}</span>
          <span className="hidden items-center gap-1.5 lg:flex"><LuClock className="text-sky" />{s?.hours ?? '…'}</span>
        </div>
        {s && <SocialLinks socials={s.socials} />}
      </div>
    </div>
  );
}

function ClassesDropdown({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <div className={cx('absolute top-full left-1/2 z-50 w-[420px] -translate-x-1/2 pt-3 transition-all duration-200', open ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-2 opacity-0')}>
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-sky-100 bg-white p-3 shadow-[var(--shadow-lift)]">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((g) => (
          <Link key={g} to={`/classes/${g}`} onClick={onClose} className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition hover:bg-sky-50">
            <span className="flex size-8 items-center justify-center rounded-lg bg-ice font-display font-bold text-brand transition group-hover:bg-brand group-hover:text-white">{g}</span>
            <span><span className="block font-medium text-navy">Class {g}</span><span className="text-xs text-slate-500">{g <= 5 ? 'Primary' : g <= 8 ? 'Middle' : 'Secondary'}</span></span>
          </Link>
        ))}
        <Link to="/classes" onClick={onClose} className="col-span-2 mt-1 rounded-xl bg-mist px-3 py-2 text-center text-sm font-semibold text-brand hover:bg-ice">View all classes →</Link>
      </div>
    </div>
  );
}

function Navbar() {
  const { path } = useLocation();
  const { site } = useSite();
  const wa = whatsappUrl(site?.school?.phone || SCHOOL.phone);
  const { user } = useAuth();
  const [mobile, setMobile] = useState(false);
  const [dd, setDd] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const timer = useRef<number>(0);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => { setMobile(false); setDd(false); }, [path]);
  const active = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));

  return (
    <header className={cx('sticky top-0 z-40 transition-all duration-300', scrolled ? 'border-b border-slate-200 bg-white' : 'bg-white')}>
      <nav className="container-x flex h-[72px] items-center justify-between gap-4" aria-label="Main">
        <Link to="/" aria-label="Abbas Public School home"><Logo /></Link>
        <ul className="hidden items-center gap-0.5 xl:flex">
          {NAV.map((n) => n.whatsapp ? (
            <li key={n.to}>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="group relative flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-green-50 hover:text-[#1a9c4a]">
                <FaWhatsapp className="text-[#25D366]" />{n.label}
                <span className="absolute inset-x-3 -bottom-0.5 h-0.5 origin-left scale-x-0 rounded-full bg-[#25D366] transition-transform duration-300 group-hover:scale-x-100" />
              </a>
            </li>
          ) : (
            <li key={n.to} className="relative" onMouseEnter={() => { if (n.dropdown) { clearTimeout(timer.current); setDd(true); } }} onMouseLeave={() => { if (n.dropdown) timer.current = window.setTimeout(() => setDd(false), 150); }}>
              <Link to={n.to} onFocus={() => n.dropdown && setDd(true)} aria-haspopup={n.dropdown ? 'true' : undefined} aria-expanded={n.dropdown ? dd : undefined}
                className={cx('group relative flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium transition', active(n.to) ? 'text-brand' : 'text-slate-600 hover:bg-sky-50/70 hover:text-brand')}>
                {n.label}{n.dropdown && <LuChevronDown className={cx('transition', dd && 'rotate-180')} />}
                <span className={cx('absolute inset-x-3 -bottom-0.5 h-0.5 origin-left rounded-full bg-brand hover:bg-brand-dark transition-transform duration-300', active(n.to) ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100')} />
              </Link>
              {n.dropdown && <ClassesDropdown open={dd} onClose={() => setDd(false)} />}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Link to={user ? `/${user.role}` : '/login'} className="hidden h-10 items-center gap-2 rounded-lg bg-brand hover:bg-brand-dark px-5 text-sm font-semibold text-white transition sm:inline-flex">
            {user ? <><LuLayoutDashboard /> Dashboard</> : <><LuLogIn /> Login</>}
          </Link>
          <button className="flex size-10 items-center justify-center rounded-xl text-2xl text-navy hover:bg-sky-50 xl:hidden" aria-label={mobile ? 'Close menu' : 'Open menu'} aria-expanded={mobile} onClick={() => setMobile((m) => !m)}>
            {mobile ? <LuX /> : <LuMenu />}
          </button>
        </div>
      </nav>
      <div className={cx('overflow-hidden border-t border-sky-100 bg-white transition-[max-height] duration-300 xl:hidden', mobile ? 'max-h-[calc(100dvh-72px)] overflow-y-auto overscroll-contain' : 'max-h-0 border-t-0')}>
        <ul className="container-x space-y-1 overflow-y-auto py-3">
          {NAV.map((n) => (
            <li key={n.to}>{n.whatsapp
              ? <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl px-4 py-3 font-medium text-slate-700 hover:bg-green-50"><FaWhatsapp className="text-lg text-[#25D366]" />{n.label} <span className="ml-auto text-xs text-slate-400">WhatsApp</span></a>
              : <Link to={n.to} className={cx('flex items-center gap-3 rounded-xl px-4 py-3 font-medium', active(n.to) ? 'bg-ice text-brand' : 'text-slate-700 hover:bg-sky-50')}><n.icon className="text-lg" />{n.label}</Link>}</li>
          ))}
          <li className="pt-2"><Link to={user ? `/${user.role}` : '/login'} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand hover:bg-brand-dark font-semibold text-white">{user ? 'Go to Dashboard' : 'Login'}</Link></li>
        </ul>
      </div>
    </header>
  );
}

function Footer({ site }: { site: SiteData | null }) {
  const s = site?.school;
  return (
    <footer className="relative overflow-hidden bg-navy text-slate-300">
      <div className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-brand/20 blur-3xl" />
      <div className="container-x relative grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <img src="/images/logo-crest.svg?v=2" alt="Abbas Public School — Learn Today, Lead Tomorrow" width={128} height={128} className="size-32 rounded-full bg-white p-1 shadow-lg shadow-black/20" loading="lazy" />
          <p className="mt-4 text-sm leading-relaxed text-slate-400">Quality education from Class 1 to Class 10, nurturing confident learners and responsible future leaders.</p>
          {s && <SocialLinks socials={s.socials} className="mt-4 text-sky-200" />}
          <InstallAppButton variant="dark" className="mt-5" />
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wide text-white uppercase"><LuInfo className="text-sky" /> Quick links</h3>
          <ul className="mt-4 space-y-2 text-sm">
            {[['About Us', '/about'], ['Academics', '/academics'], ['Admissions', '/admissions'], ['Track Application', '/admissions#track'], ['Notice Board', '/notices'], ['Gallery', '/gallery'], ['Portal Login', '/login']].map(([l, to]) => (
              <li key={to}><Link to={to} className="inline-flex items-center gap-1.5 transition duration-300 hover:translate-x-1 hover:text-sky"><LuChevronRight className="text-xs text-sky" />{l}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wide text-white uppercase"><LuSchool className="text-sky" /> Classes</h3>
          <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
            {Array.from({ length: 10 }, (_, i) => <li key={i}><Link to={`/classes/${i + 1}`} className="inline-flex items-center gap-1.5 transition duration-300 hover:translate-x-1 hover:text-sky"><LuChevronRight className="text-xs text-sky" />Class {i + 1}</Link></li>)}
          </ul>
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wide text-white uppercase"><LuPhone className="text-sky" /> Contact</h3>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex gap-2"><LuMapPin className="mt-0.5 shrink-0 text-sky" />{s?.address}</li>
            <li><a href={whatsappUrl(s?.phone || SCHOOL.phone)} target="_blank" rel="noopener noreferrer" className="flex gap-2 transition hover:text-[#25D366]"><FaWhatsapp className="mt-0.5 shrink-0 text-[#25D366]" />{s?.phone} <span className="text-xs text-slate-400">(WhatsApp)</span></a></li>
            <li className="flex gap-2"><LuMail className="mt-0.5 shrink-0 text-sky" />{s?.email}</li>
            <li className="flex gap-2"><LuClock className="mt-0.5 shrink-0 text-sky" />{s?.hours}</li>
          </ul>
        </div>
      </div>
      <div className="relative border-t border-white/10">
        <div className="container-x flex flex-col items-center justify-between gap-2 py-5 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} Abbas Public School. All rights reserved.</p>
          <div className="flex gap-4"><Link to="/privacy" className="hover:text-sky">Privacy Policy</Link><a href={whatsappUrl(s?.phone || SCHOOL.phone)} target="_blank" rel="noopener noreferrer" className="hover:text-[#25D366]">Contact on WhatsApp</a></div>
        </div>
      </div>
    </footer>
  );
}

export function SiteProvider({ children }: { children: ReactNode }) {
  const { data, loading, reload } = useApi<SiteData>('/api/public/site');
  return <SiteCtx.Provider value={{ site: data, loading, reload }}>{children}</SiteCtx.Provider>;
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const { site } = useSite();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <TopBar site={site} />
      <Navbar />
      <main id="main" className="flex-1">{children}</main>
      <Footer site={site} />
      <SiteHelpers phone={site?.school?.phone} />
    </div>
  );
}

export function PageHero({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <section className="border-b border-slate-200 bg-white">
      <div className="container-x py-12 sm:py-14">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-2 max-w-3xl font-display text-3xl font-bold text-navy sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-lg text-slate-600">{subtitle}</p>}
        {children}
      </div>
    </section>
  );
}
