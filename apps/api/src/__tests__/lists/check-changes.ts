import { ErrorBody } from '@open-lms/contracts';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { CHANGES, type Changes } from './changes.js';
import { type ListedCompany } from './company.js';
import {
  answerOf,
  cursorGuard,
  listName,
  PAGE,
  pageOf,
  partsOf,
  restOf,
  type List,
} from './table.js';
import { openCase } from './undo.js';

type Company = () => ListedCompany;

function undoChanges(getCompany: Company, rollback: boolean) {
  // Each case finds the company as it was made, whatever a case before it moved or removed. The log
  // is read in a transaction of its own, which cannot be undone. It only gets more records.
  let undo: (() => Promise<void>) | undefined;
  beforeEach(async () => {
    undo = rollback ? await openCase(getCompany().world.db) : undefined;
  });
  afterEach(() => undo?.());
}

function changeCase(list: List, company: Company) {
  const { move, remove } = CHANGES[listName(list)];
  undoChanges(company, Boolean(move || remove));
  const run = async (...statements: ReturnType<NonNullable<Changes['remove']>>[]) => {
    for (const statement of statements) {
      await company().world.db.execute(statement);
    }
  };

  /** Without the person who asks, or what the list is of, there would be nothing to read on. */
  async function takeAway(ids: string[]) {
    const current = company();
    const needed = [current[list.who].id, ...partsOf(current, list)];
    const wrong = ids.find((id) => needed.includes(id));
    if (wrong !== undefined) {
      throw new Error(`${list.route} cannot be read any more without ${wrong}`);
    }
    await run(...ids.map((id) => remove!(id, current)));
  }

  /** Reads a page, lets something happen, reads on, and compares the rows it did not happen to. */
  async function expectTheOthersOnce(
    happens: (page: string[], later: string[]) => Promise<string[]>,
  ) {
    const current = company();
    const before = await restOf(current, list, PAGE);
    const { ids, next } = await pageOf(current, list, PAGE);
    const changed = await happens(ids, before.slice(PAGE.limit));
    const seen = [...ids, ...(await restOf(current, list, PAGE, next))];
    const others = before.filter((id) => !changed.includes(id));
    expect(seen.filter((id) => others.includes(id))).toEqual(others);
  }

  return { run, takeAway, expectTheOthersOnce };
}

function checkMoves(list: List, getCompany: Company, test: ReturnType<typeof changeCase>) {
  const { move, startsAgain } = CHANGES[listName(list)];
  const { run, expectTheOthersOnce } = test;
  it.skipIf(!move || startsAgain).each(['first', 'last'] as const)(
    'gives the others once when the last one shown is %s now',
    async (to) => {
      const company = getCompany();
      await expectTheOthersOnce(async (page) => {
        const last = page.slice(-1);
        await run(move!(last[0], to, company));
        if (list.route === '/progress/learning-paths/:pathId/learners') {
          const moved = await restOf(company, list, PAGE);
          expect(moved.at(to === 'first' ? 0 : -1)).toBe(last[0]);
        }
        return last;
      });
    },
  );

  it.runIf(startsAgain)('says so when it cannot go on after the last one shown', async () => {
    const company = getCompany();
    const { ids, next } = await pageOf(company, list, PAGE);
    await run(move!(ids.at(-1)!, 'last', company));
    const res = await answerOf(company, list, { ...PAGE, cursor: next });
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toMatchObject([{ path: 'query.cursor' }]);
  });
}

export function checkChanges(list: List, getCompany: Company) {
  const { remove, add } = CHANGES[listName(list)];
  const test = changeCase(list, getCompany);
  const { run, takeAway, expectTheOthersOnce } = test;
  checkMoves(list, getCompany, test);

  it.skipIf(!remove)('gives the others once when rows go, the last one shown too', async () => {
    await expectTheOthersOnce(async (page, later) => {
      const gone = [page[3], ...page.slice(-1), later[0], later[40]];
      await takeAway(gone);
      return gone;
    });
  });

  it.skipIf(!add)('gives the others once when rows come', async () => {
    await expectTheOthersOnce(async () => {
      await run(...add!(getCompany()));
      return [];
    });
  });

  it.skipIf(!remove)('ends when every row after the page is gone', async () => {
    const company = getCompany();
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
}
