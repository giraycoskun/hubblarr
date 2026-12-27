import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockUpstream } from '../src/server/testing/mock-upstream';
import {
  BESZEL_EMAIL,
  BESZEL_MFA_EMAIL,
  BESZEL_OTP_CODE,
  BESZEL_PASSWORD,
  startMockUpstream
} from '../src/server/testing/mock-upstream';
import { cache } from '../src/server/cache';
import { clearBeszelSessionCache } from '../src/server/adapters/beszel';
import {
  authed,
  createService,
  createTestApp,
  login,
  setupOwner,
  TEST_PASSWORD,
  type TestApp
} from './helpers';

let test: TestApp;
let mock: MockUpstream;
let cookie: string;
let sonarr: { id: string };
let radarr: { id: string };
let qbittorrent: { id: string };
let sabnzbd: { id: string };

beforeEach(async () => {
  mock = await startMockUpstream();
  test = await createTestApp();
  cookie = await setupOwner(test.app);
  sonarr = await createService(test.app, cookie, {
    name: 'Sonarr',
    type: 'sonarr',
    baseUrl: `${mock.url}/sonarr`,
    apiKey: 'test-api-key'
  });
  radarr = await createService(test.app, cookie, {
    name: 'Radarr',
    type: 'radarr',
    baseUrl: `${mock.url}/radarr`,
    apiKey: 'test-api-key'
  });
  qbittorrent = await createService(test.app, cookie, {
    name: 'qBittorrent',
    type: 'qbittorrent',
    baseUrl: `${mock.url}/qbit`,
    username: 'admin',
    password: 'adminadmin'
  });
  sabnzbd = await createService(test.app, cookie, {
    name: 'SABnzbd',
    type: 'sabnzbd',
    baseUrl: `${mock.url}/sab`,
    apiKey: 'test-api-key'
  });
});

afterEach(async () => {
  await test.cleanup();
  await mock.close();
});

