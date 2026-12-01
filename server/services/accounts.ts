import crypto from 'node:crypto';
import { all, currentSession, get, run, tx, type DB } from '../db.ts';
import { hashPassword, tempPassword } from '../lib/auth.ts';
import { adminIds, notify } from '../lib/util.ts';
import { bad, HttpError, notFound } from '../lib/http.ts';
import { EMAIL_RE, PHONE_RE, USERNAME_RE, isValidDate, str, type Errors } from '../../shared/validation.ts';

export function uniqueUsername(db: DB, base: string): string {
  const clean = base.toLowerCase().normalize('NFKD').replace(/[^a-z0-9.]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 30) || 'user';
  let name = clean;
  for (let i = 2; get(db, 'SELECT 1 FROM users WHERE username = ?', name); i++) name = `${clean}${i}`;
  return name;
}

export function nextRollNo(db: DB, classId: number, sessionId: number): number {
  return (get<{ m: number }>(db, 'SELECT COALESCE(MAX(roll_no), 0) m FROM student_profiles WHERE class_id = ? AND session_id = ?', classId, sessionId)!.m) + 1;
}

export function nextAdmissionNo(db: DB): string {
  const year = new Date().getFullYear();
  const n = get<{ c: number }>(db, 'SELECT COUNT(*) c FROM student_profiles')!.c + 1;
  let no = `APS-${year}-${String(n).padStart(4, '0')}`;
  while (get(db, 'SELECT 1 FROM student_profiles WHERE admission_no = ?', no)) no = `APS-${year}-${crypto.randomInt(1000, 9999)}`;
  return no;
}

function createUser(db: DB, u: { role: string; username: string; full_name: string; email?: string | null; phone?: string | null; password: string }): number {
  if (!USERNAME_RE.test(u.username)) throw bad('Usernames may use 3–40 letters, digits, dots, dashes or underscores.');
  if (get(db, 'SELECT 1 FROM users WHERE username = ?', u.username)) throw new HttpError(409, `The username "${u.username}" is already taken.`);
  if (u.email && get(db, 'SELECT 1 FROM users WHERE email = ?', u.email)) throw new HttpError(409, 'That email address is already used by another account.');
  return run(db, 'INSERT INTO users(role, username, email, password_hash, full_name, phone) VALUES (?,?,?,?,?,?)',
    u.role, u.username, u.email || null, hashPassword(u.password), u.full_name, u.phone || null).id;
}

export interface StudentInput {
  full_name: string; username?: string; email?: string; phone?: string;
  class_id: number; roll_no?: number; date_of_birth: string; gender: string;
  guardian_name: string; guardian_phone: string; address: string; admission_id?: number | null;
}

export function validateStudent(raw: any, partial = false): { data: StudentInput; errors: Errors } {
  const d: StudentInput = {
    full_name: str(raw.full_name), username: str(raw.username), email: str(raw.email).toLowerCase(), phone: str(raw.phone),
    class_id: Number(raw.class_id), roll_no: raw.roll_no ? Number(raw.roll_no) : undefined,
    date_of_birth: str(raw.date_of_birth), gender: str(raw.gender), guardian_name: str(raw.guardian_name),
    guardian_phone: str(raw.guardian_phone), address: str(raw.address),
  };
  const e: Errors = {};
  if (d.full_name.length < 2 || d.full_name.length > 80) e.full_name = 'Enter the full name.';
  if (!partial && d.username && !USERNAME_RE.test(d.username)) e.username = 'Invalid username.';
  if (d.email && !EMAIL_RE.test(d.email)) e.email = 'Invalid email.';
  if (!Number.isInteger(d.class_id) || d.class_id <= 0) e.class_id = 'Select a class.';
  if (d.roll_no !== undefined && (!Number.isInteger(d.roll_no) || d.roll_no <= 0)) e.roll_no = 'Roll number must be a positive number.';
  if (!isValidDate(d.date_of_birth)) e.date_of_birth = 'Enter a valid date.';
  if (!['male', 'female', 'other'].includes(d.gender)) e.gender = 'Select a gender.';
  if (d.guardian_name.length < 2) e.guardian_name = 'Enter the guardian name.';
  if (!PHONE_RE.test(d.guardian_phone)) e.guardian_phone = 'Enter a valid phone number.';
  return { data: d, errors: e };
}

