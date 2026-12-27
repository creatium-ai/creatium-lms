import { ErrorBody, type ReportCourseList } from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../world.js';
import { ROWS } from './alike.js';
import { CHANGES, type Changes } from './changes.js';
import { openListedCompany, type ListedCompany } from './company.js';
import { answerOf, LISTS, pagedRoutes, pageOf, restOf, rowsOf, type List } from './table.js';

const PAGE = { limit: 17 };
const SMALL = { limit: 5 };

let company: ListedCompany;
let strangers: Record<List['who'], Actor>;
beforeAll(async () => {
  company = await openListedCompany();
  const { world } = company;
  strangers = {
    admin: await world.actor(['admin'], world.otherOrg),
    learner: await world.actor([], world.otherOrg),
  };
}, 120_000);
afterAll(() => company.world.close());

it('is asked of every list the app gives a page at a time', () => {
  expect(LISTS.map(({ route }) => route).sort()).toEqual(pagedRoutes());
});

describe.each(LISTS)('$route', (list) => {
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
    const total = list.counted ? { total: true } : {};
    const first = await pageOf(company, list, { ...filter, ...SMALL, ...total });
    const rows = await restOf(company, list, { ...filter, ...SMALL });
    const all = await restOf(company, list, largest);

    expect(rows.length).toBeGreaterThan(SMALL.limit * 2);
    expect(rows).toEqual(all.filter((id) => rows.includes(id)));
    expect(first.total ?? rows.length).toBe(rows.length);
    // One order for all, so the cursor of the whole list goes on in the narrowed one.
    const { next } = await pageOf(company, list, PAGE);
    const later = all.slice(PAGE.limit).filter((id) => rows.includes(id));
    expect(await restOf(company, list, { ...filter, ...SMALL }, next)).toEqual(later);
  });
});

/** Where a number is said, and the list with a row for each one counted. */
const COUNTS = [
  ['/groups/:id', 'memberCount', '/groups/:id/members', {}],
  ['/org-units/:id', 'memberCount', '/org-units/:id/members', {}],
  ['/progress/learning-paths/:pathId', 'learners', '/progress/learning-paths/:pathId/learners', {}],
  [
    '/progress/learning-paths/:pathId',
    'overdue',
    '/progress/learning-paths/:pathId/learners',
    { status: 'overdue' },
  ],
] as const;

describe('a number beside a list', () => {
  const listAt = (route: string): List => LISTS.find((list) => list.route === route)!;

  it.each(COUNTS)('of %s, %s, is the rows of the list', async (route, name, rows, asked) => {
    const list = listAt(rows);
    const { body } = await answerOf(company, { ...list, route }, {});
    const listed = await restOf(company, list, { ...PAGE, ...asked });
    expect((body as Record<string, number>)[name]).toBe(listed.length);
  });

  it('of a course is its learners, finished or not', async () => {
    const list = listAt('/progress/courses/:courseId/learners');
    const { body } = await answerOf(company, listAt('/progress/courses'), { limit: 100 });
    const courses = [...(body as ReportCourseList).items];
    const { nextCursor: cursor } = body as ReportCourseList;
    const next = await answerOf(company, listAt('/progress/courses'), { limit: 100, cursor });
    courses.push(...(next.body as ReportCourseList).items);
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
      cursors.set(list.route, (await pageOf(company, list, PAGE)).next);
    }
  });

  it.each(LISTS)('of any other list gives $route its own rows, or 400', async (list) => {
    const own = new Set(await restOf(company, list, { limit: list.largest ?? 100 }));
    for (const [route, cursor] of cursors) {
      const res = await answerOf(company, list, { ...PAGE, cursor });
      expect([200, 400], route).toContain(res.status);
      expect(rowsOf(list, res).every((id) => own.has(id))).toBe(true);
    }
  });

  it.each(LISTS)('gives nobody of another company a row of $route', async (list) => {
    const asked = { ...PAGE, cursor: cursors.get(list.route) };
    const res = await answerOf(company, list, asked, strangers[list.who]);
    const own = new Set(await restOf(company, list, { limit: list.largest ?? 100 }));
    expect([200, 400, 404]).toContain(res.status);
    expect(rowsOf(list, res).filter((id) => own.has(id))).toEqual([]);
  });
});

const changing = LISTS.filter(({ route }) => route in CHANGES);

it('changes every list but the one whose pages are counted from the first row', () => {
  // A lesson that goes moves the ones after it up, so the first of the next page is left out.
  const left = LISTS.filter((list) => !changing.includes(list)).map(({ route }) => route);
  expect(left).toEqual(['/me/lesson-search']);
});

describe.each(changing)('$route, changed between two pages', (list) => {
  const { move, startsAgain, remove, add } = CHANGES[list.route];

  const run = async (...statements: ReturnType<NonNullable<Changes['remove']>>[]) => {
    for (const statement of statements) {
      await company.world.db.execute(statement);
    }
  };

  /** Reads a page, lets something happen, reads on, and compares the rows it did not happen to. */
  async function expectTheOthersOnce(
    happens: (page: string[], later: string[]) => Promise<string[]>,
  ) {
    const before = await restOf(company, list, PAGE);
    const { ids, next } = await pageOf(company, list, PAGE);
    const changed = await happens(ids, before.slice(PAGE.limit));
    const seen = [...ids, ...(await restOf(company, list, PAGE, next))];
    const others = before.filter((id) => !changed.includes(id));
    expect(seen.filter((id) => others.includes(id))).toEqual(others);
  }

  it.skipIf(!move || startsAgain).each(['first', 'last'] as const)(
    'gives the others once when the last one shown is %s now',
    async (to) => {
      await expectTheOthersOnce(async (page) => {
        const last = page.slice(-1);
        await run(move!(last[0], to));
        return last;
      });
    },
  );

  it.runIf(startsAgain)('says so when it cannot go on after the last one shown', async () => {
    const { ids, next } = await pageOf(company, list, PAGE);
    await run(move!(ids.at(-1)!, 'last'));
    const res = await answerOf(company, list, { ...PAGE, cursor: next });
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toMatchObject([{ path: 'query.cursor' }]);
  });

  it.skipIf(!remove)('gives the others once when rows go, the last one shown too', async () => {
    await expectTheOthersOnce(async (page, later) => {
      const gone = [page[3], ...page.slice(-1), later[0], later[40]];
      await run(...gone.map((id) => remove!(id, company)));
      return gone;
    });
  });

  it.skipIf(!add)('gives the others once when rows come', async () => {
    await expectTheOthersOnce(async () => {
      await run(...add!(company));
      return [];
    });
  });

  it.skipIf(!remove)('ends when every row after the page is gone', async () => {
    let page = await pageOf(company, list, PAGE);
    let cursor = page.next;
    while (page.next !== null) {
      cursor = page.next;
      page = await pageOf(company, list, { ...PAGE, cursor });
    }
    await run(...page.ids.map((id) => remove!(id, company)));
    expect(await pageOf(company, list, { ...PAGE, cursor })).toMatchObject({ ids: [], next: null });
  });
});
