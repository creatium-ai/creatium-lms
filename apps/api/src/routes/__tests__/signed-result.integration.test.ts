import {
  ContextLaunchResponse,
  LaunchResponse,
  ErrorBody,
  LaunchResultResponse,
} from '@open-lms/contracts';
import { listKeptResults } from '@open-lms/db';
import { COACH_CONTENT, LINK_CONTENT, stored } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  askToLaunch,
  contextLaunchApp,
  enrol,
  launchClaims,
  openLaunchWorld,
  type LaunchWorld,
} from '../../__tests__/context-launch-world.js';
import { farEnd, type FarEnd } from '../../__tests__/result-sender.js';
import { type RouteInfo } from '../../http/route.js';
import type * as Moves from '../../move/from-new-lms.js';

// Two instead of thousands, so a test can reach it. Every app here counts from nought.
vi.mock('../../move/from-new-lms.js', async (load) => {
  const all = await load<typeof Moves>();
  return { ...all, limitTries: () => all.limitTries(2) };
});

const COACH = COACH_CONTENT.contentUrl;
const OWN = 'https://assess.example.test';
const ASSESSMENT = { ...LINK_CONTENT, contentUrl: `${OWN}/assessment/check-7?lang=en` };
const TARGET = '/assessment/check-7?lang=en';
const ROUTE = '/launch-results/:attemptId/:launchId';

let w: LaunchWorld;
let coach: FarEnd;
let assess: FarEnd;

beforeAll(async () => {
  w = await openLaunchWorld();
  [coach, assess] = await Promise.all([farEnd(COACH), farEnd(OWN)]);
});
afterAll(async () => {
  await w.close();
});

const appWith = (far: FarEnd) => contextLaunchApp(w, { resultSenders: far.senders });
const codeOf = (body: unknown) => ErrorBody.parse(body).error.code;

async function post(far: FarEnd, resultUrl: string, result: string) {
  const { app, lines } = appWith(far);
  const res = await request(app).post(new URL(resultUrl).pathname).send({ result });
  return { res, lines: lines() };
}

/** Opens a link the way the course page asks for it, and reads the address it is given. */
async function openLink(content: object, far = assess) {
  const mine = await enrol(w, content, w.learner.userId);
  const res = await request(appWith(far).app)
    .post(`/me/courses/${mine.courseId}/launch`)
    .set('authorization', `Bearer ${w.learner.token}`);
  const { content: opened } = LaunchResponse.parse(res.body);
  return { ...mine, url: opened.kind === 'link' ? opened.url : '' };
}

async function openAssessment(content: object = ASSESSMENT) {
  const { url, ...mine } = await openLink(content);
  const signed = new URLSearchParams(new URL(url).hash.slice(1)).get('lms_packet');
  const claims = await launchClaims(signed, { keys: w.key.publicKeys, audience: OWN });
  const { resultUrl, attemptId: launchId } = claims.ctx;
  return { ...mine, url, claims, resultUrl, launchId };
}

const scoresOf = async (enrolmentId: string) =>
  (await listKeptResults(w.t.db, w.org, [enrolmentId])).map(({ signedScore }) => signedScore);

describe('a coach’s signed score', () => {
  it('completes the course, and is what my page is then told', async () => {
    const { courseId, enrolmentId } = await enrol(w, COACH_CONTENT, w.learner.userId);
    const { res: launched } = await askToLaunch(w, w.learner, courseId, {
      resultSenders: coach.senders,
    });
    const { launchId, signedPacket } = ContextLaunchResponse.parse(launched.body);
    const { ctx } = await launchClaims(signedPacket, { keys: w.key.publicKeys, audience: COACH });
    const target = COACH_CONTENT.launchTargetId;

    const result = await coach.sign({ resultUrl: ctx.resultUrl, launchId, target, score: 0.82 });
    const { res, lines } = await post(coach, ctx.resultUrl, result);

    expect([res.status, res.body]).toEqual([200, { recorded: true }]);
    expect(await scoresOf(enrolmentId)).toEqual([0.82]);
    expect(JSON.stringify(lines)).toContain('signed result recorded');
    expect(JSON.stringify(lines)).not.toContain('0.82');
    const mine = await request(appWith(coach).app)
      .post(`/me/launches/${launchId}/result`)
      .set('authorization', `Bearer ${w.learner.token}`)
      .send({ score: 1 });
    expect(LaunchResultResponse.parse(mine.body)).toMatchObject({ score: 0.82 });
  });
});

