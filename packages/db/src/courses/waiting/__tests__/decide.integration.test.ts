import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type OpenTestDb, openTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { type Transaction } from '../../../audit.js';
import {
  auditEvents,
  courses,
  organisations,
  users,
  waitingCourseChanges,
} from '../../../schema.js';
import {
  applyWaitingChange,
  discardWaitingChange,
  findWaitingChange,
  findWaitingChanges,
  keepOutlineFitting,
  keepWaitingChange,
  sweepWaitingChanges,
  WAITING_CHANGE_DAYS,
  type WaitingChangeKey,
} from '../index.js';
import { aNewModule, type LiveCourse, seedLiveCourse } from './seeds.js';

let t: OpenTestDb;
let live: LiveCourse;
let key: WaitingChangeKey;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  live = await seedLiveCourse(t.db);
  const kept = await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId));
  if (!('id' in kept)) {
    throw new Error(`not kept: ${kept.status}`);
  }
  const { organisationId } = live.person;
  key = { organisationId, courseId: live.courseId, id: kept.id };
});

const rename = async (tx: Transaction) => {
  await tx.update(courses).set({ title: 'Applied' }).where(eq(courses.id, live.courseId));
};
async function title(): Promise<string> {
  const [course] = await t.db.select().from(courses).where(eq(courses.id, live.courseId));
  return course.title;
}
const records = () =>
  t.db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.targetId, live.courseId), eq(auditEvents.requestId, 'req-decide')));

describe('applying a change', () => {
  it('saves the course and says who decided, and where it came from', async () => {
    const carryOut = vi.fn(rename);
    expect(await applyWaitingChange(t.db, live.person, key, carryOut)).toEqual({
      status: 'applied',
    });

    expect(carryOut.mock.calls[0][1]).toMatchObject({ change: aNewModule(live.courseId).change });
    expect(await title()).toBe('Applied');
    expect(await findWaitingChange(t.db, key)).toMatchObject({
      state: 'applied',
      decidedBy: live.person.id,
      decidedAt: expect.any(Date),
    });
    expect(await findWaitingChanges(t.db, key.organisationId, key.courseId)).toEqual([]);
    expect(await records()).toMatchObject([
      {
        action: 'course.change_applied',
        actorId: live.person.id,
        via: null,
        details: { changeId: key.id, assistant: 'claude', askedBy: live.asker.id },
      },
    ]);
  });

  it('a second time does nothing and gives the same answer, as after a lost one', async () => {
    await applyWaitingChange(t.db, live.person, key, rename);
    const again = vi.fn(rename);

    expect(await applyWaitingChange(t.db, live.person, key, again)).toEqual({ status: 'applied' });
    expect(again).not.toHaveBeenCalled();
    expect(await records()).toHaveLength(1);
  });

  it('keeps nothing when the save is refused, and the change still waits', async () => {
    const refused = applyWaitingChange(t.db, live.person, key, async (tx) => {
      await rename(tx);
      throw new Error('refused');
    });

    await expect(refused).rejects.toThrow('refused');
    expect(await title()).toBe('Fire safety');
    expect(await findWaitingChange(t.db, key)).toMatchObject({ state: 'waiting' });
    expect(await records()).toEqual([]);
  });

  it('undoes the save when the change was decided on during it', async () => {
    const result = await applyWaitingChange(t.db, live.person, key, async (tx) => {
      await rename(tx);
      await tx
        .update(waitingCourseChanges)
        .set({ state: 'discarded', decidedAt: new Date() })
        .where(eq(waitingCourseChanges.id, key.id));
    }).catch((fault: unknown) => fault);

    // Both are one transaction here, so the other decision is undone too: only the save counts.
    expect(result).toBeInstanceOf(Error);
    expect(await title()).toBe('Fire safety');
  });
});

