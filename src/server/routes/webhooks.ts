import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { hashToken } from '../crypto';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { ingestServiceEvent } from '../notifications';

function tokensMatch(expected: string, given: string): boolean {
  const left = Buffer.from(hashToken(expected));
  const right = Buffer.from(hashToken(given));
  return left.length === right.length && timingSafeEqual(left, right);
}

export function registerWebhookRoutes(app: FastifyInstance, context: AppContext): void {
  app.post('/api/hooks/:serviceId/:token', async (request) => {
    const { serviceId, token } = request.params as { serviceId: string; token: string };
    const service = context.store.getService(serviceId);
    const secret = service ? context.store.getServiceSecrets(service.id).webhookSecret : undefined;
    if (!service || !secret || !tokensMatch(secret, token)) {
      throw new HttpError(404, 'webhook_not_found', 'Webhook not found');
    }
    const result = await ingestServiceEvent(
      context,
      service,
      (request.body ?? {}) as Record<string, unknown>
    );
    return { ok: true, sent: result.pushed, created: result.created };
  });
}
