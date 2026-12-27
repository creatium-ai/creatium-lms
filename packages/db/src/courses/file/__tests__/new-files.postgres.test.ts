import { setTimeout as sleep } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { newPackage } from '../../../__tests__/scorm-seeds.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { whileChanging } from '../../../__tests__/while-changing.js';
import { courses, packageLeftovers, scormPackages } from '../../../schema.js';
import { packageLeftoversOf, postponePackageLeftover } from '../../package-leftovers.js';
import { addScormPackage } from '../../scorm/packages.js';
import { expectFiles, keepFiles, withExpectedFiles } from '../new-files.js';

const url = process.env.TEST_POSTGRES_URL;

// The sweep and a record that is being written, each over its own connection.
describe.runIf(url)('files whose record is written while their time ends', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;
  let files: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'new_files');
    db = real.db as unknown as TestDb;
  });
  beforeEach(async () => {
    org = await seedOrganisation(db);
    files = `scorm/${org}/${crypto.randomUUID()}/${crypto.randomUUID()}/`;
    await expectFiles(db, org, [files]);
  });
  afterAll(async () => {
    await real.close();
  });

  const endsIn = (ms: number) =>
    db
      .update(packageLeftovers)
      .set({ removedAt: sql`clock_timestamp() + ${ms} * interval '1 millisecond'` })
      .where(eq(packageLeftovers.storagePrefix, files));
  /** What the sweep would remove now. */
  const found = async () => (await packageLeftoversOf(db)).map((left) => left.storagePrefix);
  const keep = (tx: TestDb) => keepFiles(tx as never, org, [files]);

  /** Saves the package, which waits for a change of its course until its time has ended. */
  const saveLate = async (course: string, ends?: Error) => {
    const actor = { id: null, organisationId: org, requestId: null };
    await endsIn(500);
    return whileChanging(
      real,
      (other) => other.select().from(courses).where(eq(courses.id, course)).for('update'),
      () =>
        withExpectedFiles(db, org, [files], async (tx) => {
          const placed = newPackage(course, { storagePrefix: files });
          const added = await addScormPackage(tx as never, actor, placed);
          if (ends) {
            throw ends;
          }
          return added;
        }).catch((err: unknown) => err),
      async () => {
        await sleep(700);
        expect(await found()).not.toContain(files);
      },
    );
  };

  it('are left alone until the package is saved, and stay with it', async () => {
    const course = await seedCourse(db, org);
    expect(await saveLate(course)).toMatchObject({ status: 'added' });
    expect(await db.$count(scormPackages, eq(scormPackages.storagePrefix, files))).toBe(1);
    expect(await found()).not.toContain(files);
  });

  it('are found again once the package was not saved after all', async () => {
    const refused = new Error('refused');
    expect(await saveLate(await seedCourse(db, org), refused)).toBe(refused);
    expect(await found()).toContain(files);
  });

  it('are not kept once the sweep has found them, however early the writing began', async () => {
    await endsIn(500);
    const kept = await db.transaction(async (tx) => {
      await tx.execute(sql`select now()`);
      await sleep(700);
      expect(await found()).toContain(files);
      return keep(tx);
    });
    expect(kept).toBe(false);
  });

  it('are not kept once the sweep could remove only some of them', async () => {
    await endsIn(0);
    const kept = await db.transaction(async (tx) => {
      await tx.execute(sql`select now()`);
      expect(await found()).toContain(files);
      await postponePackageLeftover(db, files);
      return keep(tx);
    });
    expect(kept).toBe(false);
  });

  it('are not kept when their time ends while the note is waited for', async () => {
    await endsIn(500);
    let kept: Promise<boolean> | undefined;
    await db.transaction(async (other) => {
      const note = eq(packageLeftovers.storagePrefix, files);
      await other.select().from(packageLeftovers).where(note).for('update');
      kept = db.transaction(keep);
      await sleep(700);
    });
    expect(await kept).toBe(false);
  });
});
