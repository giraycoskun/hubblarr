import type { FastifyInstance } from 'fastify';
import { downloadActionSchema } from '../../shared/schemas';
import type { DownloadSummary, PublicUser, QueueItem, ServiceError } from '../../shared/types';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { accessibleService, adapterFor, parse, requireAuth } from '../http';
import { invalidateServiceCache } from '../cache';
import type { ServiceRecord } from '../store';

function downloadServices(context: AppContext, user: PublicUser): ServiceRecord[] {
  return context.store
    .listServicesForUser(user)
    .filter((service) => service.enabled && (service.type === 'qbittorrent' || service.type === 'sabnzbd'));
}

export function registerDownloadRoutes(app: FastifyInstance, context: AppContext): void {
  const auth = { preHandler: [requireAuth(context)] };

  app.get('/api/downloads', auth, async (request) => {
    const services = downloadServices(context, request.user!);
    const errors: ServiceError[] = [];
    const clients: DownloadSummary[] = [];
    const items: QueueItem[] = [];
    const settled = await Promise.allSettled(
      services.map(async (service) => {
        const adapter = adapterFor(context, service);
        if (!adapter.downloadSummary || !adapter.queue) throw new Error('Downloads are not supported');
        const [summary, queue] = await Promise.all([adapter.downloadSummary(), adapter.queue()]);
        return { summary, queue };
      })
    );
    settled.forEach((result, index) => {
      const service = services[index]!;
      if (result.status === 'fulfilled') {
        clients.push(result.value.summary);
        items.push(...result.value.queue);
      } else {
        errors.push({
          serviceId: service.id,
          serviceName: service.name,
          message: result.reason instanceof Error ? result.reason.message : 'Could not load downloads'
        });
      }
    });
    const statusOrder: Record<string, number> = {
      downloading: 0,
      checking: 1,
      queued: 2,
      seeding: 3,
      paused: 4,
      error: 5,
      completed: 6,
      unknown: 7
    };
    items.sort(
      (a, b) =>
        (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) ||
        a.serviceName.localeCompare(b.serviceName) ||
        a.name.localeCompare(b.name)
    );
    clients.sort((a, b) => a.serviceName.localeCompare(b.serviceName));
    return { clients, items, errors, generatedAt: new Date().toISOString() };
  });

  app.get('/api/services/:id/queue', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    if (service.type !== 'qbittorrent' && service.type !== 'sabnzbd') {
      throw new HttpError(400, 'not_download_service', `${service.name} is not a download client`);
    }
    const adapter = adapterFor(context, service);
    if (!adapter.queue) throw new HttpError(400, 'not_supported', 'Queue is not supported');
    return adapter.queue();
  });

  app.post('/api/services/:id/downloads', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    if (service.type !== 'qbittorrent' && service.type !== 'sabnzbd') {
      throw new HttpError(400, 'not_download_service', `${service.name} is not a download client`);
    }
    const body = parse(downloadActionSchema, request.body);
    if (body.action === 'delete' && !body.all && (!body.hashes || body.hashes.length === 0)) {
      throw new HttpError(400, 'missing_hashes', 'Select at least one download');
    }
    const adapter = adapterFor(context, service);
    if (!adapter.downloadAction) throw new HttpError(400, 'not_supported', 'This action is not supported');
    const outcome = await adapter.downloadAction(body);
    invalidateServiceCache(service.id);
    context.store.audit({
      userId: request.user!.id,
      action: `downloads.${body.action}`,
      target: service.id,
      result: 'accepted'
    });
    return outcome;
  });
}
