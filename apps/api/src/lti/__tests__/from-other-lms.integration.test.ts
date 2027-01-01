import { eq } from 'drizzle-orm';
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LtiSharedCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { finishCourse, seedCourse } from '@open-lms/db/testing';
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

const share = async (scores = false) => {
  const courseId = await seedCourse(world.db, world.org);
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
      '/me/connectors',
      '/people',
      '/courses',
    ]) {
      expect((await visitor.call('get', path)).status, path).toBe(403);
    }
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
