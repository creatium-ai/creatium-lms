import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setOpening } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { changeSessionDate, remindOfSessions } from '../index.js';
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

const HOUR = 60 * 60 * 1000;
const SOON = 'Your session is soon';

describe('the reminder of a session', () => {
  it('goes once to who has a place, a day before', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ inHours: 23, places: 1 });
    await s.date({ inHours: 25 });
    const waiting = await s.another();
    await s.first.choose(dateId);
    await waiting.choose(dateId, true);
    expect(await remindOfSessions(t.db)).toBe(1);
    expect(await remindOfSessions(t.db)).toBe(0);
    expect(await s.first.news()).toEqual([SOON]);
    expect(await waiting.news()).toEqual([]);
  });

  it('is not sent for a date that is canceled, or a course or lesson nobody can open', async () => {
    const canceled = await seedSession(t.db, org);
    await canceled.first.choose(await canceled.date({ inHours: 20 }));
    await t.db.update(schema.sessionDates).set({ canceledAt: new Date() });
    const closed = await seedSession(t.db, org);
    await closed.first.choose(await closed.date({ inHours: 20 }));
    await t.db
      .update(schema.courses)
      .set({ published: false })
      .where(eq(schema.courses.id, closed.courseId));
    const hidden = await seedSession(t.db, org);
    await hidden.first.choose(await hidden.date({ inHours: 20 }));
    await t.db
      .update(schema.courseItems)
      .set({ hidden: true })
      .where(eq(schema.courseItems.id, hidden.itemId));
    expect(await remindOfSessions(t.db)).toBe(0);
  });

  it('waits while the lesson is closed, and goes only to who can open it', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ inHours: 20 });
    const second = await s.another();
    await s.first.choose(dateId);
    await second.choose(dateId);
    await setOpening(t.db, s.itemId, { opensAfterDays: 3 });
    expect(await remindOfSessions(t.db)).toBe(0);
    await t.db
      .update(schema.enrolments)
      .set({ createdAt: new Date(Date.now() - 96 * HOUR) })
      .where(eq(schema.enrolments.id, second.enrolmentId));
    expect(await remindOfSessions(t.db)).toBe(1);
    expect([await s.first.news(), await second.news()]).toEqual([[], [SOON]]);
  });

  it('comes again for a new time, but not when that is within a day', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ inHours: 20 });
    await s.first.choose(dateId);
    await remindOfSessions(t.db);
    const move = (inHours: number, revision: number) => {
      const startsAt = new Date(Date.now() + inHours * HOUR);
      const values = {
        startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR),
        timeZone: 'UTC',
        place: 'Room 4',
        link: null,
        places: null,
        leader: null,
      };
      const of = { organisationId: org, courseId: s.courseId, dateId };
      return changeSessionDate(t.db, unnamed(org), { ...of, revision, values });
    };
    const remindedAt = async () => {
      const [date] = await t.db
        .select()
        .from(schema.sessionDates)
        .where(eq(schema.sessionDates.id, dateId));
      return date.remindedAt;
    };
    expect(await move(70, 0)).toMatchObject({ status: 'saved' });
    expect(await remindedAt()).toBeNull();
    expect(await move(10, 1)).toMatchObject({ status: 'saved' });
    expect(await remindedAt()).not.toBeNull();
    expect(await remindOfSessions(t.db)).toBe(0);
    expect((await s.first.news()).filter((title) => title === SOON)).toHaveLength(1);
  });
});
