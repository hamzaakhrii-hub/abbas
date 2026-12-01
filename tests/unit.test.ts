import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeFor, DEFAULT_GRADING } from '../shared/school.ts';
import { validateAdmission, validateContact, passwordProblem, isValidDate } from '../shared/validation.ts';
import { computeRanks } from '../server/services/results.ts';
import { attendancePercentage } from '../server/services/attendance.ts';
import { feeStatus } from '../server/services/fees.ts';
import { overlaps } from '../server/services/timetable.ts';
import { toCsv, isoWeek, addDays } from '../server/lib/util.ts';
import { hashPassword, verifyPassword } from '../server/lib/auth.ts';
import { upcoming } from '../server/routes/common.ts';

test('grading: boundaries map to the configured grades', () => {
  assert.equal(gradeFor(100).grade, 'A+');
  assert.equal(gradeFor(90).grade, 'A+');
  assert.equal(gradeFor(89.99).grade, 'A');
  assert.equal(gradeFor(40).grade, 'E');
  assert.equal(gradeFor(39.9).grade, 'F');
  assert.equal(gradeFor(0).grade, 'F');
  const custom = [{ min: 0, grade: 'Fail', remark: '' }, { min: 50, grade: 'Pass', remark: '' }];
  assert.equal(gradeFor(55, custom).grade, 'Pass');
  assert.equal(DEFAULT_GRADING.length, 7);
});

test('ranking: ties share a position, next rank skips', () => {
  const r = computeRanks([
    { student_id: 1, obtained: 90, max: 100 }, { student_id: 2, obtained: 180, max: 200 },
    { student_id: 3, obtained: 70, max: 100 }, { student_id: 4, obtained: 95, max: 100 },
  ]);
  assert.deepEqual([r.get(4), r.get(1), r.get(2), r.get(3)], [1, 2, 2, 4]);
});

test('attendance %: late counts as attended, leave excluded', () => {
  assert.equal(attendancePercentage({ present: 8, late: 1, absent: 1 }), 90);
  assert.equal(attendancePercentage({ present: 0, late: 0, absent: 0 }), 100);
  assert.equal(attendancePercentage({ present: 2, late: 0, absent: 1 }), 66.67);
});

test('fee status: paid / partial / unpaid / overdue', () => {
  const base = { amount: 1000, discount: 0, amount_paid: 0, due_date: '2026-12-10' };
  assert.equal(feeStatus(base, '2026-12-01'), 'unpaid');
  assert.equal(feeStatus({ ...base, amount_paid: 400 }, '2026-12-01'), 'partial');
  assert.equal(feeStatus({ ...base, amount_paid: 400 }, '2026-12-11'), 'overdue');
  assert.equal(feeStatus({ ...base, amount_paid: 800, discount: 200 }, '2026-12-11'), 'paid');
});

test('timetable overlap detection', () => {
  assert.equal(overlaps({ start_time: '08:00', end_time: '08:40' }, { start_time: '08:30', end_time: '09:00' }), true);
  assert.equal(overlaps({ start_time: '08:00', end_time: '08:40' }, { start_time: '08:40', end_time: '09:20' }), false);
  assert.equal(overlaps({ start_time: '09:00', end_time: '10:00' }, { start_time: '09:15', end_time: '09:30' }), true);
});

test('upcoming classes ordering wraps to next week', () => {
  // Tuesday 2026-12-01 13:00 in Karachi = 08:00 UTC
  const now = new Date('2026-12-01T08:00:00Z');
  const slots = [
    { id: 1, day_of_week: 2, start_time: '08:00', end_time: '08:40' }, // earlier today → next week
    { id: 2, day_of_week: 3, start_time: '08:00', end_time: '08:40' },
    { id: 3, day_of_week: 2, start_time: '13:30', end_time: '14:10' }, // later today
    { id: 4, day_of_week: 1, start_time: '08:00', end_time: '08:40' },
  ];
  assert.deepEqual(upcoming(slots, now).map((s) => s.id), [3, 2, 4, 1]);
});