export function createStudent(db: DB, d: StudentInput): { student_id: number; user_id: number; username: string; password: string; roll_no: number; admission_no: string } {
  const session = currentSession(db);
  if (!get(db, 'SELECT 1 FROM classes WHERE id = ?', d.class_id)) throw bad('Class not found.');
  return tx(db, () => {
    const roll = d.roll_no ?? nextRollNo(db, d.class_id, session.id);
    if (get(db, 'SELECT 1 FROM student_profiles WHERE class_id = ? AND session_id = ? AND roll_no = ?', d.class_id, session.id, roll))
      throw new HttpError(409, `Roll number ${roll} is already used in this class.`);
    const username = d.username || uniqueUsername(db, d.full_name);
    const password = tempPassword();
    const userId = createUser(db, { role: 'student', username, full_name: d.full_name, email: d.email, phone: d.phone, password });
    const admissionNo = nextAdmissionNo(db);
    const sid = run(db, `INSERT INTO student_profiles(user_id, admission_no, class_id, session_id, roll_no, date_of_birth, gender, guardian_name, guardian_phone, address, admission_id)
                         VALUES (?,?,?,?,?,?,?,?,?,?,?)`, userId, admissionNo, d.class_id, session.id, roll, d.date_of_birth, d.gender,
      d.guardian_name, d.guardian_phone, d.address, d.admission_id ?? null).id;
    return { student_id: sid, user_id: userId, username, password, roll_no: roll, admission_no: admissionNo };
  });
}

export function createTeacher(db: DB, raw: any) {
  const d = { full_name: str(raw.full_name), username: str(raw.username), email: str(raw.email).toLowerCase(), phone: str(raw.phone),
    qualification: str(raw.qualification), specialization: str(raw.specialization), joining_date: str(raw.joining_date) };
  const e: Errors = {};
  if (d.full_name.length < 2) e.full_name = 'Enter the full name.';
  if (d.email && !EMAIL_RE.test(d.email)) e.email = 'Invalid email.';
  if (d.phone && !PHONE_RE.test(d.phone)) e.phone = 'Invalid phone.';
  if (d.joining_date && !isValidDate(d.joining_date)) e.joining_date = 'Invalid date.';
  if (Object.keys(e).length) throw bad('Please correct the highlighted fields.', e);
  return tx(db, () => {
    const username = d.username || uniqueUsername(db, d.full_name.replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, ''));
    const password = tempPassword();
    const userId = createUser(db, { role: 'teacher', username, full_name: d.full_name, email: d.email, phone: d.phone, password });
    const n = get<{ c: number }>(db, 'SELECT COUNT(*) c FROM teacher_profiles')!.c + 1;
    let emp = `T-${String(n).padStart(3, '0')}`;
    while (get(db, 'SELECT 1 FROM teacher_profiles WHERE employee_no = ?', emp)) emp = `T-${crypto.randomInt(100, 999)}`;
    const tid = run(db, 'INSERT INTO teacher_profiles(user_id, employee_no, qualification, specialization, joining_date) VALUES (?,?,?,?,?)',
      userId, emp, d.qualification, d.specialization, d.joining_date || null).id;
    return { teacher_id: tid, user_id: userId, username, password, employee_no: emp };
  });
}

export function createParent(db: DB, raw: any) {
  const d = { full_name: str(raw.full_name), username: str(raw.username), email: str(raw.email).toLowerCase(), phone: str(raw.phone),
    occupation: str(raw.occupation), address: str(raw.address) };
  const e: Errors = {};
  if (d.full_name.length < 2) e.full_name = 'Enter the full name.';
  if (d.email && !EMAIL_RE.test(d.email)) e.email = 'Invalid email.';
  if (d.phone && !PHONE_RE.test(d.phone)) e.phone = 'Invalid phone.';
  if (Object.keys(e).length) throw bad('Please correct the highlighted fields.', e);
  const links: { student_id: number; relationship: string }[] = Array.isArray(raw.links) ? raw.links : [];
  return tx(db, () => {
    const username = d.username || uniqueUsername(db, d.full_name);
    const password = tempPassword();
    const userId = createUser(db, { role: 'parent', username, full_name: d.full_name, email: d.email, phone: d.phone, password });
    const pid = run(db, 'INSERT INTO parent_profiles(user_id, occupation, address) VALUES (?,?,?)', userId, d.occupation, d.address).id;
    for (const l of links) linkParent(db, pid, Number(l.student_id), l.relationship);
    return { parent_id: pid, user_id: userId, username, password };
  });
}

