import { describe, expect, it, vi } from 'vitest';
import { dueText } from '../due-copy';
import { dueAtOf, dueOf, draftOf, NO_DUE } from '../model';

const NOON = new Date('2027-01-12T12:00:00.000Z');
const AT = '2027-01-12T23:59:59.000Z';
const on = { ...NO_DUE, on: true };

describe('the day something is due', () => {
  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])('is the one it was given in %s', (zone) => {
    vi.stubEnv('TZ', zone);
    expect(dueText(dueAtOf(AT))).toBe('Due 12 Jan 2027');
    vi.unstubAllEnvs();
  });
});

describe('a due date someone fills in', () => {
  it('is none until the box is ticked', () => {
    expect(dueOf({ ...NO_DUE, date: '2027-01-12' }, NOON)).toEqual({ kind: 'none' });
  });

  it('lasts until the end of its day, so today can be chosen and yesterday not', () => {
    expect(dueOf({ ...on, date: '2027-01-12' }, NOON)).toEqual({ kind: 'fixed', at: AT });
    expect(dueOf({ ...on, date: '2027-01-11' }, NOON)).toBeNull();
    expect(dueOf(on, NOON)).toBeNull();
  });

  it.each(['', '0', '1.5', '3651', 'ten'])('takes no such number of days: "%s"', (days) => {
    expect(dueOf({ ...on, kind: 'relative', days })).toBeNull();
  });

  it('comes back as it was saved', () => {
    for (const due of [{ kind: 'none' }, dueAtOf(AT), { kind: 'relative', days: 14 }] as const) {
      expect(dueOf(draftOf(due), NOON)).toEqual(due);
    }
  });
});

it('is said in a few words, and not at all when there is none', () => {
  expect(dueText(dueAtOf(AT))).toBe('Due 12 Jan 2027');
  expect(dueText({ kind: 'relative', days: 1 })).toBe('Due 1 day after each person gets it');
  expect(dueText({ kind: 'none' })).toBeNull();
});
