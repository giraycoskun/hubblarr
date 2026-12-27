import { randomUUID } from 'node:crypto';
import { Db, nowIso } from './db';
import { randomToken, SecretBox } from './crypto';
import type {
  IntegrationRequestStatus,
  NotificationCategory,
  NotificationItem,
  NotificationPreference,
  PublicUser,
  Role,
  ServiceInput,
  ServiceStatus,
  ServiceSummary,
  ServiceType
} from '../shared/types';

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: Role;
  created_at: string;
  updated_at: string;
}

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  last_seen_at: string;
}

export interface ServiceRecord {
  id: string;
  name: string;
  type: ServiceType;
  baseUrl: string;
  username?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceSecrets {
  apiKey?: string;
  password?: string;
  headers?: Record<string, string>;
  webhookSecret?: string;
  sessionToken?: string;
}

interface ServiceRow {
  id: string;
  name: string;
  type: ServiceType;
  base_url: string;
  config_json: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

interface SecretRow {
  service_id: string;
  name: string;
  value: string;
}

interface NotificationRow {
  id: string;
  user_id: string;
  service_id: string | null;
  service_name: string | null;
  event_type: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  read_at: string | null;
  created_at: string;
}

interface PushRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
  last_used_at: string | null;
}

export interface ServiceMonitorStateRow {
  service_id: string;
  health_status: ServiceStatus;
  health_message: string | null;
  health_checked_at: string | null;
  health_changed_at: string | null;
  library_snapshot: string | null;
  library_checked_at: string | null;
}

export interface IntegrationRequestRow {
  id: string;
  message: string;
  contact: string | null;
  status: IntegrationRequestStatus;
  created_at: string;
  handled_at: string | null;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role
  };
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withScheme);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported');
  }
  if (url.username || url.password) throw new Error('Do not put credentials in the server URL');
  const host = url.hostname.toLowerCase();
  const blocked = new Set([
    'metadata.google.internal',
    'metadata.goog',
    'instance-data',
    '169.254.169.254',
    '100.100.100.200',
    'fd00:ec2::254'
  ]);
  if (blocked.has(host)) throw new Error('This host is not allowed');
  url.hash = '';
  url.search = '';
  return url.toString().replace(/\/$/, '');
}

