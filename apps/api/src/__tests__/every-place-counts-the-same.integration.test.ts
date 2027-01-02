import {
  LearnerStatus,
  type LearningSummary,
  type Overview,
  type PathReport,
} from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Company, openCompany } from './same-counts/company.js';
import { sure } from './same-counts/doings.js';
import {
  COURSE_COUNTS,
  FILES,
  LEARNER_LISTS,
  PERSON_NUMBERS,
  PERSON_PAGES,
  SUMMARIES,
  TEAM_COUNTS,
} from './same-counts/places.js';
import {
  countOf,
  COURSES,
  type CourseName,
  EVERYONE,
  GROUP,
  inPublished,
  isHeld,
  isOf,
  LISTED,
  rowsIn,
  STATUSES,
  TEAM_NAMES,
  TEAMS,
  type Truth,
  TRUTH,
} from './same-counts/truth.js';

// One company in which the features meet, and one table of what is right (same-counts/truth.ts).
// Each place that says how many, or who, is asked and held against that table.

let c: Company;

beforeAll(async () => {
  c = await openCompany();
}, 120_000);
afterAll(() => c.close());

const NAMES = Object.keys(COURSES) as CourseName[];
const placesOf = <T>(places: Record<string, T>) => Object.entries(places);
const namesOf = (rows: readonly Truth[]) => rows.map(({ who }) => who).sort();

/** Each course with someone of these in it, now or once: what a reader over them is shown. */
const byCourse = (rows: readonly Truth[], all = false) =>
  Object.fromEntries(
    NAMES.filter((course) => all || rows.some(isOf(course))).map((course) => [
      course,
      countOf(rows.filter(isOf(course))),
    ]),
  );

describe.each(placesOf(COURSE_COUNTS))('learners and completed of each course: %s', (_, counts) => {
  it('is right for an admin, and for each team', async () => {
    expect(await counts(c, c.admin, {})).toEqual(byCourse(TRUTH, true));
    for (const team of TEAM_NAMES) {
      const said = await counts(c, c.admin, { unit: c.units[team] });
      expect(said, team).toEqual(byCourse(rowsIn(team), true));
    }
  });

  it('is right for the manager of one team, who is told of nobody else', async () => {
    expect(await counts(c, c.ofNorth, {})).toEqual(byCourse(rowsIn('North')));
  });

  it('has nothing of this company in the other one', async () => {
    expect(await counts(c, c.elsewhere, {})).toEqual({ Safety: { learners: 1, completed: 1 } });
  });
});

const ofTeams = (...teams: string[]) =>
  Object.fromEntries(teams.map((team) => [team, countOf(inPublished(rowsIn(team)))]));

describe.each(placesOf(TEAM_COUNTS))('courses given and completed by team: %s', (_, counts) => {
  it('is right at the top, below a team and for a manager', async () => {
    expect(await counts(c, c.admin, {})).toEqual(ofTeams('North', 'South'));
    const below = await counts(c, c.admin, { parentId: c.units.South });
    expect(below).toEqual(ofTeams('South Desk'));
    expect(await counts(c, c.ofNorth, {})).toEqual(ofTeams('North'));
  });
});

/** What happened in the period, whatever became of it, and what stands now. */
const learningOf = (rows: readonly Truth[]) => {
  const { learners: enrolments, completed } = countOf(inPublished(rows));
  const active = new Set(rows.filter(({ opened }) => opened).map(({ who }) => who)).size;
  return {
    enrolled: rows.length,
    completed: rows.filter(({ done }) => done === 'now').length,
    completion: { enrolments, completed, rate: completed / enrolments },
    activeLearners: { last7Days: active, last30Days: active },
  };
};
const earlierOf = (rows: readonly Truth[]) => ({
  enrolled: 0,
  completed: rows.filter(({ done }) => done === 'earlier').length,
});
const addedUp = (days: LearningSummary['daily'], what: 'enrolled' | 'completed') =>
  days.reduce((sum, day) => sum + day[what], 0);

describe('Home', () => {
  const homeOf = async (by: Company['admin']) =>
    (await sure(by, 'get', '/admin/overview')) as Overview;
  const learningFor = async (by: Company['admin']) => (await homeOf(by)).learning;

  it('has as many courses as the list has', async () => {
    const published = NAMES.filter((name) => COURSES[name]).length;
    const right = { published, draft: NAMES.length - published };
    expect((await homeOf(c.admin)).courses).toMatchObject({ figures: right });
    for (const [state, total] of Object.entries({ true: right.published, false: right.draft })) {
      const list = `/courses?total=true&published=${state}`;
      expect(await sure(c.admin, 'get', list)).toMatchObject({ total });
    }
  });

  it('has the figures of everyone for an admin, and of their people for a manager', async () => {
    expect(await learningFor(c.admin)).toMatchObject({ figures: learningOf(TRUTH) });
    expect(await learningFor(c.ofNorth)).toMatchObject({ figures: learningOf(rowsIn('North')) });
  });
});

describe('what saving a rule says of who has the course', () => {
  const dryRun = (target: object) =>
    sure(c.admin, 'post', `/courses/${c.courses.Safety}/enrolment-rules/dry-run`, { target });
  const counted = (rows: readonly Truth[]) => countOf(rows.filter(isOf('Safety'))).learners;

  it('is the number of the list, for everyone and for a team', async () => {
    const everyone = await dryRun({ kind: 'organisation' });
    expect(everyone).toMatchObject({ alreadyEnrolled: counted(TRUTH) });
    const team = { kind: 'unit', orgUnitId: c.units.South, includeDescendants: true };
    expect(await dryRun(team)).toMatchObject({ alreadyEnrolled: counted(rowsIn('South')) });
  });

  it('is who finished the other course, for one that comes after it', async () => {
    const { completed } = countOf(TRUTH.filter(isOf('Basics')));
    const said = await dryRun({ kind: 'course', afterCourseId: c.courses.Basics });
    expect(said).toMatchObject({ people: completed, alreadyEnrolled: completed });
  });
});

