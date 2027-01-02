import {
  ContextLaunchResponse,
  CourseProgress,
  ErrorBody,
  type LaunchResultBody,
  LaunchResultResponse,
  MyCourse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { COACH_CONTENT, ROLEPLAY_CONTENT, stored } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  askToLaunch,
  contextLaunchApp,
  enrol,
  openLaunchWorld,
  type LaunchWorld,
} from '../../__tests__/context-launch-world.js';
import { domainLine, domainLines } from '../../__tests__/logged-app.js';
import { type AppOptions } from '../../app.js';
import { type RouteInfo } from '../../http/route.js';

const ROUTE = '/me/launches/:launchId/result';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let w: LaunchWorld;

beforeAll(async () => {
  w = await openLaunchWorld();
});
afterAll(async () => {
  await w.close();
});

async function launched(content: typeof COACH_CONTENT | typeof ROLEPLAY_CONTENT = COACH_CONTENT) {
  const mine = await enrol(w, content, w.learner.userId);
  const { res } = await askToLaunch(w, w.learner, mine.courseId);
  return { ...mine, launchId: ContextLaunchResponse.parse(res.body).launchId };
}

async function send(launchId: string, body: object, token?: string, options?: AppOptions) {
  const { app, lines } = contextLaunchApp(w, options);
  const asked = request(app).post(`/me/launches/${launchId}/result`).send(body);
  const res = await (token ? asked.set('authorization', `Bearer ${token}`) : asked);
  return { res, lines: lines(), reqId: res.headers['x-request-id'] as string };
}

const codeOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error.code;

describe('POST /me/launches/:launchId/result', () => {
  it('accepts a browser score without adding or changing any skill level', async () => {
    const { launchId } = await launched();
    const { learnerSkillLevels: levels } = schema;
    const read = () =>
      w.t.db
        .select()
        .from(levels)
        .where(eq(levels.userId, w.learner.userId))
        .orderBy(levels.skillId);
    const before = await read();
    expect(before.length).toBeGreaterThan(0);
    const { res } = await send(launchId, { score: 1 }, w.learner.token);
    expect(res.status).toBe(200);
    expect(await read()).toEqual(before);
  });

  it('completes my course and answers what is stored', async () => {
    const { launchId, enrolmentId } = await launched();

    const { res } = await send(launchId, { score: 0.82 }, w.learner.token);

    expect(res.status).toBe(200);
    const answer = LaunchResultResponse.parse(res.body);
    expect(answer).toMatchObject({ score: 0.82, attempt: { progress: 1 } });
    const enrolment = await stored.enrolment(w.t.db, enrolmentId);
    expect(enrolment.completedAt?.toISOString()).toBe(answer.attempt.completedAt);
  });

  it('reports roleplay completion but never grades a late practice score or its replay', async () => {
    const { courseId, enrolmentId, launchId } = await launched(ROLEPLAY_CONTENT);
    const report = async (body: LaunchResultBody) => {
      const { res } = await send(launchId, body, w.learner.token);
      expect(res.status).toBe(200);
      return LaunchResultResponse.parse(res.body);
    };
    const end = await report({});
    expect(end).toMatchObject({
      score: null,
      attempt: { progress: 1, completedAt: expect.any(String) },
    });
    const { attemptId, completedAt } = end.attempt;
    const { app } = contextLaunchApp(w);
    const read = (path: string, token: string) =>
      request(app).get(path).set('authorization', `Bearer ${token}`).expect(200);
    const mine = await read(`/me/courses/${courseId}`, w.learner.token);
    expect(MyCourse.parse(mine.body)).toMatchObject({
      enrolmentId,
      completedAt,
      state: 'completed',
    });

    for (const score of [0.8, 0.2]) {
      expect(await report({ score })).toMatchObject({
        score: 0.8,
        recordedAt: end.recordedAt,
        attempt: { attemptId, completedAt },
      });
    }
    const { launchResults } = schema;
    const rows = await w.t.db
      .select()
      .from(launchResults)
      .where(eq(launchResults.launchId, launchId));
    expect(rows).toMatchObject([{ attemptId, score: 0.8 }]);
    const manager = await w.signIn.caller(w.org, 'manager');
    const progress = await read(`/progress/courses/${courseId}/learners`, manager.token);
    expect(CourseProgress.parse(progress.body).items).toMatchObject([
      { enrolmentId, completedAt, scores: [] },
    ]);
  });

  it('takes the launch in capital letters too', async () => {
    const { launchId } = await launched();

    const { res, lines } = await send(launchId.toUpperCase(), { score: 0.5 }, w.learner.token);

    expect(res.status).toBe(200);
    expect(domainLines(lines)).toEqual([expect.objectContaining({ launchId })]);
  });

  it('writes one line with ids and whether there was a score, never the score', async () => {
    const { launchId, courseId, enrolmentId } = await launched();

    const { lines, reqId } = await send(launchId, { score: 0.37 }, w.learner.token);

    const [attempt] = await stored.attemptsOf(w.t.db, enrolmentId);
    expect(domainLines(lines)).toEqual([
      domainLine(reqId, w.learner.userId, 'launch result recorded', {
        launchId,
        attemptId: attempt.id,
        itemId: courseId,
        organisationId: w.org,
        scored: true,
      }),
    ]);
  });

  it('is declared for the signed-in person only', () => {
    const routes = contextLaunchApp(w).app.locals.routes as RouteInfo[];
    expect(routes.filter((route) => route.path === ROUTE)).toEqual([
      { method: 'post', path: ROUTE, access: 'signed-in' },
    ]);
  });
});

describe('a result that is refused', () => {
  it('needs a sign-in', async () => {
    const { launchId } = await launched();
    expect((await send(launchId, {})).res.status).toBe(401);
  });

  it.each([{ score: 82 }, { score: 1, userId: UNKNOWN_ID }])('does not take %o', async (body) => {
    const { launchId, enrolmentId } = await launched();
    const { res } = await send(launchId, body, w.learner.token);
    expect([res.status, codeOf(res)]).toEqual([400, 'validation_failed']);
    expect((await stored.enrolment(w.t.db, enrolmentId)).completedAt).toBeNull();
  });

  it('knows nothing of a launch that is not mine', async () => {
    const { res } = await send(UNKNOWN_ID, { score: 1 }, w.learner.token);
    expect([res.status, codeOf(res)]).toEqual([404, 'not_found']);
  });

  it('is not there without a launch key', async () => {
    const { launchId } = await launched();
    const { res } = await send(launchId, {}, w.learner.token, { launchKey: undefined });
    expect(res.status).toBe(404);
  });
});
