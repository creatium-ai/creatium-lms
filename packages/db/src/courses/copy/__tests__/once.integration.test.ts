import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule, storedModules } from '../../../__tests__/module-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { type AuditActor, type Transaction } from '../../../audit.js';
import { auditEvents, courses } from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { copyCourse } from '../index.js';
import { copyIdOf, madeBefore } from '../once.js';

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
  const copy = await copyCourse(t.db, actor, id, key);
  if (!copy || copy === 'copy_deleted') {
    throw new Error(`there is no copy: ${String(copy)}`);
  }
  return copy.course;
}

const copiesIn = (organisationId: string) =>
  t.db.$count(courses, eq(courses.organisationId, organisationId));
const recordsOf = (id: string) => t.db.$count(auditEvents, eq(auditEvents.targetId, id));

/** The query as it is, run only after `first`. */
const after = (query: object, first: () => Promise<unknown>): object =>
  new Proxy(query, {
    get(target, key) {
      if (key === 'then') {
        return (done: () => void, failed: () => void) =>
          first()
            .then(() => target)
            .then(done, failed);
      }
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function'
        ? (...args: unknown[]) => after(value.apply(target, args) as object, first)
        : value;
    },
  });

/** A connection on which `meanwhile` happens between the first read and the second. */
function pausedBeforeSecondRead(meanwhile: () => Promise<unknown>): Transaction {
  let reads = 0;
  const select = (...args: Parameters<typeof t.db.select>) => {
    const query = t.db.select(...args);
    reads += 1;
    return reads === 2 ? after(query, meanwhile) : query;
  };
  return { select } as unknown as Transaction;
}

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

  it('is not made again when it was deleted meanwhile', async () => {
    const id = await divided();
    const first = await copied(person(org, ANN), id, KEY);
    await deleteCourse(t.db, unnamed(org), first.id);
    const before = await copiesIn(org);

    expect(await copyCourse(t.db, person(org, ANN), id, KEY)).toBe('copy_deleted');
    expect(await copiesIn(org)).toBe(before);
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
    const paused = pausedBeforeSecondRead(() => copied(ann, id, KEY));

    const found = await madeBefore(paused, ann, copyIdOf(ann, id, KEY));

    expect(found).toMatchObject({ isNew: false, course: { id: copyIdOf(ann, id, KEY) } });
  });

  it('tells another company nothing about the first', async () => {
    const id = await divided();
    await copied(person(org, ANN), id, KEY);
    const elsewhere = await seedOrganisation(t.db);
    expect(await copyCourse(t.db, person(elsewhere, ANN), id, KEY)).toBeUndefined();
    expect(await copiesIn(elsewhere)).toBe(0);
  });
});
