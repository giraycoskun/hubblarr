import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, register, setupOwner, TEST_PASSWORD, type TestApp } from './helpers';

let test: TestApp;

beforeEach(async () => {
  test = await createTestApp();
});

afterEach(async () => {
  await test.cleanup();
});

describe('open signup and sessions', () => {
  it('creates a member through open signup and rejects duplicate usernames', async () => {
    const status = await test.app.inject({ method: 'GET', url: '/api/auth/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json().user).toBeNull();
    expect(status.json().deployment).toBe('production');

    const invalid = await test.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'ab', displayName: 'A', password: 'short' }
    });
    expect(invalid.statusCode).toBe(400);

    const cookie = await register(test.app, 'member');
    const me = await authed(test.app, cookie, { method: 'GET', url: '/api/auth/me' });
    expect(me.statusCode).toBe(200);
    expect(me.json().user).toMatchObject({ username: 'member', role: 'member' });
    expect(me.json().user.password_hash).toBeUndefined();

    const duplicate = await test.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'member', displayName: 'Other', password: TEST_PASSWORD }
    });
    expect(duplicate.statusCode).toBe(409);
  });

  it('signs in, rejects a bad password and ends the session on logout', async () => {
    await setupOwner(test.app);

    const bad = await test.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'owner', password: 'definitely-wrong' }
    });
    expect(bad.statusCode).toBe(401);

    const cookie = await login(test.app, 'owner', TEST_PASSWORD);
    expect((await authed(test.app, cookie, { method: 'GET', url: '/api/auth/me' })).statusCode).toBe(200);

    const logout = await authed(test.app, cookie, { method: 'POST', url: '/api/auth/logout' });
    expect(logout.statusCode).toBe(200);
    const after = await authed(test.app, cookie, { method: 'GET', url: '/api/auth/me' });
    expect(after.statusCode).toBe(401);
  });

  it('rate limits repeated failures for the same username and address', async () => {
    await setupOwner(test.app);
    for (let attempt = 0; attempt < 10; attempt++) {
      const response = await test.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'owner', password: 'wrong' }
      });
      expect(response.statusCode).toBe(401);
    }
    const limited = await test.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'owner', password: 'wrong' }
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('too_many_attempts');
  });

  it('blocks cross-origin mutations with a session cookie', async () => {
    const cookie = await setupOwner(test.app);
    const blocked = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/services',
      headers: { origin: 'https://evil.example' },
      payload: {}
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.code).toBe('csrf_blocked');
  });

  it('rejects a missing or expired cookie', async () => {
    const response = await test.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.statusCode).toBe(401);
    const invalid = await authed(test.app, 'not-a-session', { method: 'GET', url: '/api/auth/me' });
    expect(invalid.statusCode).toBe(401);
  });
});
