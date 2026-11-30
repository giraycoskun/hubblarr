import type { Config } from './config';
import type { AuthService } from './auth';
import type { Store } from './store';
import type { PushService } from './push';

export interface AppContext {
  config: Config;
  store: Store;
  auth: AuthService;
  push: PushService;
}
