import type {
  ActionOutcome,
  AddOptions,
  CalendarEntry,
  IntegrationItem,
  IntegrationSection,
  IntegrationSnapshot,
  IntegrationTone,
  LibraryItem,
  LibraryItemDetail,
  LibrarySeason,
  LibraryStats,
  LookupResult,
  OverviewStat,
  Release
} from '../../shared/types';
import { formatBytes, formatDate } from '../../shared/format';
import { cache, invalidateServiceCache, serviceCacheKey } from '../cache';
import { UpstreamError } from '../errors';
import { rememberLookup, recallLookup } from './lookup-cache';
import type { AddMediaInput, AdapterPing, ServiceAdapter } from './types';
import type { ServiceRecord, ServiceSecrets } from '../store';
import { requestJson, upstreamHttpError, upstreamRequest, withQuery } from './http';

interface ArrImage {
  coverType?: string;
  remoteUrl?: string;
  url?: string;
}

interface SeasonStats {
  episodeCount?: number;
  episodeFileCount?: number;
  totalEpisodeCount?: number;
  sizeOnDisk?: number;
}

interface RawSeason {
  seasonNumber: number;
  monitored: boolean;
  statistics?: SeasonStats;
}

interface RawSeries {
  id: number;
  title: string;
  year?: number;
  firstAired?: string;
  overview?: string;
  status?: string;
  monitored: boolean;
  seasons?: RawSeason[];
  statistics?: SeasonStats & { seasonCount?: number };
  images?: ArrImage[];
  network?: string;
  genres?: string[];
  added?: string;
  runtime?: number;
  tvdbId?: number;
  tmdbId?: number;
  imdbId?: string;
  titleSlug?: string;
  [key: string]: unknown;
}

interface RawMovie {
  id: number;
  title: string;
  year?: number;
  overview?: string;
  monitored: boolean;
  hasFile?: boolean;
  status?: string;
  images?: ArrImage[];
  studio?: string;
  genres?: string[];
  added?: string;
  runtime?: number;
  tmdbId?: number;
  imdbId?: string;
  sizeOnDisk?: number;
  digitalRelease?: string;
  physicalRelease?: string;
  inCinemas?: string;
  releaseDate?: string;
  minimumAvailability?: string;
  movieFile?: { id?: number; size?: number; quality?: { quality?: { name?: string } } };
  [key: string]: unknown;
}

interface RawCalendarEpisode {
  id: number;
  seriesId: number;
  seasonNumber?: number;
  episodeNumber?: number;
  title?: string;
  airDate?: string;
  airDateUtc?: string;
  hasFile?: boolean;
  monitored?: boolean;
  series?: { title?: string; images?: ArrImage[] };
}

interface RawCalendarMovie {
  id: number;
  title: string;
  year?: number;
  overview?: string;
  hasFile?: boolean;
  monitored?: boolean;
  digitalRelease?: string;
  physicalRelease?: string;
  inCinemas?: string;
  releaseDate?: string;
  minimumAvailability?: string;
  images?: ArrImage[];
}

interface RawReleaseDates {
  releaseDate?: string;
  minimumAvailability?: string;
  inCinemas?: string;
  digitalRelease?: string;
  physicalRelease?: string;
}

interface RawRelease {
  guid?: string;
  indexerId?: number;
  indexer?: string;
  title?: string;
  size?: number;
  age?: number;
  seeders?: number;
  leechers?: number;
  protocol?: string;
  rejected?: boolean;
  rejections?: string[];
  quality?: { quality?: { name?: string } };
}

interface ArrHealthIssue {
  source?: string;
  type?: string;
  message?: string;
  wikiUrl?: string;
}

interface ArrQueueRecord {
  id?: number;
  title?: string;
  status?: string;
  size?: number;
  sizeleft?: number;
  downloadClient?: string;
  series?: { title?: string };
  episode?: { title?: string; seasonNumber?: number; episodeNumber?: number };
  movie?: { title?: string; year?: number };
}

interface ArrQueueResponse {
  totalRecords?: number;
  records?: ArrQueueRecord[];
}

interface ArrRootFolder {
  id?: number;
  path?: string;
  freeSpace?: number;
}

interface ArrSystemStatus {
  appName?: string;
  version?: string;
  osName?: string;
}

