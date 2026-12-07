// Views shared by several portals (student, parent, teacher, admin).
import { useMemo, useState } from 'react';
import { LuAward, LuBookOpen, LuCalendarDays, LuCircleCheck, LuClock, LuDownload, LuFileText, LuKeyRound, LuMegaphone, LuMessageSquare, LuPin, LuPrinter, LuSend, LuTrendingUp, LuUser, LuWallet, LuTriangleAlert, LuCircleX, LuMapPin } from 'react-icons/lu';
import { StudentPhoto, PhotoControls } from '../../components/photo';
import { useAuth } from '../../lib/auth';
import { Link } from '../../lib/router';
import { useApi, useForm } from '../../lib/hooks';
import { download, post } from '../../lib/api';
import { fmtDate, fmtDateTime, money, pct, timeAgo, titleCase } from '../../lib/format';
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorNote, Input, LoadingBlock, Modal, PageHeader, Progress, StatCard, StatusBadge, Table, Tabs, Textarea, cx, useAction, useToast } from '../../components/ui';
import { DAYS } from '../../../../shared/school';
import { passwordProblem } from '../../../../shared/validation';
import { CATEGORY_LABEL } from '../public/sections';

// ---------------- Profile & password ----------------
export function ProfilePage() {
  const { user } = useAuth();
  const toast = useToast();
  const f = useForm({ current_password: '', new_password: '', confirm: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = passwordProblem(f.values.new_password);
    if (p) return f.setErrors({ new_password: p });
    if (f.values.new_password !== f.values.confirm) return f.setErrors({ confirm: 'Passwords do not match.' });
    try { await f.submit((v) => post('/api/auth/change-password', v)); toast('Password changed. Other sessions were signed out.'); f.reset(); }
    catch (err: any) { toast(err.message, 'error'); }
  };
  if (!user) return null;
  return (
    <>
      <PageHeader title="My profile" subtitle="Your account details and password." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card title="Account" icon={LuUser}>
          <div className="flex items-center gap-4"><Avatar name={user.full_name} size="lg" /><div><p className="font-display text-lg font-semibold">{user.full_name}</p><Badge className="capitalize">{user.role}</Badge></div></div>
          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Username</dt><dd className="font-medium">{user.username}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Email</dt><dd className="font-medium">{user.email ?? '—'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Phone</dt><dd className="font-medium">{user.phone ?? '—'}</dd></div>
          </dl>
          <p className="mt-6 text-xs text-slate-500">To change your name or contact details, please contact the school office.</p>
        </Card>
        <Card title="Change password" icon={LuKeyRound}>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Input label="Current password" type="password" autoComplete="current-password" {...f.bind('current_password')} />
            <Input label="New password" type="password" autoComplete="new-password" hint="At least 8 characters with letters and numbers." {...f.bind('new_password')} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" {...f.bind('confirm')} />
            <Button type="submit" loading={f.busy}>Update password</Button>
          </form>
        </Card>
      </div>
    </>
  );
}

// ---------------- Announcements feed ----------------
export function NoticesFeed() {
  const { data, loading, error, reload } = useApi<any[]>('/api/announcements');
  const [cat, setCat] = useState('all');
  const list = (data ?? []).filter((n) => cat === 'all' || n.category === cat);
  return (
    <>
      <PageHeader title="Notices & announcements" subtitle="Latest updates from the school." />
      <div className="mb-5"><Tabs value={cat} onChange={setCat} tabs={[{ id: 'all', label: 'All' }, ...Object.entries(CATEGORY_LABEL).map(([id, label]) => ({ id, label }))]} /></div>
      <ErrorNote error={error} onRetry={reload} />
      {loading ? <LoadingBlock /> : !list.length ? <Card><EmptyState icon={LuMegaphone} title="No notices yet" /></Card> : (
        <div className="space-y-4">
          {list.map((n, i) => (
            <article key={n.id} className={cx('card page-enter p-5', n.is_important && 'border-l-4 border-l-danger')} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={n.is_important ? 'red' : 'sky'}>{CATEGORY_LABEL[n.category] ?? n.category}</Badge>
                {n.audience !== 'all' && <Badge tone="slate">For {n.audience}</Badge>}
                {!!n.is_pinned && <span className="flex items-center gap-1 text-xs font-medium text-warning"><LuPin /> Pinned</span>}
                <span className="ml-auto text-xs text-slate-500">{timeAgo(n.published_at)}</span>
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold">{n.title}</h3>
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-600">{n.body}</p>
              {n.event_date && <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-mist px-2.5 py-1 text-xs font-medium text-brand"><LuCalendarDays /> {fmtDate(n.event_date)}</p>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

// ---------------- Timetable ----------------
const PALETTE = ['bg-sky-50 border-sky-200 text-sky-800', 'bg-indigo-50 border-indigo-200 text-indigo-800', 'bg-emerald-50 border-emerald-200 text-emerald-800', 'bg-amber-50 border-amber-200 text-amber-800', 'bg-rose-50 border-rose-200 text-rose-800', 'bg-violet-50 border-violet-200 text-violet-800', 'bg-cyan-50 border-cyan-200 text-cyan-800', 'bg-lime-50 border-lime-200 text-lime-800', 'bg-orange-50 border-orange-200 text-orange-800'];
const colorFor = (s: string) => PALETTE[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

export function TimetableGrid({ slots, show = 'teacher', onSlotClick }: { slots: any[]; show?: 'teacher' | 'class' | 'both'; onSlotClick?: (s: any) => void }) {
  const times = [...new Set(slots.map((s) => `${s.start_time}-${s.end_time}`))].sort();
  const todayDow = ((new Date().getDay() + 6) % 7) + 1;
  if (!slots.length) return <EmptyState icon={LuCalendarDays} title="No timetable yet" message="Periods will appear here once the timetable is published." />;
  return (
    <div className="table-wrap bg-white">
      <table className="w-full min-w-[820px] border-collapse text-sm">
        <thead><tr><th className="sticky left-0 w-24 bg-slate-50 px-3 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Time</th>
          {[1, 2, 3, 4, 5, 6].map((d) => <th key={d} className={cx('px-2 py-3 text-xs font-semibold uppercase', d === todayDow ? 'bg-ice text-brand' : 'bg-slate-50 text-slate-500')}>{DAYS[d]}</th>)}</tr></thead>
        <tbody>
          {times.map((t) => (
            <tr key={t} className="border-t border-slate-100">
              <td className="sticky left-0 bg-white px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-500">{t.replace('-', ' – ')}</td>
              {[1, 2, 3, 4, 5, 6].map((d) => {
                const cell = slots.filter((s) => s.day_of_week === d && `${s.start_time}-${s.end_time}` === t);
                return (
                  <td key={d} className={cx('p-1.5 align-top', d === todayDow && 'bg-sky-50/40')}>
                    {cell.map((s) => (
                      <button key={s.id} onClick={() => onSlotClick?.(s)} disabled={!onSlotClick} className={cx('mb-1 block w-full rounded-xl border px-2.5 py-2 text-left transition last:mb-0', colorFor(s.subject), onSlotClick && ' hover:shadow-md')}>
                        <span className="block text-[13px] leading-tight font-semibold">{s.subject}</span>
                        <span className="block text-[11px] opacity-80">{show === 'class' ? s.class_name : show === 'both' ? `${s.class_name} · ${s.teacher ?? '—'}` : s.teacher ?? ''}{s.room ? ` · ${s.room}` : ''}</span>
                      </button>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function UpcomingClasses({ items, show = 'teacher' }: { items: any[]; show?: 'teacher' | 'class' }) {
  return (
    <Card title="Upcoming classes" icon={LuClock}>
      {!items.length ? <p className="text-sm text-slate-500">No upcoming periods.</p> : (
        <ul className="space-y-2.5">
          {items.map((s) => (
            <li key={s.id} className={cx('flex items-center gap-3 rounded-xl border p-3', s.is_now ? 'border-sky bg-ice' : 'border-slate-100')}>
              <div className="w-16 shrink-0 text-center"><p className="text-xs text-slate-500">{s.is_today ? 'Today' : DAYS[s.day_of_week].slice(0, 3)}</p><p className="font-display text-sm font-bold">{s.start_time}</p></div>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.subject}</p><p className="truncate text-xs text-slate-500">{show === 'class' ? s.class_name : s.teacher}{s.room && ` · ${s.room}`}</p></div>
              {s.is_now && <Badge tone="green">Now</Badge>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function MyTimetablePage({ show }: { show: 'teacher' | 'class' }) {
  const { data, loading, error } = useApi<{ slots: any[]; upcoming: any[] }>('/api/timetable/me');
  return (
    <>
      <PageHeader title="Timetable" subtitle="Your weekly class schedule. Today’s column is highlighted." actions={<Button variant="outline" icon={LuPrinter} onClick={() => window.print()}>Print</Button>} />
      <ErrorNote error={error} />
      {loading ? <LoadingBlock rows={6} /> : <TimetableGrid slots={data?.slots ?? []} show={show} />}
    </>
  );
}

// ---------------- Report card ----------------
export function ReportCard({ card }: { card: any }) {
  return (
    <div className="print-card rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-t-2xl bg-brand hover:bg-brand-dark px-6 py-5 text-white">
        <div><p className="font-display text-lg font-bold">Abbas Public School</p><p className="text-sm text-sky-100">Report Card · {card.exam.name} · Session {card.student.session}</p></div>
        <div className="text-right"><p className="font-display text-3xl font-extrabold">{card.grade}</p><p className="text-xs text-sky-100">{card.remark}</p></div>
      </div>
      <div className="grid gap-3 border-b border-slate-100 px-6 py-4 text-sm sm:grid-cols-4">
        <div><p className="text-xs text-slate-500">Student</p><p className="font-semibold">{card.student.full_name}</p></div>
        <div><p className="text-xs text-slate-500">Class / Roll</p><p className="font-semibold">{card.student.class_name} · #{card.student.roll_no}</p></div>
        <div><p className="text-xs text-slate-500">Admission no.</p><p className="font-semibold">{card.student.admission_no}</p></div>
        <div><p className="text-xs text-slate-500">Position</p><p className="font-semibold">{card.position ? `${card.position} of ${card.class_size}` : '—'}</p></div>
      </div>
      <div className="overflow-x-auto px-2 py-2">
        <table className="w-full min-w-[480px] text-sm">
          <thead><tr className="text-left text-xs text-slate-500 uppercase"><th className="px-4 py-2">Subject</th><th className="px-4 py-2 text-right">Marks</th><th className="px-4 py-2 text-right">Max</th><th className="px-4 py-2 text-right">%</th><th className="px-4 py-2 text-center">Grade</th></tr></thead>
          <tbody>
            {card.subjects.map((s: any) => (
              <tr key={s.subject_id} className="border-t border-slate-100">
                <td className="px-4 py-2 font-medium">{s.subject}</td>
                <td className="px-4 py-2 text-right">{s.marks_obtained ?? <span className="text-slate-400">—</span>}</td>
                <td className="px-4 py-2 text-right text-slate-500">{s.max_marks}</td>
                <td className="px-4 py-2 text-right">{s.percentage == null ? '—' : pct(s.percentage)}</td>
                <td className="px-4 py-2 text-center">{s.grade ? <Badge tone={s.grade === 'F' ? 'red' : s.grade.startsWith('A') ? 'green' : 'sky'}>{s.grade}</Badge> : '—'}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-200 font-semibold"><td className="px-4 py-3">Total</td><td className="px-4 py-3 text-right">{card.total_obtained}</td><td className="px-4 py-3 text-right">{card.total_max}</td><td className="px-4 py-3 text-right">{pct(card.percentage)}</td><td className="px-4 py-3 text-center">{card.grade}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2 border-t border-slate-100 px-6 py-4 text-sm text-slate-600">
        <span>Attendance: <strong>{card.attendance_percentage == null ? '—' : pct(card.attendance_percentage)}</strong></span>
        {!card.complete && <span className="text-warning">Some subjects are not yet marked.</span>}
        {card.exam.status !== 'published' && <span className="font-medium text-warning">Provisional — not yet published</span>}
        <span className="ml-auto">Class teacher’s signature: ____________</span>
      </div>
    </div>
  );
}

export function ReportCardModal({ card, onClose }: { card: any | null; onClose: () => void }) {
  return (
    <Modal open={!!card} onClose={onClose} title="Report card" size="lg" footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button icon={LuPrinter} onClick={() => window.print()}>Print / Save PDF</Button></>}>
      {card && <div id="print-area"><ReportCard card={card} /></div>}
    </Modal>
  );
}

export function ResultsView({ results }: { results: any[] }) {
  const [open, setOpen] = useState<any>(null);
  if (!results.length) return <Card><EmptyState icon={LuAward} title="No published results yet" message="Report cards appear here as soon as the school publishes them." /></Card>;
  const latest = results[results.length - 1];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Latest result" value={pct(latest.percentage)} icon={LuAward} hint={latest.exam.name} />
        <StatCard label="Grade" value={latest.grade} icon={LuCircleCheck} tone="green" hint={latest.remark} delay={60} />
        <StatCard label="Class position" value={latest.position ? `${latest.position} / ${latest.class_size}` : '—'} icon={LuTrendingUp} tone="violet" delay={120} />
        <StatCard label="Exams published" value={results.length} icon={LuFileText} tone="amber" delay={180} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[...results].reverse().map((r) => (
          <Card key={r.exam.id} title={r.exam.name} icon={LuAward} action={<Button size="sm" variant="secondary" onClick={() => setOpen(r)}>View report card</Button>}>
            <div className="flex items-center gap-5">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-ice font-display text-2xl font-bold text-brand">{r.grade}</div>
              <div className="text-sm">
                <p><strong>{r.total_obtained}</strong> / {r.total_max} marks · <strong>{pct(r.percentage)}</strong></p>
                <p className="text-slate-500">{r.remark}{r.position && ` · Position ${r.position} of ${r.class_size}`}</p>
                <p className="mt-1 text-xs text-slate-400">Published {fmtDate(r.exam.published_at)}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>
      <ReportCardModal card={open} onClose={() => setOpen(null)} />
    </div>
  );
}

// ---------------- Attendance ----------------
export function AttendanceView({ data }: { data: any }) {
  const s = data.summary;
  const [month, setMonth] = useState<string>('');
  const months = useMemo(() => [...new Set<string>(data.records.map((r: any) => r.date.slice(0, 7)))], [data]);
  const shown = data.records.filter((r: any) => !month || r.date.startsWith(month));
  const icon = { present: LuCircleCheck, absent: LuCircleX, late: LuClock, leave: LuCalendarDays } as Record<string, any>;
  return (
    <div className="space-y-6">
      {s.below_threshold ? <Alert tone="amber" icon={LuTriangleAlert}>Attendance is <strong>{pct(s.percentage)}</strong>, below the school requirement of {data.threshold}%. Please contact the class teacher.</Alert> : null}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Attendance" value={pct(s.percentage)} icon={LuTrendingUp} tone={s.percentage >= data.threshold ? 'green' : 'red'} hint={`Required: ${data.threshold}%`} />
        <StatCard label="Present" value={s.present_days} icon={LuCircleCheck} tone="sky" hint={`of ${s.total_days} school days`} delay={60} />
        <StatCard label="Absent" value={s.absent_days} icon={LuCircleX} tone="red" delay={120} />
        <StatCard label="Late / Leave" value={`${s.late_days} / ${s.leave_days}`} icon={LuClock} tone="amber" delay={180} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card title="Month by month" icon={LuCalendarDays}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Month</th><th className="pb-2 text-right font-medium">Days</th><th className="pb-2 text-right font-medium">Absent</th><th className="pb-2 text-right font-medium">Attendance</th></tr></thead>
            <tbody>
              {(data.monthly ?? []).map((m: any) => (
                <tr key={m.month} className="border-t border-slate-100">
                  <td className="py-2">{new Date(m.month + '-01').toLocaleString('en', { month: 'long', year: 'numeric' })}</td>
                  <td className="py-2 text-right">{m.total}</td><td className="py-2 text-right">{m.absent}</td>
                  <td className="py-2 text-right font-semibold">{m.total ? Math.round((m.attended / m.total) * 100) : 0}%</td>
                </tr>
              ))}
              {!(data.monthly ?? []).length && <tr><td className="py-3 text-slate-500">No records yet.</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card title="Daily record" icon={LuClock} action={
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="input select-input h-9 w-auto py-1 text-xs" aria-label="Filter month">
            <option value="">All months</option>{months.map((m) => <option key={m} value={m}>{new Date(m + '-01').toLocaleString('en', { month: 'long', year: 'numeric' })}</option>)}
          </select>}>
          <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {!shown.length && <li className="text-sm text-slate-500">No records.</li>}
            {shown.map((r: any) => { const I = icon[r.status]; return (
              <li key={r.date} className="flex items-center justify-between rounded-xl bg-mist px-3 py-2 text-sm"><span className="flex items-center gap-2"><I className={cx(r.status === 'present' ? 'text-success' : r.status === 'absent' ? 'text-danger' : 'text-warning')} />{fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><StatusBadge status={r.status} /></li>
            ); })}
          </ul>
        </Card>
      </div>
    </div>
  );
}

// ---------------- Fees ----------------
export function FeesView({ data }: { data: any }) {
  return (
    <div className="space-y-6">
      {data.overdue > 0 && <Alert tone="red" icon={LuTriangleAlert}>{data.overdue} fee record(s) are overdue. Please clear the balance at the school office to avoid late charges.</Alert>}
      {data.records.some((r: any) => r.status !== 'paid') && <Alert icon={LuFileText}>Download your fee challan below, print it, and pay at the bank or the school office before the due date.</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Outstanding balance" value={money(data.outstanding)} icon={LuWallet} tone={data.outstanding > 0 ? 'amber' : 'green'} />
        <StatCard label="Total paid" value={money(data.payments.reduce((a: number, p: any) => a + p.amount, 0))} icon={LuCircleCheck} tone="green" delay={60} />
        <StatCard label="Overdue records" value={data.overdue} icon={LuTriangleAlert} tone={data.overdue ? 'red' : 'sky'} delay={120} />
      </div>
      <Card title="Fee records" icon={LuWallet} padded={false}>
        <Table head={['Fee', 'Due date', 'Amount', 'Paid', 'Balance', 'Status', 'Challan']} empty={!data.records.length}>
          {data.records.map((r: any) => (
            <tr key={r.id}><td className="font-medium">{r.title}</td><td>{fmtDate(r.due_date)}</td><td>{money(r.amount - r.discount)}</td><td>{money(r.amount_paid)}</td><td className="font-semibold">{money(r.balance)}</td><td><StatusBadge status={r.status} /></td>
              <td><Link to={`/challan/${r.id}`} className={cx('inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap', r.status === 'paid' ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-brand text-white hover:bg-brand-dark')}><LuDownload /> {r.status === 'paid' ? 'Receipt copy' : 'Download challan'}</Link></td></tr>
          ))}
        </Table>
      </Card>
      <Card title="Payment history" icon={LuFileText} padded={false}>
        <Table head={['Receipt', 'Fee', 'Date', 'Method', 'Amount', '']} empty={!data.payments.length}>
          {data.payments.map((p: any) => <tr key={p.id}><td className="font-mono text-xs">{p.receipt_no}</td><td>{p.title}</td><td>{fmtDate(p.paid_on)}</td><td>{titleCase(p.method)}</td><td className="font-semibold">{money(p.amount)}</td><td><Link to={`/receipt/${p.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"><LuPrinter /> Receipt</Link></td></tr>)}
        </Table>
      </Card>
    </div>
  );
}

// ---------------- Homework (student & parent) ----------------
export function HomeworkList({ items, canSubmit, onChanged }: { items: any[]; canSubmit?: boolean; onChanged?: () => void }) {
  const [tab, setTab] = useState<'pending' | 'overdue' | 'done'>('pending');
  const [active, setActive] = useState<any>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const groups = { pending: items.filter((i) => i.state === 'pending'), overdue: items.filter((i) => i.state === 'overdue'), done: items.filter((i) => i.state === 'submitted' || i.state === 'graded') };
  const list = groups[tab];
  const daysLeft = (d: string) => Math.ceil((new Date(d + 'T23:59:59').getTime() - Date.now()) / 86400000);
  const submit = async () => {
    if (answer.trim().length < 5) return toast('Write at least a few words before submitting.', 'error');
    setBusy(true);
    try { const r = await post(`/api/student/assignments/${active.id}/submit`, { content: answer }); toast(r.late ? 'Submitted (marked late).' : 'Homework submitted!'); setActive(null); onChanged?.(); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'pending', label: 'Upcoming', count: groups.pending.length }, { id: 'overdue', label: 'Overdue', count: groups.overdue.length }, { id: 'done', label: 'Submitted', count: groups.done.length }]} /></div>
      {!list.length ? <Card><EmptyState icon={LuBookOpen} title={tab === 'overdue' ? 'Nothing overdue — great job!' : 'Nothing here'} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((h, i) => {
            const dl = daysLeft(h.due_date);
            return (
              <article key={h.id} className="card card-hover page-enter flex flex-col p-5" style={{ animationDelay: `${i * 40}ms` }}>
                <div className="flex items-center gap-2"><Badge>{h.subject}</Badge><Badge tone="slate">{titleCase(h.kind)}</Badge><span className="ml-auto"><StatusBadge status={h.state} /></span></div>
                <h3 className="mt-3 font-display font-semibold">{h.title}</h3>
                <p className="mt-1 line-clamp-3 text-sm text-slate-600">{h.description}</p>
                <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className={cx('flex items-center gap-1 rounded-lg px-2 py-1', h.state === 'overdue' ? 'bg-red-50 text-danger' : dl <= 1 && h.state === 'pending' ? 'bg-amber-50 text-warning' : 'bg-mist')}><LuCalendarDays /> Due {fmtDate(h.due_date)}{h.state === 'pending' && ` · ${dl <= 0 ? 'today' : dl === 1 ? 'tomorrow' : `${dl} days left`}`}</span>
                  {h.teacher && <span>{h.teacher}</span>}
                </div>
                {h.state === 'graded' && <div className="mt-3 rounded-xl bg-green-50 p-3 text-sm"><strong className="text-success">{h.marks}/{h.max_marks}</strong>{h.feedback && <span className="text-slate-600"> · “{h.feedback}”</span>}</div>}
                {h.submitted_at && h.state !== 'graded' && <p className="mt-3 text-xs text-slate-500">Submitted {fmtDateTime(h.submitted_at)}{h.is_late ? ' (late)' : ''}</p>}
                {canSubmit && h.state !== 'graded' && (
                  <div className="mt-auto pt-4"><Button size="sm" variant={h.state === 'submitted' ? 'outline' : 'primary'} icon={LuSend} onClick={() => { setActive(h); setAnswer(h.content ?? ''); }}>{h.state === 'submitted' ? 'Edit submission' : 'Submit work'}</Button></div>
                )}
              </article>
            );
          })}
        </div>
      )}
      <Modal open={!!active} onClose={() => setActive(null)} title={active?.title ?? ''} footer={<><Button variant="outline" onClick={() => setActive(null)}>Cancel</Button><Button loading={busy} icon={LuSend} onClick={submit}>Submit</Button></>}>
        <p className="text-sm text-slate-600">{active?.description}</p>
        {active?.state === 'overdue' && <div className="mt-3"><Alert tone="amber">The due date has passed. Your submission will be marked late.</Alert></div>}
        <Textarea className="mt-4" label="Your answer" rows={8} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer or describe the work you completed…" />
      </Modal>
    </>
  );
}

export function FeedbackList({ items }: { items: any[] }) {
  if (!items.length) return <Card><EmptyState icon={LuMessageSquare} title="No feedback yet" message="Teacher comments will appear here." /></Card>;
  return (
    <div className="space-y-4">
      {items.map((f, i) => (
        <div key={f.id} className="card page-enter flex gap-4 p-5" style={{ animationDelay: `${i * 50}ms` }}>
          <Avatar name={f.teacher} />
          <div className="flex-1"><p className="font-semibold">{f.teacher} {f.subject && <Badge className="ml-1">{f.subject}</Badge>}</p><p className="mt-1.5 text-sm leading-relaxed text-slate-600">{f.comment}</p><p className="mt-2 text-xs text-slate-400">{fmtDate(f.created_at)}</p></div>
        </div>
      ))}
    </div>
  );
}

export function MaterialsList({ items }: { items: any[] }) {
  const act = useAction();
  if (!items.length) return <Card><EmptyState icon={LuFileText} title="No study materials yet" /></Card>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((m) => (
        <div key={m.id} className="card card-hover flex flex-col p-5">
          <div className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-xl text-danger"><LuFileText /></span><div className="min-w-0"><p className="font-semibold">{m.title}</p><p className="text-xs text-slate-500">{m.subject}{m.class_name && ` · ${m.class_name}`}</p></div></div>
          {m.description && <p className="mt-3 text-sm text-slate-600">{m.description}</p>}
          <div className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-500"><span>{m.uploaded_by} · {fmtDate(m.created_at)}</span>
            <Button size="sm" variant="secondary" icon={LuDownload} onClick={() => act(() => download(`/api/materials/${m.id}/download`, m.file_name))}>Download</Button></div>
        </div>
      ))}
    </div>
  );
}

/** Full student report used by admins and teachers. */
export function StudentDetail({ id, back }: { id: number; back: string }) {
  const { data, loading, error } = useApi<any>(`/api/staff/students/${id}`);
  const [tab, setTab] = useState('overview');
  const [card, setCard] = useState<any>(null);
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const { user: me } = useAuth();
  if (loading) return <LoadingBlock rows={8} />;
  if (error || !data) return <ErrorNote error={error ?? { message: 'Not found' }} />;
  const p = data.profile;
  const latest = data.results.filter((r: any) => r.subjects.some((s: any) => s.marks_obtained != null)).slice(-1)[0];
  return (
    <>
      <PageHeader title={p.full_name} subtitle={`${p.class_name} · Roll #${p.roll_no} · ${p.admission_no}`} actions={<><a href={back} onClick={(e) => { e.preventDefault(); history.back(); }} className="text-sm font-medium text-brand">← Back</a><Button variant="outline" icon={LuPrinter} onClick={() => window.print()}>Print report</Button></>} />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'attendance', label: 'Attendance' }, { id: 'results', label: 'Results' }, { id: 'homework', label: 'Homework' }, ...(data.fees ? [{ id: 'fees', label: 'Fees' }] : []), { id: 'feedback', label: 'Feedback' }]} /></div>
      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Profile" icon={LuUser} className="lg:col-span-1">
            <div className="mb-4 flex items-center gap-4">
              <StudentPhoto name={p.full_name} url={photo === undefined ? p.photo_url : photo} className="h-[110px] w-[90px] shrink-0 rounded-xl border border-slate-200 bg-slate-50" />
              <div className="space-y-1.5"><p className="font-semibold">{p.full_name}</p><StatusBadge status={p.is_active ? 'active' : 'inactive'} />
                {me?.role === 'admin' && <div><PhotoControls studentId={p.id} hasPhoto={!!(photo === undefined ? p.photo_url : photo)} onChange={setPhoto} /></div>}
              </div>
            </div>
            <dl className="space-y-2.5 text-sm">
              {[['Username', p.username], ['Date of birth', fmtDate(p.date_of_birth)], ['Gender', titleCase(p.gender)], ['Guardian', p.guardian_name], ['Guardian phone', p.guardian_phone], ['Class teacher', p.class_teacher?.full_name ?? '—'], ['Enrolled', fmtDate(p.enrolled_on)]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>))}
              <div className="flex gap-2 pt-1 text-slate-600"><LuMapPin className="mt-0.5 shrink-0" />{p.address || '—'}</div>
            </dl>
          </Card>
          <div className="space-y-6 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Attendance" value={pct(data.attendance.summary.percentage)} icon={LuCalendarDays} tone={data.attendance.summary.below_threshold ? 'red' : 'green'} />
              <StatCard label="Latest exam" value={latest ? pct(latest.percentage) : '—'} icon={LuAward} hint={latest?.exam.name} delay={60} />
              <StatCard label="Fee balance" value={data.fees ? money(data.fees.outstanding) : '—'} icon={LuWallet} tone="amber" delay={120} />
            </div>
            {latest && <ReportCard card={latest} />}
          </div>
        </div>
      )}
      {tab === 'attendance' && <AttendanceView data={data.attendance} />}
      {tab === 'results' && (
        <div className="space-y-4">{data.results.map((r: any) => (
          <Card key={r.exam.id} title={r.exam.name} action={<div className="flex items-center gap-2"><StatusBadge status={r.exam.status} /><Button size="sm" variant="secondary" onClick={() => setCard(r)}>Report card</Button></div>}>
            <div className="flex flex-wrap gap-6 text-sm"><span>Total <strong>{r.total_obtained}/{r.total_max}</strong></span><span>Percentage <strong>{pct(r.percentage)}</strong></span><span>Grade <strong>{r.grade}</strong></span><span>Position <strong>{r.position ?? '—'}</strong></span></div>
            <div className="mt-3"><Progress value={r.percentage} /></div>
          </Card>))}
          {!data.results.length && <Card><EmptyState title="No examinations yet" /></Card>}
        </div>
      )}
      {tab === 'homework' && <HomeworkList items={data.assignments} />}
      {tab === 'fees' && data.fees && <FeesView data={data.fees} />}
      {tab === 'feedback' && <FeedbackList items={data.feedback} />}
      <ReportCardModal card={card} onClose={() => setCard(null)} />
    </>
  );
}
