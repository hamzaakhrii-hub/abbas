import { useEffect, useRef, useState } from 'react';
import { LuActivity, LuCalendarDays, LuDownload, LuFileSpreadsheet, LuImage, LuMail, LuMailOpen, LuPlay, LuPlus, LuSave, LuSearch, LuTrash2, LuUpload, LuZap, LuUsers, LuWallet, LuAward, LuUserPlus, LuCircleCheck, LuCircleX, LuDatabaseBackup, LuHardDriveDownload, LuMailPlus, LuSend, LuPackage, LuArchiveRestore } from 'react-icons/lu';
import { useApi, useForm } from '../../../lib/hooks';
import { del, download, fileToUpload, post, put } from '../../../lib/api';
import { navigate } from '../../../lib/router';
import { fmtDate, fmtDateTime, timeAgo, titleCase, todayStr } from '../../../lib/format';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, Input, LoadingBlock, Modal, PageHeader, Select, StatusBadge, Table, Tabs, Textarea, cx, useAction, useToast } from '../../../components/ui';
import { GALLERY_CATEGORIES } from '../../../../../shared/school';
import { useClasses } from './people';

// ======================= Reports & exports =======================
export function ReportsPage() {
  const { data: classes } = useClasses();
  const { data: exams } = useApi<any[]>('/api/staff/exams');
  const { data: students } = useApi<any[]>('/api/admin/students?status=all');
  const [classId, setClassId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(todayStr());
  const [examId, setExamId] = useState('');
  const [studentId, setStudentId] = useState('');
  const act = useAction();
  const qs = (extra: Record<string, string> = {}) => { const p = new URLSearchParams({ ...(classId ? { class_id: classId } : {}), ...extra }); const s = p.toString(); return s ? `?${s}` : ''; };
  const exports = [
    { icon: LuUsers, title: 'Students', desc: 'Profiles, guardians, attendance %', go: () => download(`/api/admin/export/students${qs()}`) },
    { icon: LuCalendarDays, title: 'Attendance', desc: 'Daily records for the date range', go: () => download(`/api/admin/export/attendance${qs({ ...(from ? { from } : {}), to })}`) },
    { icon: LuWallet, title: 'Fees', desc: 'Fee records, payments and balances', go: () => download(`/api/admin/export/fees${qs()}`) },
    { icon: LuUserPlus, title: 'Admissions', desc: 'All applications and decisions', go: () => download('/api/admin/export/admissions') },
  ];
  return (
    <>
      <PageHeader title="Reports" subtitle="Generate individual student reports and export selected records to CSV (opens in Excel or Google Sheets)." />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Card title="Student report" icon={LuSearch}>
          <p className="mb-4 text-sm text-slate-600">Full profile with attendance, results, homework, fees and feedback — printable.</p>
          <Select label="Student" value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">Select student…</option>{students?.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.class_name} · #{s.roll_no}</option>)}</Select>
          <Button className="mt-4" disabled={!studentId} onClick={() => navigate(`/admin/students/${studentId}`)}>Open report</Button>
        </Card>
        <Card title="CSV exports" icon={LuFileSpreadsheet}>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Select label="Class filter" value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">All classes</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            <Input label="Attendance from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input label="Attendance to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {exports.map((x) => (
              <button key={x.title} onClick={() => act(x.go, `${x.title} export downloaded`)} className="group flex items-center gap-3 rounded-2xl border border-slate-100 p-4 text-left transition hover:border-sky hover:bg-mist">
                <span className="flex size-10 items-center justify-center rounded-xl bg-ice text-lg text-brand"><x.icon /></span>
                <span className="flex-1"><span className="block font-semibold">{x.title}</span><span className="text-xs text-slate-500">{x.desc}</span></span><LuDownload className="text-slate-400 group-hover:text-brand" />
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-slate-100 p-4 sm:flex-row sm:items-end">
            <Select label="Examination results" value={examId} onChange={(e) => setExamId(e.target.value)} className="flex-1"><option value="">Select examination…</option>{exams?.map((e) => <option key={e.id} value={e.id}>{e.class_name} — {e.name}</option>)}</Select>
            <Button variant="secondary" icon={LuAward} disabled={!examId} onClick={() => act(() => download(`/api/admin/export/results?exam_id=${examId}`), 'Results exported')}>Export results</Button>
          </div>
        </Card>
      </div>
    </>
  );
}

// ======================= Gallery =======================
export function GalleryAdminPage() {
  const { data, loading, reload } = useApi<any[]>('/api/public/gallery');
  const [open, setOpen] = useState(false);
  const [delItem, setDelItem] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const f = useForm({ title: '', category: 'activities' });
  const toast = useToast();
  const act = useAction();
  const upload = async () => {
    if (!file) return f.setErrors({ file: 'Choose an image.' });
    try { const up = await fileToUpload(file, 4); await f.submit((v) => post('/api/admin/gallery', { ...v, file: up })); toast('Photo added to gallery'); setOpen(false); f.reset(); setFile(null); reload(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <PageHeader title="Gallery" subtitle="Photos shown on the public website. Replace the illustrated placeholders with real school photos." actions={<Button icon={LuUpload} onClick={() => setOpen(true)}>Add photo</Button>} />
      {loading ? <LoadingBlock /> : !data?.length ? <Card><EmptyState icon={LuImage} title="No photos yet" /></Card> : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {data.map((g) => (
            <div key={g.id} className="group card overflow-hidden">
              <img src={g.image_url} alt={g.title} className="aspect-[4/3] w-full object-cover" loading="lazy" />
              <div className="flex items-center justify-between gap-2 p-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{g.title}</p><p className="text-xs text-slate-500">{titleCase(g.category)}</p></div><IconButton icon={LuTrash2} label="Delete" className="hover:text-danger" onClick={() => setDelItem(g)} /></div>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Add photo" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button loading={f.busy} icon={LuUpload} onClick={upload}>Upload</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Title" required {...f.bind('title')} />
          <Select label="Category" {...f.bind('category')}>{GALLERY_CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select>
          <div className="sm:col-span-2"><label className="label">Image (JPG, PNG or WebP · max 4 MB)</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { setFile(e.target.files?.[0] ?? null); f.setErrors({}); }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ice file:px-3 file:py-2 file:font-semibold file:text-brand" />
            {f.errors.file && <p className="mt-1 text-xs text-danger">{f.errors.file}</p>}{file && <img src={URL.createObjectURL(file)} alt="Preview" className="mt-3 max-h-48 rounded-xl" />}</div>
        </div>
      </Modal>
      <ConfirmDialog open={!!delItem} onClose={() => setDelItem(null)} title="Delete photo?" message={`“${delItem?.title}” will be removed from the website.`} confirmLabel="Delete" onConfirm={async () => { await act(() => del(`/api/admin/gallery/${delItem.id}`), 'Photo deleted'); reload(); }} />
    </>
  );
}

// ======================= Messages =======================
export function MessagesPage() {
  const { data, loading, reload } = useApi<any[]>('/api/admin/messages');
  const [open, setOpen] = useState<any>(null);
  const view = async (m: any) => { setOpen(m); if (!m.is_read) { await post(`/api/admin/messages/${m.id}/read`); reload(); } };
  return (
    <>
      <PageHeader title="Contact messages" subtitle="Messages sent from the website contact form." />
      {loading ? <LoadingBlock /> : !data?.length ? <Card><EmptyState icon={LuMail} title="Inbox is empty" /></Card> : (
        <Card padded={false}>
          <ul className="divide-y divide-slate-100">
            {data.map((m) => (
              <li key={m.id}><button onClick={() => view(m)} className={cx('flex w-full items-start gap-3 px-5 py-4 text-left transition hover:bg-mist', !m.is_read && 'bg-sky-50/50')}>
                {m.is_read ? <LuMailOpen className="mt-1 text-slate-400" /> : <LuMail className="mt-1 text-brand" />}
                <div className="min-w-0 flex-1"><p className={cx('truncate', !m.is_read && 'font-semibold')}>{m.subject}</p><p className="truncate text-sm text-slate-500">{m.name} · {m.message}</p></div>
                <span className="text-xs whitespace-nowrap text-slate-400">{timeAgo(m.created_at)}</span></button></li>
            ))}
          </ul>
        </Card>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.subject ?? ''}>
        {open && <><p className="text-sm text-slate-500">From <strong className="text-navy">{open.name}</strong>{open.email && <> · <a className="text-brand" href={`mailto:${open.email}`}>{open.email}</a></>}{open.phone && <> · <a className="text-brand" href={`tel:${open.phone}`}>{open.phone}</a></>} · {fmtDateTime(open.created_at)}</p><p className="mt-4 whitespace-pre-line">{open.message}</p></>}
      </Modal>
    </>
  );
}

// ======================= Automation =======================
const JOB_INFO: Record<string, { title: string; desc: string }> = {
  fee_reminders: { title: 'Fee reminders', desc: 'Marks overdue fees, reminds families 3 days before due dates and weekly while overdue, and alerts admins.' },
  homework_deadlines: { title: 'Homework deadlines', desc: 'Reminds students about work due today/tomorrow and flags overdue work to students and parents.' },
  attendance_scan: { title: 'Attendance monitoring', desc: 'Recalculates every student’s attendance % and alerts staff and parents below the threshold.' },
  timetable_check: { title: 'Timetable conflicts', desc: 'Scans for teacher, class or room double-bookings and notifies admins.' },
  housekeeping: { title: 'Housekeeping', desc: 'Removes expired sessions and old read notifications.' },
  backup: { title: 'Database backup', desc: 'Saves a copy of the whole database every day (last 14 kept) and emails a copy to the school every week when email is set up.' },
};

export function AutomationPage() {
  const { data, loading, reload } = useApi<any>('/api/admin/automation');
  const [running, setRunning] = useState('');
  const toast = useToast();
  const run = async (job = '') => {
    setRunning(job || 'all');
    try { const r = await post<any[]>('/api/admin/automation/run', job ? { job } : {}); toast(r.map((x) => `${JOB_INFO[x.job]?.title}: ${x.summary}`).join(' · ')); reload(); }
    catch (e: any) { toast(e.message, 'error'); } finally { setRunning(''); }
  };
  return (
    <>
      <PageHeader title="Automation" subtitle={`Background jobs run on the server every ${data?.interval_minutes ?? '…'} minutes (no browser needed). You can also run them now.`} actions={<Button icon={LuPlay} loading={running === 'all'} onClick={() => run()}>Run all now</Button>} />
      {loading ? <LoadingBlock /> : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.jobs.map((j: any) => (
              <Card key={j.job} title={JOB_INFO[j.job]?.title ?? j.job} icon={LuZap} action={<StatusBadge status={j.status} />}>
                <p className="text-sm text-slate-600">{JOB_INFO[j.job]?.desc}</p>
                <p className="mt-3 rounded-xl bg-mist p-3 text-xs text-slate-600">{j.summary || 'Not run yet.'}</p>
                <div className="mt-3 flex items-center justify-between"><span className="text-xs text-slate-400">{j.started_at ? `Last run ${timeAgo(j.started_at)}` : ''}</span><Button size="sm" variant="secondary" icon={LuPlay} loading={running === j.job} onClick={() => run(j.job)}>Run</Button></div>
              </Card>
            ))}
          </div>
          <Card className="mt-6" title="Run history" icon={LuActivity} padded={false}>
            <Table head={['Job', 'Started', 'Status', 'Summary']} empty={!data.history.length}>
              {data.history.map((h: any) => <tr key={h.id}><td className="font-medium">{JOB_INFO[h.job]?.title ?? h.job}</td><td className="whitespace-nowrap">{fmtDateTime(h.started_at)}</td><td><StatusBadge status={h.status} /></td><td className="text-xs text-slate-600">{h.summary}</td></tr>)}
            </Table>
          </Card>
        </>
      )}
    </>
  );
}

// ======================= Activity log =======================
export function ActivityPage() {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState('');
  const { data, loading } = useApi<any[]>(`/api/admin/activity?page=${page}${entity ? `&entity=${entity}` : ''}`);
  return (
    <>
      <PageHeader title="Activity log" subtitle="Audit trail of sign-ins and sensitive actions (who, what, when, from which IP)." />
      <select aria-label="Filter" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} className="input select-input mb-5 sm:w-56">
        <option value="">All activity</option>{['auth', 'student', 'teacher', 'parent', 'admission', 'attendance', 'examination', 'fee_record', 'announcement', 'settings', 'timetable', 'assignment'].map((e) => <option key={e} value={e}>{titleCase(e)}</option>)}
      </select>
      {loading ? <LoadingBlock /> : (
        <Card padded={false}>
          <Table head={['When', 'User', 'Action', 'Record', 'Details', 'IP']} empty={!data?.length}>
            {data?.map((l) => (
              <tr key={l.id}>
                <td className="whitespace-nowrap text-slate-500">{fmtDateTime(l.created_at)}</td>
                <td>{l.full_name ? <><span className="font-medium">{l.full_name}</span> <Badge tone="slate" className="ml-1 capitalize">{l.role}</Badge></> : <span className="text-slate-400">Visitor</span>}</td>
                <td><Badge tone={l.action.includes('fail') || l.action.includes('delete') || l.action.includes('reject') ? 'red' : 'sky'}>{l.action.replace(/_/g, ' ')}</Badge></td>
                <td className="text-sm">{l.entity.replace(/_/g, ' ')}{l.entity_id ? ` #${l.entity_id}` : ''}</td>
                <td className="max-w-xs truncate font-mono text-xs text-slate-500" title={l.details}>{l.details}</td>
                <td className="font-mono text-xs text-slate-400">{l.ip}</td>
              </tr>
            ))}
          </Table>
          <div className="flex justify-end gap-2 p-4"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Newer</Button><Button size="sm" variant="outline" disabled={(data?.length ?? 0) < 50} onClick={() => setPage((p) => p + 1)}>Older</Button></div>
        </Card>
      )}
    </>
  );
}

// ======================= Settings =======================
export function SettingsPage() {
  const { data, loading, reload } = useApi<any>('/api/admin/settings');
  const [tab, setTab] = useState<'school' | 'challan' | 'homepage' | 'grading' | 'attendance'>('school');
  const [ch, setCh] = useState<any>({});
  const school = useForm<Record<string, any>>({});
  const [stats, setStats] = useState<any>({});
  const [rules, setRules] = useState<any[]>([]);
  const [att, setAtt] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!data) return;
    const s = data.school;
    school.setValues({ phone: s.phone, email: s.email, address: s.address, hours: s.hours, founded_year: s.founded_year ?? '', maps_embed_url: s.maps_embed_url, facebook: s.socials.facebook ?? '', instagram: s.socials.instagram ?? '', youtube: s.socials.youtube ?? '', x: s.socials.x ?? '', whatsapp: s.socials.whatsapp ?? '' });
    setStats(data.homepage_stats); setRules(data.grading_rules); setAtt(data.attendance); setCh(data.challan);
  }, [data]); // eslint-disable-line
  const save = async (body: any) => {
    setSaving(true);
    try { await put('/api/admin/settings', body); toast('Settings saved'); reload(); } catch (e: any) { toast(e.message, 'error'); } finally { setSaving(false); }
  };
  if (loading || !data) return <LoadingBlock rows={6} />;
  const v = school.values;
  return (
    <>
      <PageHeader title="Settings" subtitle="School details, homepage figures, grading rules and attendance policy." />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'school', label: 'School details' }, { id: 'challan', label: 'Fee challan' }, { id: 'homepage', label: 'Homepage stats' }, { id: 'grading', label: 'Grading rules' }, { id: 'attendance', label: 'Attendance' }]} /></div>
      {tab === 'school' && (
        <Card title="School contact details" action={<Button icon={LuSave} loading={saving} onClick={() => save({ school: { ...v, socials: { facebook: v.facebook, instagram: v.instagram, youtube: v.youtube, x: v.x, whatsapp: v.whatsapp } } })}>Save</Button>}>
          <Alert>These appear in the website top bar, contact section and footer. Values in [brackets] are placeholders — replace them with the school’s real details.</Alert>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Input label="Phone" {...school.bind('phone')} /><Input label="Email" {...school.bind('email')} />
            <Input label="Address" className="sm:col-span-2" {...school.bind('address')} />
            <Input label="Opening hours" {...school.bind('hours')} /><Input label="Founded year" type="number" {...school.bind('founded_year')} />
            <Input label="Google Maps embed URL" className="sm:col-span-2" placeholder="https://www.google.com/maps/embed?pb=…" hint="Google Maps → Share → Embed a map → copy the src link." {...school.bind('maps_embed_url')} />
            <Input label="Facebook URL" {...school.bind('facebook')} /><Input label="Instagram URL" {...school.bind('instagram')} />
            <Input label="YouTube URL" {...school.bind('youtube')} /><Input label="X (Twitter) URL" {...school.bind('x')} />
            <Input label="WhatsApp link" placeholder="https://wa.me/92…" {...school.bind('whatsapp')} />
          </div>
        </Card>
      )}
      {tab === 'challan' && (
        <Card title="Fee challan details" action={<Button icon={LuSave} loading={saving} onClick={() => save({ challan: { ...ch, late_fee: Number(ch.late_fee), validity_days: Number(ch.validity_days) } })}>Save</Button>}>
          <Alert>These details are printed on every fee challan (Bank, School and Student copies). Replace the [bracketed] placeholders with the school’s real bank account.</Alert>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Input label="Bank name" value={ch.bank_name ?? ''} onChange={(e) => setCh({ ...ch, bank_name: e.target.value })} placeholder="e.g. HBL / Meezan Bank" />
            <Input label="Account name" value={ch.account_title ?? ''} onChange={(e) => setCh({ ...ch, account_title: e.target.value })} />
            <Input label="Account number / IBAN" value={ch.account_no ?? ''} onChange={(e) => setCh({ ...ch, account_no: e.target.value })} />
            <Input label="Branch name & code" value={ch.branch ?? ''} onChange={(e) => setCh({ ...ch, branch: e.target.value })} />
            <Input label="Late fee after due date (Rs)" type="number" min={0} value={ch.late_fee ?? 0} onChange={(e) => setCh({ ...ch, late_fee: e.target.value })} hint="Shown as “Payable after due date”. Use 0 for no late fee." />
            <Input label="Challan valid for (days after due date)" type="number" min={0} max={90} value={ch.validity_days ?? 10} onChange={(e) => setCh({ ...ch, validity_days: e.target.value })} />
            <Textarea label="Instructions printed on the challan" rows={3} className="sm:col-span-2" value={ch.instructions ?? ''} onChange={(e) => setCh({ ...ch, instructions: e.target.value })} />
          </div>
        </Card>
      )}
      {tab === 'homepage' && (
        <Card title="Homepage statistics" action={<Button icon={LuSave} loading={saving} onClick={() => save({ homepage_stats: stats })}>Save</Button>}>
          <Select label="Source" value={stats.mode} onChange={(e) => setStats({ ...stats, mode: e.target.value })} className="max-w-sm"><option value="custom">Custom figures (demo/marketing)</option><option value="live">Live counts from the database</option></Select>
          <p className="mt-2 text-sm text-slate-500">Live right now: {data.live_stats.students} students and {data.live_stats.teachers} teachers in the system.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <Input label="Students" type="number" disabled={stats.mode === 'live'} value={stats.students} onChange={(e) => setStats({ ...stats, students: e.target.value })} />
            <Input label="Teachers" type="number" disabled={stats.mode === 'live'} value={stats.teachers} onChange={(e) => setStats({ ...stats, teachers: e.target.value })} />
            <Input label="Years of excellence" type="number" value={stats.years} onChange={(e) => setStats({ ...stats, years: e.target.value })} />
          </div>
        </Card>
      )}
      {tab === 'grading' && (
        <Card title="Grading rules" action={<div className="flex gap-2"><Button variant="outline" icon={LuPlus} onClick={() => setRules([...rules, { min: 0, grade: '', remark: '' }])}>Add grade</Button><Button icon={LuSave} loading={saving} onClick={() => save({ grading_rules: rules.map((r) => ({ ...r, min: Number(r.min) })) })}>Save</Button></div>}>
          <p className="mb-4 text-sm text-slate-600">A student receives the highest grade whose minimum percentage they meet. Include a grade starting at 0%.</p>
          <div className="space-y-2">
            {rules.map((r, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_2fr_auto] items-center gap-2">
                <input aria-label="Grade" className="input" value={r.grade} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, grade: e.target.value } : x)))} placeholder="Grade" />
                <input aria-label="Minimum %" className="input" type="number" min={0} max={100} value={r.min} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} />
                <input aria-label="Remark" className="input" value={r.remark} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, remark: e.target.value } : x)))} placeholder="Remark" />
                <IconButton icon={LuTrash2} label="Remove" onClick={() => setRules(rules.filter((_, j) => j !== i))} />
              </div>
            ))}
          </div>
        </Card>
      )}
      {tab === 'attendance' && (
        <Card title="Attendance policy" action={<Button icon={LuSave} loading={saving} onClick={() => save({ attendance: { threshold: Number(att.threshold), minDays: Number(att.minDays) } })}>Save</Button>}>
          <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <Input label="Minimum attendance (%)" type="number" min={1} max={100} value={att.threshold} onChange={(e) => setAtt({ ...att, threshold: e.target.value })} hint="Students below this are flagged and staff/parents notified." />
            <Input label="Minimum days before flagging" type="number" min={0} value={att.minDays} onChange={(e) => setAtt({ ...att, minDays: e.target.value })} hint="Avoids alerts in the first days of term." />
          </div>
          <p className="mt-4 text-sm text-slate-500">Late counts as attended; leave is excluded from the percentage.</p>
        </Card>
      )}
    </>
  );
}

