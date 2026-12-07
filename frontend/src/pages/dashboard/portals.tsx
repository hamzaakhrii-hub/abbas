import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { LuAward, LuBookOpen, LuCalendarCheck, LuClipboardCheck, LuMegaphone, LuNotebookPen, LuTriangleAlert, LuUsers, LuWallet, LuArrowRight, LuGraduationCap, LuMessageSquare, LuUser } from 'react-icons/lu';
import { useApi, useLocalState } from '../../lib/hooks';
import { Link } from '../../lib/router';
import { useAuth } from '../../lib/auth';
import { fmtDate, money, pct } from '../../lib/format';
import { StudentPhoto } from '../../components/photo';
import { Alert, Avatar, Badge, Card, EmptyState, ErrorNote, LoadingBlock, LoadingCards, PageHeader, Progress, StatCard, cx } from '../../components/ui';
import { AttendanceView, FeedbackList, FeesView, HomeworkList, MaterialsList, ReportCard, ResultsView, UpcomingClasses } from './shared';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

function Announcements({ role }: { role: string }) {
  const { data } = useApi<any[]>('/api/announcements');
  return (
    <Card title="Latest notices" icon={LuMegaphone} action={<Link to={`/${role}/notices`} className="flex items-center gap-1 text-sm font-semibold text-brand">All <LuArrowRight /></Link>}>
      <ul className="space-y-3">
        {(data ?? []).slice(0, 4).map((n) => (
          <li key={n.id} className="rounded-xl bg-mist p-3"><p className="flex items-center gap-2 text-sm font-medium">{n.is_important ? <LuTriangleAlert className="shrink-0 text-danger" /> : null}{n.title}</p><p className="mt-0.5 text-xs text-slate-500">{fmtDate(n.published_at)}</p></li>
        ))}
        {data && !data.length && <li className="text-sm text-slate-500">No notices.</li>}
      </ul>
    </Card>
  );
}

