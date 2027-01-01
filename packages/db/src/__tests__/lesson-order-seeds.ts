import { eq } from 'drizzle-orm';
import { confirmCompletion } from '../courses/progress.js';
import { launchItem } from '../courses/items/launch.js';
import * as schema from '../schema.js';
import {
  hideItem,
  saveItems,
  seedInModules,
  setHidden,
  type InModules,
} from './course-item-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from './module-seeds.js';
import { seedScormPackage } from './scorm-seeds.js';
import { type Lesson, type OrderCase } from './lesson-order-cases.js';
import { type OpenTestDb } from './test-db.js';

const { courses } = schema;

/** What one lesson of a case is made of: the title, and anything else the seeding takes. */
export type LessonOf = (index: number) => Promise<Parameters<typeof seedItem>[3]>;

async function reach(
  db: OpenTestDb['db'],
  who: InModules,
  itemId: string,
  state: 'begun' | 'done',
) {
  const launched = await launchItem(db, { ...who, itemId });
  if (launched.status !== 'launched') {
    throw new Error(`the launch was refused: ${launched.status}`);
  }
  if (state === 'done') {
    await confirmCompletion(db, { ...who, attemptId: launched.attempt.id });
  }
}

/** Every lesson of the case but the first, which the course was seeded with. */
async function restOfLessons(
  db: OpenTestDb['db'],
  { organisationId, courseId, module: first }: InModules,
  modules: OrderCase['modules'],
  lessonOf: LessonOf,
): Promise<string[]> {
  const lessons: string[] = [];
  for (const [at, held] of modules.entries()) {
    const module = at === 0 ? first : await seedModule(db, { organisationId, courseId }, at);
    for (let place = at === 0 ? 1 : 0; place < held.length; place += 1) {
      lessons.push(await seedItem(db, module, place, await lessonOf(lessons.length + 1)));
    }
  }
  return lessons;
}

/** Started and finished lessons first, then those the author takes out or hides. */
async function reachAll(
  db: OpenTestDb['db'],
  who: InModules,
  lessons: readonly string[],
  states: readonly Lesson[],
): Promise<void> {
  for (const [index, state] of states.entries()) {
    if (state === 'begun' || state === 'done') {
      await reach(db, who, lessons[index], state);
    }
  }
  for (const [index, state] of states.entries()) {
    if (state === 'removed') {
      await saveItems(db, who, (tx) => hideItem(tx, lessons[index]));
    }
    if (state === 'hidden') {
      await saveItems(db, who, (tx) => setHidden(tx, lessons[index]));
    }
  }
}

/** A course as the case has it, with one person enrolled who got that far. */
export async function seedOrderCase(
  db: OpenTestDb['db'],
  organisationId: string,
  { modules, inOrder = true, optional = [], prerequisite }: OrderCase,
  contentOf: LessonOf,
): Promise<InModules & { lessons: string[] }> {
  const states = modules.flat();
  const lessonOf: LessonOf = async (index) => {
    const content = await contentOf(index);
    const item = prerequisite?.includes(index)
      ? { ...SCORM_ITEM, pageId: content?.pageId }
      : content;
    return { ...item, optional: optional.includes(index) };
  };
  const who = await seedInModules(db, organisationId, [await lessonOf(0)]);
  const lessons = [who.items[0]];
  lessons.push(...(await restOfLessons(db, who, modules, lessonOf)));
  if (prerequisite) {
    const [a, b] = prerequisite;
    const first = await seedScormPackage(db, organisationId, who.courseId, {
      target: { itemId: lessons[a] },
      lessonOrder: { identifier: 'A', rule: { id: 'B' } },
    });
    await seedScormPackage(db, organisationId, who.courseId, {
      target: { itemId: lessons[b] },
      storagePrefix: first.storagePrefix,
      lessonOrder: { identifier: 'B' },
    });
  }
  // Got that far before anyone asked for an order.
  await reachAll(db, who, lessons, states);
  await db.update(courses).set({ inOrder }).where(eq(courses.id, who.courseId));
  return { ...who, lessons };
}
