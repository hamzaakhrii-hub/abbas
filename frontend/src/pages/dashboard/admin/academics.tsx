import { useEffect, useState } from 'react';
import { LuBookOpen, LuCalendarDays, LuClipboardCheck, LuNotebookPen, LuPencil, LuPlus, LuSchool, LuTrash2, LuTriangleAlert, LuPrinter, LuUsers } from 'react-icons/lu';
import { useApi, useForm } from '../../../lib/hooks';
import { del, post, put } from '../../../lib/api';
import { Link } from '../../../lib/router';
import { fmtDate } from '../../../lib/format';
import { Alert, Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, IconButton, Input, LoadingBlock, Modal, PageHeader, Select, StatusBadge, Table, Tabs, Textarea, useAction, useToast } from '../../../components/ui';
import { DAYS } from '../../../../../shared/school';
import { TimetableGrid } from '../shared';
import { ResultSheet } from '../staff';
import { useClasses } from './people';

// ======================= Classes & subjects =======================
export function ClassesAdminPage() {
  const { data: classes, loading, reload } = useClasses();
  const { data: subjects, reload: reloadSubjects } = useApi<any[]>('/api/admin/subjects');
  const [tab, setTab] = useState<'classes' | 'subjects'>('classes');
  const [edit, setEdit] = useState<any>(null);
  const [subEdit, setSubEdit] = useState<any>(null);
  const [adding, setAdding] = useState<any>(null);
  const act = useAction();
  const cf = useForm<Record<string, any>>({});
  const sf = useForm<Record<string, any>>({});
  const af = useForm({ subject_id: '', max_marks: '100' });
  useEffect(() => { if (edit) cf.setValues({ description: edit.description, room: edit.room ?? '', capacity: edit.capacity, section: edit.section, is_active: !!edit.is_active }); }, [edit]); // eslint-disable-line
  useEffect(() => { if (subEdit) sf.setValues({ code: subEdit.code ?? '', name: subEdit.name ?? '', description: subEdit.description ?? '', is_active: subEdit.is_active !== 0 }); sf.setErrors({}); }, [subEdit]); // eslint-disable-line

  return (
    <>
      <PageHeader title="Classes & subjects" subtitle="Manage Classes 1–10, their subjects and maximum marks." actions={tab === 'subjects' && <Button icon={LuPlus} onClick={() => setSubEdit({})}>New subject</Button>} />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'classes', label: 'Classes', count: classes?.length }, { id: 'subjects', label: 'Subjects', count: subjects?.length }]} /></div>
      {tab === 'classes' && (loading ? <LoadingBlock /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {classes?.map((c, i) => (
            <Card key={c.id} className="page-enter" title={<span className="flex items-center gap-2">{c.name} {!c.is_active && <Badge tone="slate">Inactive</Badge>}</span>} icon={LuSchool}
              action={<div className="flex gap-1"><Button size="sm" variant="secondary" icon={LuPlus} onClick={() => { af.reset(); setAdding(c); }}>Subject</Button><IconButton icon={LuPencil} label="Edit class" onClick={() => setEdit(c)} /></div>}>
              <div style={{ animationDelay: `${i * 30}ms` }}>
                <p className="text-sm text-slate-600">{c.description}</p>
                <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-500"><span className="flex items-center gap-1"><LuUsers /> {c.students}/{c.capacity}</span><span>Room {c.room ?? '—'}</span><span>Class teacher: <strong className="text-navy">{c.class_teacher ?? 'Not assigned'}</strong></span></div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {c.subjects.map((s: any) => (
                    <span key={s.id} className="inline-flex items-center gap-1 rounded-full bg-mist py-1 pr-1 pl-3 text-xs font-medium">{s.name} <span className="text-slate-400">/{s.max_marks}</span>
                      <button aria-label={`Remove ${s.name}`} onClick={() => act(async () => { await del(`/api/admin/class-subjects/${s.id}`); reload(); }, 'Subject removed')} className="rounded-full px-1.5 text-slate-400 hover:bg-red-50 hover:text-danger">×</button></span>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ))}
      {tab === 'subjects' && (
        <Card padded={false}>
          <Table head={['Code', 'Subject', 'Taught in', 'Status', '']} empty={!subjects?.length}>
            {subjects?.map((s) => <tr key={s.id}><td className="font-mono text-xs">{s.code}</td><td className="font-medium">{s.name}</td><td>{s.classes} classes</td><td><StatusBadge status={s.is_active ? 'active' : 'inactive'} /></td><td className="text-right"><IconButton icon={LuPencil} label="Edit" onClick={() => setSubEdit(s)} /></td></tr>)}
          </Table>
        </Card>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Edit ${edit?.name ?? ''}`} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={cf.busy} onClick={() => act(async () => { await cf.submit((v) => put(`/api/admin/classes/${edit.id}`, { ...v, capacity: Number(v.capacity) })); setEdit(null); reload(); }, 'Class updated')}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Textarea label="Description" rows={3} className="sm:col-span-3" {...cf.bind('description')} />
          <Input label="Room" {...cf.bind('room')} /><Input label="Section" {...cf.bind('section')} /><Input label="Capacity" type="number" min={1} {...cf.bind('capacity')} />
          <div className="sm:col-span-3"><Checkbox label="Class is active" checked={!!cf.values.is_active} onChange={(v) => cf.set('is_active', v)} /></div>
        </div>
      </Modal>
      <Modal open={!!adding} onClose={() => setAdding(null)} title={`Add subject to ${adding?.name ?? ''}`} footer={<><Button variant="outline" onClick={() => setAdding(null)}>Cancel</Button><Button disabled={!af.values.subject_id} onClick={() => act(async () => { await post(`/api/admin/classes/${adding.id}/subjects`, { subject_id: Number(af.values.subject_id), max_marks: Number(af.values.max_marks) }); setAdding(null); reload(); }, 'Subject added')}>Add</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Subject" {...af.bind('subject_id')}><option value="">Select…</option>{subjects?.filter((s) => !adding?.subjects.some((x: any) => x.subject_id === s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Input label="Max marks" type="number" min={1} {...af.bind('max_marks')} />
        </div>
      </Modal>
      <Modal open={!!subEdit} onClose={() => setSubEdit(null)} title={subEdit?.id ? 'Edit subject' : 'New subject'} footer={<><Button variant="outline" onClick={() => setSubEdit(null)}>Cancel</Button><Button loading={sf.busy} onClick={() => act(async () => { await sf.submit((v) => (subEdit.id ? put(`/api/admin/subjects/${subEdit.id}`, v) : post('/api/admin/subjects', v))); setSubEdit(null); reloadSubjects(); }, 'Subject saved')}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Input label="Code" required {...sf.bind('code')} placeholder="e.g. ENG" /><Input label="Name" required {...sf.bind('name')} />
          <Textarea label="Description" rows={2} className="sm:col-span-2" {...sf.bind('description')} />
          {subEdit?.id && <div className="sm:col-span-2"><Checkbox label="Subject is active" checked={!!sf.values.is_active} onChange={(v) => sf.set('is_active', v)} /></div>}
        </div>
      </Modal>
    </>
  );
}

// ======================= Examinations =======================
export function ExamsAdminPage() {
  const { data: classes } = useClasses();
  const [classId, setClassId] = useState('');
  const { data: exams, loading, reload } = useApi<any[]>(`/api/staff/exams${classId ? `?class_id=${classId}` : ''}`);
  const [edit, setEdit] = useState<any>(null);
  const [sheet, setSheet] = useState<number | null>(null);
  const [delId, setDelId] = useState<number | null>(null);
  const f = useForm<Record<string, any>>({});
  const act = useAction();
  const toast = useToast();
  useEffect(() => { if (edit) { f.setValues({ class_id: edit.class_id ?? '', name: edit.name ?? '', term: edit.term ?? 'term', start_date: edit.start_date ?? '', end_date: edit.end_date ?? '', all_classes: false }); f.setErrors({}); } }, [edit]); // eslint-disable-line
  const save = async () => {
    try {
      const r = await f.submit((v) => (edit.id ? put(`/api/admin/exams/${edit.id}`, v) : post('/api/admin/exams', v)));
      toast(edit.id ? 'Examination updated' : `Created ${r.created} examination(s)`); setEdit(null); reload();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <PageHeader title="Examinations & results" subtitle="Schedule exams, monitor marks entry and publish results. Grades use the rules in Settings." actions={<><Link to="/admin/marks" className="inline-flex h-10 items-center gap-2 rounded-xl bg-ice px-4 text-sm font-semibold text-brand"><LuNotebookPen /> Enter marks</Link><Button icon={LuPlus} onClick={() => setEdit({})}>New examination</Button></>} />
      <select aria-label="Filter class" value={classId} onChange={(e) => setClassId(e.target.value)} className="input select-input mb-5 sm:w-52"><option value="">All classes</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      {loading ? <LoadingBlock /> : (
        <Card padded={false}>
          <Table head={['Examination', 'Class', 'Dates', 'Marked', 'Status', '']} empty={!exams?.length}>
            {exams?.map((e) => (
              <tr key={e.id}>
                <td className="font-medium">{e.name}</td><td>{e.class_name}</td><td className="whitespace-nowrap text-slate-600">{fmtDate(e.start_date)} – {fmtDate(e.end_date)}</td>
                <td>{e.students_marked} students</td><td><StatusBadge status={e.status} /></td>
                <td className="text-right whitespace-nowrap">
                  <Button size="sm" variant="secondary" icon={LuClipboardCheck} onClick={() => setSheet(e.id)}>Result sheet</Button>
                  <IconButton icon={LuPencil} label="Edit" onClick={() => setEdit(e)} />
                  <IconButton icon={LuTrash2} label="Delete" className="hover:text-danger" disabled={e.status === 'published'} onClick={() => setDelId(e.id)} />
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit examination' : 'New examination'} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={f.busy} onClick={save}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" required className="sm:col-span-2" placeholder="e.g. Final Term Examination" {...f.bind('name')} />
          {!edit?.id && <div className="sm:col-span-2"><Checkbox label="Create for all classes (1–10)" checked={!!f.values.all_classes} onChange={(v) => f.set('all_classes', v)} /></div>}
          {!edit?.id && !f.values.all_classes && <Select label="Class" required {...f.bind('class_id')}><option value="">Select…</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          <Select label="Term" {...f.bind('term')}><option value="term-1">First term</option><option value="mid">Mid-term</option><option value="term-2">Final term</option><option value="test">Class test</option><option value="term">Other</option></Select>
          <Input label="Start date" type="date" required {...f.bind('start_date')} /><Input label="End date" type="date" required {...f.bind('end_date')} />
        </div>
      </Modal>
      <Modal open={!!sheet} onClose={() => setSheet(null)} size="xl" title="Result sheet">{sheet && <ResultSheet examId={sheet} canPublish onChanged={reload} />}</Modal>
      <ConfirmDialog open={!!delId} onClose={() => setDelId(null)} title="Delete examination?" message="All marks entered for this examination will be deleted." confirmLabel="Delete" onConfirm={async () => { await act(() => del(`/api/admin/exams/${delId}`), 'Examination deleted'); reload(); }} />
    </>
  );
}

// ======================= Timetable =======================
export function TimetableAdminPage() {
  const { data: classes } = useClasses();
  const { data: teachers } = useApi<any[]>('/api/admin/teachers');
  const [view, setView] = useState<'class' | 'teacher'>('class');
  const [classId, setClassId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  useEffect(() => { if (!classId && classes?.length) setClassId(String(classes[0].id)); }, [classes, classId]);
  useEffect(() => { if (!teacherId && teachers?.length) setTeacherId(String(teachers[0].id)); }, [teachers, teacherId]);
  const q = view === 'class' ? (classId ? `class_id=${classId}` : null) : teacherId ? `teacher_id=${teacherId}` : null;
  const { data: slots, loading, reload } = useApi<any[]>(q ? `/api/admin/timetable?${q}` : null);
  const { data: conflicts, reload: reloadConflicts } = useApi<any[]>('/api/admin/timetable/conflicts');
  const [edit, setEdit] = useState<any>(null);
  const [clash, setClash] = useState<any[] | null>(null);
  const f = useForm<Record<string, any>>({});
  const act = useAction();
  const toast = useToast();
  const cls = classes?.find((c) => c.id === Number(f.values.class_id));
  useEffect(() => { if (edit) { f.setValues({ class_id: edit.class_id ?? classId, subject_id: edit.subject_id ?? '', teacher_id: edit.teacher_id ?? '', day_of_week: edit.day_of_week ?? 1, start_time: edit.start_time ?? '08:00', end_time: edit.end_time ?? '08:40', room: edit.room ?? (classes?.find((c) => c.id === Number(classId))?.room ?? '') }); setClash(null); f.setErrors({}); } }, [edit]); // eslint-disable-line
  // Suggest the assigned teacher when a subject is picked.
  const { data: assigns } = useApi<any[]>('/api/admin/teacher-assignments');
  useEffect(() => {
    if (!edit || edit.id) return;
    const a = assigns?.find((x) => x.class_id === Number(f.values.class_id) && x.subject_id === Number(f.values.subject_id));
    if (a) f.set('teacher_id', a.teacher_id);
  }, [f.values.subject_id, f.values.class_id]); // eslint-disable-line

  const save = async (force = false) => {
    try {
      await f.submit((v) => (edit.id ? put(`/api/admin/timetable/${edit.id}`, { ...v, force }) : post('/api/admin/timetable', { ...v, force })));
      toast(force ? 'Saved despite conflicts' : 'Period saved'); setEdit(null); reload(); reloadConflicts();
    } catch (e: any) {
      if (e.status === 409 && e.details?.conflicts) setClash(e.details.conflicts);
      else toast(e.message, 'error');
    }
  };
  return (
    <>
      <PageHeader title="Timetable" subtitle="Build weekly class timetables. Teacher, class and room clashes are detected automatically." actions={<><Button variant="outline" icon={LuPrinter} onClick={() => window.print()}>Print</Button><Button icon={LuPlus} onClick={() => setEdit({})}>Add period</Button></>} />
      {!!conflicts?.length && <div className="mb-5"><Alert tone="amber" icon={LuTriangleAlert}><strong>{conflicts.length} conflict(s) in the timetable:</strong><ul className="mt-1 list-disc pl-5">{conflicts.slice(0, 5).map((c, i) => <li key={i}>{c.message}</li>)}</ul></Alert></div>}
      <div className="no-print mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs value={view} onChange={setView} tabs={[{ id: 'class', label: 'By class' }, { id: 'teacher', label: 'By teacher' }]} />
        {view === 'class'
          ? <select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} className="input select-input sm:w-48">{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          : <select aria-label="Teacher" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="input select-input sm:w-64">{teachers?.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>}
        <span className="text-sm text-slate-500 sm:ml-auto">Click a period to edit it.</span>
      </div>
      {loading ? <LoadingBlock rows={6} /> : <TimetableGrid slots={slots ?? []} show={view === 'class' ? 'teacher' : 'class'} onSlotClick={(s) => setEdit(s)} />}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit period' : 'Add period'} footer={<>
        {edit?.id && <Button variant="danger" className="mr-auto" icon={LuTrash2} onClick={() => act(async () => { await del(`/api/admin/timetable/${edit.id}`); setEdit(null); reload(); reloadConflicts(); }, 'Period removed')}>Delete</Button>}
        <Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
        {clash ? <Button variant="danger" onClick={() => save(true)}>Save anyway</Button> : <Button loading={f.busy} onClick={() => save(false)}>Save</Button>}</>}>
        {clash && <div className="mb-4"><Alert tone="red" icon={LuTriangleAlert}><strong>This period clashes:</strong><ul className="mt-1 list-disc pl-5">{clash.map((c, i) => <li key={i}>{c.message}</li>)}</ul><p className="mt-2">Change the day, time, teacher or room — or save anyway if this is intentional.</p></Alert></div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Class" required {...f.bind('class_id')} onChange={(e) => { f.set('class_id', e.target.value); f.set('subject_id', ''); setClash(null); }}><option value="">Select…</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select label="Subject" required {...f.bind('subject_id')}><option value="">Select…</option>{cls?.subjects.map((s: any) => <option key={s.subject_id} value={s.subject_id}>{s.name}</option>)}</Select>
          <Select label="Teacher" {...f.bind('teacher_id')} onChange={(e) => { f.set('teacher_id', e.target.value); setClash(null); }}><option value="">— None —</option>{teachers?.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</Select>
          <Select label="Day" {...f.bind('day_of_week')} onChange={(e) => { f.set('day_of_week', e.target.value); setClash(null); }}>{[1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}</Select>
          <Input label="Start time" type="time" {...f.bind('start_time')} onChange={(e) => { f.set('start_time', e.target.value); setClash(null); }} />
          <Input label="End time" type="time" {...f.bind('end_time')} onChange={(e) => { f.set('end_time', e.target.value); setClash(null); }} />
          <Input label="Room" {...f.bind('room')} onChange={(e) => { f.set('room', e.target.value); setClash(null); }} />
        </div>
      </Modal>
    </>
  );
}

export { LuBookOpen, LuCalendarDays };
