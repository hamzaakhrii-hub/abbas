// Bulk student import from an Excel (.xlsx) or CSV file.
// Reads the spreadsheet without extra libraries: CSV is parsed directly; .xlsx is a zip of XML files.
import zlib from 'node:zlib';
import { all, currentSession, get, tx, type DB } from '../db.ts';
import { bad } from '../lib/http.ts';
import { createParent, createStudent, linkParent } from './accounts.ts';
import { EMAIL_RE, PHONE_RE, isValidDate } from '../../shared/validation.ts';

// ---------------- reading files ----------------
function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function unzip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw bad('This Excel file could not be read. Save it again as .xlsx or .csv.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (!/^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+\.xml)$/.test(name)) continue;
    const lstart = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(lstart, lstart + csize);
    const out = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: 50 * 1024 * 1024 }) : null;
    if (out) files.set(name, Buffer.from(out));
  }
  return files;
}

const xmlText = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const colIndex = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;

function parseXlsx(buf: Buffer): string[][] {
  const files = unzip(buf);
  const shared = [...(files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, '')));
  // first sheet in workbook order
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = files.get('xl/workbook.xml')?.toString('utf8') ?? '';
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? '';
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
  const target = rid ? new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1] : undefined;
  if (target) sheetPath = 'xl/' + target.replace(/^\/?xl\//, '').replace(/^\//, '');
  const sheet = (files.get(sheetPath) ?? [...files.entries()].find(([k]) => k.startsWith('xl/worksheets/'))?.[1])?.toString('utf8');
  if (!sheet) throw bad('No worksheet found in this Excel file.');
  const rows: string[][] = [];
  for (const m of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], inner = c[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const t = /\bt="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let val = '';
      if (t === 's' && v !== undefined) val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = xmlText(/<is>([\s\S]*?)<\/is>/.exec(inner)?.[1] ?? '');
      else if (v !== undefined) val = xmlText(v);
      row[ref ? colIndex(ref) : row.length] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}

export function readSheet(buf: Buffer): string[][] {
  if (buf.length > 5 * 1024 * 1024) throw bad('File is too large (max 5 MB).');
  const rows = buf.subarray(0, 2).toString('latin1') === 'PK' ? parseXlsx(buf) : parseCsv(buf.toString('utf8'));
  return rows.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some(Boolean));
}

