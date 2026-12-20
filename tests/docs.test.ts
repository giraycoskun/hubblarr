import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app';
import type { Config } from '../src/server/config';
import { Db } from '../src/server/db';

const dirs: string[] = [];

function fixture(): { dir: string; web: string; docs: string } {
  const dir = mkdtempSync(join(tmpdir(), 'hubblarr-docs-test-'));
  dirs.push(dir);
  const web = join(dir, 'web');
  const docs = join(dir, 'docs');
  mkdirSync(join(docs, 'guide'), { recursive: true });
  mkdirSync(join(docs, 'assets'), { recursive: true });
  mkdirSync(web, { recursive: true });
  writeFileSync(join(web, 'index.html'), '<!doctype html><title>Hubblarr</title><div id="root"></div>');
  writeFileSync(join(docs, 'index.html'), '<!doctype html><title>Hubblarr docs</title><h1>Docs index</h1>');
  writeFileSync(join(docs, 'guide', 'index.html'), '<!doctype html><title>Guide</title><h1>Guide</h1>');
  writeFileSync(join(docs, 'assets', 'style.css'), 'body { color: white; }');
  return { dir, web, docs };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function appFor(files: { dir: string; web: string; docs: string }) {
  const config: Config = {
    host: '127.0.0.1',
    port: 0,
    dataDir: files.dir,
    databasePath: join(files.dir, 'hubblarr.db'),
    masterKey: randomBytes(32),
    adminToken: 'test-token',
    secureCookies: false,
    serveStatic: true,
    staticDir: files.web,
    docsDir: files.docs,
    sessionTtlDays: 30,
    monitorIntervalSeconds: 0,
    isProduction: true,
    deploymentEnv: 'production',
    logLevel: 'silent'
  };
  const db = new Db(':memory:');
  const { app } = await buildApp(config, db, { logger: false });
  return { app, db };
}

describe('hosted documentation', () => {
  it('serves the docs site under /docs without taking over the SPA fallback', async () => {
    const files = fixture();
    const { app, db } = await appFor(files);
    try {
      const redirect = await app.inject({ method: 'GET', url: '/docs' });
      expect(redirect.statusCode).toBe(302);
      expect(redirect.headers.location).toBe('/docs/');

      const index = await app.inject({ method: 'GET', url: '/docs/' });
      expect(index.statusCode).toBe(200);
      expect(index.headers['content-type']).toContain('text/html');
      expect(index.headers['cache-control']).toBe('no-cache');
      expect(index.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
      expect(index.headers['content-security-policy']).toContain('https://api.github.com');
      expect(index.body).toContain('Docs index');

      const guide = await app.inject({ method: 'GET', url: '/docs/guide/' });
      expect(guide.statusCode).toBe(200);
      expect(guide.body).toContain('Guide');

      const asset = await app.inject({ method: 'GET', url: '/docs/assets/style.css' });
      expect(asset.statusCode).toBe(200);
      expect(asset.headers['content-type']).toContain('text/css');
      expect(asset.headers['cache-control']).toContain('immutable');

      const missing = await app.inject({ method: 'GET', url: '/docs/missing' });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ error: { code: 'not_found' } });
      expect(missing.body).not.toContain('id="root"');

      const shell = await app.inject({ method: 'GET', url: '/app-route' });
      expect(shell.statusCode).toBe(200);
      expect(shell.body).toContain('id="root"');
      expect(shell.headers['content-security-policy']).toContain("script-src 'self'");
      expect(shell.headers['content-security-policy']).not.toContain("script-src 'self' 'unsafe-inline'");
    } finally {
      await app.close();
      db.close();
    }
  });
});
