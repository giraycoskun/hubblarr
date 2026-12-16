import { describe, expect, it } from 'vitest';
import { isUnreleased } from '../src/shared/format';

describe('calendar release classification', () => {
  it('labels file-less entries unreleased until their date passes', () => {
    const now = new Date(2026, 11, 16, 12, 0, 0);

    expect(isUnreleased('2026-12-16', false, now)).toBe(true);
    expect(isUnreleased('2026-12-17', false, now)).toBe(true);
    expect(isUnreleased('2026-12-15', false, now)).toBe(false);
    expect(isUnreleased('2026-12-15', true, now)).toBe(false);
    expect(isUnreleased('2026-12-17', true, now)).toBe(false);

    const future = new Date(now.getTime() + 3_600_000).toISOString();
    const past = new Date(now.getTime() - 3_600_000).toISOString();
    expect(isUnreleased(future, false, now)).toBe(true);
    expect(isUnreleased(past, false, now)).toBe(false);
  });
});
