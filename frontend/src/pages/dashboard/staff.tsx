// Staff tools used by both administrators and teachers (server enforces per-teacher scope).
import { useEffect, useMemo, useState } from 'react';
import { LuCalendarDays, LuCheck, LuClipboardCheck, LuDownload, LuEye, LuFileText, LuHistory, LuMessageSquare, LuNotebookPen, LuPencil, LuPlus, LuSave, LuTrash2, LuUpload, LuUsers, LuAward, LuTriangleAlert, LuSend } from 'react-icons/lu';
import { useApi, useForm } from '../../lib/hooks';
import { api, del, download, fileToUpload, post, put } from '../../lib/api';
import { fmtDate, fmtDateTime, pct, todayStr, titleCase } from '../../lib/format';
import { Link } from '../../lib/router';
import { useAuth } from '../../lib/auth';
import { Alert, Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorNote, IconButton, Input, LoadingBlock, Modal, PageHeader, Progress, SearchInput, Select, StatusBadge, Table, Tabs, Textarea, cx, useAction, useToast } from '../../components/ui';
import { ReportCardModal } from './shared';

export interface StaffClass { id: number; grade: number; name: string; students: number; subjects: { id: number; name: string; is_class_teacher: number }[] }

export function useStaffClasses() {
  return useApi<StaffClass[]>('/api/staff/classes');
}

function ClassPicker({ classes, value, onChange, label = 'Class' }: { classes: StaffClass[]; value: number | ''; onChange: (v: number) => void; label?: string }) {
  return (
    <Select label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full sm:w-48">
      <option value="">Select class…</option>
      {classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.students})</option>)}
    </Select>
  );
}

// ======================= Attendance =======================
const STATUSES = [
  { id: 'present', label: 'P', full: 'Present', cls: 'peer-checked:bg-success peer-checked:text-white peer-checked:border-success' },
  { id: 'absent', label: 'A', full: 'Absent', cls: 'peer-checked:bg-danger peer-checked:text-white peer-checked:border-danger' },
  { id: 'late', label: 'L', full: 'Late', cls: 'peer-checked:bg-warning peer-checked:text-white peer-checked:border-warning' },
  { id: 'leave', label: 'Lv', full: 'Leave', cls: 'peer-checked:bg-slate-500 peer-checked:text-white peer-checked:border-slate-500' },
];

export function AttendanceManager() {
  const { data: classes, loading } = useStaffClasses();
  const [classId, setClassId] = useState<number | ''>('');
  const [date, setDate] = useState(todayStr());
  const [tab, setTab] = useState<'mark' | 'history'>('mark');
  useEffect(() => { if (!classId && classes?.length) setClassId(classes[0].id); }, [classes, classId]);
  if (loading) return <LoadingBlock />;
  if (!classes?.length) return <><PageHeader title="Attendance" /><Card><EmptyState icon={LuUsers} title="No classes assigned" message="Ask the administrator to assign you to a class." /></Card></>;
  return (
    <>
      <PageHeader title="Attendance" subtitle="Mark daily attendance. Percentages and low-attendance alerts update automatically." />
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end">
        <ClassPicker classes={classes} value={classId} onChange={setClassId} />
        {tab === 'mark' && <Input label="Date" type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} className="w-full sm:w-48" />}
        <div className="sm:ml-auto"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'mark', label: 'Mark attendance' }, { id: 'history', label: 'History' }]} /></div>
      </div>
      {classId && tab === 'mark' && <AttendanceSheet classId={classId} date={date} />}
      {classId && tab === 'history' && <AttendanceHistory classId={classId} />}
    </>
  );
}