export { LuCircleCheck, LuCircleX, Textarea };

// ======================= Backup & Email =======================
const blobToB64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(b); });
const gunzip = async (b: Blob) => new Uint8Array(await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const gzip = async (u: Uint8Array) => new Response(new Blob([u as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
function untar(u: Uint8Array) {
  const out: { name: string; data: Uint8Array }[] = [];
  const dec = new TextDecoder();
  const str = (a: number, b: number) => dec.decode(u.subarray(a, b)).replace(/\0[\s\S]*$/, '');
  for (let p = 0; p + 512 <= u.length;) {
    if (u.subarray(p, p + 512).every((x) => x === 0)) break;
    const name = str(p, p + 100), prefix = str(p + 345, p + 500), size = parseInt(str(p + 124, p + 136).trim() || '0', 8), type = str(p + 156, p + 157);
    p += 512;
    if (!type || type === '0') out.push({ name: prefix ? `${prefix}/${name}` : name, data: u.subarray(p, p + size) });
    p += Math.ceil(size / 512) * 512;
  }
  return out;
}

/** Restore everything from a backup file (moves the school to a new host, or undoes a disaster). */
function RestoreCard() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const run = async () => {
    if (!file) return;
    try {
      let dbB64: string;
      let files: { name: string; data: Uint8Array }[] = [];
      if (/\.(tar\.gz|tgz)$/i.test(file.name)) {
        setBusy('Opening the backup…');
        const entries = untar(await gunzip(file));
        const dbe = entries.find((e) => e.name === 'database.sqlite');
        if (!dbe) throw new Error('This file has no school database inside.');
        dbB64 = await blobToB64(await gzip(dbe.data));
        files = entries.filter((e) => /^(uploads|media)\//.test(e.name));
      } else dbB64 = await blobToB64(file);
      setBusy('Restoring school data…');
      const r: any = await post('/api/admin/backups/restore-db', { data: dbB64, confirm: typed });
      let written = 0;
      for (let i = 0; i < files.length;) {
        const batch: { path: string; data: string }[] = [];
        let size = 0;
        while (i < files.length && (batch.length === 0 || size + files[i].data.length < 2_500_000)) {
          batch.push({ path: files[i].name, data: await blobToB64(new Blob([files[i].data as BlobPart])) });
          size += files[i].data.length; i++;
        }
        setBusy(`Restoring photos & documents… ${i} of ${files.length}`);
        written += (await post<any>('/api/admin/backups/restore-files', { files: batch })).written;
      }
      toast(`Backup restored · ${r.rows} records${files.length ? ` · ${written} files` : ''}. Please sign in again.`);
      setTimeout(() => { window.location.href = '/login'; }, 1800);
    } catch (e: any) { toast(e.message, 'error'); setBusy(''); }
  };
  return (
    <Card title="Restore from a backup" icon={LuArchiveRestore} className="lg:col-span-2">
      <p className="text-sm text-slate-600">Use this when moving the website to a new host (for example from Railway to Netlify), or to undo a disaster. <strong>Everything currently on this website is replaced</strong> by the data in the backup.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <input ref={input} type="file" accept=".gz,.tgz,.db" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setTyped(''); }} />
        <Button variant="outline" icon={LuUpload} onClick={() => input.current?.click()}>{file ? file.name : 'Choose backup file'}</Button>
        {file && <>
          <Input label="Type RESTORE to confirm" value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} className="w-56" />
          <Button variant="danger" icon={LuArchiveRestore} disabled={typed !== 'RESTORE' || !!busy} loading={!!busy} onClick={run}>{busy || 'Restore now'}</Button>
        </>}
      </div>
      <p className="mt-3 text-xs text-slate-500">Full backups (.tar.gz) bring back photos and documents too. Daily copies (.db.gz) bring back the data only.</p>
    </Card>
  );
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function BackupPage() {
  const { data, loading, reload } = useApi<any>('/api/admin/backups');
  const act = useAction();
  const [busy, setBusy] = useState('');
  const run = async (key: string, fn: () => Promise<any>, ok: string) => { setBusy(key); await act(fn, ok); setBusy(''); reload(); };
  const email = data?.email;
  return (
    <>
      <PageHeader title="Backup & Email" subtitle="Keep a safe copy of all school data, and let the website send emails from the school Gmail." />
      {loading && !data ? <LoadingBlock /> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Database backup" icon={LuDatabaseBackup}>
            <p className="text-sm text-slate-600">A copy of everything — students, fees, results, attendance — is saved automatically every day. The newest 14 copies are kept.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button icon={LuHardDriveDownload} loading={busy === 'dl'} onClick={() => run('dl', () => download('/api/admin/backups/download', 'school-backup.db.gz'), 'Backup downloaded')}>Download backup now</Button>
              <Button variant="outline" icon={LuPackage} loading={busy === 'full'} onClick={() => run('full', () => download('/api/admin/backups/full', 'abbas-school-full-backup.tar.gz'), 'Full backup downloaded')}>Full backup (with photos)</Button>
              <Button variant="outline" icon={LuMailPlus} disabled={!email?.enabled} loading={busy === 'em'} onClick={() => run('em', () => post('/api/admin/backups/email'), `Backup emailed to ${email?.to}`)}>Email backup to school</Button>
            </div>
            {data?.last_email && <p className="mt-3 text-xs text-slate-500">Last emailed backup: {fmtDate(data.last_email.date)} — {data.last_email.ok ? 'sent' : `failed (${data.last_email.error})`}</p>}
            <div className="mt-5">
              <h4 className="mb-2 text-sm font-semibold text-navy">Saved copies on the server</h4>
              {!data?.backups?.length ? <p className="text-sm text-slate-400">No copies yet — the first one is made within the hour.</p> : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {data.backups.map((b: any) => (
                    <li key={b.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="flex-1"><span className="font-medium text-navy">{fmtDate(b.date)}</span> <span className="text-slate-400">· {kb(b.size)}</span></span>
                      <IconButton icon={LuDownload} label="Download this copy" onClick={() => act(() => download(`/api/admin/backups/${b.name}`, b.name))} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-4" /><Alert tone="amber">Keep a downloaded copy on your computer or Google Drive every month. Copies on the server are lost if the server itself is deleted.</Alert>
          </Card>

          <Card title="Email" icon={LuMail}>
            {email?.enabled ? (
              <>
                <Alert tone="green" icon={LuCircleCheck}>Email is switched on ({email.provider === 'gmail' ? 'school Gmail' : 'Brevo'}). Emails go to and from <strong>{email.to}</strong>.</Alert>
                <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
                  <li>• “Forgot password” links for staff and parents with an email</li>
                  <li>• Website contact messages and new admission applications</li>
                  <li>• A weekly backup of the database</li>
                </ul>
                <Button className="mt-4" variant="outline" icon={LuSend} loading={busy === 'test'} onClick={() => run('test', () => post('/api/admin/email/test'), `Test email sent to ${email.to}`)}>Send a test email</Button>
              </>
            ) : (
              <>
                <Alert tone="amber">Email is not switched on yet. Until then, passwords are reset by the office and messages stay in Admin → Messages.</Alert>
                <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-600">
                  <li>Sign in to Gmail as <strong>{email?.to}</strong> and open <strong>script.google.com</strong> → New project.</li>
                  <li>Paste the code from the file <code className="rounded bg-slate-100 px-1">docs/gmail-mailer.gs</code> and change the SECRET to a long password.</li>
                  <li>Deploy → New deployment → Web app · Execute as <em>Me</em> · Who has access <em>Anyone</em> → allow access.</li>
                  <li>In Railway → Variables add <code className="rounded bg-slate-100 px-1">GMAIL_SCRIPT_URL</code> (the web-app link) and <code className="rounded bg-slate-100 px-1">GMAIL_SCRIPT_SECRET</code>.</li>
                </ol>
              </>
            )}
          </Card>
          <RestoreCard />
        </div>
      )}
    </>
  );
}
