import type {
  IntegrationItem,
  IntegrationSection,
  IntegrationSnapshot,
  LibraryItem,
  LibraryItemDetail,
  OverviewStat
} from '../../shared/types';
import { formatDate } from '../../shared/format';
import { cache, serviceCacheKey } from '../cache';
import { UpstreamError } from '../errors';
import { upstreamHttpError, upstreamRequest } from './http';
import type { ServiceRecord, ServiceSecrets } from '../store';
import type { AdapterPing, ServiceAdapter } from './types';

interface GrimmoryTokens {
  accessToken?: string;
  refreshToken?: string;
  expires?: number;
  isDefaultPassword?: boolean;
}

interface GrimmorySession {
  accessToken: string;
  expiresAt: number;
}

interface GrimmoryVersion {
  current?: string;
  latest?: string;
}

interface GrimmoryLibraryPath {
  id?: number;
  path?: string;
}

interface GrimmoryLibrary {
  id?: number;
  name?: string;
  paths?: GrimmoryLibraryPath[];
  allowedFormats?: string[];
}

interface GrimmoryBrowsePage {
  content?: GrimmoryBook[];
  page?: {
    number?: number;
    size?: number;
    totalElements?: number;
    totalPages?: number;
  };
  totalElements?: number;
  totalPages?: number;
}

interface GrimmoryBookFile {
  id?: number;
  bookType?: string;
  extension?: string;
  fileSizeKb?: number;
  addedOn?: string;
}

interface GrimmoryBookMetadata {
  title?: string;
  subtitle?: string;
  authors?: string[];
  description?: string;
  publishedDate?: string;
  categories?: string[];
  coverUpdatedOn?: string;
  audiobookCoverUpdatedOn?: string;
}

interface GrimmoryBook {
  id?: number;
  title?: string;
  primaryFile?: GrimmoryBookFile;
  metadata?: GrimmoryBookMetadata;
  readStatus?: string;
  addedOn?: string;
}

interface GrimmoryAppBook {
  id?: number;
  title?: string;
  authors?: string[];
  readProgress?: number;
  readStatus?: string;
  primaryFileType?: string;
  addedOn?: string;
  lastReadTime?: string;
}

const IN_PROGRESS_LIMIT = 6;
const RECENT_LIMIT = 6;
const LIBRARY_TTL_MS = 20_000;
const LIBRARY_PAGE_SIZE = 100;
const LIBRARY_PAGE_LIMIT = 100;

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function textOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function isoDate(value: unknown): string | undefined {
  const text = textOrUndefined(value);
  if (!text) return undefined;
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
}

function yearFrom(value: unknown): number | undefined {
  const match = textOrUndefined(value)?.match(/^(\d{4})/);
  if (!match) return undefined;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : undefined;
}

const sessions = new Map<string, GrimmorySession>();
const pendingLogins = new Map<string, Promise<GrimmorySession>>();

function metric(label: string, value: number): OverviewStat {
  return { label, value: value.toLocaleString() };
}