function AttendanceSheet({ classId, date }: { classId: number; date: string }) {
  const { data, loading, error, reload } = useApi<any>(`/api/staff/attendance?class_id=${classId}&date=${date}`);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  useEffect(() => { if (data) setMarks(Object.fromEntries(data.students.map((s: any) => [s.id, s.status ?? 'present']))); }, [data]);
  const counts = useMemo(() => Object.values(marks).reduce((a: Record<string, number>, s) => ({ ...a, [s]: (a[s] ?? 0) + 1 }), {}), [marks]);
  if (loading) return <LoadingBlock rows={8} />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  const save = async () => {
    setSaving(true);
    try {
      const r = await post('/api/staff/attendance', { class_id: classId, date, entries: Object.entries(marks).map(([student_id, status]) => ({ student_id: Number(student_id), status })) });
      toast(`Attendance saved for ${r.saved} students.${r.flagged ? ` ${r.flagged} student(s) flagged for low attendance.` : ''}`);
      reload();
    } catch (e: any) { toast(e.message, 'error'); } finally { setSaving(false); }
  };
  return (
    <Card padded={false} title={<span>{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} {data.marked ? <Badge tone="green" className="ml-2">Marked</Badge> : <Badge tone="amber" className="ml-2">Not marked</Badge>}</span>}
      action={<div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" icon={LuCheck} onClick={() => setMarks(Object.fromEntries(data.students.map((s: any) => [s.id, 'present'])))}>All present</Button><Button size="sm" icon={LuSave} loading={saving} onClick={save} disabled={!data.students.length}>Save attendance</Button></div>}>
      <div className="flex flex-wrap gap-3 border-b border-slate-100 px-5 py-3 text-xs">
        {STATUSES.map((s) => <span key={s.id} className="rounded-full bg-mist px-3 py-1 font-medium">{s.full}: <strong>{counts[s.id] ?? 0}</strong></span>)}
      </div>
      {!data.students.length ? <EmptyState icon={LuUsers} title="No students in this class" /> : (
        <ul className="divide-y divide-slate-100">
          {data.students.map((s: any) => (
            <li key={s.id} className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="w-8 text-sm font-semibold text-slate-400">#{s.roll_no}</span>
                <Avatar name={s.full_name} size="sm" />
                <div className="min-w-0"><p className="truncate font-medium">{s.full_name}</p><p className={cx('text-xs', s.attendance_pct < 75 ? 'font-semibold text-danger' : 'text-slate-500')}>Overall {pct(s.attendance_pct)}</p></div>
              </div>
              <fieldset className="flex gap-1.5" aria-label={`Attendance for ${s.full_name}`}>
                {STATUSES.map((st) => (
                  <label key={st.id} className="cursor-pointer" title={st.full}>
                    <input type="radio" name={`att-${s.id}`} className="peer sr-only" checked={marks[s.id] === st.id} onChange={() => setMarks((m) => ({ ...m, [s.id]: st.id }))} />
                    <span className={cx('flex h-9 min-w-11 items-center justify-center rounded-xl border-2 border-slate-200 px-2 text-sm font-semibold text-slate-500 transition peer-focus-visible:ring-4 peer-focus-visible:ring-sky/30 hover:border-slate-300', st.cls)}>{st.label}</span>
                  </label>
                ))}
              </fieldset>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AttendanceHistory({ classId }: { classId: number }) {
  const { data, loading } = useApi<any[]>(`/api/staff/attendance/history?class_id=${classId}`);
  const { data: students } = useApi<any[]>(`/api/staff/classes/${classId}/students`);
  if (loading) return <LoadingBlock />;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Daily history" icon={LuHistory} padded={false}>
        <Table head={['Date', 'Present', 'Absent', 'Late', 'Leave', '%']} empty={!data?.length}>
          {data?.map((d) => <tr key={d.date}><td className="font-medium">{fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>{d.present}</td><td className="text-danger">{d.absent}</td><td>{d.late}</td><td>{d.leave}</td><td><strong>{pct(d.pct)}</strong></td></tr>)}
        </Table>
      </Card>
      <Card title="Student attendance summary" icon={LuUsers}>
        <ul className="space-y-3">
          {students?.map((s) => (
            <li key={s.id}>
              <div className="mb-1 flex items-center justify-between text-sm"><span>#{s.roll_no} {s.full_name} {!!s.below_threshold && <Badge tone="red" className="ml-1">Below threshold</Badge>}</span><strong>{pct(s.attendance_pct)}</strong></div>
              <Progress value={s.attendance_pct} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// ======================= Marks entry =======================
export function MarksEntry({ examIdFromUrl }: { examIdFromUrl?: number }) {
  const { data: classes } = useStaffClasses();
  const { data: exams, loading } = useApi<any[]>('/api/staff/exams');
  const [examId, setExamId] = useState<number | ''>(examIdFromUrl ?? '');
  const [subjectId, setSubjectId] = useState<number | ''>('');
  const exam = exams?.find((e) => e.id === examId);
  const subjects = classes?.find((c) => c.id === exam?.class_id)?.subjects ?? [];
  useEffect(() => { setSubjectId(''); }, [examId]);
  if (loading) return <LoadingBlock />;
  return (
    <>
      <PageHeader title="Marks entry" subtitle="Enter examination marks subject by subject. Totals, percentages and grades are calculated automatically." />
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end">
        <Select label="Examination" value={examId} onChange={(e) => setExamId(Number(e.target.value))} className="w-full sm:w-80">
          <option value="">Select examination…</option>
          {exams?.map((e) => <option key={e.id} value={e.id}>{e.class_name} — {e.name}{e.status === 'published' ? ' (published)' : ''}</option>)}
        </Select>
        <Select label="Subject" value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))} disabled={!exam} className="w-full sm:w-60">
          <option value="">Select subject…</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </div>
      {!exams?.length && <Card><EmptyState icon={LuClipboardCheck} title="No examinations available" message="Examinations are created by the administrator." /></Card>}
      {exam && subjectId ? <MarksSheet examId={exam.id} subjectId={subjectId} /> : exams?.length ? <Card><EmptyState icon={LuNotebookPen} title="Choose an examination and subject" /></Card> : null}
    </>
  );
}

function MarksSheet({ examId, subjectId }: { examId: number; subjectId: number }) {
  const { data, loading, error, reload } = useApi<any>(`/api/staff/exams/${examId}/marks?subject_id=${subjectId}`);
  const [vals, setVals] = useState<Record<number, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  useEffect(() => { if (data) { setVals(Object.fromEntries(data.students.map((s: any) => [s.id, s.marks_obtained ?? '']))); setErrs({}); } }, [data]);
  if (loading) return <LoadingBlock rows={8} />;
  if (error) return <ErrorNote error={error} />;
  const max = data.max_marks;
  const check = (v: string) => v === '' || (Number(v) >= 0 && Number(v) <= max);
  const entered = Object.values(vals).filter((v) => v !== '').length;
  const avg = entered ? Object.values(vals).filter((v) => v !== '').reduce((a, v) => a + Number(v), 0) / entered : 0;
  const save = async () => {
    const bad = Object.entries(vals).filter(([, v]) => !check(String(v)));
    if (bad.length) { setErrs(Object.fromEntries(bad.map(([k]) => [k, `0–${max}`]))); toast('Some marks are out of range.', 'error'); return; }
    setSaving(true);
    try {
      const r = await post(`/api/staff/exams/${examId}/marks`, { subject_id: subjectId, marks: Object.entries(vals).map(([student_id, v]) => ({ student_id: Number(student_id), marks_obtained: v === '' ? null : Number(v) })) });
      toast(`Saved marks for ${r.saved} students.`); reload();
    } catch (e: any) { setErrs(e.details ?? {}); toast(e.message, 'error'); } finally { setSaving(false); }
  };
  return (
    <Card padded={false} title={`${data.exam.name} · max ${max} marks`} action={<Button icon={LuSave} loading={saving} onClick={save} disabled={data.locked}>Save marks</Button>}>
      {data.locked && <div className="p-4"><Alert tone="amber">Results are published and locked. Ask the administrator to make corrections.</Alert></div>}
      <div className="flex flex-wrap gap-3 border-b border-slate-100 px-5 py-3 text-xs"><span className="rounded-full bg-mist px-3 py-1">Entered: <strong>{entered}/{data.students.length}</strong></span><span className="rounded-full bg-mist px-3 py-1">Class average: <strong>{entered ? avg.toFixed(1) : '—'}</strong></span></div>
      <Table head={['Roll', 'Student', `Marks (/${max})`, '%']} empty={!data.students.length}>
        {data.students.map((s: any) => {
          const v = String(vals[s.id] ?? '');
          return (
            <tr key={s.id}>
              <td className="w-16 text-slate-500">#{s.roll_no}</td>
              <td className="font-medium">{s.full_name}</td>
              <td className="w-40"><input aria-label={`Marks for ${s.full_name}`} type="number" inputMode="decimal" min={0} max={max} step="0.5" disabled={data.locked} value={v}
                onChange={(e) => { setVals((x) => ({ ...x, [s.id]: e.target.value })); setErrs((x) => { const n = { ...x }; delete n[s.id]; return n; }); }}
                className={cx('input h-9 w-28 py-1', (!check(v) || errs[s.id]) && 'input-error')} />{errs[s.id] && <span className="ml-2 text-xs text-danger">{errs[s.id]}</span>}</td>
              <td className="w-24">{v !== '' && check(v) ? pct((Number(v) / max) * 100) : '—'}</td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}

// ======================= Result sheets =======================
export function ResultSheets({ canPublish }: { canPublish?: boolean }) {
  const { data: exams, loading, reload } = useApi<any[]>('/api/staff/exams');
  const [examId, setExamId] = useState<number | ''>('');
  useEffect(() => { if (!examId && exams?.length) setExamId((exams.find((e) => e.students_marked > 0) ?? exams[0]).id); }, [exams, examId]);
  if (loading) return <LoadingBlock />;
  return (
    <>
      <PageHeader title="Results" subtitle="Class result sheets with automatic totals, grades and positions." />
      <Select label="Examination" value={examId} onChange={(e) => setExamId(Number(e.target.value))} className="mb-5 w-full sm:w-96">
        {exams?.map((e) => <option key={e.id} value={e.id}>{e.class_name} — {e.name} ({e.status})</option>)}
      </Select>
      {examId ? <ResultSheet examId={examId} canPublish={canPublish} onChanged={reload} /> : <Card><EmptyState title="No examinations yet" /></Card>}
    </>
  );
}

export function ResultSheet({ examId, canPublish, onChanged }: { examId: number; canPublish?: boolean; onChanged?: () => void }) {
  const { data, loading, error, reload } = useApi<any>(`/api/staff/exams/${examId}/results`);
  const [card, setCard] = useState<any>(null);
  const [confirm, setConfirm] = useState(false);
  const act = useAction();
  if (loading) return <LoadingBlock rows={8} />;
  if (error) return <ErrorNote error={error} />;
  const incomplete = data.rows.filter((r: any) => !r.complete).length;
  const openCard = async (sid: number) => { const r = await act(() => api(`/api/report-card?exam_id=${examId}&student_id=${sid}`)); if (r) setCard(r); };
  return (
    <Card padded={false} title={<span>{data.exam.class_name} · {data.exam.name} <StatusBadge status={data.exam.status} /></span>}
      action={<div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" icon={LuDownload} onClick={() => act(() => download(`/api/admin/export/results?exam_id=${examId}`))} className={cx(!canPublish && 'hidden')}>CSV</Button>
        {canPublish && (data.exam.status === 'published'
          ? <Button size="sm" variant="outline" onClick={() => act(async () => { await post(`/api/admin/exams/${examId}/unpublish`); reload(); onChanged?.(); }, 'Results unpublished')}>Unpublish</Button>
          : <Button size="sm" icon={LuSend} onClick={() => setConfirm(true)}>Publish results</Button>)}
      </div>}>
      <div className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3 text-xs">
        {data.subjects.map((s: any) => { const p = data.progress.find((x: any) => x.subject_id === s.id)?.entered ?? 0; return <span key={s.id} className={cx('rounded-full px-3 py-1', p >= data.rows.length ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700')}>{s.name}: {p}/{data.rows.length}</span>; })}
      </div>
      <div className="table-wrap rounded-none border-0">
        <table className="tbl">
          <thead><tr><th>Pos</th><th>Student</th>{data.subjects.map((s: any) => <th key={s.id} className="text-center">{s.name.slice(0, 10)}</th>)}<th className="text-right">Total</th><th className="text-right">%</th><th>Grade</th><th></th></tr></thead>
          <tbody>
            {[...data.rows].sort((a: any, b: any) => (a.position ?? 999) - (b.position ?? 999)).map((r: any) => (
              <tr key={r.student.id}>
                <td>{r.position ? <span className={cx('inline-flex size-7 items-center justify-center rounded-full text-xs font-bold', r.position <= 3 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100')}>{r.position}</span> : '—'}</td>
                <td className="font-medium whitespace-nowrap">{r.student.full_name}</td>
                {r.subjects.map((s: any) => <td key={s.subject_id} className="text-center">{s.marks_obtained ?? <span className="text-slate-300">—</span>}</td>)}
                <td className="text-right font-semibold">{r.total}/{r.max}</td><td className="text-right">{pct(r.percentage)}</td>
                <td><Badge tone={r.grade === 'F' ? 'red' : r.grade.startsWith('A') ? 'green' : 'sky'}>{r.grade}</Badge></td>
                <td><IconButton icon={LuEye} label="View report card" onClick={() => openCard(r.student.id)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ReportCardModal card={card} onClose={() => setCard(null)} />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} tone="primary" title="Publish results?" confirmLabel="Publish & notify"
        message={<>Students and linked parents will be notified and report cards become visible in their portals.{incomplete > 0 && <strong className="mt-2 block text-warning">{incomplete} student(s) have incomplete marks.</strong>}</>}
        onConfirm={async () => { const r = await act(() => post(`/api/admin/exams/${examId}/publish`), 'Results published'); if (r) { reload(); onChanged?.(); } }} />
    </Card>
  );
}

// ======================= Homework manager =======================
export function HomeworkManager() {
  const { data: classes } = useStaffClasses();
  const { data, loading, reload } = useApi<any[]>('/api/staff/assignments');
  const [edit, setEdit] = useState<any>(null);
  const [subs, setSubs] = useState<number | null>(null);
  const [delId, setDelId] = useState<number | null>(null);
  const [filter, setFilter] = useState<'upcoming' | 'past'>('upcoming');
  const act = useAction();
  const today = todayStr();
  const list = (data ?? []).filter((a) => (filter === 'upcoming' ? a.due_date >= today : a.due_date < today));
  return (
    <>
      <PageHeader title="Homework & assignments" subtitle="Create work, track submissions and grade them. Students are reminded automatically before deadlines." actions={<Button icon={LuPlus} onClick={() => setEdit({})}>New homework</Button>} />
      <div className="mb-5"><Tabs value={filter} onChange={setFilter} tabs={[{ id: 'upcoming', label: 'Upcoming', count: (data ?? []).filter((a) => a.due_date >= today).length }, { id: 'past', label: 'Past due', count: (data ?? []).filter((a) => a.due_date < today).length }]} /></div>
      {loading ? <LoadingBlock /> : !list.length ? <Card><EmptyState icon={LuNotebookPen} title="No homework here" action={<Button icon={LuPlus} onClick={() => setEdit({})}>Create homework</Button>} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((a, i) => (
            <article key={a.id} className="card card-hover page-enter flex flex-col p-5" style={{ animationDelay: `${Math.min(i, 9) * 40}ms` }}>
              <div className="flex items-center gap-2"><Badge>{a.class_name}</Badge><Badge tone="slate">{a.subject}</Badge>
                <div className="ml-auto flex"><IconButton icon={LuPencil} label="Edit" onClick={() => setEdit(a)} /><IconButton icon={LuTrash2} label="Delete" className="hover:text-danger" onClick={() => setDelId(a.id)} /></div></div>
              <h3 className="mt-2 font-display font-semibold">{a.title}</h3>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{a.description}</p>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><LuCalendarDays /> Due {fmtDate(a.due_date)} · {titleCase(a.kind)} · {a.max_marks} marks</p>
              <div className="mt-3"><div className="mb-1 flex justify-between text-xs"><span>Submissions</span><span>{a.submissions}/{a.class_size}</span></div><Progress tone="sky" value={a.class_size ? (a.submissions / a.class_size) * 100 : 0} /></div>
              <div className="mt-auto pt-4"><Button size="sm" variant="secondary" onClick={() => setSubs(a.id)}>Submissions{a.ungraded ? ` · ${a.ungraded} to grade` : ''}</Button></div>
            </article>
          ))}
        </div>
      )}
      <HomeworkForm item={edit} classes={classes ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />
      <SubmissionsModal id={subs} onClose={() => { setSubs(null); reload(); }} />
      <ConfirmDialog open={!!delId} onClose={() => setDelId(null)} title="Delete homework?" message="Submissions for this homework will also be deleted." confirmLabel="Delete" onConfirm={async () => { await act(() => del(`/api/staff/assignments/${delId}`), 'Homework deleted'); reload(); }} />
    </>
  );
}

function HomeworkForm({ item, classes, onClose, onSaved }: { item: any; classes: StaffClass[]; onClose: () => void; onSaved: () => void }) {
  const f = useForm({ class_id: '', subject_id: '', title: '', description: '', kind: 'homework', due_date: '', max_marks: '10' } as Record<string, any>);
  const toast = useToast();
  useEffect(() => { if (item) f.setValues({ class_id: item.class_id ?? '', subject_id: item.subject_id ?? '', title: item.title ?? '', description: item.description ?? '', kind: item.kind ?? 'homework', due_date: item.due_date ?? '', max_marks: String(item.max_marks ?? 10) }); f.setErrors({}); }, [item]); // eslint-disable-line
  const subjects = classes.find((c) => c.id === Number(f.values.class_id))?.subjects ?? [];
  const save = async () => {
    try {
      await f.submit((v) => (item?.id ? put(`/api/staff/assignments/${item.id}`, v) : post('/api/staff/assignments', v)));
      toast(item?.id ? 'Homework updated' : 'Homework created — students have been notified'); onSaved();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open={!!item} onClose={onClose} title={item?.id ? 'Edit homework' : 'New homework'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} onClick={save}>{item?.id ? 'Save changes' : 'Create'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Class" required {...f.bind('class_id')} onChange={(e) => { f.set('class_id', e.target.value); f.set('subject_id', ''); }}><option value="">Select…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Subject" required {...f.bind('subject_id')}><option value="">Select…</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Input label="Title" required className="sm:col-span-2" {...f.bind('title')} />
        <Textarea label="Instructions" className="sm:col-span-2" {...f.bind('description')} />
        <Select label="Type" {...f.bind('kind')}><option value="homework">Homework</option><option value="assignment">Assignment</option><option value="project">Project</option></Select>
        <Input label="Due date" type="date" required min={item?.id ? undefined : todayStr()} {...f.bind('due_date')} />
        <Input label="Max marks" type="number" min={1} max={100} {...f.bind('max_marks')} />
      </div>
    </Modal>
  );
}

function SubmissionsModal({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data, loading, reload } = useApi<any>(id ? `/api/staff/assignments/${id}/submissions` : null);
  const [grading, setGrading] = useState<Record<number, { marks: string; feedback: string }>>({});
  const act = useAction();
  return (
    <Modal open={!!id} onClose={onClose} size="xl" title={data ? `Submissions · ${data.assignment.title}` : 'Submissions'}>
      {loading || !data ? <LoadingBlock /> : (
        <ul className="divide-y divide-slate-100">
          {data.rows.map((r: any) => {
            const g = grading[r.id] ?? { marks: r.marks ?? '', feedback: r.feedback ?? '' };
            return (
              <li key={r.student_id} className="py-4">
                <div className="flex flex-wrap items-center gap-2"><span className="text-sm text-slate-400">#{r.roll_no}</span><span className="font-medium">{r.full_name}</span>
                  {r.id ? (r.marks != null ? <StatusBadge status="graded" /> : <StatusBadge status="submitted" />) : <Badge tone="slate">Not submitted</Badge>}
                  {!!r.is_late && <Badge tone="amber">Late</Badge>}{r.submitted_at && <span className="text-xs text-slate-400">{fmtDateTime(r.submitted_at)}</span>}</div>
                {r.id && <>
                  <p className="mt-2 rounded-xl bg-mist p-3 text-sm whitespace-pre-line">{r.content}</p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input aria-label="Marks" type="number" min={0} max={data.assignment.max_marks} placeholder={`/${data.assignment.max_marks}`} value={g.marks} onChange={(e) => setGrading((x) => ({ ...x, [r.id]: { ...g, marks: e.target.value } }))} className="input h-9 w-24 py-1" />
                    <input aria-label="Feedback" placeholder="Feedback (optional)" value={g.feedback} onChange={(e) => setGrading((x) => ({ ...x, [r.id]: { ...g, feedback: e.target.value } }))} className="input h-9 flex-1 py-1" />
                    <Button size="sm" onClick={() => act(async () => { await post(`/api/staff/submissions/${r.id}/grade`, { marks: Number(g.marks), feedback: g.feedback }); reload(); }, 'Grade saved')} disabled={g.marks === ''}>Save grade</Button>
                  </div>
                </>}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

// ======================= Study materials =======================
export function MaterialsManager() {
  const { data: classes } = useStaffClasses();
  const { data, loading, reload } = useApi<any[]>('/api/staff/materials');
  const [open, setOpen] = useState(false);
  const [delId, setDelId] = useState<number | null>(null);
  const f = useForm({ class_id: '', subject_id: '', title: '', description: '' });
  const [file, setFile] = useState<File | null>(null);
  const toast = useToast();
  const act = useAction();
  const subjects = classes?.find((c) => c.id === Number(f.values.class_id))?.subjects ?? [];
  const upload = async () => {
    if (!file) return f.setErrors({ file: 'Choose a PDF or image.' });
    try {
      const up = await fileToUpload(file, 5);
      await f.submit((v) => post('/api/staff/materials', { ...v, file: up }));
      toast('Material uploaded'); setOpen(false); f.reset(); setFile(null); reload();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <PageHeader title="Study materials" subtitle="Share notes and worksheets (PDF, JPG, PNG up to 5 MB) with your classes." actions={<Button icon={LuUpload} onClick={() => setOpen(true)}>Upload material</Button>} />
      {loading ? <LoadingBlock /> : (
        <Card padded={false}>
          <Table head={['Title', 'Class', 'Subject', 'Uploaded', '']} empty={!data?.length}>
            {data?.map((m) => (
              <tr key={m.id}>
                <td><span className="flex items-center gap-2 font-medium"><LuFileText className="text-danger" />{m.title}</span></td><td>{m.class_name}</td><td>{m.subject}</td><td className="text-slate-500">{m.uploaded_by} · {fmtDate(m.created_at)}</td>
                <td className="text-right"><IconButton icon={LuDownload} label="Download" onClick={() => act(() => download(`/api/materials/${m.id}/download`, m.file_name))} /><IconButton icon={LuTrash2} label="Delete" className="hover:text-danger" onClick={() => setDelId(m.id)} /></td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Upload study material" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button loading={f.busy} icon={LuUpload} onClick={upload}>Upload</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Class" required {...f.bind('class_id')}><option value="">Select…</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select label="Subject" required {...f.bind('subject_id')}><option value="">Select…</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Input label="Title" required className="sm:col-span-2" {...f.bind('title')} />
          <Textarea label="Description" rows={2} className="sm:col-span-2" {...f.bind('description')} />
          <div className="sm:col-span-2"><label className="label">File</label><input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => { setFile(e.target.files?.[0] ?? null); f.setErrors({}); }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ice file:px-3 file:py-2 file:font-semibold file:text-brand" />{f.errors.file && <p className="mt-1 text-xs text-danger">{f.errors.file}</p>}</div>
        </div>
      </Modal>
      <ConfirmDialog open={!!delId} onClose={() => setDelId(null)} title="Delete material?" message="Students will no longer be able to download it." confirmLabel="Delete" onConfirm={async () => { await act(() => del(`/api/staff/materials/${delId}`), 'Deleted'); reload(); }} />
    </>
  );
}

// ======================= Class roster (teacher) =======================
export function ClassRoster() {
  const { user } = useAuth();
  const { data: classes, loading } = useStaffClasses();
  const [classId, setClassId] = useState<number | ''>('');
  const [q, setQ] = useState('');
  const [fb, setFb] = useState<any>(null);
  useEffect(() => { if (!classId && classes?.length) setClassId(classes[0].id); }, [classes, classId]);
  const { data: students, loading: l2 } = useApi<any[]>(classId ? `/api/staff/classes/${classId}/students` : null);
  const cls = classes?.find((c) => c.id === classId);
  if (loading) return <LoadingBlock />;
  const list = (students ?? []).filter((s) => s.full_name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="My classes" subtitle="Your assigned classes, subjects and student lists." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {classes?.map((c) => (
          <button key={c.id} onClick={() => setClassId(c.id)} className={cx('card card-hover p-5 text-left', classId === c.id && 'ring-2 ring-sky')}>
            <div className="flex items-center justify-between"><span className="font-display text-lg font-bold">{c.name}</span>{c.subjects.some((s) => s.is_class_teacher) && <Badge tone="green">Class teacher</Badge>}</div>
            <p className="mt-1 text-sm text-slate-500">{c.students} students</p>
            <div className="mt-3 flex flex-wrap gap-1">{c.subjects.map((s) => <Badge key={s.id} tone="slate">{s.name}</Badge>)}</div>
          </button>
        ))}
      </div>
      {cls && (
        <Card padded={false} title={`${cls.name} — students`} icon={LuUsers} action={<SearchInput value={q} onChange={setQ} placeholder="Search students…" />}>
          {l2 ? <div className="p-5"><LoadingBlock /></div> : (
            <Table head={['Roll', 'Student', 'Guardian', 'Phone', 'Attendance', '']} empty={!list.length}>
              {list.map((s) => (
                <tr key={s.id}>
                  <td className="text-slate-500">#{s.roll_no}</td>
                  <td><span className="flex items-center gap-2 font-medium"><Avatar name={s.full_name} size="sm" />{s.full_name}</span></td>
                  <td>{s.guardian_name}</td><td className="whitespace-nowrap">{s.guardian_phone}</td>
                  <td className="w-40"><div className="flex items-center gap-2"><Progress value={s.attendance_pct} /><span className={cx('text-xs font-semibold', s.below_threshold && 'text-danger')}>{pct(s.attendance_pct)}</span></div></td>
                  <td className="text-right whitespace-nowrap">
                    {user?.role === 'teacher' && <IconButton icon={LuMessageSquare} label="Give feedback" onClick={() => setFb({ ...s, class: cls })} />}
                    <Link to={`/${user?.role}/students/${s.id}`} className="inline-flex size-9 items-center justify-center rounded-xl text-slate-500 hover:bg-sky-50 hover:text-brand" aria-label="View student"><LuEye className="text-lg" /></Link>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
      <FeedbackModal student={fb} onClose={() => setFb(null)} />
    </>
  );
}

function FeedbackModal({ student, onClose }: { student: any; onClose: () => void }) {
  const f = useForm({ subject_id: '', comment: '' });
  const toast = useToast();
  useEffect(() => { f.reset(); }, [student]); // eslint-disable-line
  const save = async () => {
    try { await f.submit((v) => post('/api/staff/feedback', { ...v, student_id: student.id })); toast('Feedback shared with parents'); onClose(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open={!!student} onClose={onClose} title={`Feedback for ${student?.full_name ?? ''}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} icon={LuSend} onClick={save}>Share feedback</Button></>}>
      <div className="space-y-4">
        <Select label="Subject (optional)" {...f.bind('subject_id')}><option value="">General</option>{student?.class?.subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Textarea label="Comment" required rows={5} {...f.bind('comment')} placeholder="Strengths, areas to improve, suggestions for home practice…" />
        <p className="text-xs text-slate-500">Linked parents will see this in their portal and receive a notification.</p>
      </div>
    </Modal>
  );
}

