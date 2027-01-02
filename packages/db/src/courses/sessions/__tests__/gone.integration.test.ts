import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unnamed } from '../../../__tests__/course-seeds.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
} from '../../../__tests__/renewal-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { saveCourseModules } from '../../modules/index.js';
import { courseSessions, listSessionPeople, settleSessions } from '../index.js';
import { seedSession, type SeededSession } from './world.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const CANCELED = 'Your session is canceled';
const AGAIN = 'Choose your session again';
const isOn = (attemptId: string) => [{ attemptId, state: 'going' }];

/** The one who is present on a date that has begun. */
async function present(s: SeededSession, who = s.first) {
  const dateId = await s.date();
  await who.choose(dateId);
  await s.begin(dateId);
  const { id: signUpId } = await s.signUpOf(who.attemptId, dateId);
  const mark = (said: 'present' | 'absent') => s.mark(dateId, { signUpId, mark: said });
  await mark('present');
  return mark;
}

/** The first learner has a certificate that ends soon. */
async function certified() {
  const s = await seedSession(t.db, org);
  await giveCertificates(t.db, s);
  const mark = await present(s);
  await expiresIn(t.db, s, 10);
  return { s, mark };
}

const standing = async (s: SeededSession) =>
  (await awardsOf(t.db, s)).map(({ withdrawnAt }) => (withdrawnAt ? 'withdrawn' : 'valid'));

describe('a corrected mark and a renewal', () => {
  it('runs the renewal again, so being there later gives the new certificate', async () => {
    const { s } = await certified();
    await renew(t.db, s);
    const mark = await present(s, await s.again());
    expect(await standing(s)).toEqual(['valid', 'valid']);
    await mark('absent');
    expect(await standing(s)).toEqual(['valid', 'withdrawn']);
    expect(await renewalsOf(t.db, s)).toMatchObject([{ finishedAt: null }]);
    await mark('present');
    expect(await standing(s)).toEqual(['valid', 'withdrawn', 'valid']);
    expect(await renewalsOf(t.db, s)).toMatchObject([{ finishedAt: expect.any(Date) }]);
  });

  it('of the round before takes nothing from the new one', async () => {
    const { s, mark } = await certified();
    await renew(t.db, s);
    await present(s, await s.again());
    await mark('absent');
    await mark('present');
    await mark('absent');
    expect(await standing(s)).toEqual(['valid', 'valid']);
    expect(await renewalsOf(t.db, s)).toMatchObject([{ finishedAt: expect.any(Date) }]);
    const [enrolment] = await t.db
      .select()
      .from(schema.enrolments)
      .where(eq(schema.enrolments.id, s.id));
    expect(enrolment.completedAt).toEqual(expect.any(Date));
  });
});

describe('a mark on a date from before a renewal', () => {
  it('is kept and said to be of the round before, and completes nothing now', async () => {
    const { s, mark } = await certified();
    const { attempts, sessionSignUps } = schema;
    const [{ dateId }] = await t.db
      .select()
      .from(sessionSignUps)
      .where(eq(sessionSignUps.attemptId, s.first.attemptId));
    const people = async () => {
      const { scope, courseId } = s;
      const { items } = await listSessionPeople(t.db, { scope, courseId, dateId, limit: 5 });
      return items.map(({ past, signUp }) => [past, signUp.mark]);
    };
    expect(await people()).toEqual([[false, 'present']]);
    await renew(t.db, s);
    const { attemptId } = await s.again();
    await mark('absent');
    await mark('present');
    expect(await people()).toEqual([[true, 'present']]);
    const [now] = await t.db.select().from(attempts).where(eq(attempts.id, attemptId));
    expect(now.completedAt).toBeNull();
  });
});

describe('a renewal that begins', () => {
  /** They signed up for another date before they were marked present. */
  async function signedUp() {
    const s = await seedSession(t.db, org);
    await giveCertificates(t.db, s);
    const [was, dateId] = [await s.date(), await s.date({ places: 1 })];
    await s.first.choose(was);
    await s.begin(was);
    await s.first.choose(dateId);
    const { id: signUpId } = await s.signUpOf(s.first.attemptId, was);
    await s.mark(was, { signUpId, mark: 'present' });
    await expiresIn(t.db, s, 10);
    const second = await s.another();
    await second.choose(dateId, true);
    return { s, was, dateId, second };
  }

  it('passes on the place of the round before, and tells its learner', async () => {
    const { s, was, dateId, second } = await signedUp();
    expect(await renew(t.db, s)).toMatchObject({ status: 'started' });
    expect(await s.line(dateId)).toEqual(isOn(second.attemptId));
    expect(await s.first.news()).toEqual([AGAIN]);
    expect(await s.line(was)).toEqual(isOn(s.first.attemptId));
    expect(await (await s.again()).choose(dateId)).toEqual({ status: 'full' });
  });

  it('leaves no place behind when an older version began it', async () => {
    const { s, dateId, second } = await signedUp();
    const { attempts } = schema;
    await t.db
      .update(attempts)
      .set({ pastItemId: sql`item_id`, itemId: null, number: sql`-number` })
      .where(and(eq(attempts.enrolmentId, s.id)));
    expect(await settleSessions(t.db)).toBe(1);
    expect(await s.line(dateId)).toEqual(isOn(second.attemptId));
  });
});

describe('a lesson that is taken out of the course', () => {
  /** Saves the modules with everything but the classroom session. */
  async function takeOut(s: SeededSession) {
    const [course] = await t.db
      .select()
      .from(schema.courses)
      .where(eq(schema.courses.id, s.courseId));
    const modules = await t.db
      .select()
      .from(schema.courseModules)
      .where(eq(schema.courseModules.courseId, s.courseId));
    return saveCourseModules(t.db, unnamed(org), {
      courseId: s.courseId,
      revision: course.modulesRevision,
      modules: modules.map(({ id, title }) => ({
        id,
        title,
        items: s.items
          .slice(1)
          .map((item) => ({ id: item, title: 'Read this', description: null })),
      })),
    });
  }

  it('cancels its dates to come, and tells everyone with a place or waiting', async () => {
    const s = await seedSession(t.db, org, ['Read this']);
    const [dateId, past] = [await s.date({ places: 1 }), await s.date({ inHours: -5 })];
    const [second, third] = [await s.another(), await s.another()];
    await s.first.choose(dateId);
    await second.choose(dateId, true);
    expect(await courseSessions(t.db, s)).toMatchObject([{ signedUp: 2 }]);
    expect(await takeOut(s)).toMatchObject({ status: 'saved', counts: { itemsRemoved: 1 } });
    expect([await s.first.news(), await second.news(), await third.news()]).toEqual([
      [CANCELED],
      [CANCELED],
      [],
    ]);
    const canceled = async (id: string) =>
      (await t.db.select().from(schema.sessionDates).where(eq(schema.sessionDates.id, id)))[0]
        .canceledAt;
    expect([await canceled(dateId), await canceled(past)]).toEqual([expect.any(Date), null]);
  });

  it('is the only way a date loses its lesson: a course with learners is not deleted', async () => {
    const s = await seedSession(t.db, org);
    await s.first.choose(await s.date());
    expect(await deleteCourse(t.db, unnamed(org), s.courseId)).toBe('has_enrolments');
  });
});
