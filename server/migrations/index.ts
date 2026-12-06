import m001 from './001_init.ts';
import m002 from './002_fee_items.ts';
import m003 from './003_planner.ts';

/** Ordered list of migrations. Add new ones at the end; applied names are recorded in schema_migrations. */
export const MIGRATIONS: { name: string; sql: string }[] = [
  { name: '001_init.sql', sql: m001 },
  { name: '002_fee_items.sql', sql: m002 },
  { name: '003_planner.sql', sql: m003 },
];
