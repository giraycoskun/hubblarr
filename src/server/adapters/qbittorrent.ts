import { QUEUE_STATUSES, type DownloadSummary, type OverviewStat, type QueueItem, type QueueStatus } from '../../shared/types';
import { formatBps } from '../../shared/format';
import { UpstreamError } from '../errors';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, DownloadActionPayload, ServiceAdapter } from './types';
import { upstreamHttpError, upstreamRequest, withQuery } from './http';

interface QbitTorrent {
  hash: string;
  name: string;
  size?: number;
  progress?: number;
  dlspeed?: number;
  upspeed?: number;
  eta?: number;
  state?: string;
  category?: string;
  tags?: string;
  num_seeds?: number;
  num_leechs?: number;
  ratio?: number;
}

interface QbitTransfer {
  dl_info_speed?: number;
  up_info_speed?: number;
  dl_info_data?: number;
  up_info_data?: number;
  connection_status?: string;
}

const sessions = new Map<string, string>();

function mapState(state: string | undefined): QueueStatus {
  switch (state) {
    case 'downloading':
    case 'metaDL':
    case 'forcedDL':
    case 'allocating':
      return 'downloading';
    case 'stalledDL':
      return 'queued';
    case 'queuedDL':
    case 'queuedUP':
      return 'queued';
    case 'pausedDL':
    case 'pausedUP':
    case 'stoppedDL':
    case 'stoppedUP':
      return 'paused';
    case 'uploading':
    case 'stalledUP':
    case 'forcedUP':
      return 'seeding';
    case 'checkingDL':
    case 'checkingUP':
    case 'checkingResumeData':
    case 'moving':
      return 'checking';
    case 'error':
    case 'missingFiles':
      return 'error';
    default:
      return 'unknown';
  }
}

function countStatuses(statuses: QueueStatus[]): Record<QueueStatus, number> {
  const counts = Object.fromEntries(QUEUE_STATUSES.map((status) => [status, 0])) as Record<QueueStatus, number>;
  for (const status of statuses) counts[status] += 1;
  return counts;
}

function parseCookies(headers: Headers): string[] {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === 'function') return getSetCookie.call(headers);
  const combined = headers.get('set-cookie');
  return combined ? [combined] : [];
}

