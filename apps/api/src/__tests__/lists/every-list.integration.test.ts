import { ErrorBody, type ReportCourseList } from '@open-lms/contracts';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor } from '../world.js';
import { ROWS } from './alike.js';
import { CHANGES, type Changes } from './changes.js';
import { openListedCompany, type ListedCompany } from './company.js';
import {
  answerOf,
  cursorGuard,
  LISTS,
  pagedRoutes,
  pageOf,
  partsOf,
  restOf,
  rowsOf,
  type List,
} from './table.js';
import { SELECTED } from './selected.js';
import { openCase } from './undo.js';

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

const listAt = (route: string): List => LISTS.find((list) => list.route === route)!;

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
  it.each(COUNTS)('of %s, %s, is the rows of the list', async (route, name, rows, asked) => {
    const list = listAt(rows);
    const { body } = await answerOf(company, { ...list, route }, {});
    const listed = await restOf(company, list, { ...PAGE, ...asked });
    expect((body as Record<string, number>)[name]).toBe(listed.length);
  });

  it('of a course is its learners, finished or not', async () => {
    const list = listAt('/progress/courses/:courseId/learners');
    const courses: ReportCourseList['items'] = [];
    const report = listAt('/progress/courses');
    const check = cursorGuard(report);
    let cursor: string | null = null;
    do {
      check(cursor);
      const asked = { limit: 100, cursor };
      const { body } = await answerOf(company, report, asked);
      const page = body as ReportCourseList;
      courses.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor !== null);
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

  // Each case finds the company as it was made, whatever a case before it moved or removed. The log
  // is read in a transaction of its own, which cannot be undone. It only gets more records.
  let undo: (() => Promise<void>) | undefined;
  beforeEach(async () => {
    undo = move || remove ? await openCase(company.world.db) : undefined;
  });
  afterEach(() => undo?.());

  const run = async (...statements: ReturnType<NonNullable<Changes['remove']>>[]) => {
    for (const statement of statements) {
      await company.world.db.execute(statement);
    }
  };

  /** Without the person who asks, or what the list is of, there would be nothing to read on. */
  async function takeAway(ids: string[]) {
    const needed = [company[list.who].id, ...partsOf(company, list)];
    const wrong = ids.find((id) => needed.includes(id));
    if (wrong !== undefined) {
      throw new Error(`${list.route} cannot be read any more without ${wrong}`);
    }
    await run(...ids.map((id) => remove!(id, company)));
  }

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
        if (list.route === '/progress/learning-paths/:pathId/learners') {
          const moved = await restOf(company, list, PAGE);
          expect(moved.at(to === 'first' ? 0 : -1)).toBe(last[0]);
        }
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
      await takeAway(gone);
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
    const check = cursorGuard(list);
    let page = await pageOf(company, list, PAGE);
    let cursor = page.next;
    while (page.next !== null) {
      cursor = page.next;
      check(cursor);
      page = await pageOf(company, list, { ...PAGE, cursor });
    }
    await takeAway(page.ids);
    expect(await pageOf(company, list, { ...PAGE, cursor })).toMatchObject({ ids: [], next: null });
  });
});
