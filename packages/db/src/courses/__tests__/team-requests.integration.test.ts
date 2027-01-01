import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { joinListedCourse } from '../catalog-join.js';
import { coursesToTellOf, tellOfRequests } from '../join-notices.js';
import { readCourseRequests } from '../join-requests.js';
import { coursesToTellManagersOf, tellManagersOfRequests } from '../manager-notices.js';
import { letManagersAnswer, managersAnswerRequests } from '../request-setting.js';
import { answerTeamRequest, readTeamRequests } from '../team-requests.js';
import {
  holders,
  inboxOf,
  learner as anybody,
  type OfferedCourse,
  offeredCourse,
  requestsOf,
} from './join-seeds.js';

const { auditEvents, organisations, users, workDetails } = schema;
const MAY = policy('people');
type Someone = { id: string; organisationId: string; requestId: string };

let t: OpenTestDb;
let org: string;
let course: OfferedCourse;
let boss: Someone;
let asker: Someone;

const learner = async (db: typeof t.db, organisationId: string): Promise<Someone> => {
  const { id } = await anybody(db, organisationId);
  return { id, organisationId, requestId: `asked-by-${id}` };
};
const turn = (on: boolean) => letManagersAnswer(t.db, course.admin, MAY, on);
const reportsTo = async (userId: string, directManagerId: string | null) => {
  await t.db
    .insert(workDetails)
    .values({ organisationId: org, userId, directManagerId })
    .onConflictDoUpdate({ target: workDetails.userId, set: { directManagerId } });
};
const ask = (who: Someone) => joinListedCourse(t.db, who, course.courseId);
const requestOf = async ({ id }: Someone) =>
  (await requestsOf(t.db, course)).find(({ userId }) => userId === id)?.id as string;
const answer = async (who: Someone, approve = true, reason?: string) =>
  answerTeamRequest(t.db, who, { requestId: await requestOf(asker), approve, reason });
const listed = async (who: Someone) =>
  (await readTeamRequests(t.db, who)).requests.map(({ id }) => id);
const deactivate = ({ id }: Someone) =>
  t.db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, id));
const titles = async ({ id }: { id: string }) =>
  (await inboxOf(t.db, id)).map(({ title }) => title);
/** What the job of every minute does for this course. */
async function look() {
  if ((await coursesToTellManagersOf(t.db)).length > 0) {
    await tellManagersOfRequests(t.db, course);
  }
  if ((await coursesToTellOf(t.db)).length > 0) {
    await tellOfRequests(t.db, course, ['admin']);
  }
}

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  // Requests of the test before are in another company, which the job would find too.
  await t.db.delete(schema.courseRequests);
  org = await seedOrganisation(t.db);
  course = await offeredCourse(t.db, org, { askFirst: true });
  [boss, asker] = [await learner(t.db, org), await learner(t.db, org)];
  await reportsTo(asker.id, boss.id);
});

describe('the setting', () => {
  it('is off until an admin turns it on, and keeps a record of a change only', async () => {
    expect(await managersAnswerRequests(t.db, org)).toBe(false);
    expect([await turn(true), await turn(true)]).toEqual(['saved', 'saved']);
    expect(await managersAnswerRequests(t.db, org)).toBe(true);
    expect(await turn(false)).toBe('saved');
    const action = 'organisation.course_requests_changed';
    const rows = await t.db
      .select({ details: auditEvents.details })
      .from(auditEvents)
      .where(and(eq(auditEvents.organisationId, org), eq(auditEvents.action, action)));
    // Two changes in one test can have the same time, so the order says nothing.
    expect(rows).toHaveLength(2);
    expect(rows.map(({ details }) => details)).toEqual(
      expect.arrayContaining([{ managersAnswer: 'on' }, { managersAnswer: 'off' }]),
    );
  });

  it('is for admins, and of one company', async () => {
    const author = await seedActor(t.db, org, 'author');
    expect(await letManagersAnswer(t.db, author, MAY, true)).toBe('not_allowed');
    const elsewhere = await seedOrganisation(t.db);
    await turn(true);
    expect(await managersAnswerRequests(t.db, elsewhere)).toBe(false);
  });

  it('leaves everything as it was while it is off', async () => {
    await ask(asker);
    expect(await listed(boss)).toEqual([]);
    expect(await answer(boss)).toBe('gone');
    await look();
    expect(await titles(boss)).toEqual([]);
    expect(await titles(course.admin)).toEqual(['People asked for a course']);
    expect((await readCourseRequests(t.db, course))?.requests.people[0].manager).toBeNull();
  });
});

