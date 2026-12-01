import http from 'node:http';
import { getConfig, loadEnv } from './config.ts';
import { get, migrate, openDb } from './db.ts';
import { createApp } from './app.ts';
import { seed, setupSchool } from './seed.ts';
import { runAllJobs } from './services/automation.ts';

loadEnv();
const cfg = getConfig();
const db = openDb(cfg.databaseFile);
const applied = migrate(db);
if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);

if (!get(db, 'SELECT 1 FROM users LIMIT 1')) {
  if (cfg.seedDemoData) {
    const creds = seed(db);
    console.log('\nDemo data created. Sign in with:');
    for (const c of creds) console.log(`  ${c.role.padEnd(8)} ${c.username.padEnd(16)} ${c.password}`);
    console.log('');
  } else if (process.env.ADMIN_PASSWORD) {
    setupSchool(db, { username: process.env.ADMIN_USERNAME || 'admin', email: process.env.ADMIN_EMAIL || '', password: process.env.ADMIN_PASSWORD, fullName: process.env.ADMIN_NAME });
    console.log(`School set up without demo data. Admin username: ${process.env.ADMIN_USERNAME || 'admin'}${process.env.ADMIN_EMAIL ? ` (or ${process.env.ADMIN_EMAIL})` : ''}`);
  } else {
    console.warn('Database is empty and SEED_DEMO_DATA=false. Set ADMIN_PASSWORD (and optionally ADMIN_EMAIL, ADMIN_USERNAME) and restart to create the admin account.');
  }
}

const server = http.createServer(createApp(db, cfg));
server.headersTimeout = 20_000;
server.requestTimeout = 60_000;
server.listen(cfg.port, () => console.log(`Abbas Public School running at http://localhost:${cfg.port}`));

// ---- server-side scheduler (does not depend on any browser being open) ----
if (cfg.schedulerIntervalMinutes > 0) {
  const tick = () => {
    try {
      const out = runAllJobs(db);
      const errors = out.filter((o) => o.status === 'error');
      console.log(`[scheduler ${new Date().toISOString()}] ran ${out.length} jobs${errors.length ? `, ${errors.length} failed` : ''}`);
    } catch (e) { console.error('[scheduler] failed', e); }
  };
  setTimeout(tick, 5_000).unref();
  setInterval(tick, cfg.schedulerIntervalMinutes * 60_000).unref();
}

const shutdown = () => { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
