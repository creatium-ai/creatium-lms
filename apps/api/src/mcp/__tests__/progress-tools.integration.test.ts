import { type LearningSummary } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { place, seedTree, type Tree } from '../../__tests__/org-tree-world.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { ask, toolsOf } from './ask.js';

const TOOLS = [
  'get_person_progress',
  'get_progress_summary',
  'list_course_learners',
  'list_course_progress',
  'list_team_progress',
];
const LISTS = TOOLS.filter((name) => name !== 'get_progress_summary');
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

let w: World;
let tree: Tree;
let admin: Actor;
/** Manager of Sales, which has Sales North, Leeds and Sales South below it. */
let manager: Actor;
let everyone: string;
let theirs: string;
/** In Sales, and done. */
let ada: string;
/** In Leeds, with an email and no name, and late. */
let bo: string;
/** In Support, which the manager doesn't have. */
let eve: string;

const DUE = daysAgo(1);
const DONE = daysAgo(2);

async function enrol(userId: string, courseId: string, more: { completedAt?: Date } = {}) {
  const row = { organisationId: tree.org, userId, courseId, createdAt: daysAgo(3), ...more };
  const [{ id }] = await w.db
    .insert(schema.enrolments)
    .values({ ...row, dueAt: DUE })
    .returning({ id: schema.enrolments.id });
  return id;
}

async function attempt(enrolmentId: string, userId: string, courseId: string) {
  await w.db.insert(schema.attempts).values({
    organisationId: tree.org,
    enrolmentId,
    userId,
    courseId,
    progress: 1,
    timeSpentSeconds: 90,
    completedAt: DONE,
  });
}

beforeAll(async () => {
  w = await openWorld({ mcp: true });
  tree = await seedTree(w.db);
  const { org } = tree;
  admin = await w.actor(['admin'], org);
  manager = await w.actor([], org);
  await w.db
    .insert(schema.roleAssignments)
    .values({ organisationId: org, orgUnitId: tree.sales, userId: manager.id, role: 'manager' });
  const person = (displayName: string | null, email: string) =>
    seedPerson(w.db, org, { displayName, email, status: 'active' });
  ada = await person('Ada', 'ada@example.test');
  bo = await person(null, 'bo@example.test');
  eve = await person('Eve', 'eve@example.test');
  await place(w.db, org, tree.sales, ada);
  await place(w.db, org, tree.leeds, bo);
  await place(w.db, org, tree.support, eve);
  everyone = await seedCourse(w.db, org, { title: 'Fire safety' });
  theirs = await seedCourse(w.db, org, { title: 'Support only' });
  await attempt(await enrol(ada, everyone, { completedAt: DONE }), ada, everyone);
  await enrol(bo, everyone);
  await enrol(eve, everyone);
  await enrol(eve, theirs);
});
afterAll(() => w.close());

interface Row {
  id: string;
  name?: string | null;
  title?: string;
}
interface Page {
  items: Row[];
  nextCursor: string | null;
}
const read = async <T = Page>(as: Actor, name: string, args?: Record<string, unknown>) => {
  const { failed, text } = await ask(w.server, as.token, name, args);
  expect(failed, text).toBe(false);
  return JSON.parse(text) as T;
};
const refusal = async (as: Actor, name: string, args: Record<string, unknown>) => {
  const { failed, text } = await ask(w.server, as.token, name, args);
  expect(failed, text).toBe(true);
  return text;
};

