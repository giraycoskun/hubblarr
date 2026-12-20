import type {
  IntegrationSection,
  IntegrationSnapshot,
  OverviewStat
} from '../../shared/types';
import { formatDate } from '../../shared/format';
import { UpstreamError } from '../errors';
import { requestJson } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface SeerrCounts {
  total?: number;
  movie?: number;
  tv?: number;
  pending?: number;
  approved?: number;
  declined?: number;
  processing?: number;
  available?: number;
  completed?: number;
}

interface SeerrStatus {
  version?: string;
  commitTag?: string;
  updateAvailable?: boolean;
}

interface SeerrRequest {
  id?: number;
  type?: string;
  status?: number | string;
  createdAt?: string;
  media?: { title?: string; mediaType?: string; status?: number };
  requestedBy?: { displayName?: string; username?: string };
}

interface SeerrRequestsResponse {
  results?: SeerrRequest[];
}

const REQUEST_STATUS: Record<number, string> = {
  1: 'Pending',
  2: 'Approved',
  3: 'Declined',
  4: 'Failed',
  5: 'Completed'
};

function statusLabel(status: number | string | undefined): string {
  if (typeof status === 'number') return REQUEST_STATUS[status] ?? `Status ${status}`;
  return status ? String(status) : 'Unknown';
}

function statusTone(status: number | string | undefined): 'ok' | 'warn' | 'error' | 'info' {
  if (status === 1 || status === 'pending') return 'warn';
  if (status === 3 || status === 4 || status === 'declined' || status === 'failed') return 'error';
  if (status === 2 || status === 'approved') return 'info';
  return 'ok';
}

function metric(label: string, value: number): OverviewStat {
  return { label, value: value.toLocaleString() };
}

export class SeerrAdapter implements ServiceAdapter {
  readonly type = 'seerr' as const;
  private readonly apiBase: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!secrets.apiKey) throw new UpstreamError(service.name, undefined, 'API key is missing', 'auth');
    const base = service.baseUrl.replace(/\/+$/, '');
    this.apiBase = base.endsWith('/api/v1') ? base : `${base}/api/v1`;
  }

  private get<T>(path: string): Promise<T> {
    return requestJson<T>(this.service.name, {
      url: `${this.apiBase}${path}`,
      headers: { Accept: 'application/json', 'X-Api-Key': this.secrets.apiKey! }
    });
  }

  private post<T>(path: string): Promise<T> {
    return requestJson<T>(this.service.name, {
      url: `${this.apiBase}${path}`,
      method: 'POST',
      headers: { Accept: 'application/json', 'X-Api-Key': this.secrets.apiKey! }
    });
  }

  async requestAction(id: number, action: 'approve' | 'decline'): Promise<{ message: string }> {
    await this.post<unknown>(`/request/${id}/${action}`);
    return { message: action === 'approve' ? 'Request approved' : 'Request declined' };
  }

  async ping(): Promise<AdapterPing> {
    const [status] = await Promise.all([
      this.get<SeerrStatus>('/status'),
      this.get<SeerrCounts>('/request/count')
    ]);
    return { appName: 'Seerr', version: status.version ?? 'unknown' };
  }

  async overview(): Promise<OverviewStat[]> {
    const counts = await this.get<SeerrCounts>('/request/count');
    return [
      metric('Pending', counts.pending ?? 0),
      metric('Processing', counts.processing ?? 0),
      metric('Available', counts.available ?? 0),
      metric('Requests', counts.total ?? 0)
    ];
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [counts, status, recent] = await Promise.all([
      this.get<SeerrCounts>('/request/count'),
      this.get<SeerrStatus>('/status'),
      this.get<SeerrRequestsResponse>('/request?take=8').catch(() => ({ results: [] }))
    ]);

    const requests = recent.results ?? [];
    const requestItems = requests.map((request) => {
      const kind = request.media?.mediaType ?? request.type;
      const kindLabel = kind === 'movie' ? 'Movie' : kind === 'tv' ? 'TV' : 'Media';
      const title = request.media?.title ?? `${kindLabel} request${request.id ? ` #${request.id}` : ''}`;
      const requester = request.requestedBy?.displayName ?? request.requestedBy?.username;
      const pending = request.status === 1 || request.status === 'pending';
      return {
        ...(request.id ? { id: String(request.id) } : {}),
        title,
        subtitle: [requester, statusLabel(request.status)].filter(Boolean).join(' · '),
        ...(request.createdAt ? { meta: formatDate(request.createdAt, { month: 'short', day: 'numeric' }) } : {}),
        tone: statusTone(request.status),
        ...(pending
          ? {
              actions: [
                { label: 'Approve', action: 'approve' as const },
                { label: 'Decline', action: 'decline' as const }
              ]
            }
          : {})
      };
    });

    const sections: IntegrationSection[] = [
      {
        title: 'Recent requests',
        empty: 'No requests have been made yet.',
        items: requestItems
      },
      {
        title: 'Server',
        items: [
          {
            title: 'Seerr request service',
            subtitle: `Version ${status.version ?? 'unknown'}`,
            ...(status.updateAvailable ? { meta: 'Update available', tone: 'warn' as const } : { tone: 'ok' as const })
          }
        ]
      }
    ];

    return {
      metrics: [
        metric('Pending', counts.pending ?? 0),
        metric('Processing', counts.processing ?? 0),
        metric('Available', counts.available ?? 0),
        metric('Requests', counts.total ?? 0)
      ],
      sections
    };
  }
}
