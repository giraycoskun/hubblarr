import { describe, expect, it } from 'vitest';
import { letterboxdUrl } from '../src/shared/letterboxd';

describe('Letterboxd links', () => {
  it('prefers the TMDB ID for movies', () => {
    expect(letterboxdUrl({ kind: 'movie', tmdbId: 639, imdbId: 'tt0098635' })).toBe(
      'https://letterboxd.com/tmdb/639/'
    );
  });

  it('falls back to a normalized IMDb ID when TMDB is missing or invalid', () => {
    expect(letterboxdUrl({ kind: 'movie', imdbId: ' TT0098635 ' })).toBe(
      'https://letterboxd.com/imdb/tt0098635/'
    );
    expect(letterboxdUrl({ kind: 'movie', tmdbId: 0, imdbId: 'tt0098635' })).toBe(
      'https://letterboxd.com/imdb/tt0098635/'
    );
    expect(letterboxdUrl({ kind: 'movie', tmdbId: 639.5, imdbId: 'tt0098635' })).toBe(
      'https://letterboxd.com/imdb/tt0098635/'
    );
  });

  it('only links movies with a valid external ID', () => {
    expect(letterboxdUrl({ kind: 'series', tmdbId: 1396, imdbId: 'tt0903747' })).toBeUndefined();
    expect(letterboxdUrl({ kind: 'book' })).toBeUndefined();
    expect(letterboxdUrl({ kind: 'movie' })).toBeUndefined();
    expect(letterboxdUrl({ kind: 'movie', tmdbId: -1, imdbId: 'not-an-id' })).toBeUndefined();
  });
});
