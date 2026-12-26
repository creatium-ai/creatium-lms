import { LaunchResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ageAttempt,
  COACH_CONTENT,
  seedCourse,
  seedInModules,
  seedRule,
  standing,
  VIDEO_CONTENT,
} from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { testLaunchKey } from '../../__tests__/launch-key.js';
import { ltiOptions, testTool } from '../../__tests__/lti-tool.js';
import { type Actor } from '../../__tests__/world.js';
import { COMPLETED, seat, start } from '../../cmi5/__tests__/cmi5-world.js';
import { launchedLearner, type ToolWorld } from '../../lti/__tests__/launched-learner.js';
import {
  commit,
  openPlayerWorld,
  play,
  playable,
  sessionOf,
  SETTINGS,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';

const { attempts, enrolments } = schema;
const ON_OPEN = { completionRule: 'on_open' } as const;

let w: PlayerWorld & ToolWorld;

beforeAll(async () => {
  const tool = await testTool(() => w.server);
  const { key: launchKey } = await testLaunchKey();
  const player = await openPlayerWorld(SETTINGS, ltiOptions({ fetch: tool.fetch }), {
    launchKey,
    contextInstallMode: 'connected',
  });
  w = { ...player, tool, admin: await player.actor(['it_admin']) };
});
afterAll(() => w.close());

/** A learner with all but the last step of the first course behind them, and that last step. */
interface Way {
  courseId: string;
  learner: Actor;
  finish: () => Promise<{ status: number }>;
}

async function enrolled(content: Parameters<typeof seedCourse>[2]) {
  const courseId = await seedCourse(w.db, w.org, content);
  const learner = await w.actor();
  const values = { organisationId: w.org, userId: learner.id, courseId };
  const [{ id: enrolmentId }] = await w.db.insert(enrolments).values(values).returning();
  return { courseId, learner, enrolmentId };
}

async function launched({ courseId, learner }: Pick<Way, 'courseId' | 'learner'>) {
  const res = await learner.call('post', `/me/courses/${courseId}/launch`);
  const { attempt, launchId } = LaunchResponse.parse(res.body);
  return { attemptId: attempt.attemptId, launchId };
}

async function opened(): Promise<Way> {
  const at = await enrolled(ON_OPEN);
  return { ...at, finish: () => at.learner.call('post', `/me/courses/${at.courseId}/launch`) };
}

async function openedLesson(): Promise<Way> {
  const { courseId, items } = await seedInModules(w.db, w.org, [ON_OPEN]);
  const learner = await w.actor();
  await w.db.insert(enrolments).values({ organisationId: w.org, userId: learner.id, courseId });
  const path = `/me/courses/${courseId}/items/${items[0]}/launch`;
  return { courseId, learner, finish: () => learner.call('post', path) };
}

async function confirmed(): Promise<Way> {
  const at = await enrolled({ completionRule: 'on_confirm' });
  const { attemptId } = await launched(at);
  return { ...at, finish: () => at.learner.call('post', `/me/attempts/${attemptId}/complete`) };
}

async function watched(): Promise<Way> {
  const at = await enrolled({ ...VIDEO_CONTENT, durationSeconds: 60 });
  const { attemptId, launchId } = await launched(at);
  await ageAttempt(w.db, attemptId, 90);
  const body = { launchId, watchedSeconds: 60, positionSeconds: 1 };
  const path = `/me/attempts/${attemptId}/progress`;
  return { ...at, finish: () => at.learner.call('post', path, body) };
}

async function scorm(): Promise<Way> {
  const at = await playable(w);
  const played = await play(at);
  await sessionOf(w, played);
  const done = { 'cmi.core.lesson_status': 'completed' };
  return { ...at, finish: async () => commit(w, played, 0, done) };
}

async function cmi5(): Promise<Way> {
  const at = await seat(w);
  const au = await start(w, at);
  await au.post(au.says('initialized'));
  return { ...at, finish: async () => au.post(au.says('completed', COMPLETED)) };
}

async function toolScore(): Promise<Way> {
  const { courseId, learner, clientId, subject, lineItem } = await launchedLearner(w);
  const asked = await w.tool.askToken(await w.tool.assertion(clientId));
  const { access_token: token } = asked.body as { access_token: string };
  const score = {
    userId: subject,
    scoreGiven: 8,
    scoreMaximum: 10,
    activityProgress: 'Completed',
    gradingProgress: 'FullyGraded',
    timestamp: new Date().toISOString(),
  };
  const finish = async () =>
    w.tool
      .raw()
      .post(`${new URL(lineItem).pathname}/scores`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', lti.MEDIA_TYPES.score)
      .send(JSON.stringify(score));
  return { courseId, learner, finish };
}

const coachPath = (courseId: string) => `/me/courses/${courseId}/context-launch`;

// Opening a coach ends nothing by itself. It does write down a completion that only the attempt has.
async function openedCoach(): Promise<Way> {
  const at = await enrolled(COACH_CONTENT);
  const { enrolmentId } = at;
  const done = { number: 1, progress: 1, completedAt: new Date() };
  await w.db.insert(attempts).values({ organisationId: w.org, enrolmentId, ...done });
  return { ...at, finish: () => at.learner.call('post', coachPath(at.courseId)) };
}

async function coachResult(): Promise<Way> {
  const at = await enrolled(COACH_CONTENT);
  const res = await at.learner.call('post', coachPath(at.courseId));
  const { launchId } = res.body as { launchId: string };
  const path = `/me/launches/${launchId}/result`;
  return { ...at, finish: () => at.learner.call('post', path, { score: 0.8 }) };
}

it.each<[string, () => Promise<Way>]>([
  ['opening a course that is done when it opens', opened],
  ['opening the last lesson, done when it opens', openedLesson],
  ['confirming', confirmed],
  ['watching a video', watched],
  ['what a SCORM package reports', scorm],
  ['what a cmi5 package reports', cmi5],
  ['the score of an outside tool', toolScore],
  ['opening a coach', openedCoach],
  ['the result of a coach', coachResult],
])('finishing a course by %s gives the next one at once', async (_way, ready) => {
  const { courseId, learner, finish } = await ready();
  const next = await seedCourse(w.db, w.org);
  await seedRule(w.db, w.org, next, { kind: 'course', afterCourseId: courseId });
  expect(await standing(w.db, next)).toEqual([]);

  expect((await finish()).status).toBeLessThan(300);

  expect(await standing(w.db, next)).toEqual([learner.id]);
});
