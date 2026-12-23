import type {
  IntegrationSection,
  IntegrationSnapshot,
  OverviewStat
} from '../../shared/types';
import { requestJson } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface BazarrEnvelope<T> {
  data?: T;
  total?: number;
}

interface BazarrStatus {
  bazarr_version?: string;
  package_version?: string;
}

interface BazarrWantedMovie {
  title?: string;
  missing_subtitles?: unknown;
}

interface BazarrWantedEpisode {
  seriesTitle?: string;
  episode_number?: string;
  episodeTitle?: string;
  missing_subtitles?: unknown;
}

interface BazarrProvider {
  name?: string;
  status?: string;
  retry?: string;
}

interface BazarrHealthIssue {
  object?: string;
  issue?: string;
}

function metric(label: string, value: number): OverviewStat {
  return { label, value: value.toLocaleString() };
}

function languageSummary(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return 'Subtitles missing';
  const labels = value
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        return typeof record.name === 'string'
          ? record.name
          : typeof record.code2 === 'string'
            ? record.code2
            : undefined;
      }
      return undefined;
    })
    .filter((item): item is string => Boolean(item));
  return labels.length > 0 ? labels.join(', ') : 'Subtitles missing';
}

export class BazarrAdapter implements ServiceAdapter {
  readonly type = 'bazarr' as const;
  private readonly apiBase: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!secrets.apiKey) throw new Error('API key is missing');
    const base = service.baseUrl.replace(/\/+$/, '');
    this.apiBase = base.endsWith('/api') ? base : `${base}/api`;
  }

  private get<T>(path: string): Promise<T> {
    return requestJson<T>(this.service.name, {
      url: `${this.apiBase}${path}`,
      headers: { Accept: 'application/json', 'X-API-KEY': this.secrets.apiKey! }
    });
  }

  async ping(): Promise<AdapterPing> {
    const result = await this.get<BazarrEnvelope<BazarrStatus>>('/system/status');
    return { appName: 'Bazarr', version: result.data?.bazarr_version ?? 'unknown' };
  }

  private async loadOverview(): Promise<{
    movieCount: number;
    episodeCount: number;
    providerCount: number;
    healthCount: number;
  }> {
    const [movies, episodes, providers, health] = await Promise.all([
      this.get<BazarrEnvelope<BazarrWantedMovie[]>>('/movies/wanted?length=1'),
      this.get<BazarrEnvelope<BazarrWantedEpisode[]>>('/episodes/wanted?length=1'),
      this.get<BazarrEnvelope<BazarrProvider[]>>('/providers'),
      this.get<BazarrEnvelope<BazarrHealthIssue[]>>('/system/health')
    ]);
    return {
      movieCount: movies.total ?? movies.data?.length ?? 0,
      episodeCount: episodes.total ?? episodes.data?.length ?? 0,
      providerCount: providers.data?.length ?? 0,
      healthCount: health.data?.length ?? 0
    };
  }

  async overview(): Promise<OverviewStat[]> {
    const data = await this.loadOverview();
    return [
      metric('Missing movies', data.movieCount),
      metric('Missing episodes', data.episodeCount),
      metric('Providers', data.providerCount),
      metric('Health issues', data.healthCount)
    ];
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [movies, episodes, providers, health] = await Promise.all([
      this.get<BazarrEnvelope<BazarrWantedMovie[]>>('/movies/wanted?length=8'),
      this.get<BazarrEnvelope<BazarrWantedEpisode[]>>('/episodes/wanted?length=8'),
      this.get<BazarrEnvelope<BazarrProvider[]>>('/providers'),
      this.get<BazarrEnvelope<BazarrHealthIssue[]>>('/system/health')
    ]);

    const movieItems = (movies.data ?? []).map((movie) => ({
      title: movie.title ?? 'Unknown movie',
      subtitle: languageSummary(movie.missing_subtitles),
      status: 'Missing',
      tone: 'warn' as const
    }));
    const episodeItems = (episodes.data ?? []).map((episode) => ({
      title: `${episode.seriesTitle ?? 'Unknown series'}${episode.episode_number ? ` · ${episode.episode_number}` : ''}`,
      subtitle: [episode.episodeTitle, languageSummary(episode.missing_subtitles)].filter(Boolean).join(' · '),
      status: 'Missing',
      tone: 'warn' as const
    }));
    const providerItems = (providers.data ?? []).map((provider) => {
      const retry = provider.retry && provider.retry !== '-';
      return {
        title: provider.name ?? 'Unknown provider',
        status: provider.status ?? 'Good',
        ...(retry ? { meta: `Retry ${provider.retry}`, tone: 'warn' as const } : { tone: 'ok' as const })
      };
    });
    const healthItems = (health.data ?? []).map((issue) => ({
      title: issue.object ?? 'Bazarr health issue',
      subtitle: issue.issue ?? 'Needs attention',
      status: 'Error',
      tone: 'error' as const
    }));

    const sections: IntegrationSection[] = [
      {
        title: 'Wanted movies',
        empty: 'No missing movie subtitles.',
        items: movieItems,
        total: Math.max(movies.total ?? movieItems.length, movieItems.length)
      },
      {
        title: 'Wanted episodes',
        empty: 'No missing episode subtitles.',
        items: episodeItems,
        total: Math.max(episodes.total ?? episodeItems.length, episodeItems.length)
      },
      {
        title: 'Providers',
        empty: 'No subtitle providers configured.',
        items: providerItems,
        total: providerItems.length,
        variant: 'cards'
      },
      {
        title: 'Health',
        empty: 'No Bazarr health issues.',
        items: healthItems,
        total: healthItems.length,
        variant: 'alerts'
      }
    ];

    return {
      metrics: [
        metric('Missing movies', movies.total ?? movies.data?.length ?? 0),
        metric('Missing episodes', episodes.total ?? episodes.data?.length ?? 0),
        metric('Providers', providers.data?.length ?? 0),
        metric('Health issues', health.data?.length ?? 0)
      ],
      sections
    };
  }
}
