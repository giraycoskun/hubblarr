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
  docsDir: string;
  sessionTtlDays: number;
  isProduction: boolean;
  logLevel: string;
}

/** New HUBBLARR_* names win; DASHARR_* remains readable for 0.0.1 upgrades. */
function envValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  return env[`HUBBLARR_${name}`] ?? env[`DASHARR_${name}`];
}

export function parseMasterKey(value: string): Buffer {
  const trimmed = value.trim();
  const key = /^[0-9a-fA-F]{64}$/.test(trimmed) ? Buffer.from(trimmed, 'hex') : Buffer.from(trimmed, 'base64');
  if (key.length !== 32) throw new Error('HUBBLARR_MASTER_KEY (or legacy DASHARR_MASTER_KEY) must encode exactly 32 bytes (base64 or 64 hex characters)');
  return key;
}

function loadOrCreateMasterKey(dataDir: string, env: NodeJS.ProcessEnv): Buffer {
  const configured = envValue(env, 'MASTER_KEY');
  if (configured) return parseMasterKey(configured);
  const keyPath = resolve(dataDir, 'master.key');
  if (existsSync(keyPath)) return parseMasterKey(readFileSync(keyPath, 'utf8'));
  const key = randomBytes(32);
  writeFileSync(keyPath, key.toString('base64'), { mode: 0o600 });
  return key;
}

/** Keep using the 0.0.1 database when it has not been renamed yet. */
function databasePath(dataDir: string): string {
  const current = resolve(dataDir, 'hubblarr.db');
  if (existsSync(current)) return current;
  const legacy = resolve(dataDir, 'dasharr.db');
  return existsSync(legacy) ? legacy : current;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = resolve(envValue(env, 'DATA_DIR') ?? './data');
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const isProduction = env.NODE_ENV === 'production';
  const staticDir = resolve(envValue(env, 'STATIC_DIR') ?? './dist/web');
  const docsDir = resolve(envValue(env, 'DOCS_DIR') ?? './dist/docs');
  const secureCookiesValue = envValue(env, 'SECURE_COOKIES');
  const secureCookies = secureCookiesValue ? secureCookiesValue === 'true' : isProduction;
  const serveStaticValue = envValue(env, 'SERVE_STATIC');
  return {
    host: envValue(env, 'HOST') ?? '0.0.0.0',
    port: Number(envValue(env, 'PORT') ?? env.PORT ?? 8787),
    dataDir,
    databasePath: databasePath(dataDir),
    appOrigin: envValue(env, 'APP_ORIGIN')?.replace(/\/$/, ''),
    webhookBaseUrl: envValue(env, 'WEBHOOK_BASE_URL')?.replace(/\/$/, ''),
    masterKey: loadOrCreateMasterKey(dataDir, env),
    setupToken: envValue(env, 'SETUP_TOKEN')?.trim() || undefined,
    secureCookies,
    serveStatic: serveStaticValue ? serveStaticValue === 'true' : existsSync(staticDir),
    staticDir,
    docsDir,
    sessionTtlDays: Number(envValue(env, 'SESSION_DAYS') ?? 30),
    isProduction,
    logLevel: envValue(env, 'LOG_LEVEL') ?? (isProduction ? 'info' : 'debug')
  };
}
