import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Db } from '../src/server/db';
import { Store, type ServiceRecord } from '../src/server/store';
import { createServiceAdapter } from '../src/server/services/factory';
import { clearBeszelSessionCache } from '../src/server/adapters/beszel';
import { parseUptimeKumaBaseUrl } from '../src/server/adapters/uptime-kuma';
import { MfaRequiredError } from '../src/server/errors';
import {
  BESZEL_EMAIL,
  BESZEL_MFA_EMAIL,
  BESZEL_OTP_CODE,
  BESZEL_PASSWORD,
  startMockUpstream,
  type MockUpstream
} from '../src/server/testing/mock-upstream';
import type { ServiceInput } from '../src/shared/types';

let mock: MockUpstream;

beforeAll(async () => {
  mock = await startMockUpstream();
});

afterAll(async () => {
  await mock.close();
});

function setup(type: ServiceInput['type'], extra: Partial<ServiceInput> = {}) {
  const db = new Db(':memory:');
  const store = new Store(db, randomBytes(32));
  const input: ServiceInput = {
    name: `${type} test`,
    type,
    baseUrl: `${mock.url}/${type === 'qbittorrent' ? 'qbit' : type === 'sabnzbd' ? 'sab' : type}`,
    ...(type === 'qbittorrent' || type === 'grimmory' || type === 'beszel'
      ? { username: type === 'beszel' ? BESZEL_EMAIL : 'admin', password: 'adminadmin' }
      : { apiKey: 'test-api-key' }),
    ...extra
  };
  const service = store.createService(input);
  const adapter = createServiceAdapter(store, service);
  return { db, store, service, adapter };
}

describe('Sonarr adapter', () => {
  it('reports health, queue, missing episodes and recent activity for the integration view', async () => {
    const { adapter } = setup('sonarr');
    const integration = await adapter.integration!();
    expect(integration.metrics).toEqual([
      { label: 'Series', value: '2' },
      { label: 'Missing', value: '3' },
      { label: 'Monitored', value: '1' },
      { label: 'On disk', value: '113.6 GB' }
    ]);
    expect(integration.sections.find((section) => section.title === 'Health')!.items).toEqual([
      {
        title: 'IndexerCheck',
        subtitle: 'Indexers are unavailable due to failures',
        status: 'Warning',
        tone: 'warn'
      }
    ]);
    expect(integration.sections.find((section) => section.title === 'Queue')!.items).toEqual([
      {
        title: 'Severance',
        subtitle: 'S02E01 · qBittorrent',
        status: 'Downloading',
        progress: 0.42,
        meta: '42% · 2.4 GB left',
        tone: 'info'
      }
    ]);
    expect(integration.sections.find((section) => section.title === 'Missing episodes')!.items).toEqual([
      {
        title: 'Severance',
        subtitle: '2022 · 16/19 episodes',
        meta: '3 missing',
        tone: 'warn'
      }
    ]);
    const recent = integration.sections.find((section) => section.title === 'Recently added')!;
    expect(recent.items.map((item) => item.title)).toEqual(['Severance', 'Andor']);
    expect(recent.items[0]).toMatchObject({
      subtitle: '2022 · 16/19 episodes',
      meta: expect.any(String)
    });
    expect(integration.sections.find((section) => section.title === 'Root folders')!.items).toEqual([
      { title: '/mnt/media/tv', subtitle: '1.4 TB free' }
    ]);
    expect(integration.details).toEqual(['linux']);
    expect(integration.sections.some((section) => section.title === 'Server')).toBe(false);
  });

  it('connects and normalizes the series library with real counts', async () => {
    const { adapter } = setup('sonarr');
    const ping = await adapter.ping();
    expect(ping).toMatchObject({ appName: 'Sonarr', version: '4.0.12.2822' });
    const library = await adapter.library!();
    expect(library).toHaveLength(2);
    const severance = library.find((item) => item.title === 'Severance')!;
    expect(severance.stats).toEqual({ total: 19, have: 16, missing: 3, sizeBytes: 72_000_000_000 });
    expect(severance.tvdbId).toBe(371980);
    expect(severance.releaseDate).toBe('2022-02-18');
    expect(severance.poster).toContain('image.tmdb.org');
    expect(severance.monitored).toBe(true);
    expect(severance.kind).toBe('series');
  });

  it('returns calendar entries in the requested window and full season detail', async () => {
    const { adapter } = setup('sonarr');
    const entries = await adapter.calendar!(
      new Date(Date.now() - 7 * 86_400_000).toISOString(),
      new Date(Date.now() + 35 * 86_400_000).toISOString()
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]!.title).toBe('Severance');
    expect(entries.some((entry) => entry.seasonNumber === 2)).toBe(true);
    const detail = await adapter.item!(1);
    expect(detail.seasons).toHaveLength(2);
    expect(detail.seasons![1]).toMatchObject({ seasonNumber: 2, episodeCount: 10, episodeFileCount: 7 });
  });

  it('looks up, adds, monitors, searches, grabs a release and removes a series', async () => {
    const { adapter, store, service } = setup('sonarr');
    const results = await adapter.lookup!('severance');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0]!.alreadyAdded).toBe(true);
    const fresh = results.find((result) => !result.alreadyAdded)!;
    expect(fresh.title).toBe('Severance: The Studio');

    const options = await adapter.addOptions!();
    expect(options.rootFolders[0]!.path).toBe('/mnt/media/tv');
    expect(options.qualityProfiles.map((profile) => profile.name)).toEqual(['HD-1080p', 'Ultra-HD']);

    const added = await adapter.add!({
      lookupId: fresh.lookupId,
      qualityProfileId: 1,
      rootFolderPath: '/mnt/media/tv',
      monitored: true,
      search: true,
      seasonNumbers: [1]
    });
    expect(added.message).toContain('Added series');
    expect(mock.state.addedSeries.at(-1)).toMatchObject({
      title: 'Severance: The Studio',
      qualityProfileId: 1,
      rootFolderPath: '/mnt/media/tv',
      monitored: true
    });
    expect(mock.state.addedSeries.at(-1)!.addOptions).toMatchObject({
      monitor: 'none',
      searchForMissingEpisodes: true
    });
    expect(mock.state.addedSeries.at(-1)!.seasons).toMatchObject([
      { seasonNumber: 1, monitored: true },
      { seasonNumber: 2, monitored: false }
    ]);

    const monitorSeason = await adapter.add!({
      lookupId: fresh.lookupId,
      qualityProfileId: 1,
      rootFolderPath: '/mnt/media/tv',
      monitored: true,
      search: false,
      monitor: 'firstSeason'
    });
    expect(monitorSeason.message).toContain('Added series');
    expect(mock.state.addedSeries.at(-1)!.addOptions).toMatchObject({ monitor: 'firstSeason' });
    expect(mock.state.addedSeries.at(-1)!.seasons).toMatchObject([
      { seasonNumber: 1, monitored: true },
      { seasonNumber: 2, monitored: false }
    ]);

    await adapter.setMonitored!(2, true);
    expect(mock.state.series.find((series) => series.id === 2)!.monitored).toBe(true);

    await adapter.setMonitored!(1, false, 2);
    const updated = mock.state.series.find((series) => series.id === 1)!;
    expect((updated.seasons as { seasonNumber: number; monitored: boolean }[])[1]!.monitored).toBe(false);
    expect(updated.monitored).toBe(true);

    await adapter.searchMissing!(1);
    await adapter.searchMissing!(1, 2);
    expect(mock.state.commands.slice(-2)).toEqual([
      expect.objectContaining({ name: 'SeriesSearch', seriesId: 1 }),
      expect.objectContaining({ name: 'SeasonSearch', seriesId: 1, seasonNumber: 2 })
    ]);

    const releases = await adapter.releases!({ seriesId: 1 });
    expect(releases).toHaveLength(2);
    expect(releases[1]!.rejected).toBe(true);
    await adapter.grab!({ guid: releases[0]!.guid, indexerId: releases[0]!.indexerId });
    expect(mock.state.grabs.at(-1)).toMatchObject({ guid: 'release-1', indexerId: 1 });

    const removed = await adapter.remove!(2, true);
    expect(removed.message).toContain('files');
    expect(mock.state.series.some((series) => series.id === 2)).toBe(false);

    expect(store.getServiceSecrets(service.id).apiKey).toBe('test-api-key');
  });
});

