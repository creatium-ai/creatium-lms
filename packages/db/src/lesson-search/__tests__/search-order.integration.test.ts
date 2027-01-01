import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { isGone, ORDER_CASES } from '../../__tests__/lesson-order-cases.js';
import { seedOrderCase } from '../../__tests__/lesson-order-seeds.js';
import { SCORM_ITEM } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { seedScormPackage } from '../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as order from '../../courses/items/in-order.js';
import { launchItem } from '../../courses/items/launch.js';
import { confirmCompletion } from '../../courses/progress.js';
import * as schema from '../../schema.js';
import { searchMyLessons } from '../search.js';

const { attempts, courses, enrolments } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Who = { organisationId: string; userId: string };

const search = async ({ organisationId, userId }: Who, typed: string) =>
  (await searchMyLessons(t.db, { organisationId, userId, typed, limit: 50 }))?.items ?? [];

/** A lesson that is a page, found by its title, its description or a word in the page only. */
const lessonOf = async (index: number) => ({
  ...PAGE_ITEM,
  title: `Heading${index}`,
  description: `Outline${index}`,
  pageId: (await seedPage(t.db, org, `Secretly hidden${index}`)).pageId,
});

/** Which lessons the search opens the page of to this person. */
async function readable(who: Who, lessons: string[]): Promise<number[]> {
  const found = await search(who, 'secretly');
  return found.map(({ itemId }) => lessons.indexOf(itemId ?? '')).sort((a, b) => a - b);
}

