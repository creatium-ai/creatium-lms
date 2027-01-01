import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule, storedModules } from '../../../__tests__/module-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { type AuditActor } from '../../../audit.js';
import { auditEvents, courses } from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { deleteCourseForGood } from '../../delete-for-good.js';
import { restoreCourse } from '../../restore.js';
import { sameId } from '../../../same-id.js';
import { copyCourse } from '../index.js';
import { copyIdOf, madeBefore } from '../once.js';
import { pausedBeforeSecondRead } from './paused-read.js';

const KEY = crypto.randomUUID();

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const person = (organisationId: string, id: string): AuditActor => ({
  organisationId,
  id,
  requestId: null,
});
const ANN = '11111111-1111-4111-8111-111111111111';
const BEN = '22222222-2222-4222-8222-222222222222';

async function divided(organisationId = org) {
  const changes = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
  const courseId = await seedCourse(t.db, organisationId, changes);
  const module = await seedModule(t.db, { organisationId, courseId });
  await seedItem(t.db, module, 0, { title: 'Find the exits' });
  return courseId;
}

async function copied(actor: AuditActor, id: string, key?: string) {
  const copy = await copyCourse(t.db, actor, id, { key });
  if (!copy || copy === 'copy_deleted') {
    throw new Error(`there is no copy: ${String(copy)}`);
  }
  return copy.course;
}

const copiesIn = (organisationId: string) =>
  t.db.$count(courses, eq(courses.organisationId, organisationId));
const recordsOf = (id: string) => t.db.$count(auditEvents, eq(auditEvents.targetId, id));

const remove = async (id: string) =>
  expect(await deleteCourse(t.db, unnamed(org), id)).toBe('deleted');
async function removeForGood(id: string) {
  await remove(id);
  const deletion = await stored.deletion(t.db, id);
  expect(await deleteCourseForGood(t.db, unnamed(org), id, deletion)).toBe('deleted');
}
const restore = async (id: string) =>
  expect(await restoreCourse(t.db, unnamed(org), id)).toMatchObject({ status: 'restored' });

describe('a copy asked for with a key', () => {
  it('is made once: asking again answers with it and records nothing more', async () => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    const before = await copiesIn(org);

    const again = await copied(person(org, ANN), id, KEY);

    expect(again.id).toBe(first.id);
    expect(await copiesIn(org)).toBe(before);
    expect(await recordsOf(first.id)).toBe(1);
    expect(await storedModules.modulesOf(t.db, first.id)).toHaveLength(1);
  });

  it('is the same copy when the retry writes the key, or the course, in capitals', async () => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    const before = await copiesIn(org);

    expect((await copied(person(org, ANN), id, KEY.toUpperCase())).id).toBe(first.id);
    expect((await copied(person(org, ANN), id.toUpperCase(), KEY)).id).toBe(first.id);
    expect(await copiesIn(org)).toBe(before);
  });

  it('has the id that small letters always gave', async () => {
    const id = await divided();
    const made = await copied(person(org, ANN), id, KEY);

    expect(made.id).toBe(sameId('course-copy', org, ANN, id, KEY));
  });

  it('is left as it is when it was changed before the retry', async () => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    await t.db.update(courses).set({ title: 'Ours now' }).where(eq(courses.id, first.id));
    await t.db.update(courses).set({ title: 'Renamed' }).where(eq(courses.id, id));

    expect(await copied(person(org, ANN), id, KEY)).toMatchObject({
      id: first.id,
      title: 'Ours now',
    });
  });

  it.each([
    ['and can still be restored', remove],
    ['for good', removeForGood],
  ])('is not made again when it was deleted meanwhile, %s', async (_how, deleted) => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    await deleted(first.id);
    const before = await copiesIn(org);

    expect(await copyCourse(t.db, person(org, ANN), id, { key: KEY })).toBe('copy_deleted');
    expect(await copiesIn(org)).toBe(before);
  });

  it('is the copy again once it is restored', async () => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    await remove(first.id);
    await restore(first.id);

    expect(await copyCourse(t.db, person(org, ANN), id, { key: KEY })).toMatchObject({
      isNew: false,
      course: { id: first.id, deletedAt: null },
    });
  });

  it('goes through copy, delete, retry, restore, retry as the one copy it is', async () => {
    const id = await divided();
    const retry = () => copyCourse(t.db, person(org, ANN), id, { key: KEY });
    const first = await copied(person(org, ANN), id, KEY);
    const before = await copiesIn(org);
    await remove(first.id);
    expect(await retry()).toBe('copy_deleted');
    await restore(first.id);

    expect(await retry()).toMatchObject({ isNew: false, course: { id: first.id } });
    expect(await copiesIn(org)).toBe(before);
    // Made once: the other records are of its deletion and its restore.
    const made = t.db.$count(
      auditEvents,
      and(eq(auditEvents.targetId, first.id), eq(auditEvents.action, 'course.created')),
    );
    expect(await made).toBe(1);
    expect(await recordsOf(first.id)).toBe(3);
  });

  it('is another copy for another person, another course, another key and no key', async () => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    const others = [
      await copied(person(org, BEN), id, KEY),
      await copied(person(org, ANN), await divided(), KEY),
      await copied(person(org, ANN), id, BEN),
      await copied(person(org, ANN), id),
      await copied(person(org, ANN), id),
    ];
    expect(new Set([first, ...others].map((copy) => copy.id)).size).toBe(6);
  });

  it('is not called deleted when the first copy ends between the two reads', async () => {
    const id = await divided();
    const ann = person(org, ANN);
    // The first press commits once the look-up has read one of its two tables.
    const paused = pausedBeforeSecondRead(t.db, () => copied(ann, id, KEY));

    const found = await madeBefore(paused, ann, copyIdOf(ann, id, KEY));

    expect(found).toMatchObject({ isNew: false, course: { id: copyIdOf(ann, id, KEY) } });
  });

  it.each([
    ['deleted', remove, undefined],
    ['restored', restore, remove],
  ])('answers as it is by then when it is %s between the two reads', async (_what, change, was) => {
    const id = await divided();
    const ann = person(org, ANN);
    const first = await copied(ann, id, KEY);
    await was?.(first.id);
    const paused = pausedBeforeSecondRead(t.db, () => change(first.id));

    const found = await madeBefore(paused, ann, first.id);

    expect(found).toEqual(
      change === remove ? 'copy_deleted' : expect.objectContaining({ isNew: false }),
    );
  });

  it('tells another company nothing about the first', async () => {
    const id = await divided();
    await copied(person(org, ANN), id, KEY);
    const elsewhere = await seedOrganisation(t.db);
    expect(await copyCourse(t.db, person(elsewhere, ANN), id, { key: KEY })).toBeUndefined();
    expect(await copiesIn(elsewhere)).toBe(0);
  });
});
