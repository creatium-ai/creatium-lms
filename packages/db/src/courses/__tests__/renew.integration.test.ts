import { and, eq, gt } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ENDED, setEnd } from '../../__tests__/access-end.js';
import {
  deactivate,
  seedEnrolment,
  stored,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import {
  awardsOf,
  dayIn,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
  roundOf,
} from '../../__tests__/renewal-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import {
  attempts,
  auditEvents,
  courseCertificateSettings,
  courses,
  enrolments,
  users,
} from '../../schema.js';
import { ownCompletedCertificate } from '../certificate-download.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

let t: OpenTestDb;
let who: SeededEnrolment;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  who = await seedEnrolment(t.db, await seedOrganisation(t.db));
});

async function take(learner = who) {
  const launched = await launchCourse(t.db, learner);
  const attemptId = 'attempt' in launched ? launched.attempt.id : launched.status;
  expect(await confirmCompletion(t.db, { ...learner, attemptId })).toMatchObject({ status: 'ok' });
  return attemptId;
}

/** Somebody with a certificate that expires in this many days. */
async function certified(days: number | null) {
  await giveCertificates(t.db, who);
  const attemptId = await take();
  await expiresIn(t.db, who, days);
  return attemptId;
}

const inAYear = (day: string) => {
  const [year, ...rest] = day.split('-');
  return [Number(year) + 1, ...rest].join('-').replace('02-29', '02-28');
};
const change = (values: Partial<typeof enrolments.$inferInsert>) =>
  t.db.update(enrolments).set(values).where(eq(enrolments.id, who.id));
const refused = async (status: string) => {
  const before = await stored.attemptsOf(t.db, who.id);
  expect(await renew(t.db, who)).toEqual({ status });
  expect(await stored.attemptsOf(t.db, who.id)).toEqual(before);
};

describe('when a certificate can be renewed', () => {
  it.each([60, 1, 0, -1, -900])('can with %i days left', async (days) => {
    await certified(days);
    const [award] = await awardsOf(t.db, who);
    expect(await renew(t.db, who)).toEqual({
      status: 'started',
      startedAt: expect.any(Date),
      certificateId: award.id,
      expiresOn: dayIn(days),
    });
  });

  it('cannot more than 60 days before', async () => {
    await certified(61);
    await refused('too_early');
  });

  it('cannot when it never expires', async () => {
    await certified(null);
    await refused('no_expiry');
  });

  it('cannot without a certificate, also after one was withdrawn', async () => {
    await take();
    await giveCertificates(t.db, who);
    await refused('no_certificate');
  });

  it('cannot while the newest one waits for a name, though the one before expires', async () => {
    await certified(5);
    await renew(t.db, who);
    await t.db.update(users).set({ displayName: null }).where(eq(users.id, who.userId));
    await take();
    expect((await awardsOf(t.db, who))[1].issuedAt).toBeNull();
    await refused('no_certificate');
  });

  it('cannot when the course gives none any more', async () => {
    await certified(10);
    await t.db
      .update(courseCertificateSettings)
      .set({ enabled: false })
      .where(eq(courseCertificateSettings.courseId, who.courseId));
    await refused('certificates_off');
  });

  it('cannot begin again before the course is finished, and can when it is', async () => {
    await certified(10);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    await refused('running');
    await take();
    await refused('too_early');
    await expiresIn(t.db, who, 3);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    expect(await renewalsOf(t.db, who)).toHaveLength(2);
  });

  it('cannot after the access ended, or in a course that is not published', async () => {
    await certified(10);
    await setEnd(t.db, who, ENDED);
    await refused('access_ended');
    await setEnd(t.db, who, null);
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, who.courseId));
    await refused('not_published');
  });

  it('cannot for somebody who was removed or deactivated', async () => {
    await certified(10);
    await change({ removedAt: new Date() });
    await refused('not_enrolled');
    await change({ removedAt: null });
    await deactivate(t.db, who.userId);
    await refused('not_enrolled');
  });

  it('is only of the own enrolment, in the own company', async () => {
    await certified(10);
    const other = await seedEnrolment(t.db, await seedOrganisation(t.db));
    const theirs = { ...who, organisationId: other.organisationId };
    expect(await renew(t.db, theirs)).toEqual({ status: 'not_found' });
    expect(await renew(t.db, { ...theirs, userId: other.userId })).toEqual({ status: 'not_found' });
    expect(await renew(t.db, { ...who, userId: other.userId })).toEqual({ status: 'not_enrolled' });
    expect(await renewalsOf(t.db, who)).toEqual([]);
  });
});

