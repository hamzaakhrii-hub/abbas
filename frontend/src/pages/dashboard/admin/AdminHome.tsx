import { LuActivity, LuArrowRight, LuCalendarCheck, LuClipboardCheck, LuGraduationCap, LuMegaphone, LuSchool, LuUserPlus, LuUsers, LuWallet, LuTriangleAlert, LuMail, LuZap } from 'react-icons/lu';
import { useApi } from '../../../lib/hooks';
import { Link } from '../../../lib/router';
import { useAuth } from '../../../lib/auth';
import { fmtDate, money, timeAgo, titleCase } from '../../../lib/format';
import { Alert, Card, ErrorNote, LoadingCards, PageHeader, StatCard, StatusBadge, Skeleton } from '../../../components/ui';

export function AdminHome() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi<any>('/api/admin/overview');
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const s = data?.stats;
  return (
    <>
      <PageHeader title={`${greet}, ${user?.full_name.split(' ')[0]}`} subtitle={data ? `Academic session ${data.session.name} · ${fmtDate(new Date().toISOString().slice(0, 10), { weekday: 'long', day: 'numeric', month: 'long' })}` : 'Loading school overview…'}
        actions={<>
          <Link to="/admin/announcements?new=1" className="inline-flex h-10 items-center gap-2 rounded-xl bg-ice px-4 text-sm font-semibold text-brand hover:bg-sky-100"><LuMegaphone /> New notice</Link>
          <Link to="/admin/students?new=1" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand hover:bg-brand-dark px-4 text-sm font-semibold text-white shadow"><LuUserPlus /> Add student</Link>
        </>} />
      <ErrorNote error={error} onRetry={reload} />
      {loading || !s ? <><LoadingCards n={6} /><div className="mt-6 grid gap-6 lg:grid-cols-3"><Skeleton className="h-72" /><Skeleton className="h-72" /><Skeleton className="h-72" /></div></> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-6">
            <StatCard label="Total Students" value={s.students.toLocaleString()} icon={LuUsers} delay={0} />
            <StatCard label="Total Teachers" value={s.teachers} icon={LuGraduationCap} tone="violet" delay={50} />
            <StatCard label="Total Classes" value={s.classes} icon={LuSchool} tone="navy" delay={100} />
            <StatCard label="Pending Admissions" value={s.pending_admissions} icon={LuUserPlus} tone="amber" delay={150} hint={<Link to="/admin/admissions" className="font-medium text-brand">Review →</Link>} />
            <StatCard label="Today’s Attendance" value={s.attendance_today.pct == null ? 'Not marked' : `${s.attendance_today.pct}%`} icon={LuCalendarCheck} tone="green" delay={200} hint={`${s.attendance_today.classes_marked}/${s.classes} classes marked`} />
            <StatCard label="Outstanding Fees" value={money(s.outstanding_fees)} icon={LuWallet} tone="red" delay={250} hint={`${s.overdue_fee_records} overdue records`} />
          </div>

          {(s.low_attendance > 0 || data.unread_messages > 0) && (
            <div className="mt-6 grid gap-3 md:grid-cols-2">
              {s.low_attendance > 0 && <Alert tone="amber" icon={LuTriangleAlert}><strong>{s.low_attendance}</strong> student(s) are below the attendance threshold. <Link to="/admin/students?sort=attendance" className="font-semibold underline">View students</Link></Alert>}
              {data.unread_messages > 0 && <Alert icon={LuMail}><strong>{data.unread_messages}</strong> unread contact message(s). <Link to="/admin/messages" className="font-semibold underline">Open inbox</Link></Alert>}
            </div>
          )}

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Card title="Attendance, last 7 school days" icon={LuCalendarCheck} padded={false}>
              <table className="w-full text-sm">
                <tbody>
                  {[...data.charts.attendance_trend].slice(-7).reverse().map((d: any) => (
                    <tr key={d.date} className="border-t border-slate-100 first:border-t-0">
                      <td className="px-5 py-2.5 text-slate-600">{fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                      <td className={`px-5 py-2.5 text-right font-semibold ${d.pct < 85 ? 'text-amber-700' : 'text-navy'}`}>{d.pct}%</td>
                    </tr>
                  ))}
                  {!data.charts.attendance_trend.length && <tr><td className="px-5 py-4 text-slate-500">No attendance marked yet.</td></tr>}
                </tbody>
              </table>
            </Card>
            <Card title="Students in each class" icon={LuUsers} padded={false}>
              <table className="w-full text-sm">
                <tbody>
                  {data.charts.students_per_class.map((c: any) => (
                    <tr key={c.name} className="border-t border-slate-100 first:border-t-0">
                      <td className="px-5 py-2 text-slate-600">{c.name}</td>
                      <td className="px-5 py-2 text-right font-semibold">{c.students}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <div className="space-y-6">
              <Card title="Applications" icon={LuClipboardCheck}>
                <ul className="space-y-2 text-sm">
                  {data.charts.admissions_by_status.map((a: any) => (
                    <li key={a.status} className="flex justify-between"><span className="text-slate-600">{titleCase(a.status)}</span><strong>{a.count}</strong></li>
                  ))}
                </ul>
              </Card>
              <Card title="Fees collected" icon={LuWallet}>
                <ul className="space-y-2 text-sm">
                  {[...data.charts.fee_collection].reverse().map((m: any) => (
                    <li key={m.month} className="flex justify-between"><span className="text-slate-600">{new Date(m.month + '-01').toLocaleString('en', { month: 'long', year: 'numeric' })}</span><strong>{money(m.collected)}</strong></li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <Card title="Recent applications" icon={LuUserPlus} action={<Link to="/admin/admissions" className="flex items-center gap-1 text-sm font-semibold text-brand">All <LuArrowRight /></Link>}>
              <ul className="divide-y divide-slate-100">
                {data.recent_admissions.map((a: any) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{a.student_name}</p><p className="text-xs text-slate-500">Class {a.class_grade} · {a.reference_no} · {timeAgo(a.created_at)}</p></div><StatusBadge status={a.status} /></li>
                ))}
              </ul>
            </Card>
            <Card title="Recent activity" icon={LuActivity} action={<Link to="/admin/activity" className="flex items-center gap-1 text-sm font-semibold text-brand">Audit log <LuArrowRight /></Link>}>
              <ul className="space-y-3">
                {data.recent_activity.map((a: any, i: number) => (
                  <li key={i} className="flex items-start gap-3 text-sm"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-sky" /><div className="flex-1"><span className="font-medium">{a.full_name ?? 'Visitor'}</span> <span className="text-slate-600">{a.action.replace(/_/g, ' ')} · {a.entity.replace(/_/g, ' ')}</span></div><span className="text-xs whitespace-nowrap text-slate-400">{timeAgo(a.created_at)}</span></li>
                ))}
              </ul>
              <Link to="/admin/automation" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand"><LuZap /> Automation status</Link>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
