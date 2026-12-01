// Small dependency-free validation helpers shared by the browser (client-side checks)
// and the server (authoritative checks). The server never trusts the client.

export type Errors = Record<string, string>;

export const PHONE_RE = /^\+?[0-9][0-9\s-]{6,17}$/;
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,40}$/;

export function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
}

export function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function ageOn(dob: string, on: Date = new Date()): number {
  const d = new Date(dob + 'T00:00:00Z');
  let age = on.getUTCFullYear() - d.getUTCFullYear();
  const m = on.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Use both letters and numbers.';
  return null;
}

export interface AdmissionInput {
  student_name: string;
  guardian_name: string;
  date_of_birth: string;
  gender: string;
  class_grade: number;
  previous_school: string;
  guardian_phone: string;
  email: string;
  address: string;
}

export function validateAdmission(raw: Record<string, unknown>): { data: AdmissionInput; errors: Errors } {
  const data: AdmissionInput = {
    student_name: str(raw.student_name),
    guardian_name: str(raw.guardian_name),
    date_of_birth: str(raw.date_of_birth),
    gender: str(raw.gender),
    class_grade: Number(raw.class_grade),
    previous_school: str(raw.previous_school),
    guardian_phone: str(raw.guardian_phone),
    email: str(raw.email).toLowerCase(),
    address: str(raw.address),
  };
  const e: Errors = {};
  const name = /^[\p{L} .'-]{2,80}$/u;
  if (!name.test(data.student_name)) e.student_name = 'Enter the student’s full name (letters only, 2–80 characters).';
  if (!name.test(data.guardian_name)) e.guardian_name = 'Enter the father’s or guardian’s name.';
  if (!isValidDate(data.date_of_birth)) e.date_of_birth = 'Enter a valid date of birth.';
  else {
    const age = ageOn(data.date_of_birth);
    if (age < 4 || age > 18) e.date_of_birth = 'Student age must be between 4 and 18 years.';
  }
  if (!['male', 'female', 'other'].includes(data.gender)) e.gender = 'Select a gender.';
  if (!Number.isInteger(data.class_grade) || data.class_grade < 1 || data.class_grade > 10) e.class_grade = 'Select a class from 1 to 10.';
  if (data.previous_school.length > 120) e.previous_school = 'Keep this under 120 characters.';
  if (!PHONE_RE.test(data.guardian_phone)) e.guardian_phone = 'Enter a valid phone number, e.g. 0300-1234567.';
  if (data.email && !EMAIL_RE.test(data.email)) e.email = 'Enter a valid email address or leave it blank.';
  if (data.address.length < 8 || data.address.length > 250) e.address = 'Enter the full residential address (8–250 characters).';
  return { data, errors: e };
}

export function validateContact(raw: Record<string, unknown>) {
  const data = {
    name: str(raw.name),
    email: str(raw.email).toLowerCase(),
    phone: str(raw.phone),
    subject: str(raw.subject),
    message: str(raw.message),
  };
  const e: Errors = {};
  if (data.name.length < 2 || data.name.length > 80) e.name = 'Please enter your name.';
  if (!data.email && !data.phone) e.email = 'Provide an email or a phone number so we can reply.';
  if (data.email && !EMAIL_RE.test(data.email)) e.email = 'Enter a valid email address.';
  if (data.phone && !PHONE_RE.test(data.phone)) e.phone = 'Enter a valid phone number.';
  if (data.subject.length < 3 || data.subject.length > 120) e.subject = 'Add a short subject.';
  if (data.message.length < 10 || data.message.length > 2000) e.message = 'Message should be 10–2000 characters.';
  return { data, errors: e };
}
