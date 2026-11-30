import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { notificationPreferencesSchema } from '../../shared/schemas';
import type { AppContext } from '../context';
import { HttpError } from '../errors';
import { parse, requireAuth } from '../http';

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(60)
});

export function registerNotificationRoutes(app: FastifyInstance, context: AppContext): void {
  const auth = { preHandler: [requireAuth(context)] };

  app.get('/api/notifications', auth, async (request) => {
    const { limit } = parse(listQuery, request.query);
    return {
      items: context.store.listNotifications(request.user!.id, limit),
      unread: context.store.countUnreadNotifications(request.user!.id),
      preferences: context.store.getNotificationPreferences(request.user!.id)
    };
  });

  app.post('/api/notifications/read-all', auth, async (request) => {
    const updated = context.store.markAllNotificationsRead(request.user!.id);
    return { ok: true, updated, unread: 0 };
  });

  app.post('/api/notifications/:id/read', auth, async (request) => {
    const { id } = request.params as { id: string };
    const item = context.store.getNotification(request.user!.id, id);
    if (!item) throw new HttpError(404, 'notification_not_found', 'Notification not found');
    context.store.markNotificationRead(request.user!.id, id);
    return { ok: true, unread: context.store.countUnreadNotifications(request.user!.id) };
  });

  app.put('/api/notification-preferences', auth, async (request) => {
    const body = parse(notificationPreferencesSchema, request.body);
    return context.store.setNotificationPreferences(request.user!.id, body.preferences);
  });
}
