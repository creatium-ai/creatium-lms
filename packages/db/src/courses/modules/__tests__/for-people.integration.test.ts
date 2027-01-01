import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { seedGroup } from '../../../__tests__/groups.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { madeField } from '../../../own-fields/__tests__/seeds.js';
import { groups } from '../../../schema.js';
import {
  copyCourse,
  findCourseModules,
  type OpensFor,
  type PeopleCondition,
  saveCourseModules,
  type SeesPeople,
} from '../../index.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const ALL: SeesPeople = { groups: true, fields: 'all' };
const course = () => seedInModules(t.db, org, [{}, {}]);
const rule = (...conditions: PeopleCondition[]): { opensFor: OpensFor } => ({
  opensFor: { match: 'all', conditions },
});
const aField = (managersSee: boolean, kind: 'text' | 'number' | 'choice' = 'text') =>
  madeField(
    t.db,
    { organisationId: org, id: null, requestId: null },
    { kind, managersSee, ...(kind === 'choice' && { options: ['Berlin'] }) },
    { limit: 99, isReserved: () => false },
  );

interface Sent {
  /** What the second lesson and the module are sent with. */
  lesson?: object;
  module?: object;
  revision?: number;
}
const save = (who: InModules, sees: SeesPeople | undefined, sent: Sent) =>
  saveCourseModules(t.db, unnamed(org), {
    courseId: who.courseId,
    revision: sent.revision ?? 0,
    wasPublished: true,
    sees,
    modules: [
      {
        ...{ id: who.module.id, title: 'First', ...sent.module },
        items: who.items.map((id, at) => ({
          ...{ id, title: `Part ${at}`, description: null },
          ...(at === 1 && sent.lesson),
        })),
      },
    ],
  });
/** The rules of the module and of its second lesson. */
async function stored(courseId: string) {
  const [module] = (await findCourseModules(t.db, org, courseId))?.modules ?? [];
  return [module.opensFor, module.items[1].opensFor];
}

it('is kept beside the date, by a save without it, and taken away with null', async () => {
  const who = await course();
  const lesson = rule({ group: await seedGroup(t.db, org) });
  const field = await aField(false, 'choice');
  const module = rule({ field: field.id, is: field.options[0].id });
  expect(await save(who, ALL, { lesson, module })).toMatchObject({ status: 'saved' });
  expect(await stored(who.courseId)).toEqual([module.opensFor, lesson.opensFor]);
  // Somebody who sees no people can still change everything else.
  const date = { opensAt: null, opensAfterDays: 3, opensWhen: null };
  expect(await save(who, undefined, { lesson: date, revision: 1 })).toMatchObject({
    counts: { itemsChanged: 1 },
  });
  expect(await stored(who.courseId)).toEqual([module.opensFor, lesson.opensFor]);
  const again = { lesson, module, revision: 2 };
  expect(await save(who, undefined, again)).toMatchObject({ status: 'saved', counts: null });
  const none = { lesson: { opensFor: null }, module: { opensFor: null }, revision: 2 };
  expect(await save(who, ALL, none)).toMatchObject({ status: 'saved' });
  expect(await stored(who.courseId)).toEqual([null, null]);
});

describe('a rule is refused, and nothing is changed', () => {
  const refused: [string, SeesPeople | undefined, () => Promise<PeopleCondition>][] = [
    [
      'with a group, by who sees none',
      undefined,
      async () => ({ group: await seedGroup(t.db, org) }),
    ],
    [
      'with a field that is not open to them',
      { groups: true, fields: 'opened' },
      async () => ({ field: (await aField(false)).id, is: 'Berlin' }),
    ],
    [
      'with a group of another company',
      ALL,
      async () => ({ group: await seedGroup(t.db, await seedOrganisation(t.db)) }),
    ],
    [
      'with something that is no choice of the list',
      ALL,
      async () => ({ field: (await aField(true, 'choice')).id, is: 'Oslo' }),
    ],
    [
      'with a field that is a number',
      ALL,
      async () => ({ field: (await aField(true, 'number')).id, is: '4' }),
    ],
  ];
  it.each(refused)('%s', async (_, sees, condition) => {
    const who = await course();
    const result = await save(who, sees, { lesson: rule(await condition()) });
    expect(result).toEqual({ status: 'no_such_people' });
    expect(await stored(who.courseId)).toEqual([null, null]);
  });

  it('when it was made by somebody who sees more', async () => {
    const who = await course();
    const [open, closed] = [await aField(true), await aField(false)];
    const both = rule({ field: open.id, is: 'Berlin' }, { field: closed.id, is: 'Night' });
    await save(who, ALL, { lesson: both });
    const sees: SeesPeople = { groups: true, fields: 'opened' };
    for (const lesson of [{ opensFor: null }, rule({ field: open.id, is: 'Berlin' })]) {
      expect(await save(who, sees, { lesson, revision: 1 })).toEqual({ status: 'people_hidden' });
    }
    expect(await stored(who.courseId)).toEqual([null, both.opensFor]);
    // One with only what was opened to them is theirs to make.
    const other = await course();
    const lesson = rule({ field: open.id, is: 'Berlin' });
    expect(await save(other, sees, { lesson })).toMatchObject({ status: 'saved' });
  });
});

it('can keep a group that was removed since, beside a new one', async () => {
  const who = await course();
  const [gone, next] = [await seedGroup(t.db, org), await seedGroup(t.db, org)];
  await save(who, ALL, { lesson: rule({ group: gone }) });
  await t.db.delete(groups).where(eq(groups.id, gone));
  const both = rule({ group: gone }, { group: next });
  expect(await save(who, ALL, { lesson: both, revision: 1 })).toMatchObject({ status: 'saved' });
});

it('goes along into a copy of the course', async () => {
  const who = await course();
  const lesson = rule({ group: await seedGroup(t.db, org) });
  await save(who, ALL, { lesson, module: lesson });
  const copy = await copyCourse(t.db, unnamed(org), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw Error('Missing copy');
  }
  expect(await stored(copy.course.id)).toEqual([lesson.opensFor, lesson.opensFor]);
});
