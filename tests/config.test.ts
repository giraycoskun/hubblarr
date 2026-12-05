import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/server/config';

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'hubblarr-config-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('configuration', () => {
  it('uses HUBBLARR_* names and the hubblarr database', () => {
    const dir = tempDir();
    const key = randomBytes(32).toString('base64');
    const config = loadConfig({
      HUBBLARR_DATA_DIR: dir,
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_SECURE_COOKIES: 'false',
      HUBBLARR_DOCS_DIR: join(dir, 'docs')
    });
    expect(config.dataDir).toBe(dir);
    expect(config.databasePath).toBe(join(dir, 'hubblarr.db'));
    expect(config.docsDir).toBe(join(dir, 'docs'));
    expect(config.masterKey.toString('base64')).toBe(key);
    expect(config.secureCookies).toBe(false);
  });

  it('marks only the development deployment', () => {
    const key = randomBytes(32).toString('base64');
    const production = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key
    });
    expect(production.deploymentEnv).toBe('production');

    const development = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_DEPLOYMENT_ENV: 'development'
    });
    expect(development.deploymentEnv).toBe('development');
  });

  it('uses production defaults for cookies and logging', () => {
    const dir = tempDir();
    const key = randomBytes(32).toString('base64');
    const config = loadConfig({
      NODE_ENV: 'production',
      HUBBLARR_DATA_DIR: dir,
      HUBBLARR_MASTER_KEY: key
    });
    expect(config.secureCookies).toBe(true);
    expect(config.logLevel).toBe('info');
  });

  it('prefers HUBBLARR_ADMIN_TOKEN and falls back to HUBBLARR_SETUP_TOKEN', () => {
    const key = randomBytes(32).toString('base64');
    const preferred = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_ADMIN_TOKEN: 'admin-token',
      HUBBLARR_SETUP_TOKEN: 'legacy-token'
    });
    expect(preferred.adminToken).toBe('admin-token');

    const fallback = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_SETUP_TOKEN: 'legacy-token'
    });
    expect(fallback.adminToken).toBe('legacy-token');
  });
});
