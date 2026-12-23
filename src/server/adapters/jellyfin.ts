import type {
  IntegrationSection,
  IntegrationSnapshot,
  OverviewStat
} from '../../shared/types';
import { cache, serviceCacheKey } from '../cache';
import { requestJson, withQuery } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter, WatchedItem } from './types';

interface JellyfinSystemInfo {
  ServerName?: string;
  Version?: string;
  OperatingSystem?: string;
}

interface JellyfinCounts {
  MovieCount?: number;
  SeriesCount?: number;
  EpisodeCount?: number;
  SongCount?: number;
}

interface JellyfinSession {
  Id?: string;
  UserName?: string;
  Client?: string;
  DeviceName?: string;
  IsActive?: boolean;
  NowPlayingItem?: { Name?: string; Type?: string } | null;
  PlayState?: { IsPaused?: boolean; PositionTicks?: number } | null;
}

interface JellyfinUser {
  Id?: string;
  Name?: string;
}

interface JellyfinItem {
  Name?: string;
  Type?: string;
  ProductionYear?: number;
  ProviderIds?: Record<string, string | null | undefined> | null;
  UserData?: { Played?: boolean } | null;
}

interface JellyfinItemsResult {
  Items?: JellyfinItem[];
  TotalRecordCount?: number;
}

const PLAYED_TTL_MS = 60_000;
const PLAYED_PAGE_SIZE = 200;
const PLAYED_MAX_PAGES = 50;

function metric(label: string, value: number): OverviewStat {
  return { label, value: value.toLocaleString() };
}

function providerValue(ids: Record<string, string | null | undefined> | null | undefined, provider: string): string | undefined {
  if (!ids) return undefined;
  for (const [key, value] of Object.entries(ids)) {
    if (key.toLowerCase() === provider && typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function providerNumber(ids: Record<string, string | null | undefined> | null | undefined, provider: string): number | undefined {
  const value = providerValue(ids, provider);
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export class JellyfinAdapter implements ServiceAdapter {
  readonly type = 'jellyfin' as const;
  private readonly apiBase: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!secrets.apiKey) throw new Error('API key is missing');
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
        Authorization: `MediaBrowser Token="${this.secrets.apiKey!}"`,
        'X-Emby-Token': this.secrets.apiKey!
      }
    });
  }

  async ping(): Promise<AdapterPing> {
    const info = await this.get<JellyfinSystemInfo>('/System/Info');
    return { appName: 'Jellyfin', version: info.Version ?? 'unknown' };
  }

  private playbackSessions(sessions: JellyfinSession[]): JellyfinSession[] {
    return sessions.filter((session) => session.IsActive !== false && Boolean(session.NowPlayingItem));
  }

  private playingSessions(sessions: JellyfinSession[]): JellyfinSession[] {
    return this.playbackSessions(sessions).filter((session) => !session.PlayState?.IsPaused);
  }

  private metrics(counts: JellyfinCounts, sessions: JellyfinSession[]): OverviewStat[] {
    return [
      metric('Active streams', this.playingSessions(sessions).length),
      metric('Movies', counts.MovieCount ?? 0),
      metric('Series', counts.SeriesCount ?? 0),
      metric('Episodes', counts.EpisodeCount ?? 0)
    ];
  }

  private async loadOverview(): Promise<{ counts: JellyfinCounts; sessions: JellyfinSession[] }> {
    const [counts, sessions] = await Promise.all([
      this.get<JellyfinCounts>('/Items/Counts'),
      this.get<JellyfinSession[]>('/Sessions')
    ]);
    return { counts, sessions };
  }

  async overview(): Promise<OverviewStat[]> {
    const data = await this.loadOverview();
    return this.metrics(data.counts, data.sessions);
  }

  async watched(): Promise<WatchedItem[]> {
    return cache.getOrSet(serviceCacheKey(this.service.id, 'watched'), PLAYED_TTL_MS, async () => {
      const users = (await this.get<JellyfinUser[]>('/Users')).filter(
        (user): user is JellyfinUser & { Id: string } => typeof user.Id === 'string' && user.Id.length > 0
      );
      const watched = new Map<string, WatchedItem>();
      for (const user of users) {
        for (let page = 0; page < PLAYED_MAX_PAGES; page++) {
          const startIndex = page * PLAYED_PAGE_SIZE;
          const result = await this.get<JellyfinItem[] | JellyfinItemsResult>('/Items', {
            userId: user.Id,
            recursive: true,
            includeItemTypes: 'Movie,Series',
            fields: 'ProviderIds',
            isPlayed: true,
            enableUserData: true,
            startIndex,
            limit: PLAYED_PAGE_SIZE
          });
          const items = Array.isArray(result) ? result : result.Items ?? [];
          const total = Array.isArray(result) ? undefined : result.TotalRecordCount;
          for (const item of items) {
            if (item.UserData?.Played === false) continue;
            const type = item.Type?.toLowerCase();
            const kind = type === 'movie' ? 'movie' : type === 'series' ? 'series' : undefined;
            const title = typeof item.Name === 'string' ? item.Name.trim() : '';
            if (!kind || !title) continue;
            const mapped: WatchedItem = {
              kind,
              title,
              year: Number.isInteger(item.ProductionYear) ? item.ProductionYear : undefined,
              tvdbId: providerNumber(item.ProviderIds, 'tvdb'),
              tmdbId: providerNumber(item.ProviderIds, 'tmdb'),
              imdbId: providerValue(item.ProviderIds, 'imdb')
            };
            const key = [
              mapped.kind,
              mapped.tvdbId ?? '',
              mapped.tmdbId ?? '',
              mapped.imdbId?.toLowerCase() ?? '',
              mapped.title.toLowerCase(),
              mapped.year ?? ''
            ].join(':');
            if (!watched.has(key)) watched.set(key, mapped);
          }
          if (items.length === 0) break;
          if (total !== undefined ? startIndex + items.length >= total : items.length < PLAYED_PAGE_SIZE) break;
        }
      }
      return [...watched.values()];
    });
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [counts, sessions, info] = await Promise.all([
      this.get<JellyfinCounts>('/Items/Counts'),
      this.get<JellyfinSession[]>('/Sessions'),
      this.get<JellyfinSystemInfo>('/System/Info')
    ]);
    const active = this.playbackSessions(sessions);
    const sessionItems = active.map((session) => {
      const paused = Boolean(session.PlayState?.IsPaused);
      return {
        ...(session.Id ? { id: session.Id } : {}),
        title: session.NowPlayingItem?.Name ?? 'Unknown media',
        subtitle: [
          session.UserName,
          [session.Client, session.DeviceName].filter(Boolean).join(' on ')
        ]
          .filter(Boolean)
          .join(' · '),
        status: paused ? 'Paused' : 'Playing',
        tone: paused ? ('warn' as const) : ('info' as const)
      };
    });
    const sections: IntegrationSection[] = [
      {
        title: 'Active sessions',
        empty: 'No active playback sessions.',
        items: sessionItems,
        total: sessionItems.length,
        variant: 'cards'
      }
    ];
    const details = [info.OperatingSystem?.trim() || undefined].filter(
      (value): value is string => Boolean(value)
    );
    return {
      metrics: this.metrics(counts, sessions),
      sections,
      ...(details.length ? { details } : {})
    };
  }
}