// ======================= Teacher =======================
export function TeacherHome() {
  const { user } = useAuth();
  const { data, loading, error } = useApi<any>('/api/teacher/overview');
  if (loading) return <><LoadingCards /><div className="mt-6"><LoadingBlock /></div></>;
  if (error) return <ErrorNote error={error} />;
  const classes = [...new Map(data.assignments.map((a: any) => [a.class_id, a])).values()] as any[];
  return (
    <>
      <PageHeader title={`${greet()}, ${user?.full_name}`} subtitle={`${data.profile.employee_no} · ${data.profile.specialization}`} />
      {data.attendance_pending.length > 0 && <div className="mb-6"><Alert tone="amber" icon={LuCalendarCheck}>Attendance not yet marked today for <strong>{data.attendance_pending.join(', ')}</strong>. <Link to="/teacher/attendance" className="font-semibold underline">Mark now</Link></Alert></div>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="My classes" value={classes.length} icon={LuGraduationCap} />
        <StatCard label="Subjects taught" value={data.assignments.length} icon={LuBookOpen} tone="violet" delay={60} />
        <StatCard label="Students" value={data.students_total} icon={LuUsers} tone="green" delay={120} />
        <StatCard label="Work to grade" value={data.ungraded} icon={LuNotebookPen} tone="amber" delay={180} hint={<Link to="/teacher/homework" className="font-medium text-brand">Open homework →</Link>} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <UpcomingClasses items={data.upcoming} show="class" />
        <Card title="My assignments" icon={LuClipboardCheck}>
          <ul className="space-y-2">{data.assignments.map((a: any, i: number) => <li key={i} className="flex items-center justify-between rounded-xl bg-mist px-3 py-2 text-sm"><span><strong>{a.class_name}</strong> · {a.subject}</span>{a.is_class_teacher ? <Badge tone="green">Class teacher</Badge> : <span className="text-xs text-slate-500">{a.students} students</span>}</li>)}</ul>
        </Card>
        <Card title="Attendance concerns" icon={LuTriangleAlert}>
          {!data.low_attendance.length ? <p className="text-sm text-slate-500">No students below the threshold.</p> : (
            <ul className="space-y-3">{data.low_attendance.map((s: any) => <li key={s.id}><div className="mb-1 flex justify-between text-sm"><Link to={`/teacher/students/${s.id}`} className="font-medium hover:text-brand">{s.full_name}</Link><span className="font-semibold text-danger">{pct(s.percentage)}</span></div><Progress value={s.percentage} /><p className="mt-0.5 text-xs text-slate-500">{s.class_name}</p></li>)}</ul>
          )}
        </Card>
      </div>
      <div className="mt-6"><Announcements role="teacher" /></div>
    </>
  );
}

// ======================= Student =======================
export function StudentHome() {
  const { data, loading, error } = useApi<any>('/api/student/overview');
  if (loading) return <><LoadingCards /><div className="mt-6"><LoadingBlock /></div></>;
  if (error) return <ErrorNote error={error} />;
  return <StudentOverview data={data} role="student" />;
}

function StudentOverview({ data, role }: { data: any; role: 'student' | 'parent' }) {
  const p = data.profile;
  const a = data.attendance;
  const base = `/${role}`;
  return (
    <>
      {role === 'student' && <PageHeader title={`${greet()}, ${p.full_name.split(' ')[0]}!`} subtitle={`${p.class_name} · Roll #${p.roll_no} · Session ${p.session_name}`} />}
      {!!a.below_threshold && <div className="mb-6"><Alert tone="amber" icon={LuTriangleAlert}>Attendance is <strong>{pct(a.percentage)}</strong>, below the required {a.threshold}%.</Alert></div>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Attendance" value={pct(a.percentage)} icon={LuCalendarCheck} tone={a.below_threshold ? 'red' : 'green'} hint={`${a.present_days + a.late_days} of ${a.total_days - a.leave_days} days`} />
        <StatCard label="Latest result" value={data.latest_result ? `${data.latest_result.grade} · ${pct(data.latest_result.percentage)}` : '—'} icon={LuAward} tone="violet" delay={60} hint={data.latest_result?.exam.name} />
        <StatCard label="Homework pending" value={data.homework.pending.length} icon={LuNotebookPen} tone="amber" delay={120} hint={data.homework.overdue ? <span className="text-danger">{data.homework.overdue} overdue</span> : 'Nothing overdue'} />
        <StatCard label="Fee balance" value={money(data.fees.outstanding)} icon={LuWallet} tone={data.fees.overdue ? 'red' : 'sky'} delay={180} hint={data.fees.overdue ? `${data.fees.overdue} overdue` : 'Up to date'} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card title="Upcoming homework" icon={LuNotebookPen} action={<Link to={`${base}/homework`} className="flex items-center gap-1 text-sm font-semibold text-brand">All <LuArrowRight /></Link>}>
          {!data.homework.pending.length ? <p className="text-sm text-slate-500">All caught up!</p> : (
            <ul className="space-y-2">{data.homework.pending.map((h: any) => <li key={h.id} className="rounded-xl bg-mist p-3"><p className="text-sm font-medium">{h.title}</p><p className="text-xs text-slate-500">{h.subject} · due {fmtDate(h.due_date)}</p></li>)}</ul>
          )}
        </Card>
        <UpcomingClasses items={upcomingFrom(data.timetable)} />
        <Card title="Performance" icon={LuAward} action={<Link to={`${base}/results`} className="flex items-center gap-1 text-sm font-semibold text-brand">Results <LuArrowRight /></Link>}>
          {data.trend.length === 1 && data.latest_result ? (
            <div className="flex items-center gap-5 py-4"><div className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-ice font-display text-3xl font-bold text-brand">{data.latest_result.grade}</div>
              <div className="text-sm"><p className="font-semibold">{data.latest_result.exam.name}</p><p className="text-slate-600">{pct(data.latest_result.percentage)} · {data.latest_result.remark}</p>{data.latest_result.position && <p className="text-slate-500">Position {data.latest_result.position} of {data.latest_result.class_size}</p>}</div></div>
          ) : data.trend.length ? (
            <ul className="space-y-2 text-sm">{data.trend.map((t: any) => <li key={t.exam} className="flex justify-between rounded-lg bg-mist px-3 py-2"><span>{t.exam}</span><strong>{pct(t.percentage)}</strong></li>)}</ul>
          ) : <EmptyState icon={LuAward} title="No results yet" />}
        </Card>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Card title="My class" icon={LuUser}>
          <dl className="space-y-2.5 text-sm">
            {[['Class', p.class_name], ['Roll number', `#${p.roll_no}`], ['Admission no.', p.admission_no], ['Class teacher', p.class_teacher?.full_name ?? '—'], ['Room', p.room ?? '—']].map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
        </Card>
        <Announcements role={role} />
      </div>
    </>
  );
}

function upcomingFrom(slots: any[]) {
  const now = new Date();
  const wd = ((now.getDay() + 6) % 7) + 1;
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const key = (s: any) => ((s.day_of_week - wd + 7) % 7) * 10000 + (s.day_of_week === wd && s.end_time <= hm ? 70000 : 0) + Number(s.start_time.replace(':', ''));
  return [...slots].sort((a, b) => key(a) - key(b)).slice(0, 4).map((s) => ({ ...s, is_today: s.day_of_week === wd && s.end_time > hm, is_now: s.day_of_week === wd && s.start_time <= hm && s.end_time > hm }));
}

export function StudentDataPage({ kind }: { kind: 'attendance' | 'results' | 'homework' | 'fees' | 'materials' }) {
  const { data, loading, error, reload } = useApi<any>(`/api/student/${kind === 'homework' ? 'assignments' : kind}`);
  const titles = { attendance: ['Attendance', 'Your attendance record for this session.'], results: ['Examination results', 'Published report cards and performance.'], homework: ['Homework & assignments', 'Submit work before the due date.'], fees: ['Fee status', 'Your fee records and payments.'], materials: ['Study materials', 'Notes and worksheets shared by your teachers.'] }[kind];
  return (
    <>
      <PageHeader title={titles[0]} subtitle={titles[1]} />
      <ErrorNote error={error} onRetry={reload} />
      {loading || !data ? <LoadingBlock rows={6} /> : kind === 'attendance' ? <AttendanceView data={data} /> : kind === 'results' ? <ResultsView results={data} /> : kind === 'homework' ? <HomeworkList items={data} canSubmit onChanged={reload} /> : kind === 'fees' ? <FeesView data={data} /> : <MaterialsList items={data} />}
    </>
  );
}

export function StudentProfilePage() {
  const { data, loading } = useApi<any>('/api/student/profile');
  if (loading || !data) return <LoadingBlock />;
  return (
    <>
      <PageHeader title="My profile" subtitle="Contact the school office to correct any details." />
      <Card>
        <div className="flex flex-col gap-6 sm:flex-row">
          <div className="flex flex-col items-center gap-2 sm:w-48"><StudentPhoto name={data.full_name} url={data.photo_url} className="h-[134px] w-[110px] rounded-2xl border border-slate-200 bg-slate-50" /><p className="text-center font-display font-semibold">{data.full_name}</p><Badge>{data.class_name}</Badge></div>
          <dl className="grid flex-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {[['Admission no.', data.admission_no], ['Roll number', `#${data.roll_no}`], ['Session', data.session_name], ['Date of birth', fmtDate(data.date_of_birth)], ['Gender', data.gender], ['Username', data.username],
              ['Guardian', data.guardian_name], ['Guardian phone', data.guardian_phone], ['Class teacher', data.class_teacher?.full_name ?? '—'], ['Address', data.address]].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium capitalize-first">{v}</dd></div>))}
          </dl>
        </div>
      </Card>
      <p className="mt-4 text-sm"><Link to="/student/password" className="font-medium text-brand">Change password →</Link></p>
    </>
  );
}

// ======================= Parent =======================
const ChildCtx = createContext<{ childId: number | null; children: any[] }>({ childId: null, children: [] });
export const useChild = () => useContext(ChildCtx);

export function ParentShell({ children }: { children: ReactNode }) {
  const { data, loading } = useApi<any[]>('/api/parent/children');
  const [childId, setChildId] = useLocalState<number | null>('aps.parent.child', null);
  useEffect(() => { if (data?.length && !data.some((c) => c.id === childId)) setChildId(data[0].id); }, [data, childId, setChildId]);
  if (loading) return <LoadingBlock />;
  if (!data?.length) return <Card><EmptyState icon={LuUsers} title="No children linked yet" message="Please contact the school office to link your child to this account." /></Card>;
  return (
    <ChildCtx.Provider value={{ childId, children: data }}>
      <div className="mb-6 flex flex-wrap gap-3">
        {data.map((c) => (
          <button key={c.id} onClick={() => setChildId(c.id)} aria-pressed={childId === c.id}
            className={cx('flex items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left transition', childId === c.id ? 'border-sky shadow-[var(--shadow-soft)] ring-2 ring-sky/30' : 'border-slate-200 hover:border-sky')}>
            {c.photo_url ? <img src={c.photo_url} alt="" className="size-8 shrink-0 rounded-full object-cover" /> : <Avatar name={c.full_name} size="sm" />}
            <span><span className="block text-sm font-semibold">{c.full_name}</span><span className="text-xs text-slate-500">{c.class_name} · #{c.roll_no} · {pct(c.attendance_pct, 0)} attendance</span></span>
          </button>
        ))}
      </div>
      {childId && <div key={childId} className="page-enter">{children}</div>}
    </ChildCtx.Provider>
  );
}

export function ParentHome() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title={`${greet()}, ${user?.full_name}`} subtitle="Your children’s progress at a glance." />
      <ParentShell><ParentOverview /></ParentShell>
    </>
  );
}