// ---------------- understanding columns ----------------
const FIELDS: [keyof RowIn, RegExp][] = [
  ['full_name', /^(student('?s)?\s*)?(full\s*)?name$|^student$|^naam$/],
  ['class', /^class(\s*name)?$|^grade$|^jamat|^jamaat/],
  ['roll_no', /^roll(\s*(no|number|#))?\.?$/],
  ['date_of_birth', /^(date\s*of\s*birth|dob|d\.o\.b\.?|birth\s*date)$/],
  ['gender', /^(gender|sex|boy\s*\/\s*girl)$/],
  ['guardian_name', /^(father|guardian|parent)('?s)?(\s*\/\s*guardian)?(\s*name)?$/],
  ['guardian_phone', /^(guardian|father|parent)?('?s)?\s*(phone|mobile|contact|cell|whatsapp)(\s*(no|number))?\.?$/],
  ['guardian_email', /^(guardian|father|parent)('?s)?\s*e-?mail$|^e-?mail$/],
  ['address', /^(home\s*)?address$/],
  ['relationship', /^relation(ship)?$/],
];
interface RowIn { full_name: string; class: string; roll_no: string; date_of_birth: string; gender: string; guardian_name: string; guardian_phone: string; guardian_email: string; address: string; relationship: string }

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
function gradeOf(v: string): number | null {
  const s = v.toLowerCase().replace(/class|grade|jamat|jamaat|th|st|nd|rd/g, '').replace(/[^a-z0-9]/g, '');
  if (/^\d{1,2}$/.test(s)) return Number(s);
  return ROMAN[s] ?? null;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function dateOf(v: string): string | null {
  const s = v.trim();
  let y: number, m: number, d: number;
  let r: RegExpExecArray | null;
  if ((r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s))) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s))) { [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])]; if (y < 100) y += y > 30 ? 1900 : 2000; }
  else if ((r = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s-,]+(\d{4})$/i.exec(s)) && MONTHS.includes(r[2].toLowerCase())) [d, m, y] = [Number(r[1]), MONTHS.indexOf(r[2].toLowerCase()) + 1, Number(r[3])];
  else if (/^\d{4,5}(\.\d+)?$/.test(s)) { const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000); return dt.toISOString().slice(0, 10); }
  else return null;
  const out = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidDate(out) ? out : null;
}
function genderOf(v: string): string | null {
  const s = v.toLowerCase().trim();
  if (/^(m|male|boy|b|larka|ladka)$/.test(s)) return 'male';
  if (/^(f|female|girl|g|larki|ladki)$/.test(s)) return 'female';
  return null;
}
function phoneOf(v: string): string {
  let s = v.replace(/[^\d+]/g, '');
  if (/^3\d{9}$/.test(s)) s = '0' + s; // Excel drops the leading zero
  if (/^923\d{9}$/.test(s)) s = '0' + s.slice(2);
  if (/^\+923\d{9}$/.test(s)) s = '0' + s.slice(3);
  return /^03\d{9}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4)}` : v.trim();
}

export interface PreviewRow { line: number; data: Record<string, any>; errors: string[] }

export function previewImport(db: DB, rows: string[][]): { columns: Record<string, string>; rows: PreviewRow[]; unknown: string[] } {
  if (rows.length < 2) throw bad('The file has no student rows. Keep the heading row and add one student per row.');
  const header = rows[0].map((h) => h.toLowerCase().replace(/[*:]/g, '').replace(/\s+/g, ' ').trim());
  const idx: Partial<Record<keyof RowIn, number>> = {};
  const columns: Record<string, string> = {};
  header.forEach((h, i) => {
    const f = FIELDS.find(([k, re]) => idx[k] === undefined && re.test(h));
    if (f) { idx[f[0]] = i; columns[f[0]] = rows[0][i]; }
  });
  const unknown = rows[0].filter((_, i) => !Object.values(idx).includes(i) && rows[0][i]);
  for (const need of ['full_name', 'class', 'guardian_name', 'guardian_phone'] as const) {
    if (idx[need] === undefined) throw bad(`Could not find the "${({ full_name: 'Student Name', class: 'Class', guardian_name: 'Father/Guardian Name', guardian_phone: 'Guardian Phone' })[need]}" column. Use the template's headings.`);
  }
  if (rows.length > 1001) throw bad('Please import at most 1000 students at a time.');
  const classes = new Map(all<{ id: number; grade: number }>(db, 'SELECT id, grade FROM classes WHERE is_active = 1').map((c) => [c.grade, c.id]));
  const session = currentSession(db);
  const usedRolls = new Set(all<{ k: string }>(db, `SELECT class_id || ':' || roll_no k FROM student_profiles WHERE session_id = ?`, session.id).map((r) => r.k));
  const seenRolls = new Set<string>();
  const out: PreviewRow[] = [];
  rows.slice(1).forEach((r, n) => {
    const g = (k: keyof RowIn) => (idx[k] !== undefined ? r[idx[k]!] ?? '' : '');
    const errors: string[] = [];
    const full_name = g('full_name').replace(/\s+/g, ' ');
    if (full_name.length < 2) errors.push('Student name missing');
    const grade = gradeOf(g('class'));
    const class_id = grade ? classes.get(grade) : undefined;
    if (!class_id) errors.push(`Unknown class "${g('class')}"`);
    const rollRaw = g('roll_no');
    const roll_no = rollRaw ? Number(rollRaw) : undefined;
    if (rollRaw && !(Number.isInteger(roll_no) && roll_no! > 0)) errors.push('Roll no. must be a number');
    if (class_id && roll_no) {
      const k = `${class_id}:${roll_no}`;
      if (usedRolls.has(k)) errors.push(`Roll ${roll_no} already used in Class ${grade}`);
      else if (seenRolls.has(k)) errors.push(`Roll ${roll_no} repeated in this file`);
      seenRolls.add(k);
    }
    const dobRaw = g('date_of_birth');
    const date_of_birth = dobRaw ? dateOf(dobRaw) : null;
    if (!date_of_birth) errors.push(dobRaw ? `Date of birth "${dobRaw}" not understood (use DD/MM/YYYY)` : 'Date of birth missing');
    const gender = genderOf(g('gender'));
    if (!gender) errors.push('Gender must be Male or Female');
    const guardian_name = g('guardian_name');
    if (guardian_name.length < 2) errors.push('Father/guardian name missing');
    const guardian_phone = phoneOf(g('guardian_phone'));
    if (!PHONE_RE.test(guardian_phone)) errors.push('Guardian phone not valid');
    const guardian_email = g('guardian_email').toLowerCase();
    if (guardian_email && !EMAIL_RE.test(guardian_email)) errors.push('Email not valid');
    const rel = g('relationship').toLowerCase();
    out.push({
      line: n + 2, errors,
      data: { full_name, class_id, class_name: grade ? `Class ${grade}` : g('class'), roll_no, date_of_birth, gender, guardian_name, guardian_phone, guardian_email, address: g('address'),
        relationship: ['father', 'mother', 'guardian'].includes(rel) ? rel : 'father' },
    });
  });
  return { columns, rows: out, unknown };
}

/** Creates the valid rows. Brothers and sisters with the same guardian phone share one parent login. */
export function runImport(db: DB, rows: PreviewRow[], opts: { createParents: boolean }) {
  const ok = rows.filter((r) => !r.errors.length);
  const created: { line: number; name: string; class_name: string; roll_no: number; admission_no: string; username: string; password: string }[] = [];
  const parents: { name: string; phone: string; username: string; password: string; children: string[] }[] = [];
  const parentByPhone = new Map<string, { id: number; entry?: (typeof parents)[number] }>();
  tx(db, () => {
    for (const r of ok) {
      const d = r.data;
      const st = createStudent(db, { full_name: d.full_name, username: '', email: '', phone: '', class_id: d.class_id, roll_no: d.roll_no, date_of_birth: d.date_of_birth, gender: d.gender,
        guardian_name: d.guardian_name, guardian_phone: d.guardian_phone, address: d.address } as any);
      created.push({ line: r.line, name: d.full_name, class_name: d.class_name, roll_no: st.roll_no, admission_no: st.admission_no, username: st.username, password: st.password });
      if (!opts.createParents) continue;
      const key = d.guardian_phone.replace(/\D/g, '');
      let p = parentByPhone.get(key);
      if (!p) {
        const existing = get<{ id: number }>(db, `SELECT pp.id FROM parent_profiles pp JOIN users u ON u.id = pp.user_id WHERE replace(replace(replace(u.phone, '-', ''), ' ', ''), '+92', '0') = ?`, key);
        if (existing) p = { id: existing.id };
        else {
          const np = createParent(db, { full_name: d.guardian_name, phone: d.guardian_phone, email: d.guardian_email, address: d.address });
          const entry = { name: d.guardian_name, phone: d.guardian_phone, username: np.username, password: np.password, children: [] as string[] };
          parents.push(entry);
          p = { id: np.parent_id, entry };
        }
        parentByPhone.set(key, p);
      }
      linkParent(db, p.id, st.student_id, d.relationship);
      p.entry?.children.push(d.full_name);
    }
  });
  return { created, parents, skipped: rows.length - ok.length };
}

export const TEMPLATE_CSV = [
  'Student Name,Class,Roll No,Date of Birth,Gender,Father/Guardian Name,Guardian Phone,Guardian Email,Address,Relationship',
  'Ali Raza,5,1,14/03/2016,Male,Raza Ahmed,0300-1234567,,House 12 Street 4,Father',
  'Fatima Raza,3,,02/09/2018,Female,Raza Ahmed,0300-1234567,,House 12 Street 4,Father',
].join('\r\n') + '\r\n';
