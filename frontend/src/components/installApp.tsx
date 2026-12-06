import { useEffect, useState } from 'react';
import { LuDownload, LuShare, LuX, LuSmartphone } from 'react-icons/lu';
import { cx } from './ui';

let deferred: any = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}
const standalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);
const isIos = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

/** "Install app" button: shows the browser's install prompt (Android/Chrome/Edge) or simple steps for iPhone. Hidden once installed. */
export function InstallAppButton({ className, variant = 'light' }: { className?: string; variant?: 'light' | 'dark' }) {
  const [, force] = useState(0);
  const [iosTip, setIosTip] = useState(false);
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  if (standalone() || (!deferred && !isIos())) return null;
  const click = async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; force((n) => n + 1); }
    else setIosTip(true);
  };
  return (
    <>
      <button type="button" onClick={click} className={cx('inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition',
        variant === 'dark' ? 'bg-white/10 text-white hover:bg-white/20' : 'border border-sky-200 bg-white text-brand hover:bg-sky-50', className)}>
        <LuSmartphone /> Install app <LuDownload className="text-xs" />
      </button>
      {iosTip && (
        <div className="fixed inset-x-3 bottom-3 z-[80] rounded-2xl bg-white p-4 text-sm text-navy shadow-2xl ring-1 ring-slate-200 sm:right-auto sm:left-1/2 sm:w-96 sm:-translate-x-1/2" role="dialog" aria-label="Install on iPhone">
          <button onClick={() => setIosTip(false)} aria-label="Close" className="absolute top-2 right-2 rounded-full p-1.5 text-slate-400 hover:bg-slate-100"><LuX /></button>
          <p className="font-semibold">Add Abbas School to your home screen</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-600">
            <li>Tap the <LuShare className="inline align-[-2px]" /> Share button in Safari.</li>
            <li>Choose <strong>“Add to Home Screen”</strong>, then <strong>Add</strong>.</li>
          </ol>
        </div>
      )}
    </>
  );
}
