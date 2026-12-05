import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  adminAuthed,
  adminLogin,
  authed,
  createService,
  createTestApp,
  login,
  register,
  setupOwner,
  TEST_PASSWORD,
  type TestApp
} from './helpers';

let test: TestApp;

beforeEach(async () => {
  test = await createTestApp();
});

afterEach(async () => {
  await test.cleanup();
});

describe('admin console', () => {
  it('requires the operator token and returns an overview', async () => {
    const status = await test.app.inject({ method: 'GET', url: '/api/admin/status' });
    expect(status.json()).toEqual({ configured: true, authenticated: false });

    const wrong = await test.app.inject({
      method: 'POST',
      url: '/api/admin/login',
      payload: { token: 'wrong' }
    });
    expect(wrong.statusCode).toBe(401);

    const admin = await adminLogin(test.app);
    const denied = await adminAuthed(test.app, 'not-a-cookie', {
      method: 'GET',
      url: '/api/admin/users'
    });
    expect(denied.statusCode).toBe(401);

    const overview = await adminAuthed(test.app, admin, {
      method: 'GET',
      url: '/api/admin/overview'
    });
    expect(overview.statusCode).toBe(200);
    expect(overview.json().totals.users).toBe(0);
    expect(overview.json().signups).toHaveLength(14);
    expect(overview.json().app.version).toBeTruthy();
  });

  it('accepts public integration requests and lets the admin board manage them', async () => {
    const invalid = await test.app.inject({
      method: 'POST',
      url: '/api/integration-requests',
      payload: { message: 'x' }
    });
    expect(invalid.statusCode).toBe(400);

    const invalidContact = await test.app.inject({
      method: 'POST',
      url: '/api/integration-requests',
      payload: { message: 'Please add Lidarr.', contact: 'not-an-email' }
    });
    expect(invalidContact.statusCode).toBe(400);

    const created = await test.app.inject({
      method: 'POST',
      url: '/api/integration-requests',
      payload: { message: 'Please add Lidarr for music libraries.', contact: 'viewer@example.com' }
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().id).toBeTruthy();

    for (let index = 0; index < 4; index += 1) {
      const extra = await test.app.inject({
        method: 'POST',
        url: '/api/integration-requests',
        payload: { message: `Additional integration request ${index + 1}` }
      });
      expect(extra.statusCode).toBe(200);
    }
    const limited = await test.app.inject({
      method: 'POST',
      url: '/api/integration-requests',
      payload: { message: 'This request should be rate limited.' }
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('too_many_requests');

    const denied = await test.app.inject({
      method: 'GET',
      url: '/api/admin/integration-requests'
    });
    expect(denied.statusCode).toBe(401);

    const admin = await adminLogin(test.app);
    const list = await adminAuthed(test.app, admin, {
      method: 'GET',
      url: '/api/admin/integration-requests'
    });
    expect(list.statusCode).toBe(200);
    const requests = list.json() as Array<{ id: string; message: string; contact?: string; status: string }>;
    expect(requests).toHaveLength(5);
    const lidarr = requests.find((entry) => entry.message === 'Please add Lidarr for music libraries.');
    expect(lidarr).toBeTruthy();
    expect(lidarr?.contact).toBe('viewer@example.com');
    expect(lidarr?.status).toBe('new');

    const overview = await adminAuthed(test.app, admin, {
      method: 'GET',
      url: '/api/admin/overview'
    });
    expect(overview.json().totals.integrationRequests).toBe(5);
    expect(overview.json().totals.pendingIntegrationRequests).toBe(5);

    const handled = await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/integration-requests/${lidarr!.id}`,
      payload: { status: 'handled' }
    });
    expect(handled.statusCode).toBe(200);
    expect(handled.json().status).toBe('handled');
    expect(handled.json().handledAt).toBeTruthy();

    const after = await adminAuthed(test.app, admin, {
      method: 'GET',
      url: '/api/admin/overview'
    });
    expect(after.json().totals.pendingIntegrationRequests).toBe(4);
  });

  it('creates users and manages grants, roles, passwords and sessions', async () => {
    const ownerCookie = await setupOwner(test.app);
    const memberCookie = await register(test.app, 'member');
    const service = await createService(test.app, ownerCookie, {
      name: 'Sonarr',
      type: 'sonarr',
      baseUrl: 'http://127.0.0.1:9',
      apiKey: 'secret'
    });
    const admin = await adminLogin(test.app);

    const usersResponse = await adminAuthed(test.app, admin, {
      method: 'GET',
      url: '/api/admin/users'
    });
    expect(usersResponse.statusCode).toBe(200);
    const users = usersResponse.json() as Array<{
      user: { id: string; username: string; role: string };
      serviceIds: string[];
    }>;
    const member = users.find((entry) => entry.user.username === 'member');
    const owner = users.find((entry) => entry.user.username === 'owner');
    expect(member).toBeTruthy();
    expect(owner?.user.role).toBe('owner');

    const grants = await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/users/${member!.user.id}/grants`,
      payload: { serviceIds: [service.id] }
    });
    expect(grants.statusCode).toBe(200);
    expect(grants.json().serviceIds).toEqual([service.id]);

    const memberServices = await authed(test.app, memberCookie, {
      method: 'GET',
      url: '/api/services'
    });
    expect(memberServices.statusCode).toBe(200);
    expect(memberServices.json()).toHaveLength(1);
    expect(memberServices.json()[0].baseUrl).toBe('');

    const promoted = await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/users/${member!.user.id}/role`,
      payload: { role: 'owner' }
    });
    expect(promoted.statusCode).toBe(200);
    expect(promoted.json().user.role).toBe('owner');

    const ownerGrants = await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/users/${member!.user.id}/grants`,
      payload: { serviceIds: [] }
    });
    expect(ownerGrants.statusCode).toBe(400);

    await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/users/${member!.user.id}/role`,
      payload: { role: 'member' }
    });
    const reset = await adminAuthed(test.app, admin, {
      method: 'POST',
      url: `/api/admin/users/${member!.user.id}/password`,
      payload: { newPassword: 'new-password-123' }
    });
    expect(reset.statusCode).toBe(200);

    const oldLogin = await test.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'member', password: TEST_PASSWORD }
    });
    expect(oldLogin.statusCode).toBe(401);
    const newCookie = await login(test.app, 'member', 'new-password-123');
    expect(newCookie).toBeTruthy();

    const revoke = await adminAuthed(test.app, admin, {
      method: 'POST',
      url: `/api/admin/users/${member!.user.id}/revoke-sessions`
    });
    expect(revoke.statusCode).toBe(200);
    const afterRevoke = await authed(test.app, newCookie, { method: 'GET', url: '/api/auth/me' });
    expect(afterRevoke.statusCode).toBe(401);

    const remove = await adminAuthed(test.app, admin, {
      method: 'DELETE',
      url: `/api/admin/users/${member!.user.id}`
    });
    expect(remove.statusCode).toBe(200);
    const afterUsers = await adminAuthed(test.app, admin, { method: 'GET', url: '/api/admin/users' });
    expect((afterUsers.json() as Array<{ user: { username: string } }>).some((entry) => entry.user.username === 'member')).toBe(false);
  });

  it('protects the last owner and grants existing services to new signups', async () => {
    const ownerCookie = await setupOwner(test.app);
    const service = await createService(test.app, ownerCookie, {
      name: 'Radarr',
      type: 'radarr',
      baseUrl: 'http://127.0.0.1:9',
      apiKey: 'secret'
    });
    const memberCookie = await register(test.app, 'newbie');
    const memberServices = await authed(test.app, memberCookie, {
      method: 'GET',
      url: '/api/services'
    });
    expect(memberServices.json().map((entry: { id: string }) => entry.id)).toContain(service.id);

    const admin = await adminLogin(test.app);
    const users = (await adminAuthed(test.app, admin, {
      method: 'GET',
      url: '/api/admin/users'
    })).json() as Array<{ user: { id: string; username: string; role: string } }>;
    const owner = users.find((entry) => entry.user.role === 'owner')!;

    const demote = await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/users/${owner.user.id}/role`,
      payload: { role: 'member' }
    });
    expect(demote.statusCode).toBe(400);
    expect(demote.json().error.code).toBe('last_owner');

    const remove = await adminAuthed(test.app, admin, {
      method: 'DELETE',
      url: `/api/admin/users/${owner.user.id}`
    });
    expect(remove.statusCode).toBe(400);

    const second = await adminAuthed(test.app, admin, {
      method: 'POST',
      url: '/api/admin/users',
      payload: {
        username: 'owner2',
        displayName: 'Owner Two',
        password: TEST_PASSWORD,
        role: 'owner'
      }
    });
    expect(second.statusCode).toBe(200);
    const demoteFirst = await adminAuthed(test.app, admin, {
      method: 'PUT',
      url: `/api/admin/users/${owner.user.id}/role`,
      payload: { role: 'member' }
    });
    expect(demoteFirst.statusCode).toBe(200);
  });
});
