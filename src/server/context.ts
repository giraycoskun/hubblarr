import type { Config } from './config';
import type { AdminService } from './admin';
import type { AuthService } from './auth';
import type { Store } from './store';
import type { PushService } from './push';
import type { ServiceMonitor } from './monitor';

export interface AppContext {
  config: Config;
  store: Store;
  auth: AuthService;
  admin: AdminService;
  push: PushService;
  monitor: ServiceMonitor;
}
