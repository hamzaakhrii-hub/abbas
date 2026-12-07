import { useEffect, useState } from 'react';
import { ImportStudentsModal } from './importStudents';
import { LuFileSpreadsheet, LuDownload, LuEye, LuKeyRound, LuLink, LuPencil, LuPlus, LuUserCheck, LuUserPlus, LuUserX, LuUsers, LuGraduationCap, LuTrash2, LuShieldCheck } from 'react-icons/lu';
import { useApi, useForm } from '../../../lib/hooks';
import { del, download, post, put } from '../../../lib/api';
import { Link, navigate, useLocation } from '../../../lib/router';
import { money, pct } from '../../../lib/format';
import { Avatar, Badge, Button, Card, Checkbox, ConfirmDialog, CredentialsModal, EmptyState, IconButton, Input, LoadingBlock, Modal, PageHeader, Progress, SearchInput, Select, StatusBadge, Table, Textarea, cx, useAction, useToast } from '../../../components/ui';

export const useClasses = () => useApi<any[]>('/api/admin/classes');
type Creds = { title: string; rows: { label: string; username: string; password: string }[] } | null;

// ======================= Students =======================
const EMPTY_STUDENT = { full_name: '', username: '', email: '', phone: '', class_id: '', roll_no: '', date_of_birth: '', gender: '', guardian_name: '', guardian_phone: '', address: '' };