describe('service configuration', () => {
  it('creates services without leaking credentials and encrypts secrets at rest', async () => {
    const list = await authed(test.app, cookie, { method: 'GET', url: '/api/services' });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(4);
    expect(list.body).not.toContain('test-api-key');
    expect(list.body).not.toContain('adminadmin');

    const raw = test.db.all<{ value: string }>('SELECT value FROM service_secrets');
    expect(raw.length).toBeGreaterThan(0);
    expect(raw.every((row) => !row.value.includes('test-api-key') && !row.value.includes('adminadmin'))).toBe(true);

    const bad = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/services',
      payload: { name: 'Broken', type: 'sonarr', baseUrl: `${mock.url}/sonarr` }
    });
    expect(bad.statusCode).toBe(400);

    const detail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${sonarr.id}` });
    expect(detail.statusCode).toBe(200);
    const webhookUrl = detail.json().webhookUrl as string;
    expect(webhookUrl).toContain(`/api/hooks/${sonarr.id}/`);
    const token = webhookUrl.split('/').pop()!;

    const wrongHook = await test.app.inject({
      method: 'POST',
      url: `/api/hooks/${sonarr.id}/wrong-token`,
      payload: { eventType: 'Test' }
    });
    expect(wrongHook.statusCode).toBe(404);
    const hook = await test.app.inject({
      method: 'POST',
      url: `/api/hooks/${sonarr.id}/${token}`,
      payload: { eventType: 'Test' }
    });
    expect(hook.statusCode).toBe(200);
    expect(hook.json()).toEqual({ ok: true, sent: 0, created: 1 });
    expect(
      test.db.get<{ count: number }>("SELECT COUNT(*) AS count FROM audit_log WHERE action = 'notification.ingest'")?.count
    ).toBe(1);

    const metadata = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/services',
      payload: { name: 'Metadata', type: 'sonarr', baseUrl: 'http://169.254.169.254', apiKey: 'x' }
    });
    expect(metadata.statusCode).toBe(400);
    expect(metadata.json().error.message).toMatch(/not allowed/i);
  });

  it('tests connections, updates names and deletes a service', async () => {
    const tested = await authed(test.app, cookie, { method: 'POST', url: `/api/services/${sonarr.id}/test` });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({ ok: true, appName: 'Sonarr', version: '4.0.12.2822' });

    const updated = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${sonarr.id}`,
      payload: { name: 'TV automation' }
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().name).toBe('TV automation');

    const deleted = await authed(test.app, cookie, { method: 'DELETE', url: `/api/services/${sabnzbd.id}` });
    expect(deleted.statusCode).toBe(200);
    const list = await authed(test.app, cookie, { method: 'GET', url: '/api/services' });
    expect(list.json().some((service: { id: string }) => service.id === sabnzbd.id)).toBe(false);
  });

  it('tests unsaved credentials without saving them', async () => {
    const saved = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${sonarr.id}`,
      payload: { apiKey: 'wrong-api-key' }
    });
    expect(saved.statusCode).toBe(200);

    const withSavedKey = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/test`
    });
    expect(withSavedKey.json()).toMatchObject({ ok: false });
    expect(withSavedKey.json().message).toMatch(/Authentication failed/);

    const withDraftKey = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/test`,
      payload: { baseUrl: `${mock.url}/sonarr`, apiKey: 'test-api-key' }
    });
    expect(withDraftKey.json()).toMatchObject({ ok: true, appName: 'Sonarr' });

    const stillSaved = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/test`
    });
    expect(stillSaved.json()).toMatchObject({ ok: false });
  });

  it('signs in to Beszel with email and password, protects secrets and migrates API-key connections', async () => {
    const legacy = test.context.store.createService({
      name: 'Legacy Beszel',
      type: 'beszel',
      baseUrl: `${mock.url}/beszel`,
      apiKey: 'test-api-key'
    });
    const legacyView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${legacy.id}/integration`
    });
    expect(legacyView.statusCode).toBe(200);
    expect(legacyView.json().health).toMatchObject({ status: 'ok', appName: 'Beszel', version: '0.21.2' });
    expect(legacyView.json().metrics[0]).toEqual({ label: 'Systems up', value: '2/3' });

    const keyOnly = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/services',
      payload: {
        name: 'Key only',
        type: 'beszel',
        baseUrl: `${mock.url}/beszel`,
        apiKey: 'test-api-key'
      }
    });
    expect(keyOnly.statusCode).toBe(400);

    const loginsBefore = mock.state.beszelLogins;
    const created = await createService(test.app, cookie, {
      name: 'Beszel login',
      type: 'beszel',
      baseUrl: `${mock.url}/beszel`,
      username: BESZEL_EMAIL,
      password: BESZEL_PASSWORD
    });
    expect(created).toMatchObject({ username: BESZEL_EMAIL });

    const list = await authed(test.app, cookie, { method: 'GET', url: '/api/services' });
    expect(list.body).not.toContain(BESZEL_PASSWORD);
    const detail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${created.id}` });
    expect(detail.body).not.toContain(BESZEL_PASSWORD);
    const createdSecrets = test.db.all<{ name: string; value: string }>(
      'SELECT name, value FROM service_secrets WHERE service_id = ?',
      created.id
    );
    const createdPassword = createdSecrets.find((row) => row.name === 'password');
    expect(createdPassword).toBeDefined();
    expect(createdSecrets.some((row) => row.name === 'api_key')).toBe(false);
    expect(createdPassword!.value).not.toContain(BESZEL_PASSWORD);
    expect(createdPassword!.value).not.toContain(BESZEL_EMAIL);

    const tested = await authed(test.app, cookie, { method: 'POST', url: `/api/services/${created.id}/test` });
    expect(tested.json()).toMatchObject({ ok: true, appName: 'Beszel', version: '0.21.2' });
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);

    const wrongDraft = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${created.id}/test`,
      payload: { username: BESZEL_EMAIL, password: 'wrong-password' }
    });
    expect(wrongDraft.statusCode).toBe(200);
    expect(wrongDraft.json()).toMatchObject({ ok: false });
    expect(wrongDraft.json().message).toMatch(/rejected the email or password/i);
    expect(wrongDraft.body).not.toContain('wrong-password');

    const stillValid = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${created.id}/test`
    });
    expect(stillValid.json()).toMatchObject({ ok: true });

    const usernameDraft = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${created.id}/test`,
      payload: { username: 'admin', password: BESZEL_PASSWORD }
    });
    expect(usernameDraft.json()).toMatchObject({ ok: false });
    expect(usernameDraft.json().message).toMatch(/rejected the email or password/i);
    expect(usernameDraft.body).not.toContain(BESZEL_PASSWORD);

    const migrated = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${legacy.id}`,
      payload: { username: BESZEL_EMAIL, password: BESZEL_PASSWORD }
    });
    expect(migrated.statusCode).toBe(200);
    expect(migrated.json()).toMatchObject({ id: legacy.id, username: BESZEL_EMAIL });
    expect(migrated.body).not.toContain(BESZEL_PASSWORD);
    const migratedSecrets = test.db.all<{ name: string; value: string }>(
      'SELECT name, value FROM service_secrets WHERE service_id = ?',
      legacy.id
    );
    expect(migratedSecrets.some((row) => row.name === 'password')).toBe(true);
    expect(migratedSecrets.some((row) => row.name === 'api_key')).toBe(false);
    const migratedTest = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${legacy.id}/test`
    });
    expect(migratedTest.json()).toMatchObject({ ok: true, appName: 'Beszel' });
  });

  it('supports Beszel MFA code challenges for owner tests without storing codes', async () => {
    const mfa = await createService(test.app, cookie, {
      name: 'Beszel MFA',
      type: 'beszel',
      baseUrl: `${mock.url}/beszel`,
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    const background = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${mfa.id}/integration`
    });
    expect(background.statusCode).toBe(200);
    expect(background.json().health.status).toBe('error');
    expect(background.json().health.message).toMatch(/multi-factor authentication code/i);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore);

    const draft = {
      name: 'Beszel MFA',
      baseUrl: `${mock.url}/beszel`,
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    };
    const challenge = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${mfa.id}/test`,
      payload: draft
    });
    expect(challenge.statusCode).toBe(200);
    expect(challenge.json()).toMatchObject({ ok: false, mfaRequired: true });
    expect(challenge.json().message).toMatch(/MFA code/i);
    expect(challenge.json().mfaChallenge).toEqual({ otpId: mock.state.beszelOtpId });
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
    expect(challenge.body).not.toContain(BESZEL_PASSWORD);

    const wrong = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${mfa.id}/test`,
      payload: { ...draft, mfaCode: '000000', otpId: challenge.json().mfaChallenge.otpId }
    });
    expect(wrong.json()).toMatchObject({ ok: false });
    expect(wrong.json().message).toMatch(/rejected the MFA code/i);
    expect(wrong.body).not.toContain('000000');
    expect(wrong.body).not.toContain(BESZEL_PASSWORD);

    const verified = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${mfa.id}/test`,
      payload: {
        ...draft,
        mfaCode: BESZEL_OTP_CODE,
        otpId: challenge.json().mfaChallenge.otpId
      }
    });
    expect(verified.json()).toMatchObject({ ok: true, appName: 'Beszel', version: '0.21.2' });

    const view = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${mfa.id}/integration`
    });
    expect(view.statusCode).toBe(200);
    expect(view.json().health).toMatchObject({ status: 'ok', appName: 'Beszel' });
    expect(view.json().metrics[0]).toEqual({ label: 'Systems up', value: '2/3' });
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);

    const stored = test.db.all<{ name: string; value: string }>(
      'SELECT name, value FROM service_secrets WHERE service_id = ?',
      mfa.id
    );
    expect(stored.map((row) => row.name).sort()).toEqual(['password', 'session_token', 'webhook_secret']);
    const sessionRow = stored.find((row) => row.name === 'session_token')!;
    const persisted = test.context.store.getServiceSecrets(mfa.id).sessionToken;
    const persistedToken = (JSON.parse(persisted!) as { token: string }).token;
    expect(sessionRow.value).not.toContain(persistedToken);
    expect(sessionRow.value).not.toContain(BESZEL_OTP_CODE);
    expect(sessionRow.value).not.toContain(BESZEL_PASSWORD);

    clearBeszelSessionCache();
    const afterRestart = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${mfa.id}/integration`
    });
    expect(afterRestart.json().health).toMatchObject({ status: 'ok', appName: 'Beszel' });
    expect(afterRestart.json().metrics[0]).toEqual({ label: 'Systems up', value: '2/3' });
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);

    const resaved = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${mfa.id}`,
      payload: {
        name: 'Beszel MFA',
        baseUrl: `${mock.url}/beszel`,
        username: BESZEL_MFA_EMAIL,
        password: BESZEL_PASSWORD
      }
    });
    expect(resaved.statusCode).toBe(200);
    expect(resaved.body).not.toContain(BESZEL_PASSWORD);
    expect(
      test.db.all<{ value: string }>(
        'SELECT value FROM service_secrets WHERE service_id = ? AND name = ?',
        mfa.id,
        'session_token'
      )[0]?.value
    ).toBe(sessionRow.value);

    const otherDraft = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${mfa.id}/test`,
      payload: { username: BESZEL_EMAIL, password: BESZEL_PASSWORD }
    });
    expect(otherDraft.json()).toMatchObject({ ok: true, appName: 'Beszel' });
    expect(
      test.db.all<{ value: string }>(
        'SELECT value FROM service_secrets WHERE service_id = ? AND name = ?',
        mfa.id,
        'session_token'
      )[0]?.value
    ).toBe(sessionRow.value);
    clearBeszelSessionCache();
    const stillPersisted = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${mfa.id}/integration`
    });
    expect(stillPersisted.json().health).toMatchObject({ status: 'ok', appName: 'Beszel' });
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);

    const changed = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${mfa.id}`,
      payload: { username: BESZEL_EMAIL }
    });
    expect(changed.statusCode).toBe(200);
    const storedAfterChange = test.db.all<{ name: string; value: string }>(
      'SELECT name, value FROM service_secrets WHERE service_id = ?',
      mfa.id
    );
    expect(storedAfterChange.map((row) => row.name).sort()).toEqual(['password', 'webhook_secret']);
    expect(storedAfterChange.some((row) => row.value.includes(BESZEL_OTP_CODE))).toBe(false);
  });

  it('keeps persisted Beszel sessions on unchanged credentials and clears them when the URL or credentials change', () => {
    const store = test.context.store;
    const service = store.createService({
      name: 'Beszel sessions',
      type: 'beszel',
      baseUrl: `${mock.url}/beszel`,
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const hasSession = () => store.getServiceSecrets(service.id).sessionToken !== undefined;

    store.saveServiceSessionToken(service.id, 'persisted-session');
    store.updateService(service.id, {
      name: 'Renamed',
      baseUrl: `${mock.url}/beszel`,
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    expect(hasSession()).toBe(true);

    store.updateService(service.id, { baseUrl: `${mock.url}/beszel/` });
    expect(hasSession()).toBe(true);
    store.updateService(service.id, { baseUrl: `${mock.url}/beszel-alt` });
    expect(hasSession()).toBe(false);

    store.saveServiceSessionToken(service.id, 'persisted-session');
    store.updateService(service.id, { username: BESZEL_EMAIL });
    expect(hasSession()).toBe(false);

    store.saveServiceSessionToken(service.id, 'persisted-session');
    store.updateService(service.id, { password: 'new-password' });
    expect(hasSession()).toBe(false);
  });

  it('returns a structured failure for an unreachable service', async () => {
    const dead = await createService(test.app, cookie, {
      name: 'Offline',
      type: 'sonarr',
      baseUrl: 'http://127.0.0.1:9',
      apiKey: 'test-api-key'
    });
    const tested = await authed(test.app, cookie, { method: 'POST', url: `/api/services/${dead.id}/test` });
    expect(tested.statusCode).toBe(200);
    expect(tested.json().ok).toBe(false);
    expect(tested.json().message).toMatch(/Could not reach|did not respond/);
  });
});

describe('integration showcases', () => {
  it('exposes custom health metrics and sections for integration services', async () => {
    const seerr = await createService(test.app, cookie, {
      name: 'Seerr',
      type: 'seerr',
      baseUrl: `${mock.url}/seerr`,
      apiKey: 'test-api-key'
    });
    const bazarr = await createService(test.app, cookie, {
      name: 'Bazarr',
      type: 'bazarr',
      baseUrl: `${mock.url}/bazarr`,
      apiKey: 'test-api-key'
    });
    const prowlarr = await createService(test.app, cookie, {
      name: 'Prowlarr',
      type: 'prowlarr',
      baseUrl: `${mock.url}/prowlarr`,
      apiKey: 'test-api-key'
    });
    const jellyfin = await createService(test.app, cookie, {
      name: 'Jellyfin',
      type: 'jellyfin',
      baseUrl: `${mock.url}/jellyfin`,
      apiKey: 'test-api-key'
    });
    const beszel = await createService(test.app, cookie, {
      name: 'Beszel',
      type: 'beszel',
      baseUrl: `${mock.url}/beszel`,
      username: BESZEL_EMAIL,
      password: BESZEL_PASSWORD
    });
    const uptimeKuma = await createService(test.app, cookie, {
      name: 'Uptime Kuma',
      type: 'uptime-kuma',
      baseUrl: `${mock.url}/uptime-kuma`
    });
    const audiobookshelf = await createService(test.app, cookie, {
      name: 'Audiobookshelf',
      type: 'audiobookshelf',
      baseUrl: `${mock.url}/audiobookshelf`,
      apiKey: 'test-api-key'
    });
    const grimmory = await createService(test.app, cookie, {
      name: 'Grimmory',
      type: 'grimmory',
      baseUrl: `${mock.url}/grimmory`,
      username: 'admin',
      password: 'adminadmin'
    });

    const seerrView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${seerr.id}/integration`
    });
    expect(seerrView.statusCode).toBe(200);
    expect(seerrView.json().service).toMatchObject({ name: 'Seerr', type: 'seerr' });
    expect(seerrView.json().health).toMatchObject({ status: 'ok', appName: 'Seerr' });
    expect(seerrView.json().metrics).toEqual([
      { label: 'Pending', value: '1' },
      { label: 'Processing', value: '1' },
      { label: 'Available', value: '2' },
      { label: 'Requests', value: '6' }
    ]);
    expect(seerrView.json().sections[0].items[0]).toMatchObject({
      title: 'Sinners',
      tone: 'warn',
      actions: [{ label: 'Approve', action: 'approve' }, { label: 'Decline', action: 'decline' }]
    });

    const approved = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${seerr.id}/integration/requests/101/approve`
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toEqual({ message: 'Request approved' });
    const declined = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${seerr.id}/integration/requests/101/decline`
    });
    expect(declined.json()).toEqual({ message: 'Request declined' });

    const member = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/users',
      payload: { username: 'requests', displayName: 'Requests Member', password: 'another-good-password' }
    });
    const memberCookie = await login(test.app, 'requests', 'another-good-password');
    const forbidden = await authed(test.app, memberCookie, {
      method: 'POST',
      url: `/api/services/${seerr.id}/integration/requests/101/approve`
    });
    expect(member.statusCode).toBe(200);
    expect(forbidden.statusCode).toBe(403);

    const bazarrView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${bazarr.id}/integration`
    });
    expect(bazarrView.statusCode).toBe(200);
    expect(bazarrView.json().metrics).toEqual([
      { label: 'Missing movies', value: '3' },
      { label: 'Missing episodes', value: '7' },
      { label: 'Providers', value: '2' },
      { label: 'Health issues', value: '1' }
    ]);

    const prowlarrView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${prowlarr.id}/integration`
    });
    expect(prowlarrView.statusCode).toBe(200);
    expect(prowlarrView.json().metrics).toEqual([
      { label: 'Indexers', value: '3' },
      { label: 'Enabled', value: '2' },
      { label: 'Total queries', value: '1,270' },
      { label: 'Total grabs', value: '36' }
    ]);
    expect(prowlarrView.json().sections.find((section: { title: string }) => section.title === 'Health').items).toHaveLength(2);

    const jellyfinView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${jellyfin.id}/integration`
    });
    expect(jellyfinView.statusCode).toBe(200);
    expect(jellyfinView.json().metrics).toEqual([
      { label: 'Active streams', value: '1' },
      { label: 'Movies', value: '24' },
      { label: 'Series', value: '8' },
      { label: 'Episodes', value: '312' }
    ]);
    const jellyfinSessions = jellyfinView
      .json()
      .sections.find((section: { title: string }) => section.title === 'Active sessions').items;
    expect(jellyfinSessions).toHaveLength(2);
    expect(jellyfinSessions.map((item: { title: string; status: string }) => [item.title, item.status])).toEqual([
      ['Dune: Part Two', 'Playing'],
      ['Severance', 'Paused']
    ]);

    const beszelView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${beszel.id}/integration`
    });
    expect(beszelView.statusCode).toBe(200);
    expect(beszelView.json().health).toMatchObject({ status: 'ok', appName: 'Beszel', version: '0.21.2' });
    expect(beszelView.json().metrics).toEqual([
      { label: 'Systems up', value: '2/3' },
      { label: 'Avg system CPU', value: '59%' },
      { label: 'Avg system memory', value: '66%' },
      { label: 'Containers', value: '4/5' }
    ]);
    expect(
      beszelView.json().sections.find((section: { title: string }) => section.title === 'Attention').items
    ).toHaveLength(3);
    expect(
      beszelView.json().sections.find((section: { title: string }) => section.title === 'Busiest containers').items[0]
    ).toMatchObject({ title: 'jellyfin', tone: 'ok' });

    const uptimeKumaView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${uptimeKuma.id}/integration`
    });
    expect(uptimeKumaView.statusCode).toBe(200);
    expect(uptimeKumaView.json().health).toMatchObject({ status: 'ok', appName: 'Uptime Kuma' });
    expect(uptimeKumaView.json().health.version).toBeUndefined();
    expect(uptimeKumaView.json().metrics).toEqual([
      { label: 'Monitors up', value: '2/5' },
      { label: 'Down', value: '1' },
      { label: 'Avg ping', value: '114 ms' },
      { label: '24h uptime', value: '95.8%' }
    ]);
    expect(
      uptimeKumaView.json().sections.find((section: { title: string }) => section.title === 'Attention').items
    ).toHaveLength(2);
    expect(
      uptimeKumaView.json().sections.find((section: { title: string }) => section.title === 'Monitors').items
    ).toHaveLength(5);

    const uptimeKumaTest = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${uptimeKuma.id}/test`
    });
    expect(uptimeKumaTest.statusCode).toBe(200);
    expect(uptimeKumaTest.json()).toMatchObject({ ok: true, appName: 'Uptime Kuma' });

    const audiobookshelfView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${audiobookshelf.id}/integration`
    });
    expect(audiobookshelfView.statusCode).toBe(200);
    expect(audiobookshelfView.json().health).toMatchObject({
      status: 'ok',
      appName: 'Audiobookshelf',
      version: '2.39.0'
    });
    expect(audiobookshelfView.json().metrics).toEqual([
      { label: 'Libraries', value: '2' },
      { label: 'Titles', value: '15' },
      { label: 'Audio tracks', value: '86' },
      { label: 'Total duration', value: '5d 0h' }
    ]);

    const grimmoryView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${grimmory.id}/integration`
    });
    expect(grimmoryView.statusCode).toBe(200);
    expect(grimmoryView.json().health).toMatchObject({
      status: 'ok',
      appName: 'Grimmory',
      version: '3.6.0'
    });
    expect(grimmoryView.json().metrics).toEqual([
      { label: 'Libraries', value: '2' },
      { label: 'Books', value: '14' },
      { label: 'Audiobooks', value: '4' },
      { label: 'Ebooks', value: '7' }
    ]);
    expect(
      grimmoryView.json().sections.find((section: { title: string }) => section.title === 'In progress').items
    ).toHaveLength(2);

    const sonarrView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${sonarr.id}/integration`
    });
    expect(sonarrView.statusCode).toBe(200);
    expect(sonarrView.json().health).toMatchObject({
      status: 'ok',
      appName: 'Sonarr',
      version: '4.0.12.2822'
    });
    expect(sonarrView.json().metrics).toEqual([
      { label: 'Series', value: '2' },
      { label: 'Missing', value: '3' },
      { label: 'Monitored', value: '1' },
      { label: 'On disk', value: '113.6 GB' }
    ]);
    expect(
      sonarrView.json().sections.find((section: { title: string }) => section.title === 'Queue').items[0]
    ).toMatchObject({
      title: 'Severance',
      subtitle: 'S02E01 · qBittorrent',
      status: 'Downloading',
      progress: 0.42,
      meta: '42% · 2.4 GB left'
    });
    expect(sonarrView.json().details).toEqual(['linux']);
    expect(sonarrView.json().sections.some((section: { title: string }) => section.title === 'Server')).toBe(false);
    expect(
      sonarrView.json().sections.find((section: { title: string }) => section.title === 'Missing episodes').items[0]
    ).toMatchObject({ title: 'Severance', meta: '3 missing', tone: 'warn' });

    const radarrView = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${radarr.id}/integration`
    });
    expect(radarrView.statusCode).toBe(200);
    expect(radarrView.json().health).toMatchObject({
      status: 'ok',
      appName: 'Radarr',
      version: '5.14.0.9383'
    });
    expect(radarrView.json().metrics).toEqual([
      { label: 'Movies', value: '2' },
      { label: 'Missing', value: '1' },
      { label: 'Monitored', value: '1' },
      { label: 'On disk', value: '14.0 GB' }
    ]);
    expect(
      radarrView.json().sections.find((section: { title: string }) => section.title === 'Health').items
    ).toEqual([]);
    expect(
      radarrView.json().sections.find((section: { title: string }) => section.title === 'Queue').items[0]
    ).toMatchObject({
      title: 'Sinners',
      subtitle: 'SABnzbd',
      status: 'Queued',
      progress: 0
    });

    const unsupported = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${qbittorrent.id}/integration`
    });
    expect(unsupported.statusCode).toBe(400);
    expect(unsupported.json().error.code).toBe('not_integration_service');
  });

  it('returns the last successful snapshot when an integration becomes unhealthy', async () => {
    const service = await createService(test.app, cookie, {
      name: 'Seerr stale check',
      type: 'seerr',
      baseUrl: `${mock.url}/seerr`,
      apiKey: 'test-api-key'
    });
    const first = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${service.id}/integration`
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().stale).toBeUndefined();
    expect(first.json().sections[0].items).toHaveLength(3);

    const move = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${service.id}`,
      payload: { baseUrl: `${mock.url}/offline` }
    });
    expect(move.statusCode).toBe(200);

    const second = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${service.id}/integration`
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({
      stale: true,
      generatedAt: first.json().generatedAt,
      health: { status: 'error' }
    });
    expect(second.json().metrics).toHaveLength(4);
    expect(second.json().sections[0].items).toHaveLength(3);
  });
});

