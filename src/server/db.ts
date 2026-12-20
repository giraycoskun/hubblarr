import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { dirname } from 'node:path';
import { chmodSync, mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

const MIGRATIONS: string[] = [
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user_idx ON sessions(user_id);

  CREATE TABLE services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sonarr', 'radarr', 'qbittorrent', 'sabnzbd')),
    base_url TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE service_secrets (
    service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (service_id, name)
  );

  CREATE TABLE service_grants (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, service_id)
  );

  CREATE TABLE push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );
  CREATE INDEX push_user_idx ON push_subscriptions(user_id);

  CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target TEXT,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX audit_created_idx ON audit_log(created_at);
  `,
  `
  CREATE TABLE notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('library', 'health', 'test')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    url TEXT NOT NULL,
    read_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX notifications_user_created_idx ON notifications(user_id, created_at DESC);

  CREATE TABLE notification_preferences (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('library', 'health', 'test')),
    in_app INTEGER NOT NULL DEFAULT 1,
    push INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, category)
  );
  `,
  `
  CREATE TABLE services_new (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sonarr', 'radarr', 'qbittorrent', 'sabnzbd', 'seerr', 'bazarr', 'prowlarr')),
    base_url TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  INSERT INTO services_new (id, name, type, base_url, config_json, enabled, created_at, updated_at)
  SELECT id, name, type, base_url, config_json, enabled, created_at, updated_at FROM services;

  DROP TABLE services;
  ALTER TABLE services_new RENAME TO services;
  `,
  `
  CREATE TABLE services_new (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sonarr', 'radarr', 'qbittorrent', 'sabnzbd', 'seerr', 'bazarr', 'prowlarr', 'jellyfin')),
    base_url TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  INSERT INTO services_new (id, name, type, base_url, config_json, enabled, created_at, updated_at)
  SELECT id, name, type, base_url, config_json, enabled, created_at, updated_at FROM services;

  DROP TABLE services;
  ALTER TABLE services_new RENAME TO services;
  `,
  `
  CREATE TABLE services_new (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sonarr', 'radarr', 'qbittorrent', 'sabnzbd', 'seerr', 'bazarr', 'prowlarr', 'jellyfin', 'beszel')),
    base_url TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  INSERT INTO services_new (id, name, type, base_url, config_json, enabled, created_at, updated_at)
  SELECT id, name, type, base_url, config_json, enabled, created_at, updated_at FROM services;

  DROP TABLE services;
  ALTER TABLE services_new RENAME TO services;
  `,
  `
  CREATE TABLE integration_requests (
    id TEXT PRIMARY KEY,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled')),
    created_at TEXT NOT NULL,
    handled_at TEXT
  );
  CREATE INDEX integration_requests_status_created_idx
    ON integration_requests(status, created_at DESC);
  `,
  `
  ALTER TABLE integration_requests ADD COLUMN contact TEXT;
  `,
  `
  CREATE TABLE services_new (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sonarr', 'radarr', 'qbittorrent', 'sabnzbd', 'seerr', 'bazarr', 'prowlarr', 'jellyfin', 'beszel', 'uptime-kuma')),
    base_url TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  INSERT INTO services_new (id, name, type, base_url, config_json, enabled, created_at, updated_at)
  SELECT id, name, type, base_url, config_json, enabled, created_at, updated_at FROM services;

  DROP TABLE services;
  ALTER TABLE services_new RENAME TO services;
  `,
  `
  CREATE TABLE service_monitor_state (
    service_id TEXT PRIMARY KEY REFERENCES services(id) ON DELETE CASCADE,
    health_status TEXT NOT NULL DEFAULT 'unknown' CHECK (health_status IN ('ok', 'error', 'unknown')),
    health_message TEXT,
    health_checked_at TEXT,
    health_changed_at TEXT,
    library_snapshot TEXT,
    library_checked_at TEXT,
    updated_at TEXT NOT NULL
  );
  `,
  `
  CREATE TABLE notification_dedupe (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_key TEXT NOT NULL,
    origin TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, source_key)
  );
  CREATE INDEX notification_dedupe_created_idx ON notification_dedupe(created_at);
  `,
  `
  CREATE TABLE services_new (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sonarr', 'radarr', 'qbittorrent', 'sabnzbd', 'seerr', 'bazarr', 'prowlarr', 'jellyfin', 'beszel', 'uptime-kuma', 'audiobookshelf', 'grimmory')),
    base_url TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  INSERT INTO services_new (id, name, type, base_url, config_json, enabled, created_at, updated_at)
  SELECT id, name, type, base_url, config_json, enabled, created_at, updated_at FROM services;

  DROP TABLE services;
  ALTER TABLE services_new RENAME TO services;
  `
];

export class Db {
  readonly sqlite: DatabaseSyncType;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.sqlite = new DatabaseSync(path);
    if (path !== ':memory:') {
      try {
        chmodSync(path, 0o600);
      } catch {
        // Filesystems that do not support POSIX modes still work.
      }
    }
    this.sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  private migrate(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    const applied = this.sqlite.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as {
      version: number;
    }[];
    const current = new Set(applied.map((row) => row.version));
    this.sqlite.exec('PRAGMA foreign_keys = OFF;');
    try {
      for (let index = 0; index < MIGRATIONS.length; index++) {
        if (current.has(index + 1)) continue;
        this.sqlite.exec('BEGIN IMMEDIATE');
        try {
          this.sqlite.exec(MIGRATIONS[index]!);
          this.sqlite
            .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
            .run(index + 1, new Date().toISOString());
          this.sqlite.exec('COMMIT');
        } catch (error) {
          this.sqlite.exec('ROLLBACK');
          throw error;
        }
      }
    } finally {
      this.sqlite.exec('PRAGMA foreign_keys = ON;');
    }
  }

  get<T>(sql: string, ...params: unknown[]): T | undefined {
    return this.sqlite.prepare(sql).get(...(params as never[])) as T | undefined;
  }

  all<T>(sql: string, ...params: unknown[]): T[] {
    return this.sqlite.prepare(sql).all(...(params as never[])) as T[];
  }

  run(sql: string, ...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
    return this.sqlite.prepare(sql).run(...(params as never[]));
  }

  exec(sql: string): void {
    this.sqlite.exec(sql);
  }

  close(): void {
    this.sqlite.close();
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