describe('a link to an assessment of our own', () => {
  it('carries the launch in its fragment, with nothing about the learner', async () => {
    const { url, claims, courseId } = await openAssessment();
    expect(url.split('#')[0]).toBe(ASSESSMENT.contentUrl);
    expect(claims.tgt).toBe(TARGET);
    expect(claims.ctx).toMatchObject({
      item: { id: courseId, kind: 'assessment' },
      learner: {},
      weakSkills: [],
    });
  });

  it('keeps the fragment it had', async () => {
    const { url, claims } = await openAssessment({
      ...ASSESSMENT,
      contentUrl: `${ASSESSMENT.contentUrl}#a`,
    });
    expect(new URL(url).hash).toMatch(/^#a&lms_packet=/);
    expect(claims.tgt).toBe(`${TARGET}#a`);
  });

  it('takes its signed score, and completes', async () => {
    const { resultUrl, launchId, enrolmentId } = await openAssessment();
    const result = await assess.sign({ resultUrl, launchId, target: TARGET, score: 0.6 });
    expect((await post(assess, resultUrl, result)).res.status).toBe(200);
    expect(await scoresOf(enrolmentId)).toEqual([0.6]);
    expect((await stored.enrolment(w.t.db, enrolmentId)).completedAt).toBeInstanceOf(Date);
  });

  it('takes the score of a first visit after the link was opened again', async () => {
    const { resultUrl, launchId, enrolmentId, courseId } = await openAssessment();
    const again = await request(appWith(assess).app)
      .post(`/me/courses/${courseId}/launch`)
      .set('authorization', `Bearer ${w.learner.token}`);
    expect(again.status).toBe(200);
    const result = await assess.sign({ resultUrl, launchId, target: TARGET, score: 0.6 });
    expect((await post(assess, resultUrl, result)).res.status).toBe(200);
    expect(await scoresOf(enrolmentId)).toEqual([0.6]);
  });

  it('keeps the newest of two results that arrive the wrong way round', async () => {
    const { resultUrl, launchId, enrolmentId } = await openAssessment();
    const now = Math.floor(Date.now() / 1000);
    const about = { resultUrl, launchId, target: TARGET };
    const older = await assess.sign({ ...about, score: 0.4, issuedAt: now - 30 });
    const newer = await assess.sign({ ...about, score: 0.9, issuedAt: now });
    expect((await post(assess, resultUrl, newer)).res.status).toBe(200);
    expect((await post(assess, resultUrl, older)).res.status).toBe(200);
    expect(await scoresOf(enrolmentId)).toEqual([0.9]);
  });

  it('takes none for another assessment, from another site or from another key', async () => {
    const { resultUrl, launchId, enrolmentId } = await openAssessment();
    const about = { resultUrl, launchId, score: 1 };
    const other = await post(
      assess,
      resultUrl,
      await assess.sign({ ...about, target: '/assessment/check-7?lang=fr' }),
    );
    expect([other.res.status, codeOf(other.res.body)]).toEqual([404, 'not_found']);
    const site = await post(coach, resultUrl, await coach.sign({ ...about, target: TARGET }));
    expect(site.res.status).toBe(404);
    const forger = await farEnd(OWN);
    const forged = await post(assess, resultUrl, await forger.sign({ ...about, target: TARGET }));
    expect([forged.res.status, codeOf(forged.res.body)]).toEqual([401, 'unauthenticated']);
    expect(await scoresOf(enrolmentId)).toEqual([]);
  });

  it('asks the sender to try again when it signed with a key that is new to us', async () => {
    const { resultUrl, launchId } = await openAssessment();
    const about = { resultUrl, launchId, target: TARGET, score: 1 };
    const { res } = await post(
      assess,
      resultUrl,
      await assess.sign({ ...about, keyId: 'far-end-2' }),
    );
    expect([res.status, codeOf(res.body)]).toEqual([502, 'provider_unavailable']);
  });

  it('reads no body larger than a result needs', async () => {
    const { resultUrl } = await openAssessment();
    const { res } = await post(assess, resultUrl, 'x'.repeat(20_000));
    expect([res.status, codeOf(res.body)]).toEqual([413, 'payload_too_large']);
  });

  it('refuses one address only so often, and still takes a good result from there', async () => {
    const { resultUrl, launchId, enrolmentId } = await openAssessment();
    const { app } = appWith(assess);
    const send = (result: string) =>
      request(app).post(new URL(resultUrl).pathname).send({ result });
    const good = await assess.sign({ resultUrl, launchId, target: TARGET, score: 0.7 });
    const statuses: number[] = [];
    for (const result of [good, good, good, 'x', 'x', 'x', good]) {
      statuses.push((await send(result)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 401, 401, 429, 200]);
    expect(await scoresOf(enrolmentId)).toEqual([0.7]);
  });

  it('counts a signed result for something else as refused', async () => {
    const { resultUrl, launchId } = await openAssessment();
    const { app } = appWith(assess);
    const other = await assess.sign({ resultUrl, launchId, target: '/other', score: 1 });
    const statuses: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = await request(app).post(new URL(resultUrl).pathname).send({ result: other });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([404, 404, 429]);
  });
});

describe('without a trusted sender', () => {
  it('opens another vendor’s link exactly as it was saved', async () => {
    expect((await openLink(LINK_CONTENT)).url).toBe(LINK_CONTENT.contentUrl);
    expect((await openLink(ASSESSMENT, coach)).url).toBe(ASSESSMENT.contentUrl);
  });

  it('has no address for results', () => {
    const paths = (options: object) =>
      (contextLaunchApp(w, options).app.locals.routes as RouteInfo[]).filter(
        ({ path }) => path === ROUTE,
      );
    expect(paths({})).toEqual([]);
    expect(paths({ resultSenders: new Map() })).toEqual([]);
    expect(paths({ resultSenders: coach.senders })).toEqual([
      { method: 'post', path: ROUTE, access: 'public' },
    ]);
  });
});
