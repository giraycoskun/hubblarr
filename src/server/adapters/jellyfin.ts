import type {
  IntegrationSection,
  IntegrationSnapshot,
  OverviewStat
} from '../../shared/types';
import { requestJson } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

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
  NowPlayingItem?: { Name?: string; Type?: string };
  PlayState?: { IsPaused?: boolean; PositionTicks?: number };
}

function metric(label: string, value: number): OverviewStat {
  return { label, value: value.toLocaleString() };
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

  private get<T>(path: string): Promise<T> {
    return requestJson<T>(this.service.name, {
      url: `${this.apiBase}${path}`,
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

  private activeSessions(sessions: JellyfinSession[]): JellyfinSession[] {
    return sessions.filter((session) => session.IsActive !== false && Boolean(session.NowPlayingItem));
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
    return [
      metric('Movies', data.counts.MovieCount ?? 0),
      metric('Series', data.counts.SeriesCount ?? 0),
      metric('Episodes', data.counts.EpisodeCount ?? 0),
      metric('Active streams', this.activeSessions(data.sessions).length)
    ];
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [counts, sessions, info] = await Promise.all([
      this.get<JellyfinCounts>('/Items/Counts'),
      this.get<JellyfinSession[]>('/Sessions'),
      this.get<JellyfinSystemInfo>('/System/Info')
    ]);
    const active = this.activeSessions(sessions);
    const sessionItems = active.map((session) => ({
      title: session.NowPlayingItem?.Name ?? 'Unknown media',
      subtitle: [session.UserName, [session.Client, session.DeviceName].filter(Boolean).join(' on ')].filter(Boolean).join(' · '),
      tone: session.PlayState?.IsPaused ? 'warn' as const : 'info' as const
    }));
    const sections: IntegrationSection[] = [
      {
        title: 'Active sessions',
        empty: 'No active playback sessions.',
        items: sessionItems
      },
      {
        title: 'Server',
        items: [
          {
            title: info.ServerName ?? 'Jellyfin',
            subtitle: [info.Version, info.OperatingSystem].filter(Boolean).join(' · ') || 'Jellyfin media server',
            tone: 'ok'
          }
        ]
      }
    ];
    return {
      metrics: [
        metric('Movies', counts.MovieCount ?? 0),
        metric('Series', counts.SeriesCount ?? 0),
        metric('Episodes', counts.EpisodeCount ?? 0),
        metric('Active streams', active.length)
      ],
      sections
    };
  }
}
