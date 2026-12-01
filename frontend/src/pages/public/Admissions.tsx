import { useState } from 'react';
import { LuCircleCheck, LuCopy, LuFileUp, LuSearch, LuShieldCheck, LuClipboardList, LuUserCheck, LuSchool, LuFileText, LuX } from 'react-icons/lu';
import { PageHero } from './PublicLayout';
import { Reveal } from '../../lib/motion';
import { Alert, Button, Input, Select, StatusBadge, Textarea, cx, useToast } from '../../components/ui';
import { useForm } from '../../lib/hooks';
import { fileToUpload, post } from '../../lib/api';
import { validateAdmission } from '../../../../shared/validation';
import { fmtDate } from '../../lib/format';

const STEPS = [
  { icon: LuClipboardList, t: 'Apply online', d: 'Fill in the form and upload documents if available.' },
  { icon: LuSearch, t: 'Track status', d: 'Use your reference number and phone to check progress.' },
  { icon: LuUserCheck, t: 'Review & decision', d: 'The school office reviews every application personally.' },
  { icon: LuSchool, t: 'Enrolment', d: 'Approved families complete enrolment at the school office.' },
];

const EMPTY = { student_name: '', guardian_name: '', date_of_birth: '', gender: '', class_grade: '', previous_school: '', guardian_phone: '', email: '', address: '' };

