import type {
  ActionOutcome,
  AddOptions,
  AdminIntegrationRequest,
  AdminOverview,
  AdminStatus,
  AdminUserRow,
  AuthStatus,
  CalendarResponse,
  DashboardData,
  IntegrationData,
  IntegrationRequestStatus,
  DownloadsData,
  LibraryItemDetail,
  LibraryResponse,
  LibrarySort,
  LookupResult,
  NotificationsData,
  NotificationPreference,
  PublicUser,
  PushConfig,
  Release,
  Role,
  ServiceInput,
  ServiceSummary,
  ServiceTestResult,
  UserWithGrants
} from '../shared/types';
import type { SeriesMonitor } from '../shared/monitor';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('Could not reach Hubblarr. Check your connection.', 0, 'network');
  }
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const error = (payload as { error?: { message?: string; code?: string } } | null)?.error;
    if (
      response.status === 401 &&
      !path.startsWith('/api/auth/login') &&
      !path.startsWith('/api/auth/register') &&
      !path.startsWith('/api/admin/')
    ) {
      window.dispatchEvent(new CustomEvent('hubblarr:unauthorized'));
    }
    throw new ApiError(
      error?.message ?? `Request failed (${response.status})`,
      response.status,
      error?.code ?? 'request_failed'
    );
  }
  return payload as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const value = search.toString();
  return value ? `?${value}` : '';
}

export interface LibraryQuery {
  q?: string;
  type?: 'all' | 'series' | 'movie' | 'book' | 'audiobook';
  sort?: LibrarySort;
  serviceId?: string;
  missing?: boolean;
  onDisk?: boolean;
  watched?: boolean;
  page?: number;
  pageSize?: number;
}

