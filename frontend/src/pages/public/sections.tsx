import { useEffect, useState, type CSSProperties } from 'react';
import { LuBadgeCheck, LuCalendarCheck, LuClipboardPen, LuCompass, LuImage, LuLibrary, LuPencil, LuSearch, LuShieldCheck, LuSmartphone, LuSparkle, LuStar, LuTrophy, LuArrowRight, LuAward, LuBookOpen, LuCalendarDays, LuChartBar, LuChevronLeft, LuChevronRight, LuClipboardCheck, LuGraduationCap, LuHeartHandshake, LuMail, LuMapPin, LuMegaphone, LuMessageSquare, LuMonitor, LuPhone, LuPin, LuSchool, LuUsers, LuX, LuClock, LuSend, LuCircleCheck } from 'react-icons/lu';
import { Link } from '../../lib/router';
import { Reveal } from '../../lib/motion';
import { CampusIllustration } from '../../components/brand';
import { Badge, Button, Input, Skeleton, Textarea, cx, useToast } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import { useForm } from '../../lib/hooks';
import { post } from '../../lib/api';
import { validateContact } from '../../../../shared/validation';
import { CLASS_CATALOGUE } from '../../../../shared/school';
import { useSite, type SiteData } from './PublicLayout';

const HERO_POINTS = [
  { icon: LuSchool, text: 'Classes 1 to 10' },
  { icon: LuGraduationCap, text: 'Qualified teachers' },
  { icon: LuShieldCheck, text: 'Safe, caring campus' },
  { icon: LuSmartphone, text: 'Online parent portal' },
];

export function Hero() {
  const { site } = useSite();
  // Shows the first real campus photo uploaded in Admin → Gallery (category "Building"); otherwise the drawing.
  const photo = site?.gallery.find((g) => g.category === 'building' && g.image_url.startsWith('/media/'));
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-ice to-mist">
      <div className="pointer-events-none absolute top-0 right-0 hidden h-full w-[42%] rounded-bl-[5rem] bg-sky/15 lg:block" />
      <div className="container-x relative grid items-center gap-12 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-20">
        <div className="page-enter">
          <span className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-3.5 py-1.5 text-sm font-medium text-brand shadow-sm">
            <LuCalendarCheck /> Admissions open for 2026–27 · Classes 1 to 10
          </span>
          <h1 className="mt-5 font-display text-4xl leading-[1.15] font-bold text-navy sm:text-5xl lg:text-[3.4rem]">
            Welcome to <span className="text-brand">Abbas Public School</span>
          </h1>
          <p className="mt-3 flex items-center gap-2 font-display text-xl font-medium text-slate-700"><LuSparkle className="text-warning" /> Learn Today, Lead Tomorrow</p>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
            A community school for children from Class 1 to Class 10. Small classes, teachers who know every child by name, and parents who are always welcome to talk to us about their child’s progress.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/admissions" className="group inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-6 font-semibold text-white shadow-md shadow-sky-200 transition hover:bg-brand-dark">
              <LuClipboardPen /> Apply for Admission <LuArrowRight className="transition group-hover:translate-x-0.5" />
            </Link>
            <Link to="/about" className="inline-flex h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 font-semibold text-navy transition hover:border-brand hover:text-brand">
              <LuCompass /> Explore Our School
            </Link>
          </div>
          <ul className="mt-9 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
            {HERO_POINTS.map((p) => (
              <li key={p.text} className="flex flex-col items-start gap-2 rounded-xl border border-white bg-white/70 p-3 text-sm font-medium text-slate-700">
                <span className="flex size-9 items-center justify-center rounded-lg bg-ice text-lg text-brand"><p.icon /></span>{p.text}
              </li>
            ))}
          </ul>
        </div>
        <figure className="page-enter relative" style={{ animationDelay: '120ms' }}>
          <div className="overflow-hidden rounded-3xl border-[6px] border-white bg-white shadow-xl shadow-sky-900/10">
            {photo ? <img src={photo.image_url} alt={photo.title} className="aspect-[4/3] w-full object-cover" /> : <CampusIllustration className="h-auto w-full" />}
          </div>
          <div className="absolute -bottom-5 left-5 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-lg shadow-sky-900/10">
            <span className="flex size-10 items-center justify-center rounded-xl bg-green-50 text-xl text-success"><LuBadgeCheck /></span>
            <span className="text-sm"><span className="block font-semibold text-navy">Learn Today</span><span className="text-slate-500">Lead Tomorrow</span></span>
          </div>
          <figcaption className="sr-only">{photo?.title ?? 'Our campus'}</figcaption>
        </figure>
      </div>
    </section>
  );
}

