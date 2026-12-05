import type { Config } from './config';
import { hashPassword, hashToken, randomToken, verifyPassword } from './crypto';
import { HttpError } from './errors';
import type { PublicUser } from '../shared/types';
import { type Store, toPublicUser, type UserRow } from './store';

export const SESSION_COOKIE = 'hubblarr_session';
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
const REGISTRATION_MAX = 10;

interface LoginAttempt {
  count: number;
  resetAt: number;
}

export class AuthService {
  private readonly attempts = new Map<string, LoginAttempt>();
  private readonly registrations = new Map<string, LoginAttempt>();

  constructor(
    private readonly store: Store,
    private readonly config: Config
  ) {}

  async register(
    input: { username: string; displayName: string; password: string },
    context: { ip: string }
  ): Promise<{ user: PublicUser; sessionToken: string }> {
    this.assertRegistrationAllowed(context.ip);
    if (this.store.findUserByUsername(input.username)) {
      throw new HttpError(409, 'username_taken', 'That username is already in use');
    }
    const user = this.store.createUser({
      username: input.username,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
      role: 'member'
    });
    const serviceIds = this.store.listServices().map((service) => service.id);
    if (serviceIds.length) this.store.setGrants(user.id, serviceIds);
    this.recordRegistration(context.ip);
    this.store.audit({ userId: user.id, action: 'auth.register', result: 'success' });
    return { user: toPublicUser(user), sessionToken: this.createSession(user.id) };
  }

  async login(
    input: { username: string; password: string },
    context: { ip: string }
  ): Promise<{ user: PublicUser; sessionToken: string }> {
    const key = `${context.ip}:${input.username.toLowerCase()}`;
    this.assertNotRateLimited(key);
    const user = this.store.findUserByUsername(input.username);
    const valid = user ? await verifyPassword(input.password, user.password_hash) : false;
    if (!user || !valid) {
      this.recordFailure(key);
      this.store.audit({ action: 'auth.login', target: input.username, result: 'failure' });
      throw new HttpError(401, 'invalid_credentials', 'Incorrect username or password');
    }
    this.attempts.delete(key);
    this.store.audit({ userId: user.id, action: 'auth.login', result: 'success' });
    return { user: toPublicUser(user), sessionToken: this.createSession(user.id) };
  }

  authenticate(token: string | undefined): { user: PublicUser; tokenHash: string } | undefined {
    if (!token) return undefined;
    const tokenHash = hashToken(token);
    const found = this.store.findSession(tokenHash);
    if (!found) return undefined;
    const lastSeen = new Date(found.session.last_seen_at).getTime();
    if (Date.now() - lastSeen > 5 * 60 * 1000) this.store.touchSession(found.session.id);
    return { user: toPublicUser(found.user), tokenHash };
  }

  logout(token: string | undefined): void {
    if (token) this.store.deleteSessionByHash(hashToken(token));
  }

  async changePassword(user: PublicUser, currentPassword: string, newPassword: string): Promise<void> {
    const row = this.store.findUserById(user.id);
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      throw new HttpError(400, 'invalid_password', 'Current password is incorrect');
    }
    this.store.updatePassword(user.id, await hashPassword(newPassword));
    this.store.audit({ userId: user.id, action: 'auth.password_change', result: 'success' });
  }

  /** Session token is returned to the caller, which sets the cookie. */
  createSessionFor(userId: string): string {
    return this.createSession(userId);
  }

  private createSession(userId: string): string {
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + this.config.sessionTtlDays * 24 * 60 * 60 * 1000).toISOString();
    this.store.createSession({ userId, tokenHash: hashToken(token), expiresAt });
    return token;
  }

  private assertRegistrationAllowed(ip: string): void {
    const attempt = this.registrations.get(ip);
    if (!attempt) return;
    if (attempt.resetAt <= Date.now()) {
      this.registrations.delete(ip);
      return;
    }
    if (attempt.count >= REGISTRATION_MAX) {
      throw new HttpError(429, 'too_many_signups', 'Too many accounts were created from this address. Try again later.');
    }
  }

  private recordRegistration(ip: string): void {
    const attempt = this.registrations.get(ip);
    if (!attempt || attempt.resetAt <= Date.now()) {
      this.registrations.set(ip, { count: 1, resetAt: Date.now() + REGISTRATION_WINDOW_MS });
      return;
    }
    attempt.count += 1;
  }

  private assertNotRateLimited(key: string): void {
    const attempt = this.attempts.get(key);
    if (!attempt) return;
    if (attempt.resetAt <= Date.now()) {
      this.attempts.delete(key);
      return;
    }
    if (attempt.count >= LOGIN_MAX_FAILURES) {
      throw new HttpError(429, 'too_many_attempts', 'Too many sign-in attempts. Try again later.');
    }
  }

  private recordFailure(key: string): void {
    const attempt = this.attempts.get(key);
    if (!attempt || attempt.resetAt <= Date.now()) {
      this.attempts.set(key, { count: 1, resetAt: Date.now() + LOGIN_WINDOW_MS });
      return;
    }
    attempt.count += 1;
  }
}

export function assertOwner(user: PublicUser): void {
  if (user.role !== 'owner') throw new HttpError(403, 'forbidden', 'Only the owner can do that');
}

export function assertUserRow(value: UserRow | undefined): UserRow {
  if (!value) throw new HttpError(401, 'unauthorized', 'Sign in required');
  return value;
}
