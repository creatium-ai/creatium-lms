import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseProgress,
  MyCourse,
  PersonCourseList,
  type ReportedScore,
} from '@open-lms/contracts';
import { recordLtiScore, schema } from '@open-lms/db';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  seedCourse,
  seedInModules,
  seedLtiLearner,
  startedLaunch,
  stored,
  VIDEO_CONTENT,
} from '@open-lms/db/testing';
import { type Actor } from '../../__tests__/world.js';
import { ageSession, COMPLETED, PASSED, seat, start } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  openPlayerWorld,
  packageZip,
  play,
  playable,
  type PlayerWorld,
  sessionOf,
} from '../../scorm/__tests__/player-world.js';
import { manifest2004 } from '../../scorm/package/__tests__/packages.js';

let w: PlayerWorld;
let manager: Actor;

beforeAll(async () => {
  w = await openPlayerWorld();
  manager = await w.actor(['manager']);
});

afterAll(() => w.close());

/** What both routes say of a person who has one course. They have to agree. */
async function reportsOf(courseId: string, userId: string) {
  const course = await manager.call('get', `/progress/courses/${courseId}/learners`);
  const person = await manager.call('get', `/progress/people/${userId}/courses`);
  const [row] = CourseProgress.parse(course.body).items;
  const items = PersonCourseList.parse(person.body).items;
  expect(items.map((item) => item.scores)).toEqual([row.scores]);
  return { row, person: items[0] };
}

async function scoresOf(courseId: string, userId: string): Promise<ReportedScore[]> {
  return (await reportsOf(courseId, userId)).row.scores;
}

const NONE = { item: null, scaled: null, raw: null, verdict: null };

type Values = Record<string, string>;

describe('the score of a SCORM course', () => {
  const open = async (at: Awaited<ReturnType<typeof playable>>) => {
    const played = await play(at);
    await sessionOf(w, played);
    return (from: number, values: Values, end?: string) => commit(w, played, from, values, end);
  };

  it('counts while the learner is in it, and is final with the verdict', async () => {
    const at = await playable(w);
    const say = await open(at);
    const now = () => scoresOf(at.courseId, at.learner.id);
    expect(await now()).toEqual([]);
    await say(0, { 'cmi.core.lesson_status': 'incomplete', 'cmi.core.score.raw': '25' });
    expect(await now()).toEqual([{ ...NONE, scaled: 0.25, raw: 25, final: false }]);
    await say(2, { 'cmi.core.score.raw': '80', 'cmi.core.lesson_status': 'passed' }, 'finish');
    expect(await now()).toEqual([
      { ...NONE, scaled: 0.8, raw: 80, verdict: 'passed', final: true },
    ]);
  });

  it('reports the last pass even when that round gave no new certificate', async () => {
    const at = await playable(w);
    const { courseId, learner } = at;
    const [enrolment] = await stored.enrolmentsOf(w.db, learner.id);
    await giveCertificates(w.db, enrolment);
    const pass = async (score: string) => {
      const say = await open(at);
      await say(0, { 'cmi.core.lesson_status': 'passed', 'cmi.core.score.raw': score }, 'finish');
    };
    const renew = () => learner.call('post', `/me/courses/${courseId}/certificate/renewal`);
    const policy = (enabled: boolean) => (enabled ? { enabled, validForMonths: 12 } : { enabled });
    const setCertificates = async (enabled: boolean) => {
      const changed = await w.author.call('put', `/courses/${courseId}/certificate-settings`, {
        settings: policy(enabled),
        was: policy(!enabled),
      });
      expect(changed.status).toBe(200);
    };
    await pass('90');
    await expiresIn(w.db, enrolment, 10);
    const [original] = await awardsOf(w.db, enrolment);
    const { completedAt } = (await reportsOf(courseId, learner.id)).row;
    expect((await renew()).status).toBe(200);
    await setCertificates(false);
    await pass('95');
    const refused = await renew();
    expect(refused.status).toBe(409);
    expect(refused.body.error.details).toMatchObject([{ path: 'renewal.certificates_off' }]);
    await setCertificates(true);
    expect(await awardsOf(w.db, enrolment)).toEqual([original]);

    expect((await renew()).status).toBe(200);
    const { row } = await reportsOf(courseId, learner.id);
    expect(row).toMatchObject({ completedAt, renewing: true, scores: [{ raw: 95, final: true }] });
    await pass('99');
    expect(await scoresOf(courseId, learner.id)).toMatchObject([{ raw: 99, final: true }]);
    expect(await awardsOf(w.db, enrolment)).toEqual([
      original,
      expect.objectContaining({ withdrawnAt: null }),
    ]);
  });

  it('is only points when the content does not say out of how many', async () => {
    const at = await playable(w, packageZip([], manifest2004()));
    const say = await open(at);
    await say(0, { 'cmi.score.raw': '3', 'cmi.progress_measure': '1' }, 'finish');
    expect(await scoresOf(at.courseId, at.learner.id)).toEqual([{ ...NONE, raw: 3, final: true }]);
  });

  it('is a verdict alone when that is all the content says', async () => {
    const at = await playable(w);
    const say = await open(at);
    await say(0, { 'cmi.core.lesson_status': 'failed' }, 'finish');
    expect(await scoresOf(at.courseId, at.learner.id)).toEqual([
      { ...NONE, verdict: 'failed', final: true },
    ]);
  });

  it('does not take the verdict of the round before', async () => {
    const at = await playable(w, packageZip([], manifest2004()));
    const first = await open(at);
    const passed = { 'cmi.score.scaled': '0.9', 'cmi.success_status': 'passed' };
    await first(0, passed, 'finish');
    const second = await open(at);
    await second(0, { 'cmi.score.scaled': '-0.2' });
    expect(await scoresOf(at.courseId, at.learner.id)).toEqual([
      { ...NONE, scaled: -0.2, final: false },
    ]);
  });
});

