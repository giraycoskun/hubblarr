import { arrAdapter } from '../adapters/arr';
import { QbittorrentAdapter } from '../adapters/qbittorrent';
import { SabnzbdAdapter } from '../adapters/sabnzbd';
import type { ServiceAdapter } from '../adapters/types';
import type { ServiceRecord, Store } from '../store';

export function createServiceAdapter(store: Store, service: ServiceRecord): ServiceAdapter {
  const secrets = store.getServiceSecrets(service.id);
  switch (service.type) {
    case 'sonarr':
    case 'radarr':
      return arrAdapter(service, secrets);
    case 'qbittorrent':
      return new QbittorrentAdapter(service, secrets);
    case 'sabnzbd':
      return new SabnzbdAdapter(service, secrets);
    default:
      throw new Error(`Unsupported service type: ${service.type}`);
  }
}
