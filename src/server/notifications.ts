import type { NotificationCategory, PublicUser } from '../shared/types';
import type { PushService } from './push';
import type { ServiceRecord, Store } from './store';
import { toPublicUser } from './store';

export interface NotificationContext {
  store: Store;
  push: PushService;
}

export type LibraryChange = 'added' | 'removed' | 'files-added' | 'files-deleted' | 'files-upgraded';
export type NotificationOrigin = 'webhook' | 'monitor';

export interface ServiceEvent {
  title: string;
  body: string;
  eventType: string;
  category: NotificationCategory;
  mediaId?: number;
  sourceChange?: { change: LibraryChange; mediaId: number };
  removed?: boolean;
  url?: string;
}

export interface ServiceNotification {
  title: string;
  body: string;
  eventType: string;
  category: NotificationCategory;
  url: string | ((user: PublicUser) => string);
  tag?: string;
  sourceKey?: string;
  origin?: NotificationOrigin;
}

const LIBRARY_DEDUPE_WINDOW_MS = 5 * 60_000;

export function librarySourceKey(serviceId: string, change: LibraryChange, mediaId: number): string {
  return `library:${serviceId}:${change}:${mediaId}`;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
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
  const normalized = eventType.toLowerCase().replace(/[^a-z]/g, '');
  const category = categoryFor(eventType);
  const series = body.series as { id?: unknown; title?: unknown; year?: unknown } | undefined;
  const movie = body.movie as { id?: unknown; title?: unknown; year?: unknown } | undefined;
  const episodeFile = body.episodeFile as { series?: { title?: unknown } } | undefined;
  const episodeInfo = body.episode as { seasonNumber?: unknown; episodeNumber?: unknown } | undefined;
  const episodes = Array.isArray(body.episodes)
    ? (body.episodes as Array<{ seasonNumber?: unknown; episodeNumber?: unknown }>)
    : [];
  const mediaTitle =
    optionalString(series?.title) ??
    optionalString(movie?.title) ??
    optionalString(episodeFile?.series?.title) ??
    optionalString(body.title) ??
    optionalString((body.release as { title?: unknown } | undefined)?.title);
  const mediaYear = optionalNumber(series?.year) ?? optionalNumber(movie?.year);
  const mediaId = optionalNumber(series?.id) ?? optionalNumber(movie?.id);
  const season =
    optionalNumber(body.seasonNumber) ??
    optionalNumber(episodeInfo?.seasonNumber) ??
    optionalNumber(episodes[0]?.seasonNumber);
  const episode =
    optionalNumber(body.episodeNumber) ??
    optionalNumber(episodeInfo?.episodeNumber) ??
    optionalNumber(episodes[0]?.episodeNumber);
  const episodeLabel = season !== undefined ? `S${season}${episode !== undefined ? `E${episode}` : ''}` : undefined;
  const message = optionalString(body.message);
  const deleteReason = optionalString(body.deleteReason)?.toLowerCase();
  const isUpgrade =
    body.isUpgrade === true || normalized.includes('upgrade') || Boolean(deleteReason?.includes('upgrade'));
  const mediaLabel = mediaTitle
    ? `${mediaTitle}${mediaYear !== undefined ? ` (${mediaYear})` : ''}`
    : undefined;
  const detail = [mediaTitle, episodeLabel].filter(Boolean).join(' · ');
  const mediaFields = mediaId !== undefined ? { mediaId } : {};
  const sourceChange =
    mediaId !== undefined ? (change: LibraryChange) => ({ sourceChange: { change, mediaId } }) : () => ({});

  if (normalized === 'test') {
    return {
      title: `${serviceName} webhook connected`,
      body: 'Hubblarr received the test event.',
      eventType,
      category
    };
  }
  if (normalized.includes('health')) {
    if (normalized.includes('restored') || normalized.includes('recovered') || normalized.includes('recovery')) {
      return {
        title: `${serviceName}: health restored`,
        body: clip(message ?? 'The service is healthy again.', 600),
        eventType,
        category
      };
    }
    return {
      title: `${serviceName}: health issue`,
      body: clip(message ?? 'A service reported a health issue.', 600),
      eventType,
      category
    };
  }
  if (
    normalized === 'seriesadd' ||
    normalized === 'seriesadded' ||
    normalized === 'movieadd' ||
    normalized === 'movieadded' ||
    normalized === 'episodefileadded' ||
    normalized === 'moviefileadded'
  ) {
    return {
      title: `Added to ${serviceName}`,
      body: clip(mediaLabel ?? message ?? 'Added to your library.', 600),
      eventType,
      category,
      ...mediaFields,
      ...sourceChange('added')
    };
  }
  if (
    normalized === 'seriesdelete' ||
    normalized === 'seriesdeleted' ||
    normalized === 'moviedelete' ||
    normalized === 'moviedeleted'
  ) {
    return {
      title: `Removed from ${serviceName}`,
      body: clip(mediaLabel ?? message ?? 'Removed from your library.', 600),
      eventType,
      category,
      removed: true,
      ...sourceChange('removed')
    };
  }
  if (
    normalized === 'episodefiledelete' ||
    normalized === 'episodefiledeleteforupgrade' ||
    normalized === 'moviefiledelete' ||
    normalized === 'moviefiledeleted'
  ) {
    const episode = normalized.startsWith('episode');
    const fileBody = (episode ? detail || mediaLabel : mediaLabel || detail) || message;
    if (isUpgrade) {
      return {
        title: episode ? `Episode upgraded on ${serviceName}` : `Movie upgraded on ${serviceName}`,
        body: clip(fileBody || 'A media file was upgraded.', 600),
        eventType,
        category,
        ...mediaFields,
        ...sourceChange('files-upgraded')
      };
    }
    return {
      title: episode ? `Episode deleted from ${serviceName}` : `Movie deleted from ${serviceName}`,
      body: clip(fileBody || 'A media file was deleted.', 600),
      eventType,
      category,
      ...mediaFields,
      ...sourceChange('files-deleted')
    };
  }
  if (normalized === 'download' || normalized === 'import' || normalized === 'downloadcompleted') {
    if (isUpgrade && (movie || series || episodeLabel)) {
      const movieUpgrade = Boolean(movie);
      return {
        title: movieUpgrade ? `Movie upgraded on ${serviceName}` : `Episode upgraded on ${serviceName}`,
        body: clip(
          movieUpgrade
            ? mediaLabel ?? message ?? 'A movie was upgraded.'
            : detail || mediaLabel || message || 'An episode was upgraded.',
          600
        ),
        eventType,
        category,
        ...mediaFields,
        ...sourceChange('files-upgraded')
      };
    }
    if (movie) {
      return {
        title: `New movie on ${serviceName}`,
        body: clip(mediaLabel ?? message ?? 'A movie was added to your library.', 600),
        eventType,
        category,
        ...mediaFields,
        ...sourceChange('files-added')
      };
    }
    if (series || episodeLabel) {
      return {
        title: `New episode on ${serviceName}`,
        body: clip(detail || mediaLabel || message || 'An episode was added to your library.', 600),
        eventType,
        category,
        ...mediaFields,
        ...sourceChange('files-added')
      };
    }
  }
  return {
    title: clip(`${serviceName}: ${eventType}`, 160),
    body: clip(detail || mediaLabel || message || 'A service event was received.', 600),
    eventType,
    category,
    ...mediaFields
  };
}

