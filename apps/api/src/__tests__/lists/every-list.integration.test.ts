import { type JobRoleList, type ReportCourseList } from '@open-lms/contracts';
import { decodeJwt } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Actor } from '../world.js';
import { ROWS } from './alike.js';
import { checkChanges } from './check-changes.js';
import { CHANGES } from './changes.js';
import { openListedCompany, type ListedCompany } from './company.js';
import { keepListSession } from './session.js';
import {
  answerOf,
  cursorGuard,
  LISTS,
  listName,
  PAGE,
  pagedRoutes,
  pageOf,
  restOf,
  rowsOf,
  type List,
} from './table.js';
import { SELECTED } from './selected.js';

const cases = LISTS.map((list) => ({ ...list, name: listName(list) }));
const SMALL = { limit: 5 };

let company: ListedCompany;
let strangers: Record<List['who'], Actor>;
beforeAll(async () => {
  company = await openListedCompany();
  const { world } = company;
  strangers = {
    admin: keepListSession(await world.actor(['admin'], world.otherOrg)),
    learner: keepListSession(await world.actor([], world.otherOrg)),
  };
}, 120_000);
afterAll(() => company.world.close());

it('is asked of every list the app gives a page at a time', () => {
  expect(LISTS.map(listName).sort()).toEqual(pagedRoutes());
});

describe.each(cases)('$name', (list) => {
  const largest = { limit: list.largest ?? 100 };

  it('gives every row once, in one order, however many a page has', async () => {
    const rows = await restOf(company, list, largest);
    expect(rows.length).toBeGreaterThanOrEqual(ROWS);
    expect(new Set(rows).size).toBe(rows.length);
    expect(await restOf(company, list, PAGE)).toEqual(rows);
  });

  it('takes a page of one and of the largest, and none smaller or larger', async () => {
    const sizeOf = async (limit: number) => {
      const res = await answerOf(company, list, { limit });
      return res.status === 200 ? rowsOf(list, res).length : res.status;
    };
    expect(await sizeOf(0)).toBe(400);
    expect(await sizeOf(1)).toBe(1);
    expect(await sizeOf(largest.limit)).toBe(largest.limit);
    expect(await sizeOf(largest.limit + 1)).toBe(400);
  });

  it.each(list.filters ?? [])('gives and counts the rows of %s, each once', async (text) => {
    const filter = Object.fromEntries(new URLSearchParams(text));
    const total = list.counted === 'when asked' ? { total: true } : {};
    const first = await pageOf(company, list, { ...filter, ...SMALL, ...total });
    const rows = await restOf(company, list, { ...filter, ...SMALL });
    const all = await restOf(company, list, largest);

    expect(rows.length).toBeGreaterThan(SMALL.limit * 2);
    expect(rows).toEqual(all.filter((id) => rows.includes(id)));
    expect(first.total).toBe(list.counted && rows.length);
    // One order for all, so the cursor of the whole list goes on in the narrowed one.
    const { next } = await pageOf(company, list, PAGE);
    const later = all.slice(PAGE.limit).filter((id) => rows.includes(id));
    expect(await restOf(company, list, { ...filter, ...SMALL }, next)).toEqual(later);
  });
});

const listAt = (route: string): List => LISTS.find((list) => listName(list) === route)!;

describe('a filter', () => {
  it('is compared with the rows as they were made, in every list that takes one', () => {
    const filtered = LISTS.filter(({ filters }) => filters).map(({ route }) => route);
    expect([...new Set(SELECTED.map(({ route }) => route))].sort()).toEqual(filtered.sort());
  });

  it.each(SELECTED)('of $route finds the rows of $filter, and no other', async (selected) => {
    const { route, filter, rows, finds } = selected;
    const asked = { limit: 100, ...Object.fromEntries(new URLSearchParams(filter)) };
    const found = await restOf(company, listAt(route), asked);
    const made = company.rows[rows].filter((_, index) => finds(index));
    expect(found.sort()).toEqual(made.sort());
  });
});

/** Where a number is said, and the list with a row for each one counted. */
const COUNTS = [
  ['/groups/:id', 'memberCount', '/groups/:id/members', {}],
  ['/job-roles/:id', 'peopleCount', '/job-roles/:id', {}],
  ['/org-units/:id', 'memberCount', '/org-units/:id/members', {}],
  ['/progress/learning-paths/:pathId', 'learners', '/progress/learning-paths/:pathId/learners', {}],
  [
    '/progress/learning-paths/:pathId',
    'overdue',
    '/progress/learning-paths/:pathId/learners',
    { status: 'overdue' },
  ],
] as const;

