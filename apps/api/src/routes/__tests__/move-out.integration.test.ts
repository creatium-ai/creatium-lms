import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';

let t: OpenTestDb;
let signIn: SignIn;
let world: ReturnType<typeof loggedApp>;
let oak: string;
let pine: string;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  world = loggedApp({ db: t.db, authenticate: signIn.authenticate });
  oak = await seedOrganisation(t.db);
  pine = await seedOrganisation(t.db);
});
afterEach(() => vi.unstubAllEnvs());

type Method = 'get' | 'post' | 'delete';

/** Asks as someone who signed in so many seconds ago. */
async function ask(userId: string, line: string, secondsAgo = 10) {
  const [person] = await t.db.select().from(schema.users).where(eq(schema.users.id, userId));
  const token = await signIn.idp.token({
    sub: person.externalId as string,
    auth_time: Math.floor(Date.now() / 1000) - secondsAgo,
  });
  const [method, path] = line.split(' ') as [Method, string];
  return request(world.app)[method](path).set('authorization', `Bearer ${token}`);
}
const admin = async (organisationId: string) =>
  (await signIn.caller(organisationId, 'it_admin')).userId;
const send = (path: string, body: object) => request(world.app).post(path).send(body);

describe('moving a company to its own server', () => {
  it('goes from a code to a pause, and back', async () => {
    const [mine, theirs] = [await admin(oak), await admin(pine)];
    expect((await ask(mine, 'get /admin/move')).body).toEqual({ state: 'none', expiresAt: null });
    const made = await ask(mine, 'post /admin/move/code');
    expect(made.status).toBe(201);
    expect(made.headers['cache-control']).toBe('no-store');
    expect((await ask(mine, 'get /admin/move')).body).toEqual({
      state: 'code_ready',
      expiresAt: made.body.expiresAt,
    });
    // The company next to it neither sees the move nor cancels it.
    expect((await ask(theirs, 'get /admin/move')).body.state).toBe('none');
    expect((await ask(theirs, 'delete /admin/move')).status).toBe(204);

    const { code } = made.body;
    const connected = await send('/move/connect', { code });
    expect(connected.status).toBe(200);
    expect((await send('/move/connect', { code })).status).toBe(404);
    expect((await ask(mine, 'get /admin/move')).body.state).toBe('connected');

    const { key } = connected.body;
    expect((await send('/move/pause', { key: code })).status).toBe(404);
    expect((await send('/move/pause', { key })).status).toBe(204);
    expect((await ask(mine, 'get /me')).body.error.code).toBe('company_closed');
    expect((await ask(theirs, 'get /me')).status).toBe(200);
    expect((await send('/move/cancel', { key })).status).toBe(204);
    expect((await ask(mine, 'get /me')).status).toBe(200);
    expect((await send('/move/pause', { key })).status).toBe(404);

    const written = JSON.stringify([
      world.lines(),
      await t.db.select().from(schema.companyMoves),
      await t.db.select().from(schema.auditEvents),
    ]);
    expect(written).not.toContain(code);
    expect(written).not.toContain(key);
  });

  it('asks an admin to sign in again before it gives a code', async () => {
    const res = await ask(await admin(oak), 'post /admin/move/code', 3600);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('sign_in_again');
    expect(
      await t.db.$count(schema.companyMoves, eq(schema.companyMoves.organisationId, oak)),
    ).toBe(0);
  });

  it.each(['manager', 'author', 'auditor', undefined])(
    'is not for someone whose role is %s',
    async (role) => {
      const { userId } = await signIn.caller(oak, role);
      for (const line of ['get /admin/move', 'post /admin/move/code', 'delete /admin/move']) {
        expect((await ask(userId, line)).status).toBe(403);
      }
    },
  );

  it('slows down someone who tries many codes', async () => {
    const code = 'a'.repeat(43);
    for (let i = 0; i < 60; i += 1) {
      expect((await send('/move/connect', { code })).status).toBe(404);
    }
    expect((await send('/move/connect', { code })).status).toBe(429);
  });

  it('is not there at all unless MOVE_OUT is on', async () => {
    vi.stubEnv('MOVE_OUT', '');
    world = loggedApp({ db: t.db, authenticate: signIn.authenticate });
    const mine = await admin(oak);
    expect((await ask(mine, 'get /admin/move')).status).toBe(404);
    expect((await ask(mine, 'post /admin/move/code')).status).toBe(404);
    expect((await send('/move/connect', { code: 'a'.repeat(43) })).status).toBe(404);
  });
});