export function StudentsPage() {
  const { search } = useLocation();
  const { data: classes } = useClasses();
  const [classId, setClassId] = useState(search.get('class_id') ?? '');
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, loading, reload } = useApi<any[]>(`/api/admin/students?status=${status}&q=${encodeURIComponent(debounced)}${classId ? `&class_id=${classId}` : ''}`);
  const [edit, setEdit] = useState<any>(search.get('new') ? {} : null);
  const [creds, setCreds] = useState<Creds>(null);
  const [toggle, setToggle] = useState<any>(null);
  const [importing, setImporting] = useState(false);
  const act = useAction();
  const sorted = search.get('sort') === 'attendance' ? [...(data ?? [])].sort((a, b) => a.attendance_pct - b.attendance_pct) : data ?? [];

  return (
    <>
      <PageHeader title="Students" subtitle={`${data?.length ?? '…'} ${status === 'all' ? '' : status} students in the current session`}
        actions={<><Button variant="outline" icon={LuDownload} onClick={() => act(() => download(`/api/admin/export/students${classId ? `?class_id=${classId}` : ''}`))}>Export CSV</Button><Button variant="outline" icon={LuFileSpreadsheet} onClick={() => setImporting(true)}>Import from Excel</Button><Button icon={LuUserPlus} onClick={() => setEdit({})}>Add student</Button></>} />
      <ImportStudentsModal open={importing} onClose={() => setImporting(false)} onDone={reload} />
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, admission no., guardian…" />
          <select aria-label="Filter class" value={classId} onChange={(e) => setClassId(e.target.value)} className="input select-input sm:w-44"><option value="">All classes</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)} className="input select-input sm:w-36"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        </div>
        {loading ? <div className="p-5"><LoadingBlock /></div> : (
          <Table head={['Student', 'Class', 'Roll', 'Guardian', 'Attendance', 'Fee balance', 'Status', '']} empty={!sorted.length}>
            {sorted.map((s) => (
              <tr key={s.id}>
                <td><Link to={`/admin/students/${s.id}`} className="flex items-center gap-3"><Avatar name={s.full_name} size="sm" /><span><span className="block font-medium text-navy hover:text-brand">{s.full_name}</span><span className="text-xs text-slate-500">{s.admission_no}</span></span></Link></td>
                <td>{s.class_name}</td><td>#{s.roll_no}</td>
                <td><span className="block">{s.guardian_name}</span><span className="text-xs text-slate-500">{s.guardian_phone}</span></td>
                <td className="w-36"><div className="flex items-center gap-2"><Progress value={s.attendance_pct} /><span className="text-xs font-semibold whitespace-nowrap">{pct(s.attendance_pct, 0)}</span></div></td>
                <td className={cx(s.fee_balance > 0 && 'font-semibold text-warning')}>{money(s.fee_balance)}</td>
                <td><StatusBadge status={s.is_active ? 'active' : 'inactive'} /></td>
                <td className="text-right whitespace-nowrap">
                  <IconButton icon={LuEye} label="View" onClick={() => navigate(`/admin/students/${s.id}`)} />
                  <IconButton icon={LuPencil} label="Edit" onClick={() => setEdit(s)} />
                  <IconButton icon={LuKeyRound} label="Reset password" onClick={() => act(async () => { const r = await post(`/api/admin/students/${s.id}/reset-password`); setCreds({ title: 'Password reset', rows: [{ label: s.full_name, ...r }] }); })} />
                  <IconButton icon={s.is_active ? LuUserX : LuUserCheck} label={s.is_active ? 'Deactivate' : 'Activate'} className={s.is_active ? 'hover:text-danger' : 'hover:text-success'} onClick={() => setToggle(s)} />
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <StudentForm item={edit} classes={classes ?? []} onClose={() => setEdit(null)} onSaved={(r) => { setEdit(null); reload(); if (r?.password) setCreds({ title: 'Student account created', rows: [{ label: `Student · Roll #${r.roll_no} · ${r.admission_no}`, username: r.username, password: r.password }] }); }} />
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
      <ConfirmDialog open={!!toggle} onClose={() => setToggle(null)} tone={toggle?.is_active ? 'danger' : 'primary'} title={toggle?.is_active ? 'Deactivate student?' : 'Reactivate student?'}
        message={toggle?.is_active ? `${toggle?.full_name} will be signed out and won’t be able to log in. Records are kept and can be restored.` : `${toggle?.full_name} will be able to sign in again.`}
        confirmLabel={toggle?.is_active ? 'Deactivate' : 'Activate'} onConfirm={async () => { await act(() => post(`/api/admin/students/${toggle.id}/${toggle.is_active ? 'deactivate' : 'activate'}`), 'Updated'); reload(); }} />
    </>
  );
}

function StudentForm({ item, classes, onClose, onSaved }: { item: any; classes: any[]; onClose: () => void; onSaved: (r?: any) => void }) {
  const f = useForm<Record<string, any>>(EMPTY_STUDENT);
  const toast = useToast();
  const { data: full } = useApi<any>(item?.id ? `/api/staff/students/${item.id}` : null);
  useEffect(() => { f.setErrors({}); if (!item?.id) f.setValues(EMPTY_STUDENT); }, [item]); // eslint-disable-line
  useEffect(() => {
    if (full && item?.id) { const p = full.profile; f.setValues({ full_name: p.full_name, username: p.username, email: p.email ?? '', phone: p.phone ?? '', class_id: p.class_id, roll_no: p.roll_no, date_of_birth: p.date_of_birth, gender: p.gender, guardian_name: p.guardian_name, guardian_phone: p.guardian_phone, address: p.address }); }
  }, [full]); // eslint-disable-line
  const save = async () => {
    try {
      const r = await f.submit((v) => (item?.id ? put(`/api/admin/students/${item.id}`, v) : post('/api/admin/students', v)));
      toast(item?.id ? 'Student updated' : 'Student added'); onSaved(r);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open={!!item} onClose={onClose} size="lg" title={item?.id ? 'Edit student' : 'Add student'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} onClick={save}>{item?.id ? 'Save changes' : 'Create student'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Full name" required {...f.bind('full_name')} />
        {!item?.id ? <Input label="Username" hint="Leave blank to generate automatically" {...f.bind('username')} /> : <Input label="Username" value={f.values.username} disabled />}
        <Select label="Class" required {...f.bind('class_id')}><option value="">Select…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Input label="Roll number" type="number" min={1} hint={item?.id ? undefined : 'Leave blank for next available'} {...f.bind('roll_no')} />
        <Input label="Date of birth" type="date" required {...f.bind('date_of_birth')} />
        <Select label="Gender" required {...f.bind('gender')}><option value="">Select…</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></Select>
        <Input label="Guardian name" required {...f.bind('guardian_name')} />
        <Input label="Guardian phone" required {...f.bind('guardian_phone')} />
        <Input label="Student email" type="email" {...f.bind('email')} />
        <Input label="Student phone" {...f.bind('phone')} />
        <Textarea label="Address" rows={2} className="sm:col-span-2" {...f.bind('address')} />
      </div>
    </Modal>
  );
}

// ======================= Teachers =======================
export function TeachersPage() {
  const { data, loading, reload } = useApi<any[]>('/api/admin/teachers');
  const { data: classes } = useClasses();
  const [edit, setEdit] = useState<any>(null);
  const [assign, setAssign] = useState<any>(null);
  const [creds, setCreds] = useState<Creds>(null);
  const [toggle, setToggle] = useState<any>(null);
  const [q, setQ] = useState('');
  const act = useAction();
  const list = (data ?? []).filter((t) => `${t.full_name} ${t.specialization} ${t.employee_no}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Teachers" subtitle="Manage teacher accounts and their class & subject assignments." actions={<><SearchInput value={q} onChange={setQ} placeholder="Search teachers…" /><Button icon={LuUserPlus} onClick={() => setEdit({})}>Add teacher</Button></>} />
      {loading ? <LoadingBlock /> : !list.length ? <Card><EmptyState icon={LuGraduationCap} title="No teachers found" /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.map((t, i) => (
            <div key={t.id} className={cx('card card-hover page-enter flex flex-col p-5', !t.is_active && 'opacity-60')} style={{ animationDelay: `${Math.min(i, 9) * 40}ms` }}>
              <div className="flex items-start gap-3">
                <Avatar name={t.full_name} />
                <div className="min-w-0 flex-1"><p className="font-semibold">{t.full_name}</p><p className="text-xs text-slate-500">{t.employee_no} · {t.specialization || '—'} · {t.qualification || '—'}</p></div>
                <StatusBadge status={t.is_active ? 'active' : 'inactive'} />
              </div>
              {!!t.can_manage_all_classes && <Badge tone="violet" className="mt-3 self-start"><LuShieldCheck /> Can manage all classes</Badge>}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {t.assignments.length ? t.assignments.map((a: any) => <Badge key={a.id} tone={a.is_class_teacher ? 'green' : 'sky'}>{a.class_name} · {a.subject}{a.is_class_teacher ? ' ★' : ''}</Badge>) : <span className="text-sm text-slate-400">No assignments yet</span>}
              </div>
              <div className="mt-auto flex flex-wrap gap-1 pt-4">
                <Button size="sm" variant="secondary" icon={LuLink} onClick={() => setAssign(t)}>Assignments</Button>
                <IconButton icon={LuPencil} label="Edit" onClick={() => setEdit(t)} />
                <IconButton icon={LuKeyRound} label="Reset password" onClick={() => act(async () => { const r = await post(`/api/admin/teachers/${t.id}/reset-password`); setCreds({ title: 'Password reset', rows: [{ label: t.full_name, ...r }] }); })} />
                <IconButton icon={t.is_active ? LuUserX : LuUserCheck} label={t.is_active ? 'Deactivate' : 'Activate'} onClick={() => setToggle(t)} />
              </div>
            </div>
          ))}
        </div>
      )}
      <TeacherForm item={edit} onClose={() => setEdit(null)} onSaved={(r) => { setEdit(null); reload(); if (r?.password) setCreds({ title: 'Teacher account created', rows: [{ label: `Teacher · ${r.employee_no}`, username: r.username, password: r.password }] }); }} />
      <AssignmentsModal teacher={assign} classes={classes ?? []} onClose={() => setAssign(null)} onChanged={reload} />
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
      <ConfirmDialog open={!!toggle} onClose={() => setToggle(null)} title={toggle?.is_active ? 'Deactivate teacher?' : 'Activate teacher?'} tone={toggle?.is_active ? 'danger' : 'primary'}
        message={toggle?.is_active ? 'They will be signed out immediately and cannot log in. Their records remain.' : 'They will be able to sign in again.'} confirmLabel={toggle?.is_active ? 'Deactivate' : 'Activate'}
        onConfirm={async () => { await act(() => post(`/api/admin/teachers/${toggle.id}/${toggle.is_active ? 'deactivate' : 'activate'}`), 'Updated'); reload(); }} />
    </>
  );
}

function TeacherForm({ item, onClose, onSaved }: { item: any; onClose: () => void; onSaved: (r?: any) => void }) {
  const f = useForm<Record<string, any>>({});
  const toast = useToast();
  useEffect(() => { if (item) f.setValues({ full_name: item.full_name ?? '', username: '', email: item.email ?? '', phone: item.phone ?? '', qualification: item.qualification ?? '', specialization: item.specialization ?? '', joining_date: item.joining_date ?? '', can_manage_all_classes: !!item.can_manage_all_classes }); f.setErrors({}); }, [item]); // eslint-disable-line
  const save = async () => {
    try { const r = await f.submit((v) => (item?.id ? put(`/api/admin/teachers/${item.id}`, v) : post('/api/admin/teachers', v))); toast(item?.id ? 'Teacher updated' : 'Teacher added'); onSaved(r); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open={!!item} onClose={onClose} size="lg" title={item?.id ? 'Edit teacher' : 'Add teacher'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Full name" required {...f.bind('full_name')} placeholder="e.g. Ms. Sara Ahmed" />
        {!item?.id && <Input label="Username" hint="Optional — generated if blank" {...f.bind('username')} />}
        <Input label="Email" type="email" {...f.bind('email')} />
        <Input label="Phone" {...f.bind('phone')} />
        <Input label="Qualification" {...f.bind('qualification')} />
        <Input label="Specialization" {...f.bind('specialization')} />
        <Input label="Joining date" type="date" {...f.bind('joining_date')} />
        {item?.id && <div className="sm:col-span-2"><Checkbox label="Grant permission to manage all classes" hint="Lets this teacher mark attendance, enter marks and manage homework for every class." checked={!!f.values.can_manage_all_classes} onChange={(v) => f.set('can_manage_all_classes', v)} /></div>}
      </div>
    </Modal>
  );
}

function AssignmentsModal({ teacher, classes, onClose, onChanged }: { teacher: any; classes: any[]; onClose: () => void; onChanged: () => void }) {
  const f = useForm({ class_id: '', subject_id: '', is_class_teacher: false });
  const [list, setList] = useState<any[]>([]);
  const act = useAction();
  useEffect(() => { setList(teacher?.assignments ?? []); f.reset(); }, [teacher]); // eslint-disable-line
  const subjects = classes.find((c) => c.id === Number(f.values.class_id))?.subjects ?? [];
  const add = async () => {
    const r = await act(() => post('/api/admin/teacher-assignments', { teacher_id: teacher.id, ...f.values }), 'Assignment saved');
    if (r) {
      const cls = classes.find((c) => c.id === Number(f.values.class_id));
      const sub = subjects.find((s: any) => s.subject_id === Number(f.values.subject_id));
      setList((l) => [...l.filter((x) => x.id !== r.id).map((x) => (f.values.is_class_teacher && x.class_id === cls.id ? { ...x, is_class_teacher: 0 } : x)), { id: r.id, class_id: cls.id, class_name: cls.name, subject: sub.name, is_class_teacher: f.values.is_class_teacher ? 1 : 0 }]);
      f.reset(); onChanged();
    }
  };
  return (
    <Modal open={!!teacher} onClose={onClose} size="lg" title={`Assignments · ${teacher?.full_name ?? ''}`}>
      <div className="grid gap-3 rounded-2xl bg-mist p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Select label="Class" {...f.bind('class_id')}><option value="">Select…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Subject" {...f.bind('subject_id')}><option value="">Select…</option>{subjects.map((s: any) => <option key={s.subject_id} value={s.subject_id}>{s.name}</option>)}</Select>
        <Button icon={LuPlus} onClick={add} disabled={!f.values.class_id || !f.values.subject_id}>Assign</Button>
        <div className="sm:col-span-3"><Checkbox label="Make class teacher for this class" checked={f.values.is_class_teacher} onChange={(v) => f.set('is_class_teacher', v)} hint="Replaces any existing class teacher. If the subject is already assigned to someone else, it is reassigned." /></div>
      </div>
      <ul className="mt-4 divide-y divide-slate-100">
        {!list.length && <li className="py-6 text-center text-sm text-slate-500">No assignments yet.</li>}
        {list.map((a) => (
          <li key={a.id} className="flex items-center justify-between py-2.5 text-sm"><span><strong>{a.class_name}</strong> · {a.subject} {!!a.is_class_teacher && <Badge tone="green" className="ml-1">Class teacher</Badge>}</span>
            <IconButton icon={LuTrash2} label="Remove" className="hover:text-danger" onClick={() => act(async () => { await del(`/api/admin/teacher-assignments/${a.id}`); setList((l) => l.filter((x) => x.id !== a.id)); onChanged(); }, 'Assignment removed')} /></li>
        ))}
      </ul>
    </Modal>
  );
}

// ======================= Parents =======================
export function ParentsPage() {
  const { data, loading, reload } = useApi<any[]>('/api/admin/parents');
  const { data: students } = useApi<any[]>('/api/admin/students?status=active');
  const [creating, setCreating] = useState(false);
  const [linking, setLinking] = useState<any>(null);
  const [creds, setCreds] = useState<Creds>(null);
  const [q, setQ] = useState('');
  const act = useAction();
  const f = useForm<Record<string, any>>({ full_name: '', username: '', email: '', phone: '', occupation: '', student_id: '', relationship: 'father' });
  const link = useForm({ student_id: '', relationship: 'father' });
  const list = (data ?? []).filter((p) => `${p.full_name} ${p.username} ${p.phone}`.toLowerCase().includes(q.toLowerCase()));
  const create = async () => {
    try {
      const r = await f.submit((v) => post('/api/admin/parents', { ...v, links: v.student_id ? [{ student_id: Number(v.student_id), relationship: v.relationship }] : [] }));
      setCreating(false); f.reset(); reload(); setCreds({ title: 'Parent account created', rows: [{ label: 'Parent', username: r.username, password: r.password }] });
    } catch (e: any) { act(() => Promise.reject(e)); }
  };
  return (
    <>
      <PageHeader title="Parents" subtitle="Parent accounts can only see children linked to them." actions={<><SearchInput value={q} onChange={setQ} placeholder="Search parents…" /><Button icon={LuUserPlus} onClick={() => setCreating(true)}>Add parent</Button></>} />
      {loading ? <LoadingBlock /> : (
        <Card padded={false}>
          <Table head={['Parent', 'Contact', 'Linked children', 'Status', '']} empty={!list.length}>
            {list.map((p) => (
              <tr key={p.id}>
                <td><span className="flex items-center gap-3"><Avatar name={p.full_name} size="sm" /><span><span className="block font-medium">{p.full_name}</span><span className="text-xs text-slate-500">@{p.username}</span></span></span></td>
                <td className="text-sm"><span className="block">{p.phone ?? '—'}</span><span className="text-xs text-slate-500">{p.email ?? ''}</span></td>
                <td><div className="flex flex-wrap gap-1.5">{p.children.map((c: any) => (
                  <span key={c.link_id} className="inline-flex items-center gap-1 rounded-full bg-ice py-0.5 pr-1 pl-2.5 text-xs font-medium text-brand">{c.full_name} · {c.class_name}
                    <button aria-label={`Unlink ${c.full_name}`} onClick={() => act(async () => { await del(`/api/admin/parent-links/${c.link_id}`); reload(); }, 'Unlinked')} className="rounded-full p-0.5 hover:bg-white">×</button></span>))}
                  {!p.children.length && <span className="text-xs text-slate-400">None</span>}</div></td>
                <td><StatusBadge status={p.is_active ? 'active' : 'inactive'} /></td>
                <td className="text-right whitespace-nowrap">
                  <IconButton icon={LuLink} label="Link child" onClick={() => { link.reset(); setLinking(p); }} />
                  <IconButton icon={LuKeyRound} label="Reset password" onClick={() => act(async () => { const r = await post(`/api/admin/parents/${p.id}/reset-password`); setCreds({ title: 'Password reset', rows: [{ label: p.full_name, ...r }] }); })} />
                  <IconButton icon={p.is_active ? LuUserX : LuUserCheck} label={p.is_active ? 'Deactivate' : 'Activate'} onClick={() => act(async () => { await post(`/api/admin/parents/${p.id}/${p.is_active ? 'deactivate' : 'activate'}`); reload(); }, 'Updated')} />
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} size="lg" title="Add parent" footer={<><Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button><Button loading={f.busy} onClick={create}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Full name" required {...f.bind('full_name')} /><Input label="Username" hint="Optional" {...f.bind('username')} />
          <Input label="Phone" {...f.bind('phone')} /><Input label="Email" type="email" {...f.bind('email')} />
          <Input label="Occupation" {...f.bind('occupation')} className="sm:col-span-2" />
          <Select label="Link child (optional)" {...f.bind('student_id')}><option value="">—</option>{students?.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.class_name}</option>)}</Select>
          <Select label="Relationship" {...f.bind('relationship')}><option value="father">Father</option><option value="mother">Mother</option><option value="guardian">Guardian</option></Select>
        </div>
      </Modal>
      <Modal open={!!linking} onClose={() => setLinking(null)} title={`Link child to ${linking?.full_name ?? ''}`} footer={<><Button variant="outline" onClick={() => setLinking(null)}>Cancel</Button><Button disabled={!link.values.student_id} onClick={() => act(async () => { await post(`/api/admin/parents/${linking.id}/links`, link.values); setLinking(null); reload(); }, 'Child linked')}>Link</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Student" {...link.bind('student_id')}><option value="">Select…</option>{students?.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.class_name}</option>)}</Select>
          <Select label="Relationship" {...link.bind('relationship')}><option value="father">Father</option><option value="mother">Mother</option><option value="guardian">Guardian</option></Select>
        </div>
      </Modal>
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
    </>
  );
}

export { LuUsers };
