import type { Config } from './config';
import { timingSafeEqual } from 'node:crypto';
import { hashPassword, hashToken, randomToken, verifyPassword } from './crypto';
import { HttpError } from './errors';
import type { PublicUser } from '../shared/types';
import { type Store, toPublicUser, type UserRow } from './store';

export const SESSION_COOKIE = 'hubblarr_session';
const SETUP_TOKEN_KEY = 'setup_token_hash';
const SETUP_TOKEN_CIPHERTEXT_KEY = 'setup_token_ciphertext';
const SETUP_TOKEN_EXPIRES_KEY = 'setup_token_expires_at';
const SETUP_TOKEN_AAD = 'hubblarr-setup-token';
const SETUP_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

interface LoginAttempt {
  count: number;
  resetAt: number;
}

export class AuthService {
  private readonly attempts = new Map<string, LoginAttempt>();

  constructor(
    private readonly store: Store,
    private readonly config: Config
  ) {}

  /** Returns the active token, creating one only when none exists or it expired. */
  ensureSetupToken(): string | undefined {
    if (this.store.countUsers() > 0) return undefined;
    if (this.config.setupToken) return this.config.setupToken;
    const existing = this.readSetupToken();
    if (existing) return existing;
    return this.rotateSetupToken();
  }

  /** Returns the active token without creating or replacing one. */
  getSetupToken(): string | undefined {
    if (this.store.countUsers() > 0) return undefined;
    if (this.config.setupToken) return this.config.setupToken;
    return this.readSetupToken();
  }

  /** Replaces any pending generated token with a fresh one. */
  rotateSetupToken(): string | undefined {
    if (this.store.countUsers() > 0) return undefined;
    if (this.config.setupToken) return undefined;
    const token = randomToken(24);
    this.store.setSetting(SETUP_TOKEN_KEY, hashToken(token));
    this.store.setSetting(SETUP_TOKEN_CIPHERTEXT_KEY, this.store.box.encrypt(token, SETUP_TOKEN_AAD));
    this.store.setSetting(SETUP_TOKEN_EXPIRES_KEY, new Date(Date.now() + SETUP_TOKEN_TTL_MS).toISOString());
    return token;
  }

  private readSetupToken(): string | undefined {
    const hash = this.store.getSetting(SETUP_TOKEN_KEY);
    const ciphertext = this.store.getSetting(SETUP_TOKEN_CIPHERTEXT_KEY);
    const expiresAt = this.store.getSetting(SETUP_TOKEN_EXPIRES_KEY);
    if (!hash || !ciphertext || !expiresAt) return undefined;
    if (new Date(expiresAt).getTime() <= Date.now()) return undefined;
    try {
      const token = this.store.box.decrypt(ciphertext, SETUP_TOKEN_AAD);
      return hashToken(token) === hash ? token : undefined;
    } catch {
      return undefined;
    }
  }

  async setup(input: {
    token: string;
    username: string;
    displayName: string;
    password: string;
  }): Promise<{ user: PublicUser; sessionToken: string }> {
    if (this.store.countUsers() > 0) {
      throw new HttpError(409, 'setup_complete', 'Hubblarr is already set up');
    }
    if (!this.validSetupToken(input.token)) {
      throw new HttpError(403, 'invalid_setup_token', 'That setup token is not valid or has expired');
    }
    const passwordHash = await hashPassword(input.password);
    const user = this.store.createUser({
      username: input.username,
      displayName: input.displayName,
      passwordHash,
      role: 'owner'
    });
    this.store.deleteSetting(SETUP_TOKEN_KEY);
    this.store.deleteSetting(SETUP_TOKEN_CIPHERTEXT_KEY);
    this.store.deleteSetting(SETUP_TOKEN_EXPIRES_KEY);
    this.store.audit({ userId: user.id, action: 'auth.setup', result: 'success' });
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

  private validSetupToken(token: string): boolean {
    if (this.config.setupToken) {
      return timingSafeEqual(Buffer.from(hashToken(token)), Buffer.from(hashToken(this.config.setupToken)));
    }
    const stored = this.store.getSetting(SETUP_TOKEN_KEY);
    const expiresAt = this.store.getSetting(SETUP_TOKEN_EXPIRES_KEY);
    if (!stored || !expiresAt) return false;
    if (new Date(expiresAt).getTime() <= Date.now()) return false;
    return hashToken(token) === stored;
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
