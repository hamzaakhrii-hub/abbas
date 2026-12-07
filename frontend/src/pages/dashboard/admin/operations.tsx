import { useEffect, useState } from 'react';
import { LuPrinter, LuCheck, LuDownload, LuEye, LuFileText, LuMegaphone, LuPencil, LuPin, LuPlus, LuReceipt, LuTrash2, LuUserPlus, LuWallet, LuX, LuClock, LuSearch, LuPercent } from 'react-icons/lu';
import { useApi, useForm } from '../../../lib/hooks';
import { del, download, post, put } from '../../../lib/api';
import { navigate, useLocation } from '../../../lib/router';
import { fmtDate, money, timeAgo, titleCase, todayStr } from '../../../lib/format';
import { Alert, Badge, Button, Card, Checkbox, ConfirmDialog, CredentialsModal, EmptyState, IconButton, Input, LoadingBlock, Modal, PageHeader, SearchInput, Select, StatCard, StatusBadge, Table, Tabs, Textarea, cx, useAction, useToast } from '../../../components/ui';
import { ANNOUNCEMENT_CATEGORIES, AUDIENCES } from '../../../../../shared/school';
import { useClasses } from './people';

// ======================= Admissions =======================
export function AdmissionsAdminPage() {
  const { search } = useLocation();
  const [status, setStatus] = useState<string>('pending');
  const { data, loading, reload } = useApi<any[]>(`/api/admin/admissions${status === 'all' ? '' : `?status=${status}`}`);
  const { data: allData, reload: reloadAll } = useApi<any[]>('/api/admin/admissions');
  const [open, setOpen] = useState<any>(null);
  const [remarks, setRemarks] = useState('');
  const [enroll, setEnroll] = useState<any>(null);
  const [createParent, setCreateParent] = useState(true);
  const [creds, setCreds] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const act = useAction();
  const toast = useToast();
  const count = (s: string) => (allData ?? []).filter((a) => a.status === s).length;
  useEffect(() => { const id = Number(search.get('open')); if (id && allData) { const a = allData.find((x) => x.id === id); if (a) { setOpen(a); setRemarks(a.admin_remarks ?? ''); } } }, [allData]); // eslint-disable-line
  const refresh = () => { reload(); reloadAll(); };
  const decide = async (s: string) => {
    setBusy(s);
    try { await post(`/api/admin/admissions/${open.id}/decision`, { status: s, remarks }); toast(`Application marked ${s.replace('_', ' ')}`); setOpen(null); refresh(); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  return (
    <>
      <PageHeader title="Admissions" subtitle="Review online applications. Submitting a form never admits a student automatically." actions={<Button variant="outline" icon={LuDownload} onClick={() => act(() => download('/api/admin/export/admissions'))}>Export CSV</Button>} />
      <div className="mb-5"><Tabs value={status} onChange={setStatus} tabs={[
        { id: 'pending', label: 'Pending', count: count('pending') }, { id: 'under_review', label: 'Under review', count: count('under_review') },
        { id: 'approved', label: 'Approved', count: count('approved') }, { id: 'enrolled', label: 'Enrolled', count: count('enrolled') },
        { id: 'rejected', label: 'Rejected', count: count('rejected') }, { id: 'all', label: 'All', count: allData?.length }]} /></div>
      {loading ? <LoadingBlock /> : (
        <Card padded={false}>
          <Table head={['Reference', 'Applicant', 'Class', 'Guardian', 'Submitted', 'Status', '']} empty={!data?.length}>
            {data?.map((a) => (
              <tr key={a.id} className="cursor-pointer" onClick={() => { setOpen(a); setRemarks(a.admin_remarks ?? ''); }}>
                <td className="font-mono text-xs">{a.reference_no}</td><td className="font-medium">{a.student_name}</td><td>Class {a.class_grade}</td>
                <td><span className="block">{a.guardian_name}</span><span className="text-xs text-slate-500">{a.guardian_phone}</span></td>
                <td className="text-slate-500">{timeAgo(a.created_at)}</td><td><StatusBadge status={a.status} /></td>
                <td className="text-right">{a.status === 'approved' ? <Button size="sm" icon={LuUserPlus} onClick={(e) => { e.stopPropagation(); setEnroll(a); }}>Enrol</Button> : <IconButton icon={LuEye} label="Review" />}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} size="lg" title={<span>{open?.student_name} <span className="ml-2 font-mono text-sm text-slate-500">{open?.reference_no}</span></span>}
        footer={open && !['enrolled'].includes(open.status) && <>
          <Button variant="outline" icon={LuClock} loading={busy === 'under_review'} onClick={() => decide('under_review')} disabled={open.status === 'under_review'}>Mark under review</Button>
          <Button variant="danger" icon={LuX} loading={busy === 'rejected'} onClick={() => decide('rejected')}>Reject</Button>
          <Button variant="success" icon={LuCheck} loading={busy === 'approved'} onClick={() => decide('approved')}>Approve</Button>
        </>}>
        {open && (
          <div className="space-y-5">
            <div className="flex items-center gap-2"><StatusBadge status={open.status} /><span className="text-sm text-slate-500">Submitted {fmtDate(open.created_at)}</span></div>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[['Applying for', `Class ${open.class_grade}`], ['Date of birth', fmtDate(open.date_of_birth)], ['Gender', titleCase(open.gender)], ['Previous school', open.previous_school || '—'],
                ['Guardian', open.guardian_name], ['Phone', open.guardian_phone], ['Email', open.email || '—'], ['Address', open.address]].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>))}
            </dl>
            {open.document_name ? <Button variant="secondary" icon={LuFileText} onClick={() => act(() => download(`/api/admin/admissions/${open.id}/document`, open.document_name))}>Download {open.document_name}</Button> : <p className="text-sm text-slate-500">No document uploaded.</p>}
            {open.status !== 'enrolled' && <Textarea label="Remarks (visible to applicant when tracking)" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} hint="Required when rejecting." />}
            {open.status === 'approved' && <Alert tone="green">Approved. Use <strong>Enrol</strong> to create the student account when the family completes enrolment.</Alert>}
          </div>
        )}
      </Modal>
      <Modal open={!!enroll} onClose={() => setEnroll(null)} title={`Enrol ${enroll?.student_name ?? ''}`} footer={<><Button variant="outline" onClick={() => setEnroll(null)}>Cancel</Button>
        <Button icon={LuUserPlus} onClick={() => act(async () => {
          const r = await post(`/api/admin/admissions/${enroll.id}/enroll`, { create_parent: createParent });
          setEnroll(null); refresh();
          setCreds({ title: 'Enrolment complete', rows: [{ label: `Student · ${r.student.admission_no} · Roll #${r.student.roll_no}`, username: r.student.username, password: r.student.password }, ...(r.parent ? [{ label: 'Parent account', ...r.parent }] : [])] });
        }, 'Student enrolled')}>Create accounts & enrol</Button></>}>
        <p className="text-sm text-slate-600">This creates a student account in <strong>Class {enroll?.class_grade}</strong> with the next available roll number and links it to this application.</p>
        <div className="mt-4"><Checkbox label="Also create a parent account" hint="Linked to this student. If the guardian email already has an account, the child is linked to it instead." checked={createParent} onChange={setCreateParent} /></div>
      </Modal>
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
    </>
  );
}

// ======================= Fees =======================
export function FeesAdminPage() {
  const { search } = useLocation();
  const { data: classes } = useClasses();
  const [status, setStatus] = useState(search.get('status') ?? '');
  const [classId, setClassId] = useState('');
  const [q, setQ] = useState('');
  const { data, loading, reload } = useApi<any>(`/api/admin/fees?q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}${classId ? `&class_id=${classId}` : ''}`);
  const [pay, setPay] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [gen, setGen] = useState(false);
  const [disc, setDisc] = useState<any>(null);
  const pf = useForm({ amount: '', method: 'cash', paid_on: todayStr(), notes: '' });
  const [printOpen, setPrintOpen] = useState(false);
  const [discount, setDiscount] = useState('');
  const { data: payments } = useApi<any[]>(history ? `/api/admin/fees/${history.id}/payments` : null);
  const act = useAction();
  const toast = useToast();
  const t = data?.totals;
  const recordPay = async () => {
    try {
      const r = await pf.submit((v) => post(`/api/admin/fees/${pay.id}/payments`, { ...v, amount: Number(v.amount) }));
      toast(`Payment recorded · Receipt ${r.receipt_no}`); setPay(null); reload();
      if (r.payment_id) navigate(`/receipt/${r.payment_id}`);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <PageHeader title="Fees" subtitle="Track dues, record payments and send automatic overdue reminders."
        actions={<><Button variant="outline" icon={LuDownload} onClick={() => act(() => download(`/api/admin/export/fees${classId ? `?class_id=${classId}` : ''}`))}>Export CSV</Button>
          <Button variant="secondary" icon={LuPrinter} onClick={() => setPrintOpen(true)}>Print challans</Button>
          <Button icon={LuPlus} onClick={() => setGen(true)}>Create challan</Button></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Billed this session" value={money(t?.billed)} icon={LuReceipt} />
        <StatCard label="Collected" value={money(t?.collected)} icon={LuWallet} tone="green" delay={60} />
        <StatCard label="Outstanding" value={money(t?.outstanding)} icon={LuClock} tone="amber" delay={120} />
        <StatCard label="Overdue records" value={t?.overdue ?? 0} icon={LuX} tone="red" delay={180} />
      </div>
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <SearchInput value={q} onChange={setQ} placeholder="Search student…" />
          <select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} className="input select-input sm:w-44"><option value="">All classes</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="input select-input sm:w-40"><option value="">All statuses</option>{['unpaid', 'partial', 'overdue', 'paid'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select>
        </div>
        {loading ? <div className="p-5"><LoadingBlock /></div> : (
          <Table head={['Student', 'Fee', 'Due', 'Amount', 'Paid', 'Balance', 'Status', '']} empty={!data?.rows.length}>
            {data?.rows.map((r: any) => (
              <tr key={r.id}>
                <td><span className="block font-medium">{r.full_name}</span><span className="text-xs text-slate-500">{r.class_name} · #{r.roll_no}</span></td>
                <td className="text-sm">{r.title}</td><td className="whitespace-nowrap">{fmtDate(r.due_date)}</td>
                <td>{money(r.amount - r.discount)}{r.discount > 0 && <span className="block text-xs text-success">−{money(r.discount)} discount</span>}</td><td>{money(r.amount_paid)}</td>
                <td className={cx('font-semibold', r.balance > 0 && 'text-warning')}>{money(r.balance)}</td><td><StatusBadge status={r.status} /></td>
                <td className="text-right whitespace-nowrap">
                  {r.balance > 0 && <Button size="sm" onClick={() => { pf.setValues({ amount: String(r.balance), method: 'cash', paid_on: todayStr(), notes: '' }); pf.setErrors({}); setPay(r); }}>Record payment</Button>}
                  <IconButton icon={LuPercent} label="Discount" onClick={() => { setDiscount(String(r.discount)); setDisc(r); }} />
                  <IconButton icon={LuReceipt} label="Payment history" onClick={() => setHistory(r)} />
                  <IconButton icon={LuFileText} label="Open challan" onClick={() => navigate(`/challan/${r.id}`)} />
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Modal open={!!pay} onClose={() => setPay(null)} title="Record payment" footer={<><Button variant="outline" onClick={() => setPay(null)}>Cancel</Button><Button loading={pf.busy} onClick={recordPay}>Record payment</Button></>}>
        {pay && <p className="mb-4 text-sm text-slate-600"><strong>{pay.full_name}</strong> · {pay.title}<br />Outstanding: <strong>{money(pay.balance)}</strong></p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Amount (Rs)" type="number" min={1} max={pay?.balance} required {...pf.bind('amount')} />
          <Select label="Method" {...pf.bind('method')}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="cheque">Cheque</option><option value="online">Online</option></Select>
          <Input label="Payment date" type="date" max={todayStr()} {...pf.bind('paid_on')} />
          <Input label="Notes" {...pf.bind('notes')} />
        </div>
      </Modal>
      <CreateChallanModal open={gen} classes={classes ?? []} onClose={() => setGen(false)} onDone={reload} />
      <PrintChallansModal open={printOpen} classes={classes ?? []} onClose={() => setPrintOpen(false)} />
      <Modal open={!!disc} onClose={() => setDisc(null)} title="Apply discount" size="sm" footer={<><Button variant="outline" onClick={() => setDisc(null)}>Cancel</Button><Button onClick={() => act(async () => { await post(`/api/admin/fees/${disc.id}/discount`, { discount: Number(discount) }); setDisc(null); reload(); }, 'Discount saved')}>Save</Button></>}>
        <p className="mb-3 text-sm text-slate-600">{disc?.full_name} · {disc?.title} · Amount {money(disc?.amount)}</p>
        <Input label="Discount (Rs)" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} />
      </Modal>
      <Modal open={!!history} onClose={() => setHistory(null)} title={`Payments · ${history?.full_name ?? ''}`}>
        {!payments ? <LoadingBlock /> : !payments.length ? <EmptyState title="No payments recorded" /> : (
          <ul className="divide-y divide-slate-100">{payments.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="flex-1"><span className="block font-mono text-xs">{p.receipt_no}</span>{fmtDate(p.paid_on)} · {titleCase(p.method)} · by {p.recorded_by_name ?? '—'}</span><strong>{money(p.amount)}</strong><Button size="sm" variant="outline" icon={LuPrinter} onClick={() => navigate(`/receipt/${p.id}`)}>Print</Button></li>)}</ul>
        )}
      </Modal>
    </>
  );
}

const FEE_PRESETS = ['Tuition Fee', 'Admission Fee', 'Exam Fee', 'Annual Charges', 'Transport', 'Computer Lab', 'Sports Fund', 'Library', 'Arrears'];
const monthLabel = (p: string) => (p ? new Date(p + '-01T00:00:00').toLocaleString('en-GB', { month: 'long', year: 'numeric' }) : '');

function CreateChallanModal({ open, classes, onClose, onDone }: { open: boolean; classes: any[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { data: students } = useApi<any[]>(open ? '/api/admin/students?status=active' : null);
  const month = todayStr().slice(0, 7);
  const [mode, setMode] = useState<'class' | 'student'>('class');
  const [target, setTarget] = useState('');
  const [period, setPeriod] = useState(month);
  const [title, setTitle] = useState(`Tuition Fee — ${monthLabel(month)}`);
  const [titleTouched, setTitleTouched] = useState(false);
  const [due, setDue] = useState(`${month}-10`);
  const [items, setItems] = useState<{ label: string; amount: string }[]>([{ label: 'Tuition Fee', amount: '' }]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: number; classId: string } | null>(null);
  useEffect(() => { if (open) { setResult(null); setBusy(false); } }, [open]);
  useEffect(() => { if (!titleTouched) setTitle(`${items[0]?.label || 'Fee'} — ${monthLabel(period)}`); }, [period, items, titleTouched]);
  const total = items.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const setItem = (i: number, k: 'label' | 'amount', v: string) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const submit = async () => {
    if (!target) return toast(mode === 'class' ? 'Choose a class (or All classes).' : 'Choose a student.', 'error');
    if (!items.some((x) => Number(x.amount) > 0)) return toast('Enter at least one fee amount.', 'error');
    setBusy(true);
    const body = { title, period, due_date: due, items: items.filter((x) => x.label || x.amount).map((x) => ({ label: x.label, amount: Number(x.amount) })) };
    try {
      if (mode === 'student') {
        const r = await post<{ id: number }>('/api/admin/fees', { ...body, student_id: Number(target) });
        toast('Challan created');
        onDone();
        navigate(`/challan/${r.id}`);
      } else {
        const r = await post<{ created: number; skipped: number }>('/api/admin/fees/generate', { ...body, class_id: target === 'all' ? null : Number(target) });
        setResult({ ...r, classId: target });
        onDone();
      }
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  if (result) {
    const q = new URLSearchParams({ period, unpaid: '1', ...(result.classId !== 'all' ? { class_id: result.classId } : {}) });
    return (
      <Modal open={open} onClose={onClose} title="Challans created" size="sm" footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button icon={LuPrinter} onClick={() => navigate(`/challan/batch?${q}`)}>Print / download all</Button></>}>
        <Alert tone="green">Created <strong>{result.created}</strong> challan(s){result.skipped ? `; ${result.skipped} student(s) already had this fee and were skipped` : ''}.</Alert>
        <p className="mt-3 text-sm text-slate-600">Students and parents can now download their own challan from the <strong>Fees</strong> page of their portal.</p>
      </Modal>
    );
  }
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Create fee challan" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} icon={LuFileText} onClick={submit}>Create challan{mode === 'class' ? 's' : ''}</Button></>}>
      <Tabs value={mode} onChange={(m) => { setMode(m); setTarget(''); }} tabs={[{ id: 'class', label: 'Whole class' }, { id: 'student', label: 'One student' }]} />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {mode === 'class'
          ? <Select label="Class" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Select class…</option><option value="all">All classes (1–10)</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          : <Select label="Student" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Select student…</option>{students?.map((x) => <option key={x.id} value={x.id}>{x.full_name} · {x.class_name} · #{x.roll_no}</option>)}</Select>}
        <Input label="Fee month" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
        <Input label="Challan title" value={title} onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); }} className="sm:col-span-1" />
        <Input label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <div className="mt-6">
        <p className="label">Fee heads</p>
        <div className="space-y-2">
          {items.map((it, i) => (
            <div key={i} className="grid grid-cols-[1fr_9rem_auto] gap-2">
              <input aria-label="Fee head" className="input" value={it.label} onChange={(e) => setItem(i, 'label', e.target.value)} placeholder="e.g. Tuition Fee" list="fee-presets" />
              <input aria-label="Amount" className="input" type="number" min={0} value={it.amount} onChange={(e) => setItem(i, 'amount', e.target.value)} placeholder="Amount (Rs)" />
              <IconButton icon={LuTrash2} label="Remove" disabled={items.length === 1} onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} />
            </div>
          ))}
          <datalist id="fee-presets">{FEE_PRESETS.map((p) => <option key={p} value={p} />)}</datalist>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {FEE_PRESETS.filter((p) => !items.some((x) => x.label === p)).slice(0, 6).map((p) => (
            <button key={p} type="button" onClick={() => setItems((xs) => [...xs.filter((x) => x.label || x.amount), { label: p, amount: '' }])} className="rounded-full border border-dashed border-sky-300 px-2.5 py-1 text-xs font-medium text-brand hover:bg-sky-50">+ {p}</button>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-mist px-4 py-3"><span className="text-sm text-slate-600">Total per student</span><strong className="font-display text-lg">{money(total)}</strong></div>
      </div>
    </Modal>
  );
}

function PrintChallansModal({ open, classes, onClose }: { open: boolean; classes: any[]; onClose: () => void }) {
  const [classId, setClassId] = useState('');
  const [period, setPeriod] = useState(todayStr().slice(0, 7));
  const [unpaid, setUnpaid] = useState(true);
  const go = () => navigate(`/challan/batch?${new URLSearchParams({ period, unpaid: unpaid ? '1' : '0', ...(classId ? { class_id: classId } : {}) })}`);
  return (
    <Modal open={open} onClose={onClose} title="Print challans" size="sm" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={LuPrinter} onClick={go}>Open challans</Button></>}>
      <div className="space-y-4">
        <Select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">All classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Input label="Fee month" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
        <Checkbox label="Only unpaid challans" checked={unpaid} onChange={setUnpaid} />
      </div>
    </Modal>
  );
}

// ======================= Announcements =======================
export function AnnouncementsAdminPage() {
  const { search } = useLocation();
  const { data, loading, reload } = useApi<any[]>('/api/admin/announcements');
  const [edit, setEdit] = useState<any>(search.get('new') ? {} : null);
  const [delId, setDelId] = useState<number | null>(null);
  const f = useForm<Record<string, any>>({});
  const toast = useToast();
  const act = useAction();
  useEffect(() => { if (edit) { f.setValues({ title: edit.title ?? '', body: edit.body ?? '', category: edit.category ?? 'general', audience: edit.audience ?? 'all', is_public: edit.id ? !!edit.is_public : true, is_pinned: !!edit.is_pinned, is_important: !!edit.is_important, event_date: edit.event_date ?? '' }); f.setErrors({}); } }, [edit]); // eslint-disable-line
  const save = async () => {
    try {
      const r = await f.submit((v) => (edit.id ? put(`/api/admin/announcements/${edit.id}`, v) : post('/api/admin/announcements', v)));
      toast(edit.id ? 'Announcement updated' : `Published · ${r.notified} users notified`); setEdit(null); reload();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <PageHeader title="Announcements" subtitle="Publish notices to the website and to portal users. New announcements send in-app notifications." actions={<Button icon={LuPlus} onClick={() => setEdit({})}>New announcement</Button>} />
      {loading ? <LoadingBlock /> : !data?.length ? <Card><EmptyState icon={LuMegaphone} title="No announcements yet" /></Card> : (
        <div className="space-y-3">
          {data.map((a, i) => (
            <div key={a.id} className="card page-enter flex flex-col gap-3 p-5 sm:flex-row sm:items-start" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={a.is_important ? 'red' : 'sky'}>{titleCase(a.category)}</Badge><Badge tone="slate">Audience: {a.audience}</Badge>
                  {a.is_public ? <Badge tone="green">On website</Badge> : <Badge tone="slate">Portal only</Badge>}
                  {!!a.is_pinned && <span className="flex items-center gap-1 text-xs text-warning"><LuPin /> Pinned</span>}
                </div>
                <h3 className="mt-2 font-display font-semibold">{a.title}</h3>
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">{a.body}</p>
                <p className="mt-2 text-xs text-slate-400">{a.author ?? 'Admin'} · {fmtDate(a.published_at)}{a.event_date && ` · Event ${fmtDate(a.event_date)}`}</p>
              </div>
              <div className="flex shrink-0 gap-1"><IconButton icon={LuPencil} label="Edit" onClick={() => setEdit(a)} /><IconButton icon={LuTrash2} label="Delete" className="hover:text-danger" onClick={() => setDelId(a.id)} /></div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} size="lg" title={edit?.id ? 'Edit announcement' : 'New announcement'} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={f.busy} icon={LuMegaphone} onClick={save}>{edit?.id ? 'Save changes' : 'Publish'}</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Title" required className="sm:col-span-3" {...f.bind('title')} />
          <Textarea label="Message" required rows={6} className="sm:col-span-3" {...f.bind('body')} />
          <Select label="Category" {...f.bind('category')}>{ANNOUNCEMENT_CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select>
          <Select label="Audience" {...f.bind('audience')}>{AUDIENCES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select>
          <Input label="Event date (optional)" type="date" {...f.bind('event_date')} />
          <div className="grid gap-2 sm:col-span-3 sm:grid-cols-3">
            <Checkbox label="Show on public website" checked={!!f.values.is_public} onChange={(v) => f.set('is_public', v)} />
            <Checkbox label="Pin to top" checked={!!f.values.is_pinned} onChange={(v) => f.set('is_pinned', v)} />
            <Checkbox label="Mark as important" checked={!!f.values.is_important} onChange={(v) => f.set('is_important', v)} />
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!delId} onClose={() => setDelId(null)} title="Delete announcement?" message="It will be removed from the website and portals." confirmLabel="Delete" onConfirm={async () => { await act(() => del(`/api/admin/announcements/${delId}`), 'Deleted'); reload(); }} />
    </>
  );
}

export { LuSearch };
