import { AuthService } from './auth';
import { loadConfig } from './config';
import { Db } from './db';
import { Store } from './store';

const config = loadConfig();
const db = new Db(config.databasePath);

try {
  const store = new Store(db, config.masterKey);
  const auth = new AuthService(store, config);
  const rotate = process.argv.includes('--rotate');

  if (store.countUsers() > 0) {
    console.error('Hubblarr is already set up; there is no first-run token to print.');
    process.exitCode = 1;
  } else if (rotate && config.setupToken) {
    console.error('A fixed HUBBLARR_SETUP_TOKEN is configured; change that value instead of rotating.');
    process.exitCode = 1;
  } else {
    const token = rotate ? auth.rotateSetupToken() : auth.ensureSetupToken();
    if (!token) {
      console.error('Could not read or generate a setup token.');
      process.exitCode = 1;
    } else {
      console.log(token);
    }
  }
} finally {
  db.close();
}
