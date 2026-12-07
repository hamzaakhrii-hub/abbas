import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);

// Fade the branded start-up loader out once the app has painted (shown for at least a short moment).
const boot = document.getElementById('boot');
if (boot) {
  const wait = Math.max(0, 650 - performance.now());
  setTimeout(() => {
    boot.classList.add('boot-hide');
    setTimeout(() => boot.remove(), 500);
  }, wait);
}

// Installable app: register the service worker (needs https, or localhost while developing).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* the site still works without it */ }); });
}

// Phone keyboards: keep the field being typed into visible.
// --kb = how much of the screen the on-screen keyboard covers (0 when the browser already resizes the page for it).
const vv = window.visualViewport;
if (vv) {
  const root = document.documentElement;
  const update = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    root.style.setProperty('--kb', `${kb > 80 ? kb : 0}px`);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  update();
}
const isField = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement && (el.matches('textarea, select, [contenteditable="true"]') || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(el.type)));
document.addEventListener('focusin', (e) => {
  if (!isField(e.target) || !window.matchMedia('(pointer: coarse)').matches) return;
  const el = e.target;
  // Wait for the keyboard to finish opening, then bring the field to the middle of what is still visible.
  setTimeout(() => { if (document.activeElement === el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 350);
});
