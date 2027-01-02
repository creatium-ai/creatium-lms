import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { auditEvents } from '../../../schema.js';
import { copyCourse, findCourseModules, saveCourseModules, type Opening } from '../../index.js';

let t: OpenTestDb;
let who: InModules;
beforeAll(async () => {
  t = await openTestDb();
  who = await seedInModules(t.db, await seedOrganisation(t.db), [{}, {}]);
});
afterAll(() => t.close());

const DAY: Partial<Opening> = { opensAt: new Date('2095-01-05T14:00:00Z'), opensAfterDays: null };
const WEEK: Partial<Opening> = { opensAt: null, opensAfterDays: 7 };
const NEVER: Partial<Opening> = { opensAt: null, opensAfterDays: null };

/** Saves the course as its author sends it, with these days or without any. */
const save = (
  revision: number,
  {
    first = {},
    module = {},
    by = who.organisationId,
  }: Partial<Record<'first' | 'module', object>> & { by?: string },
) =>
  saveCourseModules(t.db, unnamed(by), {
    courseId: who.courseId,
    revision,
    wasPublished: true,
    modules: [
      {
        ...{ id: who.module.id, title: 'First', ...module },
        items: who.items.map((id, at) => ({
          ...{ id, title: `Part ${at}`, description: null },
          ...(at === 0 && first),
        })),
      },
    ],
  });

const stored = async (courseId = who.courseId) => {
  const found = await findCourseModules(t.db, who.organisationId, courseId);
  return (found?.modules ?? []).flatMap((module) =>
    [module, ...module.items].map(({ opensAt, opensAfterDays }) => ({ opensAt, opensAfterDays })),
  );
};

it('keeps the days through saves, a second author, other companies and a copy', async () => {
  expect(await save(0, { first: DAY, module: WEEK })).toMatchObject({ status: 'saved' });
  expect(await stored()).toEqual([WEEK, DAY, NEVER]);

  // Sent by someone who read the course before that: refused, and nothing is lost.
  expect(await save(0, { first: WEEK })).toEqual({ status: 'modules_changed' });
  expect(await save(1, { first: WEEK, by: await seedOrganisation(t.db) })).toEqual({
    status: 'not_found',
  });
  // A save that does not speak of them, as an older page sends it.
  expect(await save(1, {})).toMatchObject({ status: 'saved' });
  expect(await stored()).toEqual([WEEK, DAY, NEVER]);

  const copy = await copyCourse(t.db, unnamed(who.organisationId), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw Error('Missing copy');
  }
  expect(await stored(copy.course.id)).toEqual([WEEK, DAY, NEVER]);

  expect(await save(1, { first: NEVER, module: DAY })).toMatchObject({ status: 'saved' });
  expect(await stored()).toEqual([DAY, NEVER, NEVER]);

  const mine = and(
    eq(auditEvents.targetId, who.courseId),
    eq(auditEvents.action, 'course.modules_changed'),
  );
  expect((await t.db.select().from(auditEvents).where(mine)).at(-1)).toMatchObject({
    details: { itemsChanged: expect.anything(), modulesChanged: expect.anything() },
  });
});
