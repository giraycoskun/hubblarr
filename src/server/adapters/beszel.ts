import type {
  IntegrationItem,
  IntegrationSection,
  IntegrationSnapshot,
  IntegrationTone,
  OverviewStat
} from '../../shared/types';
import { formatBytes } from '../../shared/format';
import { requestJson, withQuery } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface BeszelInfo {
  v?: string;
  version?: string;
}

interface BeszelSystemInfo {
  /** hostname */
  h?: string;
  /** operating system */
  o?: string;
  /** cpu percent */
  cpu?: number;
  /** memory percent */
  mp?: number;
  /** disk percent */
  dp?: number;
  /** uptime in seconds */
  u?: number;
  /** load average */
  la?: number[];
  /** agent version */
  v?: string;
  /** dashboard temperature */
  dt?: number;
}

interface BeszelSystem {
  id: string;
  name?: string;
  host?: string;
  status?: string;
  info?: BeszelSystemInfo;
  updated?: string;
}

interface BeszelContainer {
  id: string;
  system?: string;
  name?: string;
  image?: string;
  status?: string;
  /** 0 none, 1 starting, 2 healthy, 3 unhealthy */
  health?: number;
  cpu?: number;
  memory?: number;
  updatable?: boolean;
}

interface PocketBaseList<T> {
  items?: T[];
  totalItems?: number;
}

const CONTAINER_LIMIT = 12;
const LOAD_THRESHOLD = 90;

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function formatPercent(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}%` : '—';
}

function formatCpu(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${value.toFixed(value >= 10 ? 1 : 2)}%`;
}