describe('notification inbox', () => {
  it('stores events, tracks unread state and honors category preferences', async () => {
    const testEvent = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/webhook/test`
    });
    expect(testEvent.statusCode).toBe(200);
    expect(testEvent.json()).toMatchObject({ ok: true, created: 1, sent: 0 });

    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications' });
    expect(inbox.statusCode).toBe(200);
    expect(inbox.json().unread).toBe(1);
    expect(inbox.json().items[0]).toMatchObject({
      serviceName: 'Sonarr',
      category: 'test',
      title: 'Sonarr webhook connected',
      url: '/settings/notifications'
    });
    const notificationId = inbox.json().items[0].id as string;

    const read = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/notifications/${notificationId}/read`
    });
    expect(read.statusCode).toBe(200);
    expect(read.json().unread).toBe(0);

    const preferences = await authed(test.app, cookie, {
      method: 'PUT',
      url: '/api/notification-preferences',
      payload: { preferences: [{ category: 'test', inApp: false, push: false }] }
    });
    expect(preferences.statusCode).toBe(200);
    expect(preferences.json().find((preference: { category: string }) => preference.category === 'test')).toMatchObject({
      inApp: false,
      push: false
    });

    const disabledEvent = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/webhook/test`
    });
    expect(disabledEvent.json()).toMatchObject({ ok: true, created: 0, sent: 0 });
    const after = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications' });
    expect(after.json().items).toHaveLength(1);
    expect(after.json().unread).toBe(0);
  });

  it('includes the inbox notification id in push payloads for tap-to-read', async () => {
    const send = vi.spyOn(test.context.push, 'sendToUser').mockResolvedValue({ sent: 1, failed: 0 });
    try {
      await authed(test.app, cookie, {
        method: 'POST',
        url: `/api/services/${sonarr.id}/webhook/test`
      });
      const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications' });
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[1]).toMatchObject({
        id: inbox.json().items[0].id,
        url: '/settings/notifications'
      });

      send.mockClear();
      await authed(test.app, cookie, {
        method: 'PUT',
        url: '/api/notification-preferences',
        payload: { preferences: [{ category: 'test', inApp: false, push: true }] }
      });
      await authed(test.app, cookie, {
        method: 'POST',
        url: `/api/services/${sonarr.id}/webhook/test`
      });
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[1].id).toBeUndefined();
    } finally {
      send.mockRestore();
    }
  });

  it('marks every notification read and scopes events to granted services', async () => {
    const second = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${radarr.id}/webhook/test`
    });
    expect(second.statusCode).toBe(200);
    const allRead = await authed(test.app, cookie, { method: 'POST', url: '/api/notifications/read-all' });
    expect(allRead.statusCode).toBe(200);
    expect(allRead.json().unread).toBe(0);

    const created = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/users',
      payload: { username: 'notify', displayName: 'Notify Member', password: 'another-good-password' }
    });
    const memberId = created.json().user.id as string;
    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/users/${memberId}/grants`,
      payload: { serviceIds: [radarr.id] }
    });
    const memberCookie = await login(test.app, 'notify', 'another-good-password');
    const memberInbox = await authed(test.app, memberCookie, { method: 'GET', url: '/api/notifications' });
    expect(memberInbox.json().items).toHaveLength(0);

    await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/webhook/test`
    });
    const stillEmpty = await authed(test.app, memberCookie, { method: 'GET', url: '/api/notifications' });
    expect(stillEmpty.json().items).toHaveLength(0);

    await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${radarr.id}/webhook/test`
    });
    const granted = await authed(test.app, memberCookie, { method: 'GET', url: '/api/notifications' });
    expect(granted.json().items).toHaveLength(1);
    expect(granted.json().items[0].serviceName).toBe('Radarr');
  });
});

describe('proactive notifications', () => {
  it('detects media library additions, removals and file changes without webhooks', async () => {
    await test.context.monitor.runOnce();
    const initial = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(initial.statusCode).toBe(200);
    expect(initial.json().items).toHaveLength(0);

    const severance = mock.state.series.find((series) => series.id === 1)!;
    const severanceStats = severance.statistics as { episodeCount: number; episodeFileCount: number };
    severanceStats.episodeFileCount = 14;
    mock.state.series = mock.state.series.filter((series) => series.id !== 2);
    mock.state.movies.push({
      id: 3,
      title: 'Arrival',
      year: 2016,
      monitored: true,
      hasFile: false,
      status: 'released'
    });
    mock.state.movies.find((movie) => movie.id === 2)!.hasFile = true;

    await test.context.monitor.runOnce();
    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = inbox.json().items as Array<{
      eventType: string;
      category: string;
      title: string;
      body: string;
      url: string;
    }>;
    expect(items).toHaveLength(4);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'LibraryRemoved',
          category: 'library',
          title: 'Removed from Sonarr',
          body: 'Andor (2022)',
          url: `/library?service=${sonarr.id}`
        }),
        expect.objectContaining({
          eventType: 'EpisodesDeleted',
          category: 'library',
          title: '2 episodes deleted from Sonarr',
          body: 'Severance (2022)',
          url: `/library/${sonarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'LibraryAdded',
          category: 'library',
          title: 'Added to Radarr',
          body: 'Arrival (2016)',
          url: `/library/${radarr.id}/3`
        }),
        expect.objectContaining({
          eventType: 'MovieFileAdded',
          category: 'library',
          title: 'New movie on Radarr',
          body: 'Sinners (2025)',
          url: `/library/${radarr.id}/2`
        })
      ])
    );

    await test.context.monitor.runOnce();
    const repeated = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(repeated.json().items).toHaveLength(4);
  });

  it('notifies when media files are upgraded in place', async () => {
    await test.context.monitor.runOnce();

    const dune = mock.state.movies.find((movie) => movie.id === 1)!;
    const duneFile = dune.movieFile as {
      id?: number;
      size?: number;
      quality: { quality: { name: string } };
    };
    duneFile.id = 7001;
    duneFile.size = 28_000_000_000;
    duneFile.quality.quality.name = 'Remux-2160p';
    const severance = mock.state.series.find((series) => series.id === 1)!;
    (severance.statistics as { sizeOnDisk?: number }).sizeOnDisk = 96_000_000_000;

    await test.context.monitor.runOnce();
    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = inbox.json().items as Array<Record<string, string>>;
    expect(items).toHaveLength(2);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'MovieFileUpgraded',
          category: 'library',
          title: 'Movie upgraded on Radarr',
          body: 'Dune: Part Two (2024) · Remux-2160p',
          url: `/library/${radarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'EpisodesUpgraded',
          category: 'library',
          title: 'Episode files upgraded on Sonarr',
          body: 'Severance (2022)',
          url: `/library/${sonarr.id}/1`
        })
      ])
    );

    await test.context.monitor.runOnce();
    const repeated = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(repeated.json().items).toHaveLength(2);
  });

  it('alerts when Seerr rejects its API key', async () => {
    const seerr = await createService(test.app, cookie, {
      name: 'Seerr',
      type: 'seerr',
      baseUrl: `${mock.url}/seerr`,
      apiKey: 'test-api-key'
    });
    await test.context.monitor.runOnce();

    const broken = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${seerr.id}`,
      payload: { apiKey: 'wrong-key' }
    });
    expect(broken.statusCode).toBe(200);
    await test.context.monitor.runOnce();

    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = inbox.json().items as Array<Record<string, string>>;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      serviceId: seerr.id,
      serviceName: 'Seerr',
      eventType: 'ServiceUnavailable',
      category: 'health',
      title: 'Seerr: authentication failed',
      body: 'Authentication failed. Check the API key or login.',
      url: `/settings/services/${seerr.id}`
    });
  });

  it('resets monitor snapshots when a service URL changes', async () => {
    await test.context.monitor.runOnce();
    expect(test.context.store.getServiceMonitorState(radarr.id)?.library_snapshot).toBeTruthy();

    const same = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { baseUrl: `${mock.url}/radarr/` }
    });
    expect(same.statusCode).toBe(200);
    expect(test.context.store.getServiceMonitorState(radarr.id)?.library_snapshot).toBeTruthy();

    const moved = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { baseUrl: `${mock.url}/radarr-moved` }
    });
    expect(moved.statusCode).toBe(200);
    expect(test.context.store.getServiceMonitorState(radarr.id)).toBeUndefined();

    await test.context.monitor.runOnce();
    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(inbox.json().items).toHaveLength(0);
  });

  it('alerts when a server cannot be accessed and when access returns', async () => {
    await test.context.monitor.runOnce();

    const broken = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { apiKey: 'wrong-key' }
    });
    expect(broken.statusCode).toBe(200);

    await test.context.monitor.runOnce();
    const afterFailure = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const failure = afterFailure.json().items as Array<Record<string, string>>;
    expect(failure).toHaveLength(1);
    expect(failure[0]).toMatchObject({
      serviceId: radarr.id,
      serviceName: 'Radarr',
      eventType: 'ServiceUnavailable',
      category: 'health',
      title: 'Radarr: authentication failed',
      body: 'Authentication failed. Check the API key or login.',
      url: `/settings/services/${radarr.id}`
    });

    await test.context.monitor.runOnce();
    expect(
      (await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' })).json().items
    ).toHaveLength(1);

    const restored = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { apiKey: 'test-api-key' }
    });
    expect(restored.statusCode).toBe(200);

    await test.context.monitor.runOnce();
    const afterRecovery = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = afterRecovery.json().items as Array<Record<string, string>>;
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.eventType)).toEqual(expect.arrayContaining(['ServiceUnavailable', 'ServiceRecovered']));
    expect(items.find((item) => item.eventType === 'ServiceRecovered')).toMatchObject({
      category: 'health',
      title: 'Radarr is reachable again',
      body: 'Hubblarr can access this server again.',
      url: `/settings/services/${radarr.id}`
    });
  });

  it('honors health preferences and uses member-safe links for granted services', async () => {
    await test.context.monitor.runOnce();

    const created = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/users',
      payload: { username: 'watcher', displayName: 'Watcher', password: 'another-good-password' }
    });
    const memberId = created.json().user.id as string;
    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/users/${memberId}/grants`,
      payload: { serviceIds: [radarr.id] }
    });
    const memberCookie = await login(test.app, 'watcher', 'another-good-password');

    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { apiKey: 'wrong-key' }
    });
    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${sonarr.id}`,
      payload: { apiKey: 'wrong-key' }
    });
    await test.context.monitor.runOnce();

    const ownerInbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(ownerInbox.json().items).toHaveLength(2);
    const memberInbox = await authed(test.app, memberCookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const memberItems = memberInbox.json().items as Array<Record<string, string>>;
    expect(memberItems).toHaveLength(1);
    expect(memberItems[0]).toMatchObject({
      serviceName: 'Radarr',
      eventType: 'ServiceUnavailable',
      url: `/integration/${radarr.id}`
    });

    const restoredSonarr = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${sonarr.id}`,
      payload: { apiKey: 'test-api-key' }
    });
    expect(restoredSonarr.statusCode).toBe(200);
    const restoredRadarr = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { apiKey: 'test-api-key' }
    });
    expect(restoredRadarr.statusCode).toBe(200);
    await test.context.monitor.runOnce();

    await authed(test.app, cookie, {
      method: 'PUT',
      url: '/api/notification-preferences',
      payload: { preferences: [{ category: 'health', inApp: false, push: false }] }
    });
    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/services/${radarr.id}`,
      payload: { apiKey: 'wrong-key' }
    });
    await test.context.monitor.runOnce();
    const afterMuted = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(afterMuted.json().items).toHaveLength(4);
  });

  it('deduplicates the same library change reported by webhook and monitor', async () => {
    await test.context.monitor.runOnce();
    const radarrDetail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${radarr.id}` });
    const radarrToken = (radarrDetail.json().webhookUrl as string).split('/').pop()!;
    const postHook = (payload: Record<string, unknown>) =>
      test.app.inject({ method: 'POST', url: `/api/hooks/${radarr.id}/${radarrToken}`, payload });

    mock.state.movies.push({
      id: 3,
      title: 'Arrival',
      year: 2016,
      monitored: true,
      hasFile: false,
      status: 'released'
    });
    await postHook({ eventType: 'MovieAdded', movie: { id: 3, title: 'Arrival', year: 2016 } });
    await test.context.monitor.runOnce();

    mock.state.movies.push({
      id: 4,
      title: 'Contact',
      year: 1997,
      monitored: true,
      hasFile: false,
      status: 'released'
    });
    await test.context.monitor.runOnce();
    await postHook({ eventType: 'MovieAdded', movie: { id: 4, title: 'Contact', year: 1997 } });

    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = inbox.json().items as Array<Record<string, string>>;
    expect(items).toHaveLength(2);
    expect(items.filter((item) => item.body?.startsWith('Arrival'))).toMatchObject([
      { eventType: 'MovieAdded', title: 'Added to Radarr', body: 'Arrival (2016)' }
    ]);
    expect(items.filter((item) => item.body?.startsWith('Contact'))).toMatchObject([
      { eventType: 'LibraryAdded', title: 'Added to Radarr', body: 'Contact (1997)' }
    ]);
  });

  it('deduplicates push-only library alerts without creating inbox rows', async () => {
    await test.context.monitor.runOnce();
    const radarrDetail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${radarr.id}` });
    const radarrToken = (radarrDetail.json().webhookUrl as string).split('/').pop()!;
    await authed(test.app, cookie, {
      method: 'PUT',
      url: '/api/notification-preferences',
      payload: { preferences: [{ category: 'library', inApp: false, push: true }] }
    });
    const send = vi.spyOn(test.context.push, 'sendToUser').mockResolvedValue({ sent: 1, failed: 0 });
    try {
      mock.state.movies.push({
        id: 3,
        title: 'Arrival',
        year: 2016,
        monitored: true,
        hasFile: false,
        status: 'released'
      });
      await test.app.inject({
        method: 'POST',
        url: `/api/hooks/${radarr.id}/${radarrToken}`,
        payload: { eventType: 'MovieAdded', movie: { id: 3, title: 'Arrival', year: 2016 } }
      });
      await test.context.monitor.runOnce();
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      send.mockRestore();
    }
    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    expect(inbox.json().items).toHaveLength(0);
  });

  it('maps webhook upgrade deletes and imports to upgrade notifications', async () => {
    const radarrDetail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${radarr.id}` });
    const radarrToken = (radarrDetail.json().webhookUrl as string).split('/').pop()!;
    const sonarrDetail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${sonarr.id}` });
    const sonarrToken = (sonarrDetail.json().webhookUrl as string).split('/').pop()!;

    await test.app.inject({
      method: 'POST',
      url: `/api/hooks/${radarr.id}/${radarrToken}`,
      payload: {
        eventType: 'MovieFileDelete',
        movie: { id: 1, title: 'Dune: Part Two', year: 2024 },
        deleteReason: 'upgrade'
      }
    });
    await test.app.inject({
      method: 'POST',
      url: `/api/hooks/${sonarr.id}/${sonarrToken}`,
      payload: {
        eventType: 'Download',
        series: { id: 1, title: 'Severance', year: 2022 },
        episodes: [{ seasonNumber: 2, episodeNumber: 7 }],
        isUpgrade: true
      }
    });

    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = inbox.json().items as Array<Record<string, string>>;
    expect(items).toHaveLength(2);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'MovieFileDelete',
          category: 'library',
          title: 'Movie upgraded on Radarr',
          body: 'Dune: Part Two (2024)',
          url: `/library/${radarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'Download',
          category: 'library',
          title: 'Episode upgraded on Sonarr',
          body: 'Severance · S2E7',
          url: `/library/${sonarr.id}/1`
        })
      ])
    );
  });

  it('maps webhook add, delete, download and health events to readable notifications', async () => {
    const radarrDetail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${radarr.id}` });
    const radarrToken = (radarrDetail.json().webhookUrl as string).split('/').pop()!;
    const sonarrDetail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${sonarr.id}` });
    const sonarrToken = (sonarrDetail.json().webhookUrl as string).split('/').pop()!;

    const postHook = (serviceId: string, token: string, payload: Record<string, unknown>) =>
      test.app.inject({ method: 'POST', url: `/api/hooks/${serviceId}/${token}`, payload });

    expect(
      (
        await postHook(radarr.id, radarrToken, {
          eventType: 'MovieAdded',
          movie: { id: 1, title: 'Dune: Part Two', year: 2024 }
        })
      ).statusCode
    ).toBe(200);
    await postHook(radarr.id, radarrToken, {
      eventType: 'MovieDelete',
      movie: { id: 2, title: 'Sinners', year: 2025 },
      deletedFiles: true
    });
    await postHook(sonarr.id, sonarrToken, {
      eventType: 'Download',
      series: { id: 1, title: 'Severance', year: 2022 },
      episodes: [{ seasonNumber: 2, episodeNumber: 7 }]
    });
    await postHook(sonarr.id, sonarrToken, {
      eventType: 'Download',
      series: { id: 1, title: 'Severance', year: 2022 },
      episodes: [{ seasonNumber: 2, episodeNumber: 6 }]
    });
    await postHook(sonarr.id, sonarrToken, {
      eventType: 'EpisodeFileDelete',
      series: { id: 1, title: 'Severance', year: 2022 },
      seasonNumber: 2,
      episodeNumber: 7
    });
    await postHook(sonarr.id, sonarrToken, { eventType: 'HealthRestored', message: 'All good' });

    const inbox = await authed(test.app, cookie, { method: 'GET', url: '/api/notifications?limit=100' });
    const items = inbox.json().items as Array<Record<string, string>>;
    expect(items).toHaveLength(6);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'MovieAdded',
          category: 'library',
          title: 'Added to Radarr',
          body: 'Dune: Part Two (2024)',
          url: `/library/${radarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'MovieDelete',
          category: 'library',
          title: 'Removed from Radarr',
          body: 'Sinners (2025)',
          url: `/library?service=${radarr.id}`
        }),
        expect.objectContaining({
          eventType: 'Download',
          category: 'library',
          title: 'New episode on Sonarr',
          body: 'Severance · S2E7',
          url: `/library/${sonarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'Download',
          category: 'library',
          title: 'New episode on Sonarr',
          body: 'Severance · S2E6',
          url: `/library/${sonarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'EpisodeFileDelete',
          category: 'library',
          title: 'Episode deleted from Sonarr',
          body: 'Severance · S2E7',
          url: `/library/${sonarr.id}/1`
        }),
        expect.objectContaining({
          eventType: 'HealthRestored',
          category: 'health',
          title: 'Sonarr: health restored',
          body: 'All good',
          url: `/settings/services/${sonarr.id}`
        })
      ])
    );
  });
});

