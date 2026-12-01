import type { AppContext } from './context';
import type { NotificationCategory } from '../shared/types';
import type { ServiceRecord } from './store';
import { toPublicUser } from './store';

interface ServiceEvent {
  title: string;
  body: string;
  eventType: string;
  category: NotificationCategory;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function clip(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

function categoryFor(eventType: string): NotificationCategory {
  const normalized = eventType.toLowerCase();
  if (normalized === 'test') return 'test';
  if (normalized.includes('health')) return 'health';
  return 'library';
}

export function describeServiceEvent(serviceName: string, body: Record<string, unknown>): ServiceEvent {
  const rawType = optionalString(body.eventType) ?? optionalString(body.event) ?? 'Event';
  const eventType = clip(rawType, 80);
  const category = categoryFor(eventType);
  const series = body.series as { title?: unknown } | undefined;
  const movie = body.movie as { title?: unknown } | undefined;
  const episodeFile = body.episodeFile as { series?: { title?: unknown } } | undefined;
  const mediaTitle =
    optionalString(series?.title) ??
    optionalString(movie?.title) ??
    optionalString(episodeFile?.series?.title) ??
    optionalString(body.title) ??
    optionalString((body.release as { title?: unknown } | undefined)?.title);

  const season = typeof body.seasonNumber === 'number' ? body.seasonNumber : undefined;
  const episode = typeof body.episodeNumber === 'number' ? body.episodeNumber : undefined;
  const episodeLabel = season !== undefined ? `S${season}${episode !== undefined ? `E${episode}` : ''}` : undefined;
  const message = optionalString(body.message);

  if (eventType.toLowerCase() === 'test') {
    return {
      title: `${serviceName} webhook connected`,
      body: 'Hubblarr received the test event.',
      eventType,
      category
    };
  }
  if (category === 'health' && message) {
    return { title: `${serviceName}: health issue`, body: clip(message, 600), eventType, category };
  }
  const detail = [mediaTitle, episodeLabel].filter(Boolean).join(' · ');
  return {
    title: clip(`${serviceName}: ${eventType}`, 160),
    body: clip(detail || message || 'A service event was received.', 600),
    eventType,
    category
  };
}

function eventUrl(service: ServiceRecord, category: NotificationCategory): string {
  if (category === 'test') return '/settings/notifications';
  if (category === 'health') return `/settings/services/${service.id}`;
  return `/library?service=${service.id}`;
}

export async function ingestServiceEvent(
  context: AppContext,
  service: ServiceRecord,
  body: Record<string, unknown>
): Promise<{ created: number; pushed: number }> {
  const event = describeServiceEvent(service.name, body);
  const url = eventUrl(service, event.category);
  const users = context.store
    .listUsers()
    .filter((user) => context.store.canAccessService(toPublicUser(user), service.id));
  let created = 0;
  let pushed = 0;

  for (const user of users) {
    const preference = context.store.getNotificationPreference(user.id, event.category);
    if (preference.inApp) {
      context.store.createNotification({
        userId: user.id,
        serviceId: service.id,
        eventType: event.eventType,
        category: event.category,
        title: event.title,
        body: event.body,
        url
      });
      created += 1;
    }
    if (preference.push) {
      const badge = context.store.countUnreadNotifications(user.id);
      const result = await context.push.sendToUser(user.id, {
        title: event.title,
        body: event.body,
        url,
        tag: `hubblarr-${service.id}`,
        badge: badge > 0 ? badge : undefined
      });
      pushed += result.sent;
    }
  }

  context.store.audit({ action: 'notification.ingest', target: service.id, result: 'success' });
  return { created, pushed };
}
