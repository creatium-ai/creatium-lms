import {
  type LearnerProgress,
  type MyCourse,
  type MyCourseFigures,
  type MyLearningSummary,
  type MyPathDetail,
} from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ask } from '../mcp/__tests__/ask.js';
import { type Company, MARKED_DAY, openCompany } from './same-counts/company.js';
import { sure } from './same-counts/doings.js';
import { fileOf } from './same-counts/places.js';
import {
  DEACTIVATED,
  EVERYONE,
  GROUP,
  LISTED,
  type Truth,
  TRUTH,
  type Who,
} from './same-counts/truth.js';

// The company of `every-place-counts-the-same`, as its learners are told of it.

let c: Company;

beforeAll(async () => {
  c = await openCompany();
}, 120_000);
afterAll(() => c.close());

/** Someone deactivated cannot ask. */
const LEARNERS = EVERYONE.filter((who) => !DEACTIVATED.includes(who));
const ownOf = (who: Who): Truth[] => TRUTH.filter((row) => row.who === who && row.own);

const figuresOf = (rows: readonly Truth[]): MyCourseFigures => {
  const count = (own: Truth['own']) => rows.filter((row) => row.own === own).length;
  return {
    total: rows.length,
    notStarted: count('not_started'),
    inProgress: count('in_progress'),
    completed: count('completed'),
    ended: count('ended'),
  };
};

const mine = (who: Who, path: string) => sure(c.people[who], 'get', path);
const told = async (who: Who, tool: string) =>
  JSON.parse((await ask(c.server, c.people[who].token, tool)).text) as unknown;

const FIGURES: Record<string, (who: Who) => Promise<unknown>> = {
  'their progress': (who) => mine(who, '/me/progress'),
  'the tool get_my_progress': (who) => told(who, 'get_my_progress'),
  'the figures of Home': async (who) =>
    ((await mine(who, '/me/progress/summary')) as MyLearningSummary).courses,
};

describe.each(Object.entries(FIGURES))('how many courses a learner has: %s', (_, figures) => {
  it.each(LEARNERS)('is right for %s', async (who) => {
    expect(await figures(who)).toEqual(figuresOf(ownOf(who)));
  });
});

const LISTS: Record<string, (who: Who) => Promise<unknown>> = {
  'their courses': (who) => mine(who, '/me/courses'),
  'the tool list_my_courses': (who) => told(who, 'list_my_courses'),
};

describe.each(Object.entries(LISTS))('the courses a learner has: %s', (_, list) => {
  it.each(LEARNERS)('each count as the figures say for %s', async (who) => {
    const { items } = (await list(who)) as { items: MyCourse[] };
    const said = items.map(({ course, countedAs }) => [course.title, countedAs]);
    expect(said.sort()).toEqual(
      ownOf(who)
        .map(({ course, own }) => [course, own])
        .sort(),
    );
  });
});

describe('Home of a learner', () => {
  it.each(LEARNERS)('says what is soon and what was finished when for %s', async (who) => {
    const { dueSoon, months, reopened } = (await mine(
      who,
      '/me/progress/summary',
    )) as MyLearningSummary;
    const rows = ownOf(who);
    expect(dueSoon).toBe(rows.filter(({ soon }) => soon).length);
    expect(reopened).toBe(0);
    const finished = rows.filter(({ done }) => done);
    expect(months.reduce((sum, { completed }) => sum + completed, 0)).toBe(finished.length);
    const marked = finished.filter(({ done }) => done === 'earlier').length;
    const itsMonth = months.find(({ month }) => MARKED_DAY.startsWith(month));
    expect(itsMonth?.completed).toBe(marked);
  });
});

describe('the day of a mark by hand', () => {
  it('is the same for the learner, in the lists and in the files', async () => {
    const { items: own } = (await mine('Mar', '/me/courses')) as { items: MyCourse[] };
    expect(own).toMatchObject([{ completedDay: MARKED_DAY, completedByHand: true }]);

    const learners = `/progress/courses/${c.courses.Safety}/learners`;
    const { items } = (await sure(c.admin, 'get', `${learners}?limit=100`)) as {
      items: LearnerProgress[];
    };
    const marked = items.filter(({ completionMark }) => completionMark);
    expect(marked).toMatchObject([{ displayName: 'Mar', completionMark: { day: MARKED_DAY } }]);
    expect(marked[0].completedAt?.slice(0, MARKED_DAY.length)).toBe(MARKED_DAY);

    for (const file of [`${learners}/export`, '/progress/learners/export']) {
      const rows = await fileOf(c.admin, file, { status: 'finished' });
      const theirs = rows.filter(({ Name }) => Name === 'Mar');
      expect(theirs).toMatchObject([{ 'Finished (UTC)': MARKED_DAY }]);
    }
  });
});

describe('a learning path', () => {
  it('says of its people what the report says of them', async () => {
    const pathOf = async (who: Who) =>
      (await mine(who, `/me/learning-paths/${c.path}`)) as MyPathDetail;
    const [safety] = [{ title: 'Safety' }];
    expect(await pathOf('Pat')).toMatchObject({
      overdue: true,
      completedCourses: 0,
      nextCourse: safety,
    });
    expect(await pathOf('Fin')).toMatchObject({
      overdue: false,
      completedCourses: 1,
      nextCourse: null,
    });
  });
});

describe('being late', () => {
  it('puts a course first for its learner exactly when the admin is told so', async () => {
    const late = TRUTH.filter(LISTED.late).map(({ who }) => who);
    expect(late.sort()).toEqual(['Lat', 'Ola', 'Rul']);
    // The day itself: Rul has the one of the rule, and so has Fin, who is done.
    for (const who of [...late, ...GROUP]) {
      const { items } = (await mine(who, '/me/courses')) as { items: MyCourse[] };
      const safety = items.find(({ course }) => course.title === 'Safety');
      expect(Date.parse(safety?.dueAt ?? ''), who).toBeLessThan(Date.now());
    }
  });
});