function formatUptime(seconds: number | undefined): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 60) return undefined;
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  if (days > 0) return `${days}d ${hours}h`;
  const minutes = Math.floor((seconds % 3_600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function isRunning(status: string | undefined): boolean {
  return /^(up|running)\b/i.test(status ?? '');
}

function systemTone(system: BeszelSystem): IntegrationTone {
  if (system.status === 'down') return 'error';
  if (system.status === 'paused' || system.status === 'pending') return 'warn';
  const info = system.info ?? {};
  if ((info.cpu ?? 0) >= LOAD_THRESHOLD || (info.mp ?? 0) >= LOAD_THRESHOLD || (info.dp ?? 0) >= LOAD_THRESHOLD) {
    return 'warn';
  }
  return 'ok';
}

function containerTone(container: BeszelContainer): IntegrationTone {
  if (container.health === 3) return 'error';
  if (container.health === 1) return 'warn';
  if (!isRunning(container.status)) return 'warn';
  return 'ok';
}

export class BeszelAdapter implements ServiceAdapter {
  readonly type = 'beszel' as const;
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
    return requestJson<T>(this.service.name, {
      url: withQuery(`${this.apiBase}${path}`, params ?? {}),
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.secrets.apiKey!}`
      }
    });
  }

  private list<T>(collection: string, perPage: number, sort?: string): Promise<PocketBaseList<T>> {
    return this.get<PocketBaseList<T>>(`/api/collections/${collection}/records`, {
      perPage,
      ...(sort ? { sort } : {})
    });
  }

  async ping(): Promise<AdapterPing> {
    const info = await this.get<BeszelInfo>('/api/beszel/info');
    return { appName: 'Beszel', version: info.v ?? info.version ?? 'unknown' };
  }

  private async load(): Promise<{ systems: BeszelSystem[]; containers: BeszelContainer[] }> {
    const [systems, containers] = await Promise.all([
      this.list<BeszelSystem>('systems', 200, 'name'),
      this.list<BeszelContainer>('containers', 500, '-cpu')
    ]);
    return {
      systems: Array.isArray(systems.items) ? systems.items : [],
      containers: Array.isArray(containers.items) ? containers.items : []
    };
  }

  private metrics(systems: BeszelSystem[], containers: BeszelContainer[]): OverviewStat[] {
    const online = systems.filter((system) => system.status === 'up');
    const cpuValues = online
      .map((system) => system.info?.cpu)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const memoryValues = online
      .map((system) => system.info?.mp)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const running = containers.filter((container) => isRunning(container.status)).length;
    return [
      { label: 'Systems up', value: `${online.length}/${systems.length}` },
      { label: 'Avg CPU', value: cpuValues.length ? formatPercent(average(cpuValues)) : '—' },
      { label: 'Avg memory', value: memoryValues.length ? formatPercent(average(memoryValues)) : '—' },
      { label: 'Containers', value: `${running}/${containers.length}` }
    ];
  }

  private systemItem(system: BeszelSystem): IntegrationItem {
    const info = system.info ?? {};
    const host = info.h || system.host || 'Unknown host';
    const subtitle = [host, info.o, system.status && system.status !== 'up' ? system.status : undefined].filter(
      (value): value is string => Boolean(value)
    );
    const uptime = system.status === 'up' ? formatUptime(info.u) : undefined;
    if (uptime) subtitle.push(`up ${uptime}`);

    const meta =
      system.status === 'up'
        ? [
            typeof info.cpu === 'number' ? `CPU ${formatPercent(info.cpu)}` : undefined,
            typeof info.mp === 'number' ? `RAM ${formatPercent(info.mp)}` : undefined,
            typeof info.dp === 'number' ? `Disk ${formatPercent(info.dp)}` : undefined,
            Array.isArray(info.la) && typeof info.la[0] === 'number'
              ? `Load ${info.la[0].toFixed(2)}`
              : undefined
          ]
            .filter((value): value is string => Boolean(value))
            .join(' · ')
        : undefined;

    return {
      title: system.name ?? host,
      subtitle: subtitle.join(' · '),
      ...(meta ? { meta } : {}),
      tone: systemTone(system)
    };
  }

  private attentionItems(systems: BeszelSystem[], containers: BeszelContainer[]): IntegrationItem[] {
    const systemNames = new Map(systems.map((system) => [system.id, system.name ?? system.host ?? 'System']));
    const items: IntegrationItem[] = [];

    for (const system of systems) {
      const name = system.name ?? system.host ?? 'System';
      const host = system.info?.h || system.host || 'Unknown host';
      if (system.status === 'down') {
        items.push({ title: `${name} is down`, subtitle: `${host} · Not reporting`, tone: 'error' });
        continue;
      }
      if (system.status === 'paused' || system.status === 'pending') {
        items.push({ title: `${name} is ${system.status}`, subtitle: host, tone: 'warn' });
        continue;
      }
      const info = system.info ?? {};
      const pressure = [
        (info.cpu ?? 0) >= LOAD_THRESHOLD ? `CPU ${formatPercent(info.cpu)}` : undefined,
        (info.mp ?? 0) >= LOAD_THRESHOLD ? `Memory ${formatPercent(info.mp)}` : undefined,
        (info.dp ?? 0) >= LOAD_THRESHOLD ? `Disk ${formatPercent(info.dp)}` : undefined
      ].filter((value): value is string => Boolean(value));
      if (pressure.length > 0) {
        items.push({
          title: `${name} is under load`,
          subtitle: `${host} · ${pressure.join(' · ')}`,
          tone: 'warn'
        });
      }
    }

    for (const container of containers) {
      if (container.health !== 1 && container.health !== 3) continue;
      const systemName = systemNames.get(container.system ?? '') ?? 'Unknown system';
      items.push({
        title: `${container.name ?? 'Container'} is ${container.health === 3 ? 'unhealthy' : 'starting'}`,
        subtitle: [systemName, container.status].filter(Boolean).join(' · '),
        tone: container.health === 3 ? 'error' : 'warn'
      });
    }

    const rank: Record<IntegrationTone, number> = { error: 0, warn: 1, info: 2, ok: 3 };
    return items.sort((left, right) => rank[left.tone ?? 'info'] - rank[right.tone ?? 'info']);
  }

  async overview(): Promise<OverviewStat[]> {
    const { systems, containers } = await this.load();
    return this.metrics(systems, containers);
  }

  async integration(): Promise<IntegrationSnapshot> {
    const { systems, containers } = await this.load();
    const systemNames = new Map(systems.map((system) => [system.id, system.name ?? system.host ?? 'System']));
    const containerItems = [...containers]
      .sort((left, right) => (right.cpu ?? 0) - (left.cpu ?? 0))
      .slice(0, CONTAINER_LIMIT)
      .map((container) => {
        const meta = [
          `CPU ${formatCpu(container.cpu)}`,
          typeof container.memory === 'number' && container.memory > 0 ? formatBytes(container.memory) : undefined,
          container.updatable ? 'Update available' : undefined
        ]
          .filter((value): value is string => Boolean(value))
          .join(' · ');
        return {
          title: container.name ?? 'Unnamed container',
          subtitle: [systemNames.get(container.system ?? ''), container.status].filter(Boolean).join(' · '),
          meta,
          tone: containerTone(container)
        };
      });

    const sections: IntegrationSection[] = [
      {
        title: 'Attention',
        empty:
          systems.length === 0 && containers.length === 0
            ? 'No systems or containers are available.'
            : 'All monitored systems and containers are healthy.',
        items: this.attentionItems(systems, containers)
      },
      {
        title: 'Systems',
        empty: 'No systems are shared with this Beszel user.',
        items: systems.map((system) => this.systemItem(system))
      },
      {
        title: 'Busiest containers',
        empty: 'No container stats are available.',
        items: containerItems
      }
    ];

    return { metrics: this.metrics(systems, containers), sections };
  }
}
