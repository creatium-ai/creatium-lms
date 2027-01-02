import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LaunchResponse, type LtiSharedCourse } from '@open-lms/contracts';
import { launchCourse, schema } from '@open-lms/db';
import {
  ageAttempt,
  finishCourse,
  seedCaptions,
  seedCourse,
  seedCourseFile,
  turnCommunityOn,
  VIDEO_CONTENT,
} from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { CAMPUS, otherLms, SETTINGS, shareCourse } from '../../__tests__/other-lms.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { ltiContext, type LtiOptions } from '../context.js';
import { sendScores } from '../send-scores.js';

const PATH = '/admin/lti/shared-courses';
let world: World;
let campus: Awaited<ReturnType<typeof otherLms>>;
let admin: Actor;
let options: ReturnType<typeof ltiOptions>;

beforeAll(async () => {
  campus = await otherLms(() => world.server);
  options = ltiOptions({ fetch: campus.fetch });
  world = await openWorld({ lti: options });
  admin = await world.actor(['it_admin']);
});
afterAll(async () => {
  await world.close();
});

const share = async (scores = false, course: Parameters<typeof seedCourse>[2] = {}) => {
  const courseId = await seedCourse(world.db, world.org, course);
  return { courseId, shared: await shareCourse(admin, courseId, scores) };
};

describe('sharing a course with another LMS', () => {
  it('tells the admin what to enter there', async () => {
    const { shared } = await share();
    expect(shared.ours.loginUrl).toMatch(new RegExp(`/auth/lti/${shared.id}/login$`));
    expect(shared.ours.launchUrl).toMatch(new RegExp(`/auth/lti/${shared.id}/launch$`));
    expect(shared.ours.jwksUrl).toMatch(new RegExp(`/lti/jwks/${shared.id}$`));
  });

  it.each(['authenticationUrl', 'tokenUrl', 'jwksUrl'])('wants https for the %s', async (field) => {
    const { shared } = await share();
    const plain = { ...SETTINGS, [field]: 'http://campus.example.org/x' };
    const res = await admin.call('patch', `${PATH}/${shared.id}`, { otherLms: plain });
    expect(res.status).toBe(400);
  });

  it('shares no draft', async () => {
    const courseId = await seedCourse(world.db, world.org, { published: false });
    const res = await admin.call('post', PATH, { name: 'Campus', courseId });
    expect(res.status).toBe(409);
  });
});

