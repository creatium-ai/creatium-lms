import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { launchCmi5, seedCmi5Package } from '../../__tests__/cmi5-seeds.js';
import {
  expireRemovedLessons,
  hideItem,
  saveItems,
  seedInModules,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { deactivate, seedEnrolment, stored } from '../../__tests__/course-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  roundOf,
} from '../../__tests__/renewal-seeds.js';
import { commitCounting, launchScorm, seedScormPackage } from '../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { recordLtiScore } from '../../lti/scores.js';
import { readPersonData } from '../../person-data/read.js';
import { attempts, courseItems, courses, ltiResults, scormAttempts, users } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { findCmi5Session } from '../cmi5/session.js';
import { launchItem } from '../items/launch.js';
import { launchCourse } from '../launch.js';
import { lessonHistory } from '../lesson-history.js';
import { lessonReport } from '../lesson-report.js';
import { findMyCourse } from '../my-course.js';
import { listCourseLearners } from '../lists.js';
import { readMySummary } from '../my-summary.js';
import { listPersonCourses } from '../person-courses.js';
import { confirmCompletion } from '../progress.js';
import { listKeptResults } from '../scores.js';

const SUMMARY = { asOf: new Date(), months: 1, recent: 1, dueSoonDays: 7 };
const NO_CONTENT = { kind: null, contentUrl: null, completionRule: null, published: false };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});

async function finishItem(who: InModules, itemId: string) {
  const launched = await launchItem(t.db, { ...who, itemId });
  const attemptId = 'attempt' in launched ? launched.attempt.id : launched.status;
  await confirmCompletion(t.db, { ...who, attemptId });
  return attemptId;
}

