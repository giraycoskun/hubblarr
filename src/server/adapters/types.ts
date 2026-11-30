import type {
  ActionOutcome,
  AddOptions,
  CalendarEntry,
  DownloadSummary,
  LibraryItem,
  LibraryItemDetail,
  LookupResult,
  OverviewStat,
  QueueItem,
  Release,
  ServiceType
} from '../../shared/types';

export interface AdapterPing {
  appName: string;
  version: string;
}

export interface AddMediaInput {
  lookupId: string;
  qualityProfileId: number;
  rootFolderPath: string;
  monitored: boolean;
  search: boolean;
  seasonNumbers?: number[];
}

export interface DownloadActionPayload {
  action: 'pause' | 'resume' | 'delete' | 'recheck' | 'reannounce';
  hashes?: string[];
  all?: boolean;
  deleteFiles?: boolean;
}

export interface ServiceAdapter {
  readonly type: ServiceType;
  ping(): Promise<AdapterPing>;
  overview(): Promise<OverviewStat[]>;
  library?(): Promise<LibraryItem[]>;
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
