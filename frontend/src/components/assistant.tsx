import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LuSend, LuX, LuRotateCcw } from 'react-icons/lu';
import { FaWhatsapp } from 'react-icons/fa';
import { post } from '../lib/api';
import { whatsappUrl, SCHOOL } from '../../../shared/school';
import { cx } from './ui';

type Lang = 'en' | 'ur' | 'roman';
interface Msg { role: 'user' | 'assistant'; content: string }

const isUrdu = (s: string) => /[؀-ۿ]/.test(s);

const WELCOME: Record<Lang, string> = {
  en: "Assalam-o-Alaikum! I'm Aapa, the school's helper. Ask me about admissions, timings, classes, sports, holidays or fees. You can write in English or Urdu.",
  roman: 'Assalam-o-Alaikum! Main Aapa hoon, school ki helper. Admission, timing, classes, sports, chuttiyon ya fees ke baare mein poochiye — English ya Urdu, jaise aasaan ho.',
  ur: 'السلام علیکم! میں آپا ہوں، اسکول کی مددگار۔ داخلے، اوقات، کلاسوں، کھیلوں، چھٹیوں یا فیس کے بارے میں پوچھیے۔',
};
const STARTERS: Record<Lang, string[]> = {
  en: ['How do I apply for admission?', 'What are the school timings?', 'Which sports do you offer?', 'Upcoming holidays'],
  roman: ['Admission kaise hota hai?', 'School ki timing kya hai?', 'Konsi sports hain?', 'Chuttiyan kab hain?'],
  ur: ['داخلہ کیسے ہوتا ہے؟', 'اسکول کے اوقات کیا ہیں؟', 'کون سے کھیل ہوتے ہیں؟', 'چھٹیاں کب ہیں؟'],
};
const LANGS: { id: Lang; label: string }[] = [{ id: 'en', label: 'English' }, { id: 'roman', label: 'Roman Urdu' }, { id: 'ur', label: 'اردو' }];

