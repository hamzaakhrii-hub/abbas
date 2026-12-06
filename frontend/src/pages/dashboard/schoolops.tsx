import { useEffect, useMemo, useState } from 'react';
import {
  LuCalendarOff, LuCheck, LuX, LuPlus, LuMessageSquareWarning, LuSend, LuUserCheck, LuArrowUpRight, LuIdCard, LuAward, LuPrinter, LuSearch,
  LuTriangleAlert, LuGraduationCap, LuUndo2, LuClock, LuLightbulb, LuCircleHelp, LuFileBadge,
} from 'react-icons/lu';
import { useApi, useForm } from '../../lib/hooks';
import { post } from '../../lib/api';
import { fmtDate, fmtDateTime, titleCase, todayStr } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useAuth } from '../../lib/auth';
import {
  Alert, Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Input, LoadingBlock, Modal, PageHeader, Select, StatCard, Tabs, Textarea, cx, useAction, useToast,
} from '../../components/ui';

const LEAVE_TONE: Record<string, 'amber' | 'green' | 'red' | 'slate'> = { pending: 'amber', approved: 'green', rejected: 'red', cancelled: 'slate' };
const range = (a: string, b: string) => (a === b ? fmtDate(a, { weekday: 'short', day: 'numeric', month: 'short' }) : `${fmtDate(a, { day: 'numeric', month: 'short' })} – ${fmtDate(b, { day: 'numeric', month: 'short', year: 'numeric' })}`);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

