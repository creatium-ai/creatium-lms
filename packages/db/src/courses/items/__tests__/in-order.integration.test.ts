import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  hideItem,
  saveItems,
  seedInModules,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { seedEnrolment, stored } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { launchCourse } from '../../launch.js';
import { confirmCompletion } from '../../progress.js';
import { launchItem } from '../launch.js';
import { findMyOutline } from '../outline.js';

const { courseItems, courseModules, courses } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const setInOrder = (courseId: string, inOrder: boolean) =>
  t.db.update(courses).set({ inOrder }).where(eq(courses.id, courseId));

const NAMES = ['First', 'Second', 'Third', 'Fourth'];

/** Someone enrolled in a course of this many lessons. */
async function lessons(count: number, inOrder = true): Promise<InModules> {
  const who = await seedInModules(
    t.db,
    org,
    NAMES.slice(0, count).map((title) => ({ title })),
  );
  await setInOrder(who.courseId, inOrder);
  return who;
}

const courseOf = ({ organisationId, courseId }: InModules) => ({ organisationId, courseId });

const open = async (who: InModules, itemId: string) =>
  (await launchItem(t.db, { ...who, itemId })).status;

async function finish(who: InModules, itemId: string): Promise<void> {
  const launched = await launchItem(t.db, { ...who, itemId });
  if (launched.status !== 'launched') {
    throw new Error(`the launch was refused: ${launched.status}`);
  }
  await confirmCompletion(t.db, { ...who, attemptId: launched.attempt.id });
}

/** What the learner's page says each lesson waits for. */
async function waits(who: InModules): Promise<Record<string, string | null>> {
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw new Error(`no outline: ${result.status}`);
  }
  const items = result.outline.modules.flatMap((module) => module.items);
  return Object.fromEntries(items.map((item) => [item.title, item.opensAfter?.title ?? null]));
}

describe('a course whose lessons open in order', () => {
  it('waits for the previous required lesson across an optional one', async () => {
    const who = await lessons(3);
    await t.db.update(courseItems).set({ optional: true }).where(eq(courseItems.id, who.items[1]));
    expect(await waits(who)).toEqual({ First: null, Second: 'First', Third: 'First' });
    await finish(who, who.items[0]);
    expect(await open(who, who.items[2])).toBe('launched');
  });

  it('refuses a lesson before its turn, and keeps nothing of the try', async () => {
    const who = await lessons(3);

    expect(await open(who, who.items[1])).toBe('opens_after');
    expect(await open(who, who.items[2])).toBe('opens_after');
    expect(await stored.attemptsOf(t.db, who.id)).toEqual([]);
  });

  it('opens the next one when a lesson is finished, not when it is started', async () => {
    const who = await lessons(3);
    expect(await open(who, who.items[0])).toBe('launched');
    expect(await open(who, who.items[1])).toBe('opens_after');

    await finish(who, who.items[0]);

    expect(await open(who, who.items[1])).toBe('launched');
    expect(await open(who, who.items[2])).toBe('opens_after');
  });

  it('says of each lesson which one comes first', async () => {
    const who = await lessons(3);
    expect(await waits(who)).toEqual({ First: null, Second: 'First', Third: 'Second' });
    await finish(who, who.items[0]);
    expect(await waits(who)).toEqual({ First: null, Second: null, Third: 'Second' });
  });

  it('goes on from the last lesson of a module to the first of the next', async () => {
    const who = await lessons(2);
    const later = await seedModule(t.db, courseOf(who), 1);
    const itemId = await seedItem(t.db, later, 0, { title: 'Next module' });

    await finish(who, who.items[0]);
    expect(await waits(who)).toMatchObject({ 'Next module': 'Second' });
    await finish(who, who.items[1]);
    expect(await open(who, itemId)).toBe('launched');
  });

  it('tells someone with no standing nothing about the order', async () => {
    const who = await lessons(2);
    const stranger = await seedEnrolment(t.db, org);
    const asStranger = { ...who, userId: stranger.userId };
    expect(await open(asStranger, who.items[1])).toBe('not_enrolled');
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, who.courseId));
    expect(await open(who, who.items[1])).toBe('not_published');
  });
});

describe('turning it on', () => {
  it('takes no started or finished lesson away', async () => {
    const who = await lessons(4, false);
    await open(who, who.items[1]);
    await finish(who, who.items[2]);

    await setInOrder(who.courseId, true);

    expect(await waits(who)).toEqual({ First: null, Second: null, Third: null, Fourth: 'Second' });
    expect(await open(who, who.items[1])).toBe('launched');
    expect(await open(who, who.items[2])).toBe('launched');
    expect(await open(who, who.items[3])).toBe('opens_after');
  });

  it('and off again opens everything', async () => {
    const who = await lessons(3);
    await setInOrder(who.courseId, false);
    expect(await open(who, who.items[2])).toBe('launched');
  });

  it('changes nothing in a course that is one thing of its own', async () => {
    const who = await seedEnrolment(t.db, org);
    await setInOrder(who.courseId, true);
    expect((await launchCourse(t.db, who)).status).toBe('launched');
  });
});

describe('a course that never had it on', () => {
  it('starts without it, opens every lesson and says nothing of an order', async () => {
    const who = await seedInModules(t.db, org, [{}, {}]);
    const [course] = await t.db.select().from(courses).where(eq(courses.id, who.courseId));
    expect(course.inOrder).toBe(false);

    const result = await findMyOutline(t.db, who);
    const items = result.status === 'found' ? result.outline.modules[0].items : [];
    expect(items.map((item) => 'opensAfter' in item)).toEqual([false, false]);
    expect(await open(who, who.items[1])).toBe('launched');
  });
});

describe('when the author changes the course', () => {
  const place = (itemId: string, position: number) =>
    t.db.update(courseItems).set({ position }).where(eq(courseItems.id, itemId));

  it('a lesson taken out is waited for no more', async () => {
    const who = await lessons(3);
    await finish(who, who.items[0]);
    await saveItems(t.db, who, (tx) => hideItem(tx, who.items[1]));
    expect(await waits(who)).toEqual({ First: null, Third: null });
    expect(await open(who, who.items[2])).toBe('launched');
  });

  it('a lesson moved to the front comes first, and what was started stays open', async () => {
    const who = await lessons(3);
    await finish(who, who.items[0]);
    await open(who, who.items[1]);
    await place(who.items[2], 9);
    await place(who.items[1], 8);
    await place(who.items[0], 7);
    await place(who.items[2], 0);

    expect(await waits(who)).toEqual({ Third: null, First: null, Second: null });
    expect(await open(who, who.items[2])).toBe('launched');
  });

  it('a module that is moved takes its lessons along', async () => {
    const who = await lessons(1);
    const other = await seedModule(t.db, courseOf(who), 1);
    await seedItem(t.db, other, 0, { title: 'Moved' });
    expect(await waits(who)).toEqual({ First: null, Moved: 'First' });

    const move = (id: string, position: number) =>
      t.db.update(courseModules).set({ position }).where(eq(courseModules.id, id));
    await move(who.module.id, 5);
    await move(other.id, 0);

    expect(await waits(who)).toEqual({ Moved: null, First: 'Moved' });
  });

  it('a lesson added to a finished course opens, and the one after it waits', async () => {
    const who = await lessons(2);
    await finish(who, who.items[0]);
    await finish(who, who.items[1]);
    await seedItem(t.db, who.module, 2, { title: 'Added' });
    await seedItem(t.db, who.module, 3, { title: 'Last' });
    expect(await waits(who)).toEqual({ First: null, Second: null, Added: null, Last: 'Added' });
  });
});
