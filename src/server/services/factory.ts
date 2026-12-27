import { arrAdapter } from '../adapters/arr';
import { AudiobookshelfAdapter } from '../adapters/audiobookshelf';
import { BazarrAdapter } from '../adapters/bazarr';
import { BeszelAdapter } from '../adapters/beszel';
import { GrimmoryAdapter } from '../adapters/grimmory';
import { JellyfinAdapter } from '../adapters/jellyfin';
import { ProwlarrAdapter } from '../adapters/prowlarr';
import { QbittorrentAdapter } from '../adapters/qbittorrent';
import { SeerrAdapter } from '../adapters/seerr';
import { SabnzbdAdapter } from '../adapters/sabnzbd';
import { UptimeKumaAdapter } from '../adapters/uptime-kuma';
import type { AdapterOptions, ServiceAdapter } from '../adapters/types';
import type { ServiceRecord, ServiceSecrets, Store } from '../store';

function beszelSessionPersistence(
  store: Store,
  service: ServiceRecord,
  secrets: ServiceSecrets
): (value: string | undefined) => void {
  const saved = store.getService(service.id);
  const savedSecrets = saved ? store.getServiceSecrets(service.id) : undefined;
  const matchesSaved =
    Boolean(saved && savedSecrets) &&
    saved!.baseUrl === service.baseUrl &&
    saved!.username === service.username &&
    savedSecrets!.password === secrets.password;
  return (value) => {
    if (!matchesSaved) return;
    if (value === undefined) store.clearServiceSessionToken(service.id);
    else store.saveServiceSessionToken(service.id, value);
  };
}

export function createServiceAdapter(
  store: Store,
  service: ServiceRecord,
  secrets: ServiceSecrets = store.getServiceSecrets(service.id),
  options: AdapterOptions = {}
): ServiceAdapter {
  switch (service.type) {
    case 'sonarr':
    case 'radarr':
      return arrAdapter(service, secrets);
    case 'qbittorrent':
      return new QbittorrentAdapter(service, secrets);
    case 'sabnzbd':
      return new SabnzbdAdapter(service, secrets);
    case 'seerr':
      return new SeerrAdapter(service, secrets);
    case 'bazarr':
      return new BazarrAdapter(service, secrets);
    case 'prowlarr':
      return new ProwlarrAdapter(service, secrets);
    case 'jellyfin':
      return new JellyfinAdapter(service, secrets);
    case 'audiobookshelf':
      return new AudiobookshelfAdapter(service, secrets);
    case 'grimmory':
      return new GrimmoryAdapter(service, secrets);
    case 'beszel':
      return new BeszelAdapter(service, secrets, {
        ...options,
        persistSessionToken: beszelSessionPersistence(store, service, secrets)
      });
    case 'uptime-kuma':
      return new UptimeKumaAdapter(service, secrets);
    default:
      throw new Error(`Unsupported service type: ${service.type}`);
  }
}