describe('a course of two lessons that is taken again', () => {
  let who: InModules;
  let before: string[];

  beforeEach(async () => {
    who = await seedInModules(t.db, org, [{}, {}]);
    await giveCertificates(t.db, who);
    before = [await finishItem(who, who.items[0]), await finishItem(who, who.items[1])];
    await expiresIn(t.db, who, 20);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
  });

  const mine = async () => {
    const found = await findMyCourse(t.db, who);
    return 'course' in found ? found.course : undefined;
  };
  const scope = () => wholeOrganisation(org);
  const forAdmin = async () =>
    (await listPersonCourses(t.db, { scope: scope(), userId: who.userId, limit: 5 }))?.items[0];

  it('is in progress for the learner until both lessons are done again', async () => {
    const { completedAt } = await stored.enrolment(t.db, who.id);
    const running = {
      state: 'in_progress',
      countedAs: 'in_progress',
      renewing: true,
      completedAt,
    };
    expect(await mine()).toMatchObject({
      ...running,
      attempt: null,
      itemCounts: { total: 2, completed: 0 },
    });
    await finishItem(who, who.items[0]);
    expect(await mine()).toMatchObject({
      ...running,
      attempt: { progress: 0.5 },
      itemCounts: { total: 2, completed: 1 },
    });
    expect(await awardsOf(t.db, who)).toHaveLength(1);
    await finishItem(who, who.items[1]);
    const done = await mine();
    expect(done).toMatchObject({ state: 'completed', countedAs: 'completed', completedAt });
    expect(done).not.toHaveProperty('renewing');
    expect(await awardsOf(t.db, who)).toHaveLength(2);
  });

  it('counts as one to do in the summary, not as one with new lessons', async () => {
    const summary = await readMySummary(t.db, { ...who, ...SUMMARY });
    expect(summary.recent).toMatchObject([{ courseId: who.courseId, state: 'in_progress' }]);
    expect(summary.courses).toMatchObject({ inProgress: 1, completed: 0 });
    expect(JSON.stringify(summary)).not.toContain('"added"');
  });

  it('is completed on its first date for others, with the renewal beside it', async () => {
    const { completedAt } = await stored.enrolment(t.db, who.id);
    expect(await forAdmin()).toMatchObject({ completedAt, renewing: true });
    await finishItem(who, who.items[0]);
    await finishItem(who, who.items[1]);
    const after = await forAdmin();
    expect(after?.completedAt).toEqual(completedAt);
    expect(after).not.toHaveProperty('renewing');
  });

  it('keeps what others see of a lesson until it is done again', async () => {
    const lesson = async () =>
      (
        await lessonHistory(t.db, { scope: scope(), courseId: who.courseId, userId: who.userId })
      )?.find(({ id }: { id: string }) => id === who.items[0])?.attempt;
    const old = await stored.attempt(t.db, before[0]);
    expect(await lesson()).toMatchObject({ completedAt: old.completedAt });
    await launchItem(t.db, { ...who, itemId: who.items[0] });
    expect(await lesson()).toMatchObject({ completedAt: old.completedAt });
    const again = await stored.attempt(t.db, await finishItem(who, who.items[0]));
    expect(await lesson()).toMatchObject({ completedAt: again.completedAt });
    const report = await lessonReport(t.db, { scope: scope(), courseId: who.courseId });
    expect(report).toMatchObject([
      { started: 1, finished: 1 },
      { started: 1, finished: 1 },
    ]);
  });

  it('says that a page still open from before is not the current one', async () => {
    const attemptId = before[0];
    expect(await confirmCompletion(t.db, { ...who, attemptId })).toEqual({ status: 'superseded' });
    const row = await stored.attempt(t.db, attemptId);
    await t.db.update(attempts).set({ progress: 0 }).where(eq(attempts.id, attemptId));
    expect(await stored.attempt(t.db, attemptId)).toEqual(row);
  });

  it('ends, with the new certificate, when its last lesson becomes optional', async () => {
    await finishItem(who, who.items[0]);
    await saveItems(t.db, who, (tx) =>
      tx.update(courseItems).set({ optional: true }).where(eq(courseItems.id, who.items[1])),
    );
    expect(await mine()).toMatchObject({ state: 'completed' });
    expect(await awardsOf(t.db, who)).toHaveLength(2);
  });

  it('keeps a removed lesson that only the earlier round knows', async () => {
    await hideItem(t.db, who.items[0]);
    await expireRemovedLessons(t.db, who.courseId);
    expect(await stored.attempt(t.db, before[0])).toMatchObject({ pastItemId: who.items[0] });
  });

  it('is all in the file of the person, with the numbers it had', async () => {
    const files: Record<string, unknown[]> = {};
    await readPersonData(t.db, who, (table, rows) => {
      files[table.as] = [...(files[table.as] ?? []), ...rows];
      return Promise.resolve();
    });
    expect(JSON.stringify(files)).toContain(before[0]);
    expect(files.certificate_renewals).toHaveLength(1);
    const numbers = files.attempts.map((row) => (row as { number: number }).number);
    expect(numbers.sort()).toEqual([1, 2, 3]);
  });
});

it('adds up the time of every round, for admins and for the person', async () => {
  const who = await seedEnrolment(t.db, org);
  await giveCertificates(t.db, who);
  const open = async () => {
    const launched = await launchCourse(t.db, who);
    return 'attempt' in launched ? launched.attempt.id : launched.status;
  };
  const spend = async (attemptId: string, timeSpentSeconds: number) => {
    await t.db.update(attempts).set({ timeSpentSeconds }).where(eq(attempts.id, attemptId));
    expect(await confirmCompletion(t.db, { ...who, attemptId })).toMatchObject({ status: 'ok' });
  };
  const scope = wholeOrganisation(org);
  const seen = async () => [
    (await listCourseLearners(t.db, { scope, courseId: who.courseId, limit: 5 }))?.items[0].attempt
      ?.timeSpentSeconds,
    (await listPersonCourses(t.db, { scope, userId: who.userId, limit: 5 }))?.items[0].attempt
      ?.timeSpentSeconds,
    (await readMySummary(t.db, { ...who, ...SUMMARY })).timeSpentSeconds,
  ];
  await spend(await open(), 5400);
  expect(await seen()).toEqual([5400, 5400, 5400]);
  await expiresIn(t.db, who, 5);
  await renew(t.db, who);
  expect(await seen()).toEqual([5400, 5400, 5400]);
  const again = await open();
  expect(await seen()).toEqual([5400, 5400, 5400]);
  await spend(again, 600);
  expect(await seen()).toEqual([6000, 6000, 6000]);
  await expiresIn(t.db, who, 5);
  await renew(t.db, who);
  await spend(await open(), 30);
  expect(await seen()).toEqual([6030, 6030, 6030]);
});

