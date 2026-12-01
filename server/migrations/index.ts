import m001 from './001_init.ts';

/** Ordered list of migrations. Add new ones at the end; applied names are recorded in schema_migrations. */
export const MIGRATIONS: { name: string; sql: string }[] = [
  { name: '001_init.sql', sql: m001 },
];
