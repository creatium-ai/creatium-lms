import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { newPackage } from '../../../__tests__/scorm-seeds.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { untilWaiting, whileChanging } from '../../../__tests__/while-changing.js';
import { courses, packageLeftovers, scormPackages } from '../../../schema.js';
import { packageLeftoversOf, postponePackageLeftover } from '../../package-leftovers.js';
import { addScormPackage } from '../../scorm/packages.js';
import { expectFiles, keepFiles, withExpectedFiles } from '../new-files.js';

const url = process.env.TEST_POSTGRES_URL;
/** Long enough to be waiting before it is over, also on a slow machine. */
const TIME_LEFT_MS = 3_000;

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
  /** By the clock of the database, which is the one the sweep and the writing go by. */
  const isOver = async () => {
    const over = sql<boolean>`${packageLeftovers.removedAt} <= clock_timestamp()`;
    const note = eq(packageLeftovers.storagePrefix, files);
    const [left] = await db.select({ over }).from(packageLeftovers).where(note);
    return left?.over;
  };
  /** For who already waits: only then does the time end. */
  const untilOver = async () => {
    expect(await isOver(), 'the time was over before anybody waited').toBe(false);
    await vi.waitUntil(isOver, { timeout: 2 * TIME_LEFT_MS, interval: 50 });
  };
  /** What the sweep would remove now. */
  const found = async () => (await packageLeftoversOf(db)).map((left) => left.storagePrefix);
  const keep = (tx: TestDb) => keepFiles(tx as never, org, [files]);

  const add = async (tx: TestDb, course: string, ends?: Error) => {
    const actor = { id: null, organisationId: org, requestId: null };
    const placed = newPackage(course, { storagePrefix: files });
    const added = await addScormPackage(tx as never, actor, placed);
    if (ends) {
      throw ends;
    }
    return added;
  };

  /** Saves the package, which waits for a change of its course until its time has ended. */
  const saveLate = (course: string, ends?: Error) => {
    let early: { answer: unknown } | undefined;
    const save = async () => {
      const saved = withExpectedFiles(db, org, [files], (tx) => add(tx as never, course, ends));
      const answer = await saved.catch((err: unknown) => err);
      early = { answer };
      return answer;
    };
    return whileChanging(
      real,
      async (other) => {
        await other.select().from(courses).where(eq(courses.id, course)).for('update');
        await endsIn(TIME_LEFT_MS);
      },
      save,
      async () => {
        if (early) {
          throw new Error('the save ended before it waited for its course', {
            cause: early.answer,
          });
        }
        await untilOver();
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
    const kept = await db.transaction(async (tx) => {
      await tx.execute(sql`select now()`);
      await endsIn(0);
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
    await endsIn(TIME_LEFT_MS);
    let kept: Promise<boolean> | undefined;
    await db.transaction(async (other) => {
      const note = eq(packageLeftovers.storagePrefix, files);
      await other.select().from(packageLeftovers).where(note).for('update');
      kept = db.transaction(keep);
      await untilWaiting(real, 1);
      await untilOver();
    });
    expect(await kept).toBe(false);
  });
});
