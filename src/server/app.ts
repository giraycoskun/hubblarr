import Fastify, { LogController, type FastifyError, type FastifyInstance, type FastifyReply } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Config } from './config';
import { Db } from './db';
import { AdminService } from './admin';
import { AuthService } from './auth';
import { PushService } from './push';
import { ServiceMonitor } from './monitor';
import { Store } from './store';
import { HttpError, UpstreamError } from './errors';
import type { AppContext } from './context';
import { registerAuthRoutes } from './routes/auth';
import { registerAdminRoutes } from './routes/admin';
import { registerServiceRoutes } from './routes/services';
import { registerMediaRoutes } from './routes/media';
import { registerDownloadRoutes } from './routes/downloads';
import { registerDashboardRoutes } from './routes/dashboard';
import { registerUserRoutes } from './routes/users';
import { registerPushRoutes } from './routes/push';
import { registerNotificationRoutes } from './routes/notifications';
import { registerIntegrationRoutes } from './routes/integrations';
import { registerIntegrationRequestRoutes } from './routes/integration-requests';
import { registerSystemRoutes } from './routes/system';
import { registerWebhookRoutes } from './routes/webhooks';

export interface BuiltApp {
  app: FastifyInstance;
  context: AppContext;
}

function staticCacheHeaders(reply: FastifyReply, filePath: string): void {
  const name = filePath.split('/').pop() ?? '';
  if (name === 'index.html' || name === 'sw.js' || name === 'registerSW.js' || name === 'manifest.webmanifest') {
    reply.header('Cache-Control', 'no-cache');
  } else if (/\.(js|css|woff2|png|svg)$/.test(name)) {
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
  }
}

export async function buildApp(config: Config, db: Db, options: { logger?: boolean } = {}): Promise<BuiltApp> {
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: config.logLevel,
            timestamp: () => {
              const now = new Date();
              return `,"time":"${now.toISOString()}","timeUnix":${now.getTime()}`;
            },
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'req.headers["x-api-key"]',
                'res.headers["set-cookie"]'
              ],
              censor: '[redacted]'
            }
          },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
    logController: new LogController({ disableRequestLogging: true })
  });

  const store = new Store(db, config.masterKey);
  const baseContext = {
    config,
    store,
    auth: new AuthService(store, config),
    admin: new AdminService(store, config),
    push: new PushService(store, config)
  };
  const context: AppContext = { ...baseContext, monitor: new ServiceMonitor(baseContext) };

  app.addHook('onClose', async () => {
    context.monitor.stop();
  });

  await app.register(cookie);

  app.addHook('onRequest', async (request) => {
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) &&
      !request.url.startsWith('/api/hooks/')
    ) {
      const origin = request.headers.origin;
      if (origin) {
        const allowed = new Set<string>([`${request.protocol}://${request.headers.host}`]);
        if (config.appOrigin) allowed.add(config.appOrigin);
        if (!allowed.has(origin)) {
          throw new HttpError(403, 'csrf_blocked', 'Cross-origin request blocked');
        }
      }
    }
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (config.isProduction) {
      const docsRequest = request.url === '/docs' || request.url.startsWith('/docs/');
      reply.header(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "base-uri 'none'",
          "form-action 'self'",
          "frame-ancestors 'none'",
          "img-src 'self' data: https:",
          "style-src 'self' 'unsafe-inline'",
          docsRequest ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
          docsRequest ? "connect-src 'self' https://api.github.com" : "connect-src 'self'",
          "font-src 'self' data:",
          "manifest-src 'self'",
          "worker-src 'self'",
          "object-src 'none'"
        ].join('; ')
      );
      reply.header('Strict-Transport-Security', 'max-age=15552000');
    }
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details }
      });
    }
    if (error instanceof UpstreamError) {
      const status = error.kind === 'invalid' ? 400 : 502;
      return reply.status(status).send({
        error: { code: `upstream_${error.kind}`, message: error.message }
      });
    }
    if ((error as { validation?: unknown }).validation) {
      return reply.status(400).send({
        error: { code: 'validation', message: error.message }
      });
    }
    const statusCode = typeof error.statusCode === 'number' && error.statusCode < 500 ? error.statusCode : 500;
    if (statusCode === 500) {
      request.log.error({ message: error.message, stack: error.stack }, 'unhandled request error');
    }
    return reply.status(statusCode).send({
      error: {
        code: statusCode === 500 ? 'internal' : 'request_error',
        message: statusCode === 500 ? 'Something went wrong' : error.message
      }
    });
  });

  registerSystemRoutes(app);
  registerAuthRoutes(app, context);
  registerAdminRoutes(app, context);
  registerServiceRoutes(app, context);
  registerMediaRoutes(app, context);
  registerDownloadRoutes(app, context);
  registerDashboardRoutes(app, context);
  registerUserRoutes(app, context);
  registerPushRoutes(app, context);
  registerNotificationRoutes(app, context);
  registerIntegrationRoutes(app, context);
  registerIntegrationRequestRoutes(app, context);
  registerWebhookRoutes(app, context);

  const webAvailable = config.serveStatic && existsSync(join(config.staticDir, 'index.html'));
  const docsAvailable = config.serveStatic && existsSync(join(config.docsDir, 'index.html'));

  if (webAvailable) {
    await app.register(fastifyStatic, {
      root: config.staticDir,
      wildcard: false,
      setHeaders: staticCacheHeaders
    });
  } else if (config.serveStatic) {
    app.log.warn(`Web build not found at ${config.staticDir}; API-only mode`);
  }

  if (docsAvailable) {
    app.get('/docs', async (_request, reply) => reply.redirect('/docs/'));
    await app.register(fastifyStatic, {
      root: config.docsDir,
      prefix: '/docs/',
      wildcard: true,
      decorateReply: false,
      setHeaders: staticCacheHeaders
    });
  } else if (config.serveStatic) {
    app.log.info(`Docs build not found at ${config.docsDir}; /docs is unavailable`);
  }

  app.setNotFoundHandler((request, reply) => {
    const requestPath = request.url.split('?')[0] ?? '';
    if (request.url.startsWith('/api/')) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'Endpoint not found' } });
    }
    if (requestPath === '/docs' || requestPath.startsWith('/docs/')) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'Documentation page not found' } });
    }
    if (webAvailable && request.method === 'GET' && !extname(requestPath)) {
      return reply.type('text/html').sendFile('index.html');
    }
    return reply.status(404).send({ error: { code: 'not_found', message: 'Not found' } });
  });

  return { app, context };
}
