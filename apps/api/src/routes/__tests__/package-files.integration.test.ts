import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedModule } from '@open-lms/db/testing';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import { twoLessons } from '../../course-file/__tests__/course-world.js';
import {
  newCourse,
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { sweepPackages } from '../../scorm/package/sweep.js';

const { packageLeftovers, scormPackages } = schema;
const KINDS = [
  ['scorm', packageZip],
  ['cmi5', cmi5Zip],
] as const;

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await w.db.delete(packageLeftovers);
});
afterAll(() => w.close());

const at = (courseId: string, kind = 'scorm') => `/courses/${courseId}/${kind}-package`;
const filesOf = (courseId: string) =>
  [...w.store.objects.keys()].filter((key) => key.includes(courseId));
const notes = () => w.db.select().from(packageLeftovers);
const sweep = () => sweepPackages(w.db, w.store, () => undefined);
const timePasses = () => w.db.update(packageLeftovers).set({ removedAt: sql`now()` });

/** Does `work` once a file of a package is stored. */
function afterFirstFile(work: () => Promise<unknown>) {
  const { put } = w.store;
  vi.spyOn(w.store, 'put').mockImplementationOnce(async (...file) => {
    await put(...file);
    await work();
  });
}

describe.each(KINDS)('the files of a %s package', (kind, zip) => {
  it('are noted before the first is stored, and not any more once a record names them', async () => {
    const courseId = await newCourse(w);
    let noted: unknown[] = [];
    afterFirstFile(async () => {
      noted = await notes();
      await sweep();
    });

    expect((await w.author.upload(at(courseId, kind), zip())).status).toBe(201);

    const storagePrefix = expect.stringMatching(`^${kind}/${w.org}/${courseId}/`) as string;
    expect(noted).toMatchObject([{ storagePrefix, organisationId: w.org }]);
    expect(await notes()).toEqual([]);
    expect(filesOf(courseId).length).toBeGreaterThan(1);
  });

  it('are removed later when the server stopped while it stored them', async () => {
    const courseId = await newCourse(w);
    const stopped = Promise.withResolvers<void>();
    const over = Promise.withResolvers<void>();
    afterFirstFile(() => {
      stopped.resolve();
      return over.promise;
    });
    const upload = w.author.upload(at(courseId, kind), zip()).then(undefined, () => undefined);
    // An upload that never ends would keep its place from the files that run after this one.
    onTestFinished(async () => {
      over.reject(new Error('stopped'));
      await upload;
    });
    await stopped.promise;

    await sweep();
    expect(filesOf(courseId)).not.toEqual([]);
    await timePasses();
    await sweep();

    expect(filesOf(courseId)).toEqual([]);
    expect(await notes()).toEqual([]);
  });
});

describe('a package that is not added', () => {
  it('leaves neither files nor a note when its course is gone by then', async () => {
    const courseId = await newCourse(w);
    afterFirstFile(() => w.author.call('delete', `/courses/${courseId}`));

    expect((await w.author.upload(at(courseId), packageZip())).status).toBe(404);

    expect(filesOf(courseId)).toEqual([]);
    expect(await notes()).toEqual([]);
  });

  it('stays on the list when its files cannot be removed now', async () => {
    const courseId = await newCourse(w);
    afterFirstFile(() => w.author.call('delete', `/courses/${courseId}`));
    vi.spyOn(w.store, 'deletePrefix').mockRejectedValueOnce(new Error('no storage'));

    expect((await w.author.upload(at(courseId), packageZip())).status).toBe(404);
    expect(filesOf(courseId)).not.toEqual([]);
    await timePasses();
    await sweep();

    expect(filesOf(courseId)).toEqual([]);
  });

  it('says so when storing took so long that the files may be removed', async () => {
    const courseId = await newCourse(w);
    afterFirstFile(timePasses);

    const res = await w.author.upload(at(courseId), packageZip());

    expect(res.status).toBe(503);
    expect(ErrorBody.parse(res.body).error.message).toMatch('took too long');
    expect(filesOf(courseId)).toEqual([]);
    expect(await w.db.$count(scormPackages, eq(scormPackages.courseId, courseId))).toBe(0);
  });
});

it('keeps the files of a package that was added although the database did not say so', async () => {
  const courseId = await newCourse(w);
  const real = w.db.transaction.bind(w.db);
  vi.spyOn(w.db, 'transaction').mockImplementation(async (...given) => {
    const answer = await real(...given);
    if (answer !== null && typeof answer === 'object' && 'package' in answer) {
      throw new Error('the connection is closed');
    }
    return answer;
  });

  expect((await w.author.upload(at(courseId), packageZip())).status).toBe(500);

  expect(await w.db.$count(scormPackages, eq(scormPackages.courseId, courseId))).toBe(1);
  expect(filesOf(courseId)).toHaveLength(3);
});

it('keeps shared files when a lesson is deleted before the lost reply is noticed', async () => {
  const courseId = await newCourse(w);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const path = `/courses/${courseId}/modules/${module.id}/scorm-package`;
  const real = w.db.transaction.bind(w.db);
  vi.spyOn(w.db, 'transaction').mockImplementation(async (...given) => {
    const answer = await real(...given);
    if (answer && typeof answer === 'object' && 'itemIds' in answer) {
      const [first] = answer.itemIds as string[];
      await w.db.delete(schema.courseItems).where(eq(schema.courseItems.id, first));
      throw new Error('the connection is closed');
    }
    return answer;
  });

  expect((await w.author.upload(path, twoLessons(), 'application/zip', 'post')).status).toBe(500);

  expect(await w.db.$count(scormPackages, eq(scormPackages.courseId, courseId))).toBe(1);
  expect(await notes()).toHaveLength(1);
  await sweep();
  expect(filesOf(courseId)).toHaveLength(6);
});

const largeZip = () =>
  packageZip(Array.from({ length: 8 }, (_, i) => ({ name: `${i}.txt`, data: 'x' })));

it('renews the cleanup deadline during a long upload', async () => {
  const courseId = await newCourse(w);
  const { put } = w.store;
  let deadline: number | undefined;
  let renewed = false;
  vi.spyOn(w.store, 'put').mockImplementation(async (...file) => {
    await put(...file);
    const [note] = await notes();
    if (deadline === undefined) {
      deadline = note.removedAt.getTime();
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * 60 * 60 * 1000);
    } else {
      renewed ||= note.removedAt.getTime() > deadline;
    }
  });

  expect((await w.author.upload(at(courseId), largeZip())).status).toBe(201);
  expect(renewed).toBe(true);
});

it('starts no more writes after the sweep has taken the note', async () => {
  const courseId = await newCourse(w);
  const { put } = w.store;
  let swept: Promise<void> | undefined;
  const writes = vi.spyOn(w.store, 'put').mockImplementation(async (...file) => {
    await put(...file);
    swept ??= timePasses()
      .then(sweep)
      .then(() => {
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 7 * 60 * 60 * 1000);
      });
    await swept;
  });

  expect((await w.author.upload(at(courseId), largeZip())).status).toBe(503);
  expect(writes).toHaveBeenCalledTimes(4);
  expect(filesOf(courseId)).toEqual([]);
});