describe('Radarr adapter', () => {
  it('reports health, queue, missing movies and recent activity for the integration view', async () => {
    const { adapter } = setup('radarr');
    const integration = await adapter.integration!();
    expect(integration.metrics).toEqual([
      { label: 'Movies', value: '2' },
      { label: 'Missing', value: '1' },
      { label: 'Monitored', value: '1' },
      { label: 'On disk', value: '14.0 GB' }
    ]);
    const health = integration.sections.find((section) => section.title === 'Health')!;
    expect(health.empty).toBe('No Radarr health issues.');
    expect(health.items).toEqual([]);
    expect(integration.sections.find((section) => section.title === 'Queue')!.items).toEqual([
      {
        title: 'Sinners',
        subtitle: 'SABnzbd',
        status: 'Queued',
        progress: 0,
        meta: '0% · 4.0 GB left',
        tone: 'info'
      }
    ]);
    expect(integration.sections.find((section) => section.title === 'Missing movies')!.items).toEqual([
      {
        title: 'Sinners',
        subtitle: '2025',
        status: 'Unmonitored',
        meta: 'Missing',
        tone: 'warn'
      }
    ]);
    const recent = integration.sections.find((section) => section.title === 'Recently added')!;
    expect(recent.items.map((item) => item.title)).toEqual(['Sinners', 'Dune: Part Two']);
    expect(recent.items[1]).toMatchObject({
      subtitle: '2024 · Bluray-1080p',
      meta: expect.any(String)
    });
    expect(integration.sections.find((section) => section.title === 'Root folders')!.items).toEqual([
      { title: '/mnt/media/movies', subtitle: '1.4 TB free' }
    ]);
    expect(integration.details).toEqual(['linux']);
    expect(integration.sections.some((section) => section.title === 'Server')).toBe(false);
  });

  it('connects, normalizes movies and supports calendar, lookup, add, monitor and remove', async () => {
    const { adapter } = setup('radarr');
    expect(await adapter.ping()).toMatchObject({ appName: 'Radarr', version: '5.14.0.9383' });
    const library = await adapter.library!();
    expect(library).toHaveLength(2);
    const dune = library.find((item) => item.title === 'Dune: Part Two')!;
    expect(dune.tmdbId).toBe(693134);
    expect(dune.stats).toMatchObject({ total: 1, have: 1, missing: 0 });
    expect(dune.quality).toBe('Bluray-1080p');

    const expectedDigital = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect(dune.releaseDate).toBe(expectedDigital);
    const calendar = await adapter.calendar!(
      new Date(Date.now() - 7 * 86_400_000).toISOString(),
      new Date(Date.now() + 35 * 86_400_000).toISOString()
    );
    expect(calendar).toHaveLength(2);

    const duneEntry = calendar.find((entry) => entry.title === 'Dune: Part Two')!;
    expect(duneEntry.date).toBe(expectedDigital);
    expect(duneEntry.dateKind).toBe('digital');
    expect(duneEntry.releaseDate).toBe(expectedDigital);

    const lookup = await adapter.lookup!('');
    expect(lookup[0]!.alreadyAdded).toBe(true);
    const fresh = lookup.find((result) => !result.alreadyAdded)!;
    const added = await adapter.add!({
      lookupId: fresh.lookupId,
      qualityProfileId: 1,
      rootFolderPath: '/mnt/media/movies',
      monitored: false,
      search: false
    });
    expect(added.message).toContain('Added movie');
    expect(mock.state.addedMovies.at(-1)).toMatchObject({ title: 'Sinners: Extended', monitored: false });

    await adapter.setMonitored!(1, false);
    expect(mock.state.movies.find((movie) => movie.id === 1)!.monitored).toBe(false);
    await adapter.searchMissing!(1);
    expect(mock.state.commands.at(-1)).toMatchObject({ name: 'MoviesSearch', movieIds: [1] });

    const releases = await adapter.releases!({ movieId: 1 });
    expect(releases[0]!.quality).toBe('WEBDL-1080p');
    await adapter.grab!({ guid: releases[0]!.guid, indexerId: releases[0]!.indexerId });
    expect(mock.state.grabs.length).toBeGreaterThan(0);

    await adapter.remove!(2, false);
    expect(mock.state.movies.some((movie) => movie.id === 2)).toBe(false);
  });

  it('keeps cinema releases out of Missing until the Radarr release date passes', async () => {
    const { adapter } = setup('radarr');
    const now = Date.now();
    const pastCinema = new Date(now - 5 * 86_400_000).toISOString().slice(0, 10);
    const explicitRelease = new Date(now + 60 * 86_400_000).toISOString().slice(0, 10);
    const cinemaPlus90 = new Date(now + 85 * 86_400_000).toISOString().slice(0, 10);
    mock.state.movies.push(
      {
        id: 98,
        title: 'Cinema Only',
        monitored: true,
        hasFile: false,
        status: 'inCinemas',
        minimumAvailability: 'released',
        inCinemas: `${pastCinema}T00:00:00Z`,
        releaseDate: `${explicitRelease}T00:00:00Z`,
        images: []
      },
      {
        id: 99,
        title: 'Cinema Without Release Date',
        monitored: true,
        hasFile: false,
        status: 'inCinemas',
        minimumAvailability: 'released',
        inCinemas: `${pastCinema}T00:00:00Z`,
        images: []
      }
    );
    try {
      const calendar = await adapter.calendar!(
        new Date(now - 7 * 86_400_000).toISOString(),
        new Date(now + 35 * 86_400_000).toISOString()
      );
      expect(calendar.find((entry) => entry.title === 'Cinema Only')).toMatchObject({
        date: pastCinema,
        dateKind: 'cinemas',
        releaseDate: explicitRelease
      });
      expect(calendar.find((entry) => entry.title === 'Cinema Without Release Date')).toMatchObject({
        date: pastCinema,
        dateKind: 'cinemas',
        releaseDate: cinemaPlus90
      });
      const library = await adapter.library!();
      expect(library.find((item) => item.title === 'Cinema Only')).toMatchObject({
        releaseDate: explicitRelease
      });
      expect(library.find((item) => item.title === 'Cinema Without Release Date')).toMatchObject({
        releaseDate: cinemaPlus90
      });
    } finally {
      mock.state.movies.splice(-2, 2);
    }
  });

  it('uses the minimum availability date for library release dates and tracked missing', async () => {
    const { adapter } = setup('radarr');
    const now = Date.now();
    const pastCinema = new Date(now - 5 * 86_400_000).toISOString().slice(0, 10);
    const futureDigital = new Date(now + 40 * 86_400_000).toISOString().slice(0, 10);
    mock.state.movies.push(
      {
        id: 100,
        title: 'In Cinemas Now',
        monitored: true,
        hasFile: false,
        status: 'inCinemas',
        minimumAvailability: 'inCinemas',
        inCinemas: `${pastCinema}T00:00:00Z`,
        digitalRelease: `${futureDigital}T00:00:00Z`,
        images: []
      },
      {
        id: 101,
        title: 'Coming Later',
        monitored: true,
        hasFile: false,
        status: 'released',
        digitalRelease: `${futureDigital}T00:00:00Z`,
        images: []
      }
    );
    try {
      const library = await adapter.library!();
      expect(library.find((item) => item.title === 'In Cinemas Now')).toMatchObject({
        releaseDate: pastCinema,
        trackedStats: { total: 1, have: 0, missing: 1 }
      });
      expect(library.find((item) => item.title === 'Coming Later')).toMatchObject({
        releaseDate: futureDigital,
        trackedStats: { total: 0, have: 0, missing: 0 }
      });
    } finally {
      mock.state.movies.splice(-2, 2);
    }
  });
});