export function serviceDestination(service: ServiceRecord, user: PublicUser): string {
  if (user.role === 'owner') return `/settings/services/${service.id}`;
  if (service.type === 'sonarr' || service.type === 'radarr') return `/library?service=${service.id}`;
  if (service.type === 'qbittorrent' || service.type === 'sabnzbd') return '/downloads';
  return `/integration/${service.id}`;
}

function eventUrl(service: ServiceRecord, event: ServiceEvent, user: PublicUser): string {
  if (event.url) return event.url;
  if (event.category === 'test') return '/settings/notifications';
  if (event.category === 'health') return serviceDestination(service, user);
  if (event.mediaId !== undefined && !event.removed) return `/library/${service.id}/${event.mediaId}`;
  return `/library?service=${service.id}`;
}

export async function notifyServiceUsers(
  context: NotificationContext,
  service: ServiceRecord,
  notification: ServiceNotification
): Promise<{ created: number; pushed: number }> {
  const title = clip(notification.title, 160);
  const body = clip(notification.body, 600);
  const users = context.store
    .listUsers()
    .map(toPublicUser)
    .filter((user) => context.store.canAccessService(user, service.id));
  let created = 0;
  let pushed = 0;

  for (const user of users) {
    const preference = context.store.getNotificationPreference(user.id, notification.category);
    if (!preference.inApp && !preference.push) continue;
    if (
      notification.sourceKey &&
      notification.origin &&
      !context.store.claimNotificationSource(
        user.id,
        notification.sourceKey,
        notification.origin,
        LIBRARY_DEDUPE_WINDOW_MS
      )
    ) {
      continue;
    }
    const url = typeof notification.url === 'function' ? notification.url(user) : notification.url;
    let notificationId: string | undefined;
    if (preference.inApp) {
      const createdNotification = context.store.createNotification({
        userId: user.id,
        serviceId: service.id,
        eventType: notification.eventType,
        category: notification.category,
        title,
        body,
        url
      });
      notificationId = createdNotification.id;
      created += 1;
    }
    if (preference.push) {
      const badge = context.store.countUnreadNotifications(user.id);
      const result = await context.push.sendToUser(user.id, {
        ...(notificationId ? { id: notificationId } : {}),
        title,
        body,
        url,
        tag: notification.tag ?? `hubblarr-${notification.category}-${service.id}`,
        badge: badge > 0 ? badge : undefined
      });
      pushed += result.sent;
    }
  }

  context.store.audit({ action: 'notification.ingest', target: service.id, result: 'success' });
  return { created, pushed };
}

export async function ingestServiceEvent(
  context: NotificationContext,
  service: ServiceRecord,
  body: Record<string, unknown>
): Promise<{ created: number; pushed: number }> {
  const event = describeServiceEvent(service.name, body);
  return notifyServiceUsers(context, service, {
    title: event.title,
    body: event.body,
    eventType: event.eventType,
    category: event.category,
    url: (user) => eventUrl(service, event, user),
    tag: `hubblarr-${event.category}-${service.id}`,
    origin: 'webhook',
    ...(event.sourceChange
      ? { sourceKey: librarySourceKey(service.id, event.sourceChange.change, event.sourceChange.mediaId) }
      : {})
  });
}
