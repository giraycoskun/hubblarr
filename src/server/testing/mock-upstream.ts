import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';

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

export interface MockState {
  series: Record<string, unknown>[];
  movies: Record<string, unknown>[];
  torrents: MockTorrent[];
  sabSlots: MockSabSlot[];
  sabPaused: boolean;
  commands: Record<string, unknown>[];
  grabs: Record<string, unknown>[];
  addedSeries: Record<string, unknown>[];
  addedMovies: Record<string, unknown>[];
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
const DAY = 24 * 60 * 60 * 1000;

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

function dateDaysFromNow(days: number): string {
  return isoDaysFromNow(days).slice(0, 10);
}

const poster = 'https://image.tmdb.org/t/p/w500/8Y43POKjjKDGI9MH89NW0NAzzp8.jpg';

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
    addedSeries: [],
    addedMovies: []
  };

  function checkArrAuth(headers: Record<string, unknown>): boolean {
    return headers['x-api-key'] === API_KEY;
  }

  function checkQbitAuth(headers: Record<string, unknown>): boolean {
    return typeof headers.cookie === 'string' && headers.cookie.includes('SID=mock-session');
  }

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
    return state.movies
      .filter((movie) => {
        const value = movie.digitalRelease;
        if (!value) return false;
        const timestamp = new Date(`${String(value)}T12:00:00Z`).getTime();
        return timestamp >= from && timestamp <= to;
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
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    return reply.header('content-type', 'image/png').send(png);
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