describe('Seerr adapter', () => {
  it('reports request metrics and recent request showcase', async () => {
    const { adapter } = setup('seerr');
    expect(await adapter.ping()).toEqual({ appName: 'Seerr', version: '3.5.0' });
    expect(await adapter.overview()).toEqual([
      { label: 'Pending', value: '1' },
      { label: 'Processing', value: '1' },
      { label: 'Available', value: '2' },
      { label: 'Requests', value: '6' }
    ]);
    const integration = await adapter.integration!();
    expect(integration.metrics).toHaveLength(4);
    const requests = integration.sections.find((section) => section.title === 'Recent requests')!;
    expect(requests.items).toHaveLength(3);
    expect(requests).toMatchObject({ total: 6, variant: 'requests' });
    expect(requests.items[0]).toMatchObject({
      title: 'Sinners',
      subtitle: 'Demo Owner',
      status: 'Pending',
      tone: 'warn'
    });
    expect(integration.sections.some((section) => section.title === 'Server')).toBe(false);
    expect(requests.items[0]!.actions?.map((action) => action.action)).toEqual(['approve', 'decline']);
    expect(await adapter.requestAction!(101, 'approve')).toEqual({ message: 'Request approved' });
    expect(await adapter.requestAction!(101, 'decline')).toEqual({ message: 'Request declined' });
  });
});

