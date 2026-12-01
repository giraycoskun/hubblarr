import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

describe('configuration rename compatibility', () => {
  it('uses HUBBLARR_* names and the hubblarr database by default', () => {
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

  it('keeps reading 0.0.1 DASHARR_* variables and dasharr.db', () => {
    const dir = tempDir();
    const key = randomBytes(32).toString('base64');
    writeFileSync(join(dir, 'dasharr.db'), '');
    const config = loadConfig({
      DASHARR_DATA_DIR: dir,
      DASHARR_MASTER_KEY: key,
      DASHARR_SECURE_COOKIES: 'false'
    });
    expect(config.dataDir).toBe(dir);
    expect(config.databasePath).toBe(join(dir, 'dasharr.db'));
    expect(config.masterKey.toString('base64')).toBe(key);
    expect(config.secureCookies).toBe(false);
  });

  it('prefers the new names when both are present', () => {
    const dir = tempDir();
    const legacyDir = tempDir();
    const key = randomBytes(32).toString('base64');
    const config = loadConfig({
      HUBBLARR_DATA_DIR: dir,
      HUBBLARR_MASTER_KEY: key,
      DASHARR_DATA_DIR: legacyDir,
      DASHARR_MASTER_KEY: randomBytes(32).toString('base64')
    });
    expect(config.dataDir).toBe(dir);
    expect(config.databasePath).toBe(join(dir, 'hubblarr.db'));
    expect(config.masterKey.toString('base64')).toBe(key);
  });
});
