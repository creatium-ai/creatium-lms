import { eq } from 'drizzle-orm';
import { beforeAll, afterAll, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { seedInModules, hideItem, type InModules } from '../../../__tests__/course-item-seeds.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import {
  newPackage,
  launchScorm,
  commitCounting,
  seedScormPackage,
} from '../../../__tests__/scorm-seeds.js';
import { fileItem, READY, seedVideo } from '../../../__tests__/video-seeds.js';
import { previewFor } from '../../../videos/preview.js';
import { seedPage } from '../../../__tests__/page-seeds.js';
import { searchMyLessons } from '../../../lesson-search/search.js';
import { findMyItemPage } from '../../../lesson-pages/mine.js';
import {
  courses,
  enrolments,
  courseItems,
  auditEvents,
  scormAttempts,
  scormPackages,
} from '../../../schema.js';
import { copyCourse } from '../../copy/index.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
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

async function add(
  who: InModules,
  rule: ScormOrder['rule'] = { id: 'A' },
  names = ['A', 'B'],
  target = 'B',
  chain = false,
) {
  const upload = newPackage(who.courseId);
  const lessons = names.map((title) => ({
    title,
    launchHref: title + '.html',
    settings: upload.settings,
    lessonOrder: {
      identifier: title,
      ...(chain && title === 'B' && { rule: { id: 'C' } }),
      ...(title === target && { rule, note: 'A lesson rule' }),
    },
  }));
  const result = await addScormLessons(
    t.db,
    { organisationId, id: null, requestId: null },
    {
      ...upload,
      warnings: ['shared', 'prerequisite:A lesson rule'],
      moduleId: who.module.id,
      groups: [{ title: null, lessons }],
    },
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

it('keeps both repeated SCORM dependents behind their prerequisite in outline and launch', async () => {
  const who = await start();
  const [a, first, second] = await add(who, { id: 'A' }, ['A', 'B', 'B']);
  const [unrelatedA, unrelatedB] = await add(who);
  const answers = [];
  for (const itemId of [first, second]) {
    answers.push([await waits(who, itemId), await launch(who, itemId)]);
  }
  const blocked = [expect.objectContaining({ id: a, alternatives: [a] }), 'opens_after'];
  expect(answers).toEqual([blocked, blocked]);
  await finish(who, a);
  for (const itemId of [first, second]) {
    expect(await waits(who, itemId)).toBeUndefined();
    expect(await launch(who, itemId)).toBe('launched');
  }
  expect(await waits(who, unrelatedB)).toMatchObject({ id: unrelatedA });
  expect(await launch(who, unrelatedB)).toBe('opens_after');
});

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
  expect((await waits(who, b))?.title).toBe('Moved');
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

async function ordered() {
  const who = await start();
  await t.db.update(courses).set({ inOrder: true }).where(eq(courses.id, who.courseId));
  return who;
}
it('opens the later prerequisite when all lessons wait', async () => {
  const who = await ordered();
  const [a, b] = await add(who, { id: 'B' }, ['A', 'B'], 'A');
  expect(await waits(who, a)).toMatchObject({ title: 'B', condition: 'you pass or complete "B"' });
  expect(await waits(who, b)).toBeUndefined();
  expect(await launch(who, a)).toBe('opens_after');
  expect(await launch(who, b)).toBe('launched');
});
it('lets a third lesson open past a permanently closed one', async () => {
  const who = await ordered();
  const [a, b, last] = await add(who, { not: { id: 'A' } }, ['A', 'B', 'C']);
  await finish(who, a);
  expect(await waits(who, b)).toMatchObject({
    title: 'A',
    condition: 'You already completed "A"',
    alternatives: [],
  });
  expect(await launch(who, b)).toBe('opens_after');
  expect(await waits(who, last)).toBeUndefined();
  expect(await launch(who, last)).toBe('launched');
});
it('keeps the course order for the lessons after a permanently closed one', async () => {
  const who = await ordered();
  const [a, closed] = await add(who, { not: { id: 'A' } });
  const film = async (position: number) =>
    seedItem(
      t.db,
      who.module,
      position,
      fileItem((await seedVideo(t.db, organisationId, null, READY)).id),
    );
  const [teach, exam] = [await film(2), await film(3)];
  await finish(who, a);
  const isShown = async (itemId: string) =>
    (await previewFor(t.db, { ...who, itemId })) !== undefined;
  expect(await waits(who, closed)).toMatchObject({ alternatives: [] });
  expect(await waits(who, exam)).toMatchObject({ id: teach });
  expect([await isShown(teach), await isShown(exam)]).toEqual([true, false]);
  expect(await launch(who, exam)).toBe('opens_after');
  expect(await launch(who, teach)).toBe('launched');
});
async function finish(who: InModules, itemId: string, success: 'unknown' | 'passed' = 'unknown') {
  const run = await launchScorm(t.db, who, { itemId });
  await commitCounting(t.db, run.tokenHash, {}, { completed: true, settled: true, success });
}
it.each(['completed', 'passed'] as const)('keeps %s during review', async (status) => {
  const who = await start();
  const [a, b] = await add(who, { minimum: 2, of: [{ id: 'A' }, { id: 'A', status }] });
  await finish(who, a, status === 'passed' ? 'passed' : 'unknown');
  await launchScorm(t.db, who, { itemId: a });
  await t.db
    .update(scormAttempts)
    .set({ live: { lessonStatus: 'incomplete' } })
    .where(eq(scormAttempts.organisationId, organisationId));
  expect(await waits(who, b)).toBeUndefined();
  expect(await launch(who, b)).toBe('launched');
});
it('stores shared warnings without duplicating rule notes', async () => {
  const who = await start();
  await add(who);
  const rows = await t.db
    .select()
    .from(scormPackages)
    .where(eq(scormPackages.courseId, who.courseId));
  expect(rows.map((row) => row.warnings)).toEqual([['shared'], ['shared']]);
});
it.each([
  [1, 'either'],
  [2, 'two'],
  [3, 'folder'],
] as const)('requires %i members for %s', async (minimum) => {
  const who = await start();
  const names = ['A', 'B', 'C', 'D'];
  const of = names.slice(0, minimum === 1 ? 2 : 3).map((id) => ({ id }));
  const ids = await add(who, { minimum, of }, names, 'D');
  for (const id of ids.slice(0, minimum)) {
    expect(await waits(who, ids[3])).toBeDefined();
    expect(await launch(who, ids[3])).toBe('opens_after');
    await finish(who, id);
  }
  expect(await waits(who, ids[3])).toBeUndefined();
  expect(await launch(who, ids[3])).toBe('launched');
});

it('follows a reverse chain across three lessons, including page reads and search', async () => {
  const who = await ordered();
  const [a, b, last] = await add(who, { id: 'B' }, ['A', 'B', 'C'], 'A', true);
  const { pageId } = await seedPage(t.db, organisationId, 'Chain garden');
  await t.db.update(courseItems).set({ pageId }).where(eq(courseItems.id, last));
  expect(await findMyItemPage(t.db, { ...who, itemId: last })).toBeDefined();
  expect(
    (await searchMyLessons(t.db, { ...who, typed: 'Chain', skip: 0, limit: 5 })).items.map(
      (i) => i.itemId,
    ),
  ).toContain(last);
  for (const id of [last, b, a]) {
    expect(await waits(who, id)).toBeUndefined();
    await finish(who, id);
  }
});
it('enforces the copied rule with the new item ids', async () => {
  const who = await start();
  await add(who);
  const result = await copyCourse(t.db, unnamed(organisationId), who.courseId);
  if (!result || result === 'copy_deleted') {
    throw Error('copy failed');
  }
  const courseId = result.course.id;
  await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
  const { userId } = who;
  await t.db.insert(enrolments).values({ organisationId, userId, courseId });
  const request = { organisationId, userId, courseId };
  const outline = await findMyOutline(t.db, request);
  if (outline.status !== 'found') {
    throw Error(outline.status);
  }
  const [first, second] = outline.outline.modules[0].items;
  expect(second.opensAfter?.id).toBe(first.id);
  expect((await launchItem(t.db, { ...request, itemId: second.id })).status).toBe('opens_after');
});
