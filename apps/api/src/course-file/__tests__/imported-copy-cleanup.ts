import { RestorableCourseList } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { expect } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { sweepPackages } from '../../scorm/package/sweep.js';
import { type CourseWorld } from './course-world.js';

interface Copies {
  kind: 'scorm' | 'cmi5';
  archive: Buffer;
  courseId: string;
  sourcePrefix: string;
  activePrefix: string;
}

async function trash(admin: Actor, courseId: string) {
  expect((await admin.call('delete', `/courses/${courseId}`)).status).toBe(200);
  const list = RestorableCourseList.parse((await admin.call('get', '/deleted-courses')).body);
  const entry = list.items.find(({ id }) => id === courseId);
  if (!entry) {
    throw new Error('The imported draft was not listed in trash');
  }
  return `/deleted-courses/${courseId}?deletion=${entry.deletion}`;
}

function observeCleanup({ db, media }: CourseWorld, prefixes: string[]) {
  const removed: string[] = [];
  const store = {
    ...media,
    async deletePrefix(prefix: string) {
      if (prefixes.includes(prefix)) {
        removed.push(prefix);
      }
      await media.deletePrefix(prefix);
    },
  };
  return { removed, sweep: () => sweepPackages(db, store, () => undefined) };
}

/** Both lessons share the imported files until the draft is permanently deleted. */
export async function checkCopyCleanup(w: CourseWorld, admin: Actor, copies: Copies) {
  const { archive, courseId, sourcePrefix, activePrefix, kind } = copies;
  const refused = await admin.call('delete', `/courses/${courseId}`);
  expect(refused.status).toBe(409);
  const { course } = await w.bringIn(admin, archive);
  expect(course.id).not.toBe(courseId);
  const table = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
  const rows = () => w.db.select().from(table).where(eq(table.courseId, course.id));
  const imported = await rows();
  expect(imported).toHaveLength(2);
  const prefix = imported[0].storagePrefix;
  expect(imported[1].storagePrefix).toBe(prefix);
  expect(imported[1].itemId).not.toBe(imported[0].itemId);
  expect([sourcePrefix, activePrefix]).not.toContain(prefix);
  const keys = () =>
    w.media
      .keys()
      .filter((key) => key.startsWith(prefix))
      .sort();
  const files = keys();
  expect(files.length).toBeGreaterThan(0);
  const { sweep, removed } = observeCleanup(w, [sourcePrefix, activePrefix, prefix]);
  const purge = await trash(admin, course.id);
  await sweep();
  expect(removed).toEqual([]);
  expect(keys()).toEqual(files);
  expect(await rows()).toHaveLength(2);

  expect((await admin.call('delete', purge)).status).toBe(200);
  expect(await rows()).toEqual([]);
  await sweep();
  expect(removed).toEqual([prefix]);
  expect(keys()).toEqual([]);
  await sweep();
  expect(removed).toEqual([prefix]);
}
