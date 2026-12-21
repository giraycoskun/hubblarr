import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  addMediaSchema,
  grabSchema,
  monitorSchema,
  releaseQuerySchema,
  searchLibrarySchema
} from '../../shared/schemas';
import type { CalendarEntry, LibraryItem, LibrarySort, PublicUser, ServiceType } from '../../shared/types';
import { LIBRARY_SORTS } from '../../shared/types';
import type { AppContext } from '../context';
import { HttpError, UpstreamError } from '../errors';
import { accessibleService, adapterFor, parse, requireAuth } from '../http';
import { invalidateServiceCache } from '../cache';
import { createWatchedMatcher } from '../watched';
import type { WatchedItem } from '../adapters/types';
import type { ServiceRecord } from '../store';
import type { ServiceError } from '../../shared/types';

const libraryQuery = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.enum(['all', 'series', 'movie', 'book', 'audiobook']).default('all'),
  sort: z.enum(LIBRARY_SORTS).default('title-asc'),
  missing: z.enum(['true', 'false']).optional(),
  onDisk: z.enum(['true', 'false']).optional(),
  watched: z.enum(['true', 'false']).optional(),
  serviceId: z.string().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(30)
});

const calendarQuery = z.object({
  from: z.string().optional(),
  to: z.string().optional()
});

function arrServices(context: AppContext, user: PublicUser): ServiceRecord[] {
  return context.store
    .listServicesForUser(user)
    .filter((service) => service.enabled && (service.type === 'sonarr' || service.type === 'radarr'));
}

const LIBRARY_SERVICE_TYPES = new Set<ServiceType>(['sonarr', 'radarr', 'audiobookshelf', 'grimmory']);

function libraryServices(context: AppContext, user: PublicUser): ServiceRecord[] {
  return context.store
    .listServicesForUser(user)
    .filter((service) => service.enabled && LIBRARY_SERVICE_TYPES.has(service.type));
}

function ensureLibraryService(service: ServiceRecord): ServiceRecord {
  if (!LIBRARY_SERVICE_TYPES.has(service.type)) {
    throw new HttpError(400, 'not_library_service', `${service.name} is not a library service`);
  }
  return service;
}

function ensureArr(service: ServiceRecord): ServiceRecord {
  if (service.type !== 'sonarr' && service.type !== 'radarr') {
    throw new HttpError(400, 'not_library_service', `${service.name} is not a library service`);
  }
  return service;
}

async function loadWatched(
  context: AppContext,
  user: PublicUser,
  errors: ServiceError[]
): Promise<WatchedItem[]> {
  const services = context.store
    .listServicesForUser(user)
    .filter((service) => service.enabled && service.type === 'jellyfin');
  const settled = await Promise.allSettled(
    services.map(async (service) => {
      const adapter = adapterFor(context, service);
      if (!adapter.watched) throw new Error('Watched status is not supported');
      return adapter.watched();
    })
  );
  const items: WatchedItem[] = [];
  settled.forEach((result, index) => {
    const service = services[index]!;
    if (result.status === 'fulfilled') {
      items.push(...result.value);
    } else {
      errors.push({
        serviceId: service.id,
        serviceName: service.name,
        message: result.reason instanceof Error ? result.reason.message : 'Could not load watched titles'
      });
    }
  });
  return items;
}

function parseDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, 'invalid_date', 'Invalid date');
  return date;
}