describe('Jellyfin adapter', () => {
  it('reports library counts, active sessions and server health', async () => {
    const { adapter } = setup('jellyfin');
    expect(await adapter.ping()).toEqual({ appName: 'Jellyfin', version: '10.10.7' });
    expect(await adapter.overview()).toEqual([
      { label: 'Active streams', value: '1' },
      { label: 'Movies', value: '24' },
      { label: 'Series', value: '8' },
      { label: 'Episodes', value: '312' }
    ]);
    expect(await adapter.watched!()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'movie', title: 'Dune: Part Two', tmdbId: 693134 }),
        expect.objectContaining({ kind: 'series', title: 'Severance', tvdbId: 371980 })
      ])
    );
    const integration = await adapter.integration!();
    expect(integration.metrics).toEqual([
      { label: 'Active streams', value: '1' },
      { label: 'Movies', value: '24' },
      { label: 'Series', value: '8' },
      { label: 'Episodes', value: '312' }
    ]);
    const sessions = integration.sections.find((section) => section.title === 'Active sessions')!;
    expect(sessions.items).toHaveLength(2);
    expect(sessions.items[0]).toMatchObject({
      id: 'session-1',
      title: 'Dune: Part Two',
      status: 'Playing',
      tone: 'info'
    });
    expect(sessions.items[1]).toMatchObject({
      id: 'session-2',
      title: 'Severance',
      status: 'Paused',
      tone: 'warn'
    });
    expect(integration.details).toEqual(['Linux']);
    expect(integration.sections.some((section) => section.title === 'Server')).toBe(false);
  });
});