export class QbittorrentAdapter implements ServiceAdapter {
  readonly type = 'qbittorrent' as const;
  private readonly base: string;
  private readonly sessionKey: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    this.base = service.baseUrl.replace(/\/+$/, '');
    this.sessionKey = `${service.id}:${this.base}`;
  }

  private customHeaders(): Record<string, string> {
    const blocked = new Set(['host', 'content-length', 'cookie', 'origin', 'referer']);
    return Object.fromEntries(
      Object.entries(this.secrets.headers ?? {}).filter(([key]) => !blocked.has(key.toLowerCase()))
    );
  }

  private async login(): Promise<string> {
    if (!this.service.username || !this.secrets.password) {
      throw new UpstreamError(this.service.name, undefined, 'Username and password are required', 'auth');
    }
    const response = await upstreamRequest(this.service.name, {
      url: `${this.base}/api/v2/auth/login`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: `${this.base}/`,
        Origin: this.base,
        ...this.customHeaders()
      },
      body: new URLSearchParams({
        username: this.service.username,
        password: this.secrets.password
      }).toString()
    });
    if (response.status === 401 || response.status === 403) throw upstreamHttpError(this.service.name, response.status);
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    if (!response.text.trim().startsWith('Ok')) {
      throw new UpstreamError(this.service.name, response.status, 'qBittorrent rejected the username or password', 'auth');
    }
    const cookies = parseCookies(response.headers);
    const sid = cookies
      .map((cookie) => cookie.split(';')[0]?.trim() ?? '')
      .find((cookie) => cookie.startsWith('SID='));
    if (!sid) {
      throw new UpstreamError(this.service.name, response.status, 'qBittorrent did not return a session cookie', 'invalid');
    }
    sessions.set(this.sessionKey, sid.slice(4));
    return sid.slice(4);
  }

  private async request(
    path: string,
    options: { method?: 'GET' | 'POST'; params?: Record<string, string | number | boolean | undefined>; form?: Record<string, string | number | undefined>; retry?: boolean } = {}
  ): Promise<{ response: Awaited<ReturnType<typeof upstreamRequest>>; body: string }> {
    let sid = sessions.get(this.sessionKey) ?? (await this.login());
    const execute = async (session: string) =>
      upstreamRequest(this.service.name, {
        url: withQuery(`${this.base}${path}`, options.params ?? {}),
        method: options.method ?? 'GET',
        headers: {
          Cookie: `SID=${session}`,
          Referer: `${this.base}/`,
          Accept: 'application/json',
          ...(options.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
          ...this.customHeaders()
        },
        body: options.form ? new URLSearchParams(options.form as Record<string, string>).toString() : undefined
      });
    let response = await execute(sid);
    if (response.status === 403 && options.retry !== false) {
      sessions.delete(this.sessionKey);
      sid = await this.login();
      response = await execute(sid);
    }
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    return { response, body: response.text };
  }

  private async json<T>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
    const { response } = await this.request(path, { params });
    if (response.json === undefined) {
      throw new UpstreamError(this.service.name, response.status, 'qBittorrent returned an unexpected response', 'invalid');
    }
    return response.json as T;
  }

  async ping(): Promise<AdapterPing> {
    const { body } = await this.request('/api/v2/app/version');
    return { appName: 'qBittorrent', version: body.trim() || 'unknown' };
  }

  private async torrents(): Promise<QbitTorrent[]> {
    return this.json<QbitTorrent[]>('/api/v2/torrents/info');
  }

  private async transfer(): Promise<QbitTransfer> {
    return this.json<QbitTransfer>('/api/v2/transfer/info');
  }

  async overview(): Promise<OverviewStat[]> {
    const [torrents, transfer] = await Promise.all([this.torrents(), this.transfer()]);
    const active = torrents.filter((torrent) => mapState(torrent.state) === 'downloading').length;
    return [
      { label: 'Download', value: formatBps(transfer.dl_info_speed) },
      { label: 'Upload', value: formatBps(transfer.up_info_speed) },
      { label: 'Torrents', value: String(torrents.length) },
      { label: 'Active', value: String(active) }
    ];
  }

  async downloadSummary(): Promise<DownloadSummary> {
    const [torrents, transfer] = await Promise.all([this.torrents(), this.transfer()]);
    const statuses = torrents.map((torrent) => mapState(torrent.state));
    const statusCounts = countStatuses(statuses);
    const active = statuses.filter((status) => status === 'downloading' || status === 'seeding').length;
    const paused = statuses.filter((status) => status === 'paused').length;
    const queued = statuses.filter((status) => status === 'queued').length;
    return {
      serviceId: this.service.id,
      serviceName: this.service.name,
      serviceType: 'qbittorrent',
      downloadBps: transfer.dl_info_speed ?? 0,
      uploadBps: transfer.up_info_speed ?? 0,
      active,
      paused,
      queued,
      statusCounts,
      stats: [
        { label: 'Download', value: formatBps(transfer.dl_info_speed) },
        { label: 'Upload', value: formatBps(transfer.up_info_speed) },
        { label: 'Active', value: String(active) }
      ]
    };
  }

  async queue(): Promise<QueueItem[]> {
    const torrents = await this.torrents();
    return torrents
      .map((torrent): QueueItem => {
        const status = mapState(torrent.state);
        const speed =
          status === 'downloading' || status === 'queued'
            ? torrent.dlspeed
            : status === 'seeding'
              ? torrent.upspeed
              : torrent.dlspeed || torrent.upspeed;
        return {
          key: `${this.service.id}:${torrent.hash}`,
          serviceId: this.service.id,
          serviceName: this.service.name,
          serviceType: 'qbittorrent',
          upstreamId: torrent.hash,
          name: torrent.name,
          status,
          progress: Math.max(0, Math.min(1, torrent.progress ?? 0)),
          sizeBytes: torrent.size,
          speedBps: speed && speed > 0 ? speed : undefined,
          etaSeconds: status === 'downloading' && torrent.eta !== undefined ? torrent.eta : undefined,
          category: torrent.category || undefined,
          detail: torrent.state
        };
      })
      .sort((a, b) => {
        const order: Record<QueueStatus, number> = {
          downloading: 0,
          checking: 1,
          queued: 2,
          seeding: 3,
          paused: 4,
          error: 5,
          completed: 6,
          unknown: 7
        };
        return order[a.status] - order[b.status] || a.name.localeCompare(b.name);
      });
  }

  async downloadAction(payload: DownloadActionPayload): Promise<{ message: string }> {
    const hashes = payload.all ? 'all' : (payload.hashes ?? []).join('|');
    if (!hashes) throw new UpstreamError(this.service.name, 400, 'Select at least one torrent', 'invalid');
    const endpoint: Record<DownloadActionPayload['action'], string> = {
      pause: '/api/v2/torrents/pause',
      resume: '/api/v2/torrents/resume',
      delete: '/api/v2/torrents/delete',
      recheck: '/api/v2/torrents/recheck',
      reannounce: '/api/v2/torrents/reannounce'
    };
    const form: Record<string, string> = { hashes };
    if (payload.action === 'delete') form.deleteFiles = payload.deleteFiles ? 'true' : 'false';
    await this.request(endpoint[payload.action], { method: 'POST', form, retry: false });
    const verb: Record<DownloadActionPayload['action'], string> = {
      pause: 'Paused',
      resume: 'Resumed',
      delete: 'Removed',
      recheck: 'Recheck started',
      reannounce: 'Reannounce requested'
    };
    return { message: verb[payload.action] };
  }
}
