export type ServiceType =
  | 'sonarr'
  | 'radarr'
  | 'qbittorrent'
  | 'sabnzbd'
  | 'seerr'
  | 'bazarr'
  | 'prowlarr'
  | 'jellyfin'
  | 'audiobookshelf'
  | 'grimmory'
  | 'beszel'
  | 'uptime-kuma';
export type MediaKind = 'series' | 'movie' | 'book' | 'audiobook';

export const SERVICE_GROUPS = ['media', 'arr', 'downloads', 'integrations', 'monitoring'] as const;
export type ServiceGroup = (typeof SERVICE_GROUPS)[number];
export const SERVICE_GROUP_META: Record<ServiceGroup, { title: string; description: string }> = {
  media: {
    title: 'Media',
    description: 'Jellyfin, Audiobookshelf and Grimmory libraries and media server health.'
  },
  arr: {
    title: '*arr',
    description: 'TV, movie, subtitle and indexer automation for your library.'
  },
  downloads: {
    title: 'Downloads',
    description: 'Torrent and Usenet clients with live queues and controls.'
  },
  integrations: {
    title: 'Integrations',
    description: 'Media requests and discovery.'
  },
  monitoring: {
    title: 'Monitoring',
    description: 'Server, container and uptime monitoring across your stack.'
  }
};

export const LIBRARY_SORTS = [
  'title-asc',
  'title-desc',
  'release-desc',
  'release-asc',
  'added-desc',
  'added-asc',
  'runtime-desc',
  'runtime-asc'
] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];
export type QueueStatus = 'downloading' | 'paused' | 'queued' | 'checking' | 'seeding' | 'completed' | 'error' | 'unknown';
export const QUEUE_STATUSES: QueueStatus[] = [
  'downloading',
  'seeding',
  'queued',
  'paused',
  'checking',
  'error',
  'completed',
  'unknown'
];
export type ServiceStatus = 'ok' | 'error' | 'unknown';
export type Role = 'owner' | 'member';
export type NotificationCategory = 'library' | 'health' | 'test';
export type IntegrationRequestStatus = 'new' | 'handled';
export type DeploymentEnvironment = 'development' | 'production';

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
}

export interface AuthStatus {
  user: PublicUser | null;
  pushEnabled: boolean;
  deployment: DeploymentEnvironment;
}

export interface AdminStatus {
  configured: boolean;
  authenticated: boolean;
}

export interface AdminAppInfo {
  version: string;
  uptimeSeconds: number;
  nodeVersion: string;
  databaseBytes: number;
  memoryRssBytes: number;
}

export interface AdminTotals {
  users: number;
  owners: number;
  members: number;
  activeSessions: number;
  services: number;
  enabledServices: number;
  grants: number;
  pushDevices: number;
  notifications: number;
  unreadNotifications: number;
  auditEvents: number;
  failedLogins24h: number;
  newUsers7d: number;
  integrationRequests: number;
  pendingIntegrationRequests: number;
}

export interface AdminSeriesPoint {
  date: string;
  count: number;
}

export interface AdminServiceRow {
  id: string;
  name: string;
  type: ServiceType;
  enabled: boolean;
  grants: number;
  createdAt: string;
}

export interface AdminAuditRow {
  id: string;
  action: string;
  target?: string;
  targetLabel?: string;
  result: string;
  createdAt: string;
  user?: string;
}

export interface AdminOverview {
  app: AdminAppInfo;
  totals: AdminTotals;
  signups: AdminSeriesPoint[];
  activity: AdminSeriesPoint[];
  services: AdminServiceRow[];
  recentActivity: AdminAuditRow[];
}

export interface AdminUserRow {
  user: PublicUser;
  createdAt: string;
  updatedAt: string;
  lastSeenAt?: string;
  activeSessions: number;
  serviceIds: string[];
}

export interface AdminIntegrationRequest {
  id: string;
  message: string;
  contact?: string;
  status: IntegrationRequestStatus;
  createdAt: string;
  handledAt?: string;
}

