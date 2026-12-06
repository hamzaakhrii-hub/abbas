import { useRef, useState } from 'react';
import { LuDownload, LuFileSpreadsheet, LuUpload, LuCircleCheck, LuCircleAlert, LuUsers } from 'react-icons/lu';
import { download, post } from '../../../lib/api';
import { Alert, Button, Checkbox, Modal, cx, useAction, useToast } from '../../../components/ui';

const toBase64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(f); });
const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function saveCsv(name: string, rows: unknown[][]) {
  const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Add many students at once from an Excel (.xlsx) or CSV file. */
export function ImportStudentsModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [parents, setParents] = useState(true);
  const [busy, setBusy] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const toast = useToast();
  const act = useAction();
  const reset = () => { setFile(null); setPreview(null); setResult(null); setOnlyErrors(false); if (input.current) input.current.value = ''; };
  const close = () => { reset(); onClose(); };

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!/\.(xlsx|csv)$/i.test(f.name)) { toast('Please choose an .xlsx (Excel) or .csv file. In Excel use “Save As → Excel Workbook (.xlsx)”.', 'error'); return; }
    setBusy(true); setPreview(null); setResult(null);
    try {
      const data = await toBase64(f);
      const pv = await post('/api/admin/students/import', { file: { name: f.name, data }, dry_run: true });
      setFile({ name: f.name, data }); setPreview(pv); setOnlyErrors(pv.invalid > 0);
    } catch (e: any) { toast(e.message, 'error'); reset(); } finally { setBusy(false); }
  };
  const doImport = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await post('/api/admin/students/import', { file, dry_run: false, create_parents: parents });
      setResult(r); setPreview(null); onDone();
      toast(`${r.created.length} students added`);
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const saveLogins = () => {
    const rows: unknown[][] = [['Type', 'Name', 'Class', 'Roll', 'Admission No', 'Username', 'Password', 'Children']];
    for (const s of result.created) rows.push(['Student', s.name, s.class_name, s.roll_no, s.admission_no, s.username, s.password, '']);
    for (const p of result.parents) rows.push(['Parent', p.name, '', '', '', p.username, p.password, p.children.join(' / ')]);
    saveCsv('new-logins.csv', rows);
  };
  const rows = (preview?.rows ?? []).filter((r: any) => !onlyErrors || r.errors.length);

  return (
    <Modal open={open} onClose={close} size="xl" title="Import students from Excel"
      footer={result ? <Button onClick={close}>Done</Button> : <>
        <Button variant="outline" onClick={close}>Cancel</Button>
        {preview && <Button loading={busy} icon={LuUsers} disabled={!preview.valid} onClick={doImport}>Add {preview.valid} student{preview.valid === 1 ? '' : 's'}</Button>}
      </>}>
      {result ? (
        <div className="space-y-4">
          <Alert tone="green" icon={LuCircleCheck}>{result.created.length} students added{result.parents.length ? ` and ${result.parents.length} parent logins created` : ''}.{result.skipped ? ` ${result.skipped} row(s) with errors were skipped.` : ''}</Alert>
          <Alert tone="amber">Download the login list now — passwords are shown only once. Give each family their username and password privately.</Alert>
          <Button icon={LuDownload} onClick={saveLogins}>Download logins (Excel/CSV)</Button>
          <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500 uppercase"><tr><th className="px-3 py-2">Student</th><th className="px-3 py-2">Class</th><th className="px-3 py-2">Adm. No</th><th className="px-3 py-2">Username</th><th className="px-3 py-2">Password</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{result.created.map((s: any) => <tr key={s.admission_no}><td className="px-3 py-2 font-medium">{s.name}</td><td className="px-3 py-2">{s.class_name} · {s.roll_no}</td><td className="px-3 py-2 font-mono text-xs">{s.admission_no}</td><td className="px-3 py-2 font-mono text-xs">{s.username}</td><td className="px-3 py-2 font-mono text-xs">{s.password}</td></tr>)}</tbody>
            </table>
          </div>
          {result.parents.length > 0 && (
            <div className="max-h-56 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500 uppercase"><tr><th className="px-3 py-2">Parent</th><th className="px-3 py-2">Children</th><th className="px-3 py-2">Username</th><th className="px-3 py-2">Password</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{result.parents.map((p: any) => <tr key={p.username}><td className="px-3 py-2 font-medium">{p.name}<span className="block text-xs text-slate-500">{p.phone}</span></td><td className="px-3 py-2 text-xs">{p.children.join(', ')}</td><td className="px-3 py-2 font-mono text-xs">{p.username}</td><td className="px-3 py-2 font-mono text-xs">{p.password}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <ol className="grid gap-3 text-sm sm:grid-cols-3">
            <li className="rounded-2xl border border-slate-200 p-4"><p className="font-semibold text-navy">1. Download the template</p><p className="mt-1 text-slate-500">Open it in Excel and add one student per row.</p>
              <Button size="sm" variant="outline" className="mt-3" icon={LuDownload} onClick={() => act(() => download('/api/admin/students/import-template', 'students-import-template.csv'))}>Template</Button></li>
            <li className="rounded-2xl border border-slate-200 p-4"><p className="font-semibold text-navy">2. Fill it in</p><p className="mt-1 text-slate-500">Class as a number (5 or Class 5), date of birth like 14/03/2016, gender Male/Female. Roll no. can be left empty.</p></li>
            <li className="rounded-2xl border border-slate-200 p-4"><p className="font-semibold text-navy">3. Upload & check</p><p className="mt-1 text-slate-500">Nothing is saved until you check the preview and press “Add”.</p>
              <input ref={input} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
              <Button size="sm" className="mt-3" icon={LuUpload} loading={busy && !preview} onClick={() => input.current?.click()}>{file ? 'Choose another file' : 'Choose file'}</Button></li>
          </ol>
          {preview && (
            <>
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-50 p-3 text-sm">
                <LuFileSpreadsheet className="text-xl text-emerald-600" /><span className="font-medium text-navy">{file?.name}</span>
                <span className="text-emerald-700">✓ {preview.valid} ready</span>
                {preview.invalid > 0 && <span className="text-rose-600">✗ {preview.invalid} with errors (will be skipped)</span>}
                {preview.invalid > 0 && <label className="ml-auto flex items-center gap-1.5 text-xs"><input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Show only errors</label>}
              </div>
              {preview.unknown?.length > 0 && <p className="text-xs text-slate-500">Ignored columns: {preview.unknown.join(', ')}</p>}
              <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500 uppercase"><tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Student</th><th className="px-3 py-2">Class</th><th className="px-3 py-2">D.O.B</th><th className="px-3 py-2">Guardian</th><th className="px-3 py-2">Status</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.slice(0, 300).map((r: any) => (
                      <tr key={r.line} className={cx(r.errors.length && 'bg-rose-50/60')}>
                        <td className="px-3 py-2 text-slate-400">{r.line}</td>
                        <td className="px-3 py-2 font-medium">{r.data.full_name || '—'}<span className="block text-xs font-normal text-slate-500">{r.data.gender ?? ''}</span></td>
                        <td className="px-3 py-2">{r.data.class_name}{r.data.roll_no ? ` · ${r.data.roll_no}` : ''}</td>
                        <td className="px-3 py-2">{r.data.date_of_birth ?? '—'}</td>
                        <td className="px-3 py-2">{r.data.guardian_name}<span className="block text-xs text-slate-500">{r.data.guardian_phone}</span></td>
                        <td className="px-3 py-2">{r.errors.length ? <span className="flex items-start gap-1 text-xs text-rose-600"><LuCircleAlert className="mt-0.5 shrink-0" />{r.errors.join('; ')}</span> : <span className="text-xs font-medium text-emerald-600">Ready</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Checkbox label="Also create a parent login for each family" hint="Brothers and sisters with the same guardian phone share one parent login. An existing parent with that phone is linked instead." checked={parents} onChange={setParents} />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
