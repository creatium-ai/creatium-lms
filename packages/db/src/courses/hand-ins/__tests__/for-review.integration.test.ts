import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem } from '../../../__tests__/course-item-seeds.js';
import { deactivate } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { readCourseGrading } from '../../course-grades.js';
import { listKeptResults } from '../../scores.js';
import { countAssignments, findHandIn, listHandIns } from '../index.js';
import { ACCEPT, seedAssignment } from './assignment-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

type Seeded = Awaited<ReturnType<typeof seedAssignment>>;

describe('work that is listed no longer', () => {
  it.each([
    ['its lesson was taken out', (a: Seeded) => hideItem(t.db, a.items[0])],
    ['its learner was deactivated', (a: Seeded) => deactivate(t.db, a.userId)],
  ])('is that where %s', async (_when, change) => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    expect((await a.list()).items).toHaveLength(1);
    await change(a);
    expect((await a.list()).items).toEqual([]);
    expect(await findHandIn(t.db, { ...a.of, handInId: id })).toBeUndefined();
    expect(await a.review(id)).toEqual({ status: 'not_found' });
  });

  it('gives no score once its lesson was taken out', async () => {
    const a = await seedAssignment(t.db, org);
    await a.review(await a.handedIn(), { ...ACCEPT, score: 80 });
    const scores = async () => [
      (await listKeptResults(t.db, org, [a.id])).map(({ handIn }) => handIn?.score),
      (await readCourseGrading(t.db, a))?.hasScores,
    ];
    expect(await scores()).toEqual([[80], true]);
    await hideItem(t.db, a.items[0]);
    expect(await scores()).toEqual([[], false]);
    expect(await countAssignments(t.db, a.of)).toBe(0);
  });
});

describe('the order of the list', () => {
  /** Three pieces of work, handed in and reviewed in another order than they were made. */
  async function three() {
    const a = await seedAssignment(t.db, org, ['Second task', 'Third task']);
    const made: string[] = [];
    for (const itemId of a.items) {
      const id = crypto.randomUUID();
      await a.handIn('My plan', id, { attemptId: await a.attemptOf(itemId) });
      made.push(id);
    }
    const [first, second, third] = made;
    const ordered = [second, third, first];
    const day = (index: number) => new Date(Date.UTC(2026, 0, index + 1));
    const set = async (at: 'handedInAt' | 'reviewedAt') => {
      for (const [index, id] of ordered.entries()) {
        const one = eq(schema.handIns.id, id);
        await t.db
          .update(schema.handIns)
          .set({ [at]: day(index) })
          .where(one);
      }
    };
    /** Every page of one, as somebody reads on. */
    const pages = async (show: 'waiting' | 'reviewed') => {
      const ids: string[][] = [];
      let after: Awaited<ReturnType<typeof listHandIns>>['next'] = null;
      do {
        const page = await listHandIns(t.db, {
          ...a.of,
          show,
          limit: 2,
          after: after ?? undefined,
        });
        ids.push(page.items.map(({ handIn }) => handIn.id));
        after = page.next;
      } while (after !== null);
      return ids;
    };
    return { a, ordered, set, pages };
  }

  it('begins with what waits longest, and goes on where a page ended', async () => {
    const { ordered, set, pages } = await three();
    await set('handedInAt');
    expect(await pages('waiting')).toEqual([ordered.slice(0, 2), ordered.slice(2)]);
  });

  it('begins with the newest answer among those that were reviewed', async () => {
    const { a, ordered, set, pages } = await three();
    for (const id of ordered) {
      await a.review(id);
    }
    await set('reviewedAt');
    const newest = [...ordered].reverse();
    expect(await pages('reviewed')).toEqual([newest.slice(0, 2), newest.slice(2)]);
  });
});
