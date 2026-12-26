import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkMark, dayOf } from '../model';

const NOON = new Date(2026, 11, 5, 12);
const REASON = 'Attended the class';

beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('what is typed to mark somebody as complete', () => {
  it('has the calendar day of the reader', () => {
    expect(dayOf(new Date(2026, 0, 2, 23, 59))).toBe('2026-01-02');
    expect(dayOf(new Date(2026, 0, 2, 0, 1))).toBe('2026-01-02');
  });

  it('is sent without the spaces around the reason', () => {
    const { mark } = checkMark({ day: '2026-12-05', reason: `  ${REASON} ` });
    expect(mark).toEqual({ day: '2026-12-05', reason: REASON });
  });

  it.each([
    ['2026-12-06', REASON, { day: true, reason: false }],
    ['', REASON, { day: true, reason: false }],
    ['0026-12-01', REASON, { day: true, reason: false }],
    ['2026-12-01', '   ', { day: false, reason: true }],
    ['2026-12-01', 'x'.repeat(201), { day: false, reason: true }],
    ['', '', { day: true, reason: true }],
  ])('with "%s" and "%.20s" is not sent', (day, reason, wrong) => {
    expect(checkMark({ day, reason })).toEqual({ mark: null, wrong });
  });
});
