import { Db } from './db';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const db = new Db(config.databasePath);
const { app, context } = await buildApp(config, db);

const setupToken = context.auth.rotateSetupToken();
if (setupToken) {
  app.log.warn('---------------------------------------------------------------');
  app.log.warn('Hubblarr first-run setup token (valid for 24 hours):');
  app.log.warn(setupToken);
  app.log.warn('Open the app and enter this token to create the owner account.');
  app.log.warn('Set HUBBLARR_SETUP_TOKEN in the stack environment to choose this token instead of reading it from logs.');
  app.log.warn('To issue a new token later, run "npm run setup-token" in the container.');
  app.log.warn('---------------------------------------------------------------');
} else if (context.store.countUsers() === 0 && config.setupToken) {
  app.log.warn('Hubblarr first-run setup is pending; use the fixed HUBBLARR_SETUP_TOKEN from the environment.');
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
