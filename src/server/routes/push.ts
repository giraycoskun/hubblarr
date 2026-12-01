import { isIP } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pushSubscribeSchema } from '../../shared/schemas';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { parse, requireAuth } from '../http';

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(2000)
});

function isPrivateAddress(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.local') || host === 'metadata.google.internal') return true;
  if (!isIP(host)) return false;
  if (host.includes(':')) {
    return host === '::1' || /^(fc|fd|fe80)/i.test(host);
  }
  const parts = host.split('.').map(Number);
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b !== undefined && b >= 64 && b <= 127)
  );
}

function assertPushEndpoint(endpoint: string): void {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new HttpError(400, 'invalid_push_endpoint', 'Invalid push endpoint');
  }
  if (url.protocol !== 'https:') {
    throw new HttpError(400, 'invalid_push_endpoint', 'Push endpoints must use HTTPS');
  }
  if (isPrivateAddress(url.hostname.toLowerCase())) {
    throw new HttpError(400, 'invalid_push_endpoint', 'Push endpoint must be a public HTTPS address');
  }
}

export function registerPushRoutes(app: FastifyInstance, context: AppContext): void {
  const auth = { preHandler: [requireAuth(context)] };

  app.get('/api/push', auth, async (request) => {
    return {
      enabled: true,
      publicKey: context.push.publicKey,
      subscriptions: context.store.listPushSubscriptions(request.user!.id).length
    };
  });

  app.post('/api/push/subscribe', auth, async (request) => {
    const body = parse(pushSubscribeSchema, request.body);
    assertPushEndpoint(body.endpoint);
    context.store.savePushSubscription({
      userId: request.user!.id,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth
    });
    return { ok: true };
  });

  app.delete('/api/push/subscribe', auth, async (request) => {
    const body = parse(unsubscribeSchema, request.body);
    context.store.deletePushSubscription(request.user!.id, body.endpoint);
    return { ok: true };
  });

  app.post('/api/push/test', auth, async (request) => {
    const subscriptions = context.store.listPushSubscriptions(request.user!.id);
    if (subscriptions.length === 0) {
      throw new HttpError(400, 'no_subscription', 'Enable notifications on this device first');
    }
    const result = await context.push.sendToUser(request.user!.id, {
      title: 'Hubblarr test',
      body: 'Push notifications are working.',
      url: '/',
      tag: 'hubblarr-test'
    });
    if (result.sent === 0) {
      throw new HttpError(502, 'push_failed', 'The push service rejected the notification. Re-enable notifications and try again.');
    }
    return result;
  });
}
