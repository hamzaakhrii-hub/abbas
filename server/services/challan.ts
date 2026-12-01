// Fee challans: fee heads, challan numbers, bank details and the data needed to print a 3-copy challan.
import { all, get, getSetting, run, today, tx, type DB } from '../db.ts';
import { bad, notFound } from '../lib/http.ts';
import { round2 } from '../lib/util.ts';
import { refreshFeeStatus } from './fees.ts';
import { str } from '../../shared/validation.ts';

export interface FeeItem { label: string; amount: number }

export interface ChallanSettings {
  bank_name: string;
  account_title: string;
  account_no: string;
  branch: string;
  late_fee: number;          // fixed amount added when paid after the due date
  validity_days: number;     // challan valid this many days after the due date
  instructions: string;
}

export const DEFAULT_CHALLAN: ChallanSettings = {
  bank_name: '',
  account_title: 'Abbas Public School',
  account_no: '0000300116347905',
  branch: '',
  late_fee: 200,
  validity_days: 10,
  instructions: 'Fee is payable at the school office or any branch of the bank above. Please bring all three copies. Fee once paid is not refundable.',
};

export function challanSettings(db: DB): ChallanSettings {
  const saved = getSetting<Partial<ChallanSettings>>(db, 'challan', {});
  // Old "[placeholder]" values or blanks fall back to the school's real account details.
  const pick = (k: 'account_title' | 'account_no') => (saved[k] && !String(saved[k]).startsWith('[') ? String(saved[k]) : DEFAULT_CHALLAN[k]);
  const clean = (v: unknown) => (v && !String(v).startsWith('[') ? String(v) : '');
  return { ...DEFAULT_CHALLAN, ...saved, bank_name: clean(saved.bank_name), branch: clean(saved.branch), account_title: pick('account_title'), account_no: pick('account_no') };
}

/** Validates fee heads from the admin form. Returns cleaned items and their total. */
export function validateItems(raw: unknown, fallbackLabel: string, fallbackAmount?: number): { items: FeeItem[]; total: number } {
  let items: FeeItem[] = (Array.isArray(raw) ? raw : [])
    .map((x: any) => ({ label: str(x?.label).slice(0, 40), amount: round2(Number(x?.amount)) }))
    .filter((x) => x.label || x.amount);
  if (!items.length && fallbackAmount && fallbackAmount > 0) items = [{ label: fallbackLabel || 'Tuition Fee', amount: round2(fallbackAmount) }];
  if (!items.length) throw bad('Add at least one fee head with an amount.', { items: 'Required.' });
  if (items.length > 12) throw bad('A challan can have at most 12 fee heads.');
  for (const it of items) {
    if (it.label.length < 2) throw bad('Every fee head needs a name.', { items: 'Name each fee head.' });
    if (!(it.amount > 0 && it.amount < 10_000_000)) throw bad(`Enter a valid amount for "${it.label}".`, { items: 'Invalid amount.' });
  }
  return { items, total: round2(items.reduce((a, x) => a + x.amount, 0)) };
}

export function parseItems(json: string | null | undefined, title: string, amount: number): FeeItem[] {
  try {
    const v = JSON.parse(json || '[]');
    if (Array.isArray(v) && v.length) return v;
  } catch { /* fall through */ }
  return [{ label: title, amount }];
}

export const challanNo = (fee: { id: number; period: string }) => `APS-${fee.period.replace('-', '')}-${String(fee.id).padStart(5, '0')}`;

/** Creates one fee record (one challan) for a single student. */
export function createFee(db: DB, args: { studentId: number; sessionId: number; title: string; period: string; dueDate: string; items: FeeItem[]; total: number }) {
  if (!get(db, 'SELECT 1 FROM student_profiles WHERE id = ?', args.studentId)) throw notFound('Student not found.');
  if (get(db, 'SELECT 1 FROM fee_records WHERE student_id = ? AND title = ? AND period = ?', args.studentId, args.title, args.period))
    throw bad(`A fee called "${args.title}" for ${args.period} already exists for this student.`);
  return tx(db, () => {
    const id = run(db, `INSERT INTO fee_records(student_id, session_id, title, period, amount, items, due_date, status) VALUES (?,?,?,?,?,?,?, 'unpaid')`,
      args.studentId, args.sessionId, args.title, args.period, args.total, JSON.stringify(args.items), args.dueDate).id;
    refreshFeeStatus(db, id);
    return { id, challan_no: challanNo({ id, period: args.period }) };
  });
}

// ---------- amount in words (Pakistani style: thousand, lakh, crore) ----------
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function twoDigits(n: number): string { return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`; }
function threeDigits(n: number): string { const h = Math.floor(n / 100), r = n % 100; return [h ? `${ONES[h]} Hundred` : '', r ? twoDigits(r) : ''].filter(Boolean).join(' '); }
export function amountInWords(amount: number): string {
  let n = Math.round(amount);
  if (n === 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000); n %= 10_000_000;
  const lakh = Math.floor(n / 100_000); n %= 100_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return `Rupees ${parts.join(' ')} Only`;
}

function addDays(d: string, n: number) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

/** Everything needed to print a challan for one fee record. Caller must check access first. */
export function challanData(db: DB, feeId: number) {
  const f = get<any>(db, `SELECT f.*, sp.id student_id, sp.roll_no, sp.admission_no, sp.guardian_name, sp.guardian_phone, u.full_name, c.name class_name, a.name session_name
      FROM fee_records f JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id
      JOIN classes c ON c.id = sp.class_id JOIN academic_sessions a ON a.id = f.session_id WHERE f.id = ?`, feeId);
  if (!f) throw notFound('Fee record not found.');
  const cs = challanSettings(db);
  const info = getSetting<any>(db, 'school_info', {});
  const items = parseItems(f.items, f.title, f.amount);
  const payable = round2(f.amount - f.discount - f.amount_paid);
  const late = f.status === 'paid' ? 0 : cs.late_fee;
  return {
    challan_no: challanNo(f),
    issue_date: today(db),
    due_date: f.due_date,
    valid_until: addDays(f.due_date, cs.validity_days),
    status: f.status,
    title: f.title,
    period: f.period,
    session: f.session_name,
    student: { id: f.student_id, name: f.full_name, father: f.guardian_name, class_name: f.class_name, roll_no: f.roll_no, admission_no: f.admission_no, phone: f.guardian_phone },
    items,
    total: f.amount,
    discount: f.discount,
    paid: f.amount_paid,
    payable,
    late_fee: late,
    payable_after_due: round2(payable + (payable > 0 ? late : 0)),
    amount_in_words: amountInWords(payable),
    bank: { name: cs.bank_name, account_title: cs.account_title, account_no: cs.account_no, branch: cs.branch },
    instructions: cs.instructions,
    school: { phone: info.phone ?? '', email: info.email ?? '', address: info.address ?? '' },
  };
}

export function challanIdsFor(db: DB, args: { sessionId: number; classId: number | null; period: string | null; unpaidOnly: boolean }) {
  return all<{ id: number }>(db, `SELECT f.id FROM fee_records f JOIN student_profiles sp ON sp.id = f.student_id JOIN users u ON u.id = sp.user_id JOIN classes c ON c.id = sp.class_id
      WHERE f.session_id = ? AND u.is_active = 1 AND (? IS NULL OR sp.class_id = ?) AND (? IS NULL OR f.period = ?) AND (? = 0 OR f.status != 'paid')
      ORDER BY c.grade, sp.roll_no, f.due_date LIMIT 400`, args.sessionId, args.classId, args.classId, args.period, args.period, args.unpaidOnly ? 1 : 0).map((r) => r.id);
}
