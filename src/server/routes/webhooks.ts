import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { hashToken } from '../crypto';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { toPublicUser } from '../store';

function tokensMatch(expected: string, given: string): boolean {
  const left = Buffer.from(hashToken(expected));
  const right = Buffer.from(hashToken(given));
  return left.length === right.length && timingSafeEqual(left, right);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function describeEvent(serviceName: string, body: Record<string, unknown>): { title: string; body: string } {
  const eventType = optionalString(body.eventType) ?? optionalString(body.event) ?? 'Event';
  const series = body.series as { title?: unknown } | undefined;
  const movie = body.movie as { title?: unknown } | undefined;
  const episodeFile = body.episodeFile as { series?: { title?: unknown } } | undefined;
  const mediaTitle =
    optionalString(series?.title) ??
    optionalString(movie?.title) ??
    optionalString(episodeFile?.series?.title) ??
    optionalString(body.title) ??
    optionalString((body.release as { title?: unknown } | undefined)?.title);

  const season = typeof body.seasonNumber === 'number' ? body.seasonNumber : undefined;
  const episode = typeof body.episodeNumber === 'number' ? body.episodeNumber : undefined;
  const episodeLabel = season !== undefined ? `S${season}${episode !== undefined ? `E${episode}` : ''}` : undefined;
  const message = optionalString(body.message);

  if (eventType.toLowerCase() === 'test') {
    return { title: `${serviceName} webhook connected`, body: 'Dasharr received the test event.' };
  }
  if (eventType.toLowerCase().includes('health') && message) {
    return { title: `${serviceName}: health issue`, body: message };
  }
  const detail = [mediaTitle, episodeLabel].filter(Boolean).join(' · ');
  return {
    title: `${serviceName}: ${eventType}`,
    body: detail || message || 'A service event was received.'
  };
}

export function registerWebhookRoutes(app: FastifyInstance, context: AppContext): void {
  app.post('/api/hooks/:serviceId/:token', async (request) => {
    const { serviceId, token } = request.params as { serviceId: string; token: string };
    const service = context.store.getService(serviceId);
    const secret = service ? context.store.getServiceSecrets(service.id).webhookSecret : undefined;
    if (!service || !secret || !tokensMatch(secret, token)) {
      throw new HttpError(404, 'webhook_not_found', 'Webhook not found');
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const notification = describeEvent(service.name, body);
    const users = context.store
      .listUsers()
      .filter((user) => context.store.canAccessService(toPublicUser(user), service.id));
    let sent = 0;
    for (const user of users) {
      const result = await context.push.sendToUser(user.id, {
        ...notification,
        url: `/library?service=${service.id}`,
        tag: `dasharr-${service.id}`
      });
      sent += result.sent;
    }
    context.store.audit({ action: 'webhook.report', target: service.id, result: 'received' });
    return { ok: true, sent };
  });
}
