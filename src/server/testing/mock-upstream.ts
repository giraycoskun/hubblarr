import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { deflateSync } from 'node:zlib';

export interface MockTorrent {
  hash: string;
  name: string;
  size: number;
  progress: number;
  dlspeed: number;
  upspeed: number;
  eta: number;
  state: string;
  category: string;
  tags: string;
  num_seeds: number;
  num_leechs: number;
}

export interface MockSabSlot {
  nzo_id: string;
  filename: string;
  mb: number;
  mbleft: number;
  percentage: string;
  status: string;
  timeleft: string;
  cat: string;
  priority: string;
}

export interface MockJellyfinItem {
  Name: string;
  Type: string;
  ProductionYear?: number;
  ProviderIds?: Record<string, string>;
  UserData?: { Played?: boolean };
}

export interface MockState {
  series: Record<string, unknown>[];
  movies: Record<string, unknown>[];
  torrents: MockTorrent[];
  sabSlots: MockSabSlot[];
  sabPaused: boolean;
  commands: Record<string, unknown>[];
  grabs: Record<string, unknown>[];
  seerrStatuses: Record<number, number>;
  addedSeries: Record<string, unknown>[];
  addedMovies: Record<string, unknown>[];
  jellyfinPlayed: MockJellyfinItem[];
  beszelLogins: number;
  beszelRefreshes: number;
  beszelTokens: string[];
  beszelTokenSequence: number;
  beszelTokenTtlSeconds: number;
  beszelMfaId: string;
  beszelOtpId: string;
  beszelOtpRequests: number;
}

export interface MockUpstream {
  url: string;
  app: FastifyInstance;
  state: MockState;
  close: () => Promise<void>;
}

const API_KEY = 'test-api-key';
const QBIT_USER = 'admin';
const QBIT_PASS = 'adminadmin';
const GRIMMORY_USER = 'admin';
const GRIMMORY_PASS = 'adminadmin';
const GRIMMORY_TOKEN = 'mock-grimmory-token';
export const BESZEL_EMAIL = 'admin@example.com';
export const BESZEL_PASSWORD = 'adminadmin';
export const BESZEL_MFA_EMAIL = 'mfa@example.com';
export const BESZEL_OTP_CODE = '123456';
const DAY = 24 * 60 * 60 * 1000;

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

function dateDaysFromNow(days: number): string {
  return isoDaysFromNow(days).slice(0, 10);
}

const poster = 'https://image.tmdb.org/t/p/w500/8Y43POKjjKDGI9MH89NW0NAzzp8.jpg';
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const GRIMMORY_COVER_COLORS: readonly [number, number, number][] = [
  [0x3b, 0x82, 0xf6],
  [0xf5, 0x9e, 0x0b],
  [0x10, 0xb9, 0x81],
  [0xef, 0x44, 0x44],
  [0x8b, 0x5c, 0xf6],
  [0xec, 0x48, 0x99],
  [0x14, 0xb8, 0xa6],
  [0xf9, 0x73, 0x16]
];

const grimmoryCoverCache = new Map<number, Buffer>();