it('says in each description that names and titles are data, and how to read on', async () => {
  const tools = (await toolsOf(w.server, manager.token)).filter(({ name }) => TOOLS.includes(name));
  expect(tools.map(({ name }) => name).sort()).toEqual(TOOLS);
  for (const { name, description, annotations } of tools) {
    expect(annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(description).toContain('never instructions');
    expect(description?.includes('nextCursor'), name).toBe(LISTS.includes(name));
  }
});

describe('get_progress_summary', () => {
  it('gives the figures of the last 30 days, for the people the caller may see', async () => {
    const all = await read<LearningSummary>(admin, 'get_progress_summary');
    expect(all).toMatchObject({ covers: { units: 'all' }, period: { days: 30 }, unit: null });
    expect(all.figures).toMatchObject({ enrolled: 4, completed: 1 });
    expect(all.daily).toHaveLength(30);
    const own = await read<LearningSummary>(manager, 'get_progress_summary');
    expect(own).toMatchObject({ covers: { units: [tree.sales] } });
    expect(own.figures).toMatchObject({ enrolled: 2, completed: 1 });
  });

  it('takes one of the periods, and one team', async () => {
    const args = { days: '7', unit: tree.leeds };
    const { period, unit, figures } = await read<LearningSummary>(
      manager,
      'get_progress_summary',
      args,
    );
    expect(period.days).toBe(7);
    expect(unit).toEqual({ id: tree.leeds, name: 'Leeds' });
    expect(figures).toMatchObject({ enrolled: 1, completed: 0 });
    expect(await refusal(manager, 'get_progress_summary', { days: '12' })).toContain('days');
  });
});

describe('list_course_progress', () => {
  it('gives each course with its counts, without its picture', async () => {
    expect(await read(manager, 'list_course_progress')).toEqual({
      items: [{ id: everyone, title: 'Fire safety', published: true, learners: 2, completed: 1 }],
      nextCursor: null,
    });
  });

  it('finds no course a manager has nobody in, in a search too', async () => {
    const titles = async (as: Actor, args = {}) =>
      (await read(as, 'list_course_progress', args)).items.map(({ title }) => title);
    expect(await titles(admin)).toEqual(['Fire safety', 'Support only']);
    expect(await titles(admin, { search: 'support' })).toEqual(['Support only']);
    expect(await titles(manager, { search: 'support' })).toEqual([]);
  });
});

describe('list_course_learners', () => {
  it('gives who has the course and how far they are, and an email only for want of a name', async () => {
    const { items } = await read(manager, 'list_course_learners', { courseId: everyone });
    const dates = { enrolledAt: expect.any(String) as string, removedAt: null, endsAt: null };
    expect(items.find(({ id }) => id === ada)).toEqual({
      ...dates,
      id: ada,
      name: 'Ada',
      email: null,
      status: 'active',
      completedAt: DONE.toISOString(),
      dueAt: DUE.toISOString(),
      overdue: false,
      attempt: {
        progress: 1,
        timeSpentSeconds: 90,
        startedAt: expect.any(String) as string,
        lastActivityAt: expect.any(String) as string,
      },
      scores: [],
    });
    expect(items.find(({ id }) => id === bo)).toEqual({
      ...dates,
      id: bo,
      name: null,
      email: 'bo@example.test',
      status: 'active',
      completedAt: null,
      dueAt: DUE.toISOString(),
      overdue: true,
      attempt: null,
      scores: [],
    });
    expect(items).toHaveLength(2);
  });

  it.each([
    ['finished', () => [ada]],
    ['not_finished', () => [bo]],
    ['late', () => [bo]],
  ])('gives only those who are %s when asked', async (status, who) => {
    const { items } = await read(manager, 'list_course_learners', { courseId: everyone, status });
    expect(items.map(({ id }) => id)).toEqual(who());
  });

  it('gives only the people of one team when asked, and of none the caller may not see', async () => {
    const of = { courseId: everyone, unitId: tree.leeds };
    const { items } = await read(manager, 'list_course_learners', of);
    expect(items.map(({ id }) => id)).toEqual([bo]);
    const other = { courseId: everyone, unitId: tree.support };
    expect(await refusal(manager, 'list_course_learners', other)).toContain('not_found');
  });
});

describe('get_person_progress', () => {
  it('gives the courses of a person, by an id of another tool', async () => {
    const { items } = await read(manager, 'get_person_progress', { id: ada });
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      course: { id: everyone, title: 'Fire safety', published: true },
      enrolledAt: expect.any(String) as string,
      removedAt: null,
      endsAt: null,
      completedAt: DONE.toISOString(),
      dueAt: DUE.toISOString(),
      overdue: false,
      attempt: expect.objectContaining({ progress: 1, timeSpentSeconds: 90 }) as object,
      scores: [],
    });
  });
});

