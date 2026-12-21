import type {
  IntegrationSection,
  IntegrationSnapshot,
  IntegrationTone,
  LibraryItem,
  LibraryItemDetail,
  OverviewStat
} from '../../shared/types';
import { formatBytes, formatDate } from '../../shared/format';
import { cache, serviceCacheKey } from '../cache';
import { UpstreamError } from '../errors';
import { requestJson, withQuery } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface AudiobookshelfStatus {
  app?: string;
  serverVersion?: string;
  isInit?: boolean;
  language?: string;
}

interface AudiobookshelfStats {
  totalItems?: number;
  totalSize?: number;
  totalDuration?: number;
  numAudioFiles?: number;
}

interface AudiobookshelfLibrary {
  id?: string;
  name?: string;
  mediaType?: string;
  icon?: string;
  lastUpdate?: number;
  stats?: AudiobookshelfStats;
}

interface AudiobookshelfLibraries {
  libraries?: AudiobookshelfLibrary[];
}

interface AudiobookshelfItemMetadata {
  title?: string;
  authorName?: string;
  narratorName?: string;
  seriesName?: string;
  publishedYear?: number;
  genres?: string[];
  description?: string;
}

interface AudiobookshelfLibraryItem {
  id?: string;
  addedAt?: number;
  isMissing?: boolean;
  mediaType?: string;
  media?: {
    metadata?: AudiobookshelfItemMetadata;
    duration?: number;
    size?: number;
  };
}

interface AudiobookshelfItems {
  results?: AudiobookshelfLibraryItem[];
  total?: number;
}

const RECENT_PER_LIBRARY = 4;
const RECENT_LIMIT = 6;
const LIBRARY_TTL_MS = 20_000;
const LIBRARY_PAGE_SIZE = 100;
const LIBRARY_PAGE_LIMIT = 100;

function stableNumericId(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 2_147_483_647) + 1;
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function textOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function metric(label: string, value: string | number): OverviewStat {
  return { label, value: typeof value === 'number' ? value.toLocaleString() : value };
}

function mediaLabel(mediaType: string | undefined): string {
  if (mediaType === 'book') return 'Books';
  if (mediaType === 'podcast') return 'Podcasts';
  return mediaType ? `${mediaType.charAt(0).toUpperCase()}${mediaType.slice(1)}` : 'Library';
}

function formatDuration(seconds: number | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const hours = Math.floor(seconds / 3600);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h`;
  const minutes = Math.round((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${Math.max(1, minutes)}m`;
}