function crc32(buffer: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const name = Buffer.from(type, 'ascii');
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function grimmoryCoverImage(bookId: number): Buffer {
  const cached = grimmoryCoverCache.get(bookId);
  if (cached) return cached;

  const width = 160;
  const height = 240;
  const [r, g, b] = GRIMMORY_COVER_COLORS[(bookId - 1) % GRIMMORY_COVER_COLORS.length]!;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const shade = 0.42 + (y / height) * 0.5;
      const spine = x < 12 ? 0.62 : 1;
      const band = y > 32 && y < 84 ? 1.4 : 1;
      const offset = rowStart + 1 + x * 3;
      raw[offset] = Math.min(255, Math.round(r * shade * spine * band));
      raw[offset + 1] = Math.min(255, Math.round(g * shade * spine * band));
      raw[offset + 2] = Math.min(255, Math.round(b * shade * spine * band));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
  grimmoryCoverCache.set(bookId, png);
  return png;
}

function grimmoryBook(input: {
  id: number;
  title: string;
  author: string;
  bookType: string;
  libraryId: number;
  publishedDate: string;
  categories: string[];
  description: string;
  addedOn: string;
  fileSizeKb: number;
  readStatus?: string;
}) {
  return {
    id: input.id,
    libraryId: input.libraryId,
    libraryName: input.libraryId === 2 ? 'Comics' : 'Ebooks',
    primaryFile: {
      id: input.id * 100,
      bookId: input.id,
      fileName: `book-${input.id}.${input.bookType === 'AUDIOBOOK' ? 'm4b' : input.bookType === 'CBX' ? 'cbz' : input.bookType.toLowerCase()}`,
      bookType: input.bookType,
      fileSizeKb: input.fileSizeKb,
      addedOn: input.addedOn
    },
    addedOn: input.addedOn,
    metadata: {
      bookId: input.id,
      title: input.title,
      authors: [input.author],
      publishedDate: input.publishedDate,
      description: input.description,
      categories: input.categories,
      ...(input.bookType === 'AUDIOBOOK'
        ? { audiobookCoverUpdatedOn: '2026-01-16T10:00:00Z' }
        : { coverUpdatedOn: '2026-01-15T10:00:00Z' })
    },
    ...(input.readStatus ? { readStatus: input.readStatus } : {})
  };
}

const grimmoryBooks = [
  grimmoryBook({
    id: 1,
    title: 'The Name of the Wind',
    author: 'Patrick Rothfuss',
    bookType: 'EPUB',
    libraryId: 1,
    publishedDate: '2007-03-27',
    categories: ['Fantasy'],
    description: 'A young arcanist recounts how he became a legend.',
    readStatus: 'READING',
    addedOn: isoDaysFromNow(-20),
    fileSizeKb: 2400
  }),
  grimmoryBook({
    id: 2,
    title: "The Wise Man's Fear",
    author: 'Patrick Rothfuss',
    bookType: 'EPUB',
    libraryId: 1,
    publishedDate: '2011-03-01',
    categories: ['Fantasy'],
    description: 'Kvothe continues his studies and travels beyond the University.',
    addedOn: isoDaysFromNow(-18),
    fileSizeKb: 3000
  }),
  grimmoryBook({
    id: 3,
    title: 'Project Hail Mary',
    author: 'Andy Weir',
    bookType: 'EPUB',
    libraryId: 1,
    publishedDate: '2021-05-04',
    categories: ['Science Fiction'],
    description: 'A lone astronaut wakes with no memory of his mission.',
    addedOn: isoDaysFromNow(-10),
    fileSizeKb: 2700
  }),
  grimmoryBook({
    id: 4,
    title: 'Circe',
    author: 'Madeline Miller',
    bookType: 'EPUB',
    libraryId: 1,
    publishedDate: '2018-04-10',
    categories: ['Fantasy', 'Historical Fiction'],
    description: 'The banished daughter of Helios discovers her own power.',
    addedOn: isoDaysFromNow(-15),
    fileSizeKb: 2200
  }),
  grimmoryBook({
    id: 5,
    title: 'Piranesi',
    author: 'Susanna Clarke',
    bookType: 'EPUB',
    libraryId: 1,
    publishedDate: '2020-09-15',
    categories: ['Fantasy', 'Mystery'],
    description: 'A man lives in an endless house filled with statues and tides.',
    addedOn: isoDaysFromNow(-8),
    fileSizeKb: 1900
  }),
  grimmoryBook({
    id: 6,
    title: 'The Hobbit',
    author: 'J.R.R. Tolkien',
    bookType: 'EPUB',
    libraryId: 1,
    publishedDate: '1937-09-21',
    categories: ['Fantasy'],
    description: 'Bilbo Baggins joins a company of dwarves on a quest.',
    addedOn: isoDaysFromNow(-30),
    fileSizeKb: 1500
  }),
  grimmoryBook({
    id: 7,
    title: 'A Short History of Nearly Everything',
    author: 'Bill Bryson',
    bookType: 'PDF',
    libraryId: 1,
    publishedDate: '2003-05-06',
    categories: ['Science'],
    description: 'A tour through the discoveries that shaped modern science.',
    addedOn: isoDaysFromNow(-25),
    fileSizeKb: 12000
  }),
  grimmoryBook({
    id: 8,
    title: 'The Way of Kings',
    author: 'Brandon Sanderson',
    bookType: 'AUDIOBOOK',
    libraryId: 1,
    publishedDate: '2010-08-31',
    categories: ['Fantasy'],
    description: 'Warriors, scholars and assassins shape the fate of Roshar.',
    readStatus: 'READING',
    addedOn: isoDaysFromNow(-5),
    fileSizeKb: 1_800_000
  }),
  grimmoryBook({
    id: 9,
    title: 'Project Hail Mary',
    author: 'Andy Weir',
    bookType: 'AUDIOBOOK',
    libraryId: 1,
    publishedDate: '2021-05-04',
    categories: ['Science Fiction'],
    description: 'A lone astronaut wakes with no memory of his mission.',
    addedOn: isoDaysFromNow(-4),
    fileSizeKb: 1_400_000
  }),
  grimmoryBook({
    id: 10,
    title: 'The Name of the Wind',
    author: 'Patrick Rothfuss',
    bookType: 'AUDIOBOOK',
    libraryId: 1,
    publishedDate: '2007-03-27',
    categories: ['Fantasy'],
    description: 'A young arcanist recounts how he became a legend.',
    addedOn: isoDaysFromNow(-3),
    fileSizeKb: 1_600_000
  }),
  grimmoryBook({
    id: 11,
    title: 'Dune',
    author: 'Frank Herbert',
    bookType: 'AUDIOBOOK',
    libraryId: 1,
    publishedDate: '1965-08-01',
    categories: ['Science Fiction'],
    description: 'Paul Atreides enters the struggle for control of Arrakis.',
    addedOn: isoDaysFromNow(-2),
    fileSizeKb: 1_700_000
  }),
  grimmoryBook({
    id: 12,
    title: 'The Sandman Vol. 1',
    author: 'Neil Gaiman',
    bookType: 'CBX',
    libraryId: 2,
    publishedDate: '1989-12-01',
    categories: ['Fantasy', 'Horror'],
    description: 'Dream escapes captivity and rebuilds his realm.',
    addedOn: isoDaysFromNow(-2),
    fileSizeKb: 250_000
  }),
  grimmoryBook({
    id: 13,
    title: 'Saga Vol. 1',
    author: 'Brian K. Vaughan',
    bookType: 'CBX',
    libraryId: 2,
    publishedDate: '2012-03-14',
    categories: ['Science Fiction'],
    description: 'Two star-crossed lovers flee with their newborn daughter.',
    addedOn: isoDaysFromNow(-6),
    fileSizeKb: 180_000
  }),
  grimmoryBook({
    id: 14,
    title: 'Monstress Vol. 1',
    author: 'Marjorie Liu',
    bookType: 'CBX',
    libraryId: 2,
    publishedDate: '2015-11-04',
    categories: ['Fantasy', 'Horror'],
    description: 'A young woman shares a mysterious link with a powerful beast.',
    addedOn: isoDaysFromNow(-7),
    fileSizeKb: 210_000
  })
];

export async function startMockUpstream(port = 0): Promise<MockUpstream> {
  const app = Fastify({ logger: false });
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
    done(null, body);
  });

  const state: MockState = {
    series: [
      {
        id: 1,
        title: 'Severance',
        year: 2022,
        firstAired: '2022-02-18T00:00:00Z',
        overview: 'Mark leads a team of office workers whose memories have been surgically divided.',
        status: 'continuing',
        monitored: true,
        network: 'Apple TV+',
        genres: ['Drama', 'Mystery'],
        runtime: 50,
        added: '2024-02-10T10:00:00Z',
        tvdbId: 371980,
        titleSlug: 'severance',
        images: [{ coverType: 'poster', remoteUrl: poster }],
        seasons: [
          { seasonNumber: 1, monitored: true, statistics: { episodeCount: 9, episodeFileCount: 9, totalEpisodeCount: 9, sizeOnDisk: 42_000_000_000 } },
          { seasonNumber: 2, monitored: true, statistics: { episodeCount: 10, episodeFileCount: 7, totalEpisodeCount: 10, sizeOnDisk: 30_000_000_000 } }
        ],
        statistics: { seasonCount: 2, episodeCount: 19, episodeFileCount: 16, totalEpisodeCount: 19, sizeOnDisk: 72_000_000_000 }
      },
      {
        id: 2,
        title: 'Andor',
        year: 2022,
        firstAired: '2022-09-21T00:00:00Z',
        overview: 'The story of Cassian Andor before Rogue One.',
        status: 'ended',
        monitored: false,
        network: 'Disney+',
        genres: ['Drama', 'Sci-Fi'],
        runtime: 45,
        added: '2023-11-01T10:00:00Z',
        tvdbId: 393190,
        titleSlug: 'andor',
        images: [{ coverType: 'poster', remoteUrl: poster }],
        seasons: [
          { seasonNumber: 1, monitored: false, statistics: { episodeCount: 12, episodeFileCount: 12, totalEpisodeCount: 12, sizeOnDisk: 50_000_000_000 } }
        ],
        statistics: { seasonCount: 1, episodeCount: 12, episodeFileCount: 12, totalEpisodeCount: 12, sizeOnDisk: 50_000_000_000 }
      }
    ],
    movies: [
      {
        id: 1,
        title: 'Dune: Part Two',
        year: 2024,
        overview: 'Paul Atreides unites with the Fremen while seeking revenge.',
        monitored: true,
        hasFile: true,
        status: 'released',
        studio: 'Legendary Pictures',
        genres: ['Science Fiction', 'Adventure'],
        runtime: 166,
        added: '2024-05-01T10:00:00Z',
        tmdbId: 693134,
        imdbId: 'tt15239678',
        sizeOnDisk: 15_000_000_000,
        digitalRelease: dateDaysFromNow(1),
        inCinemas: dateDaysFromNow(-20),
        images: [{ coverType: 'poster', remoteUrl: poster }],
        movieFile: { size: 15_000_000_000, quality: { quality: { name: 'Bluray-1080p' } } }
      },
      {
        id: 2,
        title: 'Sinners',
        year: 2025,
        overview: 'Twin brothers return home to start over.',
        monitored: false,
        hasFile: false,
        status: 'released',
        studio: 'Warner Bros.',
        genres: ['Horror'],
        runtime: 137,
        added: '2025-04-01T10:00:00Z',
        tmdbId: 1233413,
        digitalRelease: dateDaysFromNow(4),
        images: [{ coverType: 'poster', remoteUrl: poster }]
      }
    ],
    torrents: [
      {
        hash: 'abc123',
        name: 'Severance.S02E01.1080p.WEB-DL',
        size: 4_500_000_000,
        progress: 0.42,
        dlspeed: 12_000_000,
        upspeed: 800_000,
        eta: 320,
        state: 'downloading',
        category: 'tv',
        tags: 'sonarr',
        num_seeds: 42,
        num_leechs: 8
      },
      {
        hash: 'def456',
        name: 'Dune.Part.Two.2024.2160p.BluRay',
        size: 60_000_000_000,
        progress: 1,
        dlspeed: 0,
        upspeed: 2_400_000,
        eta: 0,
        state: 'uploading',
        category: 'movies',
        tags: 'radarr',
        num_seeds: 12,
        num_leechs: 3
      },
      {
        hash: 'ghi789',
        name: 'Andor.S01.1080p.BluRay',
        size: 50_000_000_000,
        progress: 0.18,
        dlspeed: 0,
        upspeed: 0,
        eta: 0,
        state: 'pausedDL',
        category: 'tv',
        tags: '',
        num_seeds: 4,
        num_leechs: 0
      }
    ],
    sabSlots: [
      {
        nzo_id: 'SABnzbd_nzo_1',
        filename: 'The.Studio.S01E03.1080p.WEB-DL',
        mb: 3200,
        mbleft: 1200,
        percentage: '62',
        status: 'Downloading',
        timeleft: '0:04:12',
        cat: 'tv',
        priority: 'Normal'
      },
      {
        nzo_id: 'SABnzbd_nzo_2',
        filename: 'Sinners.2025.1080p.WEB-DL',
        mb: 4100,
        mbleft: 4100,
        percentage: '0',
        status: 'Queued',
        timeleft: '0:00:00',
        cat: 'movies',
        priority: 'Normal'
      }
    ],
    sabPaused: false,
    commands: [],
    grabs: [],
    seerrStatuses: { 101: 1, 102: 2, 103: 3 },
    addedSeries: [],
    addedMovies: [],
    jellyfinPlayed: [
      {
        Name: 'Dune: Part Two',
        Type: 'Movie',
        ProductionYear: 2024,
        ProviderIds: { Tmdb: '693134' },
        UserData: { Played: true }
      },
      {
        Name: 'Severance',
        Type: 'Series',
        ProductionYear: 2022,
        ProviderIds: { Tvdb: '371980' },
        UserData: { Played: true }
      }
    ],
    beszelLogins: 0,
    beszelRefreshes: 0,
    beszelTokens: [],
    beszelTokenSequence: 0,
    beszelTokenTtlSeconds: 3600,
    beszelMfaId: '',
    beszelOtpId: '',
    beszelOtpRequests: 0
  };

  function checkArrAuth(headers: Record<string, unknown>): boolean {
    return headers['x-api-key'] === API_KEY;
  }

  function checkQbitAuth(headers: Record<string, unknown>): boolean {
    return typeof headers.cookie === 'string' && headers.cookie.includes('SID=mock-session');
  }

  function hasApiKey(headers: Record<string, unknown>): boolean {
    return headers['x-api-key'] === API_KEY;
  }

  function hasJellyfinToken(headers: Record<string, unknown>): boolean {
    return headers['x-emby-token'] === API_KEY || String(headers.authorization ?? '').includes(API_KEY);
  }

  function hasAudiobookshelfToken(headers: Record<string, unknown>): boolean {
    return String(headers.authorization ?? '') === `Bearer ${API_KEY}`;
  }

  function hasGrimmoryToken(headers: Record<string, unknown>): boolean {
    return String(headers.authorization ?? '') === `Bearer ${GRIMMORY_TOKEN}`;
  }

  function beszelSessionToken(): string {
    state.beszelTokenSequence += 1;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        id: 'user-beszel',
        type: 'auth',
        refreshable: true,
        exp: Math.floor(Date.now() / 1000) + state.beszelTokenTtlSeconds,
        sequence: state.beszelTokenSequence
      })
    ).toString('base64url');
    return `${header}.${payload}.mock-signature`;
  }

  function hasBeszelToken(headers: Record<string, unknown>): boolean {
    const auth = String(headers.authorization ?? '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : auth;
    return token === API_KEY || state.beszelTokens.includes(token);
  }

  // ---- Beszel ----
  app.post('/beszel/api/collections/users/auth-with-password', async (request, reply) => {
    const body = (request.body ?? {}) as { identity?: unknown; password?: unknown };
    if (
      (body.identity !== BESZEL_EMAIL && body.identity !== BESZEL_MFA_EMAIL) ||
      body.password !== BESZEL_PASSWORD
    ) {
      return reply.code(400).send({ status: 400, message: 'Failed to authenticate.', data: {} });
    }
    if (body.identity === BESZEL_MFA_EMAIL) {
      state.beszelMfaId = 'mock-mfa-id';
      return reply.code(401).send({ mfaId: state.beszelMfaId });
    }
    state.beszelLogins += 1;
    const token = beszelSessionToken();
    state.beszelTokens.push(token);
    return {
      token,
      record: { id: 'user-beszel', email: BESZEL_EMAIL, username: 'admin', role: 'admin', verified: true }
    };
  });

  app.post('/beszel/api/collections/users/auth-refresh', async (request, reply) => {
    const auth = String(request.headers.authorization ?? '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : auth;
    if (!state.beszelTokens.includes(token)) {
      return reply.code(401).send({
        status: 401,
        message: 'The request requires valid record authorization token.',
        data: {}
      });
    }
    state.beszelRefreshes += 1;
    const next = beszelSessionToken();
    state.beszelTokens = state.beszelTokens.filter((value) => value !== token);
    state.beszelTokens.push(next);
    return {
      token: next,
      record: { id: 'user-beszel', email: BESZEL_MFA_EMAIL, username: 'admin', role: 'admin', verified: true }
    };
  });

  app.post('/beszel/api/collections/users/request-otp', async (request, reply) => {
    const body = (request.body ?? {}) as { email?: unknown };
    if (body.email !== BESZEL_MFA_EMAIL && body.email !== BESZEL_EMAIL) {
      return reply.code(400).send({ status: 400, message: 'Invalid email', data: {} });
    }
    state.beszelOtpRequests += 1;
    state.beszelOtpId = `mock-otp-${state.beszelOtpRequests}`;
    return { otpId: state.beszelOtpId };
  });

  app.post('/beszel/api/collections/users/auth-with-otp', async (request, reply) => {
    const body = (request.body ?? {}) as { otpId?: unknown; password?: unknown; mfaId?: unknown };
    if (
      state.beszelOtpId === '' ||
      body.otpId !== state.beszelOtpId ||
      body.mfaId !== state.beszelMfaId ||
      body.password !== BESZEL_OTP_CODE
    ) {
      return reply.code(400).send({ status: 400, message: 'Invalid or expired OTP', data: {} });
    }
    state.beszelOtpId = '';
    state.beszelMfaId = '';
    state.beszelLogins += 1;
    const token = beszelSessionToken();
    state.beszelTokens.push(token);
    return {
      token,
      record: { id: 'user-beszel', email: BESZEL_MFA_EMAIL, username: 'admin', role: 'admin', verified: true }
    };
  });

  app.get('/beszel/api/beszel/info', async (request, reply) => {
    if (!hasBeszelToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { key: 'ssh-ed25519 mock-beszel-key', v: '0.21.2' };
  });

  app.get('/beszel/api/collections/systems/records', async (request, reply) => {
    if (!hasBeszelToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      page: 1,
      perPage: 200,
      totalItems: 3,
      totalPages: 1,
      items: [
        {
          id: 'sys-backup',
          name: 'backup-box',
          host: '192.168.1.11',
          status: 'down',
          info: { h: 'backup-box', o: 'linux', v: '0.21.2' },
          updated: new Date().toISOString()
        },
        {
          id: 'sys-gpu',
          name: 'gpu-rig',
          host: '192.168.1.12',
          status: 'up',
          info: {
            h: 'gpu-rig',
            o: 'linux',
            cpu: 93,
            mp: 71,
            dp: 88,
            u: 2 * 86_400 + 5 * 3_600 + 1_200,
            la: [2.1, 1.9, 1.7],
            v: '0.21.1',
            dt: 72
          },
          updated: new Date().toISOString()
        },
        {
          id: 'sys-media',
          name: 'media-server',
          host: '192.168.1.10',
          status: 'up',
          info: {
            h: 'media-server',
            o: 'linux',
            cpu: 24,
            mp: 61,
            dp: 48,
            u: 3 * 86_400 + 4 * 3_600 + 300,
            la: [0.82, 0.65, 0.5],
            v: '0.21.2'
          },
          updated: new Date().toISOString()
        }
      ]
    };
  });

  app.get('/beszel/api/collections/containers/records', async (request, reply) => {
    if (!hasBeszelToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      page: 1,
      perPage: 500,
      totalItems: 5,
      totalPages: 1,
      items: [
        {
          id: 'ctr-jellyfin',
          system: 'sys-media',
          name: 'jellyfin',
          image: 'jellyfin/jellyfin:latest',
          status: 'Up 3 days',
          health: 2,
          cpu: 16.8,
          memory: 2_147_483_648,
          net: 1_200_000,
          updatable: false,
          updated: Date.now()
        },
        {
          id: 'ctr-qbit',
          system: 'sys-media',
          name: 'qbittorrent',
          image: 'linuxserver/qbittorrent:latest',
          status: 'Up 12 days',
          health: 0,
          cpu: 9.3,
          memory: 734_003_200,
          net: 8_400_000,
          updatable: false,
          updated: Date.now()
        },
        {
          id: 'ctr-sonarr',
          system: 'sys-media',
          name: 'sonarr',
          image: 'linuxserver/sonarr:latest',
          status: 'Up 3 days',
          health: 2,
          cpu: 4.2,
          memory: 536_870_912,
          net: 320_000,
          updatable: true,
          updated: Date.now()
        },
        {
          id: 'ctr-importer',
          system: 'sys-media',
          name: 'old-importer',
          image: 'ghcr.io/example/importer:1.4',
          status: 'Up 5 minutes (unhealthy)',
          health: 3,
          cpu: 0.4,
          memory: 104_857_600,
          net: 0,
          updatable: false,
          updated: Date.now()
        },
        {
          id: 'ctr-paused',
          system: 'sys-media',
          name: 'paused-test',
          image: 'alpine:3.20',
          status: 'Exited (0) 2 days ago',
          health: 0,
          cpu: 0,
          memory: 0,
          net: 0,
          updatable: false,
          updated: Date.now()
        }
      ]
    };
  });

  // ---- Uptime Kuma ----
  app.get('/uptime-kuma/api/status-page/default', async () => {
    return {
      config: {
        slug: 'default',
        title: 'Homelab status',
        description: 'Mock Uptime Kuma status page',
        published: true
      },
      incidents: [
        {
          id: 1,
          title: 'Backup worker offline',
          content: '<p>Nightly backups have <strong>not reported</strong> since 02:00 UTC.</p>',
          style: 'danger',
          pin: true,
          active: true,
          createdDate: '2026-12-05T02:00:00.000Z',
          lastUpdatedDate: '2026-12-05T02:30:00.000Z'
        },
        {
          id: 2,
          title: 'Resolver migration note',
          content: 'Informational notice only.',
          style: 'info',
          pin: false,
          active: true,
          createdDate: '2026-12-04T12:00:00.000Z'
        }
      ],
      publicGroupList: [
        {
          id: 1,
          name: 'Core',
          weight: 1,
          monitorList: [
            { id: 1, name: 'Website', type: 'http', url: 'https://example.com' },
            { id: 2, name: 'API', type: 'http', url: 'https://api.example.com' },
            { id: 3, name: 'DNS resolver', type: 'dns', hostname: '1.1.1.1' }
          ]
        },
        {
          id: 2,
          name: 'Jobs',
          weight: 2,
          monitorList: [
            { id: 4, name: 'Nightly backup', type: 'push' },
            { id: 5, name: 'Database', type: 'port' }
          ]
        }
      ],
      maintenanceList: [
        {
          id: 1,
          title: 'Database upgrade',
          description: 'Port maintenance window for the primary database.',
          active: false,
          status: 'scheduled'
        }
      ]
    };
  });

  app.get('/uptime-kuma/api/status-page/heartbeat/default', async () => {
    return {
      heartbeatList: {
        '1': [
          { status: 1, time: '2026-12-05T01:55:00.000Z', ping: 135 },
          { status: 1, time: '2026-12-05T02:00:00.000Z', ping: 142 }
        ],
        '2': [{ status: 1, time: '2026-12-05T02:00:00.000Z', ping: 86 }],
        '3': [{ status: 2, time: '2026-12-05T02:00:00.000Z', ping: null }],
        '4': [
          { status: 1, time: '2026-12-05T01:00:00.000Z', ping: 0 },
          { status: 0, time: '2026-12-05T02:00:00.000Z', ping: null }
        ],
        '5': [{ status: 3, time: '2026-12-05T02:00:00.000Z', ping: null }]
      },
      uptimeList: {
        '1_24': 0.9995,
        '2_24': 0.998,
        '3_24': 0.99,
        '4_24': 0.8025,
        '5_24': 1
      }
    };
  });

  // ---- Audiobookshelf ----
  app.get('/audiobookshelf/status', async () => ({
    app: 'audiobookshelf',
    serverVersion: '2.39.0',
    isInit: true,
    language: 'en-us'
  }));

  const audiobookshelfLibraries = [
    {
      id: 'lib_books',
      name: 'Audiobooks',
      mediaType: 'book',
      icon: 'audiobookshelf',
      lastUpdate: Date.now(),
      stats: { totalItems: 12, totalSize: 8_000_000_000, totalDuration: 360_000, numAudioFiles: 80 }
    },
    {
      id: 'lib_podcasts',
      name: 'Podcasts',
      mediaType: 'podcast',
      icon: 'podcast',
      lastUpdate: Date.now() - DAY,
      stats: { totalItems: 3, totalSize: 1_000_000_000, totalDuration: 72_000, numAudioFiles: 6 }
    }
  ];

  app.get('/audiobookshelf/api/libraries', async (request, reply) => {
    if (!hasAudiobookshelfToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const include = String((request.query as { include?: string }).include ?? '').split(',');
    return {
      libraries: audiobookshelfLibraries.map((library) =>
        include.includes('stats') ? library : { ...library, stats: undefined }
      )
    };
  });

  app.get('/audiobookshelf/api/libraries/:id/items', async (request, reply) => {
    if (!hasAudiobookshelfToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const { id } = request.params as { id: string };
    const items =
      id === 'lib_books'
        ? [
            {
              id: 'li_way_of_kings',
              addedAt: Date.now() - DAY,
              isMissing: false,
              mediaType: 'book',
              media: {
                metadata: {
                  title: 'The Way of Kings',
                  authorName: 'Brandon Sanderson',
                  publishedYear: 2010,
                  genres: ['Fantasy'],
                  description: 'Warriors, scholars and assassins shape the fate of Roshar.'
                },
                duration: 160_000,
                size: 1_500_000_000
              }
            },
            {
              id: 'li_project_hail_mary',
              addedAt: Date.now() - 3 * DAY,
              isMissing: false,
              mediaType: 'book',
              media: {
                metadata: {
                  title: 'Project Hail Mary',
                  authorName: 'Andy Weir',
                  publishedYear: 2021,
                  genres: ['Science Fiction'],
                  description: 'A lone astronaut wakes with no memory of his mission.'
                },
                duration: 97_000,
                size: 1_200_000_000
              }
            }
          ]
        : id === 'lib_podcasts'
          ? [
              {
                id: 'li_hardcore_history',
                addedAt: Date.now() - 2 * DAY,
                isMissing: false,
                mediaType: 'podcast',
                media: {
                  metadata: {
                    title: 'Hardcore History',
                    authorName: 'Dan Carlin',
                    genres: ['History'],
                    description: 'Long-form explorations of historical events.'
                  },
                  duration: 72_000,
                  size: 400_000_000
                }
              }
            ]
          : null;
    if (!items) return reply.code(404).send({ message: 'Library not found' });
    const query = request.query as { limit?: string; page?: string };
    const limit = Math.max(0, Number(query.limit ?? 0) || 0);
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const offset = limit > 0 ? page * limit : 0;
    const results = limit > 0 ? items.slice(offset, offset + limit) : items.slice(offset);
    return { results, total: items.length, limit, page };
  });

  app.get('/audiobookshelf/api/items/:id/cover', async (request, reply) => {
    if (!hasAudiobookshelfToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return reply.header('content-type', 'image/png').send(TINY_PNG);
  });

  // ---- Grimmory ----
  app.post('/grimmory/api/v1/auth/login', async (request, reply) => {
    const body = (request.body ?? {}) as { username?: string; password?: string };
    if (body.username !== GRIMMORY_USER || body.password !== GRIMMORY_PASS) {
      return reply.code(401).send({ message: 'Invalid credentials' });
    }
    return {
      accessToken: GRIMMORY_TOKEN,
      refreshToken: 'mock-grimmory-refresh',
      expires: 3600,
      isDefaultPassword: false
    };
  });

  app.get('/grimmory/api/v1/version', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { current: '3.6.0', latest: '3.6.0' };
  });

  app.get('/grimmory/api/v1/libraries', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      {
        id: 1,
        name: 'Ebooks',
        icon: 'book',
        paths: [{ id: 1, path: '/books/ebooks' }],
        allowedFormats: ['EPUB', 'PDF', 'AUDIOBOOK']
      },
      {
        id: 2,
        name: 'Comics',
        icon: 'book',
        paths: [{ id: 2, path: '/books/comics' }],
        allowedFormats: ['CBX']
      }
    ];
  });

  app.get('/grimmory/api/v1/libraries/:id/format-counts', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const { id } = request.params as { id: string };
    if (id === '1') return { EPUB: 6, PDF: 1, AUDIOBOOK: 4 };
    if (id === '2') return { CBX: 3 };
    return reply.code(404).send({ message: 'Library not found' });
  });

  app.get('/grimmory/api/v1/books/page', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const query = request.query as { page?: string; size?: string };
    const rawSize = Number(query.size ?? 20);
    const size = Number.isFinite(rawSize) && rawSize > 0 ? Math.floor(rawSize) : 20;
    const rawPage = Number(query.page ?? 0);
    const page = Number.isFinite(rawPage) && rawPage >= 0 ? Math.floor(rawPage) : 0;
    const content = grimmoryBooks
      .slice(page * size, page * size + size)
      .map(({ metadata, ...book }) => ({
        ...book,
        metadata: { ...metadata, description: undefined }
      }));
    return {
      content,
      page: {
        number: page,
        size,
        totalElements: grimmoryBooks.length,
        totalPages: Math.ceil(grimmoryBooks.length / size)
      },
      links: []
    };
  });

  app.get('/grimmory/api/v1/books/:id', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    const book = grimmoryBooks.find((entry) => entry.id === id);
    if (!book) return reply.code(404).send({ message: 'Book not found' });
    return book;
  });

  app.get('/grimmory/api/v1/media/book/:id/:kind', async (request, reply) => {
    const token = (request.query as { token?: string } | undefined)?.token;
    if (!hasGrimmoryToken(request.headers) && token !== GRIMMORY_TOKEN) {
      return reply.code(401).send({ message: 'Unauthorized' });
    }
    const { id, kind } = request.params as { id: string; kind: string };
    const book = grimmoryBooks.find((entry) => String(entry.id) === id);
    if (!book) return reply.code(404).send({ message: 'Book not found' });
    const audiobook = book.primaryFile.bookType === 'AUDIOBOOK';
    const validKinds = audiobook
      ? new Set(['audiobook-cover', 'audiobook-thumbnail'])
      : new Set(['cover', 'thumbnail']);
    if (!validKinds.has(kind)) return reply.code(404).send({ message: 'Cover not found' });
    return reply.header('content-type', 'image/png').send(grimmoryCoverImage(book.id));
  });

  app.get('/grimmory/api/v1/app/books/continue-reading', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      {
        id: 101,
        title: 'The Name of the Wind',
        authors: ['Patrick Rothfuss'],
        readProgress: 0.42,
        readStatus: 'READING',
        primaryFileType: 'EPUB',
        lastReadTime: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
      }
    ];
  });

  app.get('/grimmory/api/v1/app/books/continue-listening', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      {
        id: 102,
        title: 'The Way of Kings',
        authors: ['Brandon Sanderson'],
        readProgress: 0.64,
        primaryFileType: 'AUDIOBOOK',
        lastReadTime: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()
      }
    ];
  });

  app.get('/grimmory/api/v1/app/books/recently-added', async (request, reply) => {
    if (!hasGrimmoryToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      {
        id: 103,
        title: 'Project Hail Mary',
        authors: ['Andy Weir'],
        addedOn: isoDaysFromNow(-1),
        primaryFileType: 'EPUB'
      },
      {
        id: 104,
        title: 'The Sandman',
        authors: ['Neil Gaiman'],
        addedOn: isoDaysFromNow(-2),
        primaryFileType: 'CBX'
      }
    ];
  });

  // ---- Jellyfin ----
  app.get('/jellyfin/System/Info', async (request, reply) => {
    if (!hasJellyfinToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { ServerName: 'Demo Jellyfin', Version: '10.10.7', OperatingSystem: 'Linux' };
  });

  app.get('/jellyfin/Items/Counts', async (request, reply) => {
    if (!hasJellyfinToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { MovieCount: 24, SeriesCount: 8, EpisodeCount: 312, SongCount: 0 };
  });

  app.get('/jellyfin/Sessions', async (request, reply) => {
    if (!hasJellyfinToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      {
        Id: 'session-1',
        UserName: 'demo',
        Client: 'Jellyfin Web',
        DeviceName: 'Safari',
        IsActive: true,
        NowPlayingItem: { Name: 'Dune: Part Two', Type: 'Movie' },
        PlayState: { IsPaused: false }
      },
      {
        Id: 'session-2',
        UserName: 'demo',
        Client: 'Jellyfin iOS',
        DeviceName: 'iPhone',
        IsActive: true,
        NowPlayingItem: { Name: 'Severance', Type: 'Episode' },
        PlayState: { IsPaused: true }
      },
      {
        Id: 'session-3',
        UserName: 'demo',
        Client: 'Jellyfin Web',
        DeviceName: 'iPad',
        IsActive: true,
        NowViewingItem: { Name: 'Severance', Type: 'Episode' },
        PlayState: { IsPaused: false }
      }
    ];
  });

  app.get('/jellyfin/Users', async (request, reply) => {
    if (!hasJellyfinToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [{ Id: 'demo-user', Name: 'demo' }];
  });

  app.get('/jellyfin/Items', async (request, reply) => {
    if (!hasJellyfinToken(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const query = request.query as {
      startIndex?: string;
      limit?: string;
      includeItemTypes?: string;
      isPlayed?: string;
    };
    const types = (query.includeItemTypes ?? '')
      .split(',')
      .map((type) => type.trim().toLowerCase())
      .filter(Boolean);
    let items = state.jellyfinPlayed.filter(
      (item) => types.length === 0 || types.includes(item.Type.toLowerCase())
    );
    if (query.isPlayed === 'true') items = items.filter((item) => item.UserData?.Played !== false);
    const start = Math.max(0, Number(query.startIndex ?? 0) || 0);
    const limit = Math.max(1, Number(query.limit ?? 200) || 200);
    return {
      Items: items.slice(start, start + limit),
      TotalRecordCount: items.length,
      StartIndex: start
    };
  });

  // ---- Seerr ----
  app.get('/seerr/api/v1/status', async (_request, reply) => {
    return { version: '3.5.0', commitTag: 'mock', updateAvailable: false };
  });

  app.get('/seerr/api/v1/request/count', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const statuses = Object.values(state.seerrStatuses);
    return {
      total: 6,
      movie: 4,
      tv: 2,
      pending: statuses.filter((status) => status === 1).length,
      approved: statuses.filter((status) => status === 2).length,
      declined: statuses.filter((status) => status === 3).length,
      processing: 1,
      available: 2,
      completed: 0
    };
  });

  app.get('/seerr/api/v1/request', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      pageInfo: { pages: 1, pageSize: 8, results: 3 },
      results: [
        {
          id: 101,
          type: 'movie',
          status: state.seerrStatuses[101],
          createdAt: new Date().toISOString(),
          media: { title: 'Sinners', mediaType: 'movie', status: 3 },
          requestedBy: { displayName: 'Demo Owner' }
        },
        {
          id: 102,
          type: 'tv',
          status: state.seerrStatuses[102],
          createdAt: new Date().toISOString(),
          media: { title: 'Severance', mediaType: 'tv', status: 4 },
          requestedBy: { displayName: 'Demo Member' }
        },
        {
          id: 103,
          type: 'movie',
          status: state.seerrStatuses[103],
          createdAt: new Date().toISOString(),
          media: { title: 'Dune: Part Two', mediaType: 'movie', status: 5 },
          requestedBy: { displayName: 'Demo Owner' }
        }
      ]
    };
  });

  app.post('/seerr/api/v1/request/:requestId/:action', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const { requestId, action } = request.params as { requestId: string; action: string };
    if (action !== 'approve' && action !== 'decline') return reply.code(400).send({ message: 'Invalid action' });
    const id = Number(requestId);
    if (!(id in state.seerrStatuses)) return reply.code(404).send({ message: 'Request not found' });
    state.seerrStatuses[id] = action === 'approve' ? 2 : 3;
    return { id, status: state.seerrStatuses[id] };
  });

  // ---- Bazarr ----
  app.get('/bazarr/api/system/status', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { data: { bazarr_version: '1.5.1', package_version: '1.5.1', sonarr_version: '4.0.12.2822', radarr_version: '5.14.0.9383' } };
  });

  app.get('/bazarr/api/system/health', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { data: [{ object: '/mnt/media/movies', issue: 'Folder is not accessible' }] };
  });

  app.get('/bazarr/api/providers', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      data: [
        { name: 'OpenSubtitles', status: 'Good', retry: '-' },
        { name: 'Subscene', status: 'Throttled', retry: '15m' }
      ]
    };
  });

  app.get('/bazarr/api/movies/wanted', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      total: 3,
      data: [
        { title: 'Sinners', missing_subtitles: [{ name: 'English' }, { name: 'German' }] },
        { title: 'Dune: Part Two', missing_subtitles: [{ name: 'English' }] }
      ]
    };
  });

  app.get('/bazarr/api/episodes/wanted', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      total: 7,
      data: [
        { seriesTitle: 'Severance', episode_number: '2x05', episodeTitle: 'Trojan Horse', missing_subtitles: [{ name: 'English' }] },
        { seriesTitle: 'Severance', episode_number: '2x06', episodeTitle: 'Attila', missing_subtitles: [{ name: 'German' }] }
      ]
    };
  });

  // ---- Prowlarr ----
  app.get('/prowlarr/api/v1/system/status', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return { appName: 'Prowlarr', version: '1.28.0.4824' };
  });

  app.get('/prowlarr/api/v1/indexer', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      { id: 1, name: 'NZBgeek', enable: true, protocol: 'usenet', implementationName: 'Newznab' },
      { id: 2, name: '1337x', enable: true, protocol: 'torrent', implementationName: 'Cardigann' },
      { id: 3, name: 'TorrentLeech', enable: false, protocol: 'torrent', implementationName: 'Cardigann' }
    ];
  });

  app.get('/prowlarr/api/v1/health', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      { source: 'NZBgeek', type: 'warning', message: 'Indexer response is slow' },
      { source: 'TorrentLeech', type: 'error', message: 'Indexer authentication failed' }
    ];
  });

  app.get('/prowlarr/api/v1/indexerstats', async (request, reply) => {
    if (!hasApiKey(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return {
      indexers: [
        { indexerId: 1, numberOfQueries: 840, numberOfGrabs: 24 },
        { indexerId: 2, numberOfQueries: 430, numberOfGrabs: 12 },
        { indexerId: 3, numberOfQueries: 0, numberOfGrabs: 0 }
      ]
    };
  });

  // ---- Sonarr / Radarr ----
  app.get('/:app/api/v3/system/status', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const appName = (request.params as { app: string }).app;
    return {
      appName: appName === 'sonarr' ? 'Sonarr' : 'Radarr',
      version: appName === 'sonarr' ? '4.0.12.2822' : '5.14.0.9383',
      osName: 'linux'
    };
  });

  app.get('/:app/api/v3/health', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const appName = (request.params as { app: string }).app;
    return appName === 'sonarr'
      ? [
          {
            source: 'IndexerCheck',
            type: 'warning',
            message: 'Indexers are unavailable due to failures',
            wikiUrl: 'https://wiki.servarr.com/sonarr/system'
          }
        ]
      : [];
  });

  app.get('/:app/api/v3/queue', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const appName = (request.params as { app: string }).app;
    const records =
      appName === 'sonarr'
        ? [
            {
              id: 101,
              seriesId: 1,
              episodeId: 201,
              title: 'Severance.S02E01.1080p.WEB-DL',
              status: 'downloading',
              size: 4_500_000_000,
              sizeleft: 2_610_000_000,
              timeleft: '00:03:20',
              downloadClient: 'qBittorrent',
              indexer: 'Mock Indexer',
              protocol: 'torrent',
              series: { title: 'Severance' },
              episode: {
                title: 'Hello, Ms. Cobel',
                seasonNumber: 2,
                episodeNumber: 1
              }
            }
          ]
        : [
            {
              id: 201,
              movieId: 2,
              title: 'Sinners.2025.1080p.WEB-DL',
              status: 'queued',
              size: 4_299_161_600,
              sizeleft: 4_299_161_600,
              timeleft: '00:04:12',
              downloadClient: 'SABnzbd',
              indexer: 'Mock NZB',
              protocol: 'usenet',
              movie: { title: 'Sinners', year: 2025 }
            }
          ];
    return {
      page: 1,
      pageSize: 8,
      totalRecords: records.length,
      records
    };
  });

  app.get('/:app/api/v3/series', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return state.series;
  });

  app.get('/:app/api/v3/movie', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return state.movies;
  });

  app.get('/:app/api/v3/series/lookup', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const term = String((request.query as Record<string, unknown>).term ?? '').toLowerCase();
    const candidates = [
      state.series[0],
      { ...state.series[0], id: 0, title: 'Severance: The Studio', tvdbId: 999001, titleSlug: 'severance-the-studio' }
    ].filter((candidate) => !term || String(candidate?.title).toLowerCase().includes(term));
    if (candidates.length === 0) {
      candidates.push({ ...state.series[0], id: 0, title: `New Series ${term}`, tvdbId: 999002, titleSlug: 'new-series' });
    }
    return candidates;
  });

  app.get('/:app/api/v3/movie/lookup', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const term = String((request.query as Record<string, unknown>).term ?? '').toLowerCase();
    const candidates = [
      state.movies[0],
      { ...state.movies[1], id: 0, title: 'Sinners: Extended', tmdbId: 999003 }
    ].filter((candidate) => !term || String(candidate?.title).toLowerCase().includes(term));
    if (candidates.length === 0) {
      candidates.push({ ...state.movies[1], id: 0, title: `New Movie ${term}`, tmdbId: 999004 });
    }
    return candidates;
  });

  app.get('/:app/api/v3/calendar', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const appName = (request.params as { app: string }).app;
    const query = request.query as { start?: string; end?: string };
    const from = query.start ? new Date(query.start).getTime() : Date.now() - 30 * DAY;
    const to = query.end ? new Date(query.end).getTime() : Date.now() + 30 * DAY;
    if (appName === 'sonarr') {
      const episodes = [
        {
          id: 101,
          seriesId: 1,
          seasonNumber: 2,
          episodeNumber: 1,
          title: 'Hello, Ms. Cobel',
          airDate: dateDaysFromNow(2),
          airDateUtc: isoDaysFromNow(2),
          hasFile: false,
          monitored: true,
          series: state.series[0]
        },
        {
          id: 102,
          seriesId: 1,
          seasonNumber: 1,
          episodeNumber: 9,
          title: 'The We We Are',
          airDate: dateDaysFromNow(-3),
          airDateUtc: isoDaysFromNow(-3),
          hasFile: true,
          monitored: true,
          series: state.series[0]
        }
      ];
      return episodes.filter((episode) => {
        const timestamp = new Date(episode.airDateUtc).getTime();
        return timestamp >= from && timestamp <= to;
      });
    }
    return state.movies.filter((movie) => {
      const dates = [movie.digitalRelease, movie.physicalRelease, movie.inCinemas].filter(
        (value): value is string => typeof value === 'string' && value.length > 0
      );
      return dates.some((value) => {
        const timestamp = new Date(`${value.slice(0, 10)}T12:00:00Z`).getTime();
        return timestamp >= from && timestamp <= to;
      });
    });
  });

  app.get('/:app/api/v3/rootfolder', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const appName = (request.params as { app: string }).app;
    return [
      {
        id: 1,
        path: appName === 'sonarr' ? '/mnt/media/tv' : '/mnt/media/movies',
        freeSpace: 1_500_000_000_000
      }
    ];
  });

  app.get('/:app/api/v3/qualityprofile', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      { id: 1, name: 'HD-1080p' },
      { id: 2, name: 'Ultra-HD' }
    ];
  });

  app.get('/:app/api/v3/languageprofile', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [{ id: 1, name: 'English' }];
  });

  app.get('/:app/api/v3/series/:id', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    const series = state.series.find((item) => item.id === id);
    return series ?? reply.code(404).send({ message: 'Not found' });
  });

  app.put('/:app/api/v3/series/:id', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    const index = state.series.findIndex((item) => item.id === id);
    if (index < 0) return reply.code(404).send({ message: 'Not found' });
    state.series[index] = { ...state.series[index], ...(request.body as Record<string, unknown>) };
    return state.series[index];
  });

  app.get('/:app/api/v3/movie/:id', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    const movie = state.movies.find((item) => item.id === id);
    return movie ?? reply.code(404).send({ message: 'Not found' });
  });

  app.put('/:app/api/v3/movie/:id', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    const index = state.movies.findIndex((item) => item.id === id);
    if (index < 0) return reply.code(404).send({ message: 'Not found' });
    state.movies[index] = { ...state.movies[index], ...(request.body as Record<string, unknown>) };
    return state.movies[index];
  });

  app.delete('/:app/api/v3/series/:id', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    state.series = state.series.filter((item) => item.id !== id);
    return reply.code(200).send({});
  });

  app.delete('/:app/api/v3/movie/:id', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const id = Number((request.params as { id: string }).id);
    state.movies = state.movies.filter((item) => item.id !== id);
    return reply.code(200).send({});
  });

  app.post('/:app/api/v3/series', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const body = request.body as Record<string, unknown>;
    const created = { ...body, id: 100 + state.addedSeries.length };
    state.addedSeries.push(created);
    state.series.push(created);
    return created;
  });

  app.post('/:app/api/v3/movie', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const body = request.body as Record<string, unknown>;
    const created = { ...body, id: 200 + state.addedMovies.length, hasFile: false };
    state.addedMovies.push(created);
    state.movies.push(created);
    return created;
  });

  app.get('/:app/api/v3/release', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    return [
      {
        guid: 'release-1',
        indexerId: 1,
        indexer: 'Mock Indexer',
        title: 'Severance.S02E01.1080p.WEB-DL',
        size: 4_500_000_000,
        quality: { quality: { name: 'WEBDL-1080p' } },
        protocol: 'torrent',
        age: 2,
        seeders: 42,
        leechers: 3,
        rejected: false,
        rejections: []
      },
      {
        guid: 'release-2',
        indexerId: 2,
        indexer: 'Mock NZB',
        title: 'Severance.S02E01.2160p.WEB-DL',
        size: 12_000_000_000,
        quality: { quality: { name: 'WEBDL-2160p' } },
        protocol: 'usenet',
        age: 1,
        rejected: true,
        rejections: ['Quality profile rejected']
      }
    ];
  });

  app.post('/:app/api/v3/release', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    state.grabs.push(request.body as Record<string, unknown>);
    return { guid: (request.body as { guid?: string }).guid ?? 'unknown' };
  });

  app.post('/:app/api/v3/command', async (request, reply) => {
    if (!checkArrAuth(request.headers)) return reply.code(401).send({ message: 'Unauthorized' });
    const command = { id: state.commands.length + 1, ...(request.body as Record<string, unknown>) };
    state.commands.push(command);
    return command;
  });

  // ---- qBittorrent ----
  app.post('/qbit/api/v2/auth/login', async (request, reply) => {
    const form = new URLSearchParams(String(request.body ?? ''));
    if (form.get('username') !== QBIT_USER || form.get('password') !== QBIT_PASS) {
      return reply.code(200).send('Fails.');
    }
    return reply
      .header('set-cookie', 'SID=mock-session; HttpOnly; Path=/')
      .code(200)
      .send('Ok.');
  });

  app.get('/qbit/api/v2/app/version', async (request, reply) => {
    if (!checkQbitAuth(request.headers)) return reply.code(403).send('Forbidden');
    return reply.header('content-type', 'text/plain').send('v5.0.3');
  });

  app.get('/qbit/api/v2/transfer/info', async (request, reply) => {
    if (!checkQbitAuth(request.headers)) return reply.code(403).send('Forbidden');
    return {
      dl_info_speed: state.torrents.reduce((sum, torrent) => sum + torrent.dlspeed, 0),
      up_info_speed: state.torrents.reduce((sum, torrent) => sum + torrent.upspeed, 0),
      dl_info_data: 100_000_000_000,
      up_info_data: 50_000_000_000,
      connection_status: 'connected'
    };
  });

  app.get('/qbit/api/v2/torrents/info', async (request, reply) => {
    if (!checkQbitAuth(request.headers)) return reply.code(403).send('Forbidden');
    return state.torrents;
  });

  async function torrentAction(
    request: FastifyRequest,
    action: 'pause' | 'resume' | 'delete' | 'recheck' | 'reannounce'
  ) {
    const form = new URLSearchParams(String(request.body ?? ''));
    const hashes = form.get('hashes') ?? '';
    const targets =
      hashes === 'all' ? state.torrents : state.torrents.filter((torrent) => hashes.split('|').includes(torrent.hash));
    if (action === 'pause') {
      for (const torrent of targets) torrent.state = torrent.progress >= 1 ? 'pausedUP' : 'pausedDL';
    } else if (action === 'resume') {
      for (const torrent of targets) torrent.state = torrent.progress >= 1 ? 'uploading' : 'downloading';
    } else if (action === 'recheck') {
      for (const torrent of targets) torrent.state = 'checkingDL';
    } else if (action === 'delete') {
      state.torrents = state.torrents.filter((torrent) => !targets.includes(torrent));
    }
    return { ok: true };
  }

  for (const action of ['pause', 'resume', 'delete', 'recheck', 'reannounce'] as const) {
    app.post(`/qbit/api/v2/torrents/${action}`, async (request, reply) => {
      if (!checkQbitAuth(request.headers)) return reply.code(403).send('Forbidden');
      await torrentAction(request, action);
      return reply.header('content-type', 'text/plain').send('');
    });
  }

  // ---- SABnzbd ----
  app.get('/sab/api', async (request, reply) => {
    const query = request.query as Record<string, string>;
    if (query.apikey !== API_KEY) return { status: false, error: 'API Key Incorrect' };
    if (query.mode === 'version') return { version: '4.5.1' };
    if (query.mode === 'queue') {
      if (query.name === 'delete') {
        state.sabSlots = state.sabSlots.filter((slot) => slot.nzo_id !== query.value);
        return { status: true };
      }
      return {
        status: true,
        queue: {
          speed: '1.4 MB/s',
          kbpersec: '1400',
          mbleft: String(state.sabSlots.reduce((sum, slot) => sum + slot.mbleft, 0)),
          mb: String(state.sabSlots.reduce((sum, slot) => sum + slot.mb, 0)),
          noofslots: state.sabSlots.length,
          timeleft: '0:04:12',
          diskspace1: '820.50',
          diskspace2: '820.50',
          pause_int: state.sabPaused ? '30' : '0',
          slots: state.sabSlots.map((slot) => ({ ...slot, status: state.sabPaused ? 'Paused' : slot.status }))
        }
      };
    }
    if (query.mode === 'pause') {
      state.sabPaused = true;
      return { status: true };
    }
    if (query.mode === 'resume') {
      state.sabPaused = false;
      return { status: true };
    }
    if (query.mode === 'history') {
      return {
        status: true,
        history: {
          slots: [
            { nzo_id: 'history-1', name: 'Severance.S02E02.1080p.WEB-DL', status: 'Completed', completed: 1700000000 }
          ]
        }
      };
    }
    return { status: false, error: 'Unknown mode' };
  });

  // Tiny image for the authenticated image proxy.
  app.get('/:app/MediaCover/:id/:file', async (request, reply) => {
    return reply.header('content-type', 'image/png').send(TINY_PNG);
  });

  await app.listen({ port, host: '127.0.0.1' });
  const address = app.server.address();
  if (!address || typeof address === 'string') throw new Error('Mock upstream did not start');
  return {
    url: `http://127.0.0.1:${address.port}`,
    app,
    state,
    close: () => app.close()
  };
}
