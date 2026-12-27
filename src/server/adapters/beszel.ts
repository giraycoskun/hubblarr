import { createHash } from 'node:crypto';
import type {
  IntegrationItem,
  IntegrationSection,
  IntegrationSnapshot,
  IntegrationTone,
  OverviewStat
} from '../../shared/types';
import { formatBytes } from '../../shared/format';
import { MfaRequiredError, UpstreamError } from '../errors';
import { requestJson, upstreamHttpError, upstreamRequest, withQuery } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterOptions, AdapterPing, ServiceAdapter } from './types';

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

interface BeszelAuthResponse {
  token?: unknown;
  mfaId?: unknown;
}

interface BeszelSession {
  token: string;
  expiresAt: number;
  issuedAt: number;
  fromMfa: boolean;
}

interface PersistedBeszelSession {
  token: string;
  expiresAt: number;
  issuedAt: number;
  credentialTag: string;
}

const CONTAINER_LIMIT = 12;
const LOAD_THRESHOLD = 90;
const SESSION_REFRESH_MARGIN_MS = 30_000;
const MAX_REFRESH_LEAD_MS = 24 * 60 * 60_000;
const MIN_REFRESH_LEAD_MS = 60_000;
const FALLBACK_SESSION_TTL_MS = 10 * 60_000;
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);
const sessions = new Map<string, BeszelSession>();
const pendingLogins = new Map<string, Promise<BeszelSession>>();

export function clearBeszelSessionCache(): void {
  sessions.clear();
  pendingLogins.clear();
}

function refreshLeadMs(expiresAt: number, issuedAt: number): number {
  const lifetime = Math.max(0, expiresAt - issuedAt);
  return Math.min(MAX_REFRESH_LEAD_MS, Math.max(MIN_REFRESH_LEAD_MS, lifetime / 3));
}

function needsRefresh(session: Pick<BeszelSession, 'expiresAt' | 'issuedAt'>, now: number): boolean {
  return session.expiresAt - now <= refreshLeadMs(session.expiresAt, session.issuedAt);
}

function isUsable(session: Pick<BeszelSession, 'expiresAt'>, now: number): boolean {
  return session.expiresAt > now + SESSION_REFRESH_MARGIN_MS;
}

function sanitizeHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  if (!headers) return {};
  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !BLOCKED_HEADERS.has(key.toLowerCase()))
  );
}

