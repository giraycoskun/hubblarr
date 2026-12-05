import type { FastifyInstance } from 'fastify';
import { integrationRequestSchema } from '../../shared/schemas';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { parse } from '../http';

const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const REQUEST_MAX = 5;

interface RequestAttempt {
  count: number;
  resetAt: number;
}

export function registerIntegrationRequestRoutes(app: FastifyInstance, context: AppContext): void {
  const attempts = new Map<string, RequestAttempt>();

  const assertAllowed = (ip: string) => {
    const attempt = attempts.get(ip);
    if (!attempt) return;
    if (attempt.resetAt <= Date.now()) {
      attempts.delete(ip);
      return;
    }
    if (attempt.count >= REQUEST_MAX) {
      throw new HttpError(
        429,
        'too_many_requests',
        'Too many integration requests from this address. Try again later.'
      );
    }
  };

  const record = (ip: string) => {
    const attempt = attempts.get(ip);
    if (!attempt || attempt.resetAt <= Date.now()) {
      attempts.set(ip, { count: 1, resetAt: Date.now() + REQUEST_WINDOW_MS });
      return;
    }
    attempt.count += 1;
  };

  app.post('/api/integration-requests', async (request) => {
    const ip = request.ip || 'unknown';
    assertAllowed(ip);
    const body = parse(integrationRequestSchema, request.body);
    const created = context.store.createIntegrationRequest(body.message, body.contact);
    record(ip);
    context.store.audit({ action: 'integration.request', target: created.id, result: 'success' });
    return { ok: true, id: created.id };
  });
}
