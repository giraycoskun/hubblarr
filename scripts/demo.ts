import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const dataDir = resolve(process.env.HUBBLARR_DATA_DIR ?? './data/demo');
if (process.env.HUBBLARR_DEMO_KEEP !== '1') rmSync(dataDir, { recursive: true, force: true });
process.env.HUBBLARR_DATA_DIR = dataDir;
process.env.HUBBLARR_SERVE_STATIC = 'true';
process.env.HUBBLARR_SECURE_COOKIES = process.env.HUBBLARR_SECURE_COOKIES ?? 'false';
process.env.NODE_ENV = process.env.NODE_ENV ?? 'production';

const { startMockUpstream, BESZEL_EMAIL, BESZEL_PASSWORD } = await import('../src/server/testing/mock-upstream');
const { loadConfig } = await import('../src/server/config');
const { Db } = await import('../src/server/db');
const { buildApp } = await import('../src/server/app');
const { hashPassword } = await import('../src/server/crypto');

const mock = await startMockUpstream(0);
const config = loadConfig();
config.serveStatic = true;
config.staticDir = resolve('dist/web');
config.secureCookies = false;
config.isProduction = true;
const db = new Db(config.databasePath);
const { app, context } = await buildApp(config, db);

if (context.store.countUsers() === 0) {
  context.store.createUser({
    username: 'demo',
    displayName: 'Demo Owner',
    passwordHash: await hashPassword('hubblarr-demo'),
    role: 'owner'
  });
}

if (context.store.listServices().length === 0) {
  context.store.createService({
    name: 'Sonarr',
    type: 'sonarr',
    baseUrl: `${mock.url}/sonarr`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Radarr',
    type: 'radarr',
    baseUrl: `${mock.url}/radarr`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'qBittorrent',
    type: 'qbittorrent',
    baseUrl: `${mock.url}/qbit`,
    username: 'admin',
    password: 'adminadmin'
  });
  context.store.createService({
    name: 'SABnzbd',
    type: 'sabnzbd',
    baseUrl: `${mock.url}/sab`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Seerr',
    type: 'seerr',
    baseUrl: `${mock.url}/seerr`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Bazarr',
    type: 'bazarr',
    baseUrl: `${mock.url}/bazarr`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Prowlarr',
    type: 'prowlarr',
    baseUrl: `${mock.url}/prowlarr`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Jellyfin',
    type: 'jellyfin',
    baseUrl: `${mock.url}/jellyfin`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Audiobookshelf',
    type: 'audiobookshelf',
    baseUrl: `${mock.url}/audiobookshelf`,
    apiKey: 'test-api-key'
  });
  context.store.createService({
    name: 'Grimmory',
    type: 'grimmory',
    baseUrl: `${mock.url}/grimmory`,
    username: 'admin',
    password: 'adminadmin'
  });
  context.store.createService({
    name: 'Beszel',
    type: 'beszel',
    baseUrl: `${mock.url}/beszel`,
    username: BESZEL_EMAIL,
    password: BESZEL_PASSWORD
  });
  context.store.createService({
    name: 'Uptime Kuma',
    type: 'uptime-kuma',
    baseUrl: `${mock.url}/uptime-kuma`
  });
}

const shutdown = async () => {
  context.monitor.stop();
  await app.close();
  await mock.close();
  db.close();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());

await app.listen({ host: config.host, port: config.port });
context.monitor.start(config.monitorIntervalSeconds * 1000);
app.log.info(`Hubblarr demo ready at http://localhost:${config.port}`);
app.log.info('Demo login: demo / hubblarr-demo (mock upstream, not real media services)');
app.log.info(`Mock upstream: ${mock.url}`);
