import type {
  ActionOutcome,
  AddOptions,
  CalendarEntry,
  DownloadSummary,
  LibraryItem,
  IntegrationSnapshot,
  LibraryItemDetail,
  LookupResult,
  MediaKind,
  OverviewStat,
  QueueItem,
  Release,
  ServiceType
} from '../../shared/types';
import type { SeriesMonitor } from '../../shared/monitor';

export interface WatchedItem {
  kind: MediaKind;
  title: string;
  year?: number;
  tvdbId?: number;
  tmdbId?: number;
  imdbId?: string;
}

export interface AdapterPing {
  appName: string;
  version?: string;
}

export interface AddMediaInput {
  lookupId: string;
  qualityProfileId: number;
  rootFolderPath: string;
  monitored: boolean;
  search: boolean;
  seasonNumbers?: number[];
  monitor?: SeriesMonitor;
}

export interface DownloadActionPayload {
  action: 'pause' | 'resume' | 'delete' | 'recheck' | 'reannounce';
  hashes?: string[];
  all?: boolean;
  deleteFiles?: boolean;
}

export interface AdapterMfaOptions {
  requestOtp?: boolean;
  code?: string;
  otpId?: string;
}

export interface AdapterOptions {
  mfa?: AdapterMfaOptions;
  persistSessionToken?: (value: string | undefined) => void;
}

export interface ServiceAdapter {
  readonly type: ServiceType;
  ping(): Promise<AdapterPing>;
  overview(): Promise<OverviewStat[]>;
  integration?(): Promise<IntegrationSnapshot>;
  requestAction?(id: number, action: 'approve' | 'decline'): Promise<ActionOutcome>;
  library?(options?: { fresh?: boolean }): Promise<LibraryItem[]>;
  watched?(): Promise<WatchedItem[]>;
  item?(id: number): Promise<LibraryItemDetail>;
  calendar?(from: string, to: string): Promise<CalendarEntry[]>;
  lookup?(term: string): Promise<LookupResult[]>;
  addOptions?(): Promise<AddOptions>;
  add?(input: AddMediaInput): Promise<ActionOutcome>;
  releases?(scope: { seriesId?: number; movieId?: number }): Promise<Release[]>;
  grab?(input: { guid: string; indexerId: number }): Promise<ActionOutcome>;
  setMonitored?(id: number, monitored: boolean, seasonNumber?: number): Promise<ActionOutcome>;
  searchMissing?(id: number, seasonNumber?: number): Promise<ActionOutcome>;
  remove?(id: number, deleteFiles: boolean): Promise<ActionOutcome>;
  queue?(): Promise<QueueItem[]>;
  downloadSummary?(): Promise<DownloadSummary>;
  downloadAction?(payload: DownloadActionPayload): Promise<ActionOutcome>;
  imagePath?(path: string): Promise<{ url: string; headers: Record<string, string> }>;
}
