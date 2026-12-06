import m001 from './001_init.ts';
import m002 from './002_fee_items.ts';
import m003 from './003_planner.ts';
import m004 from './004_gallery_photos.ts';
import m005 from './005_password_resets.ts';
import m006 from './006_school_ops.ts';
import m007 from './007_student_photo.ts';

/** Ordered list of migrations. Add new ones at the end; applied names are recorded in schema_migrations. */
export const MIGRATIONS: { name: string; sql: string }[] = [
  { name: '001_init.sql', sql: m001 },
  { name: '002_fee_items.sql', sql: m002 },
  { name: '003_planner.sql', sql: m003 },
  { name: '004_gallery_photos.sql', sql: m004 },
  { name: '005_password_resets.sql', sql: m005 },
  { name: '006_school_ops.sql', sql: m006 },
  { name: '007_student_photo.sql', sql: m007 },
];
