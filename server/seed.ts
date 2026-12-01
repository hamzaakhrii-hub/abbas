// Demo data for Abbas Public School. All names and numbers are fictional sample data.
import fs from 'node:fs';
import path from 'node:path';
import { all, get, migrate, openDb, run, setSetting, today, tx, type DB } from './db.ts';
import { hashPassword } from './lib/auth.ts';
import { addDays } from './lib/util.ts';
import { CLASS_CATALOGUE, DEFAULT_GRADING, SCHOOL } from '../shared/school.ts';
import { passwordProblem } from '../shared/validation.ts';
import { recomputeSummary } from './services/attendance.ts';
import { refreshAllFeeStatuses } from './services/fees.ts';
import { runAllJobs } from './services/automation.ts';
import { overlaps } from './services/timetable.ts';

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SUBJECTS: [string, string][] = [
  ['ENG', 'English'], ['URD', 'Urdu'], ['MATH', 'Mathematics'], ['GK', 'General Knowledge'], ['ISL', 'Islamiyat'], ['ART', 'Art'],
  ['SCI', 'General Science'], ['SST', 'Social Studies'], ['COMP', 'Computer'], ['HG', 'History & Geography'], ['PHY', 'Physics'],
  ['CHEM', 'Chemistry'], ['BIO', 'Biology'], ['CS', 'Computer Science'], ['PST', 'Pakistan Studies'],
];

const TEACHERS = [
  { name: 'Ms. Ayesha Khan', user: 'teacher', spec: 'English', qual: 'MA English' },
  { name: 'Mr. Usman Raza', spec: 'Mathematics', qual: 'MSc Mathematics' },
  { name: 'Ms. Sana Iqbal', spec: 'Urdu', qual: 'MA Urdu' },
  { name: 'Mr. Bilal Ahmed', spec: 'Science', qual: 'MSc Physics' },
  { name: 'Ms. Fatima Noor', spec: 'Biology', qual: 'MSc Zoology' },
  { name: 'Mr. Hamza Sheikh', spec: 'Chemistry', qual: 'MSc Chemistry' },
  { name: 'Ms. Hina Farooq', spec: 'Islamiyat', qual: 'MA Islamic Studies' },
  { name: 'Mr. Kamran Ali', spec: 'Computer', qual: 'BS Computer Science' },
  { name: 'Ms. Zainab Malik', spec: 'Social', qual: 'MA History' },
  { name: 'Ms. Rabia Javed', spec: 'Primary', qual: 'B.Ed' },
  { name: 'Ms. Mehwish Tariq', spec: 'Primary', qual: 'B.Ed' },
  { name: 'Mr. Imran Haider', spec: 'Art', qual: 'BFA' },
];

const SPEC_FOR: Record<string, string> = {
  English: 'English', Urdu: 'Urdu', Mathematics: 'Mathematics', 'General Knowledge': 'Primary', Islamiyat: 'Islamiyat', Art: 'Art',
  'General Science': 'Science', 'Social Studies': 'Social', Computer: 'Computer', 'History & Geography': 'Social', Physics: 'Science',
  Chemistry: 'Chemistry', Biology: 'Biology', 'Computer Science': 'Computer', 'Pakistan Studies': 'Social',
};

const FIRST_M = ['Ali', 'Ahmed', 'Hassan', 'Hussain', 'Zain', 'Umar', 'Saad', 'Hamza', 'Faizan', 'Rayyan', 'Abdullah', 'Talha', 'Muneeb', 'Arham', 'Shayan'];
const FIRST_F = ['Fatima', 'Ayesha', 'Zara', 'Maryam', 'Hira', 'Iqra', 'Aiman', 'Noor', 'Eman', 'Areeba', 'Hafsa', 'Mahnoor', 'Anaya', 'Laiba', 'Sara'];
const LAST = ['Khan', 'Ahmed', 'Raza', 'Malik', 'Sheikh', 'Qureshi', 'Butt', 'Abbasi', 'Chaudhry', 'Siddiqui', 'Javed', 'Hashmi', 'Mirza', 'Awan', 'Bhatti'];
const FATHER = ['Muhammad', 'Tariq', 'Imran', 'Asif', 'Naveed', 'Kashif', 'Shahid', 'Rashid', 'Khalid', 'Faisal', 'Zubair', 'Adnan'];

export interface Cred { role: string; username: string; password: string }

