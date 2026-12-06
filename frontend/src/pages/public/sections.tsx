import { useEffect, useState, type CSSProperties } from 'react';
import { LuBadgeCheck, LuCalendarCheck, LuClipboardPen, LuCompass, LuImage, LuLibrary, LuPencil, LuSearch, LuShieldCheck, LuSmartphone, LuSparkle, LuStar, LuTrophy, LuArrowRight, LuAward, LuBookOpen, LuCalendarDays, LuChartBar, LuChevronLeft, LuChevronRight, LuClipboardCheck, LuGraduationCap, LuHeartHandshake, LuMail, LuMapPin, LuMegaphone, LuMessageSquare, LuMonitor, LuPhone, LuPin, LuSchool, LuUsers, LuX, LuClock, LuSend, LuCircleCheck } from 'react-icons/lu';
import { Link } from '../../lib/router';
import { Reveal } from '../../lib/motion';
import { photo, unsplash, type PhotoKey } from '../../../../shared/photos';
import { FaWhatsapp } from 'react-icons/fa';
import { SCHOOL, SPORTS, whatsappUrl } from '../../../../shared/school';
import { Badge, Button, Input, Skeleton, Textarea, cx, useToast } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import { useForm } from '../../lib/hooks';
import { post } from '../../lib/api';
import { validateContact } from '../../../../shared/validation';
import { CLASS_CATALOGUE } from '../../../../shared/school';
import { useSite, type SiteData } from './PublicLayout';

function Photo({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={cx('photo-frame', className)}>
      <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </div>
  );
}