describe('the way in', () => {
  it('opens the one course, and nothing else', async () => {
    const { courseId, shared } = await share();
    const another = await seedCourse(world.db, world.org);
    const visitor = await campus.visit(shared.id);
    expect(visitor.status).toBe(200);
    const me = await visitor.call('get', '/me');
    expect(me.body).toMatchObject({ displayName: 'Asha Rao', onlyCourse: courseId, roles: [] });
    expect((await visitor.call('get', `/me/courses/${courseId}`)).status).toBe(200);
    for (const path of [
      `/me/courses/${another}`,
      '/me/courses',
      '/me/catalog',
      '/me/profile',
      '/people',
      '/courses',
    ]) {
      expect((await visitor.call('get', path)).status, path).toBe(403);
    }
  });

  it('leaves Community to the people of the company', async () => {
    const { shared } = await share();
    await turnCommunityOn(world.db, world.org);
    const visitor = await campus.visit(shared.id);
    expect((await visitor.call('get', '/me')).body).not.toHaveProperty('hasCommunity');
    expect((await visitor.call('get', '/me/community')).status).toBe(403);
    expect((await admin.call('get', '/me')).body).toMatchObject({ hasCommunity: true });
  });

  it('gives no right, even to an account that somebody gave a role', async () => {
    const { shared } = await share();
    const first = await campus.visit(shared.id);
    const { id } = (await first.call('get', '/me')).body as { id: string };
    await world.db
      .insert(schema.roleAssignments)
      .values({ organisationId: world.org, userId: id, role: 'it_admin' });
    const again = await campus.visit(shared.id);
    const me = await again.call('get', '/me');
    expect(me.body).toMatchObject({ id, roles: [], permissions: [] });
    expect((await again.call('get', '/people')).status).toBe(403);
  });

  it('never goes by an email, and keeps none', async () => {
    const { shared } = await share();
    const [boss] = await world.db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, admin.id));
    const visitor = await campus.visit(shared.id, { ...boss });
    const me = (await visitor.call('get', '/me')).body as { id: string; email: string };
    expect(me.id).not.toBe(admin.id);
    expect(me.email).not.toBe(boss.email);
  });

  it('is shut for an LMS that is not set up', async () => {
    const { shared } = await share();
    const wrong = [
      { issuer: 'https://elsewhere.example.org' },
      { clientId: 'their-client' },
      { deploymentId: 'deployment-2' },
    ];
    for (const more of wrong) {
      expect((await campus.start(shared.id, more)).status).toBe(400);
    }
    const nobody = '33333333-3333-4333-8333-333333333333';
    expect((await campus.start(nobody)).status).toBe(404);
    const added = await admin.call('post', PATH, {
      name: 'Not ready',
      courseId: shared.course.id,
    });
    expect((await campus.start((added.body as { id: string }).id)).status).toBe(404);
  });

  it.each([
    ['another LMS', { iss: 'https://elsewhere.example.org' }],
    ['another tool', { aud: 'their-client' }],
    ['another deployment', { [lti.CLAIMS.deploymentId]: 'deployment-2' }],
    ['another visit', { nonce: 'of-another-visit' }],
    ['an address of somebody else', { [lti.CLAIMS.targetLinkUri]: `${CAMPUS}/x` }],
  ])('refuses an answer for %s, and the same visit afterwards', async (_what, claims) => {
    const { shared } = await share();
    const started = await campus.start(shared.id);
    const wrong = await campus.sign(started, claims);
    expect((await campus.finish(shared.id, started, wrong)).status).toBe(400);
    const right = await campus.sign(started);
    expect((await campus.finish(shared.id, started, right)).status).toBe(400);
  });

  it('works once, and only in the browser that began', async () => {
    const { shared } = await share();
    const started = await campus.start(shared.id);
    const elsewhere = await campus.start(shared.id);
    const answer = await campus.sign(started);
    const stolen = { ...started, browserKey: elsewhere.browserKey };
    expect((await campus.finish(shared.id, stolen, answer)).status).toBe(400);
    expect((await campus.finish(shared.id, started, answer)).status).toBe(200);
    expect((await campus.finish(shared.id, started, answer)).status).toBe(400);
  });

  it('closes for everyone inside when the admin removes it', async () => {
    const { shared } = await share();
    const visitor = await campus.visit(shared.id);
    expect((await admin.call('delete', `${PATH}/${shared.id}`)).status).toBe(204);
    expect((await visitor.call('get', '/me')).status).toBe(401);
    expect((await campus.start(shared.id)).status).toBe(404);
  });

  it('writes no token, state or person to the log', async () => {
    const { shared } = await share();
    const before = world.logLines().length;
    const started = await campus.start(shared.id);
    const answer = await campus.sign(started);
    const res = await campus.finish(shared.id, started, answer);
    const { token } = res.body as { token: string };
    const lines = JSON.stringify(world.logLines().slice(before));
    for (const secret of [token, answer, started.state, started.browserKey ?? '', 'person-7']) {
      expect(lines).not.toContain(secret);
    }
  });
});

