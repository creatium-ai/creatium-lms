import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { newPackage } from '../../../__tests__/scorm-seeds.js';
import * as schema from '../../../schema.js';
import { addCmi5Package } from '../../cmi5/index.js';
import { addScormPackage } from '../../scorm/index.js';

const { auditEvents, cmi5Packages, courses, organisations, scormPackages, users } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const AT_ONCE = 6;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('packages for one place at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let organisationId: string;
  let people: string[];

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'package_races');
    [{ id: organisationId }] = await pg.db
      .insert(organisations)
      .values({ name: 'races' })
      .returning();
    const rows = Array.from({ length: AT_ONCE }, (_, at) => ({
      organisationId,
      email: `author${at}@example.test`,
    }));
    people = (await pg.db.insert(users).values(rows).returning()).map(({ id }) => id);
  });
  afterAll(() => pg.close());

  const newCourse = async () => {
    const values = { organisationId, title: 'Course' };
    const [{ id }] = await pg.db.insert(courses).values(values).returning();
    return id;
  };
  const aLesson = async () => {
    const courseId = await newCourse();
    const module = await seedModule(pg.db, { organisationId, courseId });
    return { courseId, itemId: await seedItem(pg.db, module, 0, SCORM_ITEM) };
  };
  const aWholeCourse = async () => ({ courseId: await newCourse(), itemId: null });

  interface Place {
    courseId: string;
    itemId: string | null;
  }
  /** One of each kind in turn, as two people need not choose the same. */
  const send = ({ courseId, itemId }: Place, at: number, packageSeen: string | null) => {
    const actor = { id: people[at], organisationId, requestId: null };
    const changes = { packageSeen, ...(itemId ? { target: { itemId } } : {}) };
    return at % 2 === 0
      ? addScormPackage(pg.db, actor, newPackage(courseId, changes))
      : addCmi5Package(pg.db, actor, newCmi5Package(courseId, changes));
  };

  it.each([
    ['a lesson', aLesson],
    ['a whole course', aWholeCourse],
  ])('in %s: one is taken, and every other is told, with nothing written', async (_what, make) => {
    const place = await make();
    let seen: string | null = null;
    for (let round = 0; round < ROUNDS; round += 1) {
      const shown: string | null = seen;
      const results = await Promise.all(people.map((_, at) => send(place, at, shown)));
      const added = results.flatMap((one) => (one.status === 'added' ? [one.package.id] : []));
      const told = results.filter(({ status }) => status === 'package_changed');
      expect([added.length, told.length]).toEqual([1, AT_ONCE - 1]);
      [seen] = added;
    }
    const { courseId } = place;
    const { db } = pg;
    const stored =
      (await db.$count(scormPackages, eq(scormPackages.courseId, courseId))) +
      (await db.$count(cmi5Packages, eq(cmi5Packages.courseId, courseId)));
    expect(stored).toBe(ROUNDS);
    expect(await db.$count(auditEvents, eq(auditEvents.targetId, courseId))).toBe(ROUNDS);
  });
});