const LIBRARY_TTL_MS = 20_000;
const CALENDAR_TTL_MS = 60_000;
const OPTIONS_TTL_MS = 5 * 60_000;
const SHOWCASE_LIMIT = 6;
const QUEUE_LIMIT = 8;

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function sanitizeHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  if (!headers) return {};
  const blocked = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);
  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !blocked.has(key.toLowerCase()))
  );
}

const EMPTY_TRACKED_STATS: LibraryStats = { total: 0, have: 0, missing: 0 };

function trackedSeriesStats(raw: RawSeries): LibraryStats {
  if (!raw.monitored) return EMPTY_TRACKED_STATS;
  const monitoredSeasons = raw.seasons?.filter((season) => season.monitored) ?? [];
  if (raw.seasons?.length && monitoredSeasons.length === 0) return EMPTY_TRACKED_STATS;
  if (monitoredSeasons.length > 0) {
    const total = monitoredSeasons.reduce((sum, season) => sum + (season.statistics?.episodeCount ?? 0), 0);
    const have = monitoredSeasons.reduce((sum, season) => sum + (season.statistics?.episodeFileCount ?? 0), 0);
    return { total, have, missing: Math.max(0, total - have) };
  }
  const total = raw.statistics?.episodeCount ?? 0;
  const have = raw.statistics?.episodeFileCount ?? 0;
  return { total, have, missing: Math.max(0, total - have) };
}

function normalizeDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (value.length === 10) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10);
}

