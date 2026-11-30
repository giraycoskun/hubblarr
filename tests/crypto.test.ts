import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hashPassword, SecretBox, verifyPassword } from '../src/server/crypto';

describe('password hashing', () => {
  it('accepts the correct password and rejects a different one', async () => {
    const hash = await hashPassword('correct-horse-battery');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('correct-horse-battery', hash)).toBe(true);
    expect(await verifyPassword('correct-horse-batterY', hash)).toBe(false);
  });

  it('uses a random salt for every hash', async () => {
    const first = await hashPassword('same-password');
    const second = await hashPassword('same-password');
    expect(first).not.toBe(second);
  });

  it('rejects malformed stored hashes', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });
});

describe('SecretBox', () => {
  it('round-trips values bound to their AAD', () => {
    const box = new SecretBox(randomBytes(32));
    const encrypted = box.encrypt('super-secret', 'service:api_key');
    expect(encrypted).not.toContain('super-secret');
    expect(box.decrypt(encrypted, 'service:api_key')).toBe('super-secret');
  });

  it('rejects tampered ciphertext and a different AAD', () => {
    const box = new SecretBox(randomBytes(32));
    const encrypted = box.encrypt('super-secret', 'a');
    expect(() => box.decrypt(encrypted, 'b')).toThrow();
    const parts = encrypted.split('.');
    const last = parts[3]!;
    parts[3] = last.slice(0, -2) + (last.endsWith('AA') ? 'BB' : 'AA');
    expect(() => box.decrypt(parts.join('.'), 'a')).toThrow();
  });
});
