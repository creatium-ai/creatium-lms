import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { deleteCourse, deleteCourseForGood, schema } from '@open-lms/db';
import {
  openTestDb,
  seedCmi5Package,
  seedCourse,
  seedItem,
  seedLessonFile,
  seedModule,
  seedOrganisation,
  seedScormPackage,
  stored,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { type LogEntry } from '../../../http/request-context.js';
import { memoryMediaStore } from '../../../storage/memory-multipart.js';
import { packagePrefix } from '../import.js';
import { sweepPackages } from '../sweep.js';

const { courseItems, organisations, packageLeftovers } = schema;

let t: OpenTestDb;
let org: string;
let store: ReturnType<typeof memoryMediaStore>;
let lines: LogEntry[];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(packageLeftovers);
  org = await seedOrganisation(t.db);
  store = memoryMediaStore();
  lines = [];
});

const sweep = () => sweepPackages(t.db, store, (line) => lines.push(line));
const left = async () =>
  (await t.db.select().from(packageLeftovers)).map(({ storagePrefix }) => storagePrefix);

const newCourse = (organisationId = org) => seedCourse(t.db, organisationId, { published: false });

/** A package as an upload leaves it: its row, and one file in storage. */
async function upload(
  kind: 'scorm' | 'cmi5',
  courseId: string,
  { organisationId = org, target }: { organisationId?: string; target?: { itemId: string } } = {},
) {
  const id = randomUUID();
  const storagePrefix = packagePrefix(kind, organisationId, courseId, id);
  const seed = kind === 'scorm' ? seedScormPackage : seedCmi5Package;
  await seed(t.db, organisationId, courseId, { id, storagePrefix, ...(target ? { target } : {}) });
  const key = `${storagePrefix}Index.html`;
  await store.put(key, Readable.from([Buffer.from('x')]), { length: 1, contentType: 'text/html' });
  return { key, storagePrefix };
}

/** For good: until then a deleted course keeps its files. */
async function remove(courseId: string, organisationId = org) {
  const install = { organisationId, id: null, requestId: null };
  await deleteCourse(t.db, install, courseId);
  return deleteCourseForGood(t.db, install, courseId, await stored.deletion(t.db, courseId));
}

const close = (organisationId: string, closedAt: Date | null = new Date()) =>
  t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, organisationId));

it.each(['scorm', 'cmi5'] as const)(
  'removes every version of a deleted %s course',
  async (kind) => {
    const [gone, stays] = [await newCourse(), await newCourse()];
    await upload(kind, gone);
    await upload(kind, gone);
    const kept = await upload(kind, stays);
    expect(await remove(gone)).toBe('deleted');
    expect(await left()).toHaveLength(2);

    await sweep();
    expect(store.keys()).toEqual([kept.key]);
    expect(await left()).toEqual([]);
    expect(lines).toEqual([expect.objectContaining({ level: 'info', packages: 2 })]);
  },
);

it('removes the files of a deleted lesson, and leaves the rest of its course', async () => {
  const [course] = await t.db
    .insert(schema.courses)
    .values({ organisationId: org, title: 'Two lessons', hasModules: true })
    .returning();
  const module = await seedModule(t.db, { organisationId: org, courseId: course.id });
  const lessons = [await seedItem(t.db, module, 0), await seedItem(t.db, module, 1)];
  const gone = await upload('scorm', course.id, { target: { itemId: lessons[0] } });
  const kept = await upload('scorm', course.id, { target: { itemId: lessons[1] } });
  await t.db.delete(courseItems).where(eq(courseItems.id, lessons[0]));
  expect(await left()).toEqual([gone.storagePrefix]);

  await sweep();
  expect(store.keys()).toEqual([kept.key]);
});

it('tries again when storage did not remove one, and goes on with the others', async () => {
  const [first, second] = [await newCourse(), await newCourse()];
  const stuck = await upload('scorm', first);
  await upload('scorm', second);
  await remove(first);
  await remove(second);
  const { deletePrefix } = store;
  store.deletePrefix = (prefix) =>
    prefix === stuck.storagePrefix ? Promise.reject(new Error('timed out')) : deletePrefix(prefix);

  await sweep();
  expect(store.keys()).toEqual([stuck.key]);
  expect(await left()).toEqual([stuck.storagePrefix]);
  expect(lines).toContainEqual(expect.objectContaining({ level: 'error', error: 'timed out' }));

  store.deletePrefix = deletePrefix;
  await sweep();
  expect([store.keys(), await left()]).toEqual([[], []]);
});