describe('dashboard, library and calendar', () => {
  it('aggregates real values across services', async () => {
    const unreleased = mock.state.movies.find((movie) => movie.title === 'Sinners')!;
    unreleased.monitored = true;
    unreleased.status = 'announced';

    const dashboard = await authed(test.app, cookie, { method: 'GET', url: '/api/dashboard' });
    expect(dashboard.statusCode).toBe(200);
    const data = dashboard.json();
    expect(data.services).toHaveLength(4);
    expect(data.services.every((service: { health: { status: string } }) => service.health.status === 'ok')).toBe(true);
    expect(data.library).toEqual({
      total: 20,
      have: 17,
      missing: 3,
      movies: { total: 1, have: 1, missing: 0 },
      episodes: { total: 19, have: 16, missing: 3 }
    });
    expect(data.downloads).toHaveLength(2);
    expect(data.upcoming.length).toBeGreaterThanOrEqual(2);

    const library = await authed(test.app, cookie, { method: 'GET', url: '/api/library?pageSize=10' });
    expect(library.statusCode).toBe(200);
    expect(library.json().total).toBe(4);
    expect(library.json().items).toHaveLength(4);
    expect(library.json().errors).toEqual([]);

    const series = await authed(test.app, cookie, { method: 'GET', url: '/api/library?type=series' });
    expect(series.json().total).toBe(2);
    const search = await authed(test.app, cookie, { method: 'GET', url: '/api/library?q=dune' });
    expect(search.json().total).toBe(1);
    expect(search.json().items[0].title).toBe('Dune: Part Two');
    const paged = await authed(test.app, cookie, { method: 'GET', url: '/api/library?page=2&pageSize=2' });
    expect(paged.json().items).toHaveLength(2);

    const missing = await authed(test.app, cookie, { method: 'GET', url: '/api/library?missing=true' });
    expect(missing.statusCode).toBe(200);
    expect(missing.json().total).toBe(1);
    expect(missing.json().items[0]).toMatchObject({
      title: 'Severance',
      trackedStats: { total: 19, have: 16, missing: 3 }
    });

    const onDisk = await authed(test.app, cookie, { method: 'GET', url: '/api/library?onDisk=true' });
    expect(onDisk.statusCode).toBe(200);
    expect(onDisk.json().total).toBe(3);
    expect(onDisk.json().items.map((item: { title: string }) => item.title)).toEqual([
      'Andor',
      'Dune: Part Two',
      'Severance'
    ]);

    const onDiskMovies = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?onDisk=true&type=movie'
    });
    expect(onDiskMovies.json().total).toBe(1);
    expect(onDiskMovies.json().items[0].title).toBe('Dune: Part Two');
  });

  it('sorts the library by name, release date, added date and runtime', async () => {
    const titles = async (sort: string) => {
      const response = await authed(test.app, cookie, {
        method: 'GET',
        url: `/api/library?sort=${sort}`
      });
      expect(response.statusCode).toBe(200);
      return response.json().items.map((item: { title: string }) => item.title);
    };

    expect(await titles('title-asc')).toEqual(['Andor', 'Dune: Part Two', 'Severance', 'Sinners']);
    expect(await titles('title-desc')).toEqual(['Sinners', 'Severance', 'Dune: Part Two', 'Andor']);
    expect(await titles('release-desc')).toEqual(['Sinners', 'Dune: Part Two', 'Andor', 'Severance']);
    expect(await titles('release-asc')).toEqual(['Severance', 'Andor', 'Dune: Part Two', 'Sinners']);
    expect(await titles('added-desc')).toEqual(['Sinners', 'Dune: Part Two', 'Severance', 'Andor']);
    expect(await titles('added-asc')).toEqual(['Andor', 'Severance', 'Dune: Part Two', 'Sinners']);
    expect(await titles('runtime-desc')).toEqual(['Dune: Part Two', 'Sinners', 'Severance', 'Andor']);
    expect(await titles('runtime-asc')).toEqual(['Andor', 'Severance', 'Sinners', 'Dune: Part Two']);

    const paged = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?sort=title-desc&page=1&pageSize=2'
    });
    expect(paged.json().items.map((item: { title: string }) => item.title)).toEqual([
      'Sinners',
      'Severance'
    ]);

    const invalid = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?sort=unknown'
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe('validation');
  });

  it('uses minimum availability dates for unreleased library items and release sorting', async () => {
    const now = Date.now();
    const pastCinema = new Date(now - 5 * 86_400_000).toISOString().slice(0, 10);
    const futureDigital = new Date(now + 30 * 86_400_000).toISOString().slice(0, 10);
    const sinners = mock.state.movies.find((movie) => movie.title === 'Sinners')!;
    sinners.monitored = true;
    mock.state.movies.push({
      id: 50,
      title: 'Cinema Window',
      year: 2026,
      monitored: true,
      hasFile: false,
      status: 'inCinemas',
      minimumAvailability: 'inCinemas',
      inCinemas: `${pastCinema}T00:00:00Z`,
      digitalRelease: `${futureDigital}T00:00:00Z`,
      runtime: 100,
      added: new Date().toISOString(),
      images: []
    });
    cache.clear();

    const movies = async (sort: string) => {
      const response = await authed(test.app, cookie, {
        method: 'GET',
        url: `/api/library?type=movie&sort=${sort}`
      });
      expect(response.statusCode).toBe(200);
      return response.json().items as { title: string; releaseDate?: string }[];
    };

    const newest = await movies('release-desc');
    expect(newest.map((item) => item.title)).toEqual([
      'Sinners',
      'Dune: Part Two',
      'Cinema Window'
    ]);
    expect(newest.find((item) => item.title === 'Cinema Window')?.releaseDate).toBe(pastCinema);
    expect((await movies('release-asc')).map((item) => item.title)).toEqual([
      'Cinema Window',
      'Dune: Part Two',
      'Sinners'
    ]);

    const missingMovies = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?missing=true&type=movie'
    });
    expect(missingMovies.json().total).toBe(1);
    expect(missingMovies.json().items[0].title).toBe('Cinema Window');
  });

  it('filters the library by titles watched in Jellyfin', async () => {
    await createService(test.app, cookie, {
      name: 'Jellyfin',
      type: 'jellyfin',
      baseUrl: `${mock.url}/jellyfin`,
      apiKey: 'test-api-key'
    });

    const watched = await authed(test.app, cookie, { method: 'GET', url: '/api/library?watched=true' });
    expect(watched.statusCode).toBe(200);
    expect(watched.json().total).toBe(2);
    expect(watched.json().items.map((item: { title: string }) => item.title)).toEqual([
      'Dune: Part Two',
      'Severance'
    ]);
    expect(watched.json().errors).toEqual([]);

    const watchedMovies = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?watched=true&type=movie'
    });
    expect(watchedMovies.json().total).toBe(1);
    expect(watchedMovies.json().items[0].title).toBe('Dune: Part Two');

    mock.state.jellyfinPlayed[0]!.ProviderIds = {};
    cache.clear();
    const byTitle = await authed(test.app, cookie, { method: 'GET', url: '/api/library?watched=true' });
    expect(byTitle.json().total).toBe(2);
  });

  it('loads books and audiobooks alongside video libraries', async () => {
    const audiobookshelf = await createService(test.app, cookie, {
      name: 'Audiobookshelf',
      type: 'audiobookshelf',
      baseUrl: `${mock.url}/audiobookshelf`,
      apiKey: 'test-api-key'
    });
    const grimmory = await createService(test.app, cookie, {
      name: 'Grimmory',
      type: 'grimmory',
      baseUrl: `${mock.url}/grimmory`,
      username: 'admin',
      password: 'adminadmin'
    });

    const books = await authed(test.app, cookie, { method: 'GET', url: '/api/library?type=book' });
    expect(books.statusCode).toBe(200);
    expect(books.json().total).toBe(10);
    expect(
      books.json().items.every(
        (item: { kind: string; serviceType: string }) =>
          item.kind === 'book' && item.serviceType === 'grimmory'
      )
    ).toBe(true);

    const audiobooks = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?type=audiobook'
    });
    expect(audiobooks.statusCode).toBe(200);
    expect(audiobooks.json().total).toBe(7);
    expect(
      audiobooks.json().items.filter(
        (item: { serviceType: string }) => item.serviceType === 'audiobookshelf'
      )
    ).toHaveLength(3);
    expect(
      audiobooks.json().items.filter(
        (item: { serviceType: string }) => item.serviceType === 'grimmory'
      )
    ).toHaveLength(4);

    const search = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/library?q=brandon%20sanderson'
    });
    expect(search.json().total).toBe(2);
    expect(
      search.json().items.every((item: { author: string }) => item.author === 'Brandon Sanderson')
    ).toBe(true);

    const combined = await authed(test.app, cookie, { method: 'GET', url: '/api/library' });
    expect(combined.json().total).toBe(21);

    const byService = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/library?serviceId=${audiobookshelf.id}`
    });
    expect(byService.json().total).toBe(3);
    const wayOfKings = byService
      .json()
      .items.find((item: { title: string }) => item.title === 'The Way of Kings');
    expect(wayOfKings).toMatchObject({
      serviceType: 'audiobookshelf',
      kind: 'audiobook',
      author: 'Brandon Sanderson'
    });

    const detail = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${audiobookshelf.id}/library/${wayOfKings.upstreamId}`
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      title: 'The Way of Kings',
      author: 'Brandon Sanderson',
      kind: 'audiobook'
    });

    const grimmoryBooks = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/library?serviceId=${grimmory.id}&type=book`
    });
    const wind = grimmoryBooks
      .json()
      .items.find((item: { title: string }) => item.title === 'The Name of the Wind');
    expect(wind.poster).toBe(
      `/api/services/${grimmory.id}/image?path=${encodeURIComponent('/api/v1/media/book/1/cover')}&v=${encodeURIComponent('2026-01-15T10:00:00Z')}`
    );
    const grimmoryCover = await authed(test.app, cookie, { method: 'GET', url: wind.poster });
    expect(grimmoryCover.statusCode).toBe(200);
    expect(grimmoryCover.headers['content-type']).toContain('image/png');
    expect(grimmoryCover.rawPayload.length).toBeGreaterThan(0);

    const dune = audiobooks
      .json()
      .items.find((item: { title: string; kind: string }) => item.title === 'Dune' && item.kind === 'audiobook');
    expect(dune.poster).toBe(
      `/api/services/${grimmory.id}/image?path=${encodeURIComponent('/api/v1/media/book/11/audiobook-cover')}&v=${encodeURIComponent('2026-01-16T10:00:00Z')}`
    );
    const grimmoryAudiobookCover = await authed(test.app, cookie, { method: 'GET', url: dune.poster });
    expect(grimmoryAudiobookCover.statusCode).toBe(200);
    expect(grimmoryAudiobookCover.headers['content-type']).toContain('image/png');

    const invalidGrimmoryCover = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${grimmory.id}/image?path=${encodeURIComponent('/api/v1/books/1')}`
    });
    expect(invalidGrimmoryCover.statusCode).toBe(400);

    const grimmoryDetail = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${grimmory.id}/library/${wind.upstreamId}`
    });
    expect(grimmoryDetail.statusCode).toBe(200);
    expect(grimmoryDetail.json()).toMatchObject({
      title: 'The Name of the Wind',
      author: 'Patrick Rothfuss',
      kind: 'book',
      poster: wind.poster
    });

    const cover = await authed(test.app, cookie, {
      method: 'GET',
      url: wayOfKings.poster
    });
    expect(cover.statusCode).toBe(200);
    expect(cover.headers['content-type']).toContain('image/png');

    const dashboard = await authed(test.app, cookie, { method: 'GET', url: '/api/dashboard' });
    expect(dashboard.json().library).toEqual({
      total: 20,
      have: 17,
      missing: 3,
      movies: { total: 1, have: 1, missing: 0 },
      episodes: { total: 19, have: 16, missing: 3 }
    });
  });

  it('returns item details and a sorted combined calendar', async () => {
    const detail = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${sonarr.id}/library/1` });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().seasons).toHaveLength(2);
    expect(detail.json().network).toBe('Apple TV+');

    const movieDetail = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${radarr.id}/library/1`
    });
    expect(movieDetail.statusCode).toBe(200);
    expect(movieDetail.json()).toMatchObject({
      title: 'Dune: Part Two',
      tmdbId: 693134,
      imdbId: 'tt15239678'
    });

    const calendar = await authed(test.app, cookie, { method: 'GET', url: '/api/calendar' });
    expect(calendar.statusCode).toBe(200);
    const entries = calendar.json().entries as { date: string }[];
    expect(entries.length).toBeGreaterThanOrEqual(4);
    const times = entries.map((entry) => new Date(entry.date).getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);

    const badRange = await authed(test.app, cookie, {
      method: 'GET',
      url: '/api/calendar?from=2026-12-31&to=2026-01-01'
    });
    expect(badRange.statusCode).toBe(400);
  });

  it('proxies authenticated artwork', async () => {
    const image = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${sonarr.id}/image?path=${encodeURIComponent('/MediaCover/1/poster.jpg')}`
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toContain('image/png');
    const anonymous = await test.app.inject({
      method: 'GET',
      url: `/api/services/${sonarr.id}/image?path=${encodeURIComponent('/MediaCover/1/poster.jpg')}`
    });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('library actions', () => {
  it('monitors, searches, grabs and removes media with observable upstream changes', async () => {
    const monitor = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/library/2/monitor`,
      payload: { monitored: true }
    });
    expect(monitor.statusCode).toBe(200);
    expect(mock.state.series.find((series) => series.id === 2)!.monitored).toBe(true);

    const season = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/library/1/monitor`,
      payload: { monitored: false, seasonNumber: 2 }
    });
    expect(season.statusCode).toBe(200);
    const updated = mock.state.series.find((series) => series.id === 1)!;
    expect((updated.seasons as { monitored: boolean }[])[1]!.monitored).toBe(false);

    const search = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/library/1/search`,
      payload: { seasonNumber: 2 }
    });
    expect(search.statusCode).toBe(200);
    expect(mock.state.commands.at(-1)).toMatchObject({ name: 'SeasonSearch', seasonNumber: 2 });

    const releases = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${sonarr.id}/releases?seriesId=1`
    });
    expect(releases.statusCode).toBe(200);
    expect(releases.json()).toHaveLength(2);
    const grab = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/releases/grab`,
      payload: { guid: 'release-1', indexerId: 1 }
    });
    expect(grab.statusCode).toBe(200);
    expect(mock.state.grabs.at(-1)).toMatchObject({ guid: 'release-1' });

    const removed = await authed(test.app, cookie, {
      method: 'DELETE',
      url: `/api/services/${sonarr.id}/library/2?deleteFiles=true`
    });
    expect(removed.statusCode).toBe(200);
    expect(mock.state.series.some((series) => series.id === 2)).toBe(false);
  });

  it('looks up, adds and invalidates the cached library', async () => {
    const before = await authed(test.app, cookie, { method: 'GET', url: `/api/library?serviceId=${sonarr.id}` });
    expect(before.json().total).toBe(2);

    const lookup = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${sonarr.id}/lookup?term=severance`
    });
    expect(lookup.statusCode).toBe(200);
    const candidate = lookup.json().find((result: { alreadyAdded: boolean }) => !result.alreadyAdded);
    expect(candidate).toBeTruthy();

    const options = await authed(test.app, cookie, { method: 'GET', url: `/api/services/${sonarr.id}/options` });
    expect(options.json().qualityProfiles).toHaveLength(2);

    const add = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/add`,
      payload: {
        lookupId: candidate.lookupId,
        qualityProfileId: 1,
        rootFolderPath: '/mnt/media/tv',
        monitored: true,
        search: true,
        seasonNumbers: [1]
      }
    });
    expect(add.statusCode).toBe(200);
    expect(add.json().message).toContain('Added series');
    expect(mock.state.addedSeries.at(-1)!.addOptions).toMatchObject({ monitor: 'none' });

    const after = await authed(test.app, cookie, { method: 'GET', url: `/api/library?serviceId=${sonarr.id}` });
    expect(after.json().total).toBe(3);

    const monitoredAdd = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/add`,
      payload: {
        lookupId: candidate.lookupId,
        qualityProfileId: 1,
        rootFolderPath: '/mnt/media/tv',
        monitor: 'future',
        search: false
      }
    });
    expect(monitoredAdd.statusCode).toBe(200);
    expect(mock.state.addedSeries.at(-1)!.addOptions).toMatchObject({ monitor: 'future' });
    expect(mock.state.addedSeries.at(-1)!.monitored).toBe(true);

    const invalidMonitor = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sonarr.id}/add`,
      payload: {
        lookupId: candidate.lookupId,
        qualityProfileId: 1,
        rootFolderPath: '/mnt/media/tv',
        monitor: 'everything'
      }
    });
    expect(invalidMonitor.statusCode).toBe(400);
  });

  it('rejects library actions on a download client', async () => {
    const response = await authed(test.app, cookie, {
      method: 'GET',
      url: `/api/services/${qbittorrent.id}/library/1`
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('not_library_service');
  });
});

describe('downloads', () => {
  it('aggregates torrent and Usenet queues and applies actions upstream', async () => {
    const downloads = await authed(test.app, cookie, { method: 'GET', url: '/api/downloads' });
    expect(downloads.statusCode).toBe(200);
    const data = downloads.json();
    expect(data.clients).toHaveLength(2);
    expect(data.items).toHaveLength(5);
    expect(data.errors).toEqual([]);
    expect(data.clients.find((client: { serviceType: string }) => client.serviceType === 'qbittorrent').statusCounts).toMatchObject({
      downloading: 1,
      seeding: 1,
      paused: 1,
      queued: 0
    });
    expect(data.clients.find((client: { serviceType: string }) => client.serviceType === 'sabnzbd').statusCounts).toMatchObject({
      downloading: 1,
      queued: 1
    });

    const pause = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${qbittorrent.id}/downloads`,
      payload: { action: 'pause', hashes: ['abc123'] }
    });
    expect(pause.statusCode).toBe(200);
    expect(mock.state.torrents.find((torrent) => torrent.hash === 'abc123')!.state).toBe('pausedDL');

    const remove = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sabnzbd.id}/downloads`,
      payload: { action: 'delete', hashes: ['SABnzbd_nzo_2'], deleteFiles: true }
    });
    expect(remove.statusCode).toBe(200);
    expect(mock.state.sabSlots).toHaveLength(1);

    const unsupported = await authed(test.app, cookie, {
      method: 'POST',
      url: `/api/services/${sabnzbd.id}/downloads`,
      payload: { action: 'recheck', hashes: ['SABnzbd_nzo_1'] }
    });
    expect(unsupported.statusCode).toBe(400);
  });
});

describe('household access control', () => {
  it('grants members only their services and blocks owner-only settings', async () => {
    const created = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/users',
      payload: { username: 'alex', displayName: 'Alex', password: 'another-good-password' }
    });
    expect(created.statusCode).toBe(200);
    const memberId = created.json().user.id as string;

    const grants = await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/users/${memberId}/grants`,
      payload: { serviceIds: [sonarr.id] }
    });
    expect(grants.statusCode).toBe(200);

    const memberCookie = await login(test.app, 'alex', 'another-good-password');
    const services = await authed(test.app, memberCookie, { method: 'GET', url: '/api/services' });
    expect(services.json()).toHaveLength(1);
    expect(services.json()[0].id).toBe(sonarr.id);

    const library = await authed(test.app, memberCookie, { method: 'GET', url: '/api/library' });
    expect(library.json().total).toBe(2);
    expect(library.json().items.every((item: { serviceType: string }) => item.serviceType === 'sonarr')).toBe(true);

    const dashboard = await authed(test.app, memberCookie, { method: 'GET', url: '/api/dashboard' });
    expect(dashboard.json().services).toHaveLength(1);

    const forbidden = await authed(test.app, memberCookie, {
      method: 'POST',
      url: '/api/services',
      payload: { name: 'Nope', type: 'sonarr', baseUrl: `${mock.url}/sonarr`, apiKey: 'x' }
    });
    expect(forbidden.statusCode).toBe(403);

    const hidden = await authed(test.app, memberCookie, {
      method: 'GET',
      url: `/api/services/${radarr.id}/library/1`
    });
    expect(hidden.statusCode).toBe(404);
  });

  it('revokes all access when grants are cleared', async () => {
    const created = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/users',
      payload: { username: 'sam', displayName: 'Sam', password: 'another-good-password' }
    });
    const memberId = created.json().user.id as string;
    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/users/${memberId}/grants`,
      payload: { serviceIds: [sonarr.id, radarr.id] }
    });
    const memberCookie = await login(test.app, 'sam', 'another-good-password');
    expect((await authed(test.app, memberCookie, { method: 'GET', url: '/api/services' })).json()).toHaveLength(2);
    await authed(test.app, cookie, {
      method: 'PUT',
      url: `/api/users/${memberId}/grants`,
      payload: { serviceIds: [] }
    });
    expect((await authed(test.app, memberCookie, { method: 'GET', url: '/api/services' })).json()).toHaveLength(0);
  });
});

describe('push subscriptions', () => {
  it('stores and removes a device subscription without requiring a real push service', async () => {
    const config = await authed(test.app, cookie, { method: 'GET', url: '/api/push' });
    expect(config.statusCode).toBe(200);
    expect(config.json().publicKey.length).toBeGreaterThan(20);
    expect(config.json().subscriptions).toBe(0);

    const testPush = await authed(test.app, cookie, { method: 'POST', url: '/api/push/test' });
    expect(testPush.statusCode).toBe(400);
    expect(testPush.json().error.code).toBe('no_subscription');

    const privatePush = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/push/subscribe',
      payload: {
        endpoint: 'https://169.254.169.254/latest/meta-data',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' }
      }
    });
    expect(privatePush.statusCode).toBe(400);

    const subscribe = await authed(test.app, cookie, {
      method: 'POST',
      url: '/api/push/subscribe',
      payload: {
        endpoint: 'https://push.example.test/subscription/1',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' }
      }
    });
    expect(subscribe.statusCode).toBe(200);
    expect((await authed(test.app, cookie, { method: 'GET', url: '/api/push' })).json().subscriptions).toBe(1);

    const unsubscribe = await authed(test.app, cookie, {
      method: 'DELETE',
      url: '/api/push/subscribe',
      payload: { endpoint: 'https://push.example.test/subscription/1' }
    });
    expect(unsubscribe.statusCode).toBe(200);
    expect((await authed(test.app, cookie, { method: 'GET', url: '/api/push' })).json().subscriptions).toBe(0);
  });
});
