import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { awardsOf, expiresIn, giveCertificates, renew } from '../../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { seedCollection } from './collection-world.js';

const { attempts, courses, enrolments } = schema;

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const attemptOf = async (id: string) => {
  const [row] = await t.db.select().from(attempts).where(eq(attempts.id, id));
  return row;
};

describe('a form that asks for less', () => {
  it('completes the lesson, the course and the certificate once the number is reached', async () => {
    const seeded = await seedCollection(t.db, org, { entriesNeeded: 3 });
    const { first, save, id } = seeded;
    await giveCertificates(t.db, seeded);
    await first.added('One');
    const before = await attemptOf(first.mine.attemptId);
    expect(await save({ entriesNeeded: 2 })).toMatchObject({ status: 'saved' });
    const half = await attemptOf(first.mine.attemptId);
    expect(half).toMatchObject({ progress: 0.5, completedAt: null });
    expect(await finishedAt(t.db, id)).toBeNull();

    expect(await save({ entriesNeeded: 1 })).toMatchObject({ status: 'saved', finished: 1 });
    const done = await attemptOf(first.mine.attemptId);
    expect(done.progress).toBe(1);
    expect(done.completedAt).not.toBeNull();
    // The author did this, so it says nothing of when the learner was last here.
    expect(done.lastActivityAt).toEqual(before.lastActivityAt);
    expect(await finishedAt(t.db, id)).not.toBeNull();
    expect(await awardsOf(t.db, seeded)).toHaveLength(1);
    const { learningEvents } = schema;
    const log = await t.db
      .select({ kind: learningEvents.kind, itemId: learningEvents.itemId })
      .from(learningEvents)
      .where(eq(learningEvents.courseId, seeded.courseId))
      .orderBy(learningEvents.happenedAt);
    expect(log.slice(-2)).toEqual([
      { kind: 'lesson_completed', itemId: seeded.items[0] },
      { kind: 'course_completed', itemId: null },
    ]);
  });

  it('lets in what waits once nobody approves any more, and completes with it', async () => {
    const waits = { approval: true, entriesNeeded: 1 };
    const { first, join, save, listed, id } = await seedCollection(t.db, org, waits);
    const other = await join(await seedPerson(t.db, org));
    await first.added('One');
    expect(await other.words()).toEqual([]);
    expect(await save({ ...waits, approval: false })).toMatchObject({ finished: 1 });
    expect(await other.words()).toEqual(['One']);
    expect(await listed('waiting')).toEqual([]);
    expect(await finishedAt(t.db, id)).not.toBeNull();
    expect((await attemptOf(other.mine.attemptId)).completedAt).toBeNull();
  });

  it('counts only what was let in while entries are still approved', async () => {
    const { first, save, listed, id } = await seedCollection(t.db, org, { approval: true });
    await first.added('One');
    const saved = await save({ approval: true, entriesNeeded: 1 });
    expect(saved).toMatchObject({ status: 'saved' });
    expect(saved).not.toHaveProperty('finished');
    expect(await listed('waiting')).toEqual(['One']);
    expect(await finishedAt(t.db, id)).toBeNull();
  });

  it('leaves who was done as they were, also when more is asked for', async () => {
    const { first, save, id } = await seedCollection(t.db, org, { entriesNeeded: 1 });
    await first.added('One');
    const before = [await attemptOf(first.mine.attemptId), await finishedAt(t.db, id)];
    for (const entriesNeeded of [5, 2, 1]) {
      const saved = await save({ entriesNeeded });
      expect(saved).toMatchObject({ status: 'saved' });
      expect(saved).not.toHaveProperty('finished');
    }
    expect([await attemptOf(first.mine.attemptId), await finishedAt(t.db, id)]).toEqual(before);
  });

  it('completes the lesson in a draft too, and the course once it is published', async () => {
    const { first, save, courseId, id } = await seedCollection(t.db, org);
    await first.added('One');
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
    await save({ entriesNeeded: 1 });
    expect((await attemptOf(first.mine.attemptId)).completedAt).not.toBeNull();
    expect(await finishedAt(t.db, id)).toBeNull();
  });

  it('does it for everyone in a big course at once', async () => {
    const { courseId, items, save } = await seedCollection(t.db, org);
    // Every second person has an entry.
    await t.db.execute(sql`
      with people as (
        insert into users (organisation_id, email, status)
        select ${org}::uuid, 'many' || g || '@collection.test', 'active'
        from generate_series(1, 400) g returning id
      ),
      joined as (
        insert into enrolments (organisation_id, course_id, user_id)
        select ${org}::uuid, ${courseId}::uuid, id from people returning id
      ),
      own as (
        insert into attempts (organisation_id, enrolment_id, number)
        select ${org}::uuid, id, 1 from joined
      ),
      opened as (
        insert into attempts (organisation_id, enrolment_id, item_id, number)
        select ${org}::uuid, id, ${items[0]}::uuid, 2 from joined returning id
      )
      insert into collection_entries (id, organisation_id, attempt_id, answers, approved_at)
      select gen_random_uuid(), ${org}::uuid, id, '[]'::jsonb, now()
      from (select id, row_number() over (order by id) as n from opened) o where n % 2 = 0`);
    expect(await save({ entriesNeeded: 1 })).toMatchObject({ status: 'saved', finished: 200 });
    const done = and(eq(enrolments.courseId, courseId), isNotNull(enrolments.completedAt));
    expect(await t.db.$count(enrolments, done)).toBe(200);
  });
});

describe('a round from before a renewal', () => {
  const WAITS = { approval: true, entriesNeeded: 2 };

  /** One entry waits in the round that was set aside, and the mark of the course is taken back. */
  async function renewed() {
    const seeded = await seedCollection(t.db, org, { ...WAITS, entriesNeeded: 1 });
    await giveCertificates(t.db, seeded);
    await seeded.approve(await seeded.first.added('One'));
    await seeded.save(WAITS);
    const old = await seeded.first.added('Two');
    await expiresIn(t.db, seeded, 20);
    expect(await renew(t.db, seeded)).toMatchObject({ status: 'started' });
    await t.db.update(enrolments).set({ completedAt: null }).where(eq(enrolments.id, seeded.id));
    return { ...seeded, old, now: await seeded.first.attemptOf() };
  }

  it('is not completed by approving an old entry, which is shown', async () => {
    const { approve, old, listed, id } = await renewed();
    expect(await approve(old)).toMatchObject({ status: 'saved', events: [] });
    expect(await listed()).toEqual(['Two', 'One']);
    expect(await finishedAt(t.db, id)).toBeNull();
  });

  it('is not completed by a new form, and its waiting entry is let in', async () => {
    const { save, now, listed, id } = await renewed();
    await save({ approval: false, entriesNeeded: 1 });
    expect(await listed()).toEqual(['Two', 'One']);
    expect((await attemptOf(now)).completedAt).toBeNull();
    expect(await finishedAt(t.db, id)).toBeNull();
  });
});
