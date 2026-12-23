import type {
  IntegrationSection,
  IntegrationSnapshot,
  OverviewStat
} from '../../shared/types';
import { requestJson } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface ProwlarrIndexer {
  id?: number;
  name?: string;
  enable?: boolean;
  protocol?: string;
  implementationName?: string;
}

interface ProwlarrHealthIssue {
  source?: string;
  type?: string;
  message?: string;
}

interface ProwlarrIndexerStats {
  indexerId?: number;
  numberOfQueries?: number;
  numberOfGrabs?: number;
}

interface ProwlarrStats {
  indexers?: ProwlarrIndexerStats[];
}

function metric(label: string, value: number): OverviewStat {
  return { label, value: value.toLocaleString() };
}

function healthTone(type: string | undefined): 'ok' | 'warn' | 'error' | 'info' {
  if (type === 'error') return 'error';
  if (type === 'warning') return 'warn';
  return 'info';
}

function healthStatus(type: string | undefined): string {
  if (type === 'error') return 'Error';
  if (type === 'warning') return 'Warning';
  return 'Notice';
}

export class ProwlarrAdapter implements ServiceAdapter {
  readonly type = 'prowlarr' as const;
  private readonly apiBase: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!secrets.apiKey) throw new Error('API key is missing');
    const base = service.baseUrl.replace(/\/+$/, '');
    this.apiBase = base.endsWith('/api/v1') ? base : `${base}/api/v1`;
  }

  private get<T>(path: string): Promise<T> {
    return requestJson<T>(this.service.name, {
      url: `${this.apiBase}${path}`,
      headers: { Accept: 'application/json', 'X-Api-Key': this.secrets.apiKey! }
    });
  }

  async ping(): Promise<AdapterPing> {
    const status = await this.get<{ appName?: string; version?: string }>('/system/status');
    return { appName: status.appName ?? 'Prowlarr', version: status.version ?? 'unknown' };
  }

  private async loadIndexerData(): Promise<{
    indexers: ProwlarrIndexer[];
    health: ProwlarrHealthIssue[];
    stats: ProwlarrIndexerStats[];
  }> {
    const [indexers, health, stats] = await Promise.all([
      this.get<ProwlarrIndexer[]>('/indexer'),
      this.get<ProwlarrHealthIssue[]>('/health'),
      this.get<ProwlarrStats>('/indexerstats').catch(() => ({ indexers: [] }))
    ]);
    return { indexers, health, stats: stats.indexers ?? [] };
  }

  private metrics(data: { indexers: ProwlarrIndexer[]; stats: ProwlarrIndexerStats[] }): OverviewStat[] {
    const queries = data.stats.reduce((sum, item) => sum + (item.numberOfQueries ?? 0), 0);
    const grabs = data.stats.reduce((sum, item) => sum + (item.numberOfGrabs ?? 0), 0);
    return [
      metric('Indexers', data.indexers.length),
      metric('Enabled', data.indexers.filter((indexer) => indexer.enable).length),
      metric('Total queries', queries),
      metric('Total grabs', grabs)
    ];
  }

  async overview(): Promise<OverviewStat[]> {
    return this.metrics(await this.loadIndexerData());
  }

  async integration(): Promise<IntegrationSnapshot> {
    const data = await this.loadIndexerData();
    const indexerItems = data.indexers.map((indexer) => ({
      title: indexer.name ?? 'Unnamed indexer',
      subtitle: indexer.protocol ?? 'Unknown protocol',
      status: indexer.enable ? 'Enabled' : 'Disabled',
      ...(indexer.implementationName ? { meta: indexer.implementationName } : {}),
      tone: indexer.enable ? 'ok' as const : 'warn' as const
    }));
    const healthItems = data.health.map((issue) => ({
      title: issue.source ?? 'Prowlarr health issue',
      subtitle: issue.message ?? 'Needs attention',
      status: healthStatus(issue.type),
      tone: healthTone(issue.type)
    }));
    const sections: IntegrationSection[] = [
      {
        title: 'Indexers',
        empty: 'No indexers configured.',
        items: indexerItems,
        total: indexerItems.length,
        variant: 'cards'
      },
      {
        title: 'Health',
        empty: 'No Prowlarr health issues.',
        items: healthItems,
        total: healthItems.length,
        variant: 'alerts'
      }
    ];
    return { metrics: this.metrics(data), sections };
  }
}
