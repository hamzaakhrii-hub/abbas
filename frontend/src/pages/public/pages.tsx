import { useState } from 'react';
import { LuArrowLeft, LuArrowRight, LuAward, LuBookOpen, LuCalendarDays, LuCompass, LuEye, LuFlaskConical, LuHeart, LuLibrary, LuMonitor, LuPalette, LuShieldCheck, LuTarget, LuTrophy, LuUserCheck, LuBookMarked, LuClipboardCheck } from 'react-icons/lu';
import { Link } from '../../lib/router';
import { Reveal } from '../../lib/motion';
import { useApi } from '../../lib/hooks';
import { Badge, Button, EmptyState, ErrorNote, Skeleton, cx } from '../../components/ui';
import { CLASS_CATALOGUE, GALLERY_CATEGORIES } from '../../../../shared/school';
import { PageHero, useSite, type SiteData } from './PublicLayout';
import { AdmissionCTA, CATEGORY_LABEL, ClassCard, ClassesSection, ContactSection, GalleryGrid, GallerySection, Hero, NoticeCard, NoticeModal, NoticesSection, SectionHead, StatsSection, WhyChooseUs, SchoolLife, SportsSection } from './sections';
import { titleCase } from '../../lib/format';

export function HomePage() {
  return (
    <>
      <Hero />
      <StatsSection />
      <ClassesSection />
      <WhyChooseUs />
      <SchoolLife />
      <SportsSection />
      <NoticesSection />
      <AdmissionCTA />
      <ContactSection />
    </>
  );
}

export function AboutPage() {
  const values = [
    { icon: LuTarget, title: 'Our Mission', text: 'To provide every child with a strong academic foundation, sound values and the confidence to lead — in a safe, caring environment.' },
    { icon: LuEye, title: 'Our Vision', text: 'Learn Today, Lead Tomorrow: graduates who are curious, capable, honest and ready to serve their community.' },
    { icon: LuHeart, title: 'Our Values', text: 'Respect, integrity, discipline, kindness and a love of learning guide everything we do inside and outside the classroom.' },
  ];
  const facilities = [
    { icon: LuMonitor, t: 'Computer lab' }, { icon: LuFlaskConical, t: 'Science laboratory' }, { icon: LuLibrary, t: 'Library & reading corner' },
    { icon: LuTrophy, t: 'Sports ground' }, { icon: LuPalette, t: 'Art & craft room' }, { icon: LuShieldCheck, t: 'Safe, supervised campus' },
  ];
  return (
    <>
      <PageHero eyebrow="About us" title="About our school" subtitle="Abbas Public School teaches children from Class 1 to Class 10. We care about good results, good manners and keeping parents involved." />
      <section className="py-16">
        <div className="container-x grid gap-6 md:grid-cols-3">
          {values.map((v, i) => (
            <Reveal key={v.title} delay={i * 100}><div className="card card-hover h-full p-7"><span className="flex size-12 items-center justify-center rounded-xl bg-ice text-2xl text-brand"><v.icon /></span><h2 className="mt-5 font-display text-xl font-bold">{v.title}</h2><p className="mt-2 leading-relaxed text-slate-600">{v.text}</p></div></Reveal>
          ))}
        </div>
      </section>
      <section className="bg-white py-16">
        <div className="container-x grid items-center gap-10 lg:grid-cols-2">
          <Reveal variant="left">
            <span className="eyebrow">Principal’s message</span>
            <h2 className="section-title mt-3">A note from the Principal</h2>
            <p className="mt-4 leading-relaxed text-slate-600">At Abbas Public School we believe that children learn best when they feel known, safe and challenged. Our teachers set high expectations and give the support needed to meet them. Through regular assessments, open communication with parents and a rich programme of activities, we help each student discover their strengths.</p>
            <p className="mt-3 leading-relaxed text-slate-600">We warmly invite you to visit our campus and become part of our school family.</p>
            <p className="mt-4 font-display font-semibold text-navy">— The Principal <span className="font-sans text-sm font-normal text-slate-500">(placeholder: add the principal’s name)</span></p>
          </Reveal>
          <Reveal delay={120}>
            <div className="grid grid-cols-2 gap-4">
              {facilities.map((f) => <div key={f.t} className="card flex items-center gap-3 p-4"><f.icon className="text-2xl text-brand" /><span className="text-sm font-medium">{f.t}</span></div>)}
            </div>
          </Reveal>
        </div>
      </section>
      <StatsSection />
      <WhyChooseUs />
      <AdmissionCTA />
    </>
  );
}