function dateTimestamp(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const time = Date.parse(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isFinite(time) ? time : undefined;
}

function releaseTimestamp(item: LibraryItem): number | undefined {
  return dateTimestamp(item.releaseDate) ?? (item.year ? Date.UTC(item.year, 0, 1) : undefined);
}

function compareOptionalNumber(
  left: number | undefined,
  right: number | undefined,
  direction: 'asc' | 'desc'
): number {
  if (left === undefined && right === undefined) return 0;
  if (left === undefined) return 1;
  if (right === undefined) return -1;
  return direction === 'asc' ? left - right : right - left;
}

function sortLibrary(items: LibraryItem[], sort: LibrarySort): LibraryItem[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const byTitle = (left: LibraryItem, right: LibraryItem) =>
    collator.compare(left.title, right.title) ||
    left.serviceName.localeCompare(right.serviceName) ||
    left.upstreamId - right.upstreamId;

  return items.slice().sort((left, right) => {
    switch (sort) {
      case 'title-desc':
        return byTitle(right, left);
      case 'release-desc':
        return (
          compareOptionalNumber(releaseTimestamp(left), releaseTimestamp(right), 'desc') ||
          byTitle(left, right)
        );
      case 'release-asc':
        return (
          compareOptionalNumber(releaseTimestamp(left), releaseTimestamp(right), 'asc') ||
          byTitle(left, right)
        );
      case 'added-desc':
        return (
          compareOptionalNumber(dateTimestamp(left.addedAt), dateTimestamp(right.addedAt), 'desc') ||
          byTitle(left, right)
        );
      case 'added-asc':
        return (
          compareOptionalNumber(dateTimestamp(left.addedAt), dateTimestamp(right.addedAt), 'asc') ||
          byTitle(left, right)
        );
      case 'runtime-desc':
        return (
          compareOptionalNumber(left.runtime, right.runtime, 'desc') || byTitle(left, right)
        );
      case 'runtime-asc':
        return (
          compareOptionalNumber(left.runtime, right.runtime, 'asc') || byTitle(left, right)
        );
      default:
        return byTitle(left, right);
    }
  });
}

function queryOf(request: FastifyRequest): Record<string, unknown> {
  return request.query as Record<string, unknown>;
}

export function registerMediaRoutes(app: FastifyInstance, context: AppContext): void {
  const auth = { preHandler: [requireAuth(context)] };

  app.get('/api/library', auth, async (request) => {
    const query = parse(libraryQuery, queryOf(request));
    let services = libraryServices(context, request.user!);
    if (query.serviceId) {
      const service = ensureLibraryService(accessibleService(context, request.user, query.serviceId));
      services = [service];
    }
    const errors: ServiceError[] = [];
    const settled = await Promise.allSettled(
      services.map(async (service) => {
        const adapter = adapterFor(context, service);
        if (!adapter.library) throw new Error('Library not supported');
        return adapter.library();
      })
    );
    let items: LibraryItem[] = [];
    settled.forEach((result, index) => {
      const service = services[index]!;
      if (result.status === 'fulfilled') {
        items.push(...result.value);
      } else {
        errors.push({
          serviceId: service.id,
          serviceName: service.name,
          message: result.reason instanceof Error ? result.reason.message : 'Could not load library'
        });
      }
    });
    if (query.q) {
      const term = query.q.toLowerCase();
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(term) ||
          (item.author ?? '').toLowerCase().includes(term) ||
          String(item.year ?? '').includes(term) ||
          item.serviceName.toLowerCase().includes(term)
      );
    }
    if (query.type !== 'all') items = items.filter((item) => item.kind === query.type);
    if (query.missing === 'true') {
      items = items.filter((item) => (item.trackedStats?.missing ?? 0) > 0);
    }
    if (query.onDisk === 'true') {
      items = items.filter((item) => item.hasFile === true);
    }
    if (query.watched === 'true') {
      const watched = await loadWatched(context, request.user!, errors);
      const isWatched = createWatchedMatcher(watched);
      items = items.filter(isWatched);
    }
    items = sortLibrary(items, query.sort);
    const total = items.length;
    const start = (query.page - 1) * query.pageSize;
    return {
      items: items.slice(start, start + query.pageSize),
      total,
      page: query.page,
      pageSize: query.pageSize,
      errors
    };
  });

  app.get('/api/calendar', auth, async (request) => {
    const query = parse(calendarQuery, queryOf(request));
    const now = new Date();
    const from = parseDate(query.from, new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
    const to = parseDate(query.to, new Date(now.getTime() + 35 * 24 * 60 * 60 * 1000));
    if (to.getTime() <= from.getTime()) throw new HttpError(400, 'invalid_range', 'The end date must be after the start date');
    if (to.getTime() - from.getTime() > 180 * 24 * 60 * 60 * 1000) {
      throw new HttpError(400, 'range_too_large', 'Choose a range of at most 180 days');
    }
    const services = arrServices(context, request.user!);
    const errors: ServiceError[] = [];
    const settled = await Promise.allSettled(
      services.map(async (service) => {
        const adapter = adapterFor(context, service);
        if (!adapter.calendar) throw new Error('Calendar not supported');
        return adapter.calendar(from.toISOString(), to.toISOString());
      })
    );
    let entries: CalendarEntry[] = [];
    settled.forEach((result, index) => {
      const service = services[index]!;
      if (result.status === 'fulfilled') entries.push(...result.value);
      else {
        errors.push({
          serviceId: service.id,
          serviceName: service.name,
          message: result.reason instanceof Error ? result.reason.message : 'Could not load calendar'
        });
      }
    });
    entries = entries
      .filter((entry) => entry.date)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 400);
    return { entries, errors };
  });

  app.get('/api/services/:id/library/:itemId', auth, async (request) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const service = ensureLibraryService(accessibleService(context, request.user, id));
    const numericId = Number(itemId);
    if (!Number.isInteger(numericId) || numericId <= 0) throw new HttpError(400, 'invalid_id', 'Invalid item ID');
    const adapter = adapterFor(context, service);
    if (!adapter.item) throw new HttpError(400, 'not_supported', 'Library details are not supported');
    try {
      return await adapter.item(numericId);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (error instanceof UpstreamError && error.status === 404) {
        throw new HttpError(404, 'item_not_found', 'Item not found');
      }
      throw error;
    }
  });

  app.post('/api/services/:id/library/:itemId/monitor', auth, async (request) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const body = parse(monitorSchema, request.body);
    const adapter = adapterFor(context, service);
    if (!adapter.setMonitored) throw new HttpError(400, 'not_supported', 'Monitoring is not supported');
    const outcome = await adapter.setMonitored(Number(itemId), body.monitored, body.seasonNumber);
    invalidateServiceCache(service.id);
    context.store.audit({
      userId: request.user!.id,
      action: body.monitored ? 'library.monitor' : 'library.unmonitor',
      target: `${service.id}:${itemId}`,
      result: 'success'
    });
    return outcome;
  });

  app.post('/api/services/:id/library/:itemId/search', auth, async (request) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const body = parse(searchLibrarySchema, request.body);
    const adapter = adapterFor(context, service);
    if (!adapter.searchMissing) throw new HttpError(400, 'not_supported', 'Search is not supported');
    const outcome = await adapter.searchMissing(Number(itemId), body.seasonNumber);
    context.store.audit({
      userId: request.user!.id,
      action: 'library.search',
      target: `${service.id}:${itemId}`,
      result: 'accepted'
    });
    return outcome;
  });

  app.delete('/api/services/:id/library/:itemId', auth, async (request) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const deleteFiles = String(queryOf(request).deleteFiles ?? '') === 'true';
    const adapter = adapterFor(context, service);
    if (!adapter.remove) throw new HttpError(400, 'not_supported', 'Removal is not supported');
    const outcome = await adapter.remove(Number(itemId), deleteFiles);
    invalidateServiceCache(service.id);
    context.store.audit({
      userId: request.user!.id,
      action: deleteFiles ? 'library.delete_files' : 'library.remove',
      target: `${service.id}:${itemId}`,
      result: 'success'
    });
    return outcome;
  });

  app.get('/api/services/:id/lookup', auth, async (request) => {
    const { id } = request.params as { id: string };
    const term = String(queryOf(request).term ?? '').trim();
    if (term.length < 2) throw new HttpError(400, 'short_term', 'Enter at least two characters');
    const service = ensureArr(accessibleService(context, request.user, id));
    const adapter = adapterFor(context, service);
    if (!adapter.lookup) throw new HttpError(400, 'not_supported', 'Lookup is not supported');
    return adapter.lookup(term);
  });

  app.get('/api/services/:id/options', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const adapter = adapterFor(context, service);
    if (!adapter.addOptions) throw new HttpError(400, 'not_supported', 'Options are not supported');
    return adapter.addOptions();
  });

  app.post('/api/services/:id/add', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const body = parse(addMediaSchema, request.body);
    const adapter = adapterFor(context, service);
    if (!adapter.add) throw new HttpError(400, 'not_supported', 'Adding media is not supported');
    const outcome = await adapter.add(body);
    invalidateServiceCache(service.id);
    context.store.audit({ userId: request.user!.id, action: 'library.add', target: service.id, result: 'success' });
    return outcome;
  });

  app.get('/api/services/:id/releases', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const query = parse(releaseQuerySchema, queryOf(request));
    const adapter = adapterFor(context, service);
    if (!adapter.releases) throw new HttpError(400, 'not_supported', 'Release search is not supported');
    return adapter.releases({ seriesId: query.seriesId, movieId: query.movieId });
  });

  app.post('/api/services/:id/releases/grab', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = ensureArr(accessibleService(context, request.user, id));
    const body = parse(grabSchema, request.body);
    const adapter = adapterFor(context, service);
    if (!adapter.grab) throw new HttpError(400, 'not_supported', 'Grabbing is not supported');
    const outcome = await adapter.grab(body);
    context.store.audit({ userId: request.user!.id, action: 'release.grab', target: service.id, result: 'accepted' });
    return outcome;
  });
}
