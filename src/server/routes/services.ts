import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createServiceSchema, serviceTestSchema, updateServiceSchema } from '../../shared/schemas';
import { toServiceSummary, normalizeBaseUrl } from '../store';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import {
  accessibleService,
  adapterFor,
  healthFor,
  parse,
  requireAuth,
  requireOwner
} from '../http';
import { fetchUpstreamImage } from '../adapters/http';
import type { AdapterMfaOptions } from '../adapters/types';
import type { ServiceRecord, ServiceSecrets } from '../store';
import { ingestServiceEvent } from '../notifications';

function withWebhook(request: FastifyRequest, context: AppContext, service: ServiceRecord) {
  const token = context.store.ensureWebhookSecret(service.id);
  const base =
    context.config.webhookBaseUrl ??
    context.config.appOrigin ??
    `${request.protocol}://${request.headers.host}`;
  return {
    ...toServiceSummary(service),
    webhookUrl: `${base}/api/hooks/${service.id}/${token}`
  };
}

export function registerServiceRoutes(app: FastifyInstance, context: AppContext): void {
  const auth = { preHandler: [requireAuth(context)] };
  const owner = { preHandler: [requireAuth(context), requireOwner(context)] };

  app.get('/api/services', auth, async (request) => {
    const services = context.store.listServicesForUser(request.user!);
    return services.map((service) => {
      const summary = toServiceSummary(service);
      if (request.user!.role !== 'owner') summary.baseUrl = '';
      return summary;
    });
  });

  app.post('/api/services', owner, async (request) => {
    const input = parse(createServiceSchema, request.body);
    try {
      normalizeBaseUrl(input.baseUrl);
    } catch (error) {
      throw new HttpError(400, 'invalid_url', error instanceof Error ? error.message : 'Invalid server URL');
    }
    const service = context.store.createService(input);
    context.store.audit({ userId: request.user!.id, action: 'service.create', target: service.id, result: 'success' });
    return withWebhook(request, context, service);
  });

  app.get('/api/services/:id', owner, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    return withWebhook(request, context, service);
  });

  app.put('/api/services/:id', owner, async (request) => {
    const { id } = request.params as { id: string };
    const current = accessibleService(context, request.user, id);
    const input = parse(updateServiceSchema, request.body);
    if (input.type && input.type !== current.type) {
      throw new HttpError(400, 'type_change', 'Create a new service instead of changing its type');
    }
    if (input.baseUrl) {
      try {
        normalizeBaseUrl(input.baseUrl);
      } catch (error) {
        throw new HttpError(400, 'invalid_url', error instanceof Error ? error.message : 'Invalid server URL');
      }
    }
    const updated = context.store.updateService(current.id, input);
    context.store.audit({ userId: request.user!.id, action: 'service.update', target: current.id, result: 'success' });
    return withWebhook(request, context, updated);
  });

  app.delete('/api/services/:id', owner, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    context.store.deleteService(service.id);
    context.store.audit({ userId: request.user!.id, action: 'service.delete', target: service.id, result: 'success' });
    return { ok: true };
  });

  app.post('/api/services/:id/test', auth, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const hasDraft = Object.keys(body).length > 0;
    if (hasDraft && request.user!.role !== 'owner') {
      throw new HttpError(403, 'forbidden', 'Only the owner can test service changes');
    }

    let draft = service;
    let secrets: ServiceSecrets | undefined;
    let mfa: AdapterMfaOptions | undefined;
    if (hasDraft) {
      const input = parse(serviceTestSchema, body);
      let baseUrl = service.baseUrl;
      if (input.baseUrl) {
        try {
          baseUrl = normalizeBaseUrl(input.baseUrl);
        } catch (error) {
          throw new HttpError(400, 'invalid_url', error instanceof Error ? error.message : 'Invalid server URL');
        }
      }
      draft = {
        ...service,
        name: input.name ?? service.name,
        baseUrl,
        username: input.username !== undefined ? input.username : service.username,
        enabled: input.enabled ?? service.enabled
      };
      const currentSecrets = context.store.getServiceSecrets(service.id);
      secrets = {
        ...currentSecrets,
        ...(input.apiKey ? { apiKey: input.apiKey } : {}),
        ...(input.password ? { password: input.password } : {}),
        ...(input.headers ? { headers: input.headers } : {})
      };
      mfa = {
        requestOtp: true,
        ...(input.mfaCode ? { code: input.mfaCode } : {}),
        ...(input.otpId ? { otpId: input.otpId } : {})
      };
    }

    const health = await healthFor(context, draft, secrets, mfa ? { mfa } : undefined);
    return {
      ok: health.status === 'ok',
      appName: health.appName,
      version: health.version,
      latencyMs: health.latencyMs,
      message: health.message,
      ...(health.mfaRequired && health.mfaChallenge
        ? { mfaRequired: true, mfaChallenge: health.mfaChallenge }
        : {})
    };
  });

  app.post('/api/services/:id/webhook/test', owner, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    const result = await ingestServiceEvent(context, service, { eventType: 'Test' });
    return { ok: true, created: result.created, sent: result.pushed };
  });

  app.get('/api/services/:id/image', auth, async (request, reply) => {
    const { id } = request.params as { id: string };
    const path = String((request.query as Record<string, unknown>).path ?? '');
    if (!path) throw new HttpError(400, 'missing_path', 'Image path is required');
    const service = accessibleService(context, request.user, id);
    const adapter = adapterFor(context, service);
    if (!adapter.imagePath) throw new HttpError(404, 'no_image', 'This service has no artwork proxy');
    const target = await adapter.imagePath(path);
    const image = await fetchUpstreamImage(service.name, target.url, target.headers);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(image.contentType)) {
      throw new HttpError(502, 'invalid_image', 'The server returned an unsupported image type');
    }
    return reply
      .header('Cache-Control', 'private, max-age=86400')
      .header('Content-Type', image.contentType)
      .send(Buffer.from(image.buffer));
  });
}
