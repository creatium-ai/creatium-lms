import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type OpenTestDb, openTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { auditEvents, courses, waitingCourseChanges } from '../../../schema.js';
import { detailsRevision } from '../../details-revision.js';
import {
  findWaitingChanges,
  keepWaitingChange,
  MAX_WAITING_CHANGES,
  WAITING_CHANGE_DAYS,
} from '../index.js';
import { aNewModule, type LiveCourse, seedLiveCourse } from './seeds.js';

let t: OpenTestDb;
let live: LiveCourse;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  live = await seedLiveCourse(t.db);
});

const waiting = () => findWaitingChanges(t.db, live.asker.organisationId, live.courseId);
const change = (values: Partial<typeof courses.$inferInsert>) =>
  t.db.update(courses).set(values).where(eq(courses.id, live.courseId));

async function aNewTitle() {
  const [course] = await t.db.select().from(courses).where(eq(courses.id, live.courseId));
  const revision = detailsRevision(course);
  return {
    courseId: live.courseId,
    from: { about: 'details' as const, revision },
    change: { kind: 'details', body: { detailsRevision: revision, title: 'Fire drill' } },
  };
}

describe('a change of a published course', () => {
  it('waits, with who asked for it and through what, and the course stays as it is', async () => {
    const asked = aNewModule(live.courseId);

    const kept = await keepWaitingChange(t.db, live.asker, asked);

    expect(kept).toEqual({ status: 'waits', id: expect.any(String) });
    expect(await waiting()).toMatchObject([
      {
        about: 'outline',
        change: asked.change,
        modulesRevision: 0,
        askedBy: live.asker.id,
        askedByName: 'Asha Rao',
        via: 'claude',
        state: 'waiting',
      },
    ]);
    const [course] = await t.db.select().from(courses).where(eq(courses.id, live.courseId));
    expect(course).toMatchObject({ title: 'Fire safety', modulesRevision: 0 });
  });

  it('is recorded once, with its id only', async () => {
    const asked = aNewModule(live.courseId);
    const kept = await keepWaitingChange(t.db, live.asker, asked);
    await keepWaitingChange(t.db, live.asker, asked);

    const records = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, live.courseId));
    expect(records).toMatchObject([
      {
        action: 'course.change_waiting',
        actorId: live.asker.id,
        via: 'claude',
        details: { changeId: 'id' in kept && kept.id },
      },
    ]);
  });

  it('is the same one when it is asked for again, as after a lost answer', async () => {
    const { from, change: sent } = aNewModule(live.courseId);
    const first = await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId));
    const turned = Object.fromEntries(Object.entries(sent).reverse());

    const again = { courseId: live.courseId, from, change: turned };
    expect(await keepWaitingChange(t.db, live.asker, again)).toEqual(first);
    expect(await waiting()).toHaveLength(1);
  });

  it('stands in the way of another one of the same thing, from anybody', async () => {
    await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId));
    const other = { ...aNewModule(live.courseId), change: { kind: 'new_module', title: 'Doors' } };

    expect(await keepWaitingChange(t.db, live.asker, other)).toEqual({ status: 'another_waits' });
    const somebody = { ...live.person, via: 'chatgpt' as const };
    expect(await keepWaitingChange(t.db, somebody, aNewModule(live.courseId))).toEqual({
      status: 'another_waits',
    });
  });

  it('does not stand in the way of one of something else', async () => {
    await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId));

    expect(await keepWaitingChange(t.db, live.asker, await aNewTitle())).toMatchObject({
      status: 'waits',
    });
    expect((await waiting()).map(({ about }) => about)).toEqual(['outline', 'details']);
  });
});

describe('a change that is not kept', () => {
  it('of a draft: nobody learns from it, so it has nothing to wait for', async () => {
    await change({ published: false });
    expect(await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId))).toEqual({
      status: 'not_published',
    });
  });

  it('of a deleted course, or one of another company', async () => {
    const stranger = { ...live.asker, organisationId: await seedOrganisation(t.db) };
    expect(await keepWaitingChange(t.db, stranger, aNewModule(live.courseId))).toEqual({
      status: 'not_found',
    });
    await change({ published: false, deletedAt: new Date() });
    expect(await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId))).toEqual({
      status: 'not_found',
    });
  });

  it('made from what is something else by now', async () => {
    const title = await aNewTitle();
    await change({ title: 'Fire and smoke', modulesRevision: 1 });

    expect(await keepWaitingChange(t.db, live.asker, title)).toEqual({ status: 'changed' });
    expect(await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId))).toEqual({
      status: 'changed',
    });
    const page = { about: 'page' as const, pageId: crypto.randomUUID(), revision: 1 };
    const text = { courseId: live.courseId, from: page, change: { kind: 'page' } };
    expect(await keepWaitingChange(t.db, live.asker, text)).toEqual({ status: 'changed' });
    expect(await waiting()).toEqual([]);
  });

  it('when as many wait as a course may have', async () => {
    const { id: askedBy, organisationId, via } = live.asker;
    await t.db.insert(waitingCourseChanges).values(
      Array.from({ length: MAX_WAITING_CHANGES }, () => ({
        organisationId,
        courseId: live.courseId,
        about: `page:${crypto.randomUUID()}`,
        change: { kind: 'page' },
        askedBy,
        via,
      })),
    );
    expect(await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId))).toEqual({
      status: 'too_many',
    });
  });
});

describe('a change nobody decided on for a month', () => {
  it('is not shown, and makes room for a new one', async () => {
    await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId));
    const long = new Date(Date.now() - (WAITING_CHANGE_DAYS * 24 + 1) * 3_600_000);
    await t.db
      .update(waitingCourseChanges)
      .set({ askedAt: long })
      .where(eq(waitingCourseChanges.courseId, live.courseId));

    expect(await waiting()).toEqual([]);
    const other = { ...aNewModule(live.courseId), change: { kind: 'new_module', title: 'Doors' } };
    expect(await keepWaitingChange(t.db, live.asker, other)).toMatchObject({ status: 'waits' });
  });
});
