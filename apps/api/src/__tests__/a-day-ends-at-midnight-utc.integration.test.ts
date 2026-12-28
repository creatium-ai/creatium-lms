import { type MyCourse, type MyLearningSummary, type MyPath } from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sure } from './same-counts/doings.js';
import { read } from './same-counts/places.js';
import { againNow, itIs, serverStandsIn, SERVERS } from './same-day/clock.js';
import {
  assignPath,
  assignToGroup,
  type Company,
  enrolmentPath,
  fixed,
  join,
  newCourse,
  newGroup,
  openCompany,
} from './same-day/company.js';
import { type Ending, SAYS_CLOSED, SAYS_LATE } from './same-day/late-places.js';
import { DAY, endOf, JUST_AFTER, LAST_MOMENT, nameOf, NIGHTS } from './same-day/truth.js';

/*
 * A due day and the last day of access end at midnight UTC: for every place in the same second, and
 * wherever the server stands. Days that are counted are 24 hours each, also when the clocks change.
 */

const DAY_MS = 86_400_000;
const OPENED = '2027-01-02T09:00:00.000Z';
const EARLY_JOINER = 'Early joiner';
const LATE_JOINER = 'Late joiner';
const due = fixed(endOf(DAY));

let c: Company;
afterAll(async () => {
  againNow();
  await c.close();
});

describe('the end of the day', () => {
  let ending: Ending;
  let groups: { late: string; joiners: string };
  let ruled: string;

  beforeAll(async () => {
    const names = ['Lea', 'Edi', 'Una', 'Sam', EARLY_JOINER, LATE_JOINER];
    c = await openCompany(OPENED, names);
    const [late, closed] = [c.person('Lea'), c.person('Edi')];
    groups = { late: await newGroup(c, 'Crew'), joiners: await newGroup(c, 'Joiners') };
    await join(c, groups.late, late);
    const dueCourse = await newCourse(c, 'Due');
    await sure(c.admin, 'put', enrolmentPath(dueCourse, late), { due });
    const path = await assignPath(c, await newCourse(c, 'In a path'), groups.late, due);
    // Newer than the course that is due, so only being late puts that one first.
    itIs('2027-01-03T09:00:00.000Z');
    await sure(c.admin, 'put', enrolmentPath(await newCourse(c, 'Newer'), late));
    const closingCourse = await newCourse(c, 'Closes');
    const endsAt = endOf(DAY);
    await sure(c.admin, 'put', enrolmentPath(closingCourse, closed), { endsAt, endsAtWas: null });
    ruled = await newCourse(c, 'By a rule');
    await assignToGroup(c, ruled, groups.joiners, due);
    await assignPath(c, await newCourse(c, 'By a path'), groups.joiners, due);
    ending = { c, late, dueCourse, path, closed, closingCourse };
  }, 120_000);

  describe.each(SERVERS)('on a server in %s', (zone) => {
    beforeAll(() => serverStandsIn(c, zone));

    describe.each([
      ['in its last seconds', LAST_MOMENT, false],
      ['just after midnight UTC', JUST_AFTER, true],
    ])('%s', (_when, at, isOver) => {
      beforeAll(() => {
        itIs(at);
      });

      it.each(Object.entries(SAYS_LATE))('%s says who is late', async (_, saysLate) => {
        expect(await saysLate(ending)).toBe(isOver);
      });

      it.each(Object.entries(SAYS_CLOSED))('%s goes by the end of access', async (_, isClosed) => {
        expect(await isClosed(ending)).toBe(isOver);
      });
    });
  });

  const GIVES: Record<string, (day: string) => Promise<number>> = {
    'to a person': async (day) => {
      const path = enrolmentPath(await newCourse(c, 'Chosen'), c.person('Una'));
      return (await c.admin.call('put', path, { due: fixed(endOf(day)) })).status;
    },
    'to a group': async (day) => {
      const path = `/courses/${await newCourse(c, 'Chosen')}/enrolment-rules`;
      const target = { kind: 'group', groupId: groups.late };
      return (await c.admin.call('post', path, { target, due: fixed(endOf(day)) })).status;
    },
    'to a learning path': async (day) => {
      const target = { kind: 'group', groupId: groups.joiners };
      const path = `/learning-paths/${ending.path}/assignments`;
      const body = { target, due: fixed(endOf(day)) };
      return (await c.admin.call('post', path, body)).status;
    },
    'as the last day of access': async (day) => {
      const path = enrolmentPath(await newCourse(c, 'Chosen'), c.person('Una'));
      return (await c.admin.call('put', path, { endsAt: endOf(day), endsAtWas: null })).status;
    },
  };

  it.each(Object.entries(GIVES))('is when the day can no longer be given %s', async (_, give) => {
    itIs(JUST_AFTER);
    expect(await give(DAY)).toBe(400);
    itIs(LAST_MOMENT);
    expect(await give(DAY)).toBeLessThan(300);
  });

  it('is when who joins no longer gets the day, from a rule or a path', async () => {
    const daysOf = async (name: string) => {
      const mine = await read<{ items: MyCourse[] }>(c.person(name), '/me/courses');
      const paths = await read<{ items: MyPath[] }>(c.person(name), '/me/learning-paths');
      const course = mine.items.find(({ course: { id } }) => id === ruled);
      return [course?.dueAt, paths.items[0].dueAt];
    };
    itIs(LAST_MOMENT);
    await join(c, groups.joiners, c.person(EARLY_JOINER));
    itIs(JUST_AFTER);
    await join(c, groups.joiners, c.person(LATE_JOINER));
    expect(await daysOf(EARLY_JOINER)).toEqual([endOf(DAY), endOf(DAY)]);
    expect(await daysOf(LATE_JOINER)).toEqual([null, null]);
  });
});

describe('a course that is due soon', () => {
  it('is so from 14 days before the end of its day, and until that end', async () => {
    const learner = c.person('Sam');
    const isSoon = async (at: string) => {
      itIs(at);
      return (await read<MyLearningSummary>(learner, '/me/progress/summary')).dueSoon === 1;
    };
    itIs(OPENED);
    const path = enrolmentPath(await newCourse(c, 'Soon due'), learner);
    await sure(c.admin, 'put', path, { due: fixed(endOf('2027-03-20')) });
    expect(await isSoon('2027-03-06T23:59:58.000Z')).toBe(false);
    expect(await isSoon('2027-03-07T00:00:01.000Z')).toBe(true);
    expect(await isSoon('2027-03-20T23:59:58.000Z')).toBe(true);
    expect(await isSoon('2027-03-21T00:00:01.000Z')).toBe(false);
  });
});

describe('a due date in days', () => {
  const DAYS = 14;

  it.each(NIGHTS.map((night) => [nameOf(night), night] as const))(
    'is so many times 24 hours after joining in %s',
    async (_, { at, zone }) => {
      const relative = { kind: 'relative', days: DAYS };
      itIs(at);
      const learner = c.person('Una');
      await serverStandsIn(c, zone);
      const group = await newGroup(c, `Group at ${at}`);
      await join(c, group, learner);
      const course = await newCourse(c, `Course at ${at}`);
      await assignToGroup(c, course, group, relative);
      const path = await assignPath(c, await newCourse(c, `In a path at ${at}`), group, relative);

      const expected = new Date(Date.parse(at) + DAYS * DAY_MS).toISOString();
      const given = await read<MyCourse>(learner, `/me/courses/${course}`);
      expect(given.dueAt).toBe(expected);
      expect((await read<MyPath>(learner, `/me/learning-paths/${path}`)).dueAt).toBe(expected);
    },
  );
});