function pluralize(count: number, singular: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : `${singular}s`}`;
}

function addedDate(timestamp: number | undefined): string | undefined {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return undefined;
  return formatDate(new Date(timestamp).toISOString(), { month: 'short', day: 'numeric' });
}

export class AudiobookshelfAdapter implements ServiceAdapter {
  readonly type = 'audiobookshelf' as const;
  private readonly apiBase: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!secrets.apiKey) throw new UpstreamError(service.name, undefined, 'API token is missing', 'auth');
    this.apiBase = service.baseUrl.replace(/\/+$/, '');
  }

  private get<T>(
    path: string,
    params?: Record<string, string | number | boolean | undefined>
  ): Promise<T> {
    const url = params ? withQuery(`${this.apiBase}${path}`, params) : `${this.apiBase}${path}`;
    return requestJson<T>(this.service.name, {
      url,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.secrets.apiKey!}`
      }
    });
  }

  private status(): Promise<AudiobookshelfStatus> {
    return requestJson<AudiobookshelfStatus>(this.service.name, {
      url: `${this.apiBase}/status`,
      headers: { Accept: 'application/json' }
    });
  }

  private async libraries(): Promise<AudiobookshelfLibrary[]> {
    const data = await this.get<AudiobookshelfLibraries>('/api/libraries', { include: 'stats' });
    return Array.isArray(data.libraries) ? data.libraries : [];
  }

  private metrics(libraries: AudiobookshelfLibrary[]): OverviewStat[] {
    let titles = 0;
    let tracks = 0;
    let duration = 0;
    for (const library of libraries) {
      titles += library.stats?.totalItems ?? 0;
      tracks += library.stats?.numAudioFiles ?? 0;
      duration += library.stats?.totalDuration ?? 0;
    }
    return [
      metric('Libraries', libraries.length),
      metric('Titles', titles),
      metric('Audio tracks', tracks),
      metric('Total duration', formatDuration(duration))
    ];
  }

  async ping(): Promise<AdapterPing> {
    const [status] = await Promise.all([this.status(), this.libraries()]);
    if (status.isInit === false) {
      throw new UpstreamError(
        this.service.name,
        undefined,
        'Audiobookshelf has not finished initial setup',
        'invalid'
      );
    }
    return { appName: 'Audiobookshelf', version: status.serverVersion ?? 'unknown' };
  }

  async overview(): Promise<OverviewStat[]> {
    return this.metrics(await this.libraries());
  }

  private async itemsForLibrary(libraryId: string): Promise<AudiobookshelfLibraryItem[]> {
    const items: AudiobookshelfLibraryItem[] = [];
    const seen = new Set<string>();
    for (let page = 0; page < LIBRARY_PAGE_LIMIT; page += 1) {
      const response = await this.get<AudiobookshelfItems>(
        `/api/libraries/${encodeURIComponent(libraryId)}/items`,
        { limit: LIBRARY_PAGE_SIZE, page }
      );
      const results = Array.isArray(response.results) ? response.results : [];
      if (results.length === 0) break;
      for (const item of results) {
        if (!item.id) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
      if (typeof response.total === 'number') {
        if (items.length >= response.total) break;
      } else if (results.length < LIBRARY_PAGE_SIZE) {
        break;
      }
    }
    return items;
  }

  private normalizeItem(
    library: AudiobookshelfLibrary,
    item: AudiobookshelfLibraryItem
  ): LibraryItem | undefined {
    const id = textOrUndefined(item.id);
    if (!id) return undefined;
    const metadata = item.media?.metadata ?? {};
    const mediaType = item.mediaType ?? library.mediaType;
    const isPodcast = mediaType === 'podcast';
    const durationSeconds = numberOrUndefined(item.media?.duration);
    const runtime =
      durationSeconds !== undefined && durationSeconds > 0
        ? Math.max(1, Math.round(durationSeconds / 60))
        : undefined;
    const missing = Boolean(item.isMissing);
    const addedAt =
      typeof item.addedAt === 'number' && Number.isFinite(item.addedAt)
        ? new Date(item.addedAt).toISOString()
        : undefined;
    const genres = Array.isArray(metadata.genres)
      ? metadata.genres
          .map((genre) => textOrUndefined(genre))
          .filter((genre): genre is string => Boolean(genre))
      : undefined;
    const stats = {
      total: 1,
      have: missing ? 0 : 1,
      missing: missing ? 1 : 0,
      sizeBytes: numberOrUndefined(item.media?.size)
    };
    return {
      key: `${this.service.id}:audiobook:${id}`,
      serviceId: this.service.id,
      serviceName: this.service.name,
      serviceType: 'audiobookshelf',
      upstreamId: stableNumericId(id),
      kind: 'audiobook',
      title: textOrUndefined(metadata.title) ?? 'Untitled',
      author: textOrUndefined(metadata.authorName),
      year: numberOrUndefined(metadata.publishedYear),
      overview: textOrUndefined(metadata.description),
      poster: `/api/services/${this.service.id}/image?path=${encodeURIComponent(
        `/api/items/${encodeURIComponent(id)}/cover`
      )}`,
      monitored: true,
      hasFile: !missing,
      status: isPodcast ? 'Podcast' : 'Audiobook',
      quality: isPodcast ? 'Podcast' : 'Audiobook',
      addedAt,
      ...(genres && genres.length > 0 ? { genres } : {}),
      runtime,
      stats,
      trackedStats: stats
    };
  }

  async library(options: { fresh?: boolean } = {}): Promise<LibraryItem[]> {
    const load = async () => {
      const libraries = (await this.libraries()).filter((library) => Boolean(library.id));
      const groups = await Promise.all(
        libraries.map(async (library) => {
          const items = await this.itemsForLibrary(library.id!);
          return items
            .map((item) => this.normalizeItem(library, item))
            .filter((item): item is LibraryItem => Boolean(item));
        })
      );
      return groups.flat().sort((left, right) => left.title.localeCompare(right.title));
    };
    if (options.fresh) return load();
    return cache.getOrSet(serviceCacheKey(this.service.id, 'library'), LIBRARY_TTL_MS, load);
  }

  async item(id: number): Promise<LibraryItemDetail> {
    const match = (await this.library()).find((item) => item.upstreamId === id);
    if (!match) throw new UpstreamError(this.service.name, 404, 'Library item not found', 'http');
    return { ...match };
  }

  async imagePath(path: string): Promise<{ url: string; headers: Record<string, string> }> {
    if (!path.startsWith('/') || path.includes('..')) {
      throw new UpstreamError(this.service.name, 400, 'Invalid image path', 'invalid');
    }
    return {
      url: `${this.apiBase}${path}`,
      headers: { Accept: 'image/*', Authorization: `Bearer ${this.secrets.apiKey!}` }
    };
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [status, libraries] = await Promise.all([
      this.status().catch(() => ({}) as AudiobookshelfStatus),
      this.libraries()
    ]);

    const recentEntries = await Promise.all(
      libraries.map(async (library) => {
        if (!library.id) return [];
        const response = await this.get<AudiobookshelfItems>(
          `/api/libraries/${encodeURIComponent(library.id)}/items`,
          { limit: RECENT_PER_LIBRARY, sort: 'addedAt', desc: 1 }
        ).catch(() => ({ results: [] }) as AudiobookshelfItems);
        return (response.results ?? []).map((item) => ({ item, library }));
      })
    );

    const recent = recentEntries
      .flat()
      .sort((left, right) => (right.item.addedAt ?? 0) - (left.item.addedAt ?? 0))
      .slice(0, RECENT_LIMIT);

    const libraryItems = libraries.map((library) => {
      const totalItems = library.stats?.totalItems ?? 0;
      const size = library.stats?.totalSize ?? 0;
      const subtitle = [mediaLabel(library.mediaType), size > 0 ? formatBytes(size) : undefined]
        .filter((value): value is string => Boolean(value))
        .join(' · ');
      return {
        title: library.name ?? 'Library',
        subtitle,
        meta: pluralize(totalItems, 'title'),
        tone: 'ok' as const
      };
    });

    const recentItems = recent.map(({ item, library }) => {
      const metadata = item.media?.metadata;
      const date = addedDate(item.addedAt);
      return {
        title: metadata?.title?.trim() || 'Untitled',
        subtitle: [metadata?.authorName, library.name]
          .filter((value): value is string => Boolean(value))
          .join(' · '),
        ...(date ? { meta: date } : {}),
        tone: (item.isMissing ? 'warn' : 'info') as IntegrationTone
      };
    });

    const sections: IntegrationSection[] = [
      {
        title: 'Libraries',
        empty: 'No libraries are shared with this Audiobookshelf account.',
        items: libraryItems
      },
      {
        title: 'Recently added',
        empty: 'No recent items were returned.',
        items: recentItems
      },
      {
        title: 'Server',
        items: [
          {
            title: 'Audiobookshelf server',
            subtitle: `Version ${status.serverVersion ?? 'unknown'}`,
            tone: 'ok'
          }
        ]
      }
    ];

    return { metrics: this.metrics(libraries), sections };
  }
}