function rowToService(row: ServiceRow): ServiceRecord {
  let config: { username?: string } = {};
  try {
    config = JSON.parse(row.config_json) as { username?: string };
  } catch {
    config = {};
  }
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    baseUrl: row.base_url,
    username: config.username,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function toServiceSummary(service: ServiceRecord): ServiceSummary {
  return {
    id: service.id,
    name: service.name,
    type: service.type,
    baseUrl: service.baseUrl,
    username: service.username,
    enabled: service.enabled,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt
  };
}

export class Store {
  readonly box: SecretBox;

  constructor(
    readonly db: Db,
    masterKey: Buffer
  ) {
    this.box = new SecretBox(masterKey);
  }

  getSetting(key: string): string | undefined {
    return this.db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value;
  }

  setSetting(key: string, value: string): void {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value
    );
  }

  deleteSetting(key: string): void {
    this.db.run('DELETE FROM settings WHERE key = ?', key);
  }

  countUsers(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users')?.count ?? 0;
  }

  createUser(input: {
    username: string;
    displayName: string;
    passwordHash: string;
    role: Role;
  }): UserRow {
    const id = randomUUID();
    const timestamp = nowIso();
    this.db.run(
      `INSERT INTO users (id, username, display_name, password_hash, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.username,
      input.displayName,
      input.passwordHash,
      input.role,
      timestamp,
      timestamp
    );
    return this.findUserById(id)!;
  }

  findUserById(id: string): UserRow | undefined {
    return this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
  }

  findUserByUsername(username: string): UserRow | undefined {
    return this.db.get<UserRow>('SELECT * FROM users WHERE username = ? COLLATE NOCASE', username);
  }

  listUsers(): UserRow[] {
    return this.db.all<UserRow>('SELECT * FROM users ORDER BY created_at ASC');
  }

  updateUserRole(userId: string, role: Role): void {
    this.db.run('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', role, nowIso(), userId);
  }

  countOwners(): number {
    return this.db.get<{ count: number }>("SELECT COUNT(*) AS count FROM users WHERE role = 'owner'")?.count ?? 0;
  }

  listUsersWithActivity(): Array<UserRow & { last_seen_at?: string; active_sessions: number }> {
    return this.db.all<UserRow & { last_seen_at?: string; active_sessions: number }>(
      `SELECT u.*, MAX(s.last_seen_at) AS last_seen_at,
         SUM(CASE WHEN s.expires_at > ? THEN 1 ELSE 0 END) AS active_sessions
       FROM users u LEFT JOIN sessions s ON s.user_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at ASC`,
      nowIso()
    );
  }

  countUsersCreatedSince(since: string): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users WHERE created_at >= ?', since)?.count ?? 0;
  }

  countActiveSessions(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?', nowIso())?.count ?? 0;
  }

  countSessionsForUser(userId: string): number {
    return (
      this.db.get<{ count: number }>(
        'SELECT COUNT(*) AS count FROM sessions WHERE user_id = ? AND expires_at > ?',
        userId,
        nowIso()
      )?.count ?? 0
    );
  }

  updatePassword(userId: string, passwordHash: string): void {
    this.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', passwordHash, nowIso(), userId);
  }

  deleteUser(userId: string): void {
    this.db.run('DELETE FROM users WHERE id = ?', userId);
  }

  createSession(input: { userId: string; tokenHash: string; expiresAt: string }): void {
    const timestamp = nowIso();
    this.db.run(
      `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      randomUUID(),
      input.userId,
      input.tokenHash,
      timestamp,
      input.expiresAt,
      timestamp
    );
  }

  findSession(tokenHash: string): { session: SessionRow; user: UserRow } | undefined {
    const session = this.db.get<SessionRow>('SELECT * FROM sessions WHERE token_hash = ?', tokenHash);
    if (!session) return undefined;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      this.deleteSessionByHash(tokenHash);
      return undefined;
    }
    const user = this.findUserById(session.user_id);
    return user ? { session, user } : undefined;
  }

  touchSession(sessionId: string): void {
    this.db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso(), sessionId);
  }

  deleteSessionByHash(tokenHash: string): void {
    this.db.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
  }

  deleteSessionsForUser(userId: string): void {
    this.db.run('DELETE FROM sessions WHERE user_id = ?', userId);
  }

  listServices(): ServiceRecord[] {
    return this.db
      .all<ServiceRow>('SELECT * FROM services ORDER BY created_at ASC')
      .map(rowToService);
  }

  listServicesForUser(user: PublicUser): ServiceRecord[] {
    if (user.role === 'owner') return this.listServices();
    return this.db
      .all<ServiceRow>(
        `SELECT s.* FROM services s
         JOIN service_grants g ON g.service_id = s.id
         WHERE g.user_id = ?
         ORDER BY s.created_at ASC`,
        user.id
      )
      .map(rowToService);
  }

  getService(id: string): ServiceRecord | undefined {
    const row = this.db.get<ServiceRow>('SELECT * FROM services WHERE id = ?', id);
    return row ? rowToService(row) : undefined;
  }

  createService(input: ServiceInput): ServiceRecord {
    const id = randomUUID();
    const timestamp = nowIso();
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const config = JSON.stringify({ username: input.username });
    this.db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      this.db.run(
        `INSERT INTO services (id, name, type, base_url, config_json, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.name,
        input.type,
        baseUrl,
        config,
        input.enabled === false ? 0 : 1,
        timestamp,
        timestamp
      );
      this.writeSecrets(id, input);
      this.db.sqlite.exec('COMMIT');
    } catch (error) {
      this.db.sqlite.exec('ROLLBACK');
      throw error;
    }
    return this.getService(id)!;
  }

  updateService(id: string, input: Partial<ServiceInput>): ServiceRecord {
    const current = this.getService(id);
    if (!current) throw new Error('Service not found');
    const currentSecrets = this.getServiceSecrets(id);
    const baseUrl = input.baseUrl !== undefined ? normalizeBaseUrl(input.baseUrl) : current.baseUrl;
    const username = input.username !== undefined ? input.username : current.username;
    const baseUrlChanged = baseUrl !== current.baseUrl;
    const usernameChanged = username !== current.username;
    const passwordChanged = Boolean(input.password) && input.password !== currentSecrets.password;
    const config = JSON.stringify({ username });
    this.db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      this.db.run(
        `UPDATE services SET name = ?, base_url = ?, config_json = ?, enabled = ?, updated_at = ? WHERE id = ?`,
        input.name ?? current.name,
        baseUrl,
        config,
        input.enabled !== undefined ? (input.enabled ? 1 : 0) : current.enabled ? 1 : 0,
        nowIso(),
        id
      );
      if (baseUrlChanged) {
        this.db.run('DELETE FROM service_monitor_state WHERE service_id = ?', id);
        this.db.run('DELETE FROM notification_dedupe WHERE source_key LIKE ?', `library:${id}:%`);
      }
      if (input.apiKey) this.writeSecret(id, 'api_key', input.apiKey);
      if (input.password) {
        this.writeSecret(id, 'password', input.password);
        this.deleteSecret(id, 'api_key');
      }
      if (input.headers) {
        this.writeSecret(id, 'headers', JSON.stringify(input.headers));
      }
      if (baseUrlChanged || usernameChanged || passwordChanged) {
        this.deleteSecret(id, 'session_token');
      }
      this.db.sqlite.exec('COMMIT');
    } catch (error) {
      this.db.sqlite.exec('ROLLBACK');
      throw error;
    }
    return this.getService(id)!;
  }

  private writeSecrets(serviceId: string, input: ServiceInput): void {
    if (input.apiKey) this.writeSecret(serviceId, 'api_key', input.apiKey);
    if (input.password) {
      this.writeSecret(serviceId, 'password', input.password);
      this.deleteSecret(serviceId, 'api_key');
    }
    if (input.headers) this.writeSecret(serviceId, 'headers', JSON.stringify(input.headers));
  }

  private writeSecret(serviceId: string, name: string, value: string): void {
    const encrypted = this.box.encrypt(value, `${serviceId}:${name}`);
    this.db.run(
      `INSERT INTO service_secrets (service_id, name, value) VALUES (?, ?, ?)
       ON CONFLICT(service_id, name) DO UPDATE SET value = excluded.value`,
      serviceId,
      name,
      encrypted
    );
  }

  private deleteSecret(serviceId: string, name: string): void {
    this.db.run('DELETE FROM service_secrets WHERE service_id = ? AND name = ?', serviceId, name);
  }

  getServiceSecrets(serviceId: string): ServiceSecrets {
    const rows = this.db.all<SecretRow>('SELECT * FROM service_secrets WHERE service_id = ?', serviceId);
    const secret: ServiceSecrets = {};
    for (const row of rows) {
      const value = this.box.decrypt(row.value, `${serviceId}:${row.name}`);
      if (row.name === 'api_key') secret.apiKey = value;
      if (row.name === 'password') secret.password = value;
      if (row.name === 'webhook_secret') secret.webhookSecret = value;
      if (row.name === 'session_token') secret.sessionToken = value;
      if (row.name === 'headers') {
        try {
          secret.headers = JSON.parse(value) as Record<string, string>;
        } catch {
          secret.headers = {};
        }
      }
    }
    return secret;
  }

  ensureWebhookSecret(serviceId: string): string {
    const existing = this.getServiceSecrets(serviceId).webhookSecret;
    if (existing) return existing;
    const token = randomToken(24);
    this.writeSecret(serviceId, 'webhook_secret', token);
    return token;
  }

  saveServiceSessionToken(serviceId: string, value: string): void {
    this.writeSecret(serviceId, 'session_token', value);
  }

  clearServiceSessionToken(serviceId: string): void {
    this.deleteSecret(serviceId, 'session_token');
  }

  deleteService(id: string): void {
    this.db.run('DELETE FROM services WHERE id = ?', id);
  }

  getServiceMonitorState(serviceId: string): ServiceMonitorStateRow | undefined {
    return this.db.get<ServiceMonitorStateRow>(
      'SELECT * FROM service_monitor_state WHERE service_id = ?',
      serviceId
    );
  }

  saveServiceMonitorHealth(
    serviceId: string,
    input: { status: ServiceStatus; message?: string; checkedAt: string; changedAt: string }
  ): void {
    this.db.run(
      `INSERT INTO service_monitor_state
        (service_id, health_status, health_message, health_checked_at, health_changed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(service_id) DO UPDATE SET
         health_status = excluded.health_status,
         health_message = excluded.health_message,
         health_checked_at = excluded.health_checked_at,
         health_changed_at = excluded.health_changed_at,
         updated_at = excluded.updated_at`,
      serviceId,
      input.status,
      input.message ?? null,
      input.checkedAt,
      input.changedAt,
      nowIso()
    );
  }

  saveServiceMonitorLibrary(serviceId: string, input: { snapshot: string; checkedAt: string }): void {
    this.db.run(
      `INSERT INTO service_monitor_state
        (service_id, library_snapshot, library_checked_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(service_id) DO UPDATE SET
         library_snapshot = excluded.library_snapshot,
         library_checked_at = excluded.library_checked_at,
         updated_at = excluded.updated_at`,
      serviceId,
      input.snapshot,
      input.checkedAt,
      nowIso()
    );
  }

  canAccessService(user: PublicUser, serviceId: string): boolean {
    if (user.role === 'owner') return true;
    return Boolean(
      this.db.get<{ ok: number }>(
        'SELECT 1 AS ok FROM service_grants WHERE user_id = ? AND service_id = ?',
        user.id,
        serviceId
      )
    );
  }

  setGrants(userId: string, serviceIds: string[]): void {
    this.db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      this.db.run('DELETE FROM service_grants WHERE user_id = ?', userId);
      for (const serviceId of serviceIds) {
        this.db.run('INSERT INTO service_grants (user_id, service_id) VALUES (?, ?)', userId, serviceId);
      }
      this.db.sqlite.exec('COMMIT');
    } catch (error) {
      this.db.sqlite.exec('ROLLBACK');
      throw error;
    }
  }

  listGrantedServiceIds(userId: string): string[] {
    return this.db
      .all<{ service_id: string }>('SELECT service_id FROM service_grants WHERE user_id = ?', userId)
      .map((row) => row.service_id);
  }

  countServices(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM services')?.count ?? 0;
  }

  countEnabledServices(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM services WHERE enabled = 1')?.count ?? 0;
  }

  countGrants(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM service_grants')?.count ?? 0;
  }

  listServiceGrantCounts(): Array<{ service_id: string; count: number }> {
    return this.db.all<{ service_id: string; count: number }>(
      'SELECT service_id, COUNT(*) AS count FROM service_grants GROUP BY service_id'
    );
  }


  createNotification(input: {
    userId: string;
    serviceId?: string;
    eventType: string;
    category: NotificationCategory;
    title: string;
    body: string;
    url: string;
  }): NotificationItem {
    const id = randomUUID();
    this.db.run(
      `INSERT INTO notifications
        (id, user_id, service_id, event_type, category, title, body, url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.userId,
      input.serviceId ?? null,
      input.eventType,
      input.category,
      input.title,
      input.body,
      input.url,
      nowIso()
    );
    this.db.run(
      `DELETE FROM notifications
       WHERE user_id = ?
         AND id NOT IN (
           SELECT id FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 300
         )`,
      input.userId,
      input.userId
    );
    return this.getNotification(input.userId, id)!;
  }

  getNotification(userId: string, id: string): NotificationItem | undefined {
    const row = this.db.get<NotificationRow>(
      `SELECT n.*, s.name AS service_name
       FROM notifications n LEFT JOIN services s ON s.id = n.service_id
       WHERE n.user_id = ? AND n.id = ?`,
      userId,
      id
    );
    return row ? this.mapNotification(row) : undefined;
  }

  listNotifications(userId: string, limit = 60): NotificationItem[] {
    return this.db
      .all<NotificationRow>(
        `SELECT n.*, s.name AS service_name
         FROM notifications n LEFT JOIN services s ON s.id = n.service_id
         WHERE n.user_id = ?
         ORDER BY n.created_at DESC
         LIMIT ?`,
        userId,
        Math.max(1, Math.min(limit, 200))
      )
      .map((row) => this.mapNotification(row));
  }

  countUnreadNotifications(userId: string): number {
    return (
      this.db.get<{ count: number }>(
        'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL',
        userId
      )?.count ?? 0
    );
  }

  claimNotificationSource(userId: string, sourceKey: string, origin: string, windowMs: number): boolean {
    const now = Date.now();
    const timestamp = new Date(now).toISOString();
    const recentSince = new Date(now - windowMs).toISOString();
    this.db.run(
      'DELETE FROM notification_dedupe WHERE created_at < ?',
      new Date(now - 24 * 60 * 60_000).toISOString()
    );
    const existing = this.db.get<{ origin: string; created_at: string }>(
      'SELECT origin, created_at FROM notification_dedupe WHERE user_id = ? AND source_key = ?',
      userId,
      sourceKey
    );
    if (existing && existing.origin !== origin && existing.created_at >= recentSince) {
      return false;
    }
    this.db.run(
      `INSERT INTO notification_dedupe (user_id, source_key, origin, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, source_key) DO UPDATE SET
         origin = excluded.origin,
         created_at = excluded.created_at`,
      userId,
      sourceKey,
      origin,
      timestamp
    );
    return true;
  }

  markNotificationRead(userId: string, id: string): number {
    return Number(
      this.db.run(
        'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE user_id = ? AND id = ?',
        nowIso(),
        userId,
        id
      ).changes
    );
  }

  markAllNotificationsRead(userId: string): number {
    return Number(
      this.db.run(
        'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL',
        nowIso(),
        userId
      ).changes
    );
  }

  getNotificationPreferences(userId: string): NotificationPreference[] {
    const categories: NotificationCategory[] = ['library', 'health', 'test'];
    const rows = this.db.all<{ category: NotificationCategory; in_app: number; push: number }>(
      'SELECT category, in_app, push FROM notification_preferences WHERE user_id = ?',
      userId
    );
    return categories.map((category) => {
      const row = rows.find((entry) => entry.category === category);
      return {
        category,
        inApp: row ? row.in_app === 1 : true,
        push: row ? row.push === 1 : true
      };
    });
  }

  getNotificationPreference(userId: string, category: NotificationCategory): NotificationPreference {
    return this.getNotificationPreferences(userId).find((entry) => entry.category === category)!;
  }

  setNotificationPreferences(userId: string, preferences: NotificationPreference[]): NotificationPreference[] {
    this.db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      for (const preference of preferences) {
        this.db.run(
          `INSERT INTO notification_preferences (user_id, category, in_app, push)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, category) DO UPDATE SET in_app = excluded.in_app, push = excluded.push`,
          userId,
          preference.category,
          preference.inApp ? 1 : 0,
          preference.push ? 1 : 0
        );
      }
      this.db.sqlite.exec('COMMIT');
    } catch (error) {
      this.db.sqlite.exec('ROLLBACK');
      throw error;
    }
    return this.getNotificationPreferences(userId);
  }

  private mapNotification(row: NotificationRow): NotificationItem {
    return {
      id: row.id,
      ...(row.service_id ? { serviceId: row.service_id } : {}),
      ...(row.service_name ? { serviceName: row.service_name } : {}),
      eventType: row.event_type,
      category: row.category,
      title: row.title,
      body: row.body,
      url: row.url,
      ...(row.read_at ? { readAt: row.read_at } : {}),
      createdAt: row.created_at
    };
  }

  savePushSubscription(input: { userId: string; endpoint: string; p256dh: string; auth: string }): void {
    this.db.run(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      randomUUID(),
      input.userId,
      input.endpoint,
      input.p256dh,
      input.auth,
      nowIso()
    );
  }

  listPushSubscriptions(userId: string): PushRow[] {
    return this.db.all<PushRow>('SELECT * FROM push_subscriptions WHERE user_id = ?', userId);
  }

  deletePushSubscription(userId: string, endpoint: string): void {
    this.db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, endpoint);
  }

  touchPushSubscription(endpoint: string): void {
    this.db.run('UPDATE push_subscriptions SET last_used_at = ? WHERE endpoint = ?', nowIso(), endpoint);
  }

  countPushSubscriptions(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM push_subscriptions')?.count ?? 0;
  }

  countNotifications(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM notifications')?.count ?? 0;
  }

  countUnreadNotificationsAll(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM notifications WHERE read_at IS NULL')?.count ?? 0;
  }

  createIntegrationRequest(message: string, contact?: string): IntegrationRequestRow {
    const id = randomUUID();
    this.db.run(
      'INSERT INTO integration_requests (id, message, contact, status, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      message,
      contact ?? null,
      'new',
      nowIso()
    );
    return this.findIntegrationRequestById(id)!;
  }

  findIntegrationRequestById(id: string): IntegrationRequestRow | undefined {
    return this.db.get<IntegrationRequestRow>('SELECT * FROM integration_requests WHERE id = ?', id);
  }

  listIntegrationRequests(limit = 100): IntegrationRequestRow[] {
    return this.db.all<IntegrationRequestRow>(
      `SELECT * FROM integration_requests
       ORDER BY CASE WHEN status = 'new' THEN 0 ELSE 1 END, created_at DESC
       LIMIT ?`,
      Math.max(1, Math.min(limit, 200))
    );
  }

  setIntegrationRequestStatus(id: string, status: IntegrationRequestStatus): IntegrationRequestRow | undefined {
    this.db.run(
      'UPDATE integration_requests SET status = ?, handled_at = ? WHERE id = ?',
      status,
      status === 'handled' ? nowIso() : null,
      id
    );
    return this.findIntegrationRequestById(id);
  }

  countIntegrationRequests(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM integration_requests')?.count ?? 0;
  }

  countPendingIntegrationRequests(): number {
    return (
      this.db.get<{ count: number }>(
        "SELECT COUNT(*) AS count FROM integration_requests WHERE status = 'new'"
      )?.count ?? 0
    );
  }

  countAuditEvents(): number {
    return this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM audit_log')?.count ?? 0;
  }

  countAuditSince(since: string, filter: { action?: string; result?: string } = {}): number {
    const clauses = ['created_at >= ?'];
    const params: unknown[] = [since];
    if (filter.action) {
      clauses.push('action = ?');
      params.push(filter.action);
    }
    if (filter.result) {
      clauses.push('result = ?');
      params.push(filter.result);
    }
    return (
      this.db.get<{ count: number }>(
        `SELECT COUNT(*) AS count FROM audit_log WHERE ${clauses.join(' AND ')}`,
        ...params
      )?.count ?? 0
    );
  }

  signupSeries(since: string): Array<{ date: string; count: number }> {
    return this.db.all<{ date: string; count: number }>(
      `SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
       FROM users WHERE created_at >= ?
       GROUP BY date ORDER BY date ASC`,
      since
    );
  }

  auditSeries(since: string): Array<{ date: string; count: number }> {
    return this.db.all<{ date: string; count: number }>(
      `SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
       FROM audit_log WHERE created_at >= ?
       GROUP BY date ORDER BY date ASC`,
      since
    );
  }

  listAudit(limit = 20): Array<{
    id: string;
    action: string;
    target: string | null;
    result: string;
    created_at: string;
    username: string | null;
  }> {
    return this.db.all(
      `SELECT a.id, a.action, a.target, a.result, a.created_at, u.username
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC LIMIT ?`,
      Math.max(1, Math.min(limit, 100))
    );
  }

  audit(input: { userId?: string; action: string; target?: string; result: string }): void {
    this.db.run(
      'INSERT INTO audit_log (id, user_id, action, target, result, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      randomUUID(),
      input.userId ?? null,
      input.action,
      input.target ?? null,
      input.result,
      nowIso()
    );
  }
}