export const api = {
  authStatus: () => request<AuthStatus>('/api/auth/status'),
  requestIntegration: (body: { message: string; contact?: string }) =>
    request<{ ok: true; id: string }>('/api/integration-requests', {
      method: 'POST',
      body
    }),
  register: (body: { username: string; displayName: string; password: string }) =>
    request<{ user: PublicUser }>('/api/auth/register', { method: 'POST', body }),
  login: (body: { username: string; password: string }) =>
    request<{ user: PublicUser }>('/api/auth/login', { method: 'POST', body }),
  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ ok: true }>('/api/auth/password', { method: 'POST', body }),

  adminStatus: () => request<AdminStatus>('/api/admin/status'),
  adminLogin: (token: string) =>
    request<{ ok: true }>('/api/admin/login', { method: 'POST', body: { token } }),
  adminLogout: () => request<{ ok: true }>('/api/admin/logout', { method: 'POST' }),
  adminOverview: () => request<AdminOverview>('/api/admin/overview'),
  adminUsers: () => request<AdminUserRow[]>('/api/admin/users'),
  adminIntegrationRequests: () =>
    request<AdminIntegrationRequest[]>('/api/admin/integration-requests'),
  adminSetIntegrationRequestStatus: (requestId: string, status: IntegrationRequestStatus) =>
    request<AdminIntegrationRequest>(`/api/admin/integration-requests/${requestId}`, {
      method: 'PUT',
      body: { status }
    }),
  adminCreateUser: (body: { username: string; displayName: string; password: string; role: Role }) =>
    request<AdminUserRow>('/api/admin/users', { method: 'POST', body }),
  adminSetRole: (userId: string, role: Role) =>
    request<AdminUserRow>(`/api/admin/users/${userId}/role`, { method: 'PUT', body: { role } }),
  adminSetGrants: (userId: string, serviceIds: string[]) =>
    request<AdminUserRow>(`/api/admin/users/${userId}/grants`, { method: 'PUT', body: { serviceIds } }),
  adminResetPassword: (userId: string, newPassword: string) =>
    request<{ ok: true }>(`/api/admin/users/${userId}/password`, { method: 'POST', body: { newPassword } }),
  adminRevokeSessions: (userId: string) =>
    request<{ ok: true }>(`/api/admin/users/${userId}/revoke-sessions`, { method: 'POST' }),
  adminDeleteUser: (userId: string) =>
    request<{ ok: true }>(`/api/admin/users/${userId}`, { method: 'DELETE' }),

  dashboard: () => request<DashboardData>('/api/dashboard'),
  services: () => request<ServiceSummary[]>('/api/services'),
  service: (id: string) => request<ServiceSummary>(`/api/services/${id}`),
  createService: (body: ServiceInput) => request<ServiceSummary>('/api/services', { method: 'POST', body }),
  updateService: (id: string, body: Partial<ServiceInput>) =>
    request<ServiceSummary>(`/api/services/${id}`, { method: 'PUT', body }),
  deleteService: (id: string) => request<{ ok: true }>(`/api/services/${id}`, { method: 'DELETE' }),
  testService: (id: string, body?: Partial<ServiceInput>) =>
    request<ServiceTestResult>(`/api/services/${id}/test`, { method: 'POST', ...(body ? { body } : {}) }),
  testWebhook: (id: string) =>
    request<{ ok: true; created: number; sent: number }>(`/api/services/${id}/webhook/test`, { method: 'POST' }),

  integration: (id: string) => request<IntegrationData>(`/api/services/${id}/integration`),
  integrationRequestAction: (serviceId: string, requestId: string, action: 'approve' | 'decline') =>
    request<{ message: string }>(`/api/services/${serviceId}/integration/requests/${requestId}/${action}`, {
      method: 'POST'
    }),
  library: (params: LibraryQuery = {}) =>
    request<LibraryResponse>(
      `/api/library${query({
        q: params.q,
        type: params.type,
        sort: params.sort,
        serviceId: params.serviceId,
        missing: params.missing ? 'true' : undefined,
        onDisk: params.onDisk ? 'true' : undefined,
        watched: params.watched ? 'true' : undefined,
        page: params.page,
        pageSize: params.pageSize
      })}`
    ),
  item: (serviceId: string, itemId: number) =>
    request<LibraryItemDetail>(`/api/services/${serviceId}/library/${itemId}`),
  monitor: (serviceId: string, itemId: number, monitored: boolean, seasonNumber?: number) =>
    request<ActionOutcome>(`/api/services/${serviceId}/library/${itemId}/monitor`, {
      method: 'POST',
      body: { monitored, seasonNumber }
    }),
  searchItem: (serviceId: string, itemId: number, seasonNumber?: number) =>
    request<ActionOutcome>(`/api/services/${serviceId}/library/${itemId}/search`, {
      method: 'POST',
      body: { seasonNumber }
    }),
  removeItem: (serviceId: string, itemId: number, deleteFiles: boolean) =>
    request<ActionOutcome>(`/api/services/${serviceId}/library/${itemId}?deleteFiles=${deleteFiles}`, {
      method: 'DELETE'
    }),
  lookup: (serviceId: string, term: string) =>
    request<LookupResult[]>(`/api/services/${serviceId}/lookup${query({ term })}`),
  addOptions: (serviceId: string) => request<AddOptions>(`/api/services/${serviceId}/options`),
  addMedia: (
    serviceId: string,
    body: {
      lookupId: string;
      qualityProfileId: number;
      rootFolderPath: string;
      monitored: boolean;
      search: boolean;
      seasonNumbers?: number[];
      monitor?: SeriesMonitor;
    }
  ) => request<ActionOutcome>(`/api/services/${serviceId}/add`, { method: 'POST', body }),
  releases: (serviceId: string, scope: { seriesId?: number; movieId?: number }) =>
    request<Release[]>(
      `/api/services/${serviceId}/releases${query({ seriesId: scope.seriesId, movieId: scope.movieId })}`
    ),
  grab: (serviceId: string, body: { guid: string; indexerId: number }) =>
    request<ActionOutcome>(`/api/services/${serviceId}/releases/grab`, { method: 'POST', body }),

  calendar: (from?: string, to?: string) =>
    request<CalendarResponse>(`/api/calendar${query({ from, to })}`),
  downloads: () => request<DownloadsData>('/api/downloads'),
  downloadAction: (
    serviceId: string,
    body: { action: 'pause' | 'resume' | 'delete' | 'recheck' | 'reannounce'; hashes?: string[]; all?: boolean; deleteFiles?: boolean }
  ) => request<ActionOutcome>(`/api/services/${serviceId}/downloads`, { method: 'POST', body }),

  users: () => request<UserWithGrants[]>('/api/users'),
  createUser: (body: { username: string; displayName: string; password: string }) =>
    request<UserWithGrants>('/api/users', { method: 'POST', body }),
  setGrants: (userId: string, serviceIds: string[]) =>
    request<UserWithGrants>(`/api/users/${userId}/grants`, { method: 'PUT', body: { serviceIds } }),
  resetUserPassword: (userId: string, newPassword: string) =>
    request<{ ok: true }>(`/api/users/${userId}/password`, { method: 'POST', body: { newPassword } }),
  deleteUser: (userId: string) => request<{ ok: true }>(`/api/users/${userId}`, { method: 'DELETE' }),

  pushConfig: () => request<PushConfig>('/api/push'),
  notifications: (limit = 60) => request<NotificationsData>(`/api/notifications?limit=${limit}`),
  markNotificationRead: (id: string) =>
    request<{ ok: true; unread: number }>(`/api/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ ok: true; updated: number; unread: number }>('/api/notifications/read-all', { method: 'POST' }),
  updateNotificationPreferences: (preferences: NotificationPreference[]) =>
    request<NotificationPreference[]>('/api/notification-preferences', { method: 'PUT', body: { preferences } }),
  subscribePush: (body: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    request<{ ok: true }>('/api/push/subscribe', { method: 'POST', body }),
  unsubscribePush: (endpoint: string) =>
    request<{ ok: true }>('/api/push/subscribe', { method: 'DELETE', body: { endpoint } }),
  testPush: () => request<{ sent: number; failed: number }>('/api/push/test', { method: 'POST' })
};
