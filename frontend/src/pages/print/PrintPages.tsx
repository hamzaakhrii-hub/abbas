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
export function IdCardsPrint() {
  const { search } = useLocation();
  const q = search.get('class_id') ? `?class_id=${search.get('class_id')}` : '';
  const { data, error, loading } = useApi<any>(`/api/admin/id-cards${q}`);
  const [bulk, setBulk] = useState<Record<number, string>>({});
  if (loading) return <Loader full label="Preparing ID cards…" />;
  if (error) return <div className="p-6"><ErrorNote error={error} /></div>;
  const { students, session, school } = data;
  const valid = fmtDate(session.end_date, { month: 'short', year: 'numeric' });
  return (
    <PrintShell title={`ID cards · ${students.length} students`} hint={`A4 portrait · 10 per page · ${students.filter((x: any) => x.photo_url || bulk[x.id]).length} with photo`}
      tools={<div className="flex flex-wrap items-start gap-3"><BulkPhotoUpload students={students} onDone={(u) => setBulk((b) => ({ ...b, ...u }))} /><p className="max-w-md pt-1 text-xs text-slate-500">Pick many photos from a folder at once — name each file with the admission number (e.g. APS-2026-0001.jpg) or roll number. Or use “Upload photo” under any card.</p></div>}>
      {!students.length ? <p className="p-6 text-center text-slate-500">No students in this class.</p> : (
        <div className="idcard-grid">
          {students.map((s: any) => <IdCard key={`${s.id}-${bulk[s.id] ?? ''}`} s={bulk[s.id] ? { ...s, photo_url: bulk[s.id] } : s} valid={valid} phone={school.phone} />)}
        </div>
      )}
    </PrintShell>
  );
}

function IdCard({ s, valid, phone }: { s: any; valid: string; phone: string }) {
  const [url, setUrl] = useState<string | null>(s.photo_url);
  return (
    <div className="idcard-wrap">
            <article className="idcard">
              <header className="idcard-head">
                <img src="/images/logo.svg" alt="" />
                <div><strong>Abbas Public School</strong><span>Learn Today, Lead Tomorrow</span></div>
              </header>
              <div className="idcard-body">
                <div className="idcard-photo">{url ? <img src={url} alt="" /> : <>{initials(s.full_name)}<small>Photo</small></>}</div>
                <dl>
                  <dt>Name</dt><dd className="idcard-name">{s.full_name}</dd>
                  <dt>Father / Guardian</dt><dd>{s.guardian_name}</dd>
                  <dt>Class</dt><dd>{s.class_name} · Roll {s.roll_no}</dd>
                  <dt>Admission no.</dt><dd>{s.admission_no}</dd>
                </dl>
              </div>
              <footer className="idcard-foot">
                <span>DOB {fmtDate(s.date_of_birth)}</span><span>Valid till {valid}</span><span>{phone}</span>
              </footer>
            </article>
            <div className="idcard-tools no-print"><PhotoControls compact studentId={s.id} hasPhoto={!!url} onChange={setUrl} /></div>
    </div>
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
            <img src="/images/logo-crest.svg" alt="Abbas Public School crest" className="cert-crest" />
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