function ParentOverview() {
  const { childId } = useChild();
  const { data, loading, error } = useApi<any>(`/api/parent/children/${childId}/overview`);
  if (loading) return <LoadingCards />;
  if (error) return <ErrorNote error={error} />;
  return <StudentOverview data={data} role="parent" />;
}

export function ParentDataPage({ kind }: { kind: 'attendance' | 'results' | 'homework' | 'fees' | 'feedback' }) {
  const titles = { attendance: 'Attendance', results: 'Examination results', homework: 'Homework', fees: 'Fee status', feedback: 'Teacher feedback' }[kind];
  return (<><PageHeader title={titles} subtitle="Select a child to view their records." /><ParentShell><ParentData kind={kind} /></ParentShell></>);
}

function ParentData({ kind }: { kind: 'attendance' | 'results' | 'homework' | 'fees' | 'feedback' }) {
  const { childId } = useChild();
  const { data, loading, error } = useApi<any>(`/api/parent/children/${childId}/${kind === 'homework' ? 'assignments' : kind}`);
  if (loading || !data) return error ? <ErrorNote error={error} /> : <LoadingBlock rows={6} />;
  if (kind === 'attendance') return <AttendanceView data={data} />;
  if (kind === 'results') return <ResultsView results={data} />;
  if (kind === 'homework') return <HomeworkList items={data} />;
  if (kind === 'fees') return <FeesView data={data} />;
  return <FeedbackList items={data} />;
}

export { ReportCard, LuMessageSquare };
