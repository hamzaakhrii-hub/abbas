import { all, type DB } from '../db.ts';

export interface Slot {
  id?: number;
  session_id: number;
  class_id: number;
  teacher_id: number | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string;
}

export interface Conflict { kind: 'class' | 'teacher' | 'room'; with_id: number; message: string }

export const overlaps = (a: { start_time: string; end_time: string }, b: { start_time: string; end_time: string }) =>
  a.start_time < b.end_time && b.start_time < a.end_time;

/** Finds clashes for a proposed slot: the same class, teacher or room double-booked at overlapping times. */
export function findConflicts(db: DB, slot: Slot): Conflict[] {
  const rows = all<any>(db, `SELECT t.id, t.class_id, t.teacher_id, t.room, t.start_time, t.end_time, c.name class_name, s.name subject, u.full_name teacher
                             FROM timetables t JOIN classes c ON c.id = t.class_id JOIN subjects s ON s.id = t.subject_id
                             LEFT JOIN teacher_profiles tp ON tp.id = t.teacher_id LEFT JOIN users u ON u.id = tp.user_id
                             WHERE t.session_id = ? AND t.day_of_week = ? AND t.id IS NOT ?`, slot.session_id, slot.day_of_week, slot.id ?? null);
  const out: Conflict[] = [];
  for (const r of rows) {
    if (!overlaps(slot, r)) continue;
    const when = `${r.start_time}–${r.end_time}`;
    if (r.class_id === slot.class_id) out.push({ kind: 'class', with_id: r.id, message: `${r.class_name} already has ${r.subject} at ${when}.` });
    if (slot.teacher_id && r.teacher_id === slot.teacher_id) out.push({ kind: 'teacher', with_id: r.id, message: `${r.teacher} is already teaching ${r.class_name} at ${when}.` });
    if (slot.room && r.room && r.room.toLowerCase() === slot.room.toLowerCase()) out.push({ kind: 'room', with_id: r.id, message: `Room ${r.room} is booked by ${r.class_name} at ${when}.` });
  }
  return out;
}

/** Full scan used by the scheduler and the admin conflict report. */
export function scanConflicts(db: DB, sessionId: number): { a: number; b: number; kind: string; message: string }[] {
  const rows = all<Slot & { id: number }>(db, 'SELECT id, session_id, class_id, teacher_id, day_of_week, start_time, end_time, room FROM timetables WHERE session_id = ? ORDER BY day_of_week, start_time', sessionId);
  const out: { a: number; b: number; kind: string; message: string }[] = [];
  for (const r of rows) {
    for (const c of findConflicts(db, r)) if (r.id < c.with_id) out.push({ a: r.id, b: c.with_id, kind: c.kind, message: c.message });
  }
  return out;
}
