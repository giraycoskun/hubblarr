import type { LibraryItem, MediaKind } from '../shared/types';
import { UpstreamError } from './errors';
import {
  librarySourceKey,
  notifyServiceUsers,
  serviceDestination,
  type LibraryChange,
  type NotificationContext,
  type ServiceNotification
} from './notifications';
import { createServiceAdapter } from './services/factory';
import type { ServiceRecord } from './store';

export interface LibrarySnapshotItem {
  id: number;
  title: string;
  kind: MediaKind;
  year?: number;
  have: number;
  sizeBytes: number | null;
  quality: string | null;
  fileId: number | null;
}

export interface MonitorRunResult {
  services: number;
  libraries: number;
}

const LIBRARY_SNAPSHOT_VERSION = 2;

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function snapshotOf(items: LibraryItem[]): LibrarySnapshotItem[] {
  return items
    .map((item) => ({
      id: item.upstreamId,
      title: item.title,
      kind: item.kind,
      ...(item.year !== undefined ? { year: item.year } : {}),
      have: Math.max(0, item.stats.have ?? (item.hasFile ? 1 : 0)),
      sizeBytes: numberOrNull(item.stats.sizeBytes),
      quality: item.quality ?? null,
      fileId: numberOrNull(item.fileId)
    }))
    .sort((left, right) => left.id - right.id);
}

function parseSnapshot(raw: string | null | undefined): LibrarySnapshotItem[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { version?: unknown; items?: unknown } | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== LIBRARY_SNAPSHOT_VERSION ||
      !Array.isArray(parsed.items)
    ) {
      return undefined;
    }
    const items: LibrarySnapshotItem[] = [];
    for (const entry of parsed.items) {
      if (
        typeof entry !== 'object' ||
        entry === null ||
        typeof (entry as { id?: unknown }).id !== 'number' ||
        typeof (entry as { title?: unknown }).title !== 'string' ||
        typeof (entry as { have?: unknown }).have !== 'number' ||
        ((entry as { kind?: unknown }).kind !== 'series' && (entry as { kind?: unknown }).kind !== 'movie')
      ) {
        continue;
      }
      const item = entry as {
        id: number;
        title: string;
        kind: MediaKind;
        year?: unknown;
        have: number;
        sizeBytes?: unknown;
        quality?: unknown;
        fileId?: unknown;
      };
      items.push({
        id: item.id,
        title: item.title,
        kind: item.kind,
        ...(typeof item.year === 'number' ? { year: item.year } : {}),
        have: item.have,
        sizeBytes: numberOrNull(item.sizeBytes),
        quality: typeof item.quality === 'string' && item.quality ? item.quality : null,
        fileId: numberOrNull(item.fileId)
      });
    }
    return items;
  } catch {
    return undefined;
  }
}

function mediaLabel(item: LibrarySnapshotItem): string {
  return item.year !== undefined ? `${item.title} (${item.year})` : item.title;
}

function fileMetadataChanged(previous: LibrarySnapshotItem, current: LibrarySnapshotItem): boolean {
  return (
    previous.sizeBytes !== current.sizeBytes ||
    previous.quality !== current.quality ||
    previous.fileId !== current.fileId
  );
}

function unavailableTitle(serviceName: string, kind: string): string {
  if (kind === 'auth') return `${serviceName}: authentication failed`;
  if (kind === 'timeout') return `${serviceName} did not respond`;
  if (kind === 'network') return `Cannot reach ${serviceName}`;
  return `${serviceName}: connection problem`;
}

function episodeChangeTitle(serviceName: string, count: number, added: boolean): string {
  if (added) return count === 1 ? `New episode on ${serviceName}` : `${count} new episodes on ${serviceName}`;
  return count === 1 ? `Episode deleted from ${serviceName}` : `${count} episodes deleted from ${serviceName}`;
}

function libraryNotifications(
  service: ServiceRecord,
  previous: LibrarySnapshotItem[],
  current: LibrarySnapshotItem[]
): ServiceNotification[] {
  const before = new Map(previous.map((item) => [item.id, item]));
  const after = new Map(current.map((item) => [item.id, item]));
  const notifications: ServiceNotification[] = [];
  const itemUrl = (id: number) => `/library/${service.id}/${id}`;
  const tag = (id: number) => `hubblarr-library-${service.id}-${id}`;
  const sourceKey = (change: LibraryChange, id: number) => librarySourceKey(service.id, change, id);

  for (const item of previous) {
    if (after.has(item.id)) continue;
    notifications.push({
      eventType: 'LibraryRemoved',
      category: 'library',
      title: `Removed from ${service.name}`,
      body: mediaLabel(item),
      url: `/library?service=${service.id}`,
      tag: tag(item.id),
      sourceKey: sourceKey('removed', item.id),
      origin: 'monitor'
    });
  }

  for (const item of current) {
    const prior = before.get(item.id);
    if (!prior) {
      notifications.push({
        eventType: 'LibraryAdded',
        category: 'library',
        title: `Added to ${service.name}`,
        body: mediaLabel(item),
        url: itemUrl(item.id),
        tag: tag(item.id),
        sourceKey: sourceKey('added', item.id),
        origin: 'monitor'
      });
      continue;
    }
    const delta = item.have - prior.have;
    if (delta === 0) {
      if (item.have > 0 && prior.have > 0 && fileMetadataChanged(prior, item)) {
        const movie = item.kind === 'movie';
        notifications.push({
          eventType: movie ? 'MovieFileUpgraded' : 'EpisodesUpgraded',
          category: 'library',
          title: movie ? `Movie upgraded on ${service.name}` : `Episode files upgraded on ${service.name}`,
          body: movie && item.quality ? `${mediaLabel(item)} · ${item.quality}` : mediaLabel(item),
          url: itemUrl(item.id),
          tag: tag(item.id),
          sourceKey: sourceKey('files-upgraded', item.id),
          origin: 'monitor'
        });
      }
      continue;
    }
    const count = Math.abs(delta);
    const added = delta > 0;
    notifications.push({
      eventType:
        item.kind === 'movie'
          ? added
            ? 'MovieFileAdded'
            : 'MovieFileDeleted'
          : added
            ? 'EpisodesAdded'
            : 'EpisodesDeleted',
      category: 'library',
      title:
        item.kind === 'movie'
          ? added
            ? `New movie on ${service.name}`
            : `Movie deleted from ${service.name}`
          : episodeChangeTitle(service.name, count, added),
      body: mediaLabel(item),
      url: itemUrl(item.id),
      tag: tag(item.id),
      sourceKey: sourceKey(added ? 'files-added' : 'files-deleted', item.id),
      origin: 'monitor'
    });
  }

  return notifications;
}

