import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setHidden } from '../../../__tests__/course-item-seeds.js';
import { deactivate, unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { removeEnrolment } from '../../enrolments.js';
import { chooseSession, settleSessions } from '../index.js';
import { seedSession } from './world.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const PLACE = 'You have a place';

describe('choosing a date', () => {
  it('signs up for it, and shows it as the own one', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 2, link: 'https://meet.example.test/a' });
    expect(await s.first.choose(dateId)).toMatchObject({
      status: 'found',
      done: false,
      dates: [{ date: { id: dateId }, going: 1, waiting: 0, mine: { state: 'going', mark: null } }],
    });
  });

  it('once, when it is pressed twice', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date();
    await s.first.choose(dateId);
    expect(await s.first.choose(dateId)).toMatchObject({ status: 'found' });
    expect(await s.line(dateId)).toHaveLength(1);
  });

  it('takes the place of the date before, and null gives it up', async () => {
    const s = await seedSession(t.db, org);
    const [one, other] = [await s.date(), await s.date({ inHours: 96 })];
    await s.first.choose(one);
    await s.first.choose(other);
    expect([(await s.line(one)).length, (await s.line(other)).length]).toEqual([0, 1]);
    await s.first.choose(null);
    expect(await s.line(other)).toEqual([]);
  });

  it('does not take one that began, was canceled or is of another lesson', async () => {
    const s = await seedSession(t.db, org);
    const elsewhere = await seedSession(t.db, org);
    const dates = [
      await s.date({ inHours: -3 }),
      await s.date({ canceledAt: new Date() }),
      await elsewhere.date(),
      crypto.randomUUID(),
    ];
    for (const dateId of dates) {
      expect(await s.first.choose(dateId, true)).toEqual({ status: 'gone' });
    }
  });

  it('leaves the sign-up for a date that began as it is', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date();
    await s.first.choose(dateId);
    await s.begin(dateId);
    await s.first.choose(null);
    expect(await s.line(dateId)).toHaveLength(1);
  });

  it('needs the course to be open to the learner, and the lesson to be shown', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date();
    await setHidden(t.db, s.itemId);
    expect(await s.first.choose(dateId)).toEqual({ status: 'item_not_found' });
    await setHidden(t.db, s.itemId, false);
    await setPublished(t.db, unnamed(org), s.courseId, false);
    expect(await s.first.choose(dateId)).toEqual({ status: 'not_published' });
    await setPublished(t.db, unnamed(org), s.courseId, true);
    await removeEnrolment(t.db, { organisationId: org, courseId: s.courseId, userId: s.userId });
    expect(await s.first.choose(dateId)).toEqual({ status: 'not_enrolled' });
    expect(await s.line(dateId)).toEqual([]);
  });

  it('is only for the own attempt', async () => {
    const s = await seedSession(t.db, org);
    const other = await s.another();
    const dateId = await s.date();
    const mixed = {
      organisationId: org,
      userId: other.userId,
      attemptId: s.first.attemptId,
      dateId,
      waitlist: false,
    };
    expect(await chooseSession(t.db, mixed)).toEqual({ status: 'not_found' });
  });
});

describe('a full date', () => {
  it('is refused without the waitlist, and the learner keeps the date they had', async () => {
    const s = await seedSession(t.db, org);
    const [full, had] = [await s.date({ places: 1 }), await s.date()];
    await s.first.choose(full);
    const late = await s.another();
    await late.choose(had);
    expect(await late.choose(full)).toEqual({ status: 'full' });
    expect(await s.line(had)).toEqual([{ attemptId: late.attemptId, state: 'going' }]);
  });

  it('gives a free place to whoever waited the longest, and tells them once', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    const [second, third] = [await s.another(), await s.another()];
    await second.choose(dateId, true);
    await third.choose(dateId, true);
    await s.first.choose(null);
    expect(await s.line(dateId)).toEqual([
      { attemptId: second.attemptId, state: 'going' },
      { attemptId: third.attemptId, state: 'waiting' },
    ]);
    expect([await second.news(), await third.news()]).toEqual([[PLACE], []]);
  });

  it('lets nobody pass those who wait', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    const second = await s.another();
    await second.choose(dateId, true);
    // Out of the course: nothing has looked at the date since.
    await removeEnrolment(t.db, { organisationId: org, courseId: s.courseId, userId: s.userId });
    const quick = await s.another();
    expect(await quick.choose(dateId)).toEqual({ status: 'full' });
    expect(await s.line(dateId)).toEqual([{ attemptId: second.attemptId, state: 'going' }]);
  });
});

describe('the sweep', () => {
  it('gives on the place of someone taken out or deactivated', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    const [second, third] = [await s.another(), await s.another()];
    await second.choose(dateId, true);
    await third.choose(dateId, true);
    await removeEnrolment(t.db, { organisationId: org, courseId: s.courseId, userId: s.userId });
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toMatchObject([{ state: 'going' }, { state: 'waiting' }]);
    await deactivate(t.db, second.userId);
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toEqual([{ attemptId: third.attemptId, state: 'going' }]);
    expect(await settleSessions(t.db)).toBe(0);
  });

  it('leaves a closed company alone', async () => {
    const closed = await seedOrganisation(t.db);
    const s = await seedSession(t.db, closed);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    await deactivate(t.db, s.userId);
    await t.db
      .update(schema.organisations)
      .set({ closedAt: new Date() })
      .where(eq(schema.organisations.id, closed));
    await settleSessions(t.db);
    expect(await s.line(dateId)).toHaveLength(1);
  });
});