/** Floating WhatsApp button + the "Aapa" chat helper, shown on the public website. */
export function SiteHelpers({ phone }: { phone?: string }) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Lang>('en');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [suggest, setSuggest] = useState<string[]>(STARTERS.en);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wa = whatsappUrl(phone || SCHOOL.phone);

  // A small "Need help?" bubble appears once, a few seconds after the page opens.
  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem('aapa-nudge') === '1'; } catch { /* storage unavailable */ }
    if (seen) return;
    const t = window.setTimeout(() => { setNudge(true); try { sessionStorage.setItem('aapa-nudge', '1'); } catch { /* ignore */ } }, 6000);
    const h = window.setTimeout(() => setNudge(false), 14000);
    return () => { clearTimeout(t); clearTimeout(h); };
  }, []);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }); }, [msgs, busy]);
  useEffect(() => { if (open) { setNudge(false); setTimeout(() => inputRef.current?.focus(), 50); } }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const send = async (q: string) => {
    const message = q.trim();
    if (!message || busy) return;
    const history = msgs.slice(-8);
    setMsgs((m) => [...m, { role: 'user', content: message }]);
    setText('');
    setBusy(true);
    try {
      const r = await post<{ reply: string; lang: Lang; suggestions: string[] }>('/api/public/assistant', { message, lang, history });
      setMsgs((m) => [...m, { role: 'assistant', content: r.reply }]);
      setSuggest(r.suggestions);
      if (r.lang !== lang) setLang(r.lang);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: 'assistant', content: e?.message || 'Sorry, something went wrong. Please try again or message us on WhatsApp.' }]);
    } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };
  const pickLang = (l: Lang) => { setLang(l); setSuggest(STARTERS[l]); };

  return (
    <>
      {/* Floating buttons */}
      <div className={cx('fixed right-4 bottom-4 z-[60] flex flex-col items-end gap-3 sm:right-6 sm:bottom-6', open && 'max-sm:hidden')}>
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Chat with the school on WhatsApp"
          className="group flex items-center gap-2 rounded-full bg-[#25D366] p-3 text-white shadow-lg shadow-green-900/20 transition hover:-translate-y-0.5 hover:bg-[#1ebe5a]">
          <FaWhatsapp className="text-2xl" />
          <span className="max-w-0 overflow-hidden text-sm font-semibold whitespace-nowrap transition-all duration-300 group-hover:max-w-[120px] group-hover:pr-1">WhatsApp us</span>
        </a>
        <div className="relative flex items-center gap-3">
          {nudge && !open && (
            <button onClick={() => setOpen(true)} className="chat-pop rounded-2xl rounded-br-sm bg-white px-4 py-2.5 text-left text-sm text-navy shadow-xl shadow-slate-900/15">
              <strong className="block">Need help? 👋</strong><span className="text-slate-500">Ask Aapa — English or اردو</span>
            </button>
          )}
          <button onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close the school helper' : 'Open the school helper'} aria-expanded={open}
            className="relative size-16 rounded-full shadow-xl shadow-sky-900/30 transition hover:scale-105 active:scale-95">
            {!open && <span className="aapa-ring" aria-hidden />}
            <img src="/images/aapa.svg" alt="" className="size-16" />
            {open && <span className="absolute -top-1 -right-1 flex size-6 items-center justify-center rounded-full bg-navy text-xs text-white"><LuX /></span>}
          </button>
        </div>
      </div>

      {/* Chat panel */}
      {open && (
        <section role="dialog" aria-label="Aapa, the school helper"
          className="chat-pop fixed inset-0 bottom-[var(--kb,0px)] z-[65] flex flex-col overflow-hidden bg-white sm:inset-auto sm:right-6 sm:bottom-28 sm:h-[min(620px,calc(100dvh-9rem))] sm:w-[390px] sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-2xl sm:shadow-slate-900/25">
          <header className="relative bg-gradient-to-br from-brand to-brand-dark px-5 pt-4 pb-3 text-white">
            <div className="flex items-center gap-3">
              <img src="/images/aapa.svg" alt="" className="size-11 rounded-full ring-2 ring-white/40" />
              <div className="min-w-0 flex-1">
                <p className="font-display font-semibold">Aapa · School Helper</p>
                <p className="flex items-center gap-1.5 text-xs text-sky-100"><span className="size-2 rounded-full bg-green-400" /> Online · replies instantly</p>
              </div>
              {msgs.length > 0 && <button onClick={() => { setMsgs([]); setSuggest(STARTERS[lang]); }} aria-label="Start again" className="rounded-full p-2 text-sky-100 hover:bg-white/15 hover:text-white"><LuRotateCcw /></button>}
              <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-2 text-sky-100 hover:bg-white/15 hover:text-white"><LuX className="text-lg" /></button>
            </div>
            <div className="mt-3 flex gap-1.5" role="group" aria-label="Language">
              {LANGS.map((l) => (
                <button key={l.id} onClick={() => pickLang(l.id)} aria-pressed={lang === l.id}
                  className={cx('rounded-full px-3 py-1 text-xs font-medium transition', lang === l.id ? 'bg-white text-brand-dark' : 'bg-white/15 text-white hover:bg-white/25', l.id === 'ur' && 'font-urdu')}>{l.label}</button>
              ))}
            </div>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-4 py-4" aria-live="polite">
            <Bubble role="assistant" content={WELCOME[lang]} />
            {msgs.map((m, i) => <Bubble key={i} {...m} />)}
            {busy && <div className="flex items-end gap-2"><img src="/images/aapa.svg" alt="" className="size-7" /><div className="typing rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-sm"><span /><span /><span /></div></div>}
          </div>

          <div className="border-t border-slate-100 bg-white px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {suggest.map((s) => (
                <button key={s} onClick={() => send(s)} disabled={busy} className={cx('shrink-0 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-brand-dark transition hover:bg-sky-100 disabled:opacity-50', isUrdu(s) && 'font-urdu')}>{s}</button>
              ))}
            </div>
            <form onSubmit={submit} className="flex items-center gap-2">
              <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} dir="auto" aria-label="Type your question"
                placeholder={lang === 'ur' ? 'اپنا سوال لکھیں…' : lang === 'roman' ? 'Apna sawal likhein…' : 'Type your question…'}
                className={cx('h-11 min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 text-sm outline-none transition focus:border-sky focus:bg-white focus:ring-4 focus:ring-sky/15', lang === 'ur' && 'font-urdu')} />
              <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:opacity-40"><LuSend /></button>
            </form>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#1a9c4a]">
              <FaWhatsapp className="text-sm text-[#25D366]" /> Prefer a person? Message the office on WhatsApp
            </a>
          </div>
        </section>
      )}
    </>
  );
}

function Bubble({ role, content }: Msg) {
  const ur = isUrdu(content);
  if (role === 'user') {
    return <div className="flex justify-end"><p dir="auto" className={cx('max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-sm whitespace-pre-line text-white', ur && 'urdu')}>{content}</p></div>;
  }
  return (
    <div className="flex items-end gap-2">
      <img src="/images/aapa.svg" alt="" className="size-7 shrink-0" />
      <p dir="auto" className={cx('max-w-[85%] rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 text-sm leading-relaxed whitespace-pre-line text-navy shadow-sm', ur && 'urdu')}>{content}</p>
    </div>
  );
}
