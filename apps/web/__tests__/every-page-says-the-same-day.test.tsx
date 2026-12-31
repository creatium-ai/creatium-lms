import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessWords, closedWords } from '../app/(learner)/_courses/access';
import { DueDay } from '../app/(learner)/_courses/DueDay';
import { DueDate } from '../app/(learner)/_courses/LocalDate';
import { ownDue } from '../app/(learner)/_courses/path-groups';
import { totalsOf } from '../app/(learner)/_learning/totals';
import { briefDate, readableDate } from '../app/admin/(shell)/courses/_course/model';
import { dueOn, dueText } from '../app/admin/(shell)/courses/_due/due-copy';
import { dueAtOf, dueOf, draftOf, NO_DUE } from '../app/admin/(shell)/courses/_due/model';
import { endWords } from '../app/admin/(shell)/courses/_learners/dates-copy';
import { endDraftOf } from '../app/admin/(shell)/courses/_learners/end-model';
import { byDay } from '../app/admin/(shell)/settings/audit-log/_copy/days';
import { detailLines } from '../app/admin/(shell)/settings/audit-log/_copy/details';
import { toDays, toTimes } from '../app/admin/(shell)/settings/audit-log/_state/dates';

/*
 * What `docs/course-due-dates.md` and `docs/audit-log.md` promise, for readers in these places: a
 * chosen day is that day on every screen, and a record of the audit log stands, and is found, under
 * its day on the reader's own clock.
 */

const PLACES = [
  'Pacific/Kiritimati',
  'Pacific/Auckland',
  'UTC',
  'America/New_York',
  'Pacific/Honolulu',
];

const DAY = '2027-01-12';
const NOW = '2027-01-02T10:00:00.000Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** The moment the form sends when somebody picks the day. */
function chosen(date = DAY): string {
  const due = dueOf({ ...NO_DUE, on: true, date });
  if (due?.kind !== 'fixed') {
    throw new Error('the form takes the day');
  }
  return due.at;
}

const shown = (page: ReactElement): string => render(page).container.textContent;
const audited = (to: string) =>
  detailLines(
    {
      action: 'enrolment.end_changed',
      target: { type: 'person', id: '', name: null },
      details: { from: 'none', to },
    } as unknown as Parameters<typeof detailLines>[0],
    {},
  ).join(' ');

/** Each place with a due day or the end of access, and its words for the day. */
const SAYS: Record<string, [string, (at: string) => string]> = {
  'the due date of a course, to its learner': ['Jan 12', (at) => shown(<DueDate iso={at} />)],
  'the page of a course and a path': [
    'Due January 12',
    (at) => shown(<DueDay due={{ at, overdue: false }} />),
  ],
  'the list of learners': ['12 Jan', (at) => briefDate(at)],
  'the dialog of a learner': ['12 Jan 2027', readableDate],
  'the due date in a row': ['Due 12 Jan 2027', dueOn],
  'the due date of a group': ['Due 12 Jan 2027', (at) => dueText(dueAtOf(at)) ?? ''],
  'the end of access, to the admin': ['Access ends 12 Jan 2027', (at) => endWords(at, false)],
  'the end of access, to the learner': [
    'Open until Jan 12, 2027',
    (at) => accessWords({ endsAt: at, ended: false }),
  ],
  'the end of access in the audit log': ['12 Jan 2027', (at) => audited(at.slice(0, DAY.length))],
};

describe.each(PLACES)('a day chosen in %s', (place) => {
  beforeEach(() => {
    vi.stubEnv('TZ', place);
  });

  it.each(Object.entries(SAYS))('is the same day in %s', (_, [words, says]) => {
    expect(says(chosen())).toContain(words);
  });

  it('is in the field again when the form is opened', () => {
    expect(draftOf(dueAtOf(chosen())).date).toBe(DAY);
    expect(endDraftOf(chosen()).date).toBe(DAY);
  });

  it('can be chosen until it ends at midnight UTC, and only then is late', () => {
    const at = chosen();
    vi.setSystemTime(new Date(`${DAY}T23:59:58.000Z`));
    expect(dueOf({ ...NO_DUE, on: true, date: DAY })).not.toBeNull();
    expect(ownDue(at, false)?.overdue).toBe(false);
    vi.setSystemTime(new Date('2027-01-13T00:00:01.000Z'));
    expect(dueOf({ ...NO_DUE, on: true, date: DAY })).toBeNull();
    expect(ownDue(at, false)?.overdue).toBe(true);
    expect(closedWords(`${DAY}T23:59:59.000Z`)).toContain('ended on Jan 12.');
  });

  it('is no other month in the chart of the learner, whose months are in UTC', () => {
    const months = ['2026-12', '2027-01'].map((month) => ({ month, completed: 1 }));
    const courses = { total: 2, notStarted: 0, inProgress: 0, completed: 2 };
    const summary = { asOf: NOW, courses, reopened: 0, dueSoon: 0, timeSpentSeconds: 0 };
    const { months: drawn } = totalsOf({ ...summary, months, recent: [] });
    expect(drawn.map(({ label }) => label)).toEqual(['Dec', 'Jan']);
  });
});

const HOUR = 3_600_000;

/** Days whose nights matter: a new year, and both changes of the clocks in New York and Auckland. */
const DAYS = [
  '2026-12-31',
  '2027-01-01',
  '2027-03-14',
  '2027-04-04',
  '2027-09-26',
  '2027-11-07',
] as const;

describe.each(PLACES)('a day of the audit log, read in %s', (place) => {
  beforeEach(() => {
    vi.stubEnv('TZ', place);
  });

  it.each(DAYS)('%s finds exactly the records that stand under it', (day) => {
    const { from, to } = toTimes({ start: day, end: day });
    // Every quarter of an hour from two days before it to two days after.
    const start = Date.parse(`${day}T00:00:00.000Z`) - 48 * HOUR;
    const records = Array.from({ length: 5 * 24 * 4 }, (_, quarter) => ({
      at: new Date(start + (quarter * HOUR) / 4).toISOString(),
    }));
    const under = byDay(records, 'reader').find(({ key }) => key === day)?.records;
    expect(records.filter(({ at }) => at >= from && at < to)).toEqual(under);
    expect(toDays(from, to)).toEqual({ start: day, end: day });
  });
});
