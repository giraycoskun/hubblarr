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

  it('parses the background monitor interval, defaulting to 60 seconds', () => {
    const key = randomBytes(32).toString('base64');
    const defaultConfig = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key
    });
    expect(defaultConfig.monitorIntervalSeconds).toBe(60);

    const custom = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_MONITOR_INTERVAL_SECONDS: '15'
    });
    expect(custom.monitorIntervalSeconds).toBe(15);

    const disabled = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_MONITOR_INTERVAL_SECONDS: '0'
    });
    expect(disabled.monitorIntervalSeconds).toBe(0);

    const invalid = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_MONITOR_INTERVAL_SECONDS: 'soon'
    });
    expect(invalid.monitorIntervalSeconds).toBe(60);

    const fractional = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_MONITOR_INTERVAL_SECONDS: '0.5'
    });
    expect(fractional.monitorIntervalSeconds).toBe(60);

    const overflow = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_MONITOR_INTERVAL_SECONDS: '2147484'
    });
    expect(overflow.monitorIntervalSeconds).toBe(60);

    const maximum = loadConfig({
      HUBBLARR_DATA_DIR: tempDir(),
      HUBBLARR_MASTER_KEY: key,
      HUBBLARR_MONITOR_INTERVAL_SECONDS: '2147483'
    });
    expect(maximum.monitorIntervalSeconds).toBe(2147483);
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