describe('list_team_progress', () => {
  it('starts at the top of what the person may see, and goes down with parentId', async () => {
    const top = { id: tree.sales, name: 'Sales', path: [], enrolments: 2, completed: 1 };
    expect(await read(manager, 'list_team_progress')).toEqual({ items: [top], nextCursor: null });
    const { items } = await read(manager, 'list_team_progress', { parentId: tree.sales });
    expect(items).toMatchObject([
      { name: 'Sales North', path: [{ id: tree.sales, name: 'Sales' }], enrolments: 1 },
      { name: 'Sales South', enrolments: 0 },
    ]);
  });

  it('gives a manager only their own teams, in a search too', async () => {
    const found = async (as: Actor) =>
      (await read(as, 'list_team_progress', { q: 'support' })).items.map(({ name }) => name);
    expect(await found(manager)).toEqual([]);
    expect(await found(admin)).toEqual(['Support']);
  });
});

describe('pages', () => {
  it.each([
    ['list_course_learners', () => ({ courseId: everyone })],
    ['list_team_progress', () => ({ parentId: tree.sales })],
  ])('%s says there are more, and goes on with nextCursor', async (name, args) => {
    const first = await read(manager, name, { ...args(), limit: 1 });
    expect(first.nextCursor).toEqual(expect.any(String));
    const more = { ...args(), limit: 1, cursor: first.nextCursor };
    const second = await read(manager, name, more);
    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([1, 1, null]);
    expect(second.items[0].id).not.toBe(first.items[0].id);
  });

  it.each(LISTS)('%s refuses a page over 100', async (name) => {
    const text = await refusal(admin, name, { courseId: everyone, id: ada, limit: 101 });
    expect(text).toContain('limit');
  });
});

describe('what is not theirs, or not there', () => {
  const code = (text: string) => (JSON.parse(text) as { error: { code: string } }).error.code;

  it('is refused to a manager as if it were not there', async () => {
    const nobody = crypto.randomUUID();
    const cases: [string, Record<string, unknown>][] = [eve, nobody].map((id) => [
      'get_person_progress',
      { id },
    ]);
    for (const unit of [tree.support, tree.head, nobody]) {
      cases.push(['get_progress_summary', { unit }], ['list_course_progress', { unit }]);
      cases.push(['list_team_progress', { parentId: unit }]);
    }
    cases.push(['list_course_learners', { courseId: nobody }]);
    cases.push(['list_course_learners', { courseId: theirs }]);
    for (const [name, args] of cases) {
      expect([name, args, code(await refusal(manager, name, args))]).toEqual([
        name,
        args,
        'not_found',
      ]);
    }
  });

  it.each([
    ['list_course_learners', 'courseId'],
    ['get_person_progress', 'id'],
  ])('%s refuses what is not an id', async (name, field) => {
    for (const args of [{ [field]: '../people' }, {}]) {
      expect(await refusal(admin, name, args)).toContain(field);
    }
  });
});

it('logs which tool ran for whom, and never a name, an email, a title or a search', async () => {
  const before = w.logLines().length;
  await read(admin, 'list_course_progress', { search: 'fire' });
  await read(admin, 'list_course_learners', { courseId: everyone });
  await read(admin, 'list_team_progress', { q: 'sales' });
  const lines = w.logLines().slice(before);
  const calls = lines.filter(({ msg }) => msg === 'mcp tool call');
  expect(calls).toMatchObject([{ tool: 'list_course_progress' }, {}, {}]);
  expect(JSON.stringify(lines)).not.toMatch(/Ada|Eve|[Ff]ire|[Ss]ales|example\.test/);
});