describe('the search in a course whose lessons open in order', () => {
  it.each(ORDER_CASES)('leaves out the page of a locked lesson: $name', async (of) => {
    const who = await seedOrderCase(t.db, org, of, lessonOf);
    const kept = of.modules.flat().flatMap((state, index) => (isGone(state) ? [] : [index]));
    const open = kept.filter((index) => !of.locked.includes(index));
    expect(await readable(who, who.lessons)).toEqual(open);
    // The launch keeps the same lessons shut.
    for (const index of kept) {
      const { status } = await launchItem(t.db, { ...who, itemId: who.lessons[index] });
      expect(status, `lesson ${index}`).toBe(open.includes(index) ? 'launched' : 'opens_after');
    }
  });

  const start = () =>
    seedOrderCase(t.db, org, { name: 'two', modules: [['new', 'new']], locked: [1] }, lessonOf);

  it('skips order checks entirely for an unrestricted course', async () => {
    const who = await seedInModules(t.db, org, [await lessonOf(0)]);
    const waiting = vi.spyOn(order, 'waitingIn');
    try {
      expect(await search(who, 'hidden0')).toHaveLength(1);
      expect(waiting).not.toHaveBeenCalled();
    } finally {
      waiting.mockRestore();
    }
  });

  it('looks at no package rule of a deleted course', async () => {
    const who = await seedInModules(t.db, org, [SCORM_ITEM, SCORM_ITEM, await lessonOf(7)]);
    const first = await seedScormPackage(t.db, org, who.courseId, {
      target: { itemId: who.items[0] },
      lessonOrder: { identifier: 'A' },
    });
    await seedScormPackage(t.db, org, who.courseId, {
      target: { itemId: who.items[1] },
      storagePrefix: first.storagePrefix,
      lessonOrder: { identifier: 'B', rule: { id: 'A' } },
    });
    const waiting = vi.spyOn(order, 'waitingIn');
    try {
      expect(await search(who, 'hidden7')).toHaveLength(1);
      expect(waiting).toHaveBeenCalledOnce();
      // Nobody can delete a course that had learners, so this one is marked by hand.
      const gone = { published: false, deletedAt: new Date() };
      await t.db.update(courses).set(gone).where(eq(courses.id, who.courseId));
      expect(await search(who, 'hidden7')).toEqual([]);
      expect(waiting).toHaveBeenCalledOnce();
    } finally {
      waiting.mockRestore();
    }
  });

  it('finds a locked lesson by title and description, with nothing from its page', async () => {
    const who = await start();
    for (const typed of ['heading1', 'outline1']) {
      const [found, ...rest] = await search(who, typed);
      expect([found.itemId, rest]).toEqual([who.lessons[1], []]);
      expect(found.piece?.text ?? '').not.toContain('Secretly');
    }
    expect(await search(who, 'hidden1')).toEqual([]);
    expect(await search(who, 'heading1 hidden1')).toEqual([]);
  });

  it('keeps a locked checklist and footnote out of search until the lesson opens', async () => {
    const who = await start();
    const [item] = await t.db
      .select()
      .from(schema.courseItems)
      .where(eq(schema.courseItems.id, who.lessons[1]));
    if (!item.pageId) {
      throw new Error('Expected a page lesson');
    }
    const words = [
      { type: 'text', text: 'Wear gloves' },
      { type: 'footnote', attrs: { text: 'Nitrile' } },
    ];
    const task = {
      type: 'taskItem',
      attrs: { checked: false },
      content: [{ type: 'paragraph', content: words }],
    };
    const list = { type: 'taskList', content: [task] };
    await t.db
      .update(schema.lessonPages)
      .set({ doc: { type: 'doc', content: [list] } })
      .where(eq(schema.lessonPages.id, item.pageId));
    for (const term of ['gloves', 'nitrile', 'heading1 gloves']) {
      expect(await search(who, term)).toEqual([]);
    }
    const [preview] = await search(who, 'heading1');
    expect(preview.piece?.text ?? '').not.toMatch(/gloves|nitrile/i);
    const launched = await launchItem(t.db, { ...who, itemId: who.lessons[0] });
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    await confirmCompletion(t.db, { ...who, attemptId: launched.attempt.id });
    for (const term of ['gloves', 'nitrile']) {
      const hits = await search(who, term);
      expect(hits.map(({ itemId }) => itemId)).toEqual([who.lessons[1]]);
      expect(hits[0].piece?.text.toLowerCase()).toContain(term);
    }
  });

  it('finds the page as soon as the lesson before is completed', async () => {
    const who = await start();
    const launched = await launchItem(t.db, { ...who, itemId: who.lessons[0] });
    expect(await search(who, 'hidden1')).toEqual([]);
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    await confirmCompletion(t.db, { ...who, attemptId: launched.attempt.id });
    expect(await search(who, 'hidden1')).toHaveLength(1);
  });

  it('follows the course order when an optional lesson asks for a later one', async () => {
    const optional = { ...SCORM_ITEM, optional: true };
    const who = await seedInModules(t.db, org, [optional, SCORM_ITEM, await lessonOf(8)]);
    const first = await seedScormPackage(t.db, org, who.courseId, {
      target: { itemId: who.items[0] },
      lessonOrder: { identifier: 'A', rule: { id: 'B' } },
    });
    await seedScormPackage(t.db, org, who.courseId, {
      target: { itemId: who.items[1] },
      storagePrefix: first.storagePrefix,
      lessonOrder: { identifier: 'B' },
    });
    await t.db.update(courses).set({ inOrder: true }).where(eq(courses.id, who.courseId));
    expect(await search(who, 'hidden8')).toEqual([]);
    const launched = await launchItem(t.db, { ...who, itemId: who.items[1] });
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    expect(await search(who, 'hidden8')).toEqual([]);
    await t.db
      .update(attempts)
      .set({ completedAt: new Date() })
      .where(eq(attempts.id, launched.attempt.id));
    expect(await search(who, 'hidden8')).toHaveLength(1);
  });

  it('is not opened by what someone else has done', async () => {
    const who = await start();
    const other = await seedInModules(t.db, org, [{}]);
    await t.db
      .insert(enrolments)
      .values({ organisationId: org, userId: other.userId, courseId: who.courseId });
    const launched = await launchItem(t.db, {
      ...who,
      userId: other.userId,
      itemId: who.lessons[0],
    });
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    await confirmCompletion(t.db, {
      ...who,
      userId: other.userId,
      attemptId: launched.attempt.id,
    });
    expect(await search({ ...who, userId: other.userId }, 'hidden1')).toHaveLength(1);
    expect(await search(who, 'hidden1')).toEqual([]);
    await t.db.update(courses).set({ inOrder: false }).where(eq(courses.id, who.courseId));
    expect(await search(who, 'hidden1')).toHaveLength(1);
  });
});