it('keeps earlier removals and continues when a failed package cannot be postponed', async () => {
  const prefixes = [1, 2, 3].map(() => packagePrefix('scorm', org, randomUUID(), randomUUID()));
  for (const [index, storagePrefix] of prefixes.entries()) {
    const removedAt = new Date(Date.UTC(2000, 0, index + 1));
    await t.db.insert(packageLeftovers).values({ organisationId: org, storagePrefix, removedAt });
    await store.put(`${storagePrefix}index.html`, Readable.from(['x']), {
      length: 1,
      contentType: 'text/html',
    });
  }
  const stuck = prefixes[1];
  const { deletePrefix } = store;
  store.deletePrefix = (prefix) =>
    prefix === stuck ? Promise.reject(new Error('timed out')) : deletePrefix(prefix);
  // Only postponement writes today's timestamp. Deleting the other rows still works.
  await t.db.execute(sql`alter table package_leftovers add constraint refuse_postponement
    check (removed_at < '2020-01-01')`);
  try {
    expect(await sweep()).toEqual({ succeeded: 2, failed: 1 });
    expect(await left()).toEqual([stuck]);
    expect(store.keys()).toEqual([`${stuck}index.html`]);
    expect(lines).toContainEqual({ level: 'error', msg: 'package cleanup not postponed' });
  } finally {
    store.deletePrefix = deletePrefix;
    await t.db.execute(sql`alter table package_leftovers drop constraint refuse_postponement`);
  }

  expect(await sweep()).toEqual({ succeeded: 1, failed: 0 });
  expect([store.keys(), await left()]).toEqual([[], []]);
});

it('touches nothing of a closed company until it is open again', async () => {
  const course = await newCourse();
  const file = await upload('scorm', course);
  await remove(course);
  await close(org);
  await sweep();
  expect(store.keys()).toEqual([file.key]);

  await close(org, null);
  await sweep();
  expect(store.keys()).toEqual([]);
});

it('stops at a company that closes while the sweep is at work', async () => {
  const closing = await seedOrganisation(t.db);
  const [first, second] = [await newCourse(), await newCourse(closing)];
  await upload('scorm', first);
  await remove(first);
  const kept = await upload('scorm', second, { organisationId: closing });
  await remove(second, closing);
  const { deletePrefix } = store;
  store.deletePrefix = async (prefix) => {
    await close(closing);
    await deletePrefix(prefix);
  };
  await sweep();
  expect(store.keys()).toEqual([kept.key]);
  expect(await left()).toEqual([kept.storagePrefix]);
});

it('keeps files that a package uses again', async () => {
  const { key, storagePrefix } = await upload('scorm', await newCourse());
  await t.db.insert(packageLeftovers).values({ organisationId: org, storagePrefix });
  await sweep();
  expect(store.keys()).toEqual([key]);
});

it('removes the video of a course that never came to be from its file', async () => {
  const id = randomUUID();
  const [gone, kept] = [`videos/${org}/${id}`, `videos/${org}/${randomUUID()}`];
  for (const key of [gone, kept]) {
    await store.put(key, Readable.from(['x']), { length: 1, contentType: 'video/mp4' });
  }
  await t.db.insert(packageLeftovers).values({ organisationId: org, storagePrefix: gone });
  await sweep();
  expect(store.keys()).toEqual([kept]);
  expect(await left()).toEqual([]);
});

it('removes the lesson file of a course that never came to be, and keeps one a lesson has', async () => {
  const id = randomUUID();
  const kept = `lesson-files/${org}/${id}`;
  await seedLessonFile(t.db, org, { id, storageKey: kept });
  const gone = `lesson-files/${org}/${randomUUID()}`;
  for (const storagePrefix of [gone, kept]) {
    await store.put(storagePrefix, Readable.from(['x']), {
      length: 1,
      contentType: 'application/pdf',
    });
    await t.db.insert(packageLeftovers).values({ organisationId: org, storagePrefix });
  }
  await sweep();
  expect(store.keys()).toEqual([kept]);
  expect(await left()).toEqual([kept]);
});

it('never removes more than one package of the company that had it', async () => {
  const other = await seedOrganisation(t.db);
  const { key } = await upload('scorm', await newCourse(other), { organisationId: other });
  const wide = [
    key.replace('Index.html', '').replace(/[^/]+\/$/, ''),
    `scorm/${org}/`,
    `videos/${org}/`,
    `lesson-files/${org}/`,
    'scorm/',
    '',
  ];
  await t.db
    .insert(packageLeftovers)
    .values(wide.map((storagePrefix) => ({ organisationId: org, storagePrefix })));
  await sweep();
  expect(store.keys()).toEqual([key]);
  expect(await left()).toHaveLength(wide.length);
});

it('keeps no note of packages that go with their whole company', async () => {
  const mine = await upload('scorm', await newCourse());
  await t.db.delete(organisations).where(eq(organisations.id, org));
  expect(await left()).toEqual([]);
  await sweep();
  expect(store.keys()).toEqual([mine.key]);
});
