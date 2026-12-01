import { getConfig, loadEnv } from './config.ts';
import { migrate, openDb } from './db.ts';

loadEnv();
const db = openDb(getConfig().databaseFile);
const applied = migrate(db);
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
db.close();