// ======================================================================
// Leave applications (students & parents apply; teachers & admin decide)
// ======================================================================
export function LeavePage() {
  const { user } = useAuth();
  const role = user!.role;
  const applicant = role === 'student' || role === 'parent';
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const { data, loading, reload } = useApi<any[]>(`/api/leave${!applicant && tab === 'pending' ? '?status=pending' : ''}`);
  const { data: kids } = useApi<any[]>(role === 'parent' ? '/api/parent/children' : null);
  const [apply, setApply] = useState(false);
  const [decide, setDecide] = useState<{ item: any; status: 'approved' | 'rejected' } | null>(null);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const act = useAction();
  const list = data ?? [];

  return (
    <>
      <PageHeader title="Leave applications"
        subtitle={applicant ? 'Apply for leave when your child will miss school. The class teacher or office approves it, and those days are marked as “Leave”.' : 'Approve or reject leave requests. Approved days are marked as “Leave” in attendance automatically.'}
        actions={applicant && <Button icon={LuPlus} onClick={() => setApply(true)}>Apply for leave</Button>} />
      {!applicant && <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'pending', label: 'Waiting for decision' }, { id: 'all', label: 'All applications' }]} /></div>}
      {loading && !data ? <LoadingBlock /> : !list.length ? (
        <Card><EmptyState icon={LuCalendarOff} title={applicant ? 'No leave applications yet' : tab === 'pending' ? 'Nothing waiting' : 'No applications yet'}
          message={applicant ? 'Use “Apply for leave” before (or soon after) a day your child will miss.' : 'New requests from parents and students will appear here.'} /></Card>
      ) : (
        <div className="space-y-3">
          {list.map((l, i) => (
            <div key={l.id} className="card page-enter flex flex-col gap-3 p-5 sm:flex-row sm:items-start" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
              <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-ice text-brand">
                <span className="font-display text-lg leading-none font-bold">{days(l.from_date, l.to_date)}</span><span className="text-[10px] font-semibold uppercase">day{days(l.from_date, l.to_date) > 1 ? 's' : ''}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-semibold text-navy">{l.student_name}</h3>
                  <span className="text-sm text-slate-500">{l.class_name} · Roll {l.roll_no}</span>
                  <Badge tone={LEAVE_TONE[l.status]}>{titleCase(l.status)}</Badge>
                </div>
                <p className="mt-1 text-sm font-medium text-slate-700">{range(l.from_date, l.to_date)}</p>
                <p className="mt-1 text-sm text-slate-600">{l.reason}</p>
                <p className="mt-2 text-xs text-slate-400">Applied by {l.requested_by_name ?? '—'} · {fmtDateTime(l.created_at)}
                  {l.decided_by_name && ` · ${titleCase(l.status)} by ${l.decided_by_name}`}{l.decision_note && ` — “${l.decision_note}”`}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                {!applicant && l.status === 'pending' && <>
                  <Button size="sm" icon={LuCheck} onClick={() => setDecide({ item: l, status: 'approved' })}>Approve</Button>
                  <Button size="sm" variant="outline" icon={LuX} onClick={() => setDecide({ item: l, status: 'rejected' })}>Reject</Button>
                </>}
                {applicant && l.status === 'pending' && <Button size="sm" variant="outline" onClick={() => setCancelId(l.id)}>Cancel</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {apply && <ApplyLeaveModal kids={kids ?? []} role={role} onClose={() => setApply(false)} onDone={reload} />}
      {decide && <DecideLeaveModal value={decide} onClose={() => setDecide(null)} onDone={reload} />}
      <ConfirmDialog open={!!cancelId} onClose={() => setCancelId(null)} title="Cancel this application?" message="The school will no longer see it as a request." confirmLabel="Cancel application"
        onConfirm={async () => { await act(() => post(`/api/leave/${cancelId}/cancel`), 'Application cancelled'); reload(); }} />
    </>
  );
}

function ApplyLeaveModal({ kids, role, onClose, onDone }: { kids: any[]; role: string; onClose: () => void; onDone: () => void }) {
  const f = useForm<Record<string, any>>({ student_id: kids[0]?.id ?? '', from_date: todayStr(), to_date: todayStr(), reason: '' });
  const toast = useToast();
  useEffect(() => { if (kids.length && !f.values.student_id) f.set('student_id', kids[0].id); }, [kids]); // eslint-disable-line
  const save = async () => {
    try { await f.submit((v) => post('/api/leave', v)); toast('Leave application sent to the school'); onClose(); onDone(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open onClose={onClose} title="Apply for leave" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} icon={LuSend} onClick={save}>Send application</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {role === 'parent' && (
          <Select label="Child" required className="sm:col-span-2" {...f.bind('student_id')}>
            {kids.map((k) => <option key={k.id} value={k.id}>{k.full_name} — {k.class_name}</option>)}
          </Select>
        )}
        <Input label="From" type="date" required {...f.bind('from_date')} />
        <Input label="To" type="date" hint="Same date for one day" {...f.bind('to_date')} />
        <Textarea label="Reason" required rows={4} className="sm:col-span-2" placeholder="e.g. Fever — the doctor advised two days of rest." maxLength={600} {...f.bind('reason')} />
      </div>
    </Modal>
  );
}

function DecideLeaveModal({ value, onClose, onDone }: { value: { item: any; status: 'approved' | 'rejected' }; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const ok = value.status === 'approved';
  const save = async () => {
    setBusy(true);
    try {
      const r: any = await post(`/api/leave/${value.item.id}/decision`, { status: value.status, note });
      toast(ok ? `Approved · ${r.days_marked} day(s) marked as leave` : 'Application rejected'); onClose(); onDone();
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={ok ? 'Approve leave' : 'Reject leave'} footer={<><Button variant="outline" onClick={onClose}>Back</Button><Button loading={busy} variant={ok ? 'primary' : 'danger'} icon={ok ? LuCheck : LuX} onClick={save}>{ok ? 'Approve' : 'Reject'}</Button></>}>
      <p className="text-sm text-slate-600"><strong className="text-navy">{value.item.student_name}</strong> · {range(value.item.from_date, value.item.to_date)}</p>
      <p className="mt-1 text-sm text-slate-500">“{value.item.reason}”</p>
      <Textarea label={ok ? 'Note to the family (optional)' : 'Reason for rejecting'} required={!ok} rows={3} className="mt-4" value={note} onChange={(e) => setNote(e.target.value)} />
      {ok && <p className="mt-2 text-xs text-slate-500">School days in this period (Mon–Sat) will be marked as “Leave”, replacing any absent mark.</p>}
    </Modal>
  );
}

// ======================================================================
// Complaints & suggestions
// ======================================================================
const TICKET_ICON = { complaint: LuMessageSquareWarning, suggestion: LuLightbulb, question: LuCircleHelp } as const;
const TICKET_TONE: Record<string, 'amber' | 'sky' | 'green'> = { open: 'amber', in_progress: 'sky', resolved: 'green' };

export function ComplaintsPage() {
  const { user } = useAuth();
  const isAdmin = user!.role === 'admin';
  const [tab, setTab] = useState<'open' | 'all'>('open');
  const { data, loading, reload } = useApi<any[]>(`/api/tickets${isAdmin && tab === 'open' ? '?status=open' : ''}`);
  const [compose, setCompose] = useState(false);
  const [reply, setReply] = useState<any>(null);
  const list = data ?? [];
  return (
    <>
      <PageHeader title={isAdmin ? 'Complaints & suggestions' : 'Complaints & suggestions'}
        subtitle={isAdmin ? 'Messages from parents, students and teachers. Reply here — they are notified straight away.' : 'Tell the school about a problem, share an idea or ask a question. Only the school office can see it.'}
        actions={!isAdmin && <Button icon={LuPlus} onClick={() => setCompose(true)}>New message</Button>} />
      {isAdmin && <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'open', label: 'Open' }, { id: 'all', label: 'All' }]} /></div>}
      {loading && !data ? <LoadingBlock /> : !list.length ? (
        <Card><EmptyState icon={LuMessageSquareWarning} title={isAdmin ? 'Nothing here' : 'You haven’t sent anything yet'} message={isAdmin ? 'New complaints and suggestions will appear here.' : 'Use “New message” to reach the school office.'} /></Card>
      ) : (
        <div className="space-y-3">
          {list.map((t) => {
            const Icon = TICKET_ICON[t.category as keyof typeof TICKET_ICON] ?? LuMessageSquareWarning;
            return (
              <div key={t.id} className="card p-5">
                <div className="flex items-start gap-3">
                  <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl text-lg', t.category === 'complaint' ? 'bg-rose-50 text-rose-600' : t.category === 'suggestion' ? 'bg-amber-50 text-amber-600' : 'bg-sky-50 text-brand')}><Icon /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-semibold text-navy">{t.subject}</h3>
                      <Badge tone={TICKET_TONE[t.status]}>{titleCase(t.status)}</Badge>
                      <span className="text-xs text-slate-400">{titleCase(t.category)}</span>
                    </div>
                    {isAdmin && <p className="text-xs text-slate-500">{t.full_name} · {titleCase(t.role)}{t.phone ? ` · ${t.phone}` : ''}</p>}
                    <p className="mt-2 text-sm whitespace-pre-line text-slate-700">{t.message}</p>
                    <p className="mt-2 text-xs text-slate-400">{fmtDateTime(t.created_at)}</p>
                    {t.reply && (
                      <div className="mt-3 rounded-xl border-l-4 border-brand bg-sky-50/70 p-3 text-sm">
                        <p className="text-xs font-semibold text-brand">Reply from {t.replied_by_name ?? 'the school'} · {fmtDateTime(t.replied_at)}</p>
                        <p className="mt-1 whitespace-pre-line text-slate-700">{t.reply}</p>
                      </div>
                    )}
                  </div>
                  {isAdmin && <Button size="sm" variant={t.status === 'resolved' ? 'outline' : 'primary'} icon={LuSend} onClick={() => setReply(t)}>{t.reply ? 'Update' : 'Reply'}</Button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {compose && <ComposeTicket onClose={() => setCompose(false)} onDone={reload} />}
      {reply && <ReplyTicket t={reply} onClose={() => setReply(null)} onDone={reload} />}
    </>
  );
}

function ComposeTicket({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const f = useForm<Record<string, any>>({ category: 'complaint', subject: '', message: '' });
  const toast = useToast();
  const save = async () => {
    try { await f.submit((v) => post('/api/tickets', v)); toast('Sent to the school office'); onClose(); onDone(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open onClose={onClose} title="Message to the school" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} icon={LuSend} onClick={save}>Send</Button></>}>
      <div className="grid gap-4">
        <Select label="Type" {...f.bind('category')}><option value="complaint">Complaint</option><option value="suggestion">Suggestion</option><option value="question">Question</option></Select>
        <Input label="Subject" required maxLength={150} {...f.bind('subject')} />
        <Textarea label="Message" required rows={5} maxLength={2000} {...f.bind('message')} />
      </div>
    </Modal>
  );
}

function ReplyTicket({ t, onClose, onDone }: { t: any; onClose: () => void; onDone: () => void }) {
  const [reply, setReply] = useState(t.reply ?? '');
  const [status, setStatus] = useState(t.status === 'open' ? 'resolved' : t.status);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async () => {
    setBusy(true);
    try { await post(`/api/tickets/${t.id}/reply`, { reply: reply === t.reply ? '' : reply, status }); toast('Reply sent'); onClose(); onDone(); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Reply: ${t.subject}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} icon={LuSend} onClick={save}>Send reply</Button></>}>
      <p className="rounded-xl bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-600">{t.message}</p>
      <Textarea label="Your reply" rows={5} className="mt-4" value={reply} onChange={(e) => setReply(e.target.value)} />
      <Select label="Status" className="mt-3" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="open">Open</option>
      </Select>
    </Modal>
  );
}

// ======================================================================
// Staff attendance
// ======================================================================
const STAFF_STATUSES = [['present', 'P', 'bg-emerald-500'], ['late', 'L', 'bg-amber-500'], ['leave', 'Lv', 'bg-sky-500'], ['absent', 'A', 'bg-rose-500']] as const;

export function StaffAttendancePage() {
  const [tab, setTab] = useState<'day' | 'month'>('day');
  const [date, setDate] = useState(todayStr());
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const { data, loading, reload } = useApi<any>(`/api/admin/staff-attendance?date=${date}`);
  const { data: sum } = useApi<any>(tab === 'month' ? `/api/admin/staff-attendance/summary?month=${month}` : null);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (data) setMarks(Object.fromEntries(data.teachers.map((t: any) => [t.id, t.status ?? '']))); }, [data]);
  const counts = useMemo(() => Object.values(marks).reduce<Record<string, number>>((a, s) => ({ ...a, [s || 'unmarked']: (a[s || 'unmarked'] ?? 0) + 1 }), {}), [marks]);
  const save = async () => {
    setBusy(true);
    try {
      const records = Object.entries(marks).filter(([, s]) => s).map(([id, s]) => ({ teacher_id: Number(id), status: s }));
      const r: any = await post('/api/admin/staff-attendance', { date, records });
      toast(`Saved attendance for ${r.saved} teacher(s)`); reload();
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Staff attendance" subtitle="Mark teachers present, late, on leave or absent each day, and see the monthly totals." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'day', label: 'Mark attendance' }, { id: 'month', label: 'Monthly report' }]} /></div>
      {tab === 'day' ? (
        <Card padded={false}>
          <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
            <Input label="Date" type="date" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
            <Button variant="outline" icon={LuUserCheck} onClick={() => setMarks(Object.fromEntries(Object.keys(marks).map((k) => [k, 'present'])))}>Mark all present</Button>
            <div className="ml-auto flex flex-wrap gap-2 text-xs">
              {STAFF_STATUSES.map(([s, , c]) => <span key={s} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1"><span className={cx('size-2 rounded-full', c)} />{titleCase(s)} {counts[s] ?? 0}</span>)}
            </div>
          </div>
          {loading && !data ? <div className="p-4"><LoadingBlock /></div> : !data?.teachers.length ? <EmptyState title="No teachers yet" message="Add teachers in People → Teachers." /> : (
            <ul className="divide-y divide-slate-100">
              {data.teachers.map((t: any) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1"><p className="font-medium text-navy">{t.full_name}</p><p className="text-xs text-slate-500">{t.employee_no}{t.specialization ? ` · ${t.specialization}` : ''}</p></div>
                  <div className="flex gap-1.5" role="group" aria-label={`Attendance for ${t.full_name}`}>
                    {STAFF_STATUSES.map(([s, short, c]) => (
                      <button key={s} onClick={() => setMarks((m) => ({ ...m, [t.id]: s }))} aria-pressed={marks[t.id] === s} title={titleCase(s)}
                        className={cx('h-9 min-w-10 rounded-lg px-2 text-sm font-semibold transition', marks[t.id] === s ? `${c} text-white shadow` : 'bg-slate-100 text-slate-500 hover:bg-slate-200')}>{short}</button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end border-t border-slate-100 p-4"><Button loading={busy} icon={LuCheck} onClick={save} disabled={!Object.values(marks).some(Boolean)}>Save attendance</Button></div>
        </Card>
      ) : (
        <Card padded={false}>
          <div className="border-b border-slate-100 p-4"><Input label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-48" /></div>
          {!sum ? <div className="p-4"><LoadingBlock /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase"><tr><th className="px-4 py-3">Teacher</th><th className="px-3 py-3 text-center">Present</th><th className="px-3 py-3 text-center">Late</th><th className="px-3 py-3 text-center">Leave</th><th className="px-3 py-3 text-center">Absent</th><th className="px-3 py-3 text-center">Days marked</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {sum.rows.map((r: any) => (
                    <tr key={r.id}><td className="px-4 py-3 font-medium text-navy">{r.full_name}</td>
                      <td className="px-3 py-3 text-center text-emerald-600">{r.present ?? 0}</td><td className="px-3 py-3 text-center text-amber-600">{r.late ?? 0}</td>
                      <td className="px-3 py-3 text-center text-sky-600">{r.leave ?? 0}</td><td className="px-3 py-3 text-center text-rose-600">{r.absent ?? 0}</td><td className="px-3 py-3 text-center text-slate-500">{r.marked}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

export function MyStaffAttendancePage() {
  const { data, loading } = useApi<any>('/api/teacher/my-attendance');
  const t = data?.totals ?? {};
  return (
    <>
      <PageHeader title="My attendance" subtitle="Your attendance as marked by the school office." />
      {loading && !data ? <LoadingBlock /> : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Present this month" value={t.present ?? 0} icon={LuUserCheck} tone="green" />
            <StatCard label="Late" value={t.late ?? 0} icon={LuClock} tone="amber" />
            <StatCard label="Leave" value={t.leave ?? 0} icon={LuCalendarOff} tone="sky" />
            <StatCard label="Absent" value={t.absent ?? 0} icon={LuX} tone="red" />
          </div>
          <Card title="Recent days">
            {!data?.records.length ? <EmptyState title="Nothing marked yet" /> : (
              <ul className="divide-y divide-slate-100">
                {data.records.map((r: any) => <li key={r.date} className="flex items-center justify-between py-2.5 text-sm"><span>{fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span><Badge tone={r.status === 'present' ? 'green' : r.status === 'absent' ? 'red' : r.status === 'late' ? 'amber' : 'sky'}>{titleCase(r.status)}</Badge></li>)}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}

// ======================================================================
// New session & promotion
// ======================================================================
export function PromotionPage() {
  const { data, loading, reload } = useApi<any>('/api/admin/promotion/preview');
  const f = useForm<Record<string, any>>({ name: '', start_date: '', end_date: '' });
  const [keep, setKeep] = useState<Set<number>>(new Set());
  const [copy, setCopy] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<any>(null);
  const toast = useToast();
  useEffect(() => { if (data?.next) f.setValues({ ...data.next }); }, [data]); // eslint-disable-line
  const byClass = useMemo(() => {
    const m = new Map<number, any[]>();
    for (const s of data?.students ?? []) (m.get(s.class_id) ?? m.set(s.class_id, []).get(s.class_id)!).push(s);
    return m;
  }, [data]);
  const run = async () => {
    try {
      const r = await f.submit((v) => post('/api/admin/promotion', { ...v, keep_back: [...keep], copy_setup: copy, confirm: typed }));
      setResult(r); setConfirm(false); setTyped(''); setKeep(new Set()); reload();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  if (loading && !data) return <LoadingBlock />;
  return (
    <>
      <PageHeader title="New session & promotion" subtitle={`Current session: ${data?.current?.name}. At the end of the year, move every class up by one in a single step.`} />
      {result && <div className="mb-5"><Alert tone="green" icon={LuGraduationCap}>New session started. {result.promoted} students promoted, {result.kept_back} kept in the same class and {result.passed_out} from Class 10 marked as passed out.</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card title="Students by class" icon={LuArrowUpRight}>
          <p className="mb-3 text-sm text-slate-600">Everyone moves up one class. Tick a student to <strong>keep them in the same class</strong> (repeat the year). Class 10 students are marked as passed out.</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {(data?.classes ?? []).map((c: any) => {
              const list = byClass.get(c.id) ?? [];
              const kept = list.filter((s) => keep.has(s.id)).length;
              return (
                <li key={c.id}>
                  <button onClick={() => setOpen(open === c.id ? null : c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <span className="font-medium text-navy">{c.name}</span>
                    <span className="text-sm text-slate-500">→ {c.grade >= 10 ? 'Passed out' : `Class ${c.grade + 1}`}</span>
                    <span className="ml-auto text-sm text-slate-500">{list.length} students{kept ? <span className="ml-2 text-amber-600">· {kept} kept back</span> : ''}</span>
                  </button>
                  {open === c.id && (
                    <div className="grid gap-1 bg-slate-50/60 px-4 py-3 sm:grid-cols-2">
                      {!list.length ? <p className="text-sm text-slate-400">No students.</p> : list.map((s) => (
                        <Checkbox key={s.id} checked={keep.has(s.id)} onChange={(v) => setKeep((k) => { const n = new Set(k); v ? n.add(s.id) : n.delete(s.id); return n; })}
                          label={<span>{s.roll_no}. {s.full_name} <span className={cx('text-xs', s.attendance_pct < 75 ? 'text-rose-500' : 'text-slate-400')}>({Math.round(s.attendance_pct)}% attendance)</span></span>} />
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title="Next session" icon={LuGraduationCap}>
          <div className="grid gap-3">
            <Input label="Name" placeholder="2027-2028" {...f.bind('name')} />
            <Input label="Starts" type="date" {...f.bind('start_date')} />
            <Input label="Ends" type="date" {...f.bind('end_date')} />
            <Checkbox label="Copy teachers, subjects and timetable" hint="Recommended — you can still change them afterwards." checked={copy} onChange={setCopy} />
            <Alert tone="amber" icon={LuTriangleAlert}>Do this once, after final results are published. Fees, attendance and exams start fresh in the new session; old records stay saved.</Alert>
            <Button icon={LuArrowUpRight} onClick={() => setConfirm(true)}>Start new session</Button>
          </div>
        </Card>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Start the new session?"
        footer={<><Button variant="outline" icon={LuUndo2} onClick={() => setConfirm(false)}>Not now</Button><Button variant="danger" loading={f.busy} disabled={typed !== 'PROMOTE'} onClick={run}>Promote everyone</Button></>}>
        <p className="text-sm text-slate-600">Session <strong>{f.values.name}</strong> will become the current session. {(data?.students?.length ?? 0) - keep.size} students move up, {keep.size} stay in their class.</p>
        <Input label='Type PROMOTE to confirm' className="mt-4" value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} />
      </Modal>
    </>
  );
}

// ======================================================================
// ID cards & certificates
// ======================================================================
export function CertificatesPage() {
  const [tab, setTab] = useState<'id' | 'cert'>('id');
  const { data: classes } = useApi<any[]>('/api/admin/classes');
  const { data: issued, reload } = useApi<any[]>('/api/admin/certificates');
  const [cls, setCls] = useState('');
  const [q, setQ] = useState('');
  const { data: students } = useApi<any[]>(tab === 'cert' && q.trim().length >= 2 ? `/api/admin/students?q=${encodeURIComponent(q.trim())}` : null);
  const [pick, setPick] = useState<any>(null);
  const f = useForm<Record<string, any>>({ type: 'character', conduct: 'Good', remarks: '', leaving_date: todayStr(), reason: "Parent's request", last_exam: '', mark_left: false });
  const toast = useToast();
  const issue = async () => {
    try {
      const v = f.values;
      const r: any = await f.submit(() => post('/api/admin/certificates', { student_id: pick.id, type: v.type, mark_left: v.mark_left, details: { conduct: v.conduct, remarks: v.remarks, leaving_date: v.leaving_date, reason: v.reason, last_exam: v.last_exam } }));
      toast(`Certificate ${r.serial_no} issued`); setPick(null); reload(); navigate(`/print/certificate/${r.id}`);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <PageHeader title="ID cards & certificates" subtitle="Print student ID cards for a whole class, and issue numbered leaving or character certificates." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'id', label: 'Student ID cards' }, { id: 'cert', label: 'Certificates' }]} /></div>
      {tab === 'id' ? (
        <Card title="Print ID cards" icon={LuIdCard}>
          <p className="text-sm text-slate-600">Cards print 10 to an A4 page (credit-card size). Cut along the light border and laminate.</p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Select label="Class" value={cls} onChange={(e) => setCls(e.target.value)} className="w-56"><option value="">All classes</option>{(classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            <Button icon={LuPrinter} onClick={() => navigate(`/print/id-cards${cls ? `?class_id=${cls}` : ''}`)}>Open cards to print</Button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Issue a certificate" icon={LuAward}>
            {!pick ? (
              <>
                <Input label="Find student" placeholder="Name or admission no." value={q} onChange={(e) => setQ(e.target.value)} />
                <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">
                  {(students ?? []).slice(0, 30).map((s) => (
                    <li key={s.id}><button onClick={() => setPick(s)} className="flex w-full items-center justify-between px-2 py-2.5 text-left text-sm hover:bg-slate-50"><span className="font-medium text-navy">{s.full_name}</span><span className="text-slate-500">{s.class_name} · {s.admission_no}</span></button></li>
                  ))}
                  {q.trim().length >= 2 && students && !students.length && <li className="py-3 text-sm text-slate-400">No match.</li>}
                </ul>
                {q.trim().length < 2 && <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400"><LuSearch /> Type at least 2 letters.</p>}
              </>
            ) : (
              <div className="grid gap-3">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm"><span><strong className="text-navy">{pick.full_name}</strong> · {pick.class_name}</span><button className="text-brand" onClick={() => setPick(null)}>Change</button></div>
                <Select label="Certificate" {...f.bind('type')}><option value="character">Character certificate</option><option value="leaving">School leaving certificate</option></Select>
                <Select label="Conduct" {...f.bind('conduct')}>{['Excellent', 'Very good', 'Good', 'Satisfactory'].map((c) => <option key={c}>{c}</option>)}</Select>
                {f.values.type === 'leaving' && <>
                  <Input label="Date of leaving" type="date" {...f.bind('leaving_date')} />
                  <Input label="Reason for leaving" {...f.bind('reason')} />
                  <Input label="Last examination passed (optional)" placeholder="e.g. Annual Exam 2026 — Class 7" {...f.bind('last_exam')} />
                  <Checkbox label="Mark the student as left and close their login" checked={!!f.values.mark_left} onChange={(v) => f.set('mark_left', v)} />
                </>}
                <Textarea label="Remarks (optional)" rows={2} {...f.bind('remarks')} />
                <Button loading={f.busy} icon={LuFileBadge} onClick={issue}>Issue & print</Button>
              </div>
            )}
          </Card>
          <Card title="Issued certificates" icon={LuPrinter}>
            {!issued?.length ? <EmptyState title="None issued yet" /> : (
              <ul className="divide-y divide-slate-100">
                {issued.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1"><span className="font-medium text-navy">{c.full_name}</span> <span className="text-slate-500">· {c.type === 'leaving' ? 'Leaving' : 'Character'} · {c.serial_no}</span><br /><span className="text-xs text-slate-400">{fmtDate(c.issued_at)}</span></span>
                    <Button size="sm" variant="outline" icon={LuPrinter} onClick={() => navigate(`/print/certificate/${c.id}`)}>Print</Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
