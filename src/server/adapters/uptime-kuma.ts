import type {
  IntegrationItem,
  IntegrationSection,
  IntegrationSnapshot,
  IntegrationTone,
  OverviewStat
} from '../../shared/types';
import { UpstreamError } from '../errors';
import { requestJson } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface UptimeKumaMonitor {
  id: number;
  name?: string;
  type?: string;
  url?: string;
}

interface UptimeKumaGroup {
  id?: number;
  name?: string;
  monitorList?: UptimeKumaMonitor[];
}

interface UptimeKumaIncident {
  id?: number;
  title?: string;
  content?: string;
  style?: string;
  pin?: boolean;
  active?: boolean;
  createdDate?: string;
  lastUpdatedDate?: string;
}

interface UptimeKumaMaintenance {
  id?: number;
  title?: string;
  description?: string;
  active?: boolean;
  status?: string;
}

interface UptimeKumaStatusPage {
  config?: { slug?: string; title?: string };
  incidents?: UptimeKumaIncident[];
  publicGroupList?: UptimeKumaGroup[];
  maintenanceList?: UptimeKumaMaintenance[];
}

interface UptimeKumaBeat {
  status?: number;
  time?: string;
  ping?: number | null;
}

interface UptimeKumaHeartbeats {
  heartbeatList?: Record<string, UptimeKumaBeat[]>;
  uptimeList?: Record<string, number>;
}

interface MonitorView {
  id: string;
  name: string;
  group: string;
  type: string;
  status?: number;
  ping?: number;
  uptime?: number;
}

const STATUS_LABELS: Record<number, string> = {
  0: 'Down',
  1: 'Up',
  2: 'Pending',
  3: 'Maintenance'
};

const ATTENTION_RANK: Record<IntegrationTone, number> = { error: 0, warn: 1, info: 2, ok: 3 };

export function parseUptimeKumaBaseUrl(baseUrl: string): { apiBase: string; slug: string } {
  const url = new URL(baseUrl.replace(/\/+$/, ''));
  const segments = url.pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment));
  let slug = 'default';
  if (segments.length >= 2 && segments[segments.length - 2]?.toLowerCase() === 'status') {
    slug = segments[segments.length - 1]!;
    segments.splice(-2, 2);
  } else if (segments[segments.length - 1]?.toLowerCase() === 'status') {
    segments.pop();
  }
  const apiBase = `${url.origin}${segments.length ? `/${segments.join('/')}` : ''}`;
  return { apiBase, slug: slug.toLowerCase() };
}

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function parseUptime(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return value <= 1 ? value : value / 100;
}

function formatUptime(ratio: number | undefined): string | undefined {
  if (ratio === undefined) return undefined;
  return `${Number((Math.min(ratio, 1) * 100).toFixed(2))}%`;
}