/** Hand-drawn underline, so the headline doesn't look machine-made. */
function Scribble() {
  return (
    <svg className="scribble" viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden>
      <path d="M3 13 C 60 4, 120 4, 170 9 S 260 16, 297 6" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function Hero() {
  const { site } = useSite();
  // A campus photo the school uploads in Admin → Gallery (category "Building") takes the main spot.
  const own = site?.gallery.find((g) => g.category === 'building' && g.image_url.startsWith('/media/'));
  const phone = site?.school?.phone || SCHOOL.phone;
  return (
    <section className="relative overflow-hidden bg-paper">
      <div className="container-x relative grid items-center gap-14 pt-12 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-16 lg:pb-24">
        <div className="page-enter">
          <p className="flex items-center gap-3 text-sm font-medium text-slate-600">
            <span className="h-px w-8 bg-slate-400" /> Classes 1 to 10 · Admissions open for 2026–27
          </p>
          <h1 className="mt-6 font-display text-[2.6rem] leading-[1.08] font-bold text-navy sm:text-6xl lg:text-[4.1rem]">
            A school where every child is{' '}
            <span className="relative inline-block font-serif font-medium text-brand italic">known by name<Scribble /></span>
          </h1>
          <p className="mt-7 max-w-[34rem] text-lg leading-relaxed text-slate-600">
            Abbas Public School is a neighbourhood school for boys and girls from Class 1 to Class 10. Small classes, patient teachers and a door that is always open for parents.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link to="/admissions" className="btn-shine lift group inline-flex h-12 items-center gap-2 rounded-full bg-navy px-6 font-semibold text-white transition hover:bg-brand-dark">
              Apply for admission <LuArrowRight className="transition group-hover:translate-x-1" />
            </Link>
            <Link to="/about" className="group inline-flex h-12 items-center gap-2 rounded-full px-5 font-semibold text-navy underline decoration-sky decoration-2 underline-offset-[6px] transition-all hover:text-brand hover:decoration-4 hover:underline-offset-[8px]">
              Take a look around
            </Link>
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-slate-200 pt-6 text-sm">
            <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`} className="group flex items-center gap-3 text-slate-600 hover:text-brand">
              <span className="flex size-10 items-center justify-center rounded-full bg-white text-brand shadow-sm transition group-hover:scale-110 group-hover:bg-brand group-hover:text-white"><LuPhone className="group-hover:animate-[wiggle_0.6s_ease]" /></span>
              <span><span className="block text-xs text-slate-500">Call the school office</span><strong className="text-navy">{phone}</strong></span>
            </a>
            <span className="flex items-center gap-3 text-slate-600">
              <span className="flex size-10 items-center justify-center rounded-full bg-white text-brand shadow-sm"><LuClock /></span>
              <span><span className="block text-xs text-slate-500">School hours</span><strong className="text-navy">{site?.school?.hours || SCHOOL.hours}</strong></span>
            </span>
          </div>
        </div>

        <div className="page-enter relative mx-auto w-full max-w-[560px] lg:mr-0" style={{ animationDelay: '120ms' }}>
          <Photo eager src={own?.image_url ?? photo('classroom', 1400)} alt={own?.title ?? 'Students at their desks during a lesson'} className="zoom-photo aspect-[4/5] rounded-[2rem] shadow-2xl shadow-slate-900/15 sm:aspect-[5/6]" />
          <figure className="polaroid absolute -top-6 -right-3 w-[38%] rotate-[4deg] cursor-pointer sm:-right-8">
            <span className="tape" aria-hidden />
            <Photo src={photo('teaching', 600)} alt="A teacher helping a student" className="aspect-square rounded-[3px]" />
            <figcaption>extra help, every day</figcaption>
          </figure>
          <figure className="polaroid absolute -bottom-8 -left-3 w-[40%] -rotate-[5deg] cursor-pointer sm:-left-10">
            <Photo src={photo('writing', 600)} alt="Children writing in their notebooks" className="aspect-[4/3] rounded-[3px]" />
            <figcaption>handwriting practice</figcaption>
          </figure>
          <div className="sticky-note absolute right-4 -bottom-5 rotate-[-2deg] cursor-default rounded-2xl bg-amber-200 px-4 py-3 text-sm text-amber-950 shadow-lg shadow-amber-900/10 sm:right-8">
            <span className="block font-serif text-base italic">Learn Today,</span><strong className="font-display">Lead Tomorrow</strong>
          </div>
        </div>
      </div>
    </section>
  );
}

export function StatsSection() {
  const { site } = useSite();
  const s = site?.stats;
  const items = [
    { label: 'students on roll', value: s?.students, suffix: '+' },
    { label: 'qualified teachers', value: s?.teachers, suffix: '' },
    { label: 'classes, 1 to 10', value: s?.classes, suffix: '' },
    { label: 'years of teaching', value: s?.years, suffix: '+' },
  ].filter((it) => !s || it.value); // figures still at 0 stay hidden
  if (s && !items.length) return null;
  return (
    <section className="border-y border-slate-200 bg-white">
      <div className="container-x">
        <dl className="grid grid-cols-2 divide-slate-200 lg:grid-flow-col lg:auto-cols-fr lg:divide-x">
          {items.map((it) => (
            <div key={it.label} className="stat-cell px-2 py-7 text-center lg:py-9">
              <dd className="font-display text-4xl font-bold text-navy lg:text-5xl">{it.value == null ? '…' : `${it.value.toLocaleString()}${it.suffix}`}</dd>
              <dt className="mt-1 font-serif text-[15px] text-slate-500 italic">{it.label}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function SectionHead({ eyebrow, title, subtitle, center = true, icon: Icon = LuSparkle }: { eyebrow: string; title: string; subtitle?: string; center?: boolean; icon?: typeof LuSparkle }) {
  return (
    <Reveal className={cx('mb-10', center && 'mx-auto max-w-2xl text-center')}>
      <p className={cx('eyebrow inline-flex items-center gap-1.5 rounded-full bg-ice px-3 py-1', center && 'mx-auto')}><Icon /> {eyebrow}</p>
      <h2 className="section-title mt-3">{title}</h2>
      {subtitle && <p className="mt-3 text-slate-600">{subtitle}</p>}
    </Reveal>
  );
}

const STAGE: Record<string, { icon: typeof LuPencil; tile: string; chip: string }> = {
  Primary: { icon: LuPencil, tile: 'bg-sky-50 text-brand', chip: 'bg-sky-50 text-sky-700' },
  Middle: { icon: LuBookOpen, tile: 'bg-violet-50 text-violet-600', chip: 'bg-violet-50 text-violet-700' },
  Secondary: { icon: LuGraduationCap, tile: 'bg-amber-50 text-amber-600', chip: 'bg-amber-50 text-amber-700' },
};

export function ClassCard({ grade, description, subjects }: { grade: number; description: string; subjects: string[]; delay?: number }) {
  const stage = CLASS_CATALOGUE[grade]?.stage ?? 'Primary';
  const st = STAGE[stage];
  return (
    <Reveal className="h-full">
      <Link to={`/classes/${grade}`} className="group card card-hover relative flex h-full flex-col overflow-hidden p-5">
        <span className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-sky to-brand transition-transform duration-500 group-hover:scale-x-100" />
        <div className="flex items-center justify-between">
          <span className={cx('icon-pop flex size-12 items-center justify-center rounded-xl text-2xl', st.tile)}><st.icon /></span>
          <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', st.chip)}>{stage}</span>
        </div>
        <h3 className="mt-4 font-display text-xl font-bold text-navy group-hover:text-brand">Class {grade}</h3>
        <p className="mt-1.5 text-sm text-slate-600">{description}</p>
        <div className="mt-3 flex flex-wrap gap-1">
          {subjects.slice(0, 4).map((x) => <span key={x} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{x}</span>)}
          {subjects.length > 4 && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-brand">+{subjects.length - 4}</span>}
        </div>
        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-brand">Explore Class <LuArrowRight className="transition group-hover:translate-x-1" /></span>
      </Link>
    </Reveal>
  );
}

export function ClassesSection({ limit }: { limit?: number }) {
  const { site } = useSite();
  const classes = site?.classes ?? [];
  return (
    <section className="py-16 lg:py-20" id="classes">
      <div className="container-x">
        <SectionHead icon={LuLibrary} eyebrow="Our classes" title="Class 1 to Class 10" subtitle="Primary (Classes 1–5), Middle (6–8) and Secondary (9–10). Every class has its own class teacher." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {!site && Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-64 rounded-[var(--radius-card)]" />)}
          {classes.slice(0, limit ?? 10).map((c) => <ClassCard key={c.id} grade={c.grade} description={c.description} subjects={c.subjects} />)}
        </div>
      </div>
    </section>
  );
}

const WHY = [
  { title: 'Teachers with time for your child', text: 'Our classes are small enough that teachers notice who is struggling and sit with them after the lesson.' },
  { title: 'Understanding, not cramming', text: 'A steady, well-planned syllabus. Children are asked to explain an answer, not just repeat it.' },
  { title: 'Bright, clean classrooms', text: 'Airy rooms, a science lab, a computer room and a small library that children actually use.' },
  { title: 'More than marks', text: 'Morning assembly, sports day, art and debates — children grow in confidence as well as knowledge.' },
  { title: 'Clear reports, twice a year', text: 'Class tests and two term exams, with a printed report card and a written comment from the teacher.' },
  { title: 'Parents always in the loop', text: 'Parent–teacher meetings, plus a parent login to see attendance, results, homework and fees.' },
];

export function WhyChooseUs() {
  return (
    <section className="bg-paper py-20 lg:py-28">
      <div className="container-x grid items-start gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
        <Reveal className="relative lg:sticky lg:top-24">
          <Photo src={photo('girlsClass', 1200)} alt="Girls listening during a lesson" className="zoom-photo aspect-[4/5] rounded-[2rem]" />
          <blockquote className="lift relative -mt-20 ml-6 mr-2 rounded-2xl bg-white p-6 shadow-xl shadow-slate-900/10 sm:ml-12 sm:-mr-6">
            <p className="font-serif text-xl leading-snug text-navy italic">“We don’t want children who only pass exams. We want children who ask questions — and aren’t afraid to.”</p>
            <footer className="mt-3 text-sm text-slate-500">— The Principal, Abbas Public School</footer>
          </blockquote>
        </Reveal>
        <div>
          <Reveal>
            <p className="font-serif text-lg text-brand italic">Why parents choose us</p>
            <h2 className="mt-2 font-display text-3xl leading-tight font-bold text-navy sm:text-[2.6rem]">Six things you’ll notice when your child joins</h2>
          </Reveal>
          <ol className="num-list mt-10">
            {WHY.map((w) => (
              <li key={w.title} className="flex gap-5 border-t border-slate-200 py-6 first:border-t-0 first:pt-0">
                <div>
                  <h3 className="font-display text-lg font-semibold text-navy">{w.title}</h3>
                  <p className="mt-1.5 leading-relaxed text-slate-600">{w.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** Sports & games, each with its own photo. */
export function SportsSection() {
  return (
    <section className="bg-navy py-20 text-white lg:py-24" id="sports">
      <div className="container-x">
        <Reveal className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-serif text-lg text-sky italic">Sports &amp; games</p>
            <h2 className="mt-2 max-w-xl font-display text-3xl leading-tight font-bold sm:text-[2.6rem]">Every child plays. Every week.</h2>
          </div>
          <p className="max-w-md text-slate-300">PE periods for every class, school teams for older students, and an Annual Sports Day that parents never want to miss.</p>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SPORTS.map((sp, i) => (
            <Reveal key={sp.name} delay={(i % 3) * 80}>
              <article className="group relative h-80 overflow-hidden rounded-3xl bg-slate-800">
                <Photo src={unsplash(sp.photo, 900)} alt={`${sp.name} at school`} className="absolute inset-0 transition duration-700 group-hover:scale-110" />
                <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/40 to-transparent transition duration-500 group-hover:via-navy/60" />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-display text-2xl font-bold">{sp.name}</h3>
                    <span className="font-urdu text-lg text-sky-200" lang="ur">{sp.ur}</span>
                  </div>
                  <p className="mt-2 max-h-0 overflow-hidden text-sm leading-relaxed text-slate-200 opacity-0 transition-all duration-500 group-hover:max-h-24 group-hover:opacity-100 max-lg:max-h-24 max-lg:opacity-100">{sp.text}</p>
                  <span className="mt-3 block h-0.5 w-10 rounded-full bg-sky transition-all duration-500 group-hover:w-24" />
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A short photo strip that shows everyday school life. */
export function SchoolLife() {
  const shots: { key: PhotoKey; caption: string; cls: string }[] = [
    { key: 'boyTie', caption: 'Ready by 8 o’clock', cls: 'md:row-span-2 aspect-[3/4] md:aspect-auto' },
    { key: 'classroom2', caption: 'Senior class, maths period', cls: 'aspect-[4/3]' },
    { key: 'celebration', caption: 'A class celebration', cls: 'aspect-[4/3]' },
    { key: 'girlUniform', caption: 'Smiles in the corridor', cls: 'aspect-[4/3]' },
    { key: 'boyDesk', caption: 'Quiet work time', cls: 'aspect-[4/3]' },
  ];
  return (
    <section className="bg-white py-20 lg:py-24">
      <div className="container-x">
        <Reveal className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-serif text-lg text-brand italic">A day at school</p>
            <h2 className="mt-2 max-w-xl font-display text-3xl leading-tight font-bold text-navy sm:text-[2.6rem]">Ordinary days, done well</h2>
          </div>
          <Link to="/gallery" className="group inline-flex items-center gap-1.5 font-semibold text-navy underline decoration-sky decoration-2 underline-offset-[6px] transition-all hover:text-brand hover:decoration-4">See the gallery <LuArrowRight className="transition group-hover:translate-x-1" /></Link>
        </Reveal>
        <div className="grid gap-4 md:grid-cols-3 md:grid-rows-2">
          {shots.map((s, i) => (
            <Reveal key={s.key} delay={i * 70} className={cx('life-tile group relative overflow-hidden rounded-3xl', s.cls)}>
              <Photo src={photo(s.key, 1000)} alt={s.caption} className="absolute inset-0 transition duration-700 group-hover:scale-[1.04]" />
              <span className="absolute inset-0 bg-navy/0 transition duration-500 group-hover:bg-navy/10" />
              <span className="life-cap absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-navy/80 to-transparent px-5 pt-14 pb-4 font-serif text-lg text-white italic">{s.caption}<LuArrowRight className="-translate-x-2 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" /></span>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export const CATEGORY_LABEL: Record<string, string> = { general: 'General', exam: 'Examination', admission: 'Admission', meeting: 'Meeting', holiday: 'Holiday', fee: 'Fee', event: 'Event' };
export const CATEGORY_ICON: Record<string, typeof LuMegaphone> = { general: LuMegaphone, exam: LuClipboardCheck, admission: LuGraduationCap, meeting: LuUsers, holiday: LuCalendarDays, fee: LuChartBar, event: LuAward };

export function NoticeCard({ n, delay = 0, onOpen }: { n: SiteData['notices'][number]; delay?: number; onOpen?: () => void }) {
  const Icon = CATEGORY_ICON[n.category] ?? LuMegaphone;
  return (
    <Reveal delay={delay} className="h-full">
      <button onClick={onOpen} className="group card card-hover relative flex h-full w-full flex-col overflow-hidden p-5 text-left">
        <span className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-sky to-brand transition-transform duration-500 group-hover:scale-x-100" />
        <div className="flex items-center gap-2">
          <span className="icon-pop flex size-10 items-center justify-center rounded-xl bg-ice text-lg text-brand"><Icon /></span>
          <Badge tone={n.is_important ? 'red' : 'sky'}>{CATEGORY_LABEL[n.category] ?? n.category}</Badge>
          {!!n.is_pinned && <LuPin className="ml-auto text-warning" aria-label="Pinned" />}
        </div>
        <h3 className="mt-4 font-display font-semibold text-navy group-hover:text-brand">{n.title}</h3>
        <p className="mt-2 line-clamp-3 text-sm text-slate-600">{n.body}</p>
        <div className="mt-auto flex items-center gap-3 pt-4 text-xs text-slate-500">
          <span>{fmtDate(n.published_at)}</span>
          {n.event_date && <span className="flex items-center gap-1 rounded-full bg-mist px-2 py-0.5 text-brand"><LuCalendarDays /> {fmtDate(n.event_date)}</span>}
        </div>
      </button>
    </Reveal>
  );
}

export function NoticeModal({ n, onClose }: { n: SiteData['notices'][number] | null; onClose: () => void }) {
  useEffect(() => {
    if (!n) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [n, onClose]);
  if (!n) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={n.title}>
      <div className="absolute inset-0 animate-fade-in bg-navy/50 backdrop-blur-sm" onClick={onClose} />
      <article className="relative w-full max-w-lg animate-scale-in rounded-3xl bg-white p-6 shadow-2xl">
        <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-navy"><LuX /></button>
        <Badge tone={n.is_important ? 'red' : 'sky'}>{CATEGORY_LABEL[n.category]}</Badge>
        <h2 className="mt-3 pr-6 font-display text-xl font-bold text-navy">{n.title}</h2>
        <p className="mt-1 text-xs text-slate-500">Published {fmtDate(n.published_at)}{n.event_date && ` · Event date ${fmtDate(n.event_date)}`}</p>
        <p className="mt-4 leading-relaxed whitespace-pre-line text-slate-700">{n.body}</p>
      </article>
    </div>
  );
}

export function NoticesSection() {
  const { site } = useSite();
  const [open, setOpen] = useState<SiteData['notices'][number] | null>(null);
  return (
    <section className="py-20" id="notices">
      <div className="container-x">
        <div className="mb-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <SectionHead icon={LuMegaphone} center={false} eyebrow="Latest notices" title="School notices" />
          <Reveal><Link to="/notices" className="inline-flex items-center gap-1.5 font-semibold text-brand">View notice board <LuArrowRight /></Link></Reveal>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {!site && Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-52 rounded-[var(--radius-card)]" />)}
          {site?.notices.map((n, i) => <NoticeCard key={n.id} n={n} delay={(i % 3) * 90} onOpen={() => setOpen(n)} />)}
        </div>
        {site && !site.notices.length && <p className="card p-8 text-center text-slate-500">No notices right now. Please check back soon.</p>}
      </div>
      <NoticeModal n={open} onClose={() => setOpen(null)} />
    </section>
  );
}

export function Lightbox({ items, index, onClose, onIndex }: { items: SiteData['gallery']; index: number | null; onClose: () => void; onIndex: (i: number) => void }) {
  useEffect(() => {
    if (index == null) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % items.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [index, items.length, onClose, onIndex]);
  if (index == null || !items[index]) return null;
  const it = items[index];
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy/85 p-4 backdrop-blur" role="dialog" aria-modal="true" aria-label={it.title}>
      <button className="absolute inset-0" aria-label="Close" onClick={onClose} />
      <figure key={it.id} className="relative w-full max-w-4xl animate-scale-in">
        <img src={it.image_url} alt={it.title} className="max-h-[78dvh] w-full rounded-2xl bg-white object-contain" />
        <figcaption className="mt-3 text-center text-white">{it.title} <span className="text-sky-200">· {it.category}</span></figcaption>
      </figure>
      <button onClick={() => onIndex((index - 1 + items.length) % items.length)} aria-label="Previous" className="absolute left-3 flex size-12 items-center justify-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25"><LuChevronLeft /></button>
      <button onClick={() => onIndex((index + 1) % items.length)} aria-label="Next" className="absolute right-3 flex size-12 items-center justify-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25"><LuChevronRight /></button>
      <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full bg-white/15 text-xl text-white hover:bg-white/25"><LuX /></button>
    </div>
  );
}

export function GalleryGrid({ items, limit }: { items: SiteData['gallery']; limit?: number }) {
  const [idx, setIdx] = useState<number | null>(null);
  const list = limit ? items.slice(0, limit) : items;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        {list.map((g, i) => (
          <Reveal key={g.id} delay={(i % 3) * 80} variant="scale" className={cx(i === 0 && limit ? 'md:col-span-2 md:row-span-2' : '')}>
            <button onClick={() => setIdx(i)} className="group relative block h-full w-full overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-soft)]">
              <img src={g.image_url} alt={g.title} loading="lazy" className="aspect-[4/3] h-full w-full object-cover transition duration-700 group-hover:scale-110" />
              <span className="absolute inset-0 bg-gradient-to-t from-navy/70 via-transparent to-transparent opacity-0 transition duration-300 group-hover:opacity-100" />
              <span className="absolute right-3 bottom-3 left-3 translate-y-3 text-left text-sm font-semibold text-white opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">{g.title}</span>
            </button>
          </Reveal>
        ))}
      </div>
      <Lightbox items={list} index={idx} onClose={() => setIdx(null)} onIndex={setIdx} />
    </>
  );
}

export function GallerySection() {
  const { site } = useSite();
  return (
    <section className="bg-white py-20" id="gallery">
      <div className="container-x">
        <SectionHead icon={LuImage} eyebrow="School gallery" title="Around the school" subtitle="A few pictures from classrooms, sports days and school functions." />
        {site ? <GalleryGrid items={site.gallery} limit={6} /> : <Skeleton className="h-96 rounded-3xl" />}
        <div className="mt-8 text-center"><Link to="/gallery" className="inline-flex items-center gap-1.5 font-semibold text-brand">Open full gallery <LuArrowRight /></Link></div>
      </div>
    </section>
  );
}

export function AdmissionCTA() {
  return (
    <section className="py-16">
      <div className="container-x">
        <Reveal>
          <div className="group relative overflow-hidden rounded-[2rem] bg-navy text-white">
            <Photo src={photo('classroom', 1600)} alt="" className="absolute inset-0 opacity-35 transition-transform duration-[2s] group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/30" />
            <div className="relative grid gap-8 px-6 py-12 sm:px-12 lg:grid-cols-[1.4fr_1fr] lg:items-center lg:py-16">
              <div>
                <p className="font-serif text-lg text-sky italic">Admissions 2026–27</p>
                <h2 className="mt-2 font-display text-3xl leading-tight font-bold sm:text-4xl">Seats are filling up for Classes 1 to 10</h2>
                <p className="mt-3 max-w-xl text-slate-300">Fill in the form online in ten minutes. You’ll get a reference number to check on your application any time — or simply visit us with your child.</p>
              </div>
              <div className="flex flex-wrap gap-3 lg:justify-end">
                <Link to="/admissions" className="btn-shine lift inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-navy hover:bg-ice"><LuSend /> Apply now</Link>
                <Link to="/admissions#track" className="lift inline-flex h-12 items-center gap-2 rounded-full border border-white/40 px-6 font-semibold text-white transition hover:border-white hover:bg-white/10"><LuSearch /> Track application</Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function ContactSection() {
  const { site } = useSite();
  const toast = useToast();
  const f = useForm({ name: '', email: '', phone: '', subject: '', message: '' });
  const [sent, setSent] = useState(false);
  const s = site?.school;
  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors } = validateContact(f.values);
    if (Object.keys(errors).length) { f.setErrors(errors); return; }
    try {
      await f.submit((v) => post('/api/public/contact', v));
      setSent(true);
      f.reset();
    } catch (err: any) { toast(err.message, 'error'); }
  };
  const info = [
    { icon: LuMapPin, label: 'Address', value: s?.address },
    { icon: LuPhone, label: 'Phone', value: s?.phone },
    { icon: LuMail, label: 'Email', value: s?.email },
    { icon: LuClock, label: 'Office hours', value: s?.hours },
  ];
  return (
    <section className="py-20" id="contact">
      <div className="container-x">
        <SectionHead icon={LuPhone} eyebrow="Contact us" title="Get in touch" subtitle="Have a question about admissions, fees or transport? Call us, email us, or send a message below and the school office will get back to you." />
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <Reveal variant="left" className="space-y-4">
            <a href={whatsappUrl(s?.phone || SCHOOL.phone)} target="_blank" rel="noopener noreferrer"
              className="btn-shine lift group flex items-center gap-4 rounded-[var(--radius-card)] bg-[#25D366] p-5 text-white shadow-lg shadow-green-900/15">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/20 text-3xl"><FaWhatsapp /></span>
              <span className="flex-1"><strong className="block font-display text-lg">Chat with us on WhatsApp</strong><span className="text-sm text-green-50">Fastest way to reach the school office · {s?.phone ?? SCHOOL.phone}</span></span>
              <LuArrowRight className="text-xl transition group-hover:translate-x-1" />
            </a>
            {info.map((i) => (
              <div key={i.label} className="card flex items-start gap-4 p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ice text-xl text-brand"><i.icon /></span>
                <div><p className="text-xs font-semibold text-slate-500 uppercase">{i.label}</p><p className="mt-0.5 font-medium text-navy">{i.value ?? '…'}</p></div>
              </div>
            ))}
            <div className="card overflow-hidden">
              {s?.maps_embed_url ? (
                <iframe title="School location map" src={s.maps_embed_url} className="h-64 w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
              ) : (
                <div className="flex h-56 flex-col items-center justify-center gap-2 bg-mist p-6 text-center text-sm text-slate-500">
                  <LuMapPin className="text-3xl text-brand" />
                  <p><strong className="text-navy">Map placeholder</strong><br />Add the school’s Google Maps embed link in Admin → Settings to show the map here.</p>
                </div>
              )}
            </div>
          </Reveal>
          <Reveal delay={120}>
            <form onSubmit={onSubmit} noValidate className="card p-6 sm:p-8">
              {sent ? (
                <div className="flex flex-col items-center py-10 text-center">
                  <span className="flex size-16 animate-scale-in items-center justify-center rounded-full bg-green-50 text-3xl text-success"><LuCircleCheck /></span>
                  <h3 className="mt-4 font-display text-xl font-bold text-navy">Message sent</h3>
                  <p className="mt-2 text-slate-600">Thank you. The school office will get back to you soon.</p>
                  <Button variant="secondary" className="mt-6" onClick={() => setSent(false)}>Send another message</Button>
                </div>
              ) : (
                <>
                  <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-navy"><LuMessageSquare className="text-brand" /> Send a message</h3>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <Input label="Your name" required {...f.bind('name')} autoComplete="name" />
                    <Input label="Subject" required {...f.bind('subject')} />
                    <Input label="Email" type="email" {...f.bind('email')} autoComplete="email" />
                    <Input label="Phone" type="tel" {...f.bind('phone')} autoComplete="tel" hint="Email or phone is required" />
                    <Textarea label="Message" required className="sm:col-span-2" rows={5} {...f.bind('message')} />
                  </div>
                  <Button type="submit" size="lg" className="mt-6 w-full sm:w-auto" loading={f.busy} icon={LuSend}>Send Message</Button>
                </>
              )}
            </form>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export const delayStyle = (ms: number) => ({ animationDelay: `${ms}ms` }) as CSSProperties;
