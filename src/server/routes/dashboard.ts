import type { FastifyInstance } from 'fastify';
import type {
  CalendarEntry,
  DashboardData,
  DashboardService,
  DownloadSummary,
  LibraryItem,
  OverviewStat
} from '../../shared/types';
import type { AppContext } from '../context';
import { cache, serviceCacheKey } from '../cache';
import { adapterFor, healthFor, requireAuth } from '../http';
import type { ServiceRecord } from '../store';

const HEALTH_TTL_MS = 20_000;

async function cachedHealth(context: AppContext, service: ServiceRecord) {
  const key = serviceCacheKey(service.id, 'health');
  const cached = cache.get<Awaited<ReturnType<typeof healthFor>>>(key);
  if (cached) return cached;
  const health = await healthFor(context, service);
  if (health.status === 'ok') cache.set(key, health, HEALTH_TTL_MS);
  return health;
}

export function registerDashboardRoutes(app: FastifyInstance, context: AppContext): void {
  app.get('/api/dashboard', { preHandler: [requireAuth(context)] }, async (request) => {
    const services = context.store.listServicesForUser(request.user!).filter((service) => service.enabled);
    const settled = await Promise.allSettled(
      services.map(async (service): Promise<{ card: DashboardService; library?: LibraryItem[]; download?: DownloadSummary }> => {
        const adapter = adapterFor(context, service);
        const [health, payload] = await Promise.all([
          cachedHealth(context, service),
          (async (): Promise<{ stats: OverviewStat[]; library?: LibraryItem[]; download?: DownloadSummary }> => {
            if (service.type === 'qbittorrent' || service.type === 'sabnzbd') {
              if (!adapter.downloadSummary) return { stats: [] };
              const summary = await adapter.downloadSummary();
              return { stats: summary.stats, download: summary };
            }
            const library =
              service.type === 'sonarr' || service.type === 'radarr'
                ? adapter.library
                  ? await adapter.library()
                  : undefined
                : undefined;
            const stats = await adapter.overview();
            return { stats, library };
          })()
        ]);
        return {
          card: {
            service: {
              ...service,
              ...(request.user!.role === 'owner' ? {} : { baseUrl: '', username: undefined })
            },
            health,
            stats: payload.stats
          },
          library: payload.library,
          download: payload.download
        };
      })
    );

    const cards: DashboardService[] = [];
    let libraryTotal = 0;
    let libraryHave = 0;
    let libraryMissing = 0;
    const movies = { total: 0, have: 0, missing: 0 };
    const episodes = { total: 0, have: 0, missing: 0 };
    const downloads: DownloadSummary[] = [];

    settled.forEach((result, index) => {
      const service = services[index]!;
      if (result.status === 'fulfilled') {
        cards.push(result.value.card);
        if (result.value.library) {
          for (const item of result.value.library) {
            const health = item.trackedStats ?? item.stats;
            libraryTotal += health.total ?? 0;
            libraryHave += health.have ?? 0;
            libraryMissing += health.missing ?? 0;
            const bucket = item.kind === 'movie' ? movies : episodes;
            bucket.total += health.total ?? 0;
            bucket.have += health.have ?? 0;
            bucket.missing += health.missing ?? 0;
          }
        }
        if (result.value.download) downloads.push(result.value.download);
      } else {
        cards.push({
          service: { ...service },
          health: {
            status: 'error',
            message: result.reason instanceof Error ? result.reason.message : 'Could not load service',
            checkedAt: new Date().toISOString()
          },
          stats: [],
          error: result.reason instanceof Error ? result.reason.message : 'Could not load service'
        });
      }
    });

    const upcoming = await upcomingEntries(context, services);
    const data: DashboardData = {
      services: cards,
      library: { total: libraryTotal, have: libraryHave, missing: libraryMissing, movies, episodes },
      downloads,
      upcoming,
      generatedAt: new Date().toISOString()
    };
    return data;
  });
}

async function upcomingEntries(context: AppContext, services: ServiceRecord[]): Promise<CalendarEntry[]> {
  const arr = services.filter((service) => service.type === 'sonarr' || service.type === 'radarr');
  const from = new Date();
  const to = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  const settled = await Promise.allSettled(
    arr.map(async (service) => {
      const adapter = adapterFor(context, service);
      if (!adapter.calendar) return [];
      return adapter.calendar(from.toISOString(), to.toISOString());
    })
  );
  const entries: CalendarEntry[] = [];
  for (const result of settled) {
    if (result.status === 'fulfilled') entries.push(...result.value);
  }
  return entries
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .slice(0, 8);
}
