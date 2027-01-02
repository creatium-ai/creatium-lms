import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { type InModules, seedInModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { collectionItem, ENTRY_FIELDS } from '../../../__tests__/module-seeds.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { launchItem } from '../../items/launch.js';
import { type ItemGroups, saveCourseModules } from '../../modules/index.js';
import {
  addEntry,
  approveEntry,
  changeEntry,
  type CollectionForm,
  listCourseEntries,
  listMyEntries,
  type NewEntry,
  removeEntry,
  removeMyEntry,
} from '../index.js';

/** Fits every form here. That answers fit their form is held by the contract. */
export const says =
  (word: string, fieldId: string = ENTRY_FIELDS.name) =>
  () => [{ fieldId, label: 'Word', value: word }];
const PAGE = { limit: 50 };

/** Someone who opened a collection, with what they can do in it. */
export async function joined(db: TestDb, { courseId, items }: InModules, userId: string) {
  const [{ organisationId }] = await db
    .select()
    .from(schema.courses)
    .where(eq(schema.courses.id, courseId));
  const attemptOf = async () => {
    const opened = await launchItem(db, { organisationId, userId, courseId, itemId: items[0] });
    if (opened.status !== 'launched') {
      throw new Error(opened.status);
    }
    return opened.attempt.id;
  };
  const mine = { organisationId, userId, attemptId: await attemptOf() };
  /** `told`: who would read it, as the page said. */
  const add = (
    word = 'Onboarding',
    id: string = randomUUID(),
    told: Pick<NewEntry, 'seenBy' | 'ownGroupIn'> = {},
  ) => addEntry(db, { ...mine, ...told, id, check: says(word) });
  return {
    mine,
    attemptOf,
    add,
    /** Adds, and answers with what was added. */
    added: async (word?: string) => {
      const result = await add(word);
      if (result.status !== 'saved') {
        throw new Error(result.status);
      }
      return result.entry.entry;
    },
    /** `asked`: the fields that were on the page. */
    change: (
      entry: { id: string; updatedAt: Date },
      word: string,
      asked: string[] = [ENTRY_FIELDS.name],
    ) =>
      changeEntry(db, {
        ...{ ...mine, entryId: entry.id, was: entry.updatedAt },
        ...{ asked, check: says(word) },
      }),
    remove: (entryId: string) => removeMyEntry(db, { ...mine, entryId }),
    list: (page: { search?: string; groupId?: string } = {}) =>
      listMyEntries(db, mine, { ...PAGE, ...page }),
    /** The words on the page this person gets. */
    words: async (search?: string) => {
      const result = await listMyEntries(db, mine, { ...PAGE, search });
      return result.status === 'found' ? wordsOf(result.page.items) : result.status;
    },
  };
}

export const wordsOf = (items: { entry: { answers: { value: string }[] } }[]) =>
  items.map(({ entry }) => entry.answers[0].value);

/** A published course with one collection, its first learner, and what an author can do. */
export async function seedCollection(
  db: TestDb,
  org: string,
  settings: Partial<CollectionForm> = {},
) {
  const who = await seedInModules(db, org, [collectionItem(settings)]);
  const { courseId } = who;
  const actor = unnamed(org);
  const setForm = (form: Partial<CollectionForm>) =>
    db
      .update(schema.courseItems)
      .set({ collection: collectionItem(form).collection })
      .where(eq(schema.courseItems.id, who.items[0]));
  /** Saves the form as its author does, with the whole course. */
  const save = async (form: Partial<CollectionForm>, groups: ItemGroups = {}) => {
    const isIt = eq(schema.courses.id, courseId);
    const [{ modulesRevision }] = await db.select().from(schema.courses).where(isIt);
    const { title, ...content } = collectionItem(form);
    const items = [
      { id: who.items[0], title, description: null, content: { ...content, ...groups } },
    ];
    return saveCourseModules(db, actor, {
      courseId,
      revision: modulesRevision,
      modules: [{ id: who.module.id, title: 'Words', items }],
    });
  };
  return {
    ...who,
    save,
    first: await joined(db, who, who.userId),
    join: async (userId: string) => {
      const { enrolments, users } = schema;
      // Somebody who was only invited opens no lesson.
      await db.update(users).set({ status: 'active' }).where(eq(users.id, userId));
      await db.insert(enrolments).values({ organisationId: org, courseId, userId });
      return joined(db, who, userId);
    },
    setForm,
    approve: (entry: { id: string; updatedAt: Date }) =>
      approveEntry(db, actor, { courseId, entryId: entry.id, was: entry.updatedAt }),
    takeOut: (entryId: string) => removeEntry(db, actor, { courseId, entryId }),
    listed: async (show: 'waiting' | 'shown' = 'shown') => {
      const page = await listCourseEntries(db, { organisationId: org, courseId, show, ...PAGE });
      return page && wordsOf(page.items);
    },
  };
}
