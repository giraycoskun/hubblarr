import { randomUUID } from 'node:crypto';
import type { MediaKind } from '../../shared/types';

interface LookupEntry {
  serviceId: string;
  kind: MediaKind;
  raw: Record<string, unknown>;
  expiresAt: number;
}

const entries = new Map<string, LookupEntry>();
const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 500;

function sweep(): void {
  const now = Date.now();
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(key);
  }
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

export function rememberLookup(
  serviceId: string,
  kind: MediaKind,
  raw: Record<string, unknown>
): string {
  sweep();
  const id = randomUUID();
  entries.set(id, { serviceId, kind, raw, expiresAt: Date.now() + TTL_MS });
  return id;
}

export function recallLookup(id: string, serviceId: string): { kind: MediaKind; raw: Record<string, unknown> } {
  const entry = entries.get(id);
  if (!entry || entry.serviceId !== serviceId || entry.expiresAt <= Date.now()) {
    throw new Error('That search result expired. Search again.');
  }
  return { kind: entry.kind, raw: entry.raw };
}

export function clearLookupCache(): void {
  entries.clear();
}