export function AcademicsPage() {
  const stages = [
    { name: 'Primary', range: 'Classes 1–5', icon: LuBookOpen, text: 'Phonics, reading fluency, number sense and discovery-based science, with plenty of art, play and character education.' },
    { name: 'Middle', range: 'Classes 6–8', icon: LuCompass, text: 'Deeper subject study, lab work, computer skills and research projects that build independent thinking.' },
    { name: 'Secondary', range: 'Classes 9–10', icon: LuAward, text: 'Matriculation board preparation in science and computer streams, revision clinics and career guidance.' },
  ];
  const assess = [
    { icon: LuClipboardCheck, t: 'Term examinations', d: 'First Term and Final Term examinations with printed report cards.' },
    { icon: LuBookMarked, t: 'Class tests & homework', d: 'Regular tests, homework and projects tracked through the student portal.' },
    { icon: LuUserCheck, t: 'Attendance monitoring', d: 'Daily attendance with automatic alerts when attendance falls below the school threshold.' },
    { icon: LuCalendarDays, t: 'Parent–Teacher meetings', d: 'Scheduled PTMs plus teacher feedback visible in the parent portal.' },
  ];
  return (
    <>
      <PageHero eyebrow="Academics" title="How we teach" subtitle="Our curriculum is organised in three stages, each building on the last, with regular assessment and personal feedback." />
      <section className="py-16">
        <div className="container-x grid gap-6 md:grid-cols-3">
          {stages.map((s, i) => (
            <Reveal key={s.name} delay={i * 100}><div className="card card-hover h-full p-7"><div className="flex items-center justify-between"><span className="flex size-12 items-center justify-center rounded-2xl bg-ice text-2xl text-brand"><s.icon /></span><Badge>{s.range}</Badge></div><h2 className="mt-5 font-display text-xl font-bold">{s.name} stage</h2><p className="mt-2 text-slate-600">{s.text}</p></div></Reveal>
          ))}
        </div>
      </section>
      <section className="bg-white py-16">
        <div className="container-x">
          <SectionHead eyebrow="Assessment" title="How we measure progress" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {assess.map((a, i) => <Reveal key={a.t} delay={i * 80}><div className="card h-full p-6"><a.icon className="text-3xl text-brand" /><h3 className="mt-4 font-display font-semibold">{a.t}</h3><p className="mt-2 text-sm text-slate-600">{a.d}</p></div></Reveal>)}
          </div>
        </div>
      </section>
      <ClassesSection />
    </>
  );
}

export function ClassesPage() {
  return (
    <>
      <PageHero eyebrow="Our classes" title="Classes 1 to 10" subtitle="Explore each class to see its subjects and focus areas." />
      <ClassesSection />
      <AdmissionCTA />
    </>
  );
}

