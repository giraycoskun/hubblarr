import { createHmac, timingSafeEqual } from 'node:crypto';
import { statSync } from 'node:fs';
import type { Config } from './config';
import { hashPassword, hashToken } from './crypto';
import { HttpError } from './errors';
import { type IntegrationRequestRow, type Store, toPublicUser } from './store';
import { APP_VERSION } from '../shared/version';
import type {
  AdminIntegrationRequest,
  AdminOverview,
  AdminUserRow,
  IntegrationRequestStatus,
  Role
} from '../shared/types';

export const ADMIN_COOKIE = 'hubblarr_admin';
const ADMIN_TTL_MS = 12 * 60 * 60 * 1000;
const ADMIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_MAX_FAILURES = 5;

interface LoginAttempt {
  count: number;
  resetAt: number;
}

function fillSeries(
  rows: Array<{ date: string; count: number }>,
  since: string,
  days: number
): Array<{ date: string; count: number }> {
  const counts = new Map(rows.map((row) => [row.date, row.count]));
  const start = new Date(`${since}T00:00:00.000Z`);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    return { date, count: counts.get(date) ?? 0 };
  });
}

export class AdminService {
  private readonly attempts = new Map<string, LoginAttempt>();

  constructor(
    private readonly store: Store,
    private readonly config: Config
  ) {}

  get configured(): boolean {
    return Boolean(this.config.adminToken);
  }

