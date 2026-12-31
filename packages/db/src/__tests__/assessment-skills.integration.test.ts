import { eq, sql } from 'drizzle-orm';
import { afterAll, assert, beforeAll, expect, it } from 'vitest';
import { copyCourse } from '../courses/copy/index.js';
import { deleteCourse } from '../courses/delete.js';
import { findCourseModules, saveCourseModules, type SentModule } from '../courses/modules/index.js';
import { deleteOldItems, listRemovedItems } from '../courses/modules/removed.js';
import { restoreItem } from '../courses/modules/restore.js';
import { timeText } from '../courses/raw.js';
import { restoreCourse } from '../courses/restore.js';
import { addScormPackage } from '../courses/scorm/index.js';
import { addLibraryItem, setLibraryItemArchived, updateLibraryItem } from '../library/index.js';
import { assessmentSkills, courseItems, skills } from '../schema.js';
import { listSkills } from '../skills.js';
import { LINK_CONTENT, seedCourse, unnamed } from './course-seeds.js';
import { seedLtiTool } from './lti-seeds.js';
import { toolItem } from './module-seeds.js';
import { newPackage } from './scorm-seeds.js';
import {
  openTestDb,
  type OpenTestDb,
  seedOrganisation,
  seedSkill,
  SQLSTATE,
  sqlStateOf,
} from './test-db.js';

let t: OpenTestDb;
let org: string;
let other: string;
let toolId: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
  toolId = (await seedLtiTool(t.db, org)).id;
});
afterAll(() => t.close());

const draft = () =>
  seedCourse(t.db, org, { published: false, kind: null, contentUrl: null, completionRule: null });
const quiz = (skillIds: string[]) => ({
  title: 'Quiz',
  description: null,
  thumbnailUrl: null,
  content: { ...toolItem(toolId), activity: 'assessment' as const, skillIds },
});
const save = (courseId: string, items: SentModule['items'], revision = 0) =>
  saveCourseModules(t.db, unnamed(org), {
    courseId,
    revision,
    modules: [{ title: 'Part', items }],
  });
const first = async (courseId: string) =>
  (await findCourseModules(t.db, org, courseId))?.modules[0]?.items[0];
const count = async (id: string) =>
  (await listSkills(t.db, org, 100)).items.find((item) => item.id === id)?.assessmentCount;

it('replaces both activity checks without scanning existing lessons during migration', async () => {
  const { rows } = await t.db.execute(sql`
    select conname, convalidated from pg_constraint
    where conname in ('course_items_activity_fits_kind', 'library_items_activity_fits_kind')
    order by conname`);
  expect(rows).toEqual([
    { conname: 'course_items_activity_fits_kind', convalidated: false },
    { conname: 'library_items_activity_fits_kind', convalidated: false },
  ]);
});

it('copies tool assessment skills independently into a course and its duplicate', async () => {
  const skill = await seedSkill(t.db, org);
  const library = await addLibraryItem(t.db, unnamed(org), quiz([skill]));
  assert(typeof library === 'object');
  const courseId = await draft();
  await save(courseId, [{ libraryItemId: library.id }]);
  const copy = await copyCourse(t.db, unnamed(org), courseId);
  assert(copy && copy !== 'copy_deleted');
  expect(await count(skill)).toBe(3);
  const original = await first(courseId);
  assert(original);
  const copied = await first(copy.course.id);
  expect(copied?.id).not.toBe(original.id);
  expect(copied?.skillIds).toEqual([skill]);
  await updateLibraryItem(t.db, unnamed(org), library.id, { content: quiz([]).content });
  expect(await count(skill)).toBe(2);
  await save(courseId, [{ ...quiz([]), id: original.id }], 1);
  expect(await count(skill)).toBe(1);
  expect((await first(copy.course.id))?.skillIds).toEqual([skill]);
  await save(copy.course.id, []);
  expect(await count(skill)).toBe(0);
});

it('returns the edited skills when a keyed retry refers to a deleted skill', async () => {
  const original = await seedSkill(t.db, org);
  const replacement = await seedSkill(t.db, org);
  const actor = unnamed(org);
  const request = { ...quiz([original]), key: crypto.randomUUID() };
  const added = await addLibraryItem(t.db, actor, request);
  assert(typeof added === 'object');
  const { content } = quiz([replacement]);
  const edited = await updateLibraryItem(t.db, actor, added.id, { content });
  expect(edited).toMatchObject({ skillIds: [replacement] });
  await t.db.delete(skills).where(eq(skills.id, original));
  expect(await addLibraryItem(t.db, actor, request)).toEqual(edited);
  expect(await count(replacement)).toBe(1);
});

it('rejects a foreign skill on both paths and enforces the tenant keys in SQL', async () => {
  const foreign = await seedSkill(t.db, other);
  const courseId = await draft();
  expect(await save(courseId, [quiz([foreign])])).toEqual({ status: 'no_such_skill' });
  expect(await addLibraryItem(t.db, unnamed(org), quiz([foreign]))).toBe('no_such_skill');
  await save(courseId, [quiz([])]);
  const item = await first(courseId);
  assert(item);
  for (const organisationId of [org, other]) {
    const link = { organisationId, courseItemId: item.id, skillId: foreign };
    expect(await sqlStateOf(t.db.insert(assessmentSkills).values(link))).toBe(SQLSTATE.foreignKey);
  }
});

