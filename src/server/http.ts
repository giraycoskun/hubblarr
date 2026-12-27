import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import type { PublicUser, ServiceMfaChallenge } from '../shared/types';
import { SESSION_COOKIE } from './auth';
import { ADMIN_COOKIE } from './admin';
import type { AppContext } from './context';
import { HttpError, MfaRequiredError } from './errors';
import { createServiceAdapter } from './services/factory';
import type { AdapterOptions, ServiceAdapter } from './adapters/types';
import type { ServiceRecord, ServiceSecrets } from './store';

declare module 'fastify' {
  interface FastifyRequest {
    user?: PublicUser;
    sessionToken?: string;
  }
}

export function sessionToken(request: FastifyRequest): string | undefined {
  return request.cookies[SESSION_COOKIE];
}

export function setSessionCookie(
  request: FastifyRequest,
  reply: FastifyReply,
  context: AppContext,
  token: string
): void {
  const secure = context.config.secureCookies || request.protocol === 'https';
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure,
    maxAge: context.config.sessionTtlDays * 24 * 60 * 60
  });
}

export function clearSessionCookie(request: FastifyRequest, reply: FastifyReply, context: AppContext): void {
  const secure = context.config.secureCookies || request.protocol === 'https';
  reply.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure });
}

export function setAdminCookie(request: FastifyRequest, reply: FastifyReply, context: AppContext, value: string): void {
  const secure = context.config.secureCookies || request.protocol === 'https';
  reply.setCookie(ADMIN_COOKIE, value, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure,
    maxAge: 12 * 60 * 60
  });
}

export function clearAdminCookie(request: FastifyRequest, reply: FastifyReply, context: AppContext): void {
  const secure = context.config.secureCookies || request.protocol === 'https';
  reply.clearCookie(ADMIN_COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure });
}

export function requireAdmin(context: AppContext): preHandlerHookHandler {
  return async (request) => {
    if (!context.admin.verifyCookie(request.cookies[ADMIN_COOKIE])) {
      throw new HttpError(401, 'admin_unauthorized', 'Admin sign-in required');
    }
  };
}

export function requireAuth(context: AppContext): preHandlerHookHandler {
  return async (request) => {
    const found = context.auth.authenticate(sessionToken(request));
    if (!found) throw new HttpError(401, 'unauthorized', 'Sign in required');
    request.user = found.user;
    request.sessionToken = found.tokenHash;
  };
}

export function requireOwner(context: AppContext): preHandlerHookHandler {
  return async (request) => {
    if (!request.user) throw new HttpError(401, 'unauthorized', 'Sign in required');
    if (request.user.role !== 'owner') throw new HttpError(403, 'forbidden', 'Only the owner can do that');
  };
}

export function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, 'validation', issue?.message ?? 'Invalid request', result.error.flatten());
  }
  return result.data;
}

export function accessibleService(
  context: AppContext,
  user: PublicUser | undefined,
  id: string
): ServiceRecord {
  if (!user) throw new HttpError(401, 'unauthorized', 'Sign in required');
  const service = context.store.getService(id);
  if (!service || !context.store.canAccessService(user, service.id)) {
    throw new HttpError(404, 'service_not_found', 'Service not found');
  }
  return service;
}

export function adapterFor(
  context: AppContext,
  service: ServiceRecord,
  secrets?: ServiceSecrets,
  options?: AdapterOptions
): ServiceAdapter {
  return createServiceAdapter(context.store, service, secrets, options);
}

export function assertServiceEnabled(service: ServiceRecord): void {
  if (!service.enabled) throw new HttpError(400, 'service_disabled', `${service.name} is disabled`);
}

export async function healthFor(
  context: AppContext,
  service: ServiceRecord,
  secrets?: ServiceSecrets,
  options?: AdapterOptions
): Promise<{
  status: 'ok' | 'error';
  appName?: string;
  version?: string;
  latencyMs: number;
  message?: string;
  mfaRequired?: boolean;
  mfaChallenge?: ServiceMfaChallenge;
  checkedAt: string;
}> {
  const started = Date.now();
  try {
    const adapter = adapterFor(context, service, secrets, options);
    const ping = await adapter.ping();
    return {
      status: 'ok',
      appName: ping.appName,
      ...(ping.version ? { version: ping.version } : {}),
      latencyMs: Date.now() - started,
      checkedAt: new Date().toISOString()
    };
  } catch (error) {
    return {
      status: 'error',
      latencyMs: Date.now() - started,
      message: error instanceof Error ? error.message : 'Connection failed',
      ...(error instanceof MfaRequiredError
        ? { mfaRequired: true, mfaChallenge: error.challenge }
        : {}),
      checkedAt: new Date().toISOString()
    };
  }
}