function ApplicationForm() {
  const toast = useToast();
  const f = useForm(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const pickFile = (fl: File | undefined) => {
    setFileErr('');
    if (!fl) return setFile(null);
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(fl.type)) { setFileErr('Only PDF, JPG or PNG files are accepted.'); return; }
    if (fl.size > 3 * 1024 * 1024) { setFileErr('File must be 3 MB or smaller.'); return; }
    setFile(fl);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors } = validateAdmission({ ...f.values, class_grade: Number(f.values.class_grade) });
    if (!consent) errors.consent = 'Please confirm the declaration.';
    if (Object.keys(errors).length) {
      f.setErrors(errors);
      document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    try {
      const doc = file ? await fileToUpload(file) : undefined;
      const r = await f.submit((v) => post<{ reference_no: string }>('/api/public/admissions', { ...v, class_grade: Number(v.class_grade), document: doc }));
      if (r) {
        setDone(r.reference_no); f.reset(); setFile(null); setConsent(false);
        setTimeout(() => document.getElementById('apply')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      }
    } catch (err: any) { toast(err.message, 'error'); }
  };

  if (done) {
    return (
      <div className="card flex flex-col items-center p-8 text-center sm:p-12">
        <span className="flex size-20 animate-scale-in items-center justify-center rounded-full bg-green-50 text-4xl text-success"><LuCircleCheck /></span>
        <h2 className="mt-5 font-display text-2xl font-bold">Application submitted</h2>
        <p className="mt-2 max-w-md text-slate-600">Thank you. Your application is now <strong>pending review</strong>. Submitting the form does not guarantee admission — the school office will review it and update the status.</p>
        <div className="mt-6 rounded-2xl border-2 border-dashed border-sky bg-mist px-6 py-4">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Your reference number</p>
          <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-brand" data-testid="reference">{done}</p>
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="secondary" icon={LuCopy} onClick={() => { navigator.clipboard?.writeText(done); toast('Reference number copied'); }}>Copy</Button>
          <Button variant="outline" onClick={() => setDone(null)}>Submit another application</Button>
        </div>
        <p className="mt-4 text-sm text-slate-500">Save this number. You will need it with your phone number to track the application.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="card p-6 sm:p-8" aria-label="Admission application form">
      <h2 className="font-display text-xl font-bold">Online admission form</h2>
      <p className="mt-1 text-sm text-slate-500">Fields marked * are required.</p>
      <fieldset className="mt-6">
        <legend className="mb-3 text-sm font-semibold text-brand uppercase">Student details</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Student full name" required autoComplete="off" {...f.bind('student_name')} />
          <Input label="Date of birth" type="date" required {...f.bind('date_of_birth')} max={new Date().toISOString().slice(0, 10)} />
          <Select label="Gender" required {...f.bind('gender')}><option value="">Select…</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></Select>
          <Select label="Admission class" required {...f.bind('class_grade')}><option value="">Select class…</option>{Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>Class {i + 1}</option>)}</Select>
          <Input label="Previous school" className="sm:col-span-2" placeholder="Leave blank if none" {...f.bind('previous_school')} />
        </div>
      </fieldset>
      <fieldset className="mt-8">
        <legend className="mb-3 text-sm font-semibold text-brand uppercase">Parent / guardian</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Father’s or guardian’s name" required {...f.bind('guardian_name')} />
          <Input label="Phone number" type="tel" required placeholder="0300-1234567" autoComplete="tel" {...f.bind('guardian_phone')} />
          <Input label="Email address" type="email" placeholder="Optional" autoComplete="email" {...f.bind('email')} />
          <Textarea label="Residential address" required rows={2} className="sm:col-span-2" {...f.bind('address')} />
        </div>
      </fieldset>
      <fieldset className="mt-8">
        <legend className="mb-3 text-sm font-semibold text-brand uppercase">Supporting documents <span className="font-normal text-slate-500 normal-case">(optional)</span></legend>
        <label className={cx('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition hover:border-sky hover:bg-mist', fileErr ? 'border-danger' : 'border-slate-200')}>
          <LuFileUp className="text-3xl text-brand" />
          <span className="text-sm font-medium">{file ? file.name : 'Upload birth certificate or previous result card'}</span>
          <span className="text-xs text-slate-500">PDF, JPG or PNG · max 3 MB</span>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
        </label>
        {file && <button type="button" onClick={() => setFile(null)} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-danger"><LuX /> Remove file</button>}
        {fileErr && <p className="mt-1.5 text-xs font-medium text-danger">{fileErr}</p>}
      </fieldset>
      <label className="mt-6 flex items-start gap-3 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); f.setErrors((x) => { const n = { ...x }; delete n.consent; return n; }); }} className="mt-1 size-4 accent-[#0284C7]" />
        <span>I confirm the information is correct and agree that the school may use it to process this application, as described in the <a href="/privacy" target="_blank" className="font-medium text-brand underline">privacy policy</a>.</span>
      </label>
      {f.errors.consent && <p className="mt-1 text-xs font-medium text-danger">{f.errors.consent}</p>}
      <Button type="submit" size="lg" className="mt-6 w-full sm:w-auto" loading={f.busy}>Submit Application</Button>
    </form>
  );
}

function Tracker() {
  const f = useForm({ reference_no: '', guardian_phone: '' });
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setRes(null);
    try { setRes(await f.submit((v) => post('/api/public/admissions/track', v))); } catch (x: any) { setErr(x.message); }
  };
  const steps = ['pending', 'under_review', 'approved', 'enrolled'];
  const idx = res ? (res.status === 'rejected' ? 1 : steps.indexOf(res.status)) : -1;
  return (
    <div id="track" className="card scroll-mt-28 p-6 sm:p-8">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold"><LuSearch className="text-brand" /> Track your application</h2>
      <form onSubmit={go} className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Input label="Reference number" placeholder="APS-2026-XXXXXX" {...f.bind('reference_no')} />
        <Input label="Phone used on form" type="tel" {...f.bind('guardian_phone')} />
        <Button type="submit" loading={f.busy} icon={LuSearch}>Check status</Button>
      </form>
      {err && <div className="mt-4"><Alert tone="red">{err}</Alert></div>}
      {res && (
        <div className="mt-6 animate-fade-up rounded-2xl bg-mist p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{res.student_first_name} · Class {res.class_grade} <span className="font-mono text-sm text-slate-500">({res.reference_no})</span></p>
            <StatusBadge status={res.status} />
          </div>
          <ol className="mt-5 grid grid-cols-4 gap-2">
            {['Submitted', 'Under review', res.status === 'rejected' ? 'Not approved' : 'Approved', 'Enrolled'].map((s, i) => (
              <li key={s} className="text-center">
                <div className={cx('mx-auto h-2 rounded-full transition-colors', i <= idx ? (res.status === 'rejected' && i === 1 ? 'bg-danger' : 'bg-brand hover:bg-brand-dark') : 'bg-slate-200')} />
                <p className={cx('mt-2 text-xs', i <= idx ? 'font-semibold text-navy' : 'text-slate-400')}>{s}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-slate-600">Submitted {fmtDate(res.submitted_at)}{res.decided_at && ` · Updated ${fmtDate(res.decided_at)}`}</p>
          {res.remarks && <p className="mt-2 rounded-xl bg-white p-3 text-sm"><strong>School remarks:</strong> {res.remarks}</p>}
        </div>
      )}
    </div>
  );
}

export function AdmissionsPage() {
  return (
    <>
      <PageHero eyebrow="Admissions" title="Join Abbas Public School" subtitle="Applications are open for Classes 1 to 10. Apply online and track your application status anytime." />
      <section className="py-12">
        <div className="container-x">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <Reveal key={s.t} delay={i * 80}><div className="card relative h-full p-5"><span className="absolute top-4 right-4 font-display text-3xl font-extrabold text-ice">{i + 1}</span><s.icon className="text-2xl text-brand" /><h3 className="mt-3 font-display font-semibold">{s.t}</h3><p className="mt-1 text-sm text-slate-600">{s.d}</p></div></Reveal>
            ))}
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div id="apply" className="scroll-mt-28"><ApplicationForm /></div>
            <div className="space-y-6">
              <Tracker />
              <div className="card p-6">
                <h3 className="flex items-center gap-2 font-display font-semibold"><LuShieldCheck className="text-success" /> Your data is protected</h3>
                <p className="mt-2 text-sm text-slate-600">Application details are visible only to authorised school administrators. Uploaded documents are stored privately and are never shown publicly.</p>
              </div>
              <div className="card p-6">
                <h3 className="flex items-center gap-2 font-display font-semibold"><LuFileText className="text-brand" /> Documents usually needed</h3>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600"><li>Birth certificate / B-Form copy</li><li>Previous school result card (Class 2 and above)</li><li>School leaving certificate (if applicable)</li><li>Two passport-size photographs (at enrolment)</li></ul>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