describe('Beszel adapter', () => {
  async function signInWithMfa(store: Store, service: ServiceRecord) {
    const challenge = createServiceAdapter(store, service, store.getServiceSecrets(service.id), {
      mfa: { requestOtp: true }
    });
    const error = await challenge.ping().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MfaRequiredError);
    const { otpId } = (error as MfaRequiredError).challenge;
    const verified = createServiceAdapter(store, service, store.getServiceSecrets(service.id), {
      mfa: { requestOtp: true, code: BESZEL_OTP_CODE, otpId }
    });
    expect(await verified.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
  }

  it('reports systems, container health and resource attention', async () => {
    const { adapter } = setup('beszel');
    expect(await adapter.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(await adapter.overview()).toEqual([
      { label: 'Systems up', value: '2/3' },
      { label: 'Avg system CPU', value: '59%' },
      { label: 'Avg system memory', value: '66%' },
      { label: 'Containers', value: '4/5' }
    ]);

    const integration = await adapter.integration!();
    expect(integration.metrics).toHaveLength(4);

    const attention = integration.sections.find((section) => section.title === 'Attention')!;
    expect(attention).toMatchObject({ variant: 'alerts', total: 3 });
    expect(attention.items.map((item) => [item.title, item.status])).toEqual([
      ['backup-box', 'Down'],
      ['old-importer', 'Unhealthy'],
      ['gpu-rig', 'Under load']
    ]);

    const systems = integration.sections.find((section) => section.title === 'Systems')!;
    expect(systems).toMatchObject({ variant: 'cards', total: 3 });
    expect(systems.items).toHaveLength(3);
    expect(systems.items.find((item) => item.title === 'media-server')).toMatchObject({
      subtitle: 'linux · up 3d 4h',
      status: 'Online',
      meta: 'CPU 24% · RAM 61% · Disk 48% · Load 0.82',
      tone: 'ok'
    });
    expect(systems.items.find((item) => item.title === 'gpu-rig')).toMatchObject({
      status: 'Under load',
      tone: 'warn'
    });

    const containers = integration.sections.find((section) => section.title === 'Busiest containers')!;
    expect(containers.items).toHaveLength(5);
    expect(containers.items[0]).toMatchObject({
      title: 'jellyfin',
      subtitle: 'media-server · Up 3 days',
      meta: 'CPU 16.8% · 2.0 GB',
      tone: 'ok'
    });
    expect(containers.items.find((item) => item.title === 'sonarr')?.meta).toContain('Update available');
    expect(containers.items.find((item) => item.title === 'paused-test')?.tone).toBe('warn');
  });

  it('reuses the session token and signs in again after it is rejected', async () => {
    const { adapter } = setup('beszel');
    const loginsBefore = mock.state.beszelLogins;
    expect(await adapter.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);
    expect(await adapter.overview()).toHaveLength(4);
    expect((await adapter.integration!()).metrics).toHaveLength(4);
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);

    mock.state.beszelTokens = [];
    expect(await adapter.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(mock.state.beszelLogins).toBe(loginsBefore + 2);
  });

  it('rejects wrong credentials without exposing the password', async () => {
    const { adapter } = setup('beszel', { password: 'wrong-password' });
    const error = await adapter.ping().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/rejected the email or password/i);
    expect((error as Error).message).not.toContain('wrong-password');
  });

  it('keeps existing API-key connections working', async () => {
    const { adapter } = setup('beszel', {
      username: undefined,
      password: undefined,
      apiKey: 'test-api-key'
    });
    const loginsBefore = mock.state.beszelLogins;
    expect(await adapter.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(mock.state.beszelLogins).toBe(loginsBefore);
    expect(await adapter.overview()).toHaveLength(4);
  });

  it('requires a password instead of falling back to an API key when an email is saved', () => {
    expect(() =>
      setup('beszel', {
        username: BESZEL_EMAIL,
        password: undefined,
        apiKey: 'test-api-key'
      })
    ).toThrow(/password is required/i);
  });

  it('requires an interactive MFA challenge and never requests codes from background checks', async () => {
    const { adapter, store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    await expect(adapter.ping()).rejects.toThrow(/multi-factor authentication code/i);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore);

    const interactive = createServiceAdapter(store, service, store.getServiceSecrets(service.id), {
      mfa: { requestOtp: true }
    });
    const error = await interactive.ping().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MfaRequiredError);
    expect((error as MfaRequiredError).challenge).toEqual({ otpId: mock.state.beszelOtpId });
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
  });

  it('completes MFA sign-in with the emailed code and reuses the session', async () => {
    const { store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    const loginsBefore = mock.state.beszelLogins;
    const interactive = createServiceAdapter(store, service, store.getServiceSecrets(service.id), {
      mfa: { requestOtp: true }
    });
    const error = await interactive.ping().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MfaRequiredError);
    const { otpId } = (error as MfaRequiredError).challenge;

    const wrongCode = createServiceAdapter(store, service, store.getServiceSecrets(service.id), {
      mfa: { requestOtp: true, code: '000000', otpId }
    });
    await expect(wrongCode.ping()).rejects.toThrow(/rejected the MFA code/i);
    expect(mock.state.beszelLogins).toBe(loginsBefore);

    const verified = createServiceAdapter(store, service, store.getServiceSecrets(service.id), {
      mfa: { requestOtp: true, code: BESZEL_OTP_CODE, otpId }
    });
    expect(await verified.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);

    const background = createServiceAdapter(store, service);
    expect(await background.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(await background.overview()).toHaveLength(4);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);
  });

  it('persists MFA sessions encrypted across gateway restarts', async () => {
    const { db, store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    const loginsBefore = mock.state.beszelLogins;
    const refreshesBefore = mock.state.beszelRefreshes;
    await signInWithMfa(store, service);
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);

    const persisted = store.getServiceSecrets(service.id).sessionToken;
    expect(persisted).toBeTruthy();
    const parsed = JSON.parse(persisted!) as { token: string; expiresAt: number };
    expect(parsed.token).toEqual(expect.any(String));
    expect(parsed.expiresAt).toEqual(expect.any(Number));
    const rawRows = db.all<{ name: string; value: string }>(
      'SELECT name, value FROM service_secrets WHERE service_id = ?',
      service.id
    );
    const rawSession = rawRows.find((row) => row.name === 'session_token')!.value;
    expect(rawSession).not.toContain(parsed.token);
    expect(rawSession).not.toContain(BESZEL_PASSWORD);
    expect(rawSession).not.toContain(BESZEL_OTP_CODE);

    clearBeszelSessionCache();
    const restarted = createServiceAdapter(store, service);
    expect(await restarted.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect((await restarted.integration!()).metrics).toHaveLength(4);
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
    expect(mock.state.beszelRefreshes).toBe(refreshesBefore);
  });

  it('refreshes a persisted MFA session before expiry without requesting another code', async () => {
    const { store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    const loginsBefore = mock.state.beszelLogins;
    const refreshesBefore = mock.state.beszelRefreshes;
    mock.state.beszelTokenTtlSeconds = 60;
    let firstToken = '';
    try {
      await signInWithMfa(store, service);
      firstToken = (JSON.parse(store.getServiceSecrets(service.id).sessionToken!) as { token: string }).token;
    } finally {
      mock.state.beszelTokenTtlSeconds = 3600;
    }
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);

    clearBeszelSessionCache();
    const restarted = createServiceAdapter(store, service);
    expect(await restarted.overview()).toHaveLength(4);
    expect(await restarted.ping()).toEqual({ appName: 'Beszel', version: '0.21.2' });
    expect(mock.state.beszelRefreshes).toBe(refreshesBefore + 1);
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);

    const refreshedToken = (JSON.parse(store.getServiceSecrets(service.id).sessionToken!) as { token: string }).token;
    expect(refreshedToken).not.toBe(firstToken);
    expect(mock.state.beszelTokens).toContain(refreshedToken);
    expect(mock.state.beszelTokens).not.toContain(firstToken);
  });

  it('clears a rejected persisted MFA session and requires a fresh code', async () => {
    const { store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    const loginsBefore = mock.state.beszelLogins;
    await signInWithMfa(store, service);
    const token = (JSON.parse(store.getServiceSecrets(service.id).sessionToken!) as { token: string }).token;

    clearBeszelSessionCache();
    mock.state.beszelTokens = mock.state.beszelTokens.filter((value) => value !== token);
    const restarted = createServiceAdapter(store, service);
    await expect(restarted.ping()).rejects.toThrow(/multi-factor authentication code/i);
    expect(store.getServiceSecrets(service.id).sessionToken).toBeUndefined();
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
    expect(mock.state.beszelLogins).toBe(loginsBefore + 1);
  });

  it('clears an expired persisted MFA session and requires a fresh code', async () => {
    const { store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    mock.state.beszelTokenTtlSeconds = 25;
    try {
      await signInWithMfa(store, service);
    } finally {
      mock.state.beszelTokenTtlSeconds = 3600;
    }
    expect(store.getServiceSecrets(service.id).sessionToken).toBeTruthy();

    clearBeszelSessionCache();
    const restarted = createServiceAdapter(store, service);
    await expect(restarted.ping()).rejects.toThrow(/multi-factor authentication code/i);
    expect(store.getServiceSecrets(service.id).sessionToken).toBeUndefined();
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
  });

  it('falls back to password sign-in when refreshing a persisted MFA session is rejected', async () => {
    const { store, service } = setup('beszel', {
      username: BESZEL_MFA_EMAIL,
      password: BESZEL_PASSWORD
    });
    const otpBefore = mock.state.beszelOtpRequests;
    const refreshesBefore = mock.state.beszelRefreshes;
    mock.state.beszelTokenTtlSeconds = 60;
    try {
      await signInWithMfa(store, service);
    } finally {
      mock.state.beszelTokenTtlSeconds = 3600;
    }
    const token = (JSON.parse(store.getServiceSecrets(service.id).sessionToken!) as { token: string }).token;

    clearBeszelSessionCache();
    mock.state.beszelTokens = mock.state.beszelTokens.filter((value) => value !== token);
    const restarted = createServiceAdapter(store, service);
    await expect(restarted.ping()).rejects.toThrow(/multi-factor authentication code/i);
    expect(store.getServiceSecrets(service.id).sessionToken).toBeUndefined();
    expect(mock.state.beszelRefreshes).toBe(refreshesBefore);
    expect(mock.state.beszelOtpRequests).toBe(otpBefore + 1);
  });
});

describe('Uptime Kuma adapter', () => {
  it('parses hub and status page URLs into an API base and slug', () => {
    expect(parseUptimeKumaBaseUrl('http://192.168.1.10:3001')).toEqual({
      apiBase: 'http://192.168.1.10:3001',
      slug: 'default'
    });
    expect(parseUptimeKumaBaseUrl('http://192.168.1.10:3001/status/Default')).toEqual({
      apiBase: 'http://192.168.1.10:3001',
      slug: 'default'
    });
    expect(parseUptimeKumaBaseUrl('https://example.com/uptime/status/ops')).toEqual({
      apiBase: 'https://example.com/uptime',
      slug: 'ops'
    });
    expect(parseUptimeKumaBaseUrl('https://example.com/uptime/status')).toEqual({
      apiBase: 'https://example.com/uptime',
      slug: 'default'
    });
  });

  it('reports monitor status, uptime, response times, incidents and maintenance', async () => {
    const { adapter } = setup('uptime-kuma');
    expect(await adapter.ping()).toEqual({ appName: 'Uptime Kuma' });
    expect(await adapter.overview()).toEqual([
      { label: 'Monitors up', value: '2/5' },
      { label: 'Down', value: '1' },
      { label: 'Avg ping', value: '114 ms' },
      { label: '24h uptime', value: '95.8%' }
    ]);

    const integration = await adapter.integration!();
    expect(integration.metrics).toHaveLength(4);

    const attention = integration.sections.find((section) => section.title === 'Attention')!;
    expect(attention).toMatchObject({ variant: 'alerts', total: 2 });
    expect(attention.items.map((item) => [item.title, item.status])).toEqual([
      ['Nightly backup', 'Down'],
      ['DNS resolver', 'Pending']
    ]);

    const monitors = integration.sections.find((section) => section.title === 'Monitors')!;
    expect(monitors).toMatchObject({ variant: 'cards', total: 5 });
    expect(monitors.items).toHaveLength(5);
    expect(monitors.items.find((item) => item.title === 'Website')).toMatchObject({
      subtitle: 'Core · HTTP',
      status: 'Up',
      meta: '142 ms · 24h 99.95%',
      tone: 'ok'
    });
    expect(monitors.items.find((item) => item.title === 'API')).toMatchObject({
      status: 'Up',
      meta: '86 ms · 24h 99.8%',
      tone: 'ok'
    });
    expect(monitors.items.find((item) => item.title === 'DNS resolver')).toMatchObject({
      status: 'Pending',
      meta: '24h 99%',
      tone: 'warn'
    });
    expect(monitors.items.find((item) => item.title === 'Nightly backup')).toMatchObject({
      subtitle: 'Jobs · PUSH',
      status: 'Down',
      meta: '24h 80.25%',
      tone: 'error'
    });
    expect(monitors.items.find((item) => item.title === 'Database')).toMatchObject({
      subtitle: 'Jobs · PORT',
      status: 'Maintenance',
      meta: '24h 100%',
      tone: 'info'
    });

    const incidents = integration.sections.find((section) => section.title === 'Incidents')!;
    expect(incidents).toMatchObject({ variant: 'alerts', total: 1 });
    expect(incidents.items).toHaveLength(1);
    expect(incidents.items[0]).toMatchObject({
      title: 'Backup worker offline',
      subtitle: 'Nightly backups have not reported since 02:00 UTC.',
      status: 'Danger',
      tone: 'error'
    });

    const maintenance = integration.sections.find((section) => section.title === 'Maintenance')!;
    expect(maintenance).toMatchObject({ variant: 'alerts', total: 1 });
    expect(maintenance.items[0]).toMatchObject({
      title: 'Database upgrade',
      subtitle: 'Port maintenance window for the primary database.',
      status: 'SCHEDULED',
      tone: 'info'
    });
  });

  it('explains a missing status page slug', async () => {
    const { adapter } = setup('uptime-kuma', { baseUrl: `${mock.url}/uptime-kuma/status/missing` });
    await expect(adapter.ping()).rejects.toThrow(/status page not found/i);
  });
});

describe('Bazarr adapter', () => {
  it('reports wanted subtitles, providers and health', async () => {
    const { adapter } = setup('bazarr');
    expect(await adapter.ping()).toEqual({ appName: 'Bazarr', version: '1.5.1' });
    expect(await adapter.overview()).toEqual([
      { label: 'Missing movies', value: '3' },
      { label: 'Missing episodes', value: '7' },
      { label: 'Providers', value: '2' },
      { label: 'Health issues', value: '1' }
    ]);
    const integration = await adapter.integration!();
    expect(integration.sections.find((section) => section.title === 'Wanted movies')!.items[0]).toMatchObject({
      title: 'Sinners',
      subtitle: 'English, German',
      tone: 'warn'
    });
    expect(integration.sections.find((section) => section.title === 'Wanted episodes')!.items[0]).toMatchObject({
      title: 'Severance · 2x05',
      tone: 'warn'
    });
    expect(integration.sections.find((section) => section.title === 'Health')!.items[0]).toMatchObject({
      title: '/mnt/media/movies',
      subtitle: 'Folder is not accessible',
      tone: 'error'
    });
  });
});

describe('Prowlarr adapter', () => {
  it('reports indexer health and usage metrics', async () => {
    const { adapter } = setup('prowlarr');
    expect(await adapter.ping()).toEqual({ appName: 'Prowlarr', version: '1.28.0.4824' });
    expect(await adapter.overview()).toEqual([
      { label: 'Indexers', value: '3' },
      { label: 'Enabled', value: '2' },
      { label: 'Total queries', value: '1,270' },
      { label: 'Total grabs', value: '36' }
    ]);
    const integration = await adapter.integration!();
    expect(integration.sections.find((section) => section.title === 'Indexers')!.items[1]).toMatchObject({
      title: '1337x',
      subtitle: 'torrent',
      status: 'Enabled',
      tone: 'ok'
    });
    expect(integration.sections.find((section) => section.title === 'Health')!.items[1]).toMatchObject({
      title: 'TorrentLeech',
      subtitle: 'Indexer authentication failed',
      status: 'Error',
      tone: 'error'
    });
  });
});

describe('qBittorrent adapter', () => {
  it('logs in, reports transfer stats and controls torrents', async () => {
    const { adapter } = setup('qbittorrent');
    expect(await adapter.ping()).toEqual({ appName: 'qBittorrent', version: 'v5.0.3' });
    const summary = await adapter.downloadSummary!();
    expect(summary.downloadBps).toBe(12_000_000);
    expect(summary.active).toBe(2);
    expect(summary.paused).toBe(1);
    expect(summary.statusCounts).toMatchObject({
      downloading: 1,
      seeding: 1,
      paused: 1,
      queued: 0,
      checking: 0,
      error: 0,
      completed: 0,
      unknown: 0
    });
    const queue = await adapter.queue!();
    expect(queue).toHaveLength(3);
    expect(queue[0]!.status).toBe('downloading');
    expect(queue[0]!.progress).toBeCloseTo(0.42);

    await adapter.downloadAction!({ action: 'pause', hashes: ['abc123'] });
    expect(mock.state.torrents.find((torrent) => torrent.hash === 'abc123')!.state).toBe('pausedDL');
    await adapter.downloadAction!({ action: 'resume', hashes: ['abc123'] });
    expect(mock.state.torrents.find((torrent) => torrent.hash === 'abc123')!.state).toBe('downloading');
    await adapter.downloadAction!({ action: 'recheck', hashes: ['abc123'] });
    expect(mock.state.torrents.find((torrent) => torrent.hash === 'abc123')!.state).toBe('checkingDL');
    await adapter.downloadAction!({ action: 'delete', hashes: ['ghi789'], deleteFiles: true });
    expect(mock.state.torrents.some((torrent) => torrent.hash === 'ghi789')).toBe(false);
  });

  it('reports a rejected login clearly', async () => {
    const { adapter } = setup('qbittorrent', { password: 'wrong-password' });
    await expect(adapter.ping()).rejects.toThrow(/rejected the username or password/);
  });
});

describe('Audiobookshelf adapter', () => {
  it('reports library counts, audio stats and recent items', async () => {
    const { adapter } = setup('audiobookshelf');
    expect(await adapter.ping()).toEqual({ appName: 'Audiobookshelf', version: '2.39.0' });
    expect(await adapter.overview()).toEqual([
      { label: 'Libraries', value: '2' },
      { label: 'Titles', value: '15' },
      { label: 'Audio tracks', value: '86' },
      { label: 'Total duration', value: '5d 0h' }
    ]);

    const integration = await adapter.integration!();
    expect(integration.metrics).toHaveLength(4);
    const libraries = integration.sections.find((section) => section.title === 'Libraries')!;
    expect(libraries).toMatchObject({ variant: 'cards', total: 2 });
    expect(libraries.items).toEqual([
      { title: 'Audiobooks', subtitle: 'Books · 7.5 GB', meta: '12 titles' },
      { title: 'Podcasts', subtitle: 'Podcasts · 953.7 MB', meta: '3 titles' }
    ]);

    const recent = integration.sections.find((section) => section.title === 'Recently added')!;
    expect(recent.items).toHaveLength(3);
    expect(recent.items[0]).toMatchObject({
      title: 'The Way of Kings',
      subtitle: 'Brandon Sanderson · Audiobooks'
    });
    expect(recent.items[0]!.meta).toEqual(expect.any(String));
    expect(integration.sections.some((section) => section.title === 'Server')).toBe(false);
  });

  it('normalizes library items, details and artwork paths', async () => {
    const { adapter } = setup('audiobookshelf');
    const items = await adapter.library!();
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.title)).toEqual([
      'Hardcore History',
      'Project Hail Mary',
      'The Way of Kings'
    ]);
    expect(items.every((item) => item.kind === 'audiobook' && item.serviceType === 'audiobookshelf')).toBe(true);

    const wayOfKings = items.find((item) => item.title === 'The Way of Kings')!;
    expect(wayOfKings).toMatchObject({
      author: 'Brandon Sanderson',
      year: 2010,
      quality: 'Audiobook',
      hasFile: true,
      monitored: true,
      runtime: 2667,
      stats: { total: 1, have: 1, missing: 0, sizeBytes: 1_500_000_000 }
    });
    expect(wayOfKings.upstreamId).toBeGreaterThan(0);
    expect(await adapter.item!(wayOfKings.upstreamId)).toMatchObject({
      title: 'The Way of Kings',
      author: 'Brandon Sanderson'
    });
    expect(items.find((item) => item.title === 'Hardcore History')).toMatchObject({
      author: 'Dan Carlin',
      quality: 'Podcast'
    });
    expect(await adapter.imagePath!('/api/items/li_way_of_kings/cover')).toMatchObject({
      url: `${mock.url}/audiobookshelf/api/items/li_way_of_kings/cover`,
      headers: { Authorization: 'Bearer test-api-key' }
    });
  });

  it('reports a rejected API token clearly', async () => {
    const { adapter } = setup('audiobookshelf', { apiKey: 'wrong-token' });
    await expect(adapter.ping()).rejects.toThrow(/authentication failed/i);
  });
});

