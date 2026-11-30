import type { FastifyInstance } from 'fastify';

export function registerSystemRoutes(app: FastifyInstance): void {
  app.get('/api/health', async () => ({
    ok: true,
    name: 'Dasharr',
    version: '0.0.1',
    time: new Date().toISOString()
  }));
}