export function StatsSection() {
  const { site } = useSite();
  const s = site?.stats;
  const items = [
    { label: 'Students', value: s?.students, suffix: '+', icon: LuUsers, tone: 'bg-sky-50 text-brand' },
    { label: 'Qualified teachers', value: s?.teachers, suffix: '', icon: LuGraduationCap, tone: 'bg-violet-50 text-violet-600' },
    { label: 'Classes, 1 to 10', value: s?.classes, suffix: '', icon: LuSchool, tone: 'bg-amber-50 text-amber-600' },
    { label: 'Years of excellence', value: s?.years, suffix: '+', icon: LuAward, tone: 'bg-green-50 text-green-600' },
  ].filter((it) => !s || it.value); // hide figures that are still 0 (e.g. before real data is entered)
  return (
    <section className="relative z-10 -mt-2 pb-4 lg:-mt-8">
      <div className="container-x">
        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {items.map((it, i) => (
            <Reveal key={it.label}>
              <div className="card flex items-center gap-4 p-4 sm:p-5" style={{ transitionDelay: `${i * 60}ms` }}>
                <span className={cx('flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl', it.tone)}><it.icon /></span>
                <div>
                  <dd className="font-display text-2xl font-bold text-navy sm:text-3xl">{it.value == null ? '…' : `${it.value.toLocaleString()}${it.suffix}`}</dd>
                  <dt className="text-sm text-slate-500">{it.label}</dt>
                </div>
              </div>
            </Reveal>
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
      <Link to={`/classes/${grade}`} className="group card card-hover flex h-full flex-col p-5">
        <div className="flex items-center justify-between">
          <span className={cx('flex size-12 items-center justify-center rounded-xl text-2xl', st.tile)}><st.icon /></span>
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
  { icon: LuGraduationCap, tone: 'bg-sky-50 text-brand', title: 'Experienced teachers', text: 'Our teachers have years of classroom experience and take the time to help children who need it.' },
  { icon: LuBookOpen, tone: 'bg-violet-50 text-violet-600', title: 'Quality education', text: 'We focus on understanding the lesson, not memorising it, with a steady and well-planned syllabus.' },
  { icon: LuMonitor, tone: 'bg-cyan-50 text-cyan-600', title: 'Modern learning environment', text: 'Clean, bright classrooms, a science lab, a computer room and a school library.' },
  { icon: LuTrophy, tone: 'bg-amber-50 text-amber-600', title: 'Student development', text: 'Sports day, art, debates and assemblies help children grow in confidence.' },
  { icon: LuClipboardCheck, tone: 'bg-green-50 text-green-600', title: 'Regular assessments', text: 'Class tests and two term exams, with a printed report card and comments from the teacher.' },
  { icon: LuHeartHandshake, tone: 'bg-rose-50 text-rose-600', title: 'Parent–teacher communication', text: 'Parent–teacher meetings and a parent login to see attendance, results and fees.' },
];

export function WhyChooseUs() {
  return (
    <section className="bg-white py-16 lg:py-20">
      <div className="container-x">
        <SectionHead icon={LuStar} eyebrow="Why choose us?" title="Why parents choose our school" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WHY.map((w) => (
            <Reveal key={w.title}>
              <div className="card card-hover h-full p-6">
                <span className={cx('flex size-12 items-center justify-center rounded-xl text-2xl', w.tone)}><w.icon /></span>
                <h3 className="mt-4 font-display text-lg font-semibold text-navy">{w.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{w.text}</p>
              </div>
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
      <button onClick={onOpen} className="group card card-hover flex h-full w-full flex-col p-5 text-left">
        <div className="flex items-center gap-2">
          <span className="flex size-10 items-center justify-center rounded-xl bg-ice text-lg text-brand"><Icon /></span>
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
        <img src={it.image_url} alt={it.title} className="max-h-[78vh] w-full rounded-2xl bg-white object-contain" />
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
    <section className="py-14">
      <div className="container-x">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-brand px-6 py-10 text-white sm:px-12">
            <LuGraduationCap className="pointer-events-none absolute -right-6 -bottom-10 text-[12rem] text-white/10" aria-hidden />
            <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="flex items-start gap-4">
                <span className="hidden size-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-3xl sm:flex"><LuClipboardPen /></span>
                <div>
                  <h2 className="font-display text-2xl font-bold sm:text-3xl">Admissions are open</h2>
                  <p className="mt-2 max-w-xl text-sky-100">Fill in the form online and you’ll get a reference number. Use it any time to check on your application.</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/admissions" className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-semibold text-brand hover:bg-ice"><LuSend /> Apply Now</Link>
                <Link to="/admissions#track" className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/40 px-6 font-semibold text-white hover:bg-white/10"><LuSearch /> Track Application</Link>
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
