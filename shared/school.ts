// Shared constants used by both the server and the browser bundle.

export const SCHOOL = {
  name: 'Abbas Public School',
  tagline: 'Learn Today, Lead Tomorrow',
  // Placeholders: replace with the school's real details (also editable in Admin → Settings).
  phone: '0346-1989803',
  email: 'ra1991103@gmail.com',
  address: '[School street address, City]',
  hours: 'Mon–Sat · 8:00 AM – 2:00 PM',
} as const;

export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export type Role = 'admin' | 'teacher' | 'student' | 'parent';

export const ANNOUNCEMENT_CATEGORIES = ['general', 'exam', 'admission', 'meeting', 'holiday', 'fee', 'event'] as const;
export const AUDIENCES = ['all', 'students', 'teachers', 'parents', 'staff'] as const;
export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'leave'] as const;
export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'cheque', 'online'] as const;
export const GALLERY_CATEGORIES = ['building', 'classrooms', 'teachers', 'activities', 'sports', 'functions'] as const;
export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export interface GradeRule { min: number; grade: string; remark: string }

export const DEFAULT_GRADING: GradeRule[] = [
  { min: 90, grade: 'A+', remark: 'Outstanding' },
  { min: 80, grade: 'A', remark: 'Excellent' },
  { min: 70, grade: 'B', remark: 'Very Good' },
  { min: 60, grade: 'C', remark: 'Good' },
  { min: 50, grade: 'D', remark: 'Satisfactory' },
  { min: 40, grade: 'E', remark: 'Needs Improvement' },
  { min: 0, grade: 'F', remark: 'Fail' },
];

export function gradeFor(percentage: number, rules: GradeRule[] = DEFAULT_GRADING): GradeRule {
  const sorted = [...rules].sort((a, b) => b.min - a.min);
  return sorted.find((r) => percentage >= r.min) ?? sorted[sorted.length - 1];
}

/** Class catalogue used on the public site. Subjects reflect a typical Pakistani curriculum. */
export const CLASS_CATALOGUE: Record<number, { stage: string; description: string; subjects: string[] }> = {
  1: { stage: 'Primary', description: 'A joyful start with phonics, numbers and curiosity-led discovery.', subjects: ['English', 'Urdu', 'Mathematics', 'General Knowledge', 'Islamiyat', 'Art'] },
  2: { stage: 'Primary', description: 'Building confident readers and young problem-solvers.', subjects: ['English', 'Urdu', 'Mathematics', 'General Knowledge', 'Islamiyat', 'Art'] },
  3: { stage: 'Primary', description: 'Exploring science and society through hands-on projects.', subjects: ['English', 'Urdu', 'Mathematics', 'General Science', 'Social Studies', 'Islamiyat', 'Computer'] },
  4: { stage: 'Primary', description: 'Stronger writing, mental maths and first computer skills.', subjects: ['English', 'Urdu', 'Mathematics', 'General Science', 'Social Studies', 'Islamiyat', 'Computer'] },
  5: { stage: 'Primary', description: 'Completing primary years with independence and teamwork.', subjects: ['English', 'Urdu', 'Mathematics', 'General Science', 'Social Studies', 'Islamiyat', 'Computer'] },
  6: { stage: 'Middle', description: 'A bridge to middle school with deeper subject study.', subjects: ['English', 'Urdu', 'Mathematics', 'General Science', 'History & Geography', 'Islamiyat', 'Computer'] },
  7: { stage: 'Middle', description: 'Analytical thinking, lab work and structured research.', subjects: ['English', 'Urdu', 'Mathematics', 'General Science', 'History & Geography', 'Islamiyat', 'Computer'] },
  8: { stage: 'Middle', description: 'Preparing foundations for the secondary board years.', subjects: ['English', 'Urdu', 'Mathematics', 'General Science', 'History & Geography', 'Islamiyat', 'Computer'] },
  9: { stage: 'Secondary', description: 'Board-year focus with science and computer streams.', subjects: ['English', 'Urdu', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'Islamiyat', 'Pakistan Studies'] },
  10: { stage: 'Secondary', description: 'Matriculation excellence, revision clinics and career guidance.', subjects: ['English', 'Urdu', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'Islamiyat', 'Pakistan Studies'] },
};
