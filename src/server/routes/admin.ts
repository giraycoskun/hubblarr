import type { FastifyInstance } from 'fastify';
import {
  adminIntegrationRequestStatusSchema,
  adminLoginSchema,
  adminPasswordSchema,
  adminRoleSchema,
  adminUserSchema,
  grantSchema
} from '../../shared/schemas';
import { ADMIN_COOKIE } from '../admin';
import type { AppContext } from '../context';
import { clearAdminCookie, parse, requireAdmin, setAdminCookie } from '../http';

export function registerAdminRoutes(app: FastifyInstance, context: AppContext): void {
  const admin = { preHandler: [requireAdmin(context)] };

  app.get('/api/admin/status', async (request) => ({
    configured: context.admin.configured,
    authenticated: context.admin.verifyCookie(request.cookies[ADMIN_COOKIE])
  }));

  app.post('/api/admin/login', async (request, reply) => {
    const body = parse(adminLoginSchema, request.body);
    const cookie = context.admin.login(body.token, request.ip);
    setAdminCookie(request, reply, context, cookie);
    return { ok: true };
  });

  app.post('/api/admin/logout', async (request, reply) => {
    clearAdminCookie(request, reply, context);
    return { ok: true };
  });

  app.get('/api/admin/overview', admin, async () => context.admin.overview());

  app.get('/api/admin/users', admin, async () => context.admin.listUsers());

  app.get('/api/admin/integration-requests', admin, async () => context.admin.listIntegrationRequests());

  app.put('/api/admin/integration-requests/:id', admin, async (request) => {
    const { id } = request.params as { id: string };
    const body = parse(adminIntegrationRequestStatusSchema, request.body);
    return context.admin.setIntegrationRequestStatus(id, body.status);
  });

  app.post('/api/admin/users', admin, async (request) => {
    const body = parse(adminUserSchema, request.body);
    return context.admin.createUser(body);
  });

  app.put('/api/admin/users/:id/role', admin, async (request) => {
    const { id } = request.params as { id: string };
    const body = parse(adminRoleSchema, request.body);
    return context.admin.setRole(id, body.role);
  });

  app.put('/api/admin/users/:id/grants', admin, async (request) => {
    const { id } = request.params as { id: string };
    const body = parse(grantSchema, request.body);
    return context.admin.setGrants(id, body.serviceIds);
  });

  app.post('/api/admin/users/:id/password', admin, async (request) => {
    const { id } = request.params as { id: string };
    const body = parse(adminPasswordSchema, request.body);
    await context.admin.resetPassword(id, body.newPassword);
    return { ok: true };
  });

  app.post('/api/admin/users/:id/revoke-sessions', admin, async (request) => {
    const { id } = request.params as { id: string };
    context.admin.revokeSessions(id);
    return { ok: true };
  });

  app.delete('/api/admin/users/:id', admin, async (request) => {
    const { id } = request.params as { id: string };
    context.admin.deleteUser(id);
    return { ok: true };
  });
}