function sessionExpiry(token: string, now: number): number {
  const parts = token.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as {
        exp?: unknown;
      };
      if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) return payload.exp * 1000;
    } catch {
      // Opaque or malformed tokens fall back to a short in-memory lifetime.
    }
  }
  return now + FALLBACK_SESSION_TTL_MS;
}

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
  private readonly authMode: 'login' | 'apiKey';
  private readonly loginKey?: string;
  private readonly credentialTag?: string;
  private persistedSessionToken?: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets,
    private readonly options: AdapterOptions = {}
  ) {
    this.apiBase = service.baseUrl.replace(/\/+$/, '');
    this.persistedSessionToken = secrets.sessionToken;
    if (service.username && secrets.password) {
      this.authMode = 'login';
      const passwordTag = createHash('sha256').update(secrets.password).digest('hex');
      this.loginKey = `${service.id}:${this.apiBase}:${service.username}:${passwordTag}`;
      this.credentialTag = createHash('sha256')
        .update(`${this.apiBase}\n${service.username}\n${secrets.password}`)
        .digest('hex');
    } else if (!service.username && secrets.apiKey) {
      this.authMode = 'apiKey';
    } else if (service.username) {
      throw new UpstreamError(service.name, undefined, 'Beszel password is required', 'auth');
    } else {
      throw new UpstreamError(service.name, undefined, 'Beszel email and password are required', 'auth');
    }
  }

  private headers(token?: string): Record<string, string> {
    return {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...sanitizeHeaders(this.secrets.headers)
    };
  }

  private tokenSession(
    status: number,
    data: BeszelAuthResponse | undefined,
    fromMfa: boolean
  ): BeszelSession {
    if (!data || typeof data.token !== 'string' || !data.token) {
      throw new UpstreamError(
        this.service.name,
        status,
        'Beszel did not return a session token',
        'invalid'
      );
    }
    const now = Date.now();
    return { token: data.token, expiresAt: sessionExpiry(data.token, now), issuedAt: now, fromMfa };
  }

  private persistSession(session: BeszelSession | undefined): void {
    const next =
      session?.fromMfa && this.credentialTag
        ? JSON.stringify({
            token: session.token,
            expiresAt: session.expiresAt,
            issuedAt: session.issuedAt,
            credentialTag: this.credentialTag
          } satisfies PersistedBeszelSession)
        : undefined;
    if (next === this.persistedSessionToken) return;
    this.persistedSessionToken = next;
    this.options.persistSessionToken?.(next);
  }

  private clearPersistedSession(token: string): void {
    if (!this.persistedSessionToken) return;
    try {
      const parsed = JSON.parse(this.persistedSessionToken) as { token?: unknown };
      if (parsed.token !== token) return;
    } catch {
      // Malformed payloads are safe to remove.
    }
    this.persistSession(undefined);
  }

  private loadPersistedSession(now: number): BeszelSession | undefined {
    const raw = this.persistedSessionToken;
    if (!raw) return undefined;
    let parsed: Partial<PersistedBeszelSession>;
    try {
      const value = JSON.parse(raw) as unknown;
      if (!value || typeof value !== 'object') throw new Error('Invalid persisted Beszel session');
      parsed = value as Partial<PersistedBeszelSession>;
    } catch {
      this.persistSession(undefined);
      return undefined;
    }
    const valid =
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed.expiresAt === 'number' &&
      Number.isFinite(parsed.expiresAt) &&
      typeof parsed.issuedAt === 'number' &&
      Number.isFinite(parsed.issuedAt) &&
      typeof parsed.credentialTag === 'string';
    if (!valid) {
      this.persistSession(undefined);
      return undefined;
    }
    // Credential mismatches happen while testing unsaved draft credentials; leave the saved session alone.
    if (parsed.credentialTag !== this.credentialTag) return undefined;
    const session: BeszelSession = {
      token: parsed.token!,
      expiresAt: parsed.expiresAt!,
      issuedAt: parsed.issuedAt!,
      fromMfa: true
    };
    if (!isUsable(session, now)) {
      this.persistSession(undefined);
      return undefined;
    }
    return session;
  }

  private async requestOtpLogin(): Promise<BeszelSession> {
    const response = await upstreamRequest(this.service.name, {
      url: `${this.apiBase}/api/collections/users/request-otp`,
      method: 'POST',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.service.username })
    });
    if (!response.ok) {
      if (response.status === 403) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Beszel does not allow one-time codes for this account',
          'auth'
        );
      }
      throw upstreamHttpError(this.service.name, response.status);
    }
    const data = response.json as { otpId?: unknown } | undefined;
    if (!data || typeof data.otpId !== 'string' || !data.otpId) {
      throw new UpstreamError(
        this.service.name,
        response.status,
        'Beszel did not return an MFA challenge',
        'invalid'
      );
    }
    throw new MfaRequiredError(
      this.service.name,
      'Beszel sent a 6-digit MFA code to your email. Enter it in the MFA code field within 3 minutes, then test again.',
      { otpId: data.otpId }
    );
  }

  private async performOtpLogin(mfaId: string, otpId: string, code: string): Promise<BeszelSession> {
    const response = await upstreamRequest(this.service.name, {
      url: `${this.apiBase}/api/collections/users/auth-with-otp`,
      method: 'POST',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ otpId, password: code, mfaId })
    });
    if (!response.ok) {
      if (response.status === 429) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Too many incorrect MFA codes. Request a new code and try again shortly.',
          'auth'
        );
      }
      if (response.status === 400 || response.status === 401) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Beszel rejected the MFA code or it expired. Enter the latest code, or clear it and test again to send a new one.',
          'auth'
        );
      }
      if (response.status === 403) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Beszel does not allow one-time codes for this account',
          'auth'
        );
      }
      throw upstreamHttpError(this.service.name, response.status);
    }
    return this.tokenSession(response.status, response.json as BeszelAuthResponse | undefined, true);
  }

  private async performLogin(): Promise<BeszelSession> {
    const mfa = this.options.mfa;
    const response = await upstreamRequest(this.service.name, {
      url: `${this.apiBase}/api/collections/users/auth-with-password`,
      method: 'POST',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: this.service.username, password: this.secrets.password })
    });
    const data = response.json as BeszelAuthResponse | undefined;
    if (data && typeof data.mfaId === 'string' && data.mfaId) {
      if (mfa?.code && mfa.otpId) return this.performOtpLogin(data.mfaId, mfa.otpId, mfa.code);
      if (!mfa?.requestOtp) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          "Beszel requires a multi-factor authentication code. Open this connection's edit page and test it to send and enter a code.",
          'auth'
        );
      }
      return this.requestOtpLogin();
    }
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Beszel rejected the email or password',
          'auth'
        );
      }
      if (response.status === 403) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Beszel does not allow password sign-in for this account',
          'auth'
        );
      }
      throw upstreamHttpError(this.service.name, response.status);
    }
    return this.tokenSession(response.status, data, false);
  }

  private async refreshSession(session: BeszelSession): Promise<BeszelSession> {
    const response = await upstreamRequest(this.service.name, {
      url: `${this.apiBase}/api/collections/users/auth-refresh`,
      method: 'POST',
      headers: this.headers(session.token)
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      this.clearPersistedSession(session.token);
      const next = await this.performLogin();
      this.persistSession(next);
      return next;
    }
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    const refreshed = this.tokenSession(
      response.status,
      response.json as BeszelAuthResponse | undefined,
      true
    );
    this.persistSession(refreshed);
    return refreshed;
  }

  private async session(): Promise<BeszelSession> {
    const key = this.loginKey!;
    const now = Date.now();
    const cached = sessions.get(key);
    let candidate: BeszelSession | undefined;
    if (cached) {
      if (!isUsable(cached, now)) {
        sessions.delete(key);
      } else if (!cached.fromMfa || !needsRefresh(cached, now)) {
        return cached;
      } else {
        candidate = cached;
        sessions.delete(key);
      }
    }
    const pending = pendingLogins.get(key);
    if (pending) return pending;
    if (!candidate) {
      const persisted = this.loadPersistedSession(now);
      if (persisted) {
        if (!needsRefresh(persisted, now)) {
          sessions.set(key, persisted);
          return persisted;
        }
        candidate = persisted;
      }
    }
    const work = (candidate
      ? this.refreshSession(candidate)
      : this.performLogin().then((session) => {
          this.persistSession(session);
          return session;
        })
    )
      .then((session) => {
        sessions.set(key, session);
        return session;
      })
      .finally(() => {
        pendingLogins.delete(key);
      });
    pendingLogins.set(key, work);
    return work;
  }

  private async get<T>(
    path: string,
    params?: Record<string, string | number | boolean | undefined>
  ): Promise<T> {
    if (this.authMode === 'apiKey') {
      return requestJson<T>(this.service.name, {
        url: withQuery(`${this.apiBase}${path}`, params ?? {}),
        headers: this.headers(this.secrets.apiKey)
      });
    }
    const key = this.loginKey!;
    let session = await this.session();
    let response = await upstreamRequest(this.service.name, {
      url: withQuery(`${this.apiBase}${path}`, params ?? {}),
      headers: this.headers(session.token)
    });
    if (response.status === 401) {
      const current = sessions.get(key);
      if (current?.token === session.token) {
        sessions.delete(key);
        if (session.fromMfa) this.clearPersistedSession(session.token);
      }
      session = await this.session();
      response = await upstreamRequest(this.service.name, {
        url: withQuery(`${this.apiBase}${path}`, params ?? {}),
        headers: this.headers(session.token)
      });
    }
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    if (response.json === undefined) {
      throw new UpstreamError(
        this.service.name,
        response.status,
        'Beszel returned an unexpected response',
        'invalid'
      );
    }
    return response.json as T;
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
      { label: 'Avg system CPU', value: cpuValues.length ? formatPercent(average(cpuValues)) : '—' },
      { label: 'Avg system memory', value: memoryValues.length ? formatPercent(average(memoryValues)) : '—' },
      { label: 'Containers', value: `${running}/${containers.length}` }
    ];
  }

  private systemItem(system: BeszelSystem): IntegrationItem {
    const info = system.info ?? {};
    const name = system.name ?? system.host ?? 'System';
    const host = info.h || system.host || 'Unknown host';
    const tone = systemTone(system);
    const status =
      system.status === 'down'
        ? 'Down'
        : system.status === 'paused'
          ? 'Paused'
          : system.status === 'pending'
            ? 'Pending'
            : tone === 'warn'
              ? 'Under load'
              : 'Online';
    const uptime = system.status === 'up' ? formatUptime(info.u) : undefined;
    const subtitle = [
      host !== name ? host : undefined,
      info.o,
      uptime ? `up ${uptime}` : undefined
    ]
      .filter((value): value is string => Boolean(value))
      .join(' · ');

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
      title: name,
      ...(subtitle ? { subtitle } : {}),
      status,
      ...(meta ? { meta } : {}),
      tone
    };
  }

  private attentionItems(systems: BeszelSystem[], containers: BeszelContainer[]): IntegrationItem[] {
    const systemNames = new Map(systems.map((system) => [system.id, system.name ?? system.host ?? 'System']));
    const items: IntegrationItem[] = [];

    for (const system of systems) {
      const name = system.name ?? system.host ?? 'System';
      const host = system.info?.h || system.host || 'Unknown host';
      const hostContext = host !== name ? `${host} · ` : '';
      if (system.status === 'down') {
        items.push({
          title: name,
          subtitle: `${hostContext}Not reporting`,
          status: 'Down',
          tone: 'error'
        });
        continue;
      }
      if (system.status === 'paused' || system.status === 'pending') {
        items.push({
          title: name,
          ...(host !== name ? { subtitle: host } : {}),
          status: system.status === 'paused' ? 'Paused' : 'Pending',
          tone: 'warn'
        });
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
          title: name,
          subtitle: `${hostContext}${pressure.join(' · ')}`,
          status: 'Under load',
          tone: 'warn'
        });
      }
    }

    for (const container of containers) {
      if (container.health !== 1 && container.health !== 3) continue;
      const systemName = systemNames.get(container.system ?? '') ?? 'Unknown system';
      const name = container.name ?? 'Unnamed container';
      const unhealthy = container.health === 3;
      items.push({
        title: name,
        subtitle: [systemName, container.status].filter(Boolean).join(' · '),
        status: unhealthy ? 'Unhealthy' : 'Starting',
        tone: unhealthy ? 'error' : 'warn'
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
          subtitle: [systemNames.get(container.system ?? ''), container.status]
            .filter((value): value is string => Boolean(value))
            .join(' · '),
          status: container.health === 3 ? 'Unhealthy' : container.health === 1 ? 'Starting' : undefined,
          meta,
          tone: containerTone(container)
        };
      });

    const attention = this.attentionItems(systems, containers);
    const sections: IntegrationSection[] = [
      {
        title: 'Attention',
        empty:
          systems.length === 0 && containers.length === 0
            ? 'No systems or containers are available.'
            : 'All monitored systems and containers are healthy.',
        items: attention,
        total: attention.length,
        variant: 'alerts'
      },
      {
        title: 'Systems',
        empty: 'No systems are shared with this Beszel user.',
        items: systems.map((system) => this.systemItem(system)),
        total: systems.length,
        variant: 'cards'
      },
      {
        title: 'Busiest containers',
        empty: 'No container stats are available.',
        items: containerItems,
        total: containers.length,
        variant: 'cards'
      }
    ];

    return { metrics: this.metrics(systems, containers), sections };
  }
}
