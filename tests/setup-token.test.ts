import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthService } from '../src/server/auth';
import { loadConfig } from '../src/server/config';
import { Db } from '../src/server/db';
import { Store } from '../src/server/store';
import { TEST_PASSWORD } from './helpers';

const dirs: string[] = [];
const databases: Db[] = [];

function createAuth(env: NodeJS.ProcessEnv = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hubblarr-setup-token-'));
  dirs.push(dir);
  const config = loadConfig({
    HUBBLARR_DATA_DIR: dir,
    HUBBLARR_MASTER_KEY: randomBytes(32).toString('base64'),
    HUBBLARR_SECURE_COOKIES: 'false',
    ...env
  });
  const db = new Db(':memory:');
  databases.push(db);
  const store = new Store(db, config.masterKey);
  return { auth: new AuthService(store, config), store, config };
}

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('first-run setup tokens', () => {
  it('reuses the generated token across a restart and accepts it', async () => {
    const { auth, store, config } = createAuth();

    const first = auth.ensureSetupToken();
    expect(first).toBeTruthy();
    expect(auth.ensureSetupToken()).toBe(first);

    const restarted = new AuthService(store, config);
    expect(restarted.ensureSetupToken()).toBe(first);

    const result = await restarted.setup({
      token: first!,
      username: 'owner',
      displayName: 'Owner',
      password: TEST_PASSWORD
    });
    expect(result.user.role).toBe('owner');
    expect(restarted.ensureSetupToken()).toBeUndefined();
  });

  it('returns the fixed environment token without generating one', async () => {
    const { auth } = createAuth({ HUBBLARR_SETUP_TOKEN: 'fixed-setup-token' });

    expect(auth.ensureSetupToken()).toBe('fixed-setup-token');
    expect(auth.getSetupToken()).toBe('fixed-setup-token');
    expect(auth.rotateSetupToken()).toBeUndefined();

    const result = await auth.setup({
      token: 'fixed-setup-token',
      username: 'owner',
      displayName: 'Owner',
      password: TEST_PASSWORD
    });
    expect(result.user.role).toBe('owner');
  });

  it('replaces the token only when rotation is explicit', async () => {
    const { auth } = createAuth();

    const first = auth.ensureSetupToken();
    const second = auth.rotateSetupToken();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);

    await expect(
      auth.setup({ token: first!, username: 'owner', displayName: 'Owner', password: TEST_PASSWORD })
    ).rejects.toMatchObject({ statusCode: 403, code: 'invalid_setup_token' });

    const result = await auth.setup({
      token: second!,
      username: 'owner',
      displayName: 'Owner',
      password: TEST_PASSWORD
    });
    expect(result.user.role).toBe('owner');
  });
});