describe('the score of a cmi5 course', () => {
  it('keeps the latest verdict and counts both sessions once when the learner retries', async () => {
    const at = await seat(w, { attributes: 'moveOn="CompletedAndPassed"' });
    const now = () => scoresOf(at.courseId, at.learner.id);
    const au = await start(w, at);
    await au.post(au.says('initialized'), au.says('completed', COMPLETED));
    expect(await now()).toEqual([]);
    const failed = { success: false, duration: 'PT1M', score: { scaled: 0.4 } };
    expect((await au.post(au.says('failed', failed))).status).toBe(200);
    expect(await now()).toEqual([{ ...NONE, scaled: 0.4, verdict: 'failed', final: true }]);

    // Relaunch credits the abandoned session even though it never sent a termination.
    await ageSession(w, au.opened, 12);
    const again = await start(w, at);
    expect(again.opened.attemptId).toBe(au.opened.attemptId);
    expect(again.opened.attempt).toMatchObject({ timeSpentSeconds: 12, completedAt: null });
    const score = { scaled: 0.9, raw: 9, min: 0, max: 10 };
    // Each statement takes the time it is made at, and a pass before `initialized` is refused.
    const initialized = again.says('initialized');
    const passed = again.says('passed', { ...PASSED, score });
    expect((await again.post(initialized, passed)).status).toBe(200);
    const final = [{ ...NONE, scaled: 0.9, raw: 9, verdict: 'passed', final: true }];
    expect(await now()).toEqual(final);

    await ageSession(w, again.opened, 8);
    const end = again.says('terminated', { duration: 'PT8S' });
    const finish = async () => {
      expect((await again.post(end)).status).toBe(200);
      const mine = await at.learner.call('get', `/me/courses/${at.courseId}`);
      const { row, person } = await reportsOf(at.courseId, at.learner.id);
      expect(row.scores).toEqual(final);
      for (const report of [MyCourse.parse(mine.body), row, person]) {
        expect(report.completedAt).toBeTruthy();
        expect(report.attempt).toMatchObject({
          attemptId: au.opened.attemptId,
          timeSpentSeconds: 20,
        });
      }
      return row.completedAt;
    };
    const completedAt = await finish();
    expect(await finish()).toBe(completedAt);
    expect(await w.db.$count(schema.xapiStatements, eq(schema.xapiStatements.id, end.id))).toBe(1);
  });
});

describe('the score of an outside tool', () => {
  it('is never a pass, may be above the maximum, and says when it is not final', async () => {
    const who = await seedLtiLearner(w.db, w.org);
    const { lineItemId, subject } = await startedLaunch(w.db, who);
    const scope = { toolId: who.toolId, organisationId: w.org };
    const send = (scoreGiven: number | null, gradingProgress: string, second: number) =>
      recordLtiScore(w.db, scope, {
        lineItemId,
        subject,
        scoreGiven,
        scoreMaximum: scoreGiven === null ? null : 10,
        comment: 'Only for the tool',
        timestamp: `2026-05-01T10:00:0${second}Z`,
        activityProgress: 'Completed',
        gradingProgress,
        completed: true,
      });
    const now = () => scoresOf(who.courseId, who.userId);
    await send(null, 'NotReady', 1);
    expect(await now()).toEqual([]);
    await send(8, 'PendingManual', 2);
    expect(await now()).toEqual([{ ...NONE, scaled: 0.8, raw: 8, final: false }]);
    await send(11, 'FullyGraded', 3);
    expect(await now()).toEqual([{ ...NONE, scaled: 1.1, raw: 11, final: true }]);
  });
});

describe('a course that reports no score', () => {
  it('has none, as a video or as modules', async () => {
    const learner = await w.actor();
    const courseId = await seedCourse(w.db, w.org, VIDEO_CONTENT);
    const enrolment = { organisationId: w.org, userId: learner.id, courseId };
    await w.db.insert(schema.enrolments).values(enrolment);
    await learner.call('post', `/me/courses/${courseId}/launch`);
    expect(await scoresOf(courseId, learner.id)).toEqual([]);
    const modules = await seedInModules(w.db, w.org, [{}]);
    expect(await scoresOf(modules.courseId, modules.userId)).toEqual([]);
  });
});
