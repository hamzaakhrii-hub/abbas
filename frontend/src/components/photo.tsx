import { useRef, useState } from 'react';
import { LuCamera, LuImages, LuTrash2 } from 'react-icons/lu';
import { del, post } from '../lib/api';
import { Avatar, cx, useToast } from './ui';

/** Passport-style photo: 18 × 22 mm on the ID card. */
const W = 360, H = 440;

/** Crops the picked image to the ID-card photo shape (centred, a little above middle for faces) and shrinks it. */
export async function toCardPhoto(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Please choose a JPG, PNG or WEBP photo.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That photo is too large (over 15 MB).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that photo.')); i.src = url; });
    const ratio = W / H;
    let sw = img.naturalWidth, sh = img.naturalHeight;
    if (sw / sh > ratio) sw = sh * ratio; else sh = sw / ratio;
    const sx = (img.naturalWidth - sw) / 2;
    const sy = Math.max(0, (img.naturalHeight - sh) * 0.35); // keep heads in frame on tall photos
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    return c.toDataURL('image/jpeg', 0.86);
  } finally { URL.revokeObjectURL(url); }
}

export function StudentPhoto({ name, url, className }: { name: string; url?: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) return <span className={cx('flex items-center justify-center overflow-hidden', className)}><Avatar name={name} size="lg" /></span>;
  return <img src={url} alt={`Photo of ${name}`} onError={() => setBroken(true)} className={cx('object-cover', className)} />;
}

/** Upload / change / remove a student's photo (admin only). */
export function PhotoControls({ studentId, hasPhoto, onChange, compact }: { studentId: number; hasPhoto: boolean; onChange: (url: string | null) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const pick = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const data = await toCardPhoto(file);
      const r = await post<{ photo_url: string }>(`/api/admin/students/${studentId}/photo`, { file: { name: 'photo.jpg', data } });
      onChange(r.photo_url); toast('Photo saved');
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const remove = async () => {
    setBusy(true);
    try { await del(`/api/admin/students/${studentId}/photo`); onChange(null); toast('Photo removed'); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <span className="no-print inline-flex items-center gap-1">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()}
        className={cx('inline-flex items-center gap-1 rounded-lg font-medium text-brand transition hover:bg-sky-50 disabled:opacity-50', compact ? 'px-1.5 py-1 text-[11px]' : 'px-2.5 py-1.5 text-sm')}>
        <LuCamera /> {busy ? 'Saving…' : hasPhoto ? 'Change photo' : 'Upload photo'}
      </button>
      {hasPhoto && !compact && <button type="button" disabled={busy} onClick={remove} aria-label="Remove photo" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-danger"><LuTrash2 /></button>}
    </span>
  );
}

const norm = (x: string) => x.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]/g, '');

/**
 * Upload many photos at once (e.g. a whole folder from the class photo day).
 * Each file is matched to a student by its name: admission number (APS-2026-0001.jpg), roll number (7.jpg) or the student's name.
 */
export function BulkPhotoUpload({ students, onDone }: { students: { id: number; full_name: string; admission_no: string; roll_no: number; class_name: string }[]; onDone: (urls: Record<number, string>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [report, setReport] = useState<{ ok: string[]; missed: string[] } | null>(null);
  const oneClass = new Set(students.map((s) => s.class_name)).size === 1;
  const match = (file: string) => {
    const n = norm(file);
    return students.find((s) => norm(s.admission_no) === n)
      ?? (oneClass && /^\d+$/.test(n) ? students.find((s) => s.roll_no === Number(n)) : undefined)
      ?? students.find((s) => norm(s.full_name) === n);
  };
  const run = async (files: FileList | null) => {
    if (!files?.length) return;
    const ok: string[] = [], missed: string[] = [];
    const urls: Record<number, string> = {};
    const list = [...files].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      setBusy(`Uploading ${i + 1} of ${list.length}…`);
      const s = match(f.name);
      if (!s) { missed.push(f.name); continue; }
      try {
        const data = await toCardPhoto(f);
        const r = await post<{ photo_url: string }>(`/api/admin/students/${s.id}/photo`, { file: { name: 'photo.jpg', data } });
        urls[s.id] = r.photo_url; ok.push(`${f.name} → ${s.full_name}`);
      } catch { missed.push(`${f.name} (could not upload)`); }
    }
    for (const f of [...files].filter((f) => !list.includes(f))) missed.push(`${f.name} (not a photo)`);
    setBusy(''); setReport({ ok, missed }); onDone(urls);
    if (input.current) input.current.value = '';
  };
  return (
    <div className="no-print">
      <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => run(e.target.files)} />
      <button type="button" disabled={!!busy} onClick={() => input.current?.click()}
        className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-navy transition hover:border-sky hover:text-brand disabled:opacity-60">
        <LuImages /> {busy || 'Upload many photos'}
      </button>
      {report && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <p className="font-semibold text-navy">{report.ok.length} photo(s) added{report.missed.length ? ` · ${report.missed.length} not matched` : ''}</p>
          {report.missed.length > 0 && <p className="mt-1 text-xs text-slate-500">Not matched: {report.missed.slice(0, 8).join(', ')}{report.missed.length > 8 ? '…' : ''}. Name each file with the admission number (e.g. APS-2026-0001.jpg){oneClass ? ' or roll number (e.g. 7.jpg)' : ''}, or upload it under the card.</p>}
          <button className="mt-1 text-xs text-brand" onClick={() => setReport(null)}>Close</button>
        </div>
      )}
    </div>
  );
}