export function linkParent(db: DB, parentId: number, studentId: number, relationship = 'guardian'): number {
  if (!get(db, 'SELECT 1 FROM student_profiles WHERE id = ?', studentId)) throw bad(`Student ${studentId} not found.`);
  if (!['father', 'mother', 'guardian'].includes(relationship)) relationship = 'guardian';
  const r = run(db, 'INSERT OR IGNORE INTO parent_student_links(parent_id, student_id, relationship) VALUES (?,?,?)', parentId, studentId, relationship);
  return r.changes;
}

// ---------------- admissions ----------------
export function newReference(db: DB): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let s = '';
    for (let i = 0; i < 6; i++) s += alphabet[crypto.randomInt(alphabet.length)];
    const ref = `APS-${new Date().getFullYear()}-${s}`;
    if (!get(db, 'SELECT 1 FROM admissions WHERE reference_no = ?', ref)) return ref;
  }
}

export function notifyNewAdmission(db: DB, admissionId: number, ref: string, studentName: string, grade: number): void {
  notify(db, adminIds(db), { type: 'admission', title: 'New admission application', body: `${studentName} applied for Class ${grade} (${ref}).`, link: `/admin/admissions?open=${admissionId}`, dedupeKey: `adm-new:${admissionId}` });
}

/** Enrols an approved application: creates the student account (and optionally a parent account). Never automatic. */
export function enrollAdmission(db: DB, admissionId: number, opts: { createParent: boolean; rollNo?: number }) {
  const a = get<any>(db, 'SELECT * FROM admissions WHERE id = ?', admissionId);
  if (!a) throw notFound('Application not found.');
  if (a.status !== 'approved') throw bad('Only approved applications can be enrolled.');
  const cls = get<{ id: number }>(db, 'SELECT id FROM classes WHERE grade = ?', a.class_grade);
  if (!cls) throw bad('Class not found.');
  return tx(db, () => {
    const st = createStudent(db, { full_name: a.student_name, email: '', phone: '', class_id: cls.id, roll_no: opts.rollNo, date_of_birth: a.date_of_birth,
      gender: a.gender, guardian_name: a.guardian_name, guardian_phone: a.guardian_phone, address: a.address, admission_id: a.id });
    let parent = null as null | { username: string; password: string };
    if (opts.createParent) {
      const existing = a.email ? get<any>(db, `SELECT pp.id, u.username FROM users u JOIN parent_profiles pp ON pp.user_id = u.id WHERE u.email = ?`, a.email) : undefined;
      if (existing) { linkParent(db, existing.id, st.student_id); parent = { username: existing.username, password: '(existing account — unchanged)' }; }
      else {
        const p = createParent(db, { full_name: a.guardian_name, email: a.email, phone: a.guardian_phone, address: a.address, links: [{ student_id: st.student_id, relationship: 'guardian' }] });
        parent = { username: p.username, password: p.password };
      }
    }
    run(db, `UPDATE admissions SET status = 'enrolled' WHERE id = ?`, admissionId);
    return { student: st, parent };
  });
}

export function deactivateUser(db: DB, userId: number, active: boolean): void {
  const r = run(db, `UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ? AND role != 'admin'`, active ? 1 : 0, userId);
  if (!r.changes) throw notFound('Account not found.');
  if (!active) run(db, 'DELETE FROM auth_sessions WHERE user_id = ?', userId);
}

export function resetPassword(db: DB, userId: number): string {
  const pw = tempPassword();
  const r = run(db, `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, hashPassword(pw), userId);
  if (!r.changes) throw notFound('Account not found.');
  run(db, 'DELETE FROM auth_sessions WHERE user_id = ?', userId);
  return pw;
}

export const listAdmins = (db: DB) => all(db, `SELECT id, username, full_name FROM users WHERE role='admin'`);
