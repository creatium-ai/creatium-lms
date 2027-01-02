import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { LINK_CONTENT, seedCourse } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { packagesPlayed } from '../index.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const EMPTY = { kind: null, contentUrl: null, completionRule: null };
const aCourse = (content: typeof LINK_CONTENT | typeof EMPTY = LINK_CONTENT) =>
  seedCourse(t.db, org, { published: false, ...content });
async function twoLessons() {
  const courseId = await aCourse(EMPTY);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const [one, two] = [await seedItem(t.db, module, 0), await seedItem(t.db, module, 1)];
  return { courseId, one, two };
}

it('are the newest of each lesson, one for each kind it had', async () => {
  const { courseId, one, two } = await twoLessons();
  await seedScormPackage(t.db, org, courseId, { target: { itemId: one }, title: 'Old' });
  const target = { itemId: one };
  const scorm = await seedScormPackage(t.db, org, courseId, { target, title: 'New' });
  const cmi5 = await seedCmi5Package(t.db, org, courseId, { target });

  const played = await packagesPlayed(t.db, org, courseId);
  expect(played.get(one)).toEqual({
    scorm: { id: scorm.id, title: 'New', createdAt: scorm.createdAt },
    cmi5: { id: cmi5.id, title: cmi5.title, createdAt: cmi5.createdAt },
  });
  expect(played.get(two)).toBeUndefined();
});

it.each([
  ['Completed', true],
  ['NotApplicable', true],
  ['CompletedOrPassed', true],
  ['Passed', undefined],
  ['CompletedAndPassed', undefined],
])('say of cmi5 content that moves on by %s whether finishing it is enough', async (moveOn, is) => {
  const { courseId, one } = await twoLessons();
  const structure = { id: 'https://example.test/course', aus: [{ moveOn }] };
  await seedCmi5Package(t.db, org, courseId, { target: { itemId: one }, structure });
  const played = await packagesPlayed(t.db, org, courseId);
  expect(played.get(one)?.cmi5?.finishIsEnough).toBe(is);
});

it('are found under the id of a course that is one part', async () => {
  const courseId = await aCourse();
  const { id } = await seedScormPackage(t.db, org, courseId);
  const played = await packagesPlayed(t.db, org, courseId);
  expect([...played.keys()]).toEqual([courseId]);
  expect(played.get(courseId)?.scorm?.id).toBe(id);
});

it('are never those of another company', async () => {
  const courseId = await aCourse();
  await seedScormPackage(t.db, org, courseId);
  expect((await packagesPlayed(t.db, await seedOrganisation(t.db), courseId)).size).toBe(0);
});