it('keeps an assessment tool through deletion and restore, excluding it while deleted', async () => {
  const skill = await seedSkill(t.db, org);
  const courseId = await draft();
  await save(courseId, [quiz([skill])]);
  expect(await count(skill)).toBe(1);
  await deleteCourse(t.db, unnamed(org), courseId);
  expect(await count(skill)).toBe(0);
  await restoreCourse(t.db, unnamed(org), courseId);
  expect((await first(courseId))?.skillIds).toEqual([skill]);
  expect(await count(skill)).toBe(1);
});

it('counts only active assessments after archival and package replacement', async () => {
  const skill = await seedSkill(t.db, org);
  const library = await addLibraryItem(t.db, unnamed(org), quiz([skill]));
  assert(typeof library === 'object');
  const courseId = await draft();
  await save(courseId, [{ libraryItemId: library.id }]);
  await setLibraryItemArchived(t.db, unnamed(org), library.id, true);
  expect(await count(skill)).toBe(1);
  const item = await first(courseId);
  assert(item);
  const target = { itemId: item.id };
  await addScormPackage(t.db, unnamed(org), { ...newPackage(courseId), target });
  expect(await count(skill)).toBe(0);
  expect((await first(courseId))?.skillIds).toEqual([]);
});

it('ignores old skill associations on plain assessment links', async () => {
  const skillId = await seedSkill(t.db, org);
  const content = { ...LINK_CONTENT, activity: 'assessment' as const };
  const library = await addLibraryItem(t.db, unnamed(org), { ...quiz([]), content });
  assert(typeof library === 'object');
  const courseId = await draft();
  await save(courseId, [{ libraryItemId: library.id }]);
  const item = await first(courseId);
  assert(item);
  await t.db.insert(assessmentSkills).values([
    { organisationId: org, skillId, libraryItemId: library.id },
    { organisationId: org, skillId, courseItemId: item.id },
  ]);
  expect(await count(skillId)).toBe(0);
  expect((await first(courseId))?.skillIds).toEqual([]);
});

it('removes links when a skill goes away', async () => {
  const skill = await seedSkill(t.db, org);
  const courseId = await draft();
  await save(courseId, [quiz([skill])]);
  await t.db.delete(skills).where(eq(skills.id, skill));
  expect((await first(courseId))?.skillIds).toEqual([]);
});

it('keeps the same skill selection when a hidden assessment is restored', async () => {
  const skill = await seedSkill(t.db, org);
  const replacement = await seedSkill(t.db, org);
  const courseId = await draft();
  expect((await save(courseId, [quiz([skill])])).status).toBe('saved');
  const original = await first(courseId);
  assert(original);
  const links = () =>
    t.db.select().from(assessmentSkills).where(eq(assessmentSkills.courseItemId, original.id));
  const selection = await links();
  expect(selection).toMatchObject([{ skillId: skill }]);
  expect(await count(skill)).toBe(1);

  expect((await save(courseId, [], 1)).status).toBe('saved');
  expect(await first(courseId)).toBeUndefined();
  expect(await count(skill)).toBe(0);
  expect(await links()).toEqual(selection);
  const removed = await listRemovedItems(t.db, { organisationId: org, courseId, limit: 1 });
  expect(removed?.items).toMatchObject([{ id: original.id }]);
  const removal = removed?.items[0]?.removal;
  assert(removal);
  const restored = await restoreItem(t.db, unnamed(org), {
    courseId,
    itemId: original.id,
    removal,
  });
  assert(restored.status === 'restored');
  expect(await first(courseId)).toMatchObject({ id: original.id, skillIds: [skill] });
  expect(await links()).toEqual(selection);
  expect(await count(skill)).toBe(1);

  const edited = { ...quiz([replacement]), id: original.id };
  expect((await save(courseId, [edited], restored.course.revision)).status).toBe('saved');
  expect(await count(skill)).toBe(0);
  expect(await count(replacement)).toBe(1);
  expect(await links()).toMatchObject([{ skillId: replacement }]);
});

it('purges an expired unused assessment and only its skill link', async () => {
  const skill = await seedSkill(t.db, org);
  const courseId = await draft();
  const sibling = await draft();
  expect((await save(courseId, [quiz([skill])])).status).toBe('saved');
  expect((await save(sibling, [quiz([skill])])).status).toBe('saved');
  const original = await first(courseId);
  const active = await first(sibling);
  assert(original && active);
  expect(await count(skill)).toBe(2);

  expect((await save(courseId, [], 1)).status).toBe('saved');
  expect(await count(skill)).toBe(1);
  const links = () =>
    t.db.select().from(assessmentSkills).where(eq(assessmentSkills.skillId, skill));
  expect(await links()).toHaveLength(2);
  const [expired] = await t.db
    .update(courseItems)
    .set({ removedAt: sql`now() - interval '31 days'` })
    .where(eq(courseItems.id, original.id))
    .returning({ removal: timeText(sql`${courseItems.removedAt}`) });
  const list = await listRemovedItems(t.db, { organisationId: org, courseId, limit: 1 });
  expect(list?.items).toEqual([]);
  const refused = await restoreItem(t.db, unnamed(org), {
    courseId,
    itemId: original.id,
    removal: expired.removal,
  });
  expect(refused.status).toBe('item_not_found');

  expect(
    await deleteOldItems(t.db, (_item, error) => {
      throw error;
    }),
  ).toBe(1);
  expect(await t.db.$count(courseItems, eq(courseItems.id, original.id))).toBe(0);
  expect(await links()).toMatchObject([{ courseItemId: active.id }]);
  expect(await first(sibling)).toMatchObject({ id: active.id, skillIds: [skill] });
  expect(await count(skill)).toBe(1);
});