function formatResponseTime(ms: number | undefined): string | undefined {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return undefined;
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

function statusLabel(status: number | undefined): string {
  return status !== undefined ? STATUS_LABELS[status] ?? 'Unknown' : 'Unknown';
}

function monitorTone(status: number | undefined): IntegrationTone {
  if (status === 1) return 'ok';
  if (status === 0) return 'error';
  if (status === 2) return 'warn';
  if (status === 3) return 'info';
  return 'info';
}

function incidentTone(style: string | undefined): IntegrationTone {
  const normalized = style?.toLowerCase();
  if (normalized === 'danger') return 'error';
  if (normalized === 'warning') return 'warn';
  return 'info';
}

function typeLabel(type: string): string {
  return type.replace(/-/g, ' ').toUpperCase();
}

function summarize(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return undefined;
  return clean.length > 140 ? `${clean.slice(0, 137).trimEnd()}…` : clean;
}

function latestBeat(beats: UptimeKumaBeat[] | undefined): UptimeKumaBeat | undefined {
  if (!Array.isArray(beats) || beats.length === 0) return undefined;
  let latest = beats[beats.length - 1]!;
  let latestTime = Date.parse(latest.time ?? '');
  for (const beat of beats) {
    const time = Date.parse(beat.time ?? '');
    if (Number.isFinite(time) && (!Number.isFinite(latestTime) || time >= latestTime)) {
      latest = beat;
      latestTime = time;
    }
  }
  return latest;
}

export class UptimeKumaAdapter implements ServiceAdapter {
  readonly type = 'uptime-kuma' as const;
  private readonly apiBase: string;
  private readonly slug: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    const target = parseUptimeKumaBaseUrl(service.baseUrl);
    this.apiBase = target.apiBase;
    this.slug = target.slug;
  }

  private headers(): Record<string, string> {
    const blocked = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'upgrade']);
    const custom = Object.fromEntries(
      Object.entries(this.secrets.headers ?? {}).filter(([key]) => !blocked.has(key.toLowerCase()))
    );
    return { Accept: 'application/json', ...custom };
  }

  private async get<T>(path: string): Promise<T> {
    try {
      return await requestJson<T>(this.service.name, {
        url: `${this.apiBase}${path}`,
        headers: this.headers()
      });
    } catch (error) {
      if (error instanceof UpstreamError && error.status === 404) {
        throw new UpstreamError(
          this.service.name,
          404,
          'Uptime Kuma status page not found. Check the server URL and status page slug.',
          'http'
        );
      }
      throw error;
    }
  }

  private loadStatusPage(): Promise<UptimeKumaStatusPage> {
    return this.get<UptimeKumaStatusPage>(`/api/status-page/${encodeURIComponent(this.slug)}`);
  }

  private loadHeartbeats(): Promise<UptimeKumaHeartbeats> {
    return this.get<UptimeKumaHeartbeats>(`/api/status-page/heartbeat/${encodeURIComponent(this.slug)}`);
  }

  async ping(): Promise<AdapterPing> {
    const page = await this.loadStatusPage();
    if (
      typeof page !== 'object' ||
      page === null ||
      (!page.config && !Array.isArray(page.publicGroupList))
    ) {
      throw new UpstreamError(
        this.service.name,
        200,
        'The server did not return an Uptime Kuma status page.',
        'invalid'
      );
    }
    return { appName: 'Uptime Kuma' };
  }

  private collectMonitors(page: UptimeKumaStatusPage, heartbeats: UptimeKumaHeartbeats): MonitorView[] {
    const groups = Array.isArray(page.publicGroupList) ? page.publicGroupList : [];
    const heartbeatList = heartbeats.heartbeatList ?? {};
    const uptimeList = heartbeats.uptimeList ?? {};
    const monitors: MonitorView[] = [];

    for (const group of groups) {
      const groupName = group.name?.trim() || 'Monitors';
      const list = Array.isArray(group.monitorList) ? group.monitorList : [];
      for (const monitor of list) {
        const id = String(monitor.id);
        const beat = latestBeat(heartbeatList[id]);
        const ping =
          typeof beat?.ping === 'number' && Number.isFinite(beat.ping) && beat.ping >= 0
            ? beat.ping
            : undefined;
        const uptime = parseUptime(uptimeList[`${id}_24`]);
        monitors.push({
          id,
          name: monitor.name?.trim() || `Monitor ${id}`,
          group: groupName,
          type: monitor.type?.trim() || 'monitor',
          ...(typeof beat?.status === 'number' ? { status: beat.status } : {}),
          ...(ping !== undefined ? { ping } : {}),
          ...(uptime !== undefined ? { uptime } : {})
        });
      }
    }

    return monitors;
  }

  private metrics(monitors: MonitorView[]): OverviewStat[] {
    const up = monitors.filter((monitor) => monitor.status === 1).length;
    const down = monitors.filter((monitor) => monitor.status === 0).length;
    const pings = monitors
      .filter((monitor) => monitor.status === 1)
      .map((monitor) => monitor.ping)
      .filter((value): value is number => value !== undefined);
    const uptimes = monitors
      .map((monitor) => monitor.uptime)
      .filter((value): value is number => value !== undefined);
    return [
      { label: 'Monitors up', value: `${up}/${monitors.length}` },
      { label: 'Down', value: String(down) },
      { label: 'Avg ping', value: formatResponseTime(average(pings)) ?? '—' },
      { label: '24h uptime', value: formatUptime(average(uptimes)) ?? '—' }
    ];
  }

  private monitorAlert(monitor: MonitorView): IntegrationItem | undefined {
    const subtitle = `${monitor.group} · ${typeLabel(monitor.type)}`;
    if (monitor.status === 0) {
      return { title: monitor.name, subtitle, status: 'Down', tone: 'error' };
    }
    if (monitor.status === 2) {
      return { title: monitor.name, subtitle, status: 'Pending', tone: 'warn' };
    }
    if (monitor.status === undefined) {
      return { title: monitor.name, subtitle, status: 'No heartbeat', tone: 'warn' };
    }
    return undefined;
  }

  private incidentItems(page: UptimeKumaStatusPage): IntegrationItem[] {
    const incidents = Array.isArray(page.incidents) ? page.incidents : [];
    return incidents
      .filter((incident) => incident.active !== false && incident.pin !== false)
      .map((incident) => {
        const title = incident.title?.trim() || 'Active incident';
        const subtitle = summarize(incident.content);
        const style = incident.style?.toLowerCase();
        return {
          title,
          ...(subtitle ? { subtitle } : {}),
          status: style === 'danger' ? 'Danger' : style === 'warning' ? 'Warning' : 'Notice',
          tone: incidentTone(incident.style)
        };
      });
  }

  private sections(page: UptimeKumaStatusPage, monitors: MonitorView[]): IntegrationSection[] {
    const incidents = this.incidentItems(page);
    const attention = monitors
      .map((monitor) => this.monitorAlert(monitor))
      .filter((item): item is IntegrationItem => Boolean(item))
      .sort((left, right) => ATTENTION_RANK[left.tone ?? 'info'] - ATTENTION_RANK[right.tone ?? 'info']);

    const monitorItems: IntegrationItem[] = monitors.map((monitor) => {
      const meta: string[] = [];
      const ping = formatResponseTime(monitor.ping);
      if (ping) meta.push(ping);
      const uptime = formatUptime(monitor.uptime);
      if (uptime) meta.push(`24h ${uptime}`);
      return {
        title: monitor.name,
        subtitle: `${monitor.group} · ${typeLabel(monitor.type)}`,
        status: statusLabel(monitor.status),
        ...(meta.length ? { meta: meta.join(' · ') } : {}),
        tone: monitorTone(monitor.status)
      };
    });

    const maintenance = Array.isArray(page.maintenanceList) ? page.maintenanceList : [];
    const maintenanceItems: IntegrationItem[] = maintenance.map((entry) => {
      const title = entry.title?.trim() || 'Scheduled maintenance';
      const subtitle = summarize(entry.description);
      return {
        title,
        ...(subtitle ? { subtitle } : {}),
        status: entry.active ? 'Active' : entry.status ? entry.status.toUpperCase() : 'Scheduled',
        tone: entry.active ? 'warn' : 'info'
      };
    });

    return [
      {
        title: 'Attention',
        empty:
          monitors.length === 0
            ? 'No monitors are attached to this status page.'
            : 'All monitors are up.',
        items: attention,
        total: attention.length,
        variant: 'alerts'
      },
      {
        title: 'Monitors',
        empty: 'No monitors are attached to this status page.',
        items: monitorItems,
        total: monitorItems.length,
        variant: 'cards'
      },
      {
        title: 'Incidents',
        empty: 'No active incidents.',
        items: incidents,
        total: incidents.length,
        variant: 'alerts'
      },
      {
        title: 'Maintenance',
        empty: 'No scheduled maintenance.',
        items: maintenanceItems,
        total: maintenanceItems.length,
        variant: 'alerts'
      }
    ];
  }

  async overview(): Promise<OverviewStat[]> {
    const [page, heartbeats] = await Promise.all([this.loadStatusPage(), this.loadHeartbeats()]);
    return this.metrics(this.collectMonitors(page, heartbeats));
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [page, heartbeats] = await Promise.all([this.loadStatusPage(), this.loadHeartbeats()]);
    const monitors = this.collectMonitors(page, heartbeats);
    return { metrics: this.metrics(monitors), sections: this.sections(page, monitors) };
  }
}