describe('learning in the one course', () => {
  type Visitor = Awaited<ReturnType<typeof campus.visit>>;
  const idOf = async (visitor: Visitor) =>
    ((await visitor.call('get', '/me')).body as { id: string }).id;
  const launch = async (visitor: Visitor, courseId: string) =>
    (await visitor.call('post', `/me/courses/${courseId}/launch`)).body as LaunchResponse;

  /** Another course of theirs, begun, as when an admin gave it to them. */
  async function begun(userId: string) {
    const courseId = await seedCourse(world.db, world.org, VIDEO_CONTENT);
    const who = { organisationId: world.org, userId, courseId };
    await world.db.insert(schema.enrolments).values(who);
    const launched = await launchCourse(world.db, who);
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    return { courseId, attemptId: launched.attempt.id, launchId: launched.launchId };
  }

  it('is finished by the person who says so', async () => {
    const { courseId, shared } = await share();
    const visitor = await campus.visit(shared.id);
    const { attempt } = await launch(visitor, courseId);
    const done = await visitor.call('post', `/me/attempts/${attempt.attemptId}/complete`);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ progress: 1 });
  });

  it('keeps how far a video is', async () => {
    const { courseId, shared } = await share(false, VIDEO_CONTENT);
    const visitor = await campus.visit(shared.id);
    const { attempt, launchId } = await launch(visitor, courseId);
    await ageAttempt(world.db, attempt.attemptId, 60);
    const report = { launchId, positionSeconds: 30, watchedSeconds: 30 };
    const kept = await visitor
      .call('post', `/me/attempts/${attempt.attemptId}/progress`)
      .send(report);
    expect(kept.status).toBe(200);
    expect((kept.body as { progress: number }).progress).toBeGreaterThan(0);
  });

  it('touches no attempt at another course', async () => {
    const { shared } = await share();
    const visitor = await campus.visit(shared.id);
    const { attemptId, launchId } = await begun(await idOf(visitor));
    const at = `/me/attempts/${attemptId}`;
    const report = { launchId, positionSeconds: 30, watchedSeconds: 30 };
    for (const answer of [
      await visitor.call('post', `${at}/complete`),
      await visitor.call('post', `${at}/progress`).send(report),
    ]) {
      expect(answer.status).toBe(404);
    }
  });

  // Each of these says "not that kind of lesson" to the person whose attempt it is.
  it('reads and sends nothing of a lesson of another course', async () => {
    const { shared } = await share();
    const visitor = await campus.visit(shared.id);
    const { attemptId } = await begun(await idOf(visitor));
    const at = `/me/attempts/${attemptId}`;
    const id = randomUUID();
    const answers = [{ words: 'Clear.' }, { words: 'Short.' }];
    for (const [method, path, body] of [
      ['get', 'sessions'],
      ['put', 'sessions', { dateId: null }],
      ['get', `sessions/${id}/calendar`],
      ['get', 'question-tries'],
      ['post', 'question-tries'],
      ['post', `question-tries/${id}/answers`, { place: 1, answer: { optionIds: [id] } }],
      ['get', 'entries'],
      ['post', 'entries', { id, answers: { [id]: 'Added' } }],
      ['delete', `entries/${id}`],
      ['post', 'poll', { optionIds: [id], withNames: false }],
      ['get', 'hand-ins'],
      ['post', 'hand-ins', { id, work: { format: 'text', text: 'My plan' } }],
      ['get', `hand-in-files/${id}`],
      ['delete', `hand-in-files/${id}`],
      ['post', 'peer-reviews'],
      ['post', `peer-reviews/${id}`, { answers }],
    ] as const) {
      const answer = await visitor.call(method, `${at}/${path}`).send(body);
      expect(answer.body, `${method} ${path}`).toMatchObject({
        error: { message: 'There is nothing of yours at this address' },
      });
    }
  });

  it('captions follow the one course', async () => {
    const { shared } = await share();
    const visitor = await campus.visit(shared.id);
    const { courseId } = await begun(await idOf(visitor));
    const { id: videoId } = await seedCourseFile(world.db, world.org, courseId);
    await seedCaptions(world.db, world.org, videoId);
    expect((await visitor.call('get', `/me/videos/${videoId}/captions/en`)).status).toBe(404);
  });

  it('gives its certificate as a file', async () => {
    const { courseId, shared } = await share();
    const author = await world.actor(['admin']);
    const settings = { was: { enabled: false }, settings: { enabled: true, validForMonths: null } };
    await author.call('put', `/courses/${courseId}/certificate-settings`, settings);
    const visitor = await campus.visit(shared.id);
    const { attempt } = await launch(visitor, courseId);
    await visitor.call('post', `/me/attempts/${attempt.attemptId}/complete`);
    const own = await visitor.call('get', `/me/courses/${courseId}/certificate`);
    const { certificateId } = own.body as { certificateId: string };
    const file = await visitor.call('get', `/me/certificates/${certificateId}/download`);
    expect(file.status).toBe(200);
    expect(file.type).toBe('application/pdf');
  });
});

