import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setHidden, setOpening } from '../../../__tests__/course-item-seeds.js';
import { deactivate, unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { listNotifications } from '../../../notifications/read.js';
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

  it('waits when the lesson opens later than it did', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date();
    await setOpening(t.db, s.itemId, { opensAfterDays: 1 });
    expect(await s.first.choose(dateId)).toEqual({ status: 'opens_after' });
    expect(await s.first.read()).toEqual({ status: 'opens_after' });
    await setOpening(t.db, s.itemId);
    expect(await s.first.choose(dateId)).toMatchObject({ status: 'found' });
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

describe('waiting for another date', () => {
  /** The first learner has the only place of one date. The second has another, and waits for it. */
  async function waits() {
    const s = await seedSession(t.db, org);
    const [full, sure] = [await s.date({ places: 1 }), await s.date({ places: 1, inHours: 96 })];
    await s.first.choose(full);
    const second = await s.another();
    await second.choose(sure);
    await second.choose(full, true);
    return { s, full, sure, second };
  }
  const isAt = (attemptId: string, state: string) => [{ attemptId, state }];

  it('keeps the place they have, until the other one is theirs', async () => {
    const { s, full, sure, second } = await waits();
    expect(await s.line(sure)).toEqual(isAt(second.attemptId, 'going'));
    const third = await s.another();
    await third.choose(sure, true);
    await s.first.choose(null);
    expect(await s.line(full)).toEqual(isAt(second.attemptId, 'going'));
    // And their old place goes to who waited for that one.
    expect(await s.line(sure)).toEqual(isAt(third.attemptId, 'going'));
    expect([await second.news(), await third.news()]).toEqual([[PLACE], [PLACE]]);
  });

  it('can end without the place, and the place can go while they wait', async () => {
    const { s, full, sure, second } = await waits();
    await second.leave(full);
    expect([await s.line(full), await s.line(sure)]).toEqual([
      isAt(s.first.attemptId, 'going'),
      isAt(second.attemptId, 'going'),
    ]);
    await second.choose(full, true);
    await second.leave(sure);
    expect(await s.line(sure)).toEqual([]);
    expect(await s.line(full)).toHaveLength(2);
  });

  it('is for one date at a time, and ends with a free one', async () => {
    const { s, full, sure, second } = await waits();
    const other = await s.date({ places: 1 });
    await (await s.another()).choose(other);
    await second.choose(other, true);
    expect([(await s.line(full)).length, (await s.line(sure)).length]).toEqual([1, 1]);
    const free = await s.date();
    await second.choose(free);
    expect([(await s.line(other)).length, (await s.line(sure)).length]).toEqual([1, 0]);
    expect(await s.line(free)).toEqual(isAt(second.attemptId, 'going'));
  });

  it('ends once they were there on the date they had', async () => {
    const { s, full, sure, second } = await waits();
    await s.begin(sure);
    const { id: signUpId } = await s.signUpOf(second.attemptId, sure);
    await s.mark(sure, { signUpId, mark: 'present' });
    await s.first.choose(null);
    expect(await s.line(full)).toEqual([]);
    expect(await second.news()).toEqual([]);
  });

  it('leaves a second place to the sweep when somebody held that date', async () => {
    const { s, full, sure, second } = await waits();
    // As it is left when the date of the old place could not be held at once.
    await t.db
      .update(schema.sessionSignUps)
      .set({ state: 'going' })
      .where(eq(schema.sessionSignUps.attemptId, second.attemptId));
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(sure)).toEqual([]);
    expect(await s.line(full)).toHaveLength(2);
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

  it.each([
    ['a course that is not published', { published: false }, {}],
    ['a lesson that is hidden', {}, { hidden: true }],
  ])('gives no place in %s, until it can be opened', async (_what, course, lesson) => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    const second = await s.another();
    await second.choose(dateId, true);
    const set = async (toCourse: { published?: boolean }, toLesson: { hidden?: boolean }) => {
      const { courses, courseItems } = schema;
      const published = { published: true, ...toCourse };
      await t.db.update(courses).set(published).where(eq(courses.id, s.courseId));
      const hidden = { hidden: false, ...toLesson };
      await t.db.update(courseItems).set(hidden).where(eq(courseItems.id, s.itemId));
    };
    await set(course, lesson);
    await deactivate(t.db, s.userId);
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toEqual([{ attemptId: second.attemptId, state: 'waiting' }]);
    expect(await settleSessions(t.db)).toBe(0);
    expect(await second.news()).toEqual([]);
    await set({}, {});
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toEqual([{ attemptId: second.attemptId, state: 'going' }]);
    expect(await second.news()).toEqual([PLACE]);
  });

  it('gives no place to someone whose lesson is closed, and one to who can open it', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    const [second, third] = [await s.another(), await s.another()];
    await second.choose(dateId, true);
    await third.choose(dateId, true);
    const began = (who: typeof second, daysAgo: number) =>
      t.db
        .update(schema.enrolments)
        .set({ createdAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000) })
        .where(eq(schema.enrolments.id, who.enrolmentId));
    await setOpening(t.db, s.itemId, { opensAfterDays: 3 });
    await deactivate(t.db, s.userId);
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toMatchObject([{ state: 'waiting' }, { state: 'waiting' }]);
    expect(await settleSessions(t.db)).toBe(0);
    await began(third, 4);
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toEqual([
      { attemptId: second.attemptId, state: 'waiting' },
      { attemptId: third.attemptId, state: 'going' },
    ]);
  });

  it('tells people without a message in the list of what admins sent', async () => {
    const company = await seedOrganisation(t.db);
    const s = await seedSession(t.db, company);
    const dateId = await s.date({ places: 1 });
    await s.first.choose(dateId);
    const second = await s.another();
    await second.choose(dateId, true);
    await s.first.choose(null);
    expect(await second.news()).toEqual([PLACE]);
    expect(await listNotifications(t.db, company, { limit: 9 })).toEqual([]);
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
