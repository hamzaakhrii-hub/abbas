import { useRef, useState } from 'react';
import { LuCamera, LuTrash2 } from 'react-icons/lu';
import { del, post } from '../lib/api';
import { Avatar, cx, useToast } from './ui';

/** Passport-style photo: 18 × 22 mm on the ID card. */
const W = 360, H = 440;

/** Crops the picked image to the ID-card photo shape (centred, a little above middle for faces) and shrinks it. */
async function toCardPhoto(file: File): Promise<string> {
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
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="user" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()}
        className={cx('inline-flex items-center gap-1 rounded-lg font-medium text-brand transition hover:bg-sky-50 disabled:opacity-50', compact ? 'px-1.5 py-1 text-[11px]' : 'px-2.5 py-1.5 text-sm')}>
        <LuCamera /> {busy ? 'Saving…' : hasPhoto ? 'Change photo' : 'Upload photo'}
      </button>
      {hasPhoto && !compact && <button type="button" disabled={busy} onClick={remove} aria-label="Remove photo" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-danger"><LuTrash2 /></button>}
    </span>
  );
}
