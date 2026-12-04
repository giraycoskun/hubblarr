import type { FastifyInstance } from 'fastify';
import { loginSchema, passwordSchema, setupSchema } from '../../shared/schemas';
import type { AppContext } from '../context';
import {
  clearSessionCookie,
  parse,
  requireAuth,
  sessionToken,
  setSessionCookie
} from '../http';

export function registerAuthRoutes(app: FastifyInstance, context: AppContext): void {
  app.get('/api/auth/status', async (request) => {
    const found = context.auth.authenticate(sessionToken(request));
    const setupRequired = context.store.countUsers() === 0;
    if (setupRequired) {
      const previous = context.auth.getSetupToken();
      const token = context.auth.ensureSetupToken();
      if (token && token !== previous) request.log.warn(`New first-run setup token: ${token}`);
    }
    return {
      setupRequired,
      user: found?.user ?? null,
      pushEnabled: true
    };
  });

  app.post('/api/auth/setup', async (request, reply) => {
    const body = parse(setupSchema, request.body);
    const result = await context.auth.setup(body);
    setSessionCookie(request, reply, context, result.sessionToken);
    return { user: result.user };
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = parse(loginSchema, request.body);
    const result = await context.auth.login(body, { ip: request.ip });
    setSessionCookie(request, reply, context, result.sessionToken);
    return { user: result.user };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    context.auth.logout(sessionToken(request));
    clearSessionCookie(request, reply, context);
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: requireAuth(context) }, async (request) => ({
    user: request.user
  }));

  app.post(
    '/api/auth/password',
    { preHandler: requireAuth(context) },
    async (request) => {
      const body = parse(passwordSchema, request.body);
      await context.auth.changePassword(request.user!, body.currentPassword, body.newPassword);
      return { ok: true };
    }
  );
}
