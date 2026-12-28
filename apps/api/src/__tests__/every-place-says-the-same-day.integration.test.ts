import { NewCalendarLink } from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sure } from './same-counts/doings.js';
import { fileOf } from './same-counts/places.js';
import { againNow, itIs, serverStandsIn, SERVERS } from './same-day/clock.js';
import {
  assignPath,
  assignToGroup,
  enrolmentPath,
  fixed,
  join,
  newCourse,
  newGroup,
  openCompany,
} from './same-day/company.js';
import {
  ACCESS_PLACES,
  accessEndsOn,
  type Asked,
  DUE_PLACES,
  PATH_PLACES,
  remindersNow,
} from './same-day/due-places.js';
import { DAY, DAY_AFTER, DAY_BEFORE, endOf } from './same-day/truth.js';

/*
 * One learner has a course for each way a due date is given, all due on the same day. Every place
 * that says a day has to say that one, wherever the server and its database stand.
 */

const BY_HAND = 'Given by hand';
const BY_RULE = 'Given by a rule';
const AFTER = 'Given after another';

/** The first minutes of a year in Auckland, and still the day before in UTC. */
const OPENED = '2026-12-31T11:05:00.000Z';

let asked: Asked;
let closing: string;

beforeAll(async () => {
  const c = await openCompany(OPENED, ['Hana']);
  const learner = c.person('Hana');
  const group = await newGroup(c, 'Crew');
  await join(c, group, learner);
  const courses = {
    [BY_HAND]: await newCourse(c, BY_HAND),
    [BY_RULE]: await newCourse(c, BY_RULE),
    [AFTER]: await newCourse(c, AFTER),
  };
  const due = fixed(endOf(DAY));
  await sure(c.admin, 'put', enrolmentPath(courses[BY_HAND], learner), { due });
  await assignToGroup(c, courses[BY_RULE], group, due);
  const first = await newCourse(c, 'Comes first');
  const target = { kind: 'course', afterCourseId: first };
  await sure(c.admin, 'post', `/courses/${courses[AFTER]}/enrolment-rules`, { target, due });
  await sure(c.admin, 'put', enrolmentPath(first, learner));
  const mark = { day: '2026-12-30', reason: 'Seen in class' };
  await sure(c.admin, 'put', `${enrolmentPath(first, learner)}/completion`, mark);

  const pathCourse = await newCourse(c, 'In a path');
  const path = await assignPath(c, pathCourse, group, due);
  closing = await newCourse(c, 'Closes');
  await sure(c.admin, 'put', enrolmentPath(closing, learner));

  const link = await sure(learner, 'post', '/me/calendar-link', { replaces: null });
  const key = /calendar\/([\w-]+)\.ics$/.exec(NewCalendarLink.parse(link).url)?.[1];
  asked = { c, learner, courses, path, pathCourse, calendar: `/calendar/${key}` };
  await accessEndsOn(asked, closing, endOf(DAY));
}, 120_000);
afterAll(async () => {
  againNow();
  await asked.c.close();
});

describe.each(SERVERS)('on a server in %s', (zone) => {
  beforeAll(() => serverStandsIn(asked.c, zone));

  it.each(Object.entries(DUE_PLACES))('%s says the due day of each course', async (_, daysIn) => {
    expect(await daysIn(asked)).toEqual({ [BY_HAND]: DAY, [BY_RULE]: DAY, [AFTER]: DAY });
  });

  it.each(Object.entries(PATH_PLACES))('%s says the day the path is due', async (_, dayIn) => {
    expect(await dayIn(asked)).toBe(DAY);
  });

  it.each(Object.entries(ACCESS_PLACES))('%s says the last day of access', async (_, dayIn) => {
    expect(await dayIn(asked, closing)).toBe(DAY);
  });
});

describe.each(SERVERS)('the file of the audit log, on a server in %s', (zone) => {
  beforeAll(() => serverStandsIn(asked.c, zone));

  /** The records of one day in Auckland, as the page asks for it there. */
  const recordsOf = (from: string, to: string) =>
    fileOf(asked.c.admin, '/audit-events/export', { from, to });

  it('has the records of the day that is asked for, with their times in UTC', async () => {
    const newYear = await recordsOf('2026-12-31T11:00:00.000Z', '2027-01-01T11:00:00.000Z');
    expect(newYear.length).toBeGreaterThan(0);
    for (const record of newYear) {
      expect(record['Time (UTC)']).toMatch(/^2026-12-31T11:05:00\.\d+Z$/);
    }
    expect(await recordsOf('2026-12-30T11:00:00.000Z', '2026-12-31T11:00:00.000Z')).toEqual([]);
  });
});

/** A reminder is for a day in UTC: the one before the due day, and the one after it. */
describe.each(SERVERS)('a reminder, on a server in %s', (zone) => {
  const longAgo = new Date('2026-12-31T00:00:00.000Z');
  beforeAll(() => serverStandsIn(asked.c, zone));

  it.each([
    ['no word', `${DAY_BEFORE.replace('11', '10')}T23:59:58.000Z`, []],
    ['tomorrow', `${DAY_BEFORE}T00:00:01.000Z`, ['Due tomorrow']],
    ['tomorrow', `${DAY_BEFORE}T23:59:58.000Z`, ['Due tomorrow']],
    ['yesterday', `${DAY_AFTER}T00:00:01.000Z`, ['Was due yesterday']],
  ])('says %s at %s', async (_, at, words) => {
    itIs(at);
    const texts = await remindersNow(asked, longAgo);
    expect(texts).toHaveLength(words.length);
    for (const [index, word] of words.entries()) {
      for (const title of [BY_HAND, BY_RULE, AFTER]) {
        expect(texts[index]).toContain(`${title}\n${word} · January 12, 2027`);
      }
    }
  });
});