test('admission validation catches bad input and accepts good input', () => {
  const ok = validateAdmission({ student_name: 'Ali Khan', guardian_name: 'Imran Khan', date_of_birth: '2016-05-01', gender: 'male', class_grade: 4, guardian_phone: '0300-1234567', address: 'House 1, Street 2, Town' });
  assert.deepEqual(ok.errors, {});
  const bad = validateAdmission({ student_name: '<script>', guardian_name: '', date_of_birth: '2016-02-30', gender: 'x', class_grade: 11, guardian_phone: 'abc', email: 'nope', address: 'x' });
  for (const k of ['student_name', 'guardian_name', 'date_of_birth', 'gender', 'class_grade', 'guardian_phone', 'email', 'address']) assert.ok(bad.errors[k], `expected error for ${k}`);
  assert.equal(isValidDate('2025-02-29'), false);
  assert.equal(isValidDate('2024-02-29'), true);
});

test('contact validation requires a way to reply', () => {
  assert.ok(validateContact({ name: 'A Visitor', subject: 'Hello', message: 'Just a question here' }).errors.email);
});

test('password policy and scrypt hashing', () => {
  assert.ok(passwordProblem('short1'));
  assert.ok(passwordProblem('lettersonly'));
  assert.equal(passwordProblem('Letters123'), null);
  const h = hashPassword('Secret123');
  assert.match(h, /^scrypt\$/);
  assert.ok(!h.includes('Secret123'));
  assert.equal(verifyPassword('Secret123', h), true);
  assert.equal(verifyPassword('secret123', h), false);
  assert.notEqual(hashPassword('Secret123'), h, 'salted');
});

test('CSV export escapes quotes and neutralises spreadsheet formulas', () => {
  const csv = toCsv([{ a: '=HYPERLINK("x")', b: 'He said "hi", ok', c: 5 }]);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"He said ""hi"", ok"'));
});

test('date helpers', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(isoWeek('2026-12-01'), '2026-W49');
  assert.equal(isoWeek('2027-01-01'), '2026-W53');
});

test('real-school setup creates classes and one admin, with no demo data', async () => {
  const { openDb, migrate } = await import('../server/db.ts');
  const { setupSchool } = await import('../server/seed.ts');
  const db = openDb(':memory:');
  migrate(db);
  assert.throws(() => setupSchool(db, { username: 'admin', email: 'x@y.co', password: 'weak' }));
  setupSchool(db, { username: 'admin', email: 'Owner@Example.com', password: 'Strong123@' });
  const count = (t: string) => (db.prepare(`SELECT COUNT(*) c FROM ${t}`).get() as { c: number }).c;
  assert.equal(count('classes'), 10);
  assert.ok(count('class_subjects') > 50);
  assert.equal(count('users'), 1);
  for (const t of ['student_profiles', 'teacher_profiles', 'parent_profiles', 'attendance_records', 'examinations', 'fee_records', 'announcements', 'admissions']) assert.equal(count(t), 0, t);
  const u = db.prepare('SELECT username, email, role, password_hash FROM users').get() as any;
  assert.equal(u.role, 'admin');
  assert.equal(u.email, 'owner@example.com');
  assert.ok(verifyPassword('Strong123@', u.password_hash));
});

test('challan amount in words uses thousand / lakh / crore', async () => {
  const { amountInWords } = await import('../server/services/challan.ts');
  assert.equal(amountInWords(0), 'Rupees Zero Only');
  assert.equal(amountInWords(4000), 'Rupees Four Thousand Only');
  assert.equal(amountInWords(3750), 'Rupees Three Thousand Seven Hundred Fifty Only');
  assert.equal(amountInWords(125000), 'Rupees One Lakh Twenty Five Thousand Only');
  assert.equal(amountInWords(12345678), 'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only');
});