export function ClassDetailPage({ grade }: { grade: number }) {
  const { data, loading, error } = useApi<any>(`/api/public/classes/${grade}`);
  const cat = CLASS_CATALOGUE[grade];
  if (!cat) return <NotFoundPage />;
  return (
    <>
      <PageHero eyebrow={`${cat.stage} stage`} title={`Class ${grade}`} subtitle={data?.description ?? cat.description}>
        <div className="page-enter mt-6 flex flex-wrap gap-3" style={{ animationDelay: '240ms' }}>
          <Link to="/admissions" className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand hover:bg-brand-dark px-5 font-semibold text-white">Apply for Class {grade} <LuArrowRight /></Link>
          <Link to="/classes" className="inline-flex h-11 items-center gap-2 rounded-xl border border-sky-200 bg-white px-5 font-semibold text-navy"><LuArrowLeft /> All classes</Link>
        </div>
      </PageHero>
      <section className="py-14">
        <div className="container-x grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className="card p-6">
            <h2 className="font-display text-xl font-bold">Subjects</h2>
            <ErrorNote error={error} />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {loading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16" />)}
              {(data?.subjects ?? []).map((s: any, i: number) => (
                <Reveal key={s.name} delay={i * 50}><div className="flex items-center gap-3 rounded-2xl bg-mist p-4"><span className="flex size-10 items-center justify-center rounded-xl bg-white font-display font-bold text-brand shadow-sm">{s.name[0]}</span><span className="font-medium">{s.name}</span></div></Reveal>
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <div className="card p-6"><h3 className="font-display font-semibold">Class facts</h3>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Stage</dt><dd className="font-medium">{cat.stage}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Subjects</dt><dd className="font-medium">{data?.subjects?.length ?? cat.subjects.length}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Classroom</dt><dd className="font-medium">{data?.room ?? '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Class teacher</dt><dd className="font-medium">{data?.class_teacher ?? '—'}</dd></div>
              </dl>
            </div>
            <div className="flex justify-between gap-2">
              {grade > 1 ? <Link to={`/classes/${grade - 1}`} className="text-sm font-semibold text-brand">← Class {grade - 1}</Link> : <span />}
              {grade < 10 && <Link to={`/classes/${grade + 1}`} className="text-sm font-semibold text-brand">Class {grade + 1} →</Link>}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function NoticesPage() {
  const [cat, setCat] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi<{ items: SiteData['notices']; pages: number; total: number }>(`/api/public/notices?page=${page}${cat ? `&category=${cat}` : ''}`);
  const [open, setOpen] = useState<SiteData['notices'][number] | null>(null);
  return (
    <>
      <PageHero eyebrow="Notice board" title="School announcements" subtitle="Examination schedules, admissions, meetings, holidays, fee deadlines and events." />
      <section className="py-14">
        <div className="container-x">
          <div className="mb-8 flex flex-wrap gap-2">
            {['', ...Object.keys(CATEGORY_LABEL)].map((c) => (
              <button key={c} onClick={() => { setCat(c); setPage(1); }} className={cx('rounded-full px-4 py-2 text-sm font-medium transition', cat === c ? 'bg-brand hover:bg-brand-dark text-white shadow' : 'bg-white text-slate-600 ring-1 ring-sky-100 hover:text-brand')}>{c ? CATEGORY_LABEL[c] : 'All'}</button>
            ))}
          </div>
          <ErrorNote error={error} onRetry={reload} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {loading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52 rounded-[var(--radius-card)]" />)}
            {!loading && data?.items.map((n, i) => <NoticeCard key={n.id} n={n} delay={(i % 3) * 70} onOpen={() => setOpen(n)} />)}
          </div>
          {!loading && data && !data.items.length && <EmptyState title="No notices in this category" />}
          {data && data.pages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span className="text-sm text-slate-500">Page {page} of {data.pages}</span>
              <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </div>
      </section>
      <NoticeModal n={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function GalleryPage() {
  const { site } = useSite();
  const [cat, setCat] = useState('');
  const items = (site?.gallery ?? []).filter((g) => !cat || g.category === cat);
  return (
    <>
      <PageHero eyebrow="Gallery" title="Moments from our school" subtitle="Our building, classrooms, teachers, activities, sports and functions." />
      <section className="py-14">
        <div className="container-x">
          <div className="mb-8 flex flex-wrap gap-2">
            {['', ...GALLERY_CATEGORIES].map((c) => (
              <button key={c} onClick={() => setCat(c)} className={cx('rounded-full px-4 py-2 text-sm font-medium transition', cat === c ? 'bg-brand hover:bg-brand-dark text-white shadow' : 'bg-white text-slate-600 ring-1 ring-sky-100 hover:text-brand')}>{c ? titleCase(c) : 'All'}</button>
            ))}
          </div>
          {!site ? <Skeleton className="h-96 rounded-3xl" /> : items.length ? <GalleryGrid key={cat} items={items} /> : <EmptyState title="No photos in this category yet" />}
        </div>
      </section>
    </>
  );
}

export function ContactPage() {
  return (<><PageHero eyebrow="Contact" title="Get in touch" subtitle="Visit, call or send us a message — we’re happy to help." /><ContactSection /></>);
}

export function PrivacyPage() {
  return (
    <>
      <PageHero eyebrow="Privacy policy" title="How we protect your information" />
      <section className="py-14">
        <div className="container-x max-w-3xl space-y-6 leading-relaxed text-slate-700">
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">This is a template policy. The school should review it with its own legal advisor before publishing.</p>
          {[
            ['Information we collect', 'Admission applications (student and guardian details, contact information and optional supporting documents), student academic records (attendance, marks, homework, fees) and portal account details.'],
            ['How we use it', 'Only to process admissions, run school operations, communicate with parents and students, and meet legal obligations. We do not sell personal data.'],
            ['Who can see it', 'Access is role-based: students see only their own records, parents only their linked children, teachers only their assigned classes, and authorised administrators manage school records. Sensitive actions are recorded in an audit log.'],
            ['Security', 'Passwords are stored as salted hashes, sessions use secure cookies, uploads are type-checked and stored privately, and access to student data is checked on the server for every request.'],
            ['Your choices', 'Parents may request a copy or correction of their child’s records by contacting the school office.'],
          ].map(([h, p]) => <div key={h}><h2 className="font-display text-xl font-bold text-navy">{h}</h2><p className="mt-2">{p}</p></div>)}
        </div>
      </section>
    </>
  );
}

export function NotFoundPage() {
  return (
    <section className="container-x flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="font-display text-6xl font-bold text-slate-300">404</p>
      <h1 className="mt-4 font-display text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-slate-600">The page you’re looking for doesn’t exist or has moved.</p>
      <Link to="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-brand hover:bg-brand-dark px-6 font-semibold text-white">Back to home</Link>
    </section>
  );
}

export { ClassCard };
