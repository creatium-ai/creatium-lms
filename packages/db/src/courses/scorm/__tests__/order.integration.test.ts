import { eq } from 'drizzle-orm';
import { beforeAll, afterAll, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { seedInModules, hideItem, type InModules } from '../../../__tests__/course-item-seeds.js';
import { seedModule } from '../../../__tests__/module-seeds.js';
import {
  newPackage,
  launchScorm,
  commitCounting,
  seedScormPackage,
} from '../../../__tests__/scorm-seeds.js';
import { seedPage } from '../../../__tests__/page-seeds.js';
import { searchMyLessons } from '../../../lesson-search/search.js';
import { findMyItemPage } from '../../../lesson-pages/mine.js';
import { courses, courseItems, auditEvents } from '../../../schema.js';
import { launchItem } from '../../items/launch.js';
import { findMyOutline } from '../../items/outline.js';
import { addScormLessons } from '../lessons.js';
import { type ScormOrder } from '../order.js';

let t: OpenTestDb;
let organisationId: string;
beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});
afterAll(() => t.close());

async function add(who: InModules, rule: ScormOrder['rule'] = { id: 'A' }) {
  const upload = newPackage(who.courseId);
  const lessons = ['A', 'B'].map((title) => ({
    title,
    launchHref: title + '.html',
    settings: upload.settings,
    lessonOrder: { identifier: title, ...(title === 'B' && { rule, note: 'A lesson rule' }) },
  }));
  const result = await addScormLessons(
    t.db,
    { organisationId, id: null, requestId: null },
    { ...upload, moduleId: who.module.id, groups: [{ title: null, lessons }] },
  );
  if (result.status !== 'added') {
    throw Error(result.status);
  }
  return result.itemIds;
}
const start = () => seedInModules(t.db, organisationId, []);
const launch = async (who: InModules, itemId: string) =>
  (await launchItem(t.db, { ...who, itemId })).status;
async function waits(who: InModules, itemId: string) {
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  return result.outline.modules.flatMap((m) => m.items).find((i) => i.id === itemId)?.opensAfter;
}
it('uses the status, even after a fail completed the attempt, and isolates uploads', async () => {
  const who = await start();
  const [a, b] = await add(who, { id: 'A', status: 'passed' });
  const events = await t.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.targetId, who.courseId));
  expect(events.map((event) => event.details)).toContainEqual({
    version: '1',
    itemId: b,
    scormVersion: '1.2',
    prerequisite: 'followed',
  });
  const [, other] = await add(who);
  expect(await waits(who, b)).toMatchObject({ id: a, alternatives: [a] });
  expect(await launch(who, b)).toBe('opens_after');
  const run = await launchScorm(t.db, who, { itemId: a });
  await commitCounting(
    t.db,
    run.tokenHash,
    {},
    { success: 'failed', completed: true, settled: true },
  );
  expect(await launch(who, b)).toBe('opens_after');
  await commitCounting(
    t.db,
    run.tokenHash,
    { from: 1 },
    { success: 'passed', completed: true, settled: true },
  );
  expect(await waits(who, b)).toBeUndefined();
  expect(await launch(who, b)).toBe('launched');
  expect(await launch(who, other)).toBe('opens_after');
});
it('keeps a locked page out of direct reads and search', async () => {
  const who = await start();
  const [a, b] = await add(who);
  const { pageId } = await seedPage(t.db, organisationId, 'Walled garden');
  await t.db.update(courseItems).set({ pageId }).where(eq(courseItems.id, b));
  const page = () => findMyItemPage(t.db, { ...who, itemId: b });
  const search = () => searchMyLessons(t.db, { ...who, typed: 'garden', skip: 0, limit: 5 });
  expect(await page()).toBeUndefined();
  expect((await search()).items).toHaveLength(0);
  await hideItem(t.db, a);
  expect(await page()).toBeDefined();
  expect((await search()).items).toHaveLength(1);
});
it('follows moves and renames, then waives a removed lesson', async () => {
  const who = await start();
  const [a, b] = await add(who);
  const later = await seedModule(t.db, who, 1);
  await t.db
    .update(courseItems)
    .set({ moduleId: later.id, title: 'Moved', position: 3 })
    .where(eq(courseItems.id, a));
  expect((await waits(who, b))?.title).toContain('Moved');
  expect(await launch(who, b)).toBe('opens_after');
  await hideItem(t.db, a);
  expect(await launch(who, b)).toBe('launched');
});
it.each([0, 1])('uses only the latest package after replacing lesson %i', async (at) => {
  const who = await start();
  const ids = await add(who);
  await seedScormPackage(t.db, organisationId, who.courseId, { target: { itemId: ids[at] } });
  expect(await waits(who, ids[1])).toBeUndefined();
  expect(await launch(who, ids[1])).toBe('launched');
});
it('keeps a started lesson open when its negative condition changes', async () => {
  const who = await start();
  const [a, b] = await add(who, { not: { id: 'A' } });
  expect(await launch(who, b)).toBe('launched');
  const run = await launchScorm(t.db, who, { itemId: a });
  await commitCounting(
    t.db,
    run.tokenHash,
    {},
    { success: 'passed', completed: true, settled: true },
  );
  expect(await launch(who, b)).toBe('launched');
  expect(await waits(who, b)).toBeUndefined();
});
it('requires the course order too', async () => {
  const who = await start();
  const [a, b] = await add(who, { not: { id: 'A' } });
  await t.db.update(courses).set({ inOrder: true }).where(eq(courses.id, who.courseId));
  expect(await waits(who, b)).toEqual({ id: a, title: 'A' });
  expect(await launch(who, b)).toBe('opens_after');
});