export interface ServiceSummary {
  id: string;
  name: string;
  type: ServiceType;
  baseUrl: string;
  username?: string;
  enabled: boolean;
  webhookUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceHealth {
  status: ServiceStatus;
  appName?: string;
  version?: string;
  latencyMs?: number;
  message?: string;
  checkedAt: string;
}

export interface ServiceWithHealth extends ServiceSummary {
  health: ServiceHealth;
}

export interface ServiceError {
  serviceId: string;
  serviceName: string;
  message: string;
}

export interface LibraryStats {
  total?: number;
  have?: number;
  missing?: number;
  sizeBytes?: number;
}

export interface LibraryItem {
  key: string;
  serviceId: string;
  serviceName: string;
  serviceType: ServiceType;
  upstreamId: number;
  kind: MediaKind;
  title: string;
  author?: string;
  year?: number;
  releaseDate?: string;
  overview?: string;
  poster?: string;
  monitored: boolean;
  hasFile?: boolean;
  status?: string;
  quality?: string;
  fileId?: number;
  addedAt?: string;
  genres?: string[];
  runtime?: number;
  tvdbId?: number;
  tmdbId?: number;
  imdbId?: string;
  stats: LibraryStats;
  trackedStats?: LibraryStats;
}

export interface LibrarySeason {
  seasonNumber: number;
  monitored: boolean;
  episodeCount: number;
  episodeFileCount: number;
  totalEpisodeCount: number;
}

export interface LibraryItemDetail extends LibraryItem {
  seasons?: LibrarySeason[];
  network?: string;
  studio?: string;
}

export interface CalendarEntry {
  key: string;
  serviceId: string;
  serviceName: string;
  serviceType: 'sonarr' | 'radarr';
  kind: MediaKind;
  upstreamId: number;
  title: string;
  subtitle?: string;
  date: string;
  dateKind?: 'digital' | 'physical' | 'cinemas';
  releaseDate?: string;
  hasFile: boolean;
  monitored: boolean;
  poster?: string;
  overview?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface QueueItem {
  key: string;
  serviceId: string;
  serviceName: string;
  serviceType: ServiceType;
  upstreamId: string;
  name: string;
  status: QueueStatus;
  progress: number;
  sizeBytes?: number;
  speedBps?: number;
  etaSeconds?: number;
  category?: string;
  detail?: string;
}

export interface OverviewStat {
  label: string;
  value: string;
}

export interface DownloadSummary {
  serviceId: string;
  serviceName: string;
  serviceType: ServiceType;
  downloadBps: number;
  uploadBps: number;
  active: number;
  paused: number;
  queued: number;
  statusCounts: Record<QueueStatus, number>;
  freeBytes?: number;
  stats: OverviewStat[];
}

export interface DashboardService {
  service: ServiceSummary;
  health: ServiceHealth;
  stats: OverviewStat[];
  error?: string;
}

export interface LibraryBreakdown {
  total: number;
  have: number;
  missing: number;
}

export type IntegrationTone = 'ok' | 'warn' | 'error' | 'info';

export type IntegrationActionKind = 'approve' | 'decline';

export interface IntegrationItemAction {
  label: string;
  action: IntegrationActionKind;
}

export type IntegrationSectionVariant = 'list' | 'alerts' | 'requests' | 'cards' | 'progress';

export interface IntegrationItem {
  id?: string;
  title: string;
  subtitle?: string;
  meta?: string;
  status?: string;
  progress?: number;
  tone?: IntegrationTone;
  actions?: IntegrationItemAction[];
}

export interface IntegrationSection {
  title: string;
  empty?: string;
  items: IntegrationItem[];
  total?: number;
  variant?: IntegrationSectionVariant;
}

export interface IntegrationSnapshot {
  metrics: OverviewStat[];
  sections: IntegrationSection[];
  details?: string[];
}

export interface IntegrationData extends IntegrationSnapshot {
  service: ServiceSummary;
  health: ServiceHealth;
  stale?: boolean;
  generatedAt: string;
}

export interface DashboardData {
  services: DashboardService[];
  library: {
    total: number;
    have: number;
    missing: number;
    movies: LibraryBreakdown;
    episodes: LibraryBreakdown;
  };
  downloads: DownloadSummary[];
  upcoming: CalendarEntry[];
  generatedAt: string;
}

export interface Release {
  guid: string;
  indexerId: number;
  indexer: string;
  title: string;
  size?: number;
  quality?: string;
  protocol?: string;
  age?: number;
  seeders?: number;
  leechers?: number;
  rejected: boolean;
  rejections: string[];
}

export interface LookupResult {
  lookupId: string;
  title: string;
  year?: number;
  overview?: string;
  poster?: string;
  kind: MediaKind;
  alreadyAdded: boolean;
  network?: string;
  runtime?: number;
}

export interface AddOptions {
  rootFolders: { path: string; freeSpace?: number }[];
  qualityProfiles: { id: number; name: string }[];
  languageProfiles?: { id: number; name: string }[];
}

export interface ActionOutcome {
  message: string;
}

export interface ServiceOverview {
  stats: OverviewStat[];
}

export interface ServiceMfaChallenge {
  otpId: string;
}

export interface ServiceTestResult {
  ok: boolean;
  appName?: string;
  version?: string;
  latencyMs: number;
  message?: string;
  mfaRequired?: boolean;
  mfaChallenge?: ServiceMfaChallenge;
}

export interface ServiceInput {
  name: string;
  type: ServiceType;
  baseUrl: string;
  apiKey?: string;
  username?: string;
  password?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
  mfaCode?: string;
  otpId?: string;
}

export const SERVICE_META: Record<
  ServiceType,
  {
    label: string;
    shortLabel: string;
    group: ServiceGroup;
    credential: 'apiKey' | 'login' | 'none';
    hint: string;
    apiKeyPlaceholder?: string;
    loginLabel?: string;
    loginPlaceholder?: string;
    loginHint?: string;
    urlPlaceholder?: string;
  }
> = {
  sonarr: {
    label: 'Sonarr',
    shortLabel: 'TV',
    group: 'arr',
    credential: 'apiKey',
    hint: 'TV library automation',
    urlPlaceholder: 'http://192.168.1.10:8989'
  },
  radarr: {
    label: 'Radarr',
    shortLabel: 'Movies',
    group: 'arr',
    credential: 'apiKey',
    hint: 'Movie library automation',
    urlPlaceholder: 'http://192.168.1.10:7878'
  },
  qbittorrent: {
    label: 'qBittorrent',
    shortLabel: 'qBittorrent',
    group: 'downloads',
    credential: 'login',
    hint: 'Torrent client',
    urlPlaceholder: 'http://192.168.1.10:8080'
  },
  sabnzbd: {
    label: 'SABnzbd',
    shortLabel: 'SABnzbd',
    group: 'downloads',
    credential: 'apiKey',
    hint: 'Usenet client',
    urlPlaceholder: 'http://192.168.1.10:8080'
  },
  seerr: {
    label: 'Seerr',
    shortLabel: 'Requests',
    group: 'integrations',
    credential: 'apiKey',
    hint: 'Requests and discovery',
    urlPlaceholder: 'http://192.168.1.10:5055'
  },
  bazarr: {
    label: 'Bazarr',
    shortLabel: 'Subtitles',
    group: 'arr',
    credential: 'apiKey',
    hint: 'Subtitle automation',
    urlPlaceholder: 'http://192.168.1.10:6767'
  },
  prowlarr: {
    label: 'Prowlarr',
    shortLabel: 'Indexers',
    group: 'arr',
    credential: 'apiKey',
    hint: 'Indexer management',
    urlPlaceholder: 'http://192.168.1.10:9696'
  },
  jellyfin: {
    label: 'Jellyfin',
    shortLabel: 'Jellyfin',
    group: 'media',
    credential: 'apiKey',
    hint: 'Media server health',
    apiKeyPlaceholder: 'Dashboard → API Keys',
    urlPlaceholder: 'http://192.168.1.10:8096'
  },
  audiobookshelf: {
    label: 'Audiobookshelf',
    shortLabel: 'Audiobooks',
    group: 'media',
    credential: 'apiKey',
    hint: 'Audiobook and podcast library',
    apiKeyPlaceholder: 'Config → Users → your account → API token',
    urlPlaceholder: 'http://192.168.1.10:13378'
  },
  grimmory: {
    label: 'Grimmory',
    shortLabel: 'Books',
    group: 'media',
    credential: 'login',
    hint: 'Ebooks, comics and audiobooks',
    urlPlaceholder: 'http://192.168.1.10:6060'
  },
  beszel: {
    label: 'Beszel',
    shortLabel: 'Servers',
    group: 'monitoring',
    credential: 'login',
    hint: 'Server monitoring',
    loginLabel: 'Email',
    loginPlaceholder: 'you@example.com',
    loginHint: 'Use the email and password for your Beszel account.',
    urlPlaceholder: 'http://192.168.1.10:8090'
  },
  'uptime-kuma': {
    label: 'Uptime Kuma',
    shortLabel: 'Uptime',
    group: 'monitoring',
    credential: 'none',
    hint: 'Uptime monitoring',
    urlPlaceholder: 'http://192.168.1.10:3001/status/default'
  }
};

export function mediaKindFor(type: ServiceType): MediaKind | undefined {
  if (type === 'sonarr') return 'series';
  if (type === 'radarr') return 'movie';
  return undefined;
}

export interface LibraryResponse {
  items: LibraryItem[];
  total: number;
  page: number;
  pageSize: number;
  errors: ServiceError[];
}

export interface CalendarResponse {
  entries: CalendarEntry[];
  errors: ServiceError[];
}

export interface DownloadsData {
  clients: DownloadSummary[];
  items: QueueItem[];
  errors: ServiceError[];
  generatedAt: string;
}

export interface UserWithGrants {
  user: PublicUser;
  serviceIds: string[];
}

export interface PushConfig {
  enabled: boolean;
  publicKey: string;
  subscriptions: number;
}

export interface NotificationItem {
  id: string;
  serviceId?: string;
  serviceName?: string;
  eventType: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  readAt?: string;
  createdAt: string;
}

export interface NotificationPreference {
  category: NotificationCategory;
  inApp: boolean;
  push: boolean;
}

export interface NotificationsData {
  items: NotificationItem[];
  unread: number;
  preferences: NotificationPreference[];
}
