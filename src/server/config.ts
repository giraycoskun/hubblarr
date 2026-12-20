import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { DeploymentEnvironment } from '../shared/types';

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  databasePath: string;
  appOrigin?: string;
  webhookBaseUrl?: string;
  masterKey: Buffer;
  adminToken?: string;
  secureCookies: boolean;
  serveStatic: boolean;
  staticDir: string;
  docsDir: string;
  sessionTtlDays: number;
  monitorIntervalSeconds: number;
  isProduction: boolean;
  deploymentEnv: DeploymentEnvironment;
  logLevel: string;
}

export function parseMasterKey(value: string): Buffer {
  const trimmed = value.trim();
  const key = /^[0-9a-fA-F]{64}$/.test(trimmed) ? Buffer.from(trimmed, 'hex') : Buffer.from(trimmed, 'base64');
  if (key.length !== 32) throw new Error('HUBBLARR_MASTER_KEY must encode exactly 32 bytes (base64 or 64 hex characters)');
  return key;
}

function loadOrCreateMasterKey(dataDir: string, env: NodeJS.ProcessEnv): Buffer {
  if (env.HUBBLARR_MASTER_KEY) return parseMasterKey(env.HUBBLARR_MASTER_KEY);
  const keyPath = resolve(dataDir, 'master.key');
  if (existsSync(keyPath)) return parseMasterKey(readFileSync(keyPath, 'utf8'));
  const key = randomBytes(32);
  writeFileSync(keyPath, key.toString('base64'), { mode: 0o600 });
  return key;
}

const MAX_MONITOR_INTERVAL_SECONDS = Math.floor((2 ** 31 - 1) / 1000);

function parseMonitorInterval(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 60;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= MAX_MONITOR_INTERVAL_SECONDS ? parsed : 60;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = resolve(env.HUBBLARR_DATA_DIR ?? './data');
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const isProduction = env.NODE_ENV === 'production';
  const staticDir = resolve(env.HUBBLARR_STATIC_DIR ?? './dist/web');
  const docsDir = resolve(env.HUBBLARR_DOCS_DIR ?? './dist/docs');
  const secureCookiesValue = env.HUBBLARR_SECURE_COOKIES;
  const secureCookies = secureCookiesValue ? secureCookiesValue === 'true' : isProduction;
  const serveStaticValue = env.HUBBLARR_SERVE_STATIC;
  const deploymentEnv: DeploymentEnvironment =
    env.HUBBLARR_DEPLOYMENT_ENV?.trim().toLowerCase() === 'development' ? 'development' : 'production';
  return {
    host: env.HUBBLARR_HOST ?? '0.0.0.0',
    port: Number(env.HUBBLARR_PORT ?? env.PORT ?? 8787),
    dataDir,
    databasePath: resolve(dataDir, 'hubblarr.db'),
    appOrigin: env.HUBBLARR_APP_ORIGIN?.replace(/\/$/, ''),
    webhookBaseUrl: env.HUBBLARR_WEBHOOK_BASE_URL?.replace(/\/$/, ''),
    masterKey: loadOrCreateMasterKey(dataDir, env),
    adminToken:
      env.HUBBLARR_ADMIN_TOKEN?.trim() || env.HUBBLARR_SETUP_TOKEN?.trim() || undefined,
    secureCookies,
    serveStatic: serveStaticValue ? serveStaticValue === 'true' : existsSync(staticDir),
    staticDir,
    docsDir,
    sessionTtlDays: Number(env.HUBBLARR_SESSION_DAYS ?? 30),
    monitorIntervalSeconds: parseMonitorInterval(env.HUBBLARR_MONITOR_INTERVAL_SECONDS),
    isProduction,
    deploymentEnv,
    logLevel: env.HUBBLARR_LOG_LEVEL ?? (isProduction ? 'info' : 'debug')
  };
}