function dateValue(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function earliestDate(...values: (string | undefined)[]): string | undefined {
  let earliest: { value: string; time: number } | undefined;
  for (const raw of values) {
    const value = normalizeDate(raw);
    const time = dateValue(value);
    if (!value || time === undefined) continue;
    if (!earliest || time < earliest.time) earliest = { value, time };
  }
  return earliest?.value;
}

function addDays(value: string | undefined, days: number): string | undefined {
  const normalized = normalizeDate(value);
  const time = dateValue(normalized);
  if (!normalized || time === undefined) return undefined;
  return new Date(time + days * 86_400_000).toISOString().slice(0, 10);
}

function movieReleaseDate(raw: RawReleaseDates): string | undefined {
  const explicit = normalizeDate(raw.releaseDate);
  if (explicit) return explicit;
  const minimum = raw.minimumAvailability?.toLowerCase();
  if (minimum === 'tba' || minimum === 'announced') {
    return earliestDate(raw.inCinemas, raw.digitalRelease, raw.physicalRelease);
  }
  if (minimum === 'incinemas') {
    const cinemas = normalizeDate(raw.inCinemas);
    if (cinemas) return cinemas;
  }
  return earliestDate(raw.digitalRelease, raw.physicalRelease) ?? addDays(raw.inCinemas, 90);
}

function localDateKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function isReleasedMovie(raw: RawMovie, now = new Date()): boolean {
  if (raw.hasFile) return true;
  const releaseDate = movieReleaseDate(raw);
  if (releaseDate) return releaseDate < localDateKey(now);
  const status = raw.status?.toLowerCase();
  return status === 'released';
}

function trackedMovieStats(raw: RawMovie): LibraryStats {
  if (!raw.monitored || !isReleasedMovie(raw)) return EMPTY_TRACKED_STATS;
  const have = raw.hasFile ? 1 : 0;
  return { total: 1, have, missing: have ? 0 : 1 };
}

function healthTone(type: string | undefined): IntegrationTone {
  if (type === 'error') return 'error';
  if (type === 'warning') return 'warn';
  if (type === 'ok') return 'ok';
  return 'info';
}

function healthStatus(type: string | undefined): string {
  if (type === 'error') return 'Error';
  if (type === 'warning') return 'Warning';
  if (type === 'ok') return 'Healthy';
  return 'Notice';
}

function queueStatusLabel(status: string | undefined): string {
  if (!status) return 'Queued';
  const labels: Record<string, string> = {
    downloading: 'Downloading',
    queued: 'Queued',
    paused: 'Paused',
    completed: 'Completed',
    failed: 'Failed',
    delay: 'Delayed',
    importPending: 'Import pending',
    importing: 'Importing'
  };
  return labels[status] ?? `${status.charAt(0).toUpperCase()}${status.slice(1)}`;
}

function queueTone(status: string | undefined): IntegrationTone {
  if (status === 'failed') return 'error';
  if (status === 'paused' || status === 'delay') return 'warn';
  if (status === 'completed') return 'ok';
  return 'info';
}

function queueProgress(record: ArrQueueRecord): number | undefined {
  if (typeof record.size !== 'number' || record.size <= 0) return undefined;
  if (typeof record.sizeleft !== 'number') return undefined;
  return Math.min(1, Math.max(0, (record.size - record.sizeleft) / record.size));
}

function mediaSubtitle(item: LibraryItem): string | undefined {
  if (item.kind === 'series') {
    return [item.year, `${item.stats.have}/${item.stats.total} episodes`].filter(Boolean).join(' · ');
  }
  return [item.year, item.quality].filter(Boolean).join(' · ') || undefined;
}

function timestamp(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export class ArrAdapter implements ServiceAdapter {
  readonly type: 'sonarr' | 'radarr';
  private readonly apiBase: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    this.type = service.type as 'sonarr' | 'radarr';
    if (!secrets.apiKey) throw new UpstreamError(service.name, undefined, 'API key is missing', 'auth');
    const base = service.baseUrl.replace(/\/+$/, '');
    this.apiBase = base.endsWith('/api/v3') ? base : `${base}/api/v3`;
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Api-Key': this.secrets.apiKey!,
      ...sanitizeHeaders(this.secrets.headers)
    };
  }

  private url(path: string, params?: Record<string, string | number | boolean | undefined>): string {
    const target = `${this.apiBase}${path}`;
    return params ? withQuery(target, params) : target;
  }

  private async get<T>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
    return requestJson<T>(this.service.name, { url: this.url(path, params), headers: this.headers() });
  }

  private async send<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const response = await requestJson<T>(this.service.name, {
      url: this.url(path),
      method,
      headers: { ...this.headers(), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    return response;
  }

  async ping(): Promise<AdapterPing> {
    const started = Date.now();
    const status = await this.get<{ appName?: string; version?: string }>('/system/status');
    if (Date.now() - started > 10_000) throw new UpstreamError(this.service.name, undefined, 'The server took too long', 'timeout');
    return { appName: status.appName ?? this.service.type, version: status.version ?? 'unknown' };
  }

  private async rawLibrary(fresh = false): Promise<RawSeries[] | RawMovie[]> {
    const load = () => this.get<RawSeries[] | RawMovie[]>(this.type === 'sonarr' ? '/series' : '/movie');
    if (fresh) return load();
    return cache.getOrSet(serviceCacheKey(this.service.id, 'raw-library'), LIBRARY_TTL_MS, load);
  }

  async library(options: { fresh?: boolean } = {}): Promise<LibraryItem[]> {
    const raw = await this.rawLibrary(Boolean(options.fresh));
    if (this.type === 'sonarr') {
      return (raw as RawSeries[])
        .map((series) => this.normalizeSeries(series))
        .sort((a, b) => a.title.localeCompare(b.title));
    }
    return (raw as RawMovie[])
      .map((movie) => this.normalizeMovie(movie))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  private metrics(items: LibraryItem[]): OverviewStat[] {
    const missing = items.reduce((sum, item) => sum + (item.stats.missing ?? 0), 0);
    const monitored = items.filter((item) => item.monitored).length;
    const size = items.reduce((sum, item) => sum + (item.stats.sizeBytes ?? 0), 0);
    return [
      { label: this.type === 'sonarr' ? 'Series' : 'Movies', value: String(items.length) },
      { label: 'Missing', value: String(missing) },
      { label: 'Monitored', value: String(monitored) },
      { label: 'On disk', value: formatBytes(size) }
    ];
  }

  async overview(): Promise<OverviewStat[]> {
    return this.metrics(await this.library());
  }

  async integration(): Promise<IntegrationSnapshot> {
    const label = this.type === 'sonarr' ? 'Sonarr' : 'Radarr';
    const queueParams =
      this.type === 'sonarr'
        ? { page: 1, pageSize: QUEUE_LIMIT, includeSeries: true, includeEpisode: true }
        : { page: 1, pageSize: QUEUE_LIMIT, includeMovie: true };
    const [items, health, queue, rootFolders, status] = await Promise.all([
      this.library(),
      this.get<ArrHealthIssue[]>('/health').catch(() => [] as ArrHealthIssue[]),
      this.get<ArrQueueResponse>('/queue', queueParams).catch(
        () => ({ records: [] }) as ArrQueueResponse
      ),
      this.get<ArrRootFolder[]>('/rootfolder').catch(() => [] as ArrRootFolder[]),
      this.get<ArrSystemStatus>('/system/status').catch(() => ({}) as ArrSystemStatus)
    ]);

    const healthItems: IntegrationItem[] = (Array.isArray(health) ? health : []).map((issue) => ({
      title: issue.source?.trim() || `${label} health issue`,
      subtitle: issue.message?.trim() || 'Needs attention',
      status: healthStatus(issue.type),
      tone: healthTone(issue.type)
    }));

    const queueItems: IntegrationItem[] = (Array.isArray(queue.records) ? queue.records : [])
      .slice(0, QUEUE_LIMIT)
      .map((record) => {
        const mediaTitle = record.series?.title?.trim() || record.movie?.title?.trim() || undefined;
        const episode = record.episode;
        const episodeTag =
          episode?.seasonNumber !== undefined && episode?.episodeNumber !== undefined
            ? `S${String(episode.seasonNumber).padStart(2, '0')}E${String(episode.episodeNumber).padStart(2, '0')}`
            : episode?.title?.trim() || undefined;
        const subtitle = [episodeTag, record.downloadClient?.trim() || undefined]
          .filter((value): value is string => Boolean(value))
          .join(' · ');
        const progress = queueProgress(record);
        const remaining =
          typeof record.sizeleft === 'number' && record.sizeleft > 0
            ? `${formatBytes(record.sizeleft)} left`
            : undefined;
        const meta = [
          progress !== undefined ? `${Math.round(progress * 100)}%` : undefined,
          remaining
        ]
          .filter((value): value is string => Boolean(value))
          .join(' · ');
        return {
          title: mediaTitle || record.title?.trim() || 'Queue item',
          ...(subtitle ? { subtitle } : {}),
          status: queueStatusLabel(record.status),
          ...(progress !== undefined ? { progress } : {}),
          ...(meta ? { meta } : {}),
          tone: queueTone(record.status)
        };
      });

    const missingCandidates = items
      .filter((item) => (item.stats.missing ?? 0) > 0)
      .sort(
        (left, right) =>
          (right.stats.missing ?? 0) - (left.stats.missing ?? 0) ||
          left.title.localeCompare(right.title)
      );
    const missingItems: IntegrationItem[] = missingCandidates
      .slice(0, SHOWCASE_LIMIT)
      .map((item) => {
        const detail = mediaSubtitle(item);
        return {
          title: item.title,
          ...(detail ? { subtitle: detail } : {}),
          ...(item.monitored ? {} : { status: 'Unmonitored' }),
          meta: item.kind === 'movie' ? 'Missing' : `${item.stats.missing ?? 0} missing`,
          tone: 'warn' as const
        };
      });

    const recentItems: IntegrationItem[] = items
      .slice()
      .sort(
        (left, right) =>
          timestamp(right.addedAt) - timestamp(left.addedAt) ||
          left.title.localeCompare(right.title)
      )
      .slice(0, SHOWCASE_LIMIT)
      .map((item) => {
        const subtitle = mediaSubtitle(item);
        const added = formatDate(item.addedAt);
        return {
          title: item.title,
          ...(subtitle ? { subtitle } : {}),
          ...(added !== '—' ? { meta: added } : {})
        };
      });

    const rootFolderItems: IntegrationItem[] = (
      Array.isArray(rootFolders) ? rootFolders : []
    ).map((folder) => {
      const freeSpace = numberOrUndefined(folder.freeSpace);
      return {
        title: folder.path?.trim() || 'Root folder',
        ...(freeSpace !== undefined ? { subtitle: `${formatBytes(freeSpace)} free` } : {}),
        ...(freeSpace !== undefined && freeSpace <= 0
          ? { status: 'No free space', tone: 'warn' as const }
          : {})
      };
    });

    const sections: IntegrationSection[] = [
      {
        title: 'Health',
        empty: `No ${label} health issues.`,
        items: healthItems,
        total: healthItems.length,
        variant: 'alerts'
      },
      {
        title: 'Queue',
        empty: `Nothing is queued in ${label}.`,
        items: queueItems,
        total: Math.max(queue.totalRecords ?? queueItems.length, queueItems.length),
        variant: 'progress'
      },
      {
        title: this.type === 'sonarr' ? 'Missing episodes' : 'Missing movies',
        empty: this.type === 'sonarr' ? 'No missing episodes.' : 'No missing movies.',
        items: missingItems,
        total: missingCandidates.length
      },
      {
        title: 'Recently added',
        empty: 'No titles in the library yet.',
        items: recentItems,
        total: items.length
      },
      {
        title: 'Root folders',
        empty: 'No root folders configured.',
        items: rootFolderItems,
        total: rootFolderItems.length
      }
    ];

    const details = [status.osName?.trim() || undefined].filter(
      (value): value is string => Boolean(value)
    );
    return {
      metrics: this.metrics(items),
      sections,
      ...(details.length ? { details } : {})
    };
  }

  private poster(images: ArrImage[] | undefined): string | undefined {
    if (!Array.isArray(images) || images.length === 0) return undefined;
    const poster = images.find((image) => image.coverType === 'poster') ?? images[0];
    if (!poster) return undefined;
    if (poster.remoteUrl?.startsWith('https://')) return poster.remoteUrl;
    if (poster.url?.startsWith('/')) {
      return `/api/services/${this.service.id}/image?path=${encodeURIComponent(poster.url)}`;
    }
    return undefined;
  }

  private normalizeSeries(raw: RawSeries): LibraryItem {
    const episodeCount = raw.statistics?.episodeCount ?? 0;
    const episodeFileCount = raw.statistics?.episodeFileCount ?? 0;
    return {
      key: `${this.service.id}:series:${raw.id}`,
      serviceId: this.service.id,
      serviceName: this.service.name,
      serviceType: 'sonarr',
      upstreamId: raw.id,
      kind: 'series',
      title: raw.title,
      year: numberOrUndefined(raw.year),
      releaseDate: normalizeDate(raw.firstAired),
      overview: raw.overview,
      poster: this.poster(raw.images),
      monitored: Boolean(raw.monitored),
      hasFile: episodeFileCount > 0,
      status: raw.status,
      addedAt: raw.added,
      genres: raw.genres,
      runtime: numberOrUndefined(raw.runtime),
      tvdbId: numberOrUndefined(raw.tvdbId),
      tmdbId: numberOrUndefined(raw.tmdbId),
      imdbId: typeof raw.imdbId === 'string' && raw.imdbId ? raw.imdbId : undefined,
      stats: {
        total: episodeCount,
        have: episodeFileCount,
        missing: Math.max(0, episodeCount - episodeFileCount),
        sizeBytes: numberOrUndefined(raw.statistics?.sizeOnDisk)
      },
      trackedStats: trackedSeriesStats(raw)
    };
  }

  private normalizeMovie(raw: RawMovie): LibraryItem {
    const fileId = numberOrUndefined(raw.movieFile?.id);
    return {
      key: `${this.service.id}:movie:${raw.id}`,
      serviceId: this.service.id,
      serviceName: this.service.name,
      serviceType: 'radarr',
      upstreamId: raw.id,
      kind: 'movie',
      title: raw.title,
      year: numberOrUndefined(raw.year),
      releaseDate: movieReleaseDate(raw),
      overview: raw.overview,
      poster: this.poster(raw.images),
      monitored: Boolean(raw.monitored),
      hasFile: Boolean(raw.hasFile),
      status: raw.status,
      quality: raw.movieFile?.quality?.quality?.name,
      ...(fileId !== undefined ? { fileId } : {}),
      addedAt: raw.added,
      genres: raw.genres,
      runtime: numberOrUndefined(raw.runtime),
      tmdbId: numberOrUndefined(raw.tmdbId),
      imdbId: typeof raw.imdbId === 'string' && raw.imdbId ? raw.imdbId : undefined,
      stats: {
        total: 1,
        have: raw.hasFile ? 1 : 0,
        missing: raw.hasFile ? 0 : 1,
        sizeBytes: numberOrUndefined(raw.movieFile?.size ?? raw.sizeOnDisk)
      },
      trackedStats: trackedMovieStats(raw)
    };
  }

  async item(id: number): Promise<LibraryItemDetail> {
    if (this.type === 'sonarr') {
      const raw = await this.get<RawSeries>(`/series/${id}`);
      const base = this.normalizeSeries(raw);
      const seasons: LibrarySeason[] = (raw.seasons ?? []).map((season) => ({
        seasonNumber: season.seasonNumber,
        monitored: Boolean(season.monitored),
        episodeCount: season.statistics?.episodeCount ?? 0,
        episodeFileCount: season.statistics?.episodeFileCount ?? 0,
        totalEpisodeCount: season.statistics?.totalEpisodeCount ?? 0
      }));
      return { ...base, seasons, network: raw.network };
    }
    const raw = await this.get<RawMovie>(`/movie/${id}`);
    return { ...this.normalizeMovie(raw), studio: raw.studio };
  }

  async calendar(from: string, to: string): Promise<CalendarEntry[]> {
    return cache.getOrSet(
      serviceCacheKey(this.service.id, `calendar:${from}:${to}`),
      CALENDAR_TTL_MS,
      async () => {
        if (this.type === 'sonarr') {
          const episodes = await this.get<RawCalendarEpisode[]>('/calendar', {
            start: from,
            end: to,
            includeSeries: true
          });
          return episodes
            .map((episode): CalendarEntry => {
              const series = episode.series;
              return {
                key: `${this.service.id}:episode:${episode.id}`,
                serviceId: this.service.id,
                serviceName: this.service.name,
                serviceType: 'sonarr',
                kind: 'series',
                upstreamId: episode.seriesId,
                title: series?.title ?? 'Unknown series',
                subtitle: episode.title,
                date: episode.airDate ?? episode.airDateUtc ?? '',
                hasFile: Boolean(episode.hasFile),
                monitored: Boolean(episode.monitored),
                poster: this.poster(series?.images),
                seasonNumber: episode.seasonNumber,
                episodeNumber: episode.episodeNumber
              };
            })
            .filter((entry) => entry.date);
        }
        const movies = await this.get<RawCalendarMovie[]>('/calendar', { start: from, end: to });
        return movies
          .map((movie): CalendarEntry => {
            const digitalRelease = normalizeDate(movie.digitalRelease);
            const physicalRelease = normalizeDate(movie.physicalRelease);
            const inCinemas = normalizeDate(movie.inCinemas);
            return {
              key: `${this.service.id}:movie:${movie.id}`,
              serviceId: this.service.id,
              serviceName: this.service.name,
              serviceType: 'radarr',
              kind: 'movie',
              upstreamId: movie.id,
              title: movie.title,
              date: digitalRelease ?? physicalRelease ?? inCinemas ?? '',
              dateKind: digitalRelease ? 'digital' : physicalRelease ? 'physical' : 'cinemas',
              releaseDate: movieReleaseDate(movie),
              hasFile: Boolean(movie.hasFile),
              monitored: Boolean(movie.monitored),
              poster: this.poster(movie.images),
              overview: movie.overview
            };
          })
          .filter((entry) => entry.date);
      }
    );
  }

  async lookup(term: string): Promise<LookupResult[]> {
    const results = await this.get<Record<string, unknown>[]>(
      this.type === 'sonarr' ? '/series/lookup' : '/movie/lookup',
      { term }
    );
    const existing = await this.rawLibrary();
    const existingIds =
      this.type === 'sonarr'
        ? new Set((existing as RawSeries[]).map((item) => item.tvdbId).filter(Boolean))
        : new Set((existing as RawMovie[]).map((item) => item.tmdbId).filter(Boolean));
    return results.slice(0, 20).map((raw) => {
      const title = typeof raw.title === 'string' ? raw.title : 'Untitled';
      const year = numberOrUndefined(raw.year);
      const poster = this.poster(Array.isArray(raw.images) ? (raw.images as ArrImage[]) : undefined);
      const remoteId = this.type === 'sonarr' ? numberOrUndefined(raw.tvdbId) : numberOrUndefined(raw.tmdbId);
      const lookupId = rememberLookup(this.service.id, this.type === 'sonarr' ? 'series' : 'movie', raw);
      return {
        lookupId,
        title,
        year,
        overview: typeof raw.overview === 'string' ? raw.overview : undefined,
        poster,
        kind: this.type === 'sonarr' ? ('series' as const) : ('movie' as const),
        alreadyAdded: Boolean(remoteId && existingIds.has(remoteId)),
        network: typeof raw.network === 'string' ? raw.network : typeof raw.studio === 'string' ? raw.studio : undefined,
        runtime: numberOrUndefined(raw.runtime)
      };
    });
  }

  async addOptions(): Promise<AddOptions> {
    return cache.getOrSet(serviceCacheKey(this.service.id, 'add-options'), OPTIONS_TTL_MS, async () => {
      const [rootFolders, qualityProfiles] = await Promise.all([
        this.get<{ path: string; freeSpace?: number }[]>('/rootfolder'),
        this.get<{ id: number; name: string }[]>('/qualityprofile')
      ]);
      let languageProfiles: { id: number; name: string }[] | undefined;
      if (this.type === 'sonarr') {
        try {
          languageProfiles = await this.get<{ id: number; name: string }[]>('/languageprofile');
        } catch {
          languageProfiles = undefined;
        }
      }
      return {
        rootFolders: rootFolders.map((folder) => ({ path: folder.path, freeSpace: folder.freeSpace })),
        qualityProfiles: qualityProfiles.map((profile) => ({ id: profile.id, name: profile.name })),
        ...(languageProfiles ? { languageProfiles } : {})
      };
    });
  }

  async add(input: AddMediaInput): Promise<ActionOutcome> {
    const { kind, raw } = recallLookup(input.lookupId, this.service.id);
    if ((this.type === 'sonarr' && kind !== 'series') || (this.type === 'radarr' && kind !== 'movie')) {
      throw new UpstreamError(this.service.name, 400, 'That result is not compatible with this service', 'invalid');
    }
    const { id: _id, ...clean } = raw;
    if (this.type === 'sonarr') {
      const seasons = Array.isArray(clean.seasons) ? (clean.seasons as RawSeason[]) : [];
      const wantedSeasons = input.seasonNumbers;
      const monitor = input.monitor ?? (wantedSeasons?.length ? 'none' : input.monitored ? 'all' : 'none');
      const monitored = input.monitor ? monitor !== 'none' : input.monitored;
      const positiveSeasons = seasons.map((season) => season.seasonNumber).filter((seasonNumber) => seasonNumber > 0);
      const firstSeason = positiveSeasons.length ? Math.min(...positiveSeasons) : seasons[0]?.seasonNumber ?? 1;
      const lastSeason = seasons.length ? Math.max(...seasons.map((season) => season.seasonNumber)) : 1;
      const seasonMonitored = (seasonNumber: number): boolean => {
        if (input.monitor === 'firstSeason') return seasonNumber === firstSeason;
        if (input.monitor === 'lastSeason') return seasonNumber === lastSeason;
        if (wantedSeasons?.length) return wantedSeasons.includes(seasonNumber);
        if (monitor === 'none') return false;
        return monitored;
      };
      const body = {
        ...clean,
        qualityProfileId: input.qualityProfileId,
        rootFolderPath: input.rootFolderPath,
        monitored,
        seasonFolder: true,
        seasons: seasons.map((season) => ({
          ...season,
          monitored: seasonMonitored(season.seasonNumber)
        })),
        addOptions: {
          monitor,
          searchForMissingEpisodes: input.search
        }
      };
      const created = await this.send<{ id?: number }>('POST', '/series', body);
      invalidateServiceCache(this.service.id);
      return { message: created.id ? `Added series #${created.id}` : 'Series added' };
    }
    const body = {
      ...clean,
      qualityProfileId: input.qualityProfileId,
      rootFolderPath: input.rootFolderPath,
      monitored: input.monitored,
      minimumAvailability: raw.minimumAvailability ?? 'released',
      addOptions: { searchForMovie: input.search }
    };
    const created = await this.send<{ id?: number }>('POST', '/movie', body);
    invalidateServiceCache(this.service.id);
    return { message: created.id ? `Added movie #${created.id}` : 'Movie added' };
  }

  async releases(scope: { seriesId?: number; movieId?: number }): Promise<Release[]> {
    const params =
      this.type === 'sonarr'
        ? { seriesId: scope.seriesId }
        : { movieId: scope.movieId };
    if (this.type === 'sonarr' && scope.seriesId === undefined) {
      throw new UpstreamError(this.service.name, 400, 'A series is required', 'invalid');
    }
    if (this.type === 'radarr' && scope.movieId === undefined) {
      throw new UpstreamError(this.service.name, 400, 'A movie is required', 'invalid');
    }
    const releases = await this.get<RawRelease[]>('/release', params);
    return releases
      .filter((release): release is RawRelease & { guid: string; indexerId: number } =>
        typeof release.guid === 'string' && typeof release.indexerId === 'number'
      )
      .map((release) => ({
        guid: release.guid,
        indexerId: release.indexerId,
        indexer: release.indexer ?? 'Indexer',
        title: release.title ?? 'Untitled release',
        size: numberOrUndefined(release.size),
        quality: release.quality?.quality?.name,
        protocol: release.protocol,
        age: numberOrUndefined(release.age),
        seeders: numberOrUndefined(release.seeders),
        leechers: numberOrUndefined(release.leechers),
        rejected: Boolean(release.rejected),
        rejections: Array.isArray(release.rejections) ? release.rejections : []
      }));
  }

  async grab(input: { guid: string; indexerId: number }): Promise<ActionOutcome> {
    const response = await upstreamRequest(this.service.name, {
      url: this.url('/release'),
      method: 'POST',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ guid: input.guid, indexerId: input.indexerId })
    });
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    invalidateServiceCache(this.service.id);
    return { message: 'Release sent to the downloader' };
  }

  async setMonitored(id: number, monitored: boolean, seasonNumber?: number): Promise<ActionOutcome> {
    if (this.type === 'sonarr') {
      const raw = await this.get<RawSeries>(`/series/${id}`);
      if (seasonNumber !== undefined) {
        const seasons = (raw.seasons ?? []).map((season) =>
          season.seasonNumber === seasonNumber ? { ...season, monitored } : season
        );
        await this.send('PUT', `/series/${id}`, {
          ...raw,
          seasons,
          monitored: seasons.some((season) => season.monitored)
        });
        invalidateServiceCache(this.service.id);
        return { message: `Season ${seasonNumber} ${monitored ? 'monitored' : 'unmonitored'}` };
      }
      await this.send('PUT', `/series/${id}`, { ...raw, monitored });
      invalidateServiceCache(this.service.id);
      return { message: monitored ? 'Series monitored' : 'Series unmonitored' };
    }
    const raw = await this.get<RawMovie>(`/movie/${id}`);
    await this.send('PUT', `/movie/${id}`, { ...raw, monitored });
    invalidateServiceCache(this.service.id);
    return { message: monitored ? 'Movie monitored' : 'Movie unmonitored' };
  }

  async searchMissing(id: number, seasonNumber?: number): Promise<ActionOutcome> {
    if (this.type === 'sonarr') {
      const body =
        seasonNumber !== undefined
          ? { name: 'SeasonSearch', seriesId: id, seasonNumber }
          : { name: 'SeriesSearch', seriesId: id };
      await this.send('POST', '/command', body);
      return { message: seasonNumber !== undefined ? `Search started for season ${seasonNumber}` : 'Search started for series' };
    }
    await this.send('POST', '/command', { name: 'MoviesSearch', movieIds: [id] });
    return { message: 'Search started for movie' };
  }

  async remove(id: number, deleteFiles: boolean): Promise<ActionOutcome> {
    const path = this.type === 'sonarr' ? `/series/${id}` : `/movie/${id}`;
    const response = await upstreamRequest(this.service.name, {
      url: withQuery(this.url(path), { deleteFiles }),
      method: 'DELETE',
      headers: this.headers()
    });
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    invalidateServiceCache(this.service.id);
    return { message: deleteFiles ? 'Removed with files' : 'Removed from the library' };
  }

  async imagePath(path: string): Promise<{ url: string; headers: Record<string, string> }> {
    if (!path.startsWith('/') || path.includes('..')) {
      throw new UpstreamError(this.service.name, 400, 'Invalid image path', 'invalid');
    }
    return { url: `${this.service.baseUrl.replace(/\/+$/, '')}${path}`, headers: this.headers() };
  }
}

export function arrAdapter(service: ServiceRecord, secrets: ServiceSecrets): ArrAdapter {
  if (service.type !== 'sonarr' && service.type !== 'radarr') {
    throw new UpstreamError(service.name, 400, 'Not an arr service', 'invalid');
  }
  return new ArrAdapter(service, secrets);
}

