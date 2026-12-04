import { QUEUE_STATUSES, type DownloadSummary, type OverviewStat, type QueueItem, type QueueStatus } from '../../shared/types';
import { formatBps } from '../../shared/format';
import { UpstreamError } from '../errors';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, DownloadActionPayload, ServiceAdapter } from './types';
import { requestJson } from './http';

interface SabSlot {
  nzo_id?: string;
  filename?: string;
  mb?: number;
  mbleft?: number;
  percentage?: string;
  status?: string;
  timeleft?: string;
  cat?: string;
  priority?: string;
}

interface SabQueue {
  speed?: string;
  kbpersec?: string;
  mbleft?: string;
  mb?: string;
  noofslots?: number;
  timeleft?: string;
  diskspace1?: string;
  diskspace2?: string;
  pause_int?: string;
  slots?: SabSlot[];
}

function parseEta(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parts = value.split(':').map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return undefined;
  if (parts.length === 3) return (parts[0]! * 3600) + (parts[1]! * 60) + parts[2]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  return undefined;
}

function mapStatus(status: string | undefined): QueueStatus {
  const normalized = (status ?? '').toLowerCase();
  if (normalized.includes('paus')) return 'paused';
  if (normalized.includes('download')) return 'downloading';
  if (normalized.includes('queue')) return 'queued';
  if (normalized.includes('check') || normalized.includes('repair') || normalized.includes('extract') || normalized.includes('verif')) {
    return 'checking';
  }
  if (normalized.includes('fail')) return 'error';
  if (normalized.includes('complete')) return 'completed';
  return 'unknown';
}

function countStatuses(statuses: QueueStatus[]): Record<QueueStatus, number> {
  const counts = Object.fromEntries(QUEUE_STATUSES.map((status) => [status, 0])) as Record<QueueStatus, number>;
  for (const status of statuses) counts[status] += 1;
  return counts;
}

export class SabnzbdAdapter implements ServiceAdapter {
  readonly type = 'sabnzbd' as const;
  private readonly base: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!secrets.apiKey) throw new UpstreamError(service.name, undefined, 'API key is missing', 'auth');
    this.base = service.baseUrl.replace(/\/+$/, '');
  }

  private apiUrl(params: Record<string, string | number | undefined>): string {
    const url = new URL(`${this.base}/api`);
    url.searchParams.set('output', 'json');
    url.searchParams.set('apikey', this.secrets.apiKey!);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  private async call<T>(params: Record<string, string | number | undefined>): Promise<T> {
    const response = await requestJson<Record<string, unknown>>(this.service.name, {
      url: this.apiUrl(params),
      headers: { Accept: 'application/json' }
    });
    if (response.status === false) {
      const message = typeof response.error === 'string' ? response.error : 'SABnzbd rejected the request';
      const kind = /api.?key|auth|login/i.test(message) ? 'auth' : 'invalid';
      throw new UpstreamError(this.service.name, undefined, message, kind);
    }
    return response as T;
  }

  async ping(): Promise<AdapterPing> {
    const result = await this.call<{ version?: string }>({ mode: 'version' });
    return { appName: 'SABnzbd', version: result.version ?? 'unknown' };
  }

  private async queueData(): Promise<SabQueue> {
    const result = await this.call<{ queue?: SabQueue }>({ mode: 'queue' });
    return result.queue ?? {};
  }

  async overview(): Promise<OverviewStat[]> {
    const queue = await this.queueData();
    const speed = Number(queue.kbpersec ?? 0) * 1024;
    return [
      { label: 'Download', value: formatBps(speed) },
      { label: 'Queue', value: String(queue.noofslots ?? queue.slots?.length ?? 0) },
      { label: 'Remaining', value: `${Number(queue.mbleft ?? 0).toFixed(1)} MB` },
      { label: 'Free space', value: `${Number(queue.diskspace1 ?? 0).toFixed(1)} GB` }
    ];
  }

  async downloadSummary(): Promise<DownloadSummary> {
    const queue = await this.queueData();
    const slots = queue.slots ?? [];
    const statuses = slots.map((slot) => mapStatus(slot.status));
    return {
      serviceId: this.service.id,
      serviceName: this.service.name,
      serviceType: 'sabnzbd',
      downloadBps: Number(queue.kbpersec ?? 0) * 1024,
      uploadBps: 0,
      active: statuses.filter((status) => status === 'downloading').length,
      paused: statuses.filter((status) => status === 'paused').length,
      queued: statuses.filter((status) => status === 'queued').length,
      statusCounts: countStatuses(statuses),
      freeBytes: Number(queue.diskspace1 ?? 0) * 1024 ** 3,
      stats: [
        { label: 'Download', value: formatBps(Number(queue.kbpersec ?? 0) * 1024) },
        { label: 'Queue', value: String(queue.noofslots ?? slots.length) },
        { label: 'Free', value: `${Number(queue.diskspace1 ?? 0).toFixed(0)} GB` }
      ]
    };
  }

  async queue(): Promise<QueueItem[]> {
    const queue = await this.queueData();
    const speed = Number(queue.kbpersec ?? 0) * 1024;
    return (queue.slots ?? [])
      .filter((slot) => slot.nzo_id)
      .map((slot): QueueItem => {
        const status = mapStatus(slot.status);
        const total = Number(slot.mb ?? 0) * 1024 ** 2;
        const remaining = Number(slot.mbleft ?? 0) * 1024 ** 2;
        const progress = total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 0;
        return {
          key: `${this.service.id}:${slot.nzo_id}`,
          serviceId: this.service.id,
          serviceName: this.service.name,
          serviceType: 'sabnzbd',
          upstreamId: slot.nzo_id!,
          name: slot.filename ?? 'Untitled download',
          status,
          progress,
          sizeBytes: total,
          speedBps: status === 'downloading' ? speed : undefined,
          etaSeconds: status === 'downloading' ? parseEta(slot.timeleft) : undefined,
          category: slot.cat || undefined,
          detail: slot.status
        };
      });
  }

  async downloadAction(payload: DownloadActionPayload): Promise<{ message: string }> {
    if (payload.action === 'recheck' || payload.action === 'reannounce') {
      throw new UpstreamError(this.service.name, 400, 'SABnzbd does not support that action', 'invalid');
    }
    if (payload.action === 'pause' || payload.action === 'resume') {
      await this.call({ mode: payload.action });
      return { message: payload.action === 'pause' ? 'Queue paused' : 'Queue resumed' };
    }
    const hashes = payload.hashes ?? [];
    if (hashes.length === 0) throw new UpstreamError(this.service.name, 400, 'Select at least one download', 'invalid');
    for (const id of hashes) {
      await this.call({ mode: 'queue', name: 'delete', value: id, del_files: payload.deleteFiles ? 1 : 0 });
    }
    return { message: payload.deleteFiles ? 'Removed with files' : 'Removed from the queue' };
  }

  async history(limit = 20): Promise<{ id: string; name: string; status: string; completedAt?: string }[]> {
    const result = await this.call<{ history?: { slots?: { nzo_id?: string; name?: string; status?: string; completed?: number }[] } }>({
      mode: 'history',
      limit
    });
    return (result.history?.slots ?? [])
      .filter((slot) => slot.nzo_id)
      .map((slot) => ({
        id: slot.nzo_id!,
        name: slot.name ?? 'Untitled',
        status: slot.status ?? 'Unknown',
        completedAt: slot.completed ? new Date(slot.completed * 1000).toISOString() : undefined
      }));
  }
}
