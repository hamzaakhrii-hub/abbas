// Generates placeholder illustrated gallery images (SVG). Replace with real school photos via Admin → Gallery.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images');
fs.mkdirSync(path.join(dir, 'gallery'), { recursive: true });

const person = (x, y, shirt, hair = '#1E293B', s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
  <rect x="-16" y="-62" width="32" height="52" rx="14" fill="${shirt}"/><circle cx="0" cy="-80" r="17" fill="#FCD9B6"/>
  <path d="M-17 -84a17 17 0 0 1 34 0q-17-10-34 0Z" fill="${hair}"/><rect x="-13" y="-14" width="10" height="28" rx="5" fill="#334155"/><rect x="3" y="-14" width="10" height="28" rx="5" fill="#334155"/></g>`;
const frame = (bg1, bg2, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient></defs>
<rect width="800" height="600" fill="url(#g)"/>${body}<rect x="24" y="532" rx="14" width="${label.length * 11 + 40}" height="44" fill="#0F172A" opacity=".72"/><text x="44" y="561" font-family="Poppins, Inter, sans-serif" font-size="20" fill="#fff">${label}</text></svg>`;

const scenes = {
  campus: frame('#BAE6FD', '#F0F9FF', `<circle cx="660" cy="110" r="52" fill="#FDE68A"/><path d="M0 440Q200 380 400 430T800 420V600H0Z" fill="#86EFAC"/>
    <rect x="170" y="210" width="460" height="230" rx="8" fill="#fff" stroke="#BAE6FD" stroke-width="3"/><path d="M150 214 400 120l250 94Z" fill="#0284C7"/>
    ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${200 + i * 70}" y="250" width="40" height="44" rx="6" fill="#7DD3FC"/><rect x="${200 + i * 70}" y="320" width="40" height="44" rx="6" fill="#7DD3FC"/>`).join('')}
    <rect x="370" y="360" width="60" height="80" rx="8" fill="#0284C7"/><rect x="340" y="160" width="120" height="40" rx="6" fill="#fff"/><text x="400" y="187" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="20" fill="#0284C7">ABBAS</text>
    <circle cx="90" cy="380" r="56" fill="#22C55E"/><rect x="84" y="400" width="12" height="60" fill="#92400E"/><circle cx="720" cy="390" r="44" fill="#22C55E"/><rect x="715" y="410" width="10" height="50" fill="#92400E"/>`, 'Main campus building'),
  classroom: frame('#E0F2FE', '#F8FAFC', `<rect x="140" y="70" width="520" height="210" rx="12" fill="#0F766E" stroke="#92400E" stroke-width="10"/>
    <text x="190" y="150" font-family="Poppins" font-size="34" fill="#ECFEFF">Today: Fractions ½ + ¼</text><path d="M190 200q60-30 120 0t120 0" stroke="#FDE68A" stroke-width="4" fill="none"/>
    ${[160, 330, 500].map((x, i) => `${person(x + 60, 470, ['#38BDF8', '#0284C7', '#22C55E'][i], ['#1E293B', '#78350F', '#0F172A'][i])}<rect x="${x}" y="470" width="120" height="16" rx="5" fill="#B45309"/><rect x="${x + 30}" y="452" width="60" height="18" rx="3" fill="#fff"/>`).join('')}`, 'Bright, airy classrooms'),
  teachers: frame('#F0F9FF', '#E0F2FE', `<rect x="90" y="380" width="620" height="24" rx="12" fill="#BAE6FD"/>
    ${person(230, 380, '#0284C7', '#1E293B', 1.5)}${person(400, 380, '#0F172A', '#451A03', 1.6)}${person(570, 380, '#38BDF8', '#78350F', 1.5)}
    <rect x="500" y="120" width="180" height="110" rx="16" fill="#fff" stroke="#BAE6FD" stroke-width="3"/><text x="590" y="170" text-anchor="middle" font-family="Poppins" font-size="22" fill="#0284C7">Faculty</text><text x="590" y="200" text-anchor="middle" font-family="Inter" font-size="16" fill="#64748b">Experienced &amp; caring</text>`, 'Our dedicated teachers'),
  lab: frame('#ECFEFF', '#E0F2FE', `<rect x="80" y="360" width="640" height="26" rx="8" fill="#475569"/>
    <path d="M210 230h40v60l40 70h-120l40-70Z" fill="#A5F3FC" stroke="#0E7490" stroke-width="5"/><rect x="215" y="300" width="70" height="40" fill="#22D3EE" opacity=".6"/>
    <rect x="360" y="220" width="30" height="140" rx="14" fill="#E0F2FE" stroke="#0E7490" stroke-width="5"/><rect x="363" y="300" width="24" height="58" rx="10" fill="#F472B6"/>
    <circle cx="540" cy="300" r="58" fill="#CFFAFE" stroke="#0E7490" stroke-width="5"/><rect x="528" y="200" width="24" height="50" fill="#CFFAFE" stroke="#0E7490" stroke-width="5"/><circle cx="540" cy="310" r="40" fill="#86EFAC"/>
    ${person(660, 360, '#fff', '#1E293B', 1.1)}`, 'Science lab activity'),
  sports: frame('#BBF7D0', '#ECFCCB', `<rect x="0" y="380" width="800" height="220" fill="#16A34A"/><path d="M0 470h800M0 530h800" stroke="#fff" stroke-width="4" stroke-dasharray="30 18"/>
    ${person(200, 470, '#EF4444', '#1E293B', 1.2)}${person(330, 480, '#0284C7', '#78350F', 1.2)}${person(460, 470, '#F59E0B', '#1E293B', 1.2)}
    <rect x="600" y="210" width="10" height="200" fill="#475569"/><rect x="560" y="210" width="90" height="56" rx="6" fill="#fff"/><text x="605" y="246" text-anchor="middle" font-family="Poppins" font-size="22" fill="#16A34A">FINISH</text>
    <circle cx="140" cy="140" r="46" fill="#FDE68A"/>`, 'Annual sports day'),
  function: frame('#E0E7FF', '#F0F9FF', `<rect x="140" y="300" width="520" height="70" rx="10" fill="#1E3A8A"/><rect x="120" y="90" width="560" height="60" rx="10" fill="#0284C7"/>
    <text x="400" y="130" text-anchor="middle" font-family="Poppins" font-size="28" fill="#fff">Prize Distribution 2026</text>
    ${person(330, 300, '#0F172A', '#451A03', 1.3)}${person(470, 300, '#38BDF8', '#1E293B', 1.2)}<path d="M405 220l12 24 26 4-19 18 5 26-24-13-24 13 5-26-19-18 26-4Z" fill="#FBBF24"/>
    ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle cx="${100 + i * 85}" cy="440" r="22" fill="#FCD9B6"/><rect x="${80 + i * 85}" y="462" width="40" height="50" rx="14" fill="${['#38BDF8', '#0284C7', '#22C55E', '#F59E0B'][i % 4]}"/>`).join('')}`, 'Prize distribution ceremony'),
  library: frame('#FEF3C7', '#FFFBEB', `${[0, 1, 2].map((r) => `<rect x="110" y="${100 + r * 120}" width="580" height="14" fill="#92400E"/>${Array.from({ length: 16 }, (_, i) => `<rect x="${120 + i * 35}" y="${30 + r * 120 + (i % 3) * 8}" width="26" height="${70 - (i % 3) * 8}" rx="3" fill="${['#0284C7', '#38BDF8', '#EF4444', '#22C55E', '#F59E0B', '#8B5CF6'][i % 6]}"/>`).join('')}`).join('')}
    <rect x="250" y="430" width="300" height="20" rx="6" fill="#B45309"/>${person(330, 430, '#0284C7', '#1E293B', 1.1)}${person(470, 430, '#F472B6', '#451A03', 1.1)}`, 'School library'),
  art: frame('#FCE7F3', '#FDF4FF', `<rect x="300" y="110" width="220" height="280" rx="6" fill="#fff" stroke="#92400E" stroke-width="8"/>
    <circle cx="380" cy="200" r="40" fill="#FDE68A"/><path d="M310 380l80-110 60 70 30-40 40 80Z" fill="#22C55E"/><path d="M310 380l70-60 40 60Z" fill="#0284C7" opacity=".7"/>
    <path d="M520 390l-60 120M300 390l60 120" stroke="#92400E" stroke-width="8"/><ellipse cx="170" cy="420" rx="80" ry="50" fill="#F5D0A9"/>
    ${['#EF4444', '#0284C7', '#22C55E', '#F59E0B', '#8B5CF6'].map((c, i) => `<circle cx="${130 + (i % 3) * 32}" cy="${405 + Math.floor(i / 3) * 30}" r="12" fill="${c}"/>`).join('')}${person(650, 470, '#F59E0B', '#1E293B', 1.2)}`, 'Art & craft corner'),
  assembly: frame('#E0F2FE', '#F0F9FF', `<rect x="0" y="420" width="800" height="180" fill="#CBD5E1"/><rect x="370" y="90" width="8" height="330" fill="#475569"/><rect x="378" y="96" width="120" height="76" fill="#16A34A"/><rect x="378" y="96" width="30" height="76" fill="#fff"/><circle cx="455" cy="134" r="18" fill="#fff"/><circle cx="462" cy="130" r="16" fill="#16A34A"/>
    ${Array.from({ length: 4 }, (_, r) => Array.from({ length: 9 }, (_, i) => person(90 + i * 78, 470 + r * 34, r % 2 ? '#0284C7' : '#38BDF8', '#1E293B', 0.55)).join('')).join('')}`, 'Morning assembly'),
};

for (const [name, svg] of Object.entries(scenes)) fs.writeFileSync(path.join(dir, 'gallery', `${name}.svg`), svg);

fs.writeFileSync(path.join(dir, 'logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38BDF8"/><stop offset="1" stop-color="#0284C7"/></linearGradient></defs>
<path d="M24 3 6 9v13c0 11.5 7.6 19.8 18 23 10.4-3.2 18-11.5 18-23V9L24 3Z" fill="url(#s)"/><path d="M13 22.5c4-1.6 7.6-1.2 11 1.2 3.4-2.4 7-2.8 11-1.2v11c-4-1.6-7.6-1.2-11 1.2-3.4-2.4-7-2.8-11-1.2v-11Z" fill="#fff"/><path d="M24 23.7v11.2" stroke="#0284C7" stroke-width="1.4"/><path d="m24 9.5 1.9 3.9 4.3.6-3.1 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3.1-3 4.3-.6L24 9.5Z" fill="#FDE68A"/></svg>`);
console.log('Images written to', dir);