describe.each(placesOf(SUMMARIES))('the figures of a period: %s', (_, summary) => {
  it.each([undefined, ...TEAM_NAMES])('is right for the people of %s', async (team) => {
    const rows = rowsIn(team);
    const query: Record<string, string> = team === undefined ? {} : { unit: c.units[team] };
    const { figures, previous, daily } = await summary(c, c.admin, query);
    expect(figures).toEqual(learningOf(rows));
    expect(previous).toEqual(earlierOf(rows));
    expect(addedUp(daily, 'enrolled')).toBe(figures.enrolled);
    expect(addedUp(daily, 'completed')).toBe(figures.completed);
  });

  it('counts a mark by hand on the day it is for', async () => {
    const { figures } = await summary(c, c.admin, { days: '90' });
    const { completed } = learningOf(TRUTH);
    expect(figures.completed).toBe(completed + earlierOf(TRUTH).completed);
  });
});

it('checks the roster for every status in the contract', () => {
  expect(new Set(STATUSES)).toEqual(new Set(LearnerStatus.options));
});

describe.each(placesOf(LEARNER_LISTS))('who is in a course: %s', (place, list) => {
  it.each(STATUSES)('has the right people under "%s"', async (status) => {
    for (const course of NAMES) {
      const right = namesOf(TRUTH.filter(isOf(course)).filter(LISTED[status]));
      expect((await list(c, { by: c.admin, course, status })).sort(), course).toEqual(right);
    }
  });

  it.each(STATUSES)('has them for one team, and for its manager, under "%s"', async (status) => {
    const course = 'Safety';
    const [north, south] = ['North', 'South'].map((team) =>
      namesOf(rowsIn(team).filter(isOf(course)).filter(LISTED[status])),
    );
    const among = { unitId: c.units.South };
    expect((await list(c, { by: c.admin, course, status, among })).sort()).toEqual(south);
    expect((await list(c, { by: c.ofNorth, course, status })).sort()).toEqual(north);
  });

  // The file of every course is of a team or of everyone, never of a group.
  it.skipIf(place === 'the file of every course')('has them for a group', async () => {
    const inGroup = TRUTH.filter(isOf('Safety')).filter(({ who }) => GROUP.includes(who));
    for (const status of STATUSES) {
      const asked = { by: c.admin, course: 'Safety', status, among: { groupId: c.group } } as const;
      const right = namesOf(inGroup.filter(LISTED[status]));
      expect((await list(c, asked)).sort(), status).toEqual(right);
    }
  });
});

describe.each(placesOf(FILES))('what a file says of each person: %s', (_, file) => {
  it.each(NAMES)('is right for %s', async (course) => {
    const right = TRUTH.filter(isOf(course)).map(({ who, says, late }) =>
      [who, says, late ? 'Yes' : 'No'].join(' | '),
    );
    expect((await file(c, course)).sort()).toEqual(right.sort());
  });
});

const asPerson = ({ course, says, done, late, opened }: Truth): string =>
  [
    course,
    says === 'Removed' ? 'removed' : 'has it',
    done ? 'done' : 'not done',
    late ? 'late' : 'in time',
    opened ? 'opened' : 'unopened',
  ].join(' | ');

describe.each(placesOf(PERSON_PAGES))('the courses of one person: %s', (_, page) => {
  it.each(EVERYONE)('are right for %s', async (who) => {
    const right = TRUTH.filter((row) => row.who === who).map(asPerson);
    expect((await page(c, c.people[who].id)).sort()).toEqual(right.sort());
  });
});

describe.each(placesOf(PERSON_NUMBERS))('how far one person is: %s', (place, numbers) => {
  // Rey is in no team.
  const people = EVERYONE.filter((who) => place !== 'the members of a team' || TEAMS[who].length);

  it.each(people)('is the number of their courses for %s', async (who) => {
    const rows = inPublished(TRUTH.filter((row) => row.who === who)).filter(isHeld);
    const [team = ''] = TEAMS[who];
    expect(await numbers(c, { id: c.people[who].id, team })).toMatchObject({
      given: rows.length,
      done: rows.filter(({ done }) => done).length,
      // An admin is told of what was begun, also where access ended since.
      inProgress: rows.filter(({ done, opened }) => opened && !done).length,
    });
  });
});

describe('a learning path', () => {
  it('counts the same people as done and late as its list', async () => {
    const at = `/progress/learning-paths/${c.path}`;
    // Dea is on it too, and deactivated. The course has no day for Pat: the path does.
    const right = { learners: 2, completed: 1, overdue: 1 };
    expect((await sure(c.admin, 'get', at)) as PathReport).toMatchObject(right);
    const { items } = (await sure(c.admin, 'get', `${at}/learners`)) as {
      items: { displayName: string; overdue: boolean; completedAt: string | null }[];
    };
    const said = items.map(({ displayName, overdue, completedAt }) => [
      displayName,
      overdue,
      completedAt !== null,
    ]);
    expect(said.sort()).toEqual([
      ['Fin', false, true],
      ['Pat', true, false],
    ]);
  });
});
