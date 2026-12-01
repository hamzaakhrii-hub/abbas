import crypto from 'node:crypto';
import { all, get, run, today, tx, type DB } from '../db.ts';
import { bad, notFound } from '../lib/http.ts';
import { round2 } from '../lib/util.ts';

export function feeStatus(r: { amount: number; discount: number; amount_paid: number; due_date: string }, onDate: string): 'paid' | 'partial' | 'unpaid' | 'overdue' {
  const net = round2(r.amount - r.discount);
  if (r.amount_paid >= net - 0.001) return 'paid';
  if (r.due_date < onDate) return 'overdue';
  return r.amount_paid > 0 ? 'partial' : 'unpaid';
}

export function refreshFeeStatus(db: DB, feeId: number): string {
  const r = get<any>(db, 'SELECT amount, discount, amount_paid, due_date, status FROM fee_records WHERE id = ?', feeId);
  if (!r) throw notFound('Fee record not found.');
  const s = feeStatus(r, today(db));
  if (s !== r.status) run(db, 'UPDATE fee_records SET status = ? WHERE id = ?', s, feeId);
  return s;
}

/** Updates statuses for every fee record (e.g. unpaid → overdue after the due date). Returns how many changed. */
export function refreshAllFeeStatuses(db: DB): number {
  const t = today(db);
  let changed = 0;
  for (const r of all<any>(db, `SELECT id, amount, discount, amount_paid, due_date, status FROM fee_records WHERE status != 'paid'`)) {
    const s = feeStatus(r, t);
    if (s !== r.status) { run(db, 'UPDATE fee_records SET status = ? WHERE id = ?', s, r.id); changed++; }
  }
  return changed;
}

export function recordPayment(db: DB, args: { feeId: number; amount: number; paidOn: string; method: string; notes: string; recordedBy: number }) {
  return tx(db, () => {
    const f = get<any>(db, 'SELECT id, amount, discount, amount_paid FROM fee_records WHERE id = ?', args.feeId);
    if (!f) throw notFound('Fee record not found.');
    const balance = round2(f.amount - f.discount - f.amount_paid);
    if (balance <= 0) throw bad('This fee has already been paid in full.');
    if (!(args.amount > 0)) throw bad('Payment amount must be greater than zero.');
    if (args.amount > balance + 0.001) throw bad(`Payment exceeds the outstanding balance of ${balance}.`);
    const receipt = `RCP-${args.paidOn.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const p = run(db, 'INSERT INTO fee_payments(fee_record_id, amount, paid_on, method, receipt_no, notes, recorded_by) VALUES (?,?,?,?,?,?,?)',
      args.feeId, round2(args.amount), args.paidOn, args.method, receipt, args.notes.slice(0, 200), args.recordedBy);
    run(db, 'UPDATE fee_records SET amount_paid = amount_paid + ? WHERE id = ?', round2(args.amount), args.feeId);
    const status = refreshFeeStatus(db, args.feeId);
    return { payment_id: p.id, receipt_no: receipt, status, balance: round2(balance - args.amount) };
  });
}

/** Creates one fee record per active student in the chosen class(es). Existing (student, title, period) rows are skipped. */
export function generateFees(db: DB, args: { sessionId: number; classId: number | null; title: string; period: string; amount: number; dueDate: string; items?: { label: string; amount: number }[] }) {
  const students = all<{ id: number }>(db, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id
                                            WHERE sp.session_id = ? AND u.is_active = 1 AND (? IS NULL OR sp.class_id = ?)`, args.sessionId, args.classId, args.classId);
  return tx(db, () => {
    let created = 0;
    for (const s of students) {
      const r = run(db, `INSERT OR IGNORE INTO fee_records(student_id, session_id, title, period, amount, items, due_date, status) VALUES (?,?,?,?,?,?,?, 'unpaid')`,
        s.id, args.sessionId, args.title, args.period, args.amount, JSON.stringify(args.items ?? [{ label: args.title, amount: args.amount }]), args.dueDate);
      if (r.changes) { created++; refreshFeeStatus(db, r.id); }
    }
    return { created, skipped: students.length - created };
  });
}
