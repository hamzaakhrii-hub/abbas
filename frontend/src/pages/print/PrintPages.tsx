import { useEffect, useState, type ReactNode } from 'react';
import { BulkPhotoUpload, PhotoControls } from '../../components/photo';
import { LuArrowLeft, LuPrinter } from 'react-icons/lu';
import { useApi } from '../../lib/hooks';
import { useLocation } from '../../lib/router';
import { fmtDate, initials } from '../../lib/format';
import { Button, Loader, ErrorNote } from '../../components/ui';

/** Toolbar + A4 print rules (loaded as a same-origin stylesheet because the CSP blocks inline styles). */
function PrintShell({ title, hint, children, tools }: { title: string; hint: string; children: ReactNode; tools?: ReactNode }) {
  useEffect(() => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/print-a4.css' });
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
  return (
    <div className="min-h-screen bg-slate-100 print:min-h-0 print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[900px] flex-wrap items-center gap-3 px-4 py-3">
          <Button variant="outline" size="sm" icon={LuArrowLeft} onClick={() => history.back()}>Back</Button>
          <h1 className="font-display font-semibold text-navy">{title}</h1>
          <span className="text-xs text-slate-500">{hint}</span>
          <Button className="ml-auto" icon={LuPrinter} onClick={() => window.print()}>Print / Save PDF</Button>
        </div>
      </div>
      {tools && <div className="no-print mx-auto max-w-[900px] px-4 pt-4">{tools}</div>}
      <main className="mx-auto max-w-[900px] p-4 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

// ---------------- ID cards ----------------
const LOGO = '/images/logo.svg?v=2';

export function IdCardsPrint() {
  const { search } = useLocation();
  const q = search.get('class_id') ? `?class_id=${search.get('class_id')}` : '';
  const { data, error, loading } = useApi<any>(`/api/admin/id-cards${q}`);
  const [photos, setPhotos] = useState<Record<number, string | null>>({});
  const [backs, setBacks] = useState(false);
  if (loading) return <Loader full label="Preparing ID cards…" />;
  if (error) return <div className="p-6"><ErrorNote error={error} /></div>;
  const { students, session, school } = data;
  const valid = fmtDate(session.end_date, { month: 'short', year: 'numeric' });
  const photoOf = (x: any) => (x.id in photos ? photos[x.id] : x.photo_url);
  const withPhoto = students.filter((x: any) => photoOf(x)).length;
  return (
    <PrintShell title={`ID cards · ${students.length} student${students.length === 1 ? '' : 's'}`} hint={`A4 · ${backs ? '5 students (front + back)' : '10 cards'} per page · ${withPhoto} of ${students.length} with photo`}
      tools={
        <div className="flex flex-wrap items-start gap-3">
          <BulkPhotoUpload students={students} onDone={(u) => setPhotos((b) => ({ ...b, ...u }))} />
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-navy">
            <input type="checkbox" checked={backs} onChange={(e) => setBacks(e.target.checked)} className="size-4 accent-sky-600" /> Print back side too
          </label>
          <p className="basis-full text-xs text-slate-500">Pick many photos from a folder at once — name each file with the admission number (e.g. APS-2026-0001.jpg) or roll number. Or use “Upload photo” under any card.</p>
        </div>
      }>
      {!students.length ? <p className="p-6 text-center text-slate-500">No students in this class.</p> : (
        <div className="idcard-grid">
          {students.map((s: any) => (
            <div key={s.id} className="contents">
              <div className="idcard-wrap">
                <IdCardFront s={s} photo={photoOf(s)} valid={valid} session={session.name} />
                <div className="idcard-tools no-print"><PhotoControls compact studentId={s.id} hasPhoto={!!photoOf(s)} onChange={(u) => setPhotos((p) => ({ ...p, [s.id]: u }))} /></div>
              </div>
              {backs && <div className="idcard-wrap"><IdCardBack s={s} school={school} /></div>}
            </div>
          ))}
        </div>
      )}
    </PrintShell>
  );
}

function IdCardFront({ s, photo, valid, session }: { s: any; photo: string | null; valid: string; session: string }) {
  return (
    <article className="idc">
      <div className="idc-bg" aria-hidden />
      <header className="idc-head">
        <img src={LOGO} alt="" className="idc-logo" />
        <div className="idc-school"><strong>Abbas Public School</strong><span>Learn Today, Lead Tomorrow</span></div>
        <span className="idc-tag">Student ID</span>
      </header>
      <div className="idc-body">
        <div className="idc-photo">{photo ? <img src={photo} alt="" /> : <span className="idc-initials">{initials(s.full_name)}</span>}</div>
        <div className="idc-info">
          <p className="idc-name">{s.full_name}</p>
          <p className="idc-class">{s.class_name} <i>•</i> Roll {s.roll_no}</p>
          <dl>
            <div><dt>Father</dt><dd>{s.guardian_name}</dd></div>
            <div><dt>Adm. No</dt><dd>{s.admission_no}</dd></div>
            <div><dt>D.O.B</dt><dd>{fmtDate(s.date_of_birth)}</dd></div>
          </dl>
        </div>
      </div>
      <footer className="idc-foot">
        <span>Session {session}</span>
        <span>Valid till <b>{valid}</b></span>
      </footer>
    </article>
  );
}

function IdCardBack({ s, school }: { s: any; school: any }) {
  const addr = school.address && !String(school.address).startsWith('[') ? school.address : '';
  return (
    <article className="idc idc-back">
      <div className="idc-bg" aria-hidden />
      <img src={LOGO} alt="" className="idc-watermark" aria-hidden />
      <div className="idc-back-body">
        <p className="idc-back-title">If found, please return to</p>
        <p className="idc-back-school">Abbas Public School</p>
        {addr && <p className="idc-back-line">{addr}</p>}
        <p className="idc-back-line">☎ {school.phone} · {school.email}</p>
        <ul>
          <li>This card must be carried in school every day.</li>
          <li>It is not transferable. Report a lost card to the office.</li>
          <li>Emergency contact: {s.guardian_phone || '—'}</li>
        </ul>
      </div>
      <footer className="idc-back-foot"><span className="idc-sign">Principal</span></footer>
    </article>
  );
}

// ---------------- Certificates ----------------
export function CertificatePrint({ id }: { id: number }) {
  const { data: c, error, loading } = useApi<any>(`/api/admin/certificates/${id}`);
  if (loading) return <Loader full label="Preparing certificate…" />;
  if (error) return <div className="p-6"><ErrorNote error={error} /></div>;
  const d = c.details ?? {};
  const he = c.gender === 'female' ? 'she' : 'he';
  const his = c.gender === 'female' ? 'her' : 'his';
  const child = c.gender === 'female' ? 'daughter' : 'son';
  const leaving = c.type === 'leaving';
  return (
    <PrintShell title={leaving ? 'School Leaving Certificate' : 'Character Certificate'} hint={c.serial_no}>
      <section className="cert">
        <div className="cert-border">
          <header className="cert-head">
            <img src="/images/logo-crest.svg?v=2" alt="Abbas Public School crest" className="cert-crest" />
            <h1>Abbas Public School</h1>
            <p>Learn Today, Lead Tomorrow</p>
            <p className="cert-contact">{[c.school.address?.startsWith('[') ? '' : c.school.address, c.school.phone, c.school.email].filter(Boolean).join(' · ')}</p>
          </header>
          <div className="cert-meta"><span>Serial No: <strong>{c.serial_no}</strong></span><span>Date: <strong>{fmtDate(c.issued_at)}</strong></span></div>
          <h2 className="cert-title">{leaving ? 'School Leaving Certificate' : 'Character Certificate'}</h2>
          {leaving ? (
            <>
              <p className="cert-text">This is to certify that <b>{c.full_name}</b>, {child} of <b>{c.guardian_name}</b>, Admission No. <b>{c.admission_no}</b>, was a bona fide student of this school from <b>{fmtDate(c.enrolled_on)}</b> to <b>{fmtDate(d.leaving_date)}</b>.</p>
              <table className="cert-table"><tbody>
                <tr><th>Date of birth</th><td>{fmtDate(c.date_of_birth, { day: 'numeric', month: 'long', year: 'numeric' })}</td></tr>
                <tr><th>Class at the time of leaving</th><td>{c.class_name} ({c.session_name})</td></tr>
                {d.last_exam && <tr><th>Last examination passed</th><td>{d.last_exam}</td></tr>}
                <tr><th>Reason for leaving</th><td>{d.reason}</td></tr>
                <tr><th>Conduct</th><td>{d.conduct}</td></tr>
                <tr><th>Dues</th><td>All school dues have been cleared.</td></tr>
              </tbody></table>
              <p className="cert-text">We wish {his === 'her' ? 'her' : 'him'} every success in the future.</p>
            </>
          ) : (
            <p className="cert-text">This is to certify that <b>{c.full_name}</b>, {child} of <b>{c.guardian_name}</b>, Admission No. <b>{c.admission_no}</b>, is a student of <b>{c.class_name}</b> in this school for the session {c.session_name}. During {his} time here {he} has been regular, hard-working and well-behaved. {his[0].toUpperCase() + his.slice(1)} conduct has been <b>{String(d.conduct).toLowerCase()}</b>. To the best of our knowledge, {he} bears a good moral character. We wish {his === 'her' ? 'her' : 'him'} success in life.</p>
          )}
          {d.remarks && <p className="cert-text"><i>Remarks:</i> {d.remarks}</p>}
          <footer className="cert-sign">
            <div><span />Class Teacher</div>
            <div className="cert-seal">School<br />Seal</div>
            <div><span />Principal</div>
          </footer>
        </div>
      </section>
    </PrintShell>
  );
}

// ---------------- Fee receipt (two copies on one A4: school + parent) ----------------
const METHOD: Record<string, string> = { cash: 'Cash', bank_transfer: 'Bank transfer', cheque: 'Cheque', online: 'Online' };
const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;

export function ReceiptPrint({ id }: { id: number }) {
  const { data: r, error, loading } = useApi<any>(`/api/receipts/${id}`);
  if (loading) return <Loader full label="Preparing receipt…" />;
  if (error) return <div className="p-6"><ErrorNote error={error} /></div>;
  return (
    <PrintShell title={`Receipt ${r.receipt_no}`} hint="Two copies: school and parent">
      <div className="rcpt-sheet">
        <ReceiptCopy r={r} copy="Parent copy" />
        <div className="rcpt-cut"><span>✂ cut here</span></div>
        <ReceiptCopy r={r} copy="School copy" />
      </div>
    </PrintShell>
  );
}

function ReceiptCopy({ r, copy }: { r: any; copy: string }) {
  const addr = r.school.address && !String(r.school.address).startsWith('[') ? r.school.address : '';
  return (
    <article className="rcpt">
      <header className="rcpt-head">
        <img src={LOGO} alt="" />
        <div><h2>Abbas Public School</h2><p>{[addr, r.school.phone].filter(Boolean).join(' · ')}</p></div>
        <div className="rcpt-badge"><strong>Fee Receipt</strong><span>{copy}</span></div>
      </header>
      <div className="rcpt-meta">
        <div><span>Receipt No.</span><b>{r.receipt_no}</b></div>
        <div><span>Date</span><b>{fmtDate(r.paid_on)}</b></div>
        <div><span>Paid by</span><b>{METHOD[r.method] ?? r.method}</b></div>
      </div>
      <div className="rcpt-student">
        <div><span>Student</span><b>{r.student.name}</b></div>
        <div><span>Father / Guardian</span><b>{r.student.father}</b></div>
        <div><span>Class</span><b>{r.student.class_name} · Roll {r.student.roll_no}</b></div>
        <div><span>Admission No.</span><b>{r.student.admission_no}</b></div>
      </div>
      <table className="rcpt-table">
        <thead><tr><th>Fee</th><th>Amount</th></tr></thead>
        <tbody>
          {r.fee.items.map((it: any, i: number) => <tr key={i}><td>{it.label}{i === 0 && r.fee.period ? <small> ({r.fee.period})</small> : null}</td><td>{rs(it.amount)}</td></tr>)}
          {r.fee.discount > 0 && <tr><td>Discount</td><td>− {rs(r.fee.discount)}</td></tr>}
          {r.fee.paid_before > 0 && <tr><td>Paid earlier</td><td>− {rs(r.fee.paid_before)}</td></tr>}
        </tbody>
        <tfoot>
          <tr className="rcpt-paid"><td>Amount received</td><td>{rs(r.amount)}</td></tr>
          <tr><td>Balance remaining</td><td>{r.fee.balance > 0 ? rs(r.fee.balance) : 'Nil — fully paid'}</td></tr>
        </tfoot>
      </table>
      <p className="rcpt-words"><span>In words:</span> {r.amount_in_words}</p>
      {r.notes && <p className="rcpt-words"><span>Note:</span> {r.notes}</p>}
      <footer className="rcpt-foot">
        <div className={r.fee.balance > 0 ? 'rcpt-stamp part' : 'rcpt-stamp'}>{r.fee.balance > 0 ? 'Part paid' : 'Paid'}</div>
        <div className="rcpt-sign"><span />Received by{r.received_by ? ` — ${r.received_by}` : ''}</div>
      </footer>
    </article>
  );
}
