import { Db } from './db';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const db = new Db(config.databasePath);
const { app, context } = await buildApp(config, db);

const setupToken = context.auth.ensureSetupToken();
if (setupToken) {
  app.log.warn('---------------------------------------------------------------');
  app.log.warn('Hubblarr first-run setup token:');
  app.log.warn(setupToken);
  app.log.warn('Enter it in the setup screen to create the owner account.');
  if (config.setupToken) {
    app.log.warn('Source: HUBBLARR_SETUP_TOKEN environment variable. It stays valid until setup completes.');
  } else {
    app.log.warn('This generated token survives restarts and expires 24 hours after creation.');
    app.log.warn('To print the same token again, run "npm run setup-token" in the container.');
  }
  app.log.warn('---------------------------------------------------------------');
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
