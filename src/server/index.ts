import { Db } from './db';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const db = new Db(config.databasePath);
const { app, context } = await buildApp(config, db);

if (config.adminToken) {
  app.log.info('Admin console available at /admin');
} else {
  app.log.warn('Admin console disabled: set HUBBLARR_ADMIN_TOKEN to enable /admin');
}

const shutdown = async (signal: string) => {
  app.log.info(`Received ${signal}, shutting down`);
  try {
    await app.close();
    db.close();
    process.exit(0);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  db.close();
  process.exit(1);
}