it('has one limit for each shared course', async () => {
  const id = 'aaaaaaaa-3333-4333-8333-333333333333';
  const answers = new Set<number>();
  for (let call = 0; call < 601; call += 1) {
    answers.add((await campus.start(call % 2 ? id : id.toUpperCase())).status);
  }
  expect([...answers]).toEqual([404, 429]);
}, 60_000);

describe('a score', () => {
  const job = () =>
    sendScores(
      ltiContext(
        () => world.db,
        options,
        () => undefined,
      )(),
    );
  const sent = () => campus.received.filter(({ url }) => url.endsWith('/scores'));

  async function finished(scores: boolean) {
    const { courseId, shared } = await share(scores);
    const visitor = await campus.visit(shared.id);
    const { id: userId } = (await visitor.call('get', '/me')).body as { id: string };
    await finishCourse(world.db, { organisationId: world.org, userId, courseId });
  }

  it('goes back only when the admin chose it', async () => {
    campus.received.length = 0;
    await finished(false);
    await job();
    expect(campus.received).toEqual([]);
  });

  it('says the course is finished, without a number the course does not give', async () => {
    campus.received.length = 0;
    await finished(true);
    expect(await job()).toEqual({ succeeded: 1, failed: 0 });
    const [{ authorization, body }] = sent();
    expect(authorization).toBe('Bearer campus-token');
    expect(JSON.parse(body)).toMatchObject({
      userId: 'person-7',
      activityProgress: 'Completed',
      gradingProgress: 'NotReady',
    });
    expect(body).not.toContain('scoreGiven');
    await job();
    expect(sent()).toHaveLength(1);
  });

  it('asks for its token with the key of this shared course, and of no other', async () => {
    campus.received.length = 0;
    await finished(true);
    await job();
    const asked = campus.received.find(({ url }) => url === SETTINGS.tokenUrl);
    const assertion = new URLSearchParams(asked?.body).get('client_assertion') ?? '';
    const { items } = (await admin.call('get', PATH)).body as { items: LtiSharedCourse[] };
    const opens = async ({ ours }: LtiSharedCourse) => {
      const res = await request(world.server).get(new URL(ours.jwksUrl).pathname);
      const keys = createLocalJWKSet(res.body as JSONWebKeySet);
      return jwtVerify(assertion, keys).then(
        () => true,
        () => false,
      );
    };
    const last = items.at(-1) as LtiSharedCourse;
    expect(await opens(last)).toBe(true);
    for (const other of items.slice(0, -1)) {
      expect(await opens(other)).toBe(false);
    }
  });

  it('still opens after the install changed its key-encryption key', async () => {
    campus.received.length = 0;
    await finished(true);
    const { settings } = options.settings as Extract<LtiOptions['settings'], { ok: true }>;
    const { current } = settings.keyEncryptionKeys;
    const jobUnder = (keyEncryptionKeys: typeof settings.keyEncryptionKeys) => {
      const now = { ok: true as const, settings: { ...settings, keyEncryptionKeys } };
      const context = ltiContext(
        () => world.db,
        { ...options, settings: now },
        () => undefined,
      );
      return sendScores(context());
    };
    const next = Buffer.alloc(32, 7);
    expect(await jobUnder({ current: next, previous: current })).toMatchObject({ failed: 0 });
    await finished(true);
    await world.db.update(schema.ltiSharedPeople).set({ scoreAfter: null, scoreSent: null });
    const after = await jobUnder({ current: next });
    // The one shared after the change is still under the old key. All before it were sealed anew.
    expect(after.failed).toBe(1);
    expect(after.succeeded).toBeGreaterThan(0);
    await world.db.update(schema.ltiSharedPeople).set({ scoreAfter: null });
    await jobUnder({ current, previous: next });
  });

  it('is tried again later when the other LMS does not take it', async () => {
    campus.received.length = 0;
    campus.answers.scores = 500;
    await finished(true);
    expect(await job()).toEqual({ succeeded: 0, failed: 1 });
    campus.answers.scores = 204;
    await world.db.update(schema.ltiSharedPeople).set({ scoreAfter: null });
    expect(await job()).toEqual({ succeeded: 1, failed: 0 });
  });
});
