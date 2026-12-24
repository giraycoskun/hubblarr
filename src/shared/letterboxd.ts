import type { LibraryItem } from './types';

type LetterboxdSource = Pick<LibraryItem, 'kind' | 'tmdbId' | 'imdbId'>;

export function letterboxdUrl(item: LetterboxdSource): string | undefined {
  if (item.kind !== 'movie') return undefined;

  if (typeof item.tmdbId === 'number' && Number.isInteger(item.tmdbId) && item.tmdbId > 0) {
    return `https://letterboxd.com/tmdb/${item.tmdbId}/`;
  }

  const imdbId = item.imdbId?.trim().toLowerCase();
  if (imdbId && /^tt\d+$/.test(imdbId)) {
    return `https://letterboxd.com/imdb/${imdbId}/`;
  }

  return undefined;
}
