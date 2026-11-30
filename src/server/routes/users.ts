import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { addUserSchema, grantSchema } from '../../shared/schemas';
import { hashPassword } from '../crypto';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { parse, requireAuth, requireOwner } from '../http';
import { toPublicUser, type UserRow } from '../store';

const resetPasswordSchema = z.object({
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200)
});

function userSummary(row: UserRow, serviceIds: string[]) {
  return { user: toPublicUser(row), serviceIds };
}

export function registerUserRoutes(app: FastifyInstance, context: AppContext): void {
  const owner = { preHandler: [requireAuth(context), requireOwner(context)] };

  app.get('/api/users', owner, async () => {
    return context.store.listUsers().map((row) => userSummary(row, context.store.listGrantedServiceIds(row.id)));
  });

  app.post('/api/users', owner, async (request) => {
    const body = parse(addUserSchema, request.body);
    if (context.store.findUserByUsername(body.username)) {
      throw new HttpError(409, 'username_taken', 'That username is already in use');
    }
    const user = context.store.createUser({
      username: body.username,
      displayName: body.displayName,
      passwordHash: await hashPassword(body.password),
      role: 'member'
    });
    context.store.audit({ userId: request.user!.id, action: 'user.create', target: user.id, result: 'success' });
    return userSummary(user, []);
  });

  app.put('/api/users/:id/grants', owner, async (request) => {
    const { id } = request.params as { id: string };
    const target = context.store.findUserById(id);
    if (!target) throw new HttpError(404, 'user_not_found', 'User not found');
    if (target.role === 'owner') throw new HttpError(400, 'owner_grants', 'The owner always has access to every service');
    const body = parse(grantSchema, request.body);
    const known = new Set(context.store.listServices().map((service) => service.id));
    for (const serviceId of body.serviceIds) {
      if (!known.has(serviceId)) throw new HttpError(400, 'unknown_service', 'One of those services no longer exists');
    }
    context.store.setGrants(target.id, body.serviceIds);
    context.store.audit({ userId: request.user!.id, action: 'user.grants', target: target.id, result: 'success' });
    return userSummary(target, context.store.listGrantedServiceIds(target.id));
  });

  app.post('/api/users/:id/password', owner, async (request) => {
    const { id } = request.params as { id: string };
    const target = context.store.findUserById(id);
    if (!target) throw new HttpError(404, 'user_not_found', 'User not found');
    const body = parse(resetPasswordSchema, request.body);
    context.store.updatePassword(target.id, await hashPassword(body.newPassword));
    context.store.deleteSessionsForUser(target.id);
    context.store.audit({ userId: request.user!.id, action: 'user.password_reset', target: target.id, result: 'success' });
    return { ok: true };
  });

  app.delete('/api/users/:id', owner, async (request) => {
    const { id } = request.params as { id: string };
    if (request.user!.id === id) throw new HttpError(400, 'delete_self', 'You cannot delete your own account');
    const target = context.store.findUserById(id);
    if (!target) throw new HttpError(404, 'user_not_found', 'User not found');
    if (target.role === 'owner') throw new HttpError(400, 'delete_owner', 'The owner account cannot be deleted');
    context.store.deleteSessionsForUser(target.id);
    context.store.deleteUser(target.id);
    context.store.audit({ userId: request.user!.id, action: 'user.delete', target: target.id, result: 'success' });
    return { ok: true };
  });
}
