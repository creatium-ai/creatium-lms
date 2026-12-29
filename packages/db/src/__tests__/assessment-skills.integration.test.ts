import { eq, sql } from 'drizzle-orm';
import { afterAll, assert, beforeAll, expect, it } from 'vitest';
import { copyCourse } from '../courses/copy/index.js';
import { deleteCourse } from '../courses/delete.js';
import { bareCourse } from '../courses/file/__tests__/new-course.js';
import { readCourseContents } from '../courses/file/read.js';
import { addCourseFromFile } from '../courses/file/write.js';
import { findCourseModules, saveCourseModules, type SentModule } from '../courses/modules/index.js';
import { restoreCourse } from '../courses/restore.js';
import { addScormPackage } from '../courses/scorm/index.js';
import { addLibraryItem, setLibraryItemArchived, updateLibraryItem } from '../library/index.js';
import { assessmentSkills, skills } from '../schema.js';
import { listSkills } from '../skills.js';
import { LINK_CONTENT, seedCourse, unnamed } from './course-seeds.js';
import { seedLtiTool } from './lti-seeds.js';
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

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const draft = () =>
  seedCourse(t.db, org, { published: false, kind: null, contentUrl: null, completionRule: null });
const quiz = (skillIds: string[]) => ({
  title: 'Quiz',
  description: null,
  thumbnailUrl: null,
  content: { ...LINK_CONTENT, activity: 'assessment' as const, skillIds },
});
const save = (courseId: string, items: SentModule['items'], revision = 0) =>
  saveCourseModules(t.db, unnamed(org), {
    courseId,
    revision,
    modules: [{ title: 'Part', items }],
  });
const first = async (courseId: string, organisationId = org) =>
  (await findCourseModules(t.db, organisationId, courseId))?.modules[0]?.items[0];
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

it('copies the selection independently into a course and its duplicate', async () => {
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
  const ltiToolId = (await seedLtiTool(t.db, org)).id;
  const courseId = await draft();
  const content = {
    kind: 'lti',
    ltiToolId,
    contentUrl: '',
    completionRule: 'tool_reports',
    activity: 'assessment',
  } as const;
  await save(courseId, [
    { title: 'Test', description: null, content: { ...content, skillIds: [skill] } },
  ]);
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

it('removes links when a skill goes away', async () => {
  const skill = await seedSkill(t.db, org);
  const courseId = await draft();
  await save(courseId, [quiz([skill])]);
  await t.db.delete(skills).where(eq(skills.id, skill));
  expect((await first(courseId))?.skillIds).toEqual([]);
});

it('exports names and restores only matches in the receiving company', async () => {
  const skill = await seedSkill(t.db, org, 'Writing');
  const target = await seedSkill(t.db, other, 'WRITING');
  const courseId = await draft();
  await save(courseId, [quiz([skill])]);
  const contents = await readCourseContents(t.db, unnamed(org), courseId, {
    take: () => undefined,
    check: () => undefined,
  });
  const skillNames = contents?.items[0].skillNames;
  expect(skillNames).toEqual(['Writing']);
  expect(contents?.items[0]).not.toHaveProperty('skillIds');
  const { skillIds: _ids, ...link } = quiz([]).content;
  const content = { ...link, skillNames: [...(skillNames ?? []), 'Missing'] };
  const item = { id: crypto.randomUUID(), title: 'Quiz', description: null, content };
  const file = bareCourse({ modules: [{ title: 'Part', items: [item] }] });
  await addCourseFromFile(t.db, unnamed(other), file);
  expect((await first(file.id, other))?.skillIds).toEqual([target]);
});