/** Minimal valid one-page PDF containing a line of text (used for demo study materials). */
function tinyPdf(text: string): Buffer {
  const safe = text.replace(/[()\\]/g, '');
  const content = `BT /F1 18 Tf 72 720 Td (${safe}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function schoolDays(endExclusive: string, count: number): string[] {
  const days: string[] = [];
  let d = addDays(endExclusive, -1);
  while (days.length < count) {
    if (new Date(d + 'T00:00:00Z').getUTCDay() !== 0) days.push(d);
    d = addDays(d, -1);
  }
  return days.reverse();
}

export function seed(db: DB, opts: { uploadDir?: string; withActivity?: boolean } = {}): Cred[] {
  const rand = rng(20261201);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const t = today(db);
  const [y, m] = t.split('-').map(Number);
  const startYear = m >= 4 ? y : y - 1;
  const sessionStart = `${startYear}-04-01`;
  const uploadDir = opts.uploadDir ?? path.resolve(import.meta.dirname ?? process.cwd(), import.meta.dirname ? '..' : '.', 'uploads');
  const creds: Cred[] = [
    { role: 'admin', username: 'admin', password: 'Admin@2026' },
    { role: 'teacher', username: 'teacher', password: 'Teacher@2026' },
    { role: 'student', username: 'student', password: 'Student@2026' },
    { role: 'parent', username: 'parent', password: 'Parent@2026' },
  ];
  const otherHash = hashPassword('Demo@2026');

  tx(db, () => {
    const sessionId = run(db, 'INSERT INTO academic_sessions(name, start_date, end_date, is_current) VALUES (?,?,?,1)', `${startYear}-${startYear + 1}`, sessionStart, `${startYear + 1}-03-31`).id;
    setSetting(db, 'school_info', { phone: SCHOOL.phone, email: SCHOOL.email, address: SCHOOL.address, hours: SCHOOL.hours, founded_year: null, maps_embed_url: '',
      socials: { facebook: 'https://facebook.com/', instagram: 'https://instagram.com/', youtube: 'https://youtube.com/' } });
    setSetting(db, 'homepage_stats', { mode: 'custom', students: 850, teachers: 42, years: 15 });
    setSetting(db, 'grading_rules', DEFAULT_GRADING);
    setSetting(db, 'attendance_threshold', 75);
    setSetting(db, 'attendance_min_days', 5);
    setSetting(db, 'timezone', 'Asia/Karachi');
    setSetting(db, 'demo_mode', true);

    const adminId = run(db, 'INSERT INTO users(role, username, email, password_hash, full_name, phone) VALUES (?,?,?,?,?,?)',
      'admin', 'admin', 'admin@example.com', hashPassword('Admin@2026'), 'Principal (Admin)', null).id;

    const subj = new Map<string, number>();
    for (const [code, name] of SUBJECTS) subj.set(name, run(db, 'INSERT INTO subjects(code, name) VALUES (?,?)', code, name).id);

    const classIds = new Map<number, number>();
    for (let g = 1; g <= 10; g++) {
      const c = CLASS_CATALOGUE[g];
      const id = run(db, 'INSERT INTO classes(grade, name, description, room, capacity) VALUES (?,?,?,?,?)', g, `Class ${g}`, c.description, `R-${100 + g}`, 35).id;
      classIds.set(g, id);
      for (const s of c.subjects) run(db, 'INSERT INTO class_subjects(class_id, subject_id, max_marks) VALUES (?,?,?)', id, subj.get(s)!, s === 'Art' || s === 'General Knowledge' ? 50 : 100);
    }

    // teachers
    const teacherIds: { id: number; spec: string; userId: number }[] = [];
    TEACHERS.forEach((tt, i) => {
      const username = tt.user ?? tt.name.replace(/^(Mr|Ms|Mrs)\.\s+/, '').toLowerCase().replace(/\s+/g, '.');
      const uid = run(db, 'INSERT INTO users(role, username, email, password_hash, full_name, phone) VALUES (?,?,?,?,?,?)',
        'teacher', username, `${username}@example.com`, tt.user ? hashPassword('Teacher@2026') : otherHash, tt.name, `0300-55501${String(i).padStart(2, '0')}`).id;
      const tid = run(db, 'INSERT INTO teacher_profiles(user_id, employee_no, qualification, specialization, joining_date) VALUES (?,?,?,?,?)',
        uid, `T-${String(i + 1).padStart(3, '0')}`, tt.qual, tt.spec, `20${15 + (i % 9)}-0${1 + (i % 8)}-15`).id;
      teacherIds.push({ id: tid, spec: tt.spec, userId: uid });
    });
    const bySpec = (spec: string) => teacherIds.filter((x) => x.spec === spec);
    const load = new Map<number, number>();
    const assignOf = new Map<string, number>(); // `${classId}:${subjectId}` -> teacher id
    const classTeacherFor: Record<number, number> = { 1: 9, 2: 10, 3: 9, 4: 10, 5: 0, 6: 2, 7: 1, 8: 8, 9: 3, 10: 5 };
    for (let g = 1; g <= 10; g++) {
      const cid = classIds.get(g)!;
      for (const s of CLASS_CATALOGUE[g].subjects) {
        let pool = bySpec(SPEC_FOR[s]);
        if (g <= 3 && ['English', 'Mathematics', 'General Science', 'Social Studies', 'General Knowledge'].includes(s)) pool = bySpec('Primary');
        if (s === 'English' && g >= 4 && g <= 6) pool = [teacherIds[0]];
        if (s === 'Mathematics' && g === 5) pool = [teacherIds[0]];
        const chosen = [...pool].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0))[0];
        load.set(chosen.id, (load.get(chosen.id) ?? 0) + 1);
        assignOf.set(`${cid}:${subj.get(s)}`, chosen.id);
      }
      // ensure class teacher teaches something in that class
      const ct = teacherIds[classTeacherFor[g]];
      const ctSubject = CLASS_CATALOGUE[g].subjects.find((s) => assignOf.get(`${cid}:${subj.get(s)}`) === ct.id);
      if (!ctSubject) assignOf.set(`${cid}:${subj.get(CLASS_CATALOGUE[g].subjects.find((s) => s === 'General Knowledge' || s === 'Islamiyat' || s === 'Art') ?? CLASS_CATALOGUE[g].subjects[0])}`, ct.id);
      for (const s of CLASS_CATALOGUE[g].subjects) {
        const tid = assignOf.get(`${cid}:${subj.get(s)}`)!;
        const isCT = tid === ct.id && s === (CLASS_CATALOGUE[g].subjects.find((x) => assignOf.get(`${cid}:${subj.get(x)}`) === ct.id));
        run(db, 'INSERT INTO teacher_assignments(teacher_id, class_id, subject_id, session_id, is_class_teacher) VALUES (?,?,?,?,?)', tid, cid, subj.get(s)!, sessionId, isCT ? 1 : 0);
      }
    }

    // students & parents
    const studentIds: { id: number; classId: number; grade: number; userId: number; reliability: number }[] = [];
    let admNo = 1;
    for (let g = 1; g <= 10; g++) {
      for (let r = 1; r <= 6; r++) {
        const female = rand() < 0.5;
        const isDemo = g === 5 && r === 1;
        const isSibling = g === 2 && r === 3;
        const last = isDemo || isSibling ? 'Abbasi' : pick(LAST);
        const first = isDemo ? 'Zara' : isSibling ? 'Rayyan' : pick(female ? FIRST_F : FIRST_M);
        const gender = isDemo ? 'female' : isSibling ? 'male' : female ? 'female' : 'male';
        const name = `${first} ${last}`;
        const username = isDemo ? 'student' : `${first}.${last}.${g}${r}`.toLowerCase();
        const uid = run(db, 'INSERT INTO users(role, username, password_hash, full_name) VALUES (?,?,?,?)', 'student', username, isDemo ? hashPassword('Student@2026') : otherHash, name).id;
        const dob = `${startYear - 5 - g}-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 27)).padStart(2, '0')}`;
        const guardian = isDemo || isSibling ? 'Kashif Abbasi' : `${pick(FATHER)} ${last}`;
        const sid = run(db, `INSERT INTO student_profiles(user_id, admission_no, class_id, session_id, roll_no, date_of_birth, gender, guardian_name, guardian_phone, address, enrolled_on)
                             VALUES (?,?,?,?,?,?,?,?,?,?,?)`, uid, `APS-${startYear}-${String(admNo++).padStart(4, '0')}`, classIds.get(g)!, sessionId, r, dob, gender,
          guardian, `0301-${String(4000000 + Math.floor(rand() * 999999))}`, `House ${10 + Math.floor(rand() * 300)}, Sample Town`, sessionStart).id;
        // most students attend well; two per school are chronic absentees
        const reliability = isDemo ? 0.95 : (g === 7 && r === 4) || (g === 3 && r === 6) ? 0.62 : 0.86 + rand() * 0.12;
        studentIds.push({ id: sid, classId: classIds.get(g)!, grade: g, userId: uid, reliability });
      }
    }
    const parentUid = run(db, 'INSERT INTO users(role, username, email, password_hash, full_name, phone) VALUES (?,?,?,?,?,?)',
      'parent', 'parent', 'parent@example.com', hashPassword('Parent@2026'), 'Kashif Abbasi', '0301-4123456').id;
    const parentId = run(db, 'INSERT INTO parent_profiles(user_id, occupation, address) VALUES (?,?,?)', parentUid, 'Engineer', 'House 42, Sample Town').id;
    const demo = studentIds.find((s) => s.grade === 5)!;
    const sibling = studentIds.filter((s) => s.grade === 2)[2];
    run(db, 'INSERT INTO parent_student_links(parent_id, student_id, relationship) VALUES (?,?,?)', parentId, demo.id, 'father');
    run(db, 'INSERT INTO parent_student_links(parent_id, student_id, relationship) VALUES (?,?,?)', parentId, sibling.id, 'father');
    run(db, `UPDATE student_profiles SET guardian_phone = '0301-4123456' WHERE id IN (?, ?)`, demo.id, sibling.id);

    // attendance — last 40 school days
    const days = schoolDays(t, 40).filter((d) => d >= sessionStart);
    for (const d of days) {
      for (const s of studentIds) {
        const x = rand();
        const status = x < s.reliability ? (rand() < 0.06 ? 'late' : 'present') : rand() < 0.2 ? 'leave' : 'absent';
        run(db, 'INSERT INTO attendance_records(student_id, class_id, session_id, date, status, marked_by) VALUES (?,?,?,?,?,?)', s.id, s.classId, sessionId, d, status, adminId);
      }
    }
    for (const s of studentIds) recomputeSummary(db, s.id, sessionId);

    // examinations
    const clamp = (d: string) => (d < sessionStart ? addDays(sessionStart, 20) : d);
    for (let g = 1; g <= 10; g++) {
      const cid = classIds.get(g)!;
      const subjects = all<{ subject_id: number; max_marks: number }>(db, 'SELECT subject_id, max_marks FROM class_subjects WHERE class_id = ?', cid);
      const students = studentIds.filter((s) => s.grade === g);
      const e1 = run(db, `INSERT INTO examinations(session_id, class_id, name, term, start_date, end_date, status, published_at, created_by) VALUES (?,?,?,?,?,?, 'published', ?, ?)`,
        sessionId, cid, 'First Term Examination', 'term-1', clamp(addDays(t, -80)), clamp(addDays(t, -74)), addDays(t, -60) + ' 10:00:00', adminId).id;
      const e2 = run(db, `INSERT INTO examinations(session_id, class_id, name, term, start_date, end_date, status, created_by) VALUES (?,?,?,?,?,?, 'marking', ?)`,
        sessionId, cid, 'Mid-Term Test', 'mid', clamp(addDays(t, -20)), clamp(addDays(t, -16)), adminId).id;
      run(db, `INSERT INTO examinations(session_id, class_id, name, term, start_date, end_date, status, created_by) VALUES (?,?,?,?,?,?, 'scheduled', ?)`,
        sessionId, cid, 'Final Term Examination', 'term-2', addDays(t, 75), addDays(t, 85), adminId);
      for (const s of students) {
        const ability = s.id === demo.id ? 0.86 : 0.45 + rand() * 0.5;
        subjects.forEach((sub, i) => {
          const pct = Math.min(1, Math.max(0.2, ability + (rand() - 0.5) * 0.2));
          const author = teacherIds.find((x) => x.id === assignOf.get(`${cid}:${sub.subject_id}`))!.userId;
          run(db, 'INSERT INTO examination_results(examination_id, student_id, subject_id, marks_obtained, max_marks, entered_by) VALUES (?,?,?,?,?,?)', e1, s.id, sub.subject_id, Math.round(pct * sub.max_marks), sub.max_marks, author);
          if (i < Math.ceil(subjects.length / 2)) {
            const pct2 = Math.min(1, Math.max(0.2, ability + 0.03 + (rand() - 0.5) * 0.2));
            run(db, 'INSERT INTO examination_results(examination_id, student_id, subject_id, marks_obtained, max_marks, entered_by) VALUES (?,?,?,?,?,?)', e2, s.id, sub.subject_id, Math.round(pct2 * sub.max_marks), sub.max_marks, author);
          }
        });
      }
    }

    // homework / assignments
    const hwTitles: Record<string, string[]> = {
      English: ['Write a paragraph: My Favourite Season', 'Vocabulary worksheet — Unit 6', 'Book review: a story of your choice'],
      Mathematics: ['Fractions practice set B', 'Word problems — Chapter 7', 'Geometry: measuring angles'],
      Urdu: ['مضمون: میرا اسکول', 'Urdu grammar exercise 4'],
      'General Science': ['Diagram of the water cycle', 'Plant observation journal'],
      Physics: ['Numericals on motion — Ch. 2', 'Lab report: simple pendulum'],
      Chemistry: ['Balance the given equations', 'Periodic table quiz prep'],
      Biology: ['Label the human heart', 'Cell structure notes'],
      Computer: ['Typing practice — 25 WPM', 'Draw a flowchart for making tea'],
    };
    for (let g = 1; g <= 10; g++) {
      const cid = classIds.get(g)!;
      const subs = CLASS_CATALOGUE[g].subjects.filter((s) => hwTitles[s]).slice(0, 3);
      subs.forEach((s, i) => {
        const offsets = [-10, -3, 1, 5];
        for (let k = 0; k < (i === 0 ? 3 : 2); k++) {
          const due = addDays(t, offsets[(i + k) % offsets.length]);
          const tid = assignOf.get(`${cid}:${subj.get(s)}`)!;
          const aid = run(db, `INSERT INTO assignments(session_id, class_id, subject_id, teacher_id, title, description, kind, due_date, max_marks, created_at) VALUES (?,?,?,?,?,?,?,?,?, ?)`,
            sessionId, cid, subj.get(s)!, tid, hwTitles[s][k % hwTitles[s].length], 'Complete neatly in your notebook or type your answer here. Ask in class if anything is unclear.',
            k === 2 ? 'project' : 'homework', due, 10, addDays(due, -7) + ' 09:00:00').id;
          if (due < t) {
            for (const st of studentIds.filter((x) => x.grade === g)) {
              if (rand() < 0.75 || st.id === demo.id) {
                const graded = due < addDays(t, -5);
                run(db, `INSERT INTO assignment_submissions(assignment_id, student_id, content, submitted_at, is_late, marks, feedback, graded_at) VALUES (?,?,?,?,?,?,?,?)`,
                  aid, st.id, 'Completed the work as instructed. Answers are attached in my notebook.', addDays(due, -1) + ' 18:00:00', 0,
                  graded ? 6 + Math.floor(rand() * 5) : null, graded ? pick(['Good effort!', 'Neat work.', 'Check question 3 again.', 'Excellent!']) : '', graded ? addDays(due, 2) : null);
              }
            }
          }
        }
      });
    }

    // timetable — conflict-free greedy schedule
    const periods = [['08:00', '08:40'], ['08:40', '09:20'], ['09:20', '10:00'], ['10:20', '11:00'], ['11:00', '11:40'], ['11:40', '12:20']];
    const busy = new Set<string>();
    for (let day = 1; day <= 6; day++) {
      for (let g = 1; g <= 10; g++) {
        const cid = classIds.get(g)!;
        const subs = CLASS_CATALOGUE[g].subjects;
        periods.forEach(([st, en], p) => {
          if (day === 6 && p >= 4) return; // short Saturday
          for (let k = 0; k < subs.length; k++) {
            const s = subs[(p + day + k) % subs.length];
            const tid = assignOf.get(`${cid}:${subj.get(s)}`)!;
            if (busy.has(`${tid}:${day}:${p}`)) continue;
            busy.add(`${tid}:${day}:${p}`);
            run(db, 'INSERT INTO timetables(session_id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room) VALUES (?,?,?,?,?,?,?,?)',
              sessionId, cid, subj.get(s)!, tid, day, st, en, `R-${100 + g}`);
            break;
          }
        });
      }
    }
    void overlaps;

    // fees — three months of tuition
    const monthStr = (offset: number) => { const d = new Date(Date.UTC(y, m - 1 + offset, 1)); return d.toISOString().slice(0, 7); };
    const monthName = (p: string) => new Date(p + '-01T00:00:00Z').toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    for (const off of [-2, -1, 0]) {
      const period = monthStr(off);
      for (const s of studentIds) {
        const amount = 2500 + s.grade * 300;
        const fid = run(db, `INSERT INTO fee_records(student_id, session_id, title, period, amount, due_date) VALUES (?,?,?,?,?,?)`,
          s.id, sessionId, `Tuition Fee — ${monthName(period)}`, period, amount, `${period}-10`).id;
        const payProb = off === -2 ? 0.97 : off === -1 ? 0.8 : 0.25;
        const isDemoUnpaid = s.id === demo.id && off === -1;
        if (!isDemoUnpaid && rand() < payProb) {
          const partial = rand() < 0.08;
          const amt = partial ? Math.round(amount / 2) : amount;
          const paidOn = addDays(`${period}-10`, -Math.floor(rand() * 8));
          const when = paidOn > t ? t : paidOn;
          run(db, 'INSERT INTO fee_payments(fee_record_id, amount, paid_on, method, receipt_no, recorded_by) VALUES (?,?,?,?,?,?)',
            fid, amt, when, pick(['cash', 'bank_transfer', 'online']), `RCP-${when.replace(/-/g, '')}-${String(fid).padStart(5, '0')}`, adminId);
          run(db, 'UPDATE fee_records SET amount_paid = ? WHERE id = ?', amt, fid);
        }
      }
    }
    refreshAllFeeStatuses(db);

    // announcements
    const notices: [string, string, string, string, number, number, string | null][] = [
      ['Final Term Examination Schedule', 'The Final Term Examinations for Classes 1–10 will begin as per the date sheet shared in class. Students should collect their admit cards from the class teacher one week before.', 'exam', 'all', 1, 1, addDays(t, 75)],
      [`Admissions Open for ${startYear + 1}–${startYear + 2}`, 'Applications for Classes 1 to 10 are now open. Apply online through the Admissions page and keep your reference number to track your application.', 'admission', 'all', 1, 0, null],
      ['Parent–Teacher Meeting', 'A Parent–Teacher Meeting will be held on Saturday from 9:00 AM to 12:00 PM. Parents are requested to meet class teachers to discuss progress reports.', 'meeting', 'parents', 0, 1, addDays(t, 11)],
      ['Winter Vacation Notice', 'The school will remain closed for winter vacation. Holiday homework will be shared through the student portal.', 'holiday', 'all', 0, 0, addDays(t, 22)],
      ['Fee Submission Deadline', 'Monthly fees must be submitted by the 10th of every month. A reminder will appear in the portal for any overdue amount.', 'fee', 'all', 0, 1, `${monthStr(0)}-10`],
      ['Annual Sports Day', 'Our Annual Sports Day will feature races, tug of war and a march-past. Students should come in sports uniform. Parents are warmly invited.', 'event', 'all', 0, 0, addDays(t, 30)],
      ['Staff Meeting: Result Compilation', 'All teachers must complete Mid-Term marks entry in the portal before Friday so report cards can be prepared.', 'general', 'staff', 0, 1, addDays(t, 4)],
    ];
    notices.forEach(([title, body, cat, aud, pinned, important, ev], i) => {
      run(db, `INSERT INTO announcements(title, body, category, audience, is_public, is_pinned, is_important, event_date, published_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        title, body, cat, aud, aud === 'staff' ? 0 : 1, pinned, important, ev, `${addDays(t, -i * 2)} 08:30:00`, adminId);
    });

    // gallery
    const gallery: [string, string, string][] = [
      ['Main campus building', 'building', 'campus'], ['Bright, airy classrooms', 'classrooms', 'classroom'], ['Our dedicated teachers', 'teachers', 'teachers'],
      ['Science lab activity', 'activities', 'lab'], ['Annual sports day', 'sports', 'sports'], ['Prize distribution ceremony', 'functions', 'function'],
      ['School library', 'activities', 'library'], ['Art & craft corner', 'activities', 'art'], ['Morning assembly', 'functions', 'assembly'],
    ];
    gallery.forEach(([title, cat, file], i) => run(db, 'INSERT INTO gallery_items(title, category, image_url, sort_order) VALUES (?,?,?,?)', title, cat, `/images/gallery/${file}.svg`, i));

    // admissions
    const adm: [string, string, string, string, number, string, string | null, string][] = [
      ['Ibrahim Siddiqui', 'Adnan Siddiqui', `${startYear - 6}-05-14`, 'male', 1, 'pending', null, ''],
      ['Alishba Mirza', 'Faisal Mirza', `${startYear - 11}-02-03`, 'female', 6, 'pending', null, 'Little Stars School'],
      ['Haris Bhatti', 'Zubair Bhatti', `${startYear - 14}-09-21`, 'male', 9, 'under_review', null, 'City Grammar School'],
      ['Minahil Awan', 'Shahid Awan', `${startYear - 8}-11-30`, 'female', 3, 'approved', 'Documents verified. Please visit the office to complete enrolment.', 'Bright Future School'],
      ['Ahad Hashmi', 'Rashid Hashmi', `${startYear - 10}-07-07`, 'male', 4, 'rejected', 'Class 4 seats are full for this session. You are on the waiting list.', 'Model School'],
    ];
    adm.forEach(([sn, gn, dob, gen, grade, status, remarks, prev], i) => {
      const id = run(db, `INSERT INTO admissions(reference_no, student_name, guardian_name, date_of_birth, gender, class_grade, previous_school, guardian_phone, email, address, status, admin_remarks, decided_by, decided_at, session_id, created_at)
                         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `APS-${y}-DEMO${i + 1}`, sn, gn, dob, gen, grade, prev, `0302-55500${i}${i}`, null, 'Street 5, Sample Town', status, remarks ?? '',
        status === 'pending' ? null : adminId, status === 'pending' ? null : addDays(t, -1), sessionId, `${addDays(t, -(i + 1))} 11:00:00`).id;
      if (status === 'pending') run(db, `INSERT INTO notifications(user_id, type, title, body, link, dedupe_key) VALUES (?,?,?,?,?,?)`, adminId, 'admission', 'New admission application', `${sn} applied for Class ${grade}.`, `/admin/admissions?open=${id}`, `adm-new:${id}`);
    });

    // teacher feedback + study materials
    const ayesha = teacherIds[0];
    run(db, 'INSERT INTO teacher_feedback(student_id, teacher_id, subject_id, comment, created_at) VALUES (?,?,?,?,?)', demo.id, ayesha.id, subj.get('English')!,
      'Zara reads fluently and participates actively. She should practise cursive handwriting for 10 minutes daily.', `${addDays(t, -6)} 13:00:00`);
    run(db, 'INSERT INTO teacher_feedback(student_id, teacher_id, subject_id, comment, created_at) VALUES (?,?,?,?,?)', demo.id, ayesha.id, subj.get('Mathematics')!,
      'Excellent improvement in fractions. Keep revising times tables up to 15.', `${addDays(t, -2)} 13:00:00`);
    fs.mkdirSync(uploadDir, { recursive: true });
    const mats: [number, string, string][] = [[5, 'English', 'Grammar Notes — Tenses'], [5, 'Mathematics', 'Fractions Formula Sheet'], [9, 'Physics', 'Chapter 2 Summary — Kinematics'], [10, 'Chemistry', 'Periodic Table Reference']];
    for (const [g, s, title] of mats) {
      const name = `demo-${g}-${s.toLowerCase().replace(/\W+/g, '-')}.pdf`;
      fs.writeFileSync(path.join(uploadDir, name), tinyPdf(`${SCHOOL.name} - ${title}`));
      const teacherUser = teacherIds.find((x) => x.id === assignOf.get(`${classIds.get(g)}:${subj.get(s)}`))!.userId;
      run(db, 'INSERT INTO study_materials(class_id, subject_id, uploaded_by, title, description, file_path, file_name, mime_type) VALUES (?,?,?,?,?,?,?,?)',
        classIds.get(g)!, subj.get(s)!, teacherUser, title, 'Printable revision notes for class use.', name, `${title.replace(/\W+/g, '_')}.pdf`, 'application/pdf');
    }

    run(db, 'INSERT INTO contact_messages(name, email, subject, message) VALUES (?,?,?,?)', 'Sample Visitor', 'visitor@example.com', 'Transport facility', 'Do you offer school van service for the Sample Town area? Please share the monthly charges.');
    run(db, `INSERT INTO activity_logs(user_id, action, entity, details) VALUES (?, 'seed', 'system', 'Demo data created')`, adminId);
  });

  runAllJobs(db);
  return creds;
}

/**
 * Real-school setup (no demo data): academic session, settings, Classes 1–10 with subjects, and one admin account.
 * Used when SEED_DEMO_DATA=false and ADMIN_PASSWORD is provided on first start.
 */
export function setupSchool(db: DB, admin: { username: string; email: string; password: string; fullName?: string }) {
  const problem = passwordProblem(admin.password);
  if (problem) throw new Error(`ADMIN_PASSWORD rejected: ${problem}`);
  const t = today(db);
  const [y, m] = t.split('-').map(Number);
  const startYear = m >= 4 ? y : y - 1;
  tx(db, () => {
    run(db, 'INSERT INTO academic_sessions(name, start_date, end_date, is_current) VALUES (?,?,?,1)', `${startYear}-${startYear + 1}`, `${startYear}-04-01`, `${startYear + 1}-03-31`);
    setSetting(db, 'school_info', { phone: SCHOOL.phone, email: SCHOOL.email, address: SCHOOL.address, hours: SCHOOL.hours, founded_year: null, maps_embed_url: '', socials: {} });
    setSetting(db, 'homepage_stats', { mode: 'live', students: 0, teachers: 0, years: 0 });
    setSetting(db, 'grading_rules', DEFAULT_GRADING);
    setSetting(db, 'attendance_threshold', 75);
    setSetting(db, 'attendance_min_days', 5);
    setSetting(db, 'timezone', 'Asia/Karachi');
    setSetting(db, 'demo_mode', false);
    const subj = new Map<string, number>();
    for (const [code, name] of SUBJECTS) subj.set(name, run(db, 'INSERT INTO subjects(code, name) VALUES (?,?)', code, name).id);
    for (let g = 1; g <= 10; g++) {
      const c = CLASS_CATALOGUE[g];
      const id = run(db, 'INSERT INTO classes(grade, name, description, room, capacity) VALUES (?,?,?,?,?)', g, `Class ${g}`, c.description, `R-${100 + g}`, 35).id;
      for (const s of c.subjects) run(db, 'INSERT INTO class_subjects(class_id, subject_id, max_marks) VALUES (?,?,?)', id, subj.get(s)!, s === 'Art' || s === 'General Knowledge' ? 50 : 100);
    }
    const gallery: [string, string, string][] = [
      ['Main campus building', 'building', 'campus'], ['Bright, airy classrooms', 'classrooms', 'classroom'], ['Our dedicated teachers', 'teachers', 'teachers'],
      ['Science lab activity', 'activities', 'lab'], ['Annual sports day', 'sports', 'sports'], ['Prize distribution ceremony', 'functions', 'function'],
    ];
    gallery.forEach(([title, cat, file], i) => run(db, 'INSERT INTO gallery_items(title, category, image_url, sort_order) VALUES (?,?,?,?)', title, cat, `/images/gallery/${file}.svg`, i));
    const adminId = run(db, 'INSERT INTO users(role, username, email, password_hash, full_name) VALUES (?,?,?,?,?)',
      'admin', admin.username.toLowerCase(), admin.email.toLowerCase() || null, hashPassword(admin.password), admin.fullName || 'Principal (Admin)').id;
    run(db, `INSERT INTO activity_logs(user_id, action, entity, details) VALUES (?, 'setup', 'system', 'School set up without demo data')`, adminId);
  });
}

// CLI: `npm run seed` (only when empty) or `npm run reset` (wipes the database first).
if (import.meta.filename && process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const { getConfig, loadEnv } = await import('./config.ts');
  loadEnv();
  const cfg = getConfig();
  if (process.argv.includes('--reset')) {
    for (const ext of ['', '-wal', '-shm']) fs.rmSync(cfg.databaseFile + ext, { force: true });
    console.log('Database removed.');
  }
  const db = openDb(cfg.databaseFile);
  migrate(db);
  if (get(db, 'SELECT 1 FROM users LIMIT 1')) {
    console.log('Database already contains data. Use "npm run reset" to wipe and reseed.');
  } else {
    const creds = seed(db);
    console.log('Demo data created. Sign in with:');
    for (const c of creds) console.log(`  ${c.role.padEnd(8)} ${c.username.padEnd(12)} ${c.password}`);
    console.log('  (all other demo accounts use the password Demo@2026)');
  }
  db.close();
}
