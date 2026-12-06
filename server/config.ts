import fs from 'node:fs';
import path from 'node:path';

export const ROOT = import.meta.dirname ? path.resolve(import.meta.dirname, '..') : process.cwd();

/** Minimal .env loader (no dependency). Existing process.env values win. */
export function loadEnv(file = path.join(ROOT, '.env')): void {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const val = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

export interface Config {
  port: number;
  env: string;
  appOrigin: string;
  databaseFile: string;
  sessionTtlHours: number;
  cookieSecure: boolean;
  loginMaxAttempts: number;
  loginWindowMinutes: number;
  schedulerIntervalMinutes: number;
  seedDemoData: boolean;
  mapsEmbedUrl: string;
  uploadDir: string;
  publicDir: string;
  /** Where uploaded website photos (/media/…) are kept. Defaults to public/media. */
  mediaDir?: string;
}

export function getConfig(overrides: Partial<Config> = {}): Config {
  const e = process.env;
  // When DATABASE_FILE points at a persistent volume (e.g. /app/data on Railway), keep uploaded files there too,
  // so documents and photos survive redeploys.
  const dbFile = path.resolve(ROOT, e.DATABASE_FILE ?? './data/abbas.db');
  const dataDir = e.DATABASE_FILE ? path.dirname(dbFile) : null;
  const cfg: Config = {
    port: Number(e.PORT ?? 3000),
    env: e.NODE_ENV ?? 'development',
    appOrigin: e.APP_ORIGIN ?? '',
    databaseFile: dbFile,
    sessionTtlHours: Number(e.SESSION_TTL_HOURS ?? 12),
    cookieSecure: e.COOKIE_SECURE === 'true',
    loginMaxAttempts: Number(e.LOGIN_MAX_ATTEMPTS ?? 5),
    loginWindowMinutes: Number(e.LOGIN_WINDOW_MINUTES ?? 15),
    schedulerIntervalMinutes: Number(e.SCHEDULER_INTERVAL_MINUTES ?? 60),
    seedDemoData: (e.SEED_DEMO_DATA ?? 'true') === 'true',
    mapsEmbedUrl: e.GOOGLE_MAPS_EMBED_URL ?? '',
    uploadDir: e.UPLOAD_DIR ? path.resolve(ROOT, e.UPLOAD_DIR) : dataDir ? path.join(dataDir, 'uploads') : path.join(ROOT, 'uploads'),
    publicDir: path.join(ROOT, 'public'),
    mediaDir: e.MEDIA_DIR ? path.resolve(ROOT, e.MEDIA_DIR) : dataDir ? path.join(dataDir, 'media') : undefined,
  };
  return { ...cfg, ...overrides };
}

/** Folder for website photos uploaded in Admin → Gallery (served at /media/…). */
export const mediaDirOf = (cfg: Pick<Config, 'mediaDir' | 'publicDir'>) => cfg.mediaDir ?? path.join(cfg.publicDir, 'media');
