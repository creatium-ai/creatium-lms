import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import request from 'supertest';
import { openWorld, type World } from '../../__tests__/world.js';

const path = '/admin/sign-in-settings';
const initial = {
  password: true,
  emailCode: false,
  google: false,
  sso: false,
  adminMfa: false,
  version: 0,
};
const available = { emailCode: true, google: true, sso: false };
const live = { ...initial, available, mfaRequired: false };

describe('sign-in policy', () => {
  let world: World;
  beforeAll(async () => {
    world = await openWorld({ postgres: process.env.TEST_POSTGRES_URL });
  });
  afterAll(async () => world.close());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function connect() {
    vi.stubEnv('LMS_SIGN_IN_ORG_ID', world.org);
    vi.stubEnv('LMS_SIGN_IN_CLIENT_ID', 'test-policy');
    vi.stubEnv('LMS_SIGN_IN_CLIENT_SECRET', 'fake-credential');
    vi.stubEnv('OIDC_ISSUER', 'https://login.example.test/realms/lms');
    const remote = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/token')) {
        return Response.json({ access_token: 'fake-service-token', expires_in: 60 });
      }
      if (init.method === 'GET') {
        return Response.json(live);
      }
      const body = JSON.parse(String(init.body));
      if (body.version !== 0) {
        return new Response(null, { status: 409 });
      }
      return Response.json({ ...live, ...body, version: 1 });
    });
    vi.stubGlobal('fetch', remote);
    return remote;
  }
  it('requires platform.manage for both operations', async () => {
    await request(world.server).get(path).expect(401);
    for (const actor of [
      await world.actor(),
      await world.actor(['author']),
      await world.actor(['auditor']),
    ]) {
      expect((await actor.call('get', path)).status).toBe(403);
      expect((await actor.call('patch', path, initial)).status).toBe(403);
    }
  });
  it('does not touch Keycloak for unbound organisations', async () => {
    const admin = await world.actor(['it_admin'], world.otherOrg);
    const remote = connect();
    expect((await admin.call('get', path)).body).toMatchObject({ editable: false });
    expect((await admin.call('patch', path, initial)).status).toBe(403);
    expect(remote).not.toHaveBeenCalled();
  });
  it.each(['admin', 'it_admin'] as const)(
    'checks live readiness and version for %s and accepts only writable fields',
    async (role) => {
      const admin = await world.actor([role]);
      const remote = connect();
      expect((await admin.call('get', path)).body).toEqual({ ...live, editable: true });
      for (const bad of [
        { editable: true },
        { password: false },
        { version: -1 },
        { organisationId: world.otherOrg },
      ]) {
        expect((await admin.call('patch', path, { ...initial, ...bad })).status).toBe(400);
      }
      expect((await admin.call('patch', path, { ...initial, sso: true })).status).toBe(409);
      expect(remote.mock.calls.some(([, init]) => init.method === 'PATCH')).toBe(false);
      const change = { ...initial, google: true, password: false };
      const answer = await admin.call('patch', path, change);
      expect(answer.status).toBe(200);
      expect(answer.body).toEqual({ ...live, ...change, editable: true, version: 1 });
      expect((await admin.call('patch', path, { ...change, version: 2 })).status).toBe(409);
      expect(JSON.stringify(world.logLines())).not.toMatch(/fake-credential|fake-service-token/);
    },
  );
  it('audits only committed changes with the actor and changed field names', async () => {
    const admin = await world.actor(['it_admin']);
    connect();
    const change = { ...initial, emailCode: true, google: true };
    expect((await admin.call('patch', path, initial)).status).toBe(200);
    expect((await admin.call('patch', path, { ...change, version: 2 })).status).toBe(409);
    expect((await admin.call('patch', path, change)).status).toBe(200);
    const events = await world.db.select().from(schema.auditEvents);
    const recorded = events.filter((event) => event.actorId === admin.id);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      action: 'sign_in.settings_updated',
      organisationId: world.org,
      actorType: 'person',
      targetType: 'organisation',
      targetId: world.org,
      requestId: expect.any(String),
    });
    expect(recorded[0]?.details).toEqual({ changed: ['emailCode', 'google'] });
  });
  it('requires proof of an authenticator before enabling admin MFA', async () => {
    const admin = await world.actor(['it_admin']);
    const verified = await world.actor(['it_admin'], world.org, ['otp']);
    const remote = connect();
    const enable = { ...initial, adminMfa: true };
    const denied = await admin.call('patch', path, enable);
    expect(denied.status).toBe(412);
    expect(denied.body.error.code).toBe('precondition_failed');
    expect(remote.mock.calls.some(([, init]) => init.method === 'PATCH')).toBe(false);
    expect((await verified.call('patch', path, enable)).status).toBe(200);
    expect((await verified.call('get', '/me')).body).not.toHaveProperty('otpVerified');
  });
  it('withholds privileged access on a policy outage without blocking learners', async () => {
    const admin = await world.actor(['it_admin']);
    const learner = await world.actor();
    connect().mockRejectedValue(new Error('unreachable'));
    expect((await admin.call('get', path)).status).toBe(403);
    expect((await learner.call('get', '/me')).status).toBe(200);
  });
});
