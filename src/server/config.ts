import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  databasePath: string;
  appOrigin?: string;
  webhookBaseUrl?: string;
  masterKey: Buffer;
  setupToken?: string;
  secureCookies: boolean;
  serveStatic: boolean;
  staticDir: string;
  sessionTtlDays: number;
  isProduction: boolean;
  logLevel: string;
}

export function parseMasterKey(value: string): Buffer {
  const trimmed = value.trim();
  const key = /^[0-9a-fA-F]{64}$/.test(trimmed) ? Buffer.from(trimmed, 'hex') : Buffer.from(trimmed, 'base64');
  if (key.length !== 32) throw new Error('DASHARR_MASTER_KEY must encode exactly 32 bytes (base64 or 64 hex characters)');
  return key;
}

function loadOrCreateMasterKey(dataDir: string, env: NodeJS.ProcessEnv): Buffer {
  if (env.DASHARR_MASTER_KEY) return parseMasterKey(env.DASHARR_MASTER_KEY);
  const keyPath = resolve(dataDir, 'master.key');
  if (existsSync(keyPath)) return parseMasterKey(readFileSync(keyPath, 'utf8'));
  const key = randomBytes(32);
  writeFileSync(keyPath, key.toString('base64'), { mode: 0o600 });
  return key;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = resolve(env.DASHARR_DATA_DIR ?? './data');
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const isProduction = env.NODE_ENV === 'production';
  const staticDir = resolve(env.DASHARR_STATIC_DIR ?? './dist/web');
  const secureCookies = env.DASHARR_SECURE_COOKIES ? env.DASHARR_SECURE_COOKIES === 'true' : isProduction;
  return {
    host: env.DASHARR_HOST ?? '0.0.0.0',
    port: Number(env.DASHARR_PORT ?? env.PORT ?? 8787),
    dataDir,
    databasePath: resolve(dataDir, 'dasharr.db'),
    appOrigin: env.DASHARR_APP_ORIGIN?.replace(/\/$/, ''),
    webhookBaseUrl: env.DASHARR_WEBHOOK_BASE_URL?.replace(/\/$/, ''),
    masterKey: loadOrCreateMasterKey(dataDir, env),
    setupToken: env.DASHARR_SETUP_TOKEN?.trim() || undefined,
    secureCookies,
    serveStatic: env.DASHARR_SERVE_STATIC ? env.DASHARR_SERVE_STATIC === 'true' : existsSync(staticDir),
    staticDir,
    sessionTtlDays: Number(env.DASHARR_SESSION_DAYS ?? 30),
    isProduction,
    logLevel: env.DASHARR_LOG_LEVEL ?? (isProduction ? 'info' : 'debug')
  };
}