describe('Grimmory adapter', () => {
  it('logs in, reports library metrics and reading activity', async () => {
    const { adapter } = setup('grimmory');
    expect(await adapter.ping()).toEqual({ appName: 'Grimmory', version: '3.6.0' });
    expect(await adapter.overview()).toEqual([
      { label: 'Libraries', value: '2' },
      { label: 'Books', value: '14' },
      { label: 'Audiobooks', value: '4' },
      { label: 'Ebooks', value: '7' }
    ]);

    const integration = await adapter.integration!();
    expect(integration.metrics).toHaveLength(4);
    const libraries = integration.sections.find((section) => section.title === 'Libraries')!;
    expect(libraries).toMatchObject({ variant: 'cards', total: 2 });
    expect(libraries.items).toEqual([
      { title: 'Ebooks', subtitle: 'EPUB · PDF · AUDIOBOOK', meta: '11 books' },
      { title: 'Comics', subtitle: 'CBX', meta: '3 books' }
    ]);

    const inProgress = integration.sections.find((section) => section.title === 'In progress')!;
    expect(inProgress).toMatchObject({ variant: 'progress', total: 2 });
    expect(inProgress.items).toEqual([
      {
        title: 'The Name of the Wind',
        subtitle: 'Patrick Rothfuss',
        status: 'Reading',
        progress: 0.42,
        meta: '42%',
        tone: 'info'
      },
      {
        title: 'The Way of Kings',
        subtitle: 'Brandon Sanderson',
        status: 'Listening',
        progress: 0.64,
        meta: '64%',
        tone: 'info'
      }
    ]);

    const recent = integration.sections.find((section) => section.title === 'Recently added')!;
    expect(recent.items).toHaveLength(2);
    expect(recent.items[0]).toMatchObject({
      title: 'Project Hail Mary',
      subtitle: 'Andy Weir'
    });
    expect(integration.sections.some((section) => section.title === 'Server')).toBe(false);
  });

  it('normalizes books and audiobooks into library items and details', async () => {
    const { adapter, service } = setup('grimmory');
    const items = await adapter.library!();
    expect(items).toHaveLength(14);
    expect(items.filter((item) => item.kind === 'book')).toHaveLength(10);
    expect(items.filter((item) => item.kind === 'audiobook')).toHaveLength(4);

    const wind = items.find((item) => item.title === 'The Name of the Wind' && item.kind === 'book')!;
    expect(wind).toMatchObject({
      serviceType: 'grimmory',
      author: 'Patrick Rothfuss',
      year: 2007,
      quality: 'EPUB',
      poster: `/api/services/${service.id}/image?path=${encodeURIComponent('/api/v1/media/book/1/cover')}&v=${encodeURIComponent('2026-01-15T10:00:00Z')}`,
      hasFile: true,
      monitored: true,
      stats: { total: 1, have: 1, missing: 0, sizeBytes: 2_457_600 }
    });
    expect(wind.genres).toEqual(['Fantasy']);
    expect(wind.status).toBe('READING');
    expect(await adapter.item!(wind.upstreamId)).toMatchObject({
      title: 'The Name of the Wind',
      author: 'Patrick Rothfuss',
      kind: 'book',
      overview: 'A young arcanist recounts how he became a legend.',
      poster: wind.poster
    });
    expect(items.find((item) => item.title === 'Dune')).toMatchObject({
      kind: 'audiobook',
      author: 'Frank Herbert',
      quality: 'Audiobook',
      poster: `/api/services/${service.id}/image?path=${encodeURIComponent('/api/v1/media/book/11/audiobook-cover')}&v=${encodeURIComponent('2026-01-16T10:00:00Z')}`
    });

    expect(await adapter.imagePath!('/api/v1/media/book/1/cover')).toEqual({
      url: `${mock.url}/grimmory/api/v1/media/book/1/cover`,
      headers: { Accept: 'image/*', Authorization: 'Bearer mock-grimmory-token' }
    });
    await expect(adapter.imagePath!('/api/v1/books/1')).rejects.toThrow(/invalid image path/i);
  });

  it('reports a rejected login clearly', async () => {
    const { adapter } = setup('grimmory', { password: 'wrong-password' });
    await expect(adapter.ping()).rejects.toThrow(/rejected the username or password/);
  });
});