describe('a request of somebody with a direct manager', () => {
  beforeEach(async () => {
    await turn(true);
    await ask(asker);
  });

  it('is approved once by that manager, who needs no role for it', async () => {
    expect(await readTeamRequests(t.db, boss)).toMatchObject({
      total: 1,
      requests: [{ course: 'Customer conversations' }],
    });
    const requestId = await requestOf(asker);
    const yes = () => answerTeamRequest(t.db, boss, { requestId, approve: true });
    expect([await yes(), await yes()]).toEqual(['enrolled', 'gone']);
    expect(await holders(t.db, course)).toEqual([asker.id]);
    expect(await titles(asker)).toEqual(['You are enrolled']);
    const [record] = await t.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.targetId, asker.id), eq(auditEvents.action, 'enrolment.added')));
    expect(record.actorId).toBe(boss.id);
  });

  it('is declined with a reason', async () => {
    expect(await answer(boss, false, 'Next month.')).toBe('declined');
    expect(await holders(t.db, course)).toEqual([]);
    expect((await inboxOf(t.db, asker.id))[0].message).toContain('Next month.');
  });

  it('is nothing to other managers, to the asker, or to the manager of the manager', async () => {
    const [above, other, report] = [
      await learner(t.db, org),
      await learner(t.db, org),
      await learner(t.db, org),
    ];
    await reportsTo(boss.id, above.id);
    await reportsTo(report.id, other.id);
    for (const who of [above, other, asker]) {
      expect(await listed(who)).toEqual([]);
      expect(await answer(who)).toBe('gone');
    }
    expect(await requestsOf(t.db, course)).toHaveLength(1);
  });

  it('goes on the waitlist when the course is full, which admins answer from then on', async () => {
    await t.db
      .update(schema.courseCatalogSettings)
      .set({ places: 1 })
      .where(eq(schema.courseCatalogSettings.courseId, course.courseId));
    const key = { organisationId: org, courseId: course.courseId, userId: boss.id };
    await t.db.insert(schema.enrolments).values(key);
    expect(await answer(boss)).toBe('waitlisted');
    expect(await listed(boss)).toEqual([]);
    expect(await answer(boss, false)).toBe('gone');
  });

  it('follows the manager of now', async () => {
    await look();
    const next = await learner(t.db, org);
    await reportsTo(asker.id, next.id);
    expect(await answer(boss)).toBe('gone');
    expect(await listed(next)).toEqual([await requestOf(asker)]);
    await look();
    await look();
    expect(await titles(boss)).toEqual(['Your team asked for a course']);
    expect(await titles(next)).toEqual(['Your team asked for a course']);
    expect(await titles(course.admin)).toEqual([]);
    expect(await answer(next)).toBe('enrolled');
  });

  it('goes to the admins when the manager leaves', async () => {
    await look();
    expect(await titles(course.admin)).toEqual([]);
    await deactivate(boss);
    expect(await answer(boss)).toBe('not_allowed');
    await look();
    await look();
    expect(await titles(course.admin)).toEqual(['People asked for a course']);
    const seen = await readCourseRequests(t.db, course);
    expect(seen?.requests.people[0]).toMatchObject({ userId: asker.id, manager: null });
  });

  it('names the manager in the list of the admins, who can still answer', async () => {
    await t.db.update(users).set({ displayName: 'Nia Cole' }).where(eq(users.id, boss.id));
    const seen = await readCourseRequests(t.db, course);
    expect(seen?.requests.people[0]).toMatchObject({ userId: asker.id, manager: 'Nia Cole' });
  });

  it('is nobody else to answer in a closed company', async () => {
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await listed(boss)).toEqual([]);
    expect(await answer(boss)).toBe('gone');
    expect(await coursesToTellManagersOf(t.db)).toEqual([]);
  });
});

describe('who is told', () => {
  beforeEach(() => turn(true));

  it('is the manager once for all new requests, and the admins for the others', async () => {
    const [second, alone] = [await learner(t.db, org), await learner(t.db, org)];
    await reportsTo(second.id, boss.id);
    for (const who of [asker, second]) {
      await ask(who);
    }
    await look();
    await look();
    expect(await titles(boss)).toHaveLength(1);
    expect(await titles(course.admin)).toEqual([]);
    await ask(alone);
    await look();
    expect(await titles(boss)).toHaveLength(1);
    expect(await titles(course.admin)).toEqual(['People asked for a course']);
  });

  it('is never somebody who was only invited', async () => {
    await t.db
      .update(users)
      .set({ status: 'invited' })
      .where(inArray(users.id, [boss.id]));
    await ask(asker);
    await look();
    expect(await titles(boss)).toEqual([]);
    expect(await titles(course.admin)).toEqual(['People asked for a course']);
  });
});
