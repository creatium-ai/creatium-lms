import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, setOpening, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { removalOf } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { courseItems } from '../../../schema.js';
import {
  copyCourse,
  findCourseModules,
  type OpeningCondition,
  type OpensWhen,
  restoreItem,
  saveCourseModules,
} from '../../index.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const after = (...conditions: OpeningCondition[]): { opensWhen: OpensWhen } => ({
  opensWhen: { match: 'all', conditions },
});
const course = () => seedInModules(t.db, org, [{}, {}, {}]);

interface Sent {
  /** What each lesson is sent with. Null: it is taken out. */
  lessons?: (object | null)[];
  module?: object;
  revision?: number;
}

/** Saves the course as its author sends it. What is left out is not spoken of. */
const save = (who: InModules, { lessons = [], module = {}, revision = 0 }: Sent) =>
  saveCourseModules(t.db, unnamed(org), {
    courseId: who.courseId,
    revision,
    wasPublished: true,
    modules: [
      {
        ...{ id: who.module.id, title: 'First', ...module },
        items: who.items.flatMap((id, at) =>
          lessons[at] === null
            ? []
            : [{ ...{ id, title: `Part ${at}`, description: null }, ...lessons[at] }],
        ),
      },
    ],
  });

const stored = async (courseId: string) => {
  const found = await findCourseModules(t.db, org, courseId);
  return (found?.modules ?? []).flatMap((module) =>
    [module, ...module.items].map(({ opensWhen }) => opensWhen ?? null),
  );
};

it('keeps the conditions of a lesson, and changes nothing when they are sent again', async () => {
  const who = await course();
  const [a, b] = who.items;
  const sent = { lessons: [{}, {}, after({ lesson: a, percent: 80 }, { lesson: b })] };
  expect(await save(who, sent)).toMatchObject({ status: 'saved' });
  const kept = [null, null, null, after({ lesson: a, percent: 80 }, { lesson: b }).opensWhen];
  expect(await stored(who.courseId)).toEqual(kept);
  const again = { lessons: [{}, {}, { opensAt: null, ...sent.lessons[2] }], revision: 1 };
  expect(await save(who, again)).toMatchObject({ status: 'saved', counts: null });
  // A save that does not speak of them, as an older page sends it.
  expect(await save(who, { revision: 1, module: { title: 'New name' } })).toMatchObject({
    counts: { modulesChanged: 1, itemsChanged: 0 },
  });
  expect(await stored(who.courseId)).toEqual(kept);
  const none = { opensAt: null, opensAfterDays: null, opensWhen: null };
  await save(who, { revision: 2, lessons: [{}, {}, none] });
  expect(await stored(who.courseId)).toEqual([null, null, null, null]);
});

/** As the API sends it: the parts of an opening always come together. */
const given = (...conditions: OpeningCondition[]) => ({ opensAt: null, ...after(...conditions) });

describe('a save is refused, and nothing is changed', () => {
  const refused: [string, (who: InModules) => Sent, string][] = [
    [
      'for a lesson that waits for itself',
      (w) => ({ lessons: [given({ lesson: w.items[0] })] }),
      'waits_in_circle',
    ],
    [
      'for two that wait for each other',
      (w) => ({ lessons: [given({ lesson: w.items[1] }), given({ lesson: w.items[0] })] }),
      'waits_in_circle',
    ],
    [
      'for a module that waits for its own lesson',
      (w) => ({ module: given({ lesson: w.items[0] }) }),
      'waits_in_circle',
    ],
    [
      'for a name that is nowhere',
      () => ({ lessons: [given({ lesson: crypto.randomUUID() })] }),
      'unknown',
    ],
  ];
  it.each(refused)('%s', async (_, sent, status) => {
    const who = await course();
    expect(await save(who, sent(who))).toEqual({ status });
    expect(await stored(who.courseId)).toEqual([null, null, null, null]);
  });

  it('for a lesson of another course', async () => {
    const [who, other] = [await course(), await course()];
    const sent = { lessons: [given({ lesson: other.items[0] })] };
    expect(await save(who, sent)).toEqual({ status: 'unknown' });
  });
});

it('keeps a condition whose lesson is taken out, so its author can see it', async () => {
  const who = await course();
  const [a] = who.items;
  const waits = given({ lesson: a });
  await save(who, { lessons: [{}, waits] });
  expect(await save(who, { lessons: [null, waits], revision: 1 })).toMatchObject({
    status: 'saved',
  });
  expect(await stored(who.courseId)).toEqual([null, after({ lesson: a }).opensWhen, null]);
  // A copy is of what is there now.
  const copy = await copyCourse(t.db, unnamed(org), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw Error('Missing copy');
  }
  expect(await stored(copy.course.id)).toEqual([null, null, null]);
});

it('names the lessons and modules of the copy in a copy', async () => {
  const who = await course();
  const [a] = who.items;
  await save(who, { lessons: [{}, given({ lesson: a, percent: 70 })] });
  const copy = await copyCourse(t.db, unnamed(org), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw Error('Missing copy');
  }
  const found = await findCourseModules(t.db, org, copy.course.id);
  const [first, second] = found?.modules[0].items ?? [];
  expect(first.id).not.toBe(a);
  expect(second.opensWhen).toEqual(after({ lesson: first.id, percent: 70 }).opensWhen);
});

describe('a lesson that comes back', () => {
  const restore = async (who: InModules, itemId: string) =>
    restoreItem(t.db, unnamed(org), {
      courseId: who.courseId,
      itemId,
      removal: await removalOf(t.db, itemId),
      wasPublished: true,
    });
  const waitsOf = async (itemId: string) => {
    const [row] = await t.db
      .select({ opensWhen: courseItems.opensWhen })
      .from(courseItems)
      .where(and(eq(courseItems.id, itemId), isNull(courseItems.removedAt)));
    return row.opensWhen;
  };

  it('is waited for again, and waits again itself', async () => {
    const who = await course();
    const [a, b, c] = who.items;
    await save(who, { lessons: [{}, given({ lesson: a }), given({ lesson: b })] });
    await save(who, { lessons: [{}, null], revision: 1 });
    expect(await restore(who, b)).toMatchObject({ status: 'restored' });
    expect(await waitsOf(b)).toEqual(after({ lesson: a }).opensWhen);
    expect(await waitsOf(c)).toEqual(after({ lesson: b }).opensWhen);
  });

  it('closes no circle with what was set while it was away', async () => {
    const who = await course();
    const [a, b, c] = who.items;
    await save(who, { lessons: [{}, given({ lesson: a }), given({ lesson: b })] });
    await save(who, { lessons: [{}, null], revision: 1 });
    await setOpening(t.db, a, after({ lesson: c }));
    expect(await restore(who, b)).toMatchObject({ status: 'restored' });
    expect([await waitsOf(b), await waitsOf(c)]).toEqual([null, null]);
    expect(await waitsOf(a)).toEqual(after({ lesson: c }).opensWhen);
  });
});
