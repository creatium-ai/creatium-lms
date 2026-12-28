import { type LaunchResponse } from '@open-lms/contracts';
import { recordLtiScore } from '@open-lms/db';
import {
  commitCounting,
  launchScorm,
  seedCourse,
  seedLtiTool,
  seedScormPackage,
  startedLaunch,
  stored,
} from '@open-lms/db/testing';
import { expect } from 'vitest';
import { type Actor, type World } from '../world.js';

const OK = 300;

/** A request that has to work, or the world is not the one the tests are about. */
export async function sure(
  by: Actor,
  ...[method, path, body]: Parameters<Actor['call']>
): Promise<unknown> {
  const res = await by.call(method, path, body);
  expect(res.status, `${method} ${path}: ${JSON.stringify(res.body)}`).toBeLessThan(OK);
  return res.body;
}

export async function open(learner: Actor, courseId: string): Promise<string> {
  const launched = await sure(learner, 'post', `/me/courses/${courseId}/launch`);
  return (launched as LaunchResponse).attempt.attemptId;
}

export async function finish(learner: Actor, courseId: string): Promise<void> {
  const attemptId = await open(learner, courseId);
  await sure(learner, 'post', `/me/attempts/${attemptId}/complete`);
}

const enrolmentIn = async (w: World, { id: userId, organisationId }: Actor, courseId: string) => {
  const rows = await stored.enrolmentsOf(w.db, userId);
  const { id } = rows.find((row) => row.courseId === courseId) as { id: string };
  return { id, organisationId, userId, courseId };
};

/** A course whose content is a package, which `passThenFail` plays. */
export async function packageCourse(w: World, title: string): Promise<string> {
  const content = { kind: 'scorm', contentUrl: null, completionRule: 'content_reports' } as const;
  const courseId = await seedCourse(w.db, w.org, { title, ...content });
  await seedScormPackage(w.db, w.org, courseId);
  return courseId;
}

/** Two rounds of a package: the second result is worse than the first. */
export async function passThenFail(w: World, learner: Actor, courseId: string): Promise<void> {
  const who = await enrolmentIn(w, learner, courseId);
  const over = { completed: true, settled: true };
  const first = await launchScorm(w.db, who);
  await commitCounting(w.db, first.tokenHash, { finish: true }, { ...over, success: 'passed' });
  const second = await launchScorm(w.db, who);
  await commitCounting(w.db, second.tokenHash, {}, { ...over, success: 'failed' });
}

/** A course that opens an outside tool, which says itself when somebody has finished. */
export async function toolCourse(w: World, title: string) {
  const { id: toolId } = await seedLtiTool(w.db, w.org);
  const courseId = await seedCourse(w.db, w.org, {
    title,
    kind: 'lti',
    ltiToolId: toolId,
    contentUrl: 'https://tool.example.test/launch?activity=1',
    completionRule: 'tool_reports',
  });
  return { toolId, courseId };
}

export async function finishTool(
  w: World,
  learner: Actor,
  { toolId, courseId }: Awaited<ReturnType<typeof toolCourse>>,
): Promise<void> {
  const { id: enrolmentId, ...who } = await enrolmentIn(w, learner, courseId);
  const { lineItemId, subject } = await startedLaunch(w.db, { ...who, toolId, enrolmentId });
  const said = await recordLtiScore(
    w.db,
    { toolId, organisationId: w.org },
    {
      lineItemId,
      subject,
      scoreGiven: 7,
      scoreMaximum: 10,
      comment: null,
      timestamp: new Date().toISOString(),
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      completed: true,
    },
  );
  expect(said).toBe('recorded');
}