describe('SABnzbd adapter', () => {
  it('connects, normalizes the queue and supports pause, resume and delete', async () => {
    const { adapter } = setup('sabnzbd');
    expect(await adapter.ping()).toEqual({ appName: 'SABnzbd', version: '4.5.1' });
    const summary = await adapter.downloadSummary!();
    expect(summary.downloadBps).toBe(1_433_600);
    expect(summary.freeBytes).toBeCloseTo(820.5 * 1024 ** 3);
    expect(summary.statusCounts).toMatchObject({
      downloading: 1,
      queued: 1,
      seeding: 0,
      paused: 0,
      checking: 0,
      error: 0,
      completed: 0,
      unknown: 0
    });
    const queue = await adapter.queue!();
    expect(queue).toHaveLength(2);
    expect(queue[0]).toMatchObject({ name: 'The.Studio.S01E03.1080p.WEB-DL', status: 'downloading' });
    expect(queue[0]!.progress).toBeCloseTo(0.625);

    await adapter.downloadAction!({ action: 'pause' });
    expect(mock.state.sabPaused).toBe(true);
    await adapter.downloadAction!({ action: 'resume' });
    expect(mock.state.sabPaused).toBe(false);
    await adapter.downloadAction!({ action: 'delete', hashes: ['SABnzbd_nzo_2'], deleteFiles: true });
    expect(mock.state.sabSlots.some((slot) => slot.nzo_id === 'SABnzbd_nzo_2')).toBe(false);
    await expect(adapter.downloadAction!({ action: 'recheck', hashes: ['x'] })).rejects.toThrow(/does not support/);
    const history = await (adapter as unknown as { history: () => Promise<{ id: string; status: string }[]> }).history();
    expect(history[0]).toMatchObject({ id: 'history-1', status: 'Completed' });
  });
});
