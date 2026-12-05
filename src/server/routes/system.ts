import type { FastifyInstance } from 'fastify';
import { APP_VERSION } from '../../shared/version';

export function registerSystemRoutes(app: FastifyInstance): void {
  app.get('/api/health', async () => ({
    ok: true,
    name: 'Hubblarr',
    version: APP_VERSION,
    time: new Date().toISOString()
  }));
}
