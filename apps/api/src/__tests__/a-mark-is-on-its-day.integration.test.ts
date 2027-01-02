import { type LearningSummary, type MyLearningSummary } from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sure } from './same-counts/doings.js';
import { read } from './same-counts/places.js';
import { againNow, itIs, serverStandsIn, SERVERS } from './same-day/clock.js';
import {
  assignPath,
  type Company,
  enrolmentPath,
  join,
  newCourse,
  newGroup,
  openCompany,
} from './same-day/company.js';
import { MARK_PLACES, type Marked } from './same-day/mark-places.js';
import { type Night, nameOf, NIGHTS } from './same-day/truth.js';

/*
 * An admin near midnight marks a course as completed "today". What the day is there can be another
 * day in UTC. The docs promise that the course counts on the day it was marked for, so every place
 * has to say that day, right then and from then on.
 */

const DAY_MS = 86_400_000;
const REASON = 'Seen in class';
const plus = (at: string, ms: number): string => new Date(Date.parse(at) + ms).toISOString();
const monthOf = (day: string): string => day.slice(0, 'YYYY-MM'.length);

let c: Company;
const marked = new Map<Night, Marked>();
const last = NIGHTS.at(-1) as Night;

const markOf = ({ learner, courseId }: Marked, day: string) =>
  c.admin.call('put', `${enrolmentPath(courseId, learner)}/completion`, { day, reason: REASON });

const monthsOf = async (learner: Marked['learner']) => {
  const { months } = await read<MyLearningSummary>(learner, '/me/progress/summary');
  return Object.fromEntries(months.map(({ month, completed }) => [month, completed]));
};
const allOf = (months: Record<string, number>) =>
  Object.values(months).reduce((sum, count) => sum + count, 0);

const numbersNow = () => read<LearningSummary>(c.admin, '/progress/summary', { days: '7' });

/** What the month chart and the numbers of the company said a moment after each mark. */
const saidThen = new Map<Night, { months: Record<string, number>; completed: number }>();
/** What Analytics says days later, read at these times. A day of it ends when it is read. */
const READ_AT = ['00:30', '09:30', '10:30', '11:30', '23:30'];
const readLater = new Map<string, LearningSummary>();
const AROUND_NEW_YEAR = NIGHTS.slice(0, 5);

async function markAt(night: Night): Promise<void> {
  itIs(night.at);
  const learner = c.person(nameOf(night));
  const courseId = await newCourse(c, `Course of ${nameOf(night)}`);
  const group = await newGroup(c, nameOf(night));
  await join(c, group, learner);
  const path = await assignPath(c, courseId, group, { kind: 'none' });
  await sure(c.admin, 'put', enrolmentPath(courseId, learner));
  const one = { c, learner, courseId, path };
  marked.set(night, one);
  const { status } = await markOf(one, night.here);
  expect(status, nameOf(night)).toBe(200);
  itIs(plus(night.at, 1000));
  const { completed } = (await numbersNow()).figures;
  saidThen.set(night, { months: await monthsOf(learner), completed });
}

// In the order of time: the numbers are kept for a minute, which a clock that goes back confuses.
beforeAll(async () => {
  c = await openCompany('2026-12-31T09:00:00.000Z', NIGHTS.map(nameOf));
  for (const night of AROUND_NEW_YEAR) {
    await markAt(night);
  }
  for (const time of READ_AT) {
    itIs(`2027-01-04T${time}:00.000Z`);
    readLater.set(time, await numbersNow());
  }
  for (const night of NIGHTS.slice(AROUND_NEW_YEAR.length)) {
    await markAt(night);
  }
}, 120_000);
afterAll(async () => {
  againNow();
  await c.close();
});

describe.each(SERVERS)('on a server in %s', (zone) => {
  beforeAll(async () => {
    itIs(plus(last.at, DAY_MS));
    await serverStandsIn(c, zone);
  });

  describe.each(Object.entries(MARK_PLACES))('%s', (_, dayIn) => {
    it.each(NIGHTS.map((night) => [nameOf(night), night] as const))(
      'says the day that was marked in %s',
      async (_name, night) => {
        expect(await dayIn(marked.get(night) as Marked)).toBe(night.here);
      },
    );
  });
});

describe('the month chart of a learner', () => {
  it.each(NIGHTS.map((night) => [nameOf(night), night] as const))(
    'counts the course at once when it is marked in %s',
    (_, night) => {
      const months = saidThen.get(night)?.months ?? {};
      expect(allOf(months)).toBe(1);
      expect(months[monthOf(night.here)]).toBe(1);
    },
  );

  it.each(NIGHTS.map((night) => [nameOf(night), night] as const))(
    'has the course in the month of the day that was marked in %s',
    async (_, night) => {
      itIs(plus(night.at, 2 * DAY_MS));
      const months = await monthsOf((marked.get(night) as Marked).learner);
      expect(allOf(months)).toBe(1);
      expect(months[monthOf(night.here)]).toBe(1);
    },
  );
});

describe('the days of Analytics', () => {
  it.each(NIGHTS.map((night) => [nameOf(night), night] as const))(
    'count a course at once when it is marked in %s',
    (_, night) => {
      const week = NIGHTS.filter(({ at }) => at <= night.at && at > plus(night.at, -7 * DAY_MS));
      expect(saidThen.get(night)?.completed).toBe(week.length);
    },
  );

  it.each(READ_AT)('have each course on the day it was marked for, read at %s', (time) => {
    const { daily, figures } = readLater.get(time) as LearningSummary;
    expect(figures.completed).toBe(AROUND_NEW_YEAR.length);
    // Whenever the page is read, one of its days has ten in the morning UTC of the marked day.
    const expected = daily.map(({ to }) => {
      const has = (at: string) => at >= plus(to, -DAY_MS) && at < to;
      return AROUND_NEW_YEAR.filter(({ here }) => has(`${here}T10:00:00.000Z`)).length;
    });
    expect(daily.map(({ completed }) => completed)).toEqual(expected);
  });
});

describe('a day that has not begun anywhere', () => {
  it('is not marked, also where the day is furthest ahead', async () => {
    const [night] = NIGHTS;
    itIs(night.at);
    const learner = c.person(nameOf(night));
    const courseId = await newCourse(c, 'Not done yet');
    await sure(c.admin, 'put', enrolmentPath(courseId, learner));
    const { status } = await markOf({ c, learner, courseId, path: '' }, '2027-01-02');
    expect(status).toBe(400);
  });
});