  verifyToken(token: string): boolean {
    if (!this.config.adminToken) return false;
    const expected = Buffer.from(hashToken(token));
    const actual = Buffer.from(hashToken(this.config.adminToken));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  createCookie(): string | undefined {
    const key = this.cookieKey();
    if (!key) return undefined;
    const payload = String(Date.now() + ADMIN_TTL_MS);
    const signature = createHmac('sha256', key).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }

  verifyCookie(value: string | undefined): boolean {
    if (!value) return false;
    const key = this.cookieKey();
    if (!key) return false;
    const [payload, signature] = value.split('.');
    if (!payload || !signature) return false;
    const expiresAt = Number(payload);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
    const expected = createHmac('sha256', key).update(payload).digest('base64url');
    const actualBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    return (
      actualBuffer.length === expectedBuffer.length &&
      timingSafeEqual(actualBuffer, expectedBuffer)
    );
  }

  login(token: string, ip: string): string {
    if (!this.config.adminToken) {
      throw new HttpError(503, 'admin_disabled', 'Admin access is not configured');
    }
    this.assertLoginAllowed(ip);
    if (!this.verifyToken(token)) {
      this.recordFailure(ip);
      this.store.audit({ action: 'admin.login', result: 'failure' });
      throw new HttpError(401, 'invalid_admin_token', 'That admin token is not valid');
    }
    this.attempts.delete(ip);
    this.store.audit({ action: 'admin.login', result: 'success' });
    const cookie = this.createCookie();
    if (!cookie) throw new HttpError(503, 'admin_disabled', 'Admin access is not configured');
    return cookie;
  }

  overview(): AdminOverview {
    const now = Date.now();
    const days = 14;
    const since14 = new Date(now - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const since7 = new Date(now - 7 * 86_400_000).toISOString();
    const since24h = new Date(now - 86_400_000).toISOString();
    const users = this.store.listUsers();
    const owners = users.filter((user) => user.role === 'owner').length;
    const grantCounts = new Map(this.store.listServiceGrantCounts().map((row) => [row.service_id, row.count]));
    const serviceRecords = this.store.listServices();
    const serviceNames = new Map(serviceRecords.map((service) => [service.id, service.name]));
    const userNames = new Map(
      users.flatMap((user) => [
        [user.id, user.display_name] as const,
        [user.username, user.display_name] as const
      ])
    );
    const services = serviceRecords.map((service) => ({
      id: service.id,
      name: service.name,
      type: service.type,
      enabled: service.enabled,
      grants: grantCounts.get(service.id) ?? 0,
      createdAt: service.createdAt
    }));

    return {
      app: this.appInfo(),
      totals: {
        users: users.length,
        owners,
        members: users.length - owners,
        activeSessions: this.store.countActiveSessions(),
        services: this.store.countServices(),
        enabledServices: this.store.countEnabledServices(),
        grants: this.store.countGrants(),
        pushDevices: this.store.countPushSubscriptions(),
        notifications: this.store.countNotifications(),
        unreadNotifications: this.store.countUnreadNotificationsAll(),
        auditEvents: this.store.countAuditEvents(),
        failedLogins24h:
          this.store.countAuditSince(since24h, { action: 'auth.login', result: 'failure' }) +
          this.store.countAuditSince(since24h, { action: 'admin.login', result: 'failure' }),
        newUsers7d: this.store.countUsersCreatedSince(since7),
        integrationRequests: this.store.countIntegrationRequests(),
        pendingIntegrationRequests: this.store.countPendingIntegrationRequests()
      },
      signups: fillSeries(this.store.signupSeries(since14), since14, days),
      activity: fillSeries(this.store.auditSeries(since14), since14, days),
      services,
      recentActivity: this.store.listAudit(20).map((row) => {
        const targetLabel = this.auditTargetLabel(row.action, row.target, serviceNames, userNames);
        return {
          id: row.id,
          action: row.action,
          ...(row.target ? { target: row.target } : {}),
          ...(targetLabel ? { targetLabel } : {}),
          result: row.result,
          createdAt: row.created_at,
          ...(row.username ? { user: row.username } : {})
        };
      })
    };
  }

  listUsers(): AdminUserRow[] {
    return this.store.listUsersWithActivity().map((row) => ({
      user: toPublicUser(row),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ...(row.last_seen_at ? { lastSeenAt: row.last_seen_at } : {}),
      activeSessions: Number(row.active_sessions),
      serviceIds: this.store.listGrantedServiceIds(row.id)
    }));
  }

  listIntegrationRequests(): AdminIntegrationRequest[] {
    return this.store.listIntegrationRequests().map((row) => this.integrationRequestRow(row));
  }

  setIntegrationRequestStatus(id: string, status: IntegrationRequestStatus): AdminIntegrationRequest {
    const row = this.store.setIntegrationRequestStatus(id, status);
    if (!row) throw new HttpError(404, 'request_not_found', 'Integration request not found');
    this.store.audit({ action: 'admin.integration_request.status', target: id, result: 'success' });
    return this.integrationRequestRow(row);
  }

  async createUser(input: { username: string; displayName: string; password: string; role: Role }): Promise<AdminUserRow> {
    if (this.store.findUserByUsername(input.username)) {
      throw new HttpError(409, 'username_taken', 'That username is already in use');
    }
    const user = this.store.createUser({
      username: input.username,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
      role: input.role
    });
    this.store.audit({ action: 'admin.user.create', target: user.username, result: 'success' });
    return this.userRow(user.id);
  }

  setRole(id: string, role: Role): AdminUserRow {
    const target = this.findUser(id);
    if (target.role === 'owner' && role !== 'owner' && this.store.countOwners() <= 1) {
      throw new HttpError(400, 'last_owner', 'Create another owner before changing the last owner');
    }
    this.store.updateUserRole(id, role);
    this.store.audit({ action: 'admin.user.role', target: target.username, result: 'success' });
    return this.userRow(id);
  }

  setGrants(id: string, serviceIds: string[]): AdminUserRow {
    const target = this.findUser(id);
    if (target.role === 'owner') {
      throw new HttpError(400, 'owner_grants', 'The owner always has access to every service');
    }
    const known = new Set(this.store.listServices().map((service) => service.id));
    for (const serviceId of serviceIds) {
      if (!known.has(serviceId)) throw new HttpError(400, 'unknown_service', 'One of those services no longer exists');
    }
    this.store.setGrants(id, serviceIds);
    this.store.audit({ action: 'admin.user.grants', target: target.username, result: 'success' });
    return this.userRow(id);
  }

  async resetPassword(id: string, newPassword: string): Promise<void> {
    const target = this.findUser(id);
    this.store.updatePassword(id, await hashPassword(newPassword));
    this.store.deleteSessionsForUser(id);
    this.store.audit({ action: 'admin.user.password', target: target.username, result: 'success' });
  }

  revokeSessions(id: string): void {
    const target = this.findUser(id);
    this.store.deleteSessionsForUser(id);
    this.store.audit({ action: 'admin.user.sessions', target: target.username, result: 'success' });
  }

  deleteUser(id: string): void {
    const target = this.findUser(id);
    if (target.role === 'owner' && this.store.countOwners() <= 1) {
      throw new HttpError(400, 'last_owner', 'The last owner account cannot be deleted');
    }
    this.store.deleteSessionsForUser(id);
    this.store.deleteUser(id);
    this.store.audit({ action: 'admin.user.delete', target: target.username, result: 'success' });
  }

  private userRow(id: string): AdminUserRow {
    const row = this.store.findUserById(id);
    if (!row) throw new HttpError(404, 'user_not_found', 'User not found');
    return {
      user: toPublicUser(row),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      activeSessions: this.store.countSessionsForUser(id),
      serviceIds: this.store.listGrantedServiceIds(id)
    };
  }

  private integrationRequestRow(row: IntegrationRequestRow): AdminIntegrationRequest {
    return {
      id: row.id,
      message: row.message,
      ...(row.contact ? { contact: row.contact } : {}),
      status: row.status,
      createdAt: row.created_at,
      ...(row.handled_at ? { handledAt: row.handled_at } : {})
    };
  }

  private auditTargetLabel(
    action: string,
    target: string | null,
    serviceNames: Map<string, string>,
    userNames: Map<string, string>
  ): string | undefined {
    if (!target) return undefined;
    if (action === 'integration.request' || action.startsWith('admin.integration_request.')) {
      return 'Integration request';
    }
    if (action.startsWith('integration.request.')) {
      const [serviceId, requestId] = target.split(':');
      if (!serviceId) return target;
      const serviceName = serviceNames.get(serviceId);
      if (serviceName) return `${serviceName} request${requestId ? ` #${requestId}` : ''}`;
    }
    return serviceNames.get(target) ?? userNames.get(target) ?? target;
  }

  private findUser(id: string) {
    const user = this.store.findUserById(id);
    if (!user) throw new HttpError(404, 'user_not_found', 'User not found');
    return user;
  }

  private cookieKey(): Buffer | undefined {
    if (!this.config.adminToken) return undefined;
    return Buffer.from(hashToken(this.config.adminToken), 'hex');
  }

  private assertLoginAllowed(ip: string): void {
    const attempt = this.attempts.get(ip);
    if (!attempt) return;
    if (attempt.resetAt <= Date.now()) {
      this.attempts.delete(ip);
      return;
    }
    if (attempt.count >= ADMIN_MAX_FAILURES) {
      throw new HttpError(429, 'too_many_attempts', 'Too many admin sign-in attempts. Try again later.');
    }
  }

  private recordFailure(ip: string): void {
    const attempt = this.attempts.get(ip);
    if (!attempt || attempt.resetAt <= Date.now()) {
      this.attempts.set(ip, { count: 1, resetAt: Date.now() + ADMIN_WINDOW_MS });
      return;
    }
    attempt.count += 1;
  }

  private appInfo() {
    let databaseBytes = 0;
    try {
      databaseBytes = statSync(this.config.databasePath).size;
    } catch {
      // A fresh database may not exist yet.
    }
    return {
      version: APP_VERSION,
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      databaseBytes,
      memoryRssBytes: process.memoryUsage().rss
    };
  }
}