describe('scores of an earlier round', () => {
  it('stand in a package until it is played again, and are not written over', async () => {
    const who = await seedEnrolment(t.db, org, NO_CONTENT);
    await seedScormPackage(t.db, org, who.courseId);
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, who.courseId));
    await giveCertificates(t.db, who);
    const first = await launchScorm(t.db, who);
    await commitCounting(t.db, first.tokenHash, {}, { completed: true, scoreRaw: 80 });
    await expiresIn(t.db, who, 5);
    const old = await t.db.select().from(scormAttempts);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    const late = await commitCounting(t.db, first.tokenHash, { page: 1 }, { scoreRaw: 10 });
    expect(late.status).not.toBe('ran');
    await t.db.update(scormAttempts).set({ scoreRaw: 1 });
    expect(await t.db.select().from(scormAttempts)).toEqual(old);
    const second = await launchScorm(t.db, who);
    expect(second.attemptId).not.toBe(first.attemptId);
    const kept = await listKeptResults(t.db, org, [who.id]);
    expect(kept.map(({ scorm }) => scorm?.scoreRaw ?? null)).toEqual([null, 80]);
  });

  it('end the launch of a cmi5 lesson that is still open', async () => {
    const who = await seedEnrolment(t.db, org, NO_CONTENT);
    await seedCmi5Package(t.db, org, who.courseId);
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, who.courseId));
    await giveCertificates(t.db, who);
    const { grantId, attemptId } = await launchCmi5(t.db, who);
    await t.db.update(attempts).set({ completedAt: new Date() }).where(eq(attempts.id, attemptId));
    await t.db.execute(sql`update enrolments set completed_at = now() where id = ${who.id}`);
    await expiresIn(t.db, who, 5);
    expect(await findCmi5Session(t.db, grantId)).toBeDefined();
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    expect(await findCmi5Session(t.db, grantId)).toBeUndefined();
    expect(await launchCourse(t.db, who)).toMatchObject({ status: 'launched' });
  });

  it('of an outside tool are copied, and a late one changes nothing', async () => {
    const { enrolmentId, ...learner } = await seedLtiLearner(t.db, org);
    const who = { ...learner, id: enrolmentId };
    await giveCertificates(t.db, who);
    const first = await startedLaunch(t.db, { ...learner, enrolmentId });
    const scope = { toolId: learner.toolId, organisationId: org };
    const send = (scoreGiven: number, at: Date) =>
      recordLtiScore(t.db, scope, {
        lineItemId: first.lineItemId,
        subject: first.subject,
        scoreGiven,
        scoreMaximum: 10,
        comment: null,
        timestamp: at.toISOString(),
        activityProgress: 'Completed',
        gradingProgress: 'FullyGraded',
        completed: true,
      });
    const ago = (seconds: number) => new Date(Date.now() - seconds * 1000);
    expect(await send(8, ago(60))).toBe('recorded');
    await expiresIn(t.db, who, 5);
    await renew(t.db, who);
    const said = async () =>
      (await listKeptResults(t.db, org, [enrolmentId])).map(({ lti }) => lti?.scoreGiven ?? null);
    // Nothing was opened again, so any score is of the time before.
    expect(await send(1, ago(0))).toBe('stale');
    await startedLaunch(t.db, { ...learner, enrolmentId });
    expect(await send(2, ago(30))).toBe('stale');
    await deactivate(t.db, who.userId);
    expect(await send(3, ago(20))).toBe('not_enrolled');
    await t.db
      .update(users)
      .set({ status: 'active', deactivatedAt: null })
      .where(eq(users.id, who.userId));
    expect(await said()).toEqual([8]);
    expect((await roundOf(t.db, who))[0].completedAt).toBeNull();
    expect(await send(9, ago(-5))).toBe('recorded');
    expect(await said()).toEqual([9, 8]);
    expect(await awardsOf(t.db, who)).toHaveLength(2);
    expect(await t.db.select().from(ltiResults)).toHaveLength(1);
  });
});
