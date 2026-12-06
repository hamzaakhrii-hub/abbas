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
