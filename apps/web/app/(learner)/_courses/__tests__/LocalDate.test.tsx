import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalDate } from '../LocalDate';

type Look = Omit<Parameters<typeof LocalDate>[0], 'iso'>;
const NEW_YEAR = '2026-12-31T20:00:00.000Z';
const said = (iso: string, look: Look = {}): string | null =>
  render(<LocalDate iso={iso} {...look} />).container.textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:00:00.000Z') });
  vi.stubEnv('TZ', 'Asia/Kolkata');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('a date on a page', () => {
  it('is the day of the reader, with its year', () => {
    expect(said('2026-11-02T20:00:00.000Z')).toBe('Nov 3, 2026');
  });

  it('leaves out this year when it is short, and keeps another one', () => {
    expect(said('2026-11-02T10:00:00.000Z', { short: true })).toBe('Nov 2');
    expect(said('2027-01-12T10:00:00.000Z', { short: true })).toBe('Jan 12, 2027');
    // Already the next year where the reader is.
    expect(said(NEW_YEAR, { short: true })).toBe('Jan 1, 2027');
  });

  it('has the day first in the admin area', () => {
    expect(said('2026-11-02T10:00:00.000Z', { dayFirst: true })).toBe('2 Nov 2026');
    expect(said('2026-11-02T10:00:00.000Z', { short: true, dayFirst: true })).toBe('2 Nov');
  });

  it('is a day of the calendar as it stands, wherever the reader is', () => {
    for (const zone of ['Asia/Kolkata', 'Pacific/Honolulu']) {
      vi.stubEnv('TZ', zone);
      expect(said('2026-12-26')).toBe('Dec 26, 2026');
      expect(said('2026-12-26', { short: true })).toBe('Dec 26');
    }
  });

  it('is the month first where it is short', () => {
    expect(said('2026-12-05T10:00:00.000Z', { short: true })).toBe('Dec 5');
    expect(said('2027-12-05T10:00:00.000Z', { short: true })).toBe('Dec 5, 2027');
  });
});
