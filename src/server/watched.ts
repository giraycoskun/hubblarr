import type { LibraryItem } from '../shared/types';
import type { WatchedItem } from './adapters/types';

function normalizeTitle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function externalIdKeys(
  kind: LibraryItem['kind'],
  ids: { tvdbId?: number; tmdbId?: number; imdbId?: string }
): string[] {
  const keys: string[] = [];
  if (ids.tvdbId !== undefined) keys.push(`${kind}:tvdb:${ids.tvdbId}`);
  if (ids.tmdbId !== undefined) keys.push(`${kind}:tmdb:${ids.tmdbId}`);
  if (ids.imdbId) keys.push(`${kind}:imdb:${ids.imdbId.toLowerCase()}`);
  return keys;
}

function idsConflict(
  item: LibraryItem,
  watched: WatchedItem
): boolean {
  if (item.tvdbId !== undefined && watched.tvdbId !== undefined && item.tvdbId !== watched.tvdbId) return true;
  if (item.tmdbId !== undefined && watched.tmdbId !== undefined && item.tmdbId !== watched.tmdbId) return true;
  if (
    item.imdbId &&
    watched.imdbId &&
    item.imdbId.toLowerCase() !== watched.imdbId.toLowerCase()
  ) {
    return true;
  }
  return false;
}

export function createWatchedMatcher(watched: WatchedItem[]): (item: LibraryItem) => boolean {
  const watchedIds = new Set<string>();
  const watchedByTitle = new Map<string, WatchedItem[]>();
  for (const entry of watched) {
    for (const key of externalIdKeys(entry.kind, entry)) watchedIds.add(key);
    const titleKey = `${entry.kind}:${normalizeTitle(entry.title)}`;
    const entries = watchedByTitle.get(titleKey);
    if (entries) entries.push(entry);
    else watchedByTitle.set(titleKey, [entry]);
  }

  return (item) => {
    if (externalIdKeys(item.kind, item).some((key) => watchedIds.has(key))) return true;
    const candidates = watchedByTitle.get(`${item.kind}:${normalizeTitle(item.title)}`);
    if (!candidates) return false;
    return candidates.some((entry) => {
      if (idsConflict(item, entry)) return false;
      return item.year === undefined || entry.year === undefined || item.year === entry.year;
    });
  };
}
