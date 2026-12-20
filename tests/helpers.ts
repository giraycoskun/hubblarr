import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../src/server/app';
import type { Config } from '../src/server/config';
import type { AppContext } from '../src/server/context';
import { Db } from '../src/server/db';

export const TEST_ADMIN_TOKEN = 'test-admin-token';
export const TEST_PASSWORD = 'correct-horse-battery';

export interface TestApp {
  app: FastifyInstance;
  context: AppContext;
  db: Db;
  config: Config;
  dataDir: string;
  cleanup: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const dataDir = mkdtempSync(join(tmpdir(), 'hubblarr-test-'));
  const config: Config = {
    host: '127.0.0.1',
    port: 0,
    dataDir,
    databasePath: join(dataDir, 'hubblarr.db'),
    masterKey: randomBytes(32),
    adminToken: TEST_ADMIN_TOKEN,
    secureCookies: false,
    serveStatic: false,
    staticDir: join(dataDir, 'web'),
    docsDir: join(dataDir, 'docs'),
    sessionTtlDays: 30,
    monitorIntervalSeconds: 0,
    isProduction: false,
    deploymentEnv: 'production',
    logLevel: 'silent'
  };
  const db = new Db(':memory:');
  const { app, context } = await buildApp(config, db, { logger: false });
  return {
    app,
    context,
    db,
    config,
    dataDir,
    cleanup: async () => {
      await app.close();
      db.close();
      rmSync(dataDir, { recursive: true, force: true });
    }
  };
}

export async function adminLogin(app: FastifyInstance): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/admin/login',
    payload: { token: TEST_ADMIN_TOKEN }
  });
  if (response.statusCode !== 200) throw new Error(`Admin login failed: ${response.statusCode} ${response.body}`);
  const cookie = response.cookies.find((item) => item.name === 'hubblarr_admin');
  if (!cookie) throw new Error('Admin login did not set a cookie');
  return cookie.value;
}

export function adminAuthed(
  app: FastifyInstance,
  cookie: string,
  options: Omit<InjectOptions, 'cookies'>
) {
  return app.inject({ ...options, cookies: { hubblarr_admin: cookie } });
}

export async function setupOwner(
  app: FastifyInstance,
  username = 'owner',
  password = TEST_PASSWORD
): Promise<string> {
  const adminCookie = await adminLogin(app);
  const created = await adminAuthed(app, adminCookie, {
    method: 'POST',
    url: '/api/admin/users',
    payload: { username, displayName: 'Owner', password, role: 'owner' }
  });
  if (created.statusCode !== 200) {
    throw new Error(`Owner creation failed: ${created.statusCode} ${created.body}`);
  }
  return login(app, username, password);
}

export async function register(
  app: FastifyInstance,
  username = 'member',
  password = TEST_PASSWORD,
  displayName = 'Member'
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, displayName, password }
  });
  if (response.statusCode !== 200) throw new Error(`Registration failed: ${response.statusCode} ${response.body}`);
  const cookie = response.cookies.find((item) => item.name === 'hubblarr_session');
  if (!cookie) throw new Error('Registration did not set a session cookie');
  return cookie.value;
}

export async function login(app: FastifyInstance, username: string, password: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password }
  });
  if (response.statusCode !== 200) throw new Error(`Login failed: ${response.statusCode} ${response.body}`);
  const cookie = response.cookies.find((item) => item.name === 'hubblarr_session');
  if (!cookie) throw new Error('Login did not set a session cookie');
  return cookie.value;
}

export function authed(
  app: FastifyInstance,
  cookie: string,
  options: Omit<InjectOptions, 'cookies'> & { excludeCookie?: boolean } = {}
) {
  return app.inject({ ...options, cookies: { hubblarr_session: cookie } });
}

export async function createService(
  app: FastifyInstance,
  cookie: string,
  input: Record<string, unknown>
): Promise<{ id: string; name: string; type: string; baseUrl: string }> {
  const response = await authed(app, cookie, { method: 'POST', url: '/api/services', payload: input });
  if (response.statusCode !== 200) throw new Error(`Create service failed: ${response.statusCode} ${response.body}`);
  return response.json();
}

export function apiJson<T>(response: { statusCode: number; body: string }): T {
  if (response.statusCode >= 400) throw new Error(`HTTP ${response.statusCode}: ${response.body}`);
  return JSON.parse(response.body) as T;
}