export class ServiceMonitor {
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(private readonly context: NotificationContext) {}

  start(intervalMs: number): void {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0 || intervalMs > 2_147_483_647 || this.timer) return;
    const tick = () => void this.runOnce().catch(() => undefined);
    tick();
    this.timer = setInterval(tick, intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  async runOnce(): Promise<MonitorRunResult> {
    if (this.running) return { services: 0, libraries: 0 };
    const services = this.context.store.listServices().filter((service) => service.enabled);
    const libraries = services.filter((service) => service.type === 'sonarr' || service.type === 'radarr');
    this.running = true;
    try {
      await Promise.allSettled(
        services.map(async (service) => {
          try {
            await this.checkHealth(service);
          } catch {
            // Keep the remaining checks running if one service fails unexpectedly.
          }
          if (service.type === 'sonarr' || service.type === 'radarr') {
            try {
              await this.checkLibrary(service);
            } catch {
              // Library failures are reported by the health check instead.
            }
          }
        })
      );
      return { services: services.length, libraries: libraries.length };
    } finally {
      this.running = false;
    }
  }

  async checkHealth(service: ServiceRecord): Promise<'ok' | 'error'> {
    if (!service.enabled) return 'ok';
    const previous = this.context.store.getServiceMonitorState(service.id);
    const previousStatus = previous?.health_status ?? 'unknown';
    let status: 'ok' | 'error' = 'ok';
    let message: string | undefined;
    let kind = 'http';

    try {
      const adapter = createServiceAdapter(this.context.store, service);
      await adapter.ping();
    } catch (error) {
      status = 'error';
      message = error instanceof Error && error.message.trim() ? error.message.trim() : 'The server could not be reached.';
      kind = error instanceof UpstreamError ? error.kind : 'http';
    }

    const latest = this.context.store.getService(service.id);
    if (!latest || !latest.enabled || latest.baseUrl !== service.baseUrl) return status;

    const checkedAt = new Date().toISOString();
    const changedAt = previousStatus === status ? previous?.health_changed_at ?? checkedAt : checkedAt;
    this.context.store.saveServiceMonitorHealth(service.id, { status, message, checkedAt, changedAt });

    if (status === 'error' && previousStatus !== 'error') {
      await notifyServiceUsers(this.context, service, {
        title: unavailableTitle(service.name, kind),
        body: message ?? 'The server could not be reached.',
        eventType: 'ServiceUnavailable',
        category: 'health',
        url: (user) => serviceDestination(service, user),
        tag: `hubblarr-health-${service.id}`
      });
    } else if (status === 'ok' && previousStatus === 'error') {
      await notifyServiceUsers(this.context, service, {
        title: `${service.name} is reachable again`,
        body: 'Hubblarr can access this server again.',
        eventType: 'ServiceRecovered',
        category: 'health',
        url: (user) => serviceDestination(service, user),
        tag: `hubblarr-health-${service.id}`
      });
    }
    return status;
  }

  async checkLibrary(service: ServiceRecord): Promise<{ added: number; removed: number }> {
    if (!service.enabled || (service.type !== 'sonarr' && service.type !== 'radarr')) {
      return { added: 0, removed: 0 };
    }
    const adapter = createServiceAdapter(this.context.store, service);
    if (!adapter.library) return { added: 0, removed: 0 };

    let items: LibraryItem[];
    try {
      items = await adapter.library({ fresh: true });
    } catch {
      return { added: 0, removed: 0 };
    }
    const latest = this.context.store.getService(service.id);
    if (!latest || !latest.enabled || latest.baseUrl !== service.baseUrl) return { added: 0, removed: 0 };

    const current = snapshotOf(items);
    const state = this.context.store.getServiceMonitorState(service.id);
    const previous = parseSnapshot(state?.library_snapshot);
    this.context.store.saveServiceMonitorLibrary(service.id, {
      snapshot: JSON.stringify({ version: LIBRARY_SNAPSHOT_VERSION, items: current }),
      checkedAt: new Date().toISOString()
    });
    if (!previous) return { added: 0, removed: 0 };

    const notifications = libraryNotifications(service, previous, current);
    for (const notification of notifications) {
      await notifyServiceUsers(this.context, service, notification);
    }
    const beforeIds = new Set(previous.map((item) => item.id));
    const afterIds = new Set(current.map((item) => item.id));
    return {
      added: current.filter((item) => !beforeIds.has(item.id)).length,
      removed: previous.filter((item) => !afterIds.has(item.id)).length
    };
  }
}
