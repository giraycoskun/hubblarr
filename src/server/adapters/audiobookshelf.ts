import type {
  IntegrationSection,
  IntegrationSnapshot,
  IntegrationTone,
  OverviewStat
} from '../../shared/types';
import { formatBytes, formatDate } from '../../shared/format';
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
}

interface AudiobookshelfLibraryItem {
  id?: string;
  addedAt?: number;
  isMissing?: boolean;
  mediaType?: string;
  media?: {
    metadata?: AudiobookshelfItemMetadata;
    duration?: number;
  };
}

interface AudiobookshelfItems {
  results?: AudiobookshelfLibraryItem[];
  total?: number;
}

const RECENT_PER_LIBRARY = 4;
const RECENT_LIMIT = 6;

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
