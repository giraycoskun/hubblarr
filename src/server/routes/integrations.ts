import type { FastifyInstance } from 'fastify';
import type { IntegrationData, IntegrationSnapshot } from '../../shared/types';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { accessibleService, adapterFor, healthFor, requireAuth, requireOwner } from '../http';
import { toServiceSummary } from '../store';

interface StoredSnapshot {
  snapshot: IntegrationSnapshot;
  generatedAt: string;
}

export function registerIntegrationRoutes(app: FastifyInstance, context: AppContext): void {
  const owner = { preHandler: [requireAuth(context), requireOwner(context)] };
  const lastSnapshots = new Map<string, StoredSnapshot>();

  app.get('/api/services/:id/integration', { preHandler: [requireAuth(context)] }, async (request) => {
    const { id } = request.params as { id: string };
    const service = accessibleService(context, request.user, id);
    const adapter = adapterFor(context, service);
    if (!adapter.integration) {
      throw new HttpError(400, 'not_integration_service', `${service.name} does not expose an integration view`);
    }

    const health = await healthFor(context, service);
    const summary = toServiceSummary(service);
    if (request.user!.role !== 'owner') {
      summary.baseUrl = '';
      summary.username = undefined;
    }

    let snapshot: IntegrationSnapshot = { metrics: [], sections: [] };
    let generatedAt = new Date().toISOString();
    let stale = false;
    if (health.status === 'ok') {
      snapshot = await adapter.integration();
      lastSnapshots.set(service.id, { snapshot, generatedAt });
    } else {
      const cached = lastSnapshots.get(service.id);
      if (cached) {
        snapshot = cached.snapshot;
        generatedAt = cached.generatedAt;
        stale = true;
      }
    }

    const data: IntegrationData = {
      service: summary,
      health,
      metrics: snapshot.metrics,
      sections: snapshot.sections,
      ...(snapshot.details?.length ? { details: snapshot.details } : {}),
      ...(stale ? { stale: true } : {}),
      generatedAt
    };
    return data;
  });

  app.post('/api/services/:id/integration/requests/:requestId/:action', owner, async (request) => {
    const { id, requestId, action } = request.params as {
      id: string;
      requestId: string;
      action: string;
    };
    if (action !== 'approve' && action !== 'decline') {
      throw new HttpError(400, 'invalid_action', 'Action must be approve or decline');
    }
    const numericId = Number(requestId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new HttpError(400, 'invalid_request_id', 'Invalid request ID');
    }
    const service = accessibleService(context, request.user, id);
    const adapter = adapterFor(context, service);
    if (!adapter.requestAction) {
      throw new HttpError(400, 'not_supported', `${service.name} does not support request actions`);
    }
    const outcome = await adapter.requestAction(numericId, action);
    context.store.audit({
      userId: request.user!.id,
      action: `integration.request.${action}`,
      target: `${service.id}:${numericId}`,
      result: 'success'
    });
    return outcome;
  });
}