async function itemsOf<T extends JobRoleList | ReportCourseList>(route: string) {
  const report = listAt(route);
  const check = cursorGuard(report);
  const items: T['items'][number][] = [];
  let cursor: string | null = null;
  do {
    check(cursor);
    const { body } = await answerOf(company, report, { limit: 100, cursor });
    const page = body as T;
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return items;
}

describe('a number beside a list', () => {
  it('counts the people and skills of a job title', async () => {
    const jobs = await itemsOf<JobRoleList>('/job-roles');
    const people = await restOf(company, listAt('/job-roles/:id'), PAGE);
    const skills = await restOf(company, listAt('/job-roles/:id?targetCursor'), PAGE);
    expect(jobs.find(({ id }) => id === company.job)).toMatchObject({
      peopleCount: people.length,
      skillCount: skills.length,
    });
  });

  it.each(COUNTS)('of %s, %s, is the rows of the list', async (route, name, rows, asked) => {
    const list = listAt(rows);
    const { body } = await answerOf(company, { ...list, route }, {});
    const listed = await restOf(company, list, { ...PAGE, ...asked });
    expect((body as Record<string, number>)[name]).toBe(listed.length);
  });

  it('of a course is its learners, finished or not', async () => {
    const list = listAt('/progress/courses/:courseId/learners');
    const courses = await itemsOf<ReportCourseList>('/progress/courses');
    const finished = await restOf(company, list, { ...PAGE, status: 'finished' });
    const others = await restOf(company, list, { ...PAGE, status: 'not_finished' });
    expect(courses.find(({ id }) => id === company.course)).toMatchObject({
      learners: finished.length + others.length,
      completed: finished.length,
    });
  });
});

describe('a cursor in another place', () => {
  const cursors = new Map<string, string | null>();
  beforeAll(async () => {
    for (const list of LISTS) {
      cursors.set(listName(list), (await pageOf(company, list, PAGE)).next);
    }
  });

  it.each(cases)('of any other list gives $name its own rows, or 400', async (list) => {
    const own = new Set(await restOf(company, list, { limit: list.largest ?? 100 }));
    for (const [route, cursor] of cursors) {
      const res = await answerOf(company, list, { ...PAGE, cursor });
      expect([200, 400], route).toContain(res.status);
      expect(rowsOf(list, res).every((id) => own.has(id))).toBe(true);
    }
  });

  it.each(cases)('gives nobody of another company a row of $name', async (list) => {
    const asked = { ...PAGE, cursor: cursors.get(listName(list)) };
    const res = await answerOf(company, list, asked, strangers[list.who]);
    const own = new Set(await restOf(company, list, { limit: list.largest ?? 100 }));
    expect([200, 400, 404]).toContain(res.status);
    expect(rowsOf(list, res).filter((id) => own.has(id))).toEqual([]);
  });
});

it('changes every list between pages, including lesson search', () => {
  expect(Object.keys(CHANGES).sort()).toEqual(LISTS.map(listName).sort());
});

describe.each(cases)('$name, changed between two pages', (list) => {
  checkChanges(list, () => company);
});

it('keeps the existing admin and learner signed in after their list tokens expire', async () => {
  const admin = listAt('/library-items');
  const learner = listAt('/me/courses');
  const before = [
    await pageOf(company, admin, PAGE),
    await pageOf(company, learner, PAGE),
  ] as const;
  const expired = company.admin.token;
  const end = Math.max(
    ...[expired, company.learner.token].map((token) => decodeJwt(token).exp ?? 0),
  );
  expect(end).toBeGreaterThan(0);

  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime((end + 60) * 1000);
    const raw = await request(company.world.server)
      .get('/library-items?limit=1')
      .set('authorization', `Bearer ${expired}`);
    expect(raw.status).toBe(401);
    expect(await pageOf(company, admin, PAGE)).toEqual(before[0]);
    const after = await pageOf(company, learner, PAGE);
    expect(after.ids).toEqual(before[1].ids);
    expect(after.total).toBe(before[1].total);
    expect(after.next === null).toBe(before[1].next === null);
  } finally {
    vi.useRealTimers();
  }
});

it('reissues a near-expiry list token once for parallel calls', async () => {
  const admin = await company.world.actor(['admin']);
  const expires = decodeJwt(admin.token).exp ?? 0;
  expect(expires).toBeGreaterThan(0);
  const signInAgain = vi.spyOn(admin, 'signInAgain');
  const actor = keepListSession(admin);
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime((expires - 2) * 1000);
    const path = '/library-items?limit=1';
    const answers = await Promise.all([actor.call('get', path), actor.call('get', path)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(signInAgain).toHaveBeenCalledOnce();
    expect(actor.token).not.toBe(admin.token);
    expect(decodeJwt(actor.token).sub).toBe(decodeJwt(admin.token).sub);
  } finally {
    vi.useRealTimers();
  }
});