describe('the new certificate', () => {
  it('runs from the old expiry day when the course is finished before it', async () => {
    await certified(30);
    const [old] = await awardsOf(t.db, who);
    await renew(t.db, who);
    expect(await awardsOf(t.db, who)).toEqual([old]);
    await take();
    const [first, second, ...more] = await awardsOf(t.db, who);
    expect(more).toEqual([]);
    expect(first).toEqual(old);
    expect(second).toMatchObject({
      completedOn: dayIn(0),
      expiresOn: inAYear(dayIn(30)),
      recipient: 'Amelia Rose',
      withdrawnAt: null,
    });
  });

  it('has the own day of the learner, at the end of a month too', async () => {
    await certified(10);
    await t.db.update(users).set({ timeZone: 'Asia/Kolkata' }).where(eq(users.id, who.userId));
    await renew(t.db, who);
    await launchCourse(t.db, who);
    // 01:00 on 1 March in India.
    await t.db
      .update(attempts)
      .set({ completedAt: new Date('2031-02-28T19:30:00Z'), progress: 1 })
      .where(and(eq(attempts.enrolmentId, who.id), gt(attempts.number, 0)));
    expect((await awardsOf(t.db, who))[1]).toMatchObject({
      completedOn: '2031-03-01',
      expiresOn: '2032-03-01',
    });
  });

  it.each([0, -200])('runs from the day of finishing with %i days left', async (days) => {
    await certified(days);
    await renew(t.db, who);
    await take();
    expect((await awardsOf(t.db, who))[1].expiresOn).toBe(inAYear(dayIn(0)));
  });

  it('is the one the course gives then, and both can be downloaded', async () => {
    await certified(5);
    const learner = { userId: who.userId, organisationId: who.organisationId };
    const own = () => ownCompletedCertificate(t.db, who);
    const byId = (certificateId: string) =>
      ownCompletedCertificate(t.db, { ...learner, certificateId });
    const before = await own();
    await renew(t.db, who);
    expect(await own()).toEqual(before);
    await take();
    const [old, renewed] = await awardsOf(t.db, who);
    expect(await own()).toMatchObject({ certificateId: renewed.id });
    expect(await byId(old.id)).toMatchObject({ certificateId: old.id });
    expect(await byId(renewed.id)).toMatchObject({ certificateId: renewed.id });
  });

  it('is released when it waited for a name that came while the person was off the course', async () => {
    await certified(5);
    const name = (displayName: string | null) =>
      t.db.update(users).set({ displayName }).where(eq(users.id, who.userId));
    await renew(t.db, who);
    await name(null);
    await take();
    await change({ removedAt: new Date() });
    await name('Amelia Rose');
    await change({ removedAt: null });
    const [, renewed] = await awardsOf(t.db, who);
    expect(renewed.issuedAt).toBeNull();
    expect(await ownCompletedCertificate(t.db, who)).toMatchObject({ certificateId: renewed.id });
  });

  it('is not given when certificates were switched off meanwhile, and the renewal ends', async () => {
    await certified(5);
    await renew(t.db, who);
    await t.db
      .update(courseCertificateSettings)
      .set({ enabled: false })
      .where(eq(courseCertificateSettings.courseId, who.courseId));
    await take();
    expect(await awardsOf(t.db, who)).toHaveLength(1);
    expect((await renewalsOf(t.db, who))[0].finishedAt).toBeInstanceOf(Date);
  });
});

describe('what was there before', () => {
  it('stays as it was, but for its place', async () => {
    const attemptId = await certified(5);
    const { number, ...old } = await stored.attempt(t.db, attemptId);
    const { completedAt } = await stored.enrolment(t.db, who.id);
    expect(number).toBe(1);
    await renew(t.db, who);
    expect(await roundOf(t.db, who)).toEqual([]);
    const again = await take();
    expect(again).not.toBe(attemptId);
    const now = await stored.attempt(t.db, attemptId);
    expect(now).toEqual({ ...old, number: expect.any(Number) });
    expect(now.number).toBeLessThan(0);
    // The first completion stays that of the course.
    expect((await stored.enrolment(t.db, who.id)).completedAt).toEqual(completedAt);
  });

  it('is written down with who began it', async () => {
    await certified(5);
    await renew(t.db, who);
    const events = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, who.organisationId));
    expect(events).toMatchObject([
      {
        action: 'enrolment.renewed',
        actorId: who.userId,
        targetId: who.userId,
        details: { courseId: who.courseId },
      },
    ]);
  });
});