function pluralize(count: number, singular: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : `${singular}s`}`;
}

function expiryFrom(seconds: number | undefined): number {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
    const millis = seconds > 1e12 ? seconds : seconds > 1e9 ? seconds * 1000 : Date.now() + seconds * 1000;
    if (millis > Date.now() + 30_000) return millis;
  }
  return Date.now() + 10 * 60_000;
}

function authorLine(authors: string[] | undefined): string | undefined {
  if (!Array.isArray(authors)) return undefined;
  const names = authors
    .filter((name): name is string => typeof name === 'string')
    .map((name) => name.trim())
    .filter(Boolean);
  return names.length > 0 ? names.join(', ') : undefined;
}

function timestamp(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function progressText(value: number | undefined): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const percent = value <= 1 ? Math.round(value * 100) : Math.round(value);
  return `${Math.min(100, Math.max(0, percent))}%`;
}

function libraryCount(counts: Record<string, number>): number {
  return Object.values(counts).reduce(
    (sum, value) => sum + (typeof value === 'number' && Number.isFinite(value) ? value : 0),
    0
  );
}

export class GrimmoryAdapter implements ServiceAdapter {
  readonly type = 'grimmory' as const;
  private readonly apiBase: string;
  private readonly sessionKey: string;

  constructor(
    private readonly service: ServiceRecord,
    private readonly secrets: ServiceSecrets
  ) {
    if (!service.username || !secrets.password) {
      throw new UpstreamError(service.name, undefined, 'Username and password are required', 'auth');
    }
    this.apiBase = service.baseUrl.replace(/\/+$/, '');
    this.sessionKey = `${service.id}:${this.apiBase}:${service.username}`;
  }

  private async performLogin(): Promise<GrimmorySession> {
    const response = await upstreamRequest(this.service.name, {
      url: `${this.apiBase}/api/v1/auth/login`,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        username: this.service.username,
        password: this.secrets.password
      })
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new UpstreamError(
          this.service.name,
          response.status,
          'Grimmory rejected the username or password',
          'auth'
        );
      }
      throw upstreamHttpError(this.service.name, response.status);
    }
    const data = response.json as GrimmoryTokens | undefined;
    if (!data || typeof data.accessToken !== 'string' || !data.accessToken) {
      throw new UpstreamError(
        this.service.name,
        response.status,
        'Grimmory did not return an access token',
        'invalid'
      );
    }
    return { accessToken: data.accessToken, expiresAt: expiryFrom(data.expires) };
  }

  private async session(): Promise<GrimmorySession> {
    const cached = sessions.get(this.sessionKey);
    if (cached && cached.expiresAt > Date.now() + 30_000) return cached;
    const pending = pendingLogins.get(this.sessionKey);
    if (pending) return pending;
    const login = this.performLogin()
      .then((session) => {
        sessions.set(this.sessionKey, session);
        return session;
      })
      .finally(() => {
        pendingLogins.delete(this.sessionKey);
      });
    pendingLogins.set(this.sessionKey, login);
    return login;
  }

  private async request<T>(path: string): Promise<T> {
    let session = await this.session();
    const execute = (token: string) =>
      upstreamRequest(this.service.name, {
        url: `${this.apiBase}${path}`,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

    let response = await execute(session.accessToken);
    if (response.status === 401) {
      sessions.delete(this.sessionKey);
      session = await this.session();
      response = await execute(session.accessToken);
    }
    if (!response.ok) throw upstreamHttpError(this.service.name, response.status);
    if (response.json === undefined) {
      throw new UpstreamError(
        this.service.name,
        response.status,
        'Grimmory returned an unexpected response',
        'invalid'
      );
    }
    return response.json as T;
  }

  private async libraryData(): Promise<{ library: GrimmoryLibrary; counts: Record<string, number> }[]> {
    const libraries = await this.request<GrimmoryLibrary[]>('/api/v1/libraries');
    const list = Array.isArray(libraries) ? libraries : [];
    return Promise.all(
      list.map(async (library) => {
        const counts =
          typeof library.id === 'number'
            ? await this.request<Record<string, number>>(
                `/api/v1/libraries/${library.id}/format-counts`
              ).catch(() => ({}))
            : {};
        return { library, counts };
      })
    );
  }

  private async bookTotal(): Promise<number | undefined> {
    const page = await this.request<GrimmoryBrowsePage>('/api/v1/books/page?page=0&size=1').catch(
      () => undefined
    );
    const total = page?.page?.totalElements;
    return typeof total === 'number' && Number.isFinite(total) ? total : undefined;
  }

  private metrics(
    data: { library: GrimmoryLibrary; counts: Record<string, number> }[],
    totalBooks: number | undefined
  ): OverviewStat[] {
    let counted = 0;
    let audiobooks = 0;
    let comics = 0;
    for (const { counts } of data) {
      counted += libraryCount(counts);
      for (const [format, value] of Object.entries(counts)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        if (format.toUpperCase() === 'AUDIOBOOK') audiobooks += value;
        if (format.toUpperCase() === 'CBX') comics += value;
      }
    }
    const books = totalBooks ?? counted;
    return [
      metric('Libraries', data.length),
      metric('Books', books),
      metric('Audiobooks', audiobooks),
      metric('Ebooks', Math.max(0, books - audiobooks - comics))
    ];
  }

  async ping(): Promise<AdapterPing> {
    const version = await this.request<GrimmoryVersion>('/api/v1/version');
    return { appName: 'Grimmory', version: version.current ?? 'unknown' };
  }

  async overview(): Promise<OverviewStat[]> {
    const [data, totalBooks] = await Promise.all([this.libraryData(), this.bookTotal()]);
    return this.metrics(data, totalBooks);
  }

  private async allBooks(): Promise<GrimmoryBook[]> {
    const books: GrimmoryBook[] = [];
    const seen = new Set<number>();
    for (let page = 0; page < LIBRARY_PAGE_LIMIT; page += 1) {
      const response = await this.request<GrimmoryBrowsePage>(
        `/api/v1/books/page?page=${page}&size=${LIBRARY_PAGE_SIZE}`
      );
      const content = Array.isArray(response.content) ? response.content : [];
      if (content.length === 0) break;
      for (const book of content) {
        if (!book || typeof book !== 'object') continue;
        const id = numberOrUndefined(book.id);
        if (id === undefined || seen.has(id)) continue;
        seen.add(id);
        books.push(book);
      }
      const totalPages = response.page?.totalPages ?? numberOrUndefined(response.totalPages);
      const totalElements = response.page?.totalElements ?? numberOrUndefined(response.totalElements);
      if (typeof totalPages === 'number') {
        if (page + 1 >= totalPages) break;
      } else if (typeof totalElements === 'number') {
        if (books.length >= totalElements) break;
        if (content.length < LIBRARY_PAGE_SIZE) break;
      } else if (content.length < LIBRARY_PAGE_SIZE) {
        break;
      }
    }
    return books;
  }

  private normalizeBook(raw: GrimmoryBook): LibraryItem | undefined {
    const id = numberOrUndefined(raw.id);
    if (id === undefined) return undefined;
    const file = raw.primaryFile;
    const metadata = raw.metadata;
    const format = textOrUndefined(file?.bookType ?? file?.extension)?.toUpperCase();
    const kind = format === 'AUDIOBOOK' ? 'audiobook' : 'book';
    const sizeKb = numberOrUndefined(file?.fileSizeKb);
    const stats = {
      total: 1,
      have: 1,
      missing: 0,
      sizeBytes: sizeKb !== undefined ? sizeKb * 1024 : undefined
    };
    const genres = Array.isArray(metadata?.categories)
      ? metadata.categories
          .map((genre) => textOrUndefined(genre))
          .filter((genre): genre is string => Boolean(genre))
      : undefined;
    const coverUpdatedOn = textOrUndefined(metadata?.coverUpdatedOn);
    const audiobookCoverUpdatedOn = textOrUndefined(metadata?.audiobookCoverUpdatedOn);
    const useAudiobookCover =
      kind === 'audiobook' && (audiobookCoverUpdatedOn !== undefined || coverUpdatedOn === undefined);
    const coverVersion = useAudiobookCover ? audiobookCoverUpdatedOn : coverUpdatedOn;
    const coverPath = `/api/v1/media/book/${id}/${useAudiobookCover ? 'audiobook-cover' : 'cover'}`;
    const poster = `/api/services/${this.service.id}/image?path=${encodeURIComponent(coverPath)}${
      coverVersion ? `&v=${encodeURIComponent(coverVersion)}` : ''
    }`;
    return {
      key: `${this.service.id}:${kind}:${id}`,
      serviceId: this.service.id,
      serviceName: this.service.name,
      serviceType: 'grimmory',
      upstreamId: id,
      kind,
      title: textOrUndefined(metadata?.title) ?? textOrUndefined(raw.title) ?? 'Untitled',
      author: authorLine(metadata?.authors),
      year: yearFrom(metadata?.publishedDate),
      overview: textOrUndefined(metadata?.description) ?? textOrUndefined(metadata?.subtitle),
      poster,
      monitored: true,
      hasFile: Boolean(file),
      status: textOrUndefined(raw.readStatus),
      quality: kind === 'audiobook' ? 'Audiobook' : format,
      addedAt: isoDate(raw.addedOn ?? file?.addedOn),
      ...(genres && genres.length > 0 ? { genres } : {}),
      stats,
      trackedStats: stats
    };
  }

  async library(options: { fresh?: boolean } = {}): Promise<LibraryItem[]> {
    const load = async () => {
      const books = await this.allBooks();
      return books
        .map((book) => this.normalizeBook(book))
        .filter((item): item is LibraryItem => Boolean(item))
        .sort((left, right) => left.title.localeCompare(right.title));
    };
    if (options.fresh) return load();
    return cache.getOrSet(serviceCacheKey(this.service.id, 'library'), LIBRARY_TTL_MS, load);
  }

  async item(id: number): Promise<LibraryItemDetail> {
    const match = (await this.library()).find((item) => item.upstreamId === id);
    if (!match) throw new UpstreamError(this.service.name, 404, 'Library item not found', 'http');
    const detail = await this.request<GrimmoryBook>(`/api/v1/books/${id}?withDescription=true`).catch(
      () => undefined
    );
    const normalized = detail ? this.normalizeBook(detail) : undefined;
    return normalized ? { ...match, ...normalized } : { ...match };
  }

  async imagePath(path: string): Promise<{ url: string; headers: Record<string, string> }> {
    if (!path.startsWith('/api/v1/media/') || path.includes('..')) {
      throw new UpstreamError(this.service.name, 400, 'Invalid image path', 'invalid');
    }
    const session = await this.session();
    return {
      url: `${this.apiBase}${path}`,
      headers: { Accept: 'image/*', Authorization: `Bearer ${session.accessToken}` }
    };
  }

  async integration(): Promise<IntegrationSnapshot> {
    const [data, totalBooks, reading, listening, recent, version] = await Promise.all([
      this.libraryData(),
      this.bookTotal(),
      this.request<GrimmoryAppBook[]>('/api/v1/app/books/continue-reading?limit=6').catch(
        () => [] as GrimmoryAppBook[]
      ),
      this.request<GrimmoryAppBook[]>('/api/v1/app/books/continue-listening?limit=6').catch(
        () => [] as GrimmoryAppBook[]
      ),
      this.request<GrimmoryAppBook[]>('/api/v1/app/books/recently-added?limit=6').catch(
        () => [] as GrimmoryAppBook[]
      ),
      this.request<GrimmoryVersion>('/api/v1/version').catch(() => ({}) as GrimmoryVersion)
    ]);

    const libraryItems: IntegrationItem[] = data.map(({ library, counts }) => {
      const formats = (library.allowedFormats ?? [])
        .map((format) => textOrUndefined(format))
        .filter((format): format is string => Boolean(format));
      const subtitle = formats.length > 0 ? formats.join(' · ') : undefined;
      return {
        title: library.name ?? 'Library',
        ...(subtitle ? { subtitle } : {}),
        meta: pluralize(libraryCount(counts), 'book')
      };
    });

    const inProgressEntries = [
      ...(Array.isArray(reading) ? reading : []).map((book) => ({ book, mode: 'Reading' })),
      ...(Array.isArray(listening) ? listening : []).map((book) => ({ book, mode: 'Listening' }))
    ];
    const seen = new Set<string>();
    const uniqueProgress = inProgressEntries.filter(({ book }) => {
      const key = String(book.id ?? book.title ?? '');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const inProgressItems: IntegrationItem[] = uniqueProgress
      .sort((left, right) => timestamp(right.book.lastReadTime) - timestamp(left.book.lastReadTime))
      .slice(0, IN_PROGRESS_LIMIT)
      .map(({ book, mode }) => {
        const progress =
          typeof book.readProgress === 'number' && Number.isFinite(book.readProgress)
            ? Math.min(1, Math.max(0, book.readProgress > 1 ? book.readProgress / 100 : book.readProgress))
            : undefined;
        const progressLabel = progressText(book.readProgress);
        return {
          title: book.title?.trim() || 'Untitled',
          subtitle: authorLine(book.authors),
          status: mode,
          ...(progress !== undefined ? { progress } : {}),
          ...(progressLabel ? { meta: progressLabel } : {}),
          tone: 'info' as const
        };
      });

    const recentItems: IntegrationItem[] = (Array.isArray(recent) ? recent : [])
      .slice(0, RECENT_LIMIT)
      .map((book) => {
        const authors = authorLine(book.authors);
        const added =
          typeof book.addedOn === 'string' && book.addedOn
            ? formatDate(book.addedOn, { month: 'short', day: 'numeric' })
            : undefined;
        return {
          title: book.title?.trim() || 'Untitled',
          ...(authors ? { subtitle: authors } : {}),
          ...(added && added !== '—' ? { meta: added } : {})
        };
      });

    const updateAvailable =
      typeof version.latest === 'string' &&
      version.latest.length > 0 &&
      typeof version.current === 'string' &&
      version.current.length > 0 &&
      version.latest !== version.current;

    const sections: IntegrationSection[] = [
      {
        title: 'Libraries',
        empty: 'No libraries are shared with this Grimmory account.',
        items: libraryItems,
        total: libraryItems.length,
        variant: 'cards'
      },
      {
        title: 'In progress',
        empty: 'No books are currently in progress.',
        items: inProgressItems,
        total: uniqueProgress.length,
        variant: 'progress'
      },
      {
        title: 'Recently added',
        empty: 'No recently added books were returned.',
        items: recentItems,
        total: recentItems.length
      }
    ];

    return {
      metrics: this.metrics(data, totalBooks),
      sections,
      ...(updateAvailable ? { details: ['Update available'] } : {})
    };
  }
}