describe('discarding a change', () => {
  it('leaves the course alone and is recorded', async () => {
    expect(await discardWaitingChange(t.db, live.person, key)).toEqual({ status: 'discarded' });
    expect(await discardWaitingChange(t.db, live.person, key)).toEqual({ status: 'discarded' });

    expect(await title()).toBe('Fire safety');
    expect(await records()).toMatchObject([{ action: 'course.change_discarded' }]);
  });

  it('after it was applied says so, and the other way round', async () => {
    await applyWaitingChange(t.db, live.person, key, rename);
    expect(await discardWaitingChange(t.db, live.person, key)).toEqual({ status: 'applied' });

    const next = await keepWaitingChange(t.db, live.asker, aNewModule(live.courseId));
    const second = { ...key, id: 'id' in next ? next.id : '' };
    await discardWaitingChange(t.db, live.person, second);
    const carryOut = vi.fn(rename);
    expect(await applyWaitingChange(t.db, live.person, second, carryOut)).toEqual({
      status: 'discarded',
    });
    expect(carryOut).not.toHaveBeenCalled();
  });
});

describe('what happens to a change with what it belongs to', () => {
  it('is not there for another company or another course', async () => {
    const theirs = { ...key, organisationId: await seedOrganisation(t.db) };
    const elsewhere = { ...key, courseId: crypto.randomUUID() };
    for (const other of [theirs, elsewhere]) {
      expect(await discardWaitingChange(t.db, live.person, other)).toEqual({ status: 'not_found' });
      expect(await applyWaitingChange(t.db, live.person, other, rename)).toEqual({
        status: 'not_found',
      });
    }
    expect(await findWaitingChange(t.db, key)).toMatchObject({ state: 'waiting' });
  });

  it('is not there while its course is deleted, and goes with it for good', async () => {
    const deletion = { published: false, deletedAt: new Date() };
    await t.db.update(courses).set(deletion).where(eq(courses.id, live.courseId));
    expect(await applyWaitingChange(t.db, live.person, key, rename)).toEqual({
      status: 'not_found',
    });
    expect(await findWaitingChanges(t.db, key.organisationId, key.courseId)).toEqual([]);

    await t.db.delete(courses).where(eq(courses.id, live.courseId));
    expect(await t.db.$count(waitingCourseChanges, eq(waitingCourseChanges.id, key.id))).toBe(0);
  });

  it('stays without a name when whoever asked is deleted', async () => {
    await t.db.delete(users).where(eq(users.id, live.asker.id));
    expect(await findWaitingChanges(t.db, key.organisationId, key.courseId)).toMatchObject([
      { id: key.id, askedBy: null, askedByName: null, via: 'claude' },
    ]);
    await discardWaitingChange(t.db, live.person, key);
    expect((await records())[0].details).toEqual({ changeId: key.id, assistant: 'claude' });
  });

  it('fits the modules after a page of the course was changed', async () => {
    const outline = () => findWaitingChange(t.db, key);
    await t.db.transaction((tx) => keepOutlineFitting(tx, live.courseId, 4, 5));
    expect(await outline()).toMatchObject({ modulesRevision: 0 });
    await t.db.transaction((tx) => keepOutlineFitting(tx, live.courseId, 0, 1));
    expect(await outline()).toMatchObject({ modulesRevision: 1 });
  });
});

describe('the clean-up', () => {
  const longAgo = new Date(Date.now() - (WAITING_CHANGE_DAYS * 24 + 1) * 3_600_000);
  const age = (values: Partial<typeof waitingCourseChanges.$inferInsert>) =>
    t.db.update(waitingCourseChanges).set(values).where(eq(waitingCourseChanges.id, key.id));
  const isThere = async () =>
    (await t.db.$count(waitingCourseChanges, eq(waitingCourseChanges.id, key.id))) === 1;

  it('takes one that waited a month, and leaves a newer one', async () => {
    await sweepWaitingChanges(t.db);
    expect(await isThere()).toBe(true);
    await age({ askedAt: longAgo });
    expect(await sweepWaitingChanges(t.db)).toBe(1);
    expect(await isThere()).toBe(false);
  });

  it('counts from the decision once there is one', async () => {
    await discardWaitingChange(t.db, live.person, key);
    await age({ askedAt: longAgo });
    await sweepWaitingChanges(t.db);
    expect(await isThere()).toBe(true);
    await age({ decidedAt: longAgo });
    expect(await sweepWaitingChanges(t.db)).toBe(1);
  });

  it('leaves a company that closed as it is', async () => {
    await age({ askedAt: longAgo });
    const { organisationId } = key;
    await t.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, organisationId));
    await sweepWaitingChanges(t.db);
    expect(await isThere()).toBe(true);
  });
});
