import { AuthService } from './auth';
import { loadConfig } from './config';
import { Db } from './db';
import { Store } from './store';

const config = loadConfig();
const db = new Db(config.databasePath);

try {
  const store = new Store(db, config.masterKey);
  const auth = new AuthService(store, config);

  if (store.countUsers() > 0) {
    console.error('Hubblarr is already set up; there is no first-run token to rotate.');
    process.exitCode = 1;
  } else if (config.setupToken) {
    console.error('A fixed HUBBLARR_SETUP_TOKEN is configured; use that value instead.');
    process.exitCode = 1;
  } else {
    const token = auth.rotateSetupToken();
    if (!token) {
      console.error('Could not generate a setup token.');
      process.exitCode = 1;
    } else {
      console.log(token);
    }
  }
} finally {
  db.close();
}
