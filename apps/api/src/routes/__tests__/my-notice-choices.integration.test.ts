import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';

const PATH = '/me/notice-choices';
const DUE = { notice: 'course_due', channel: 'email' };
const { courseEmailSettings, mutedNotices, users } = schema;

let t: OpenTestDb;
let signIn: SignIn;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  await t.db.insert(courseEmailSettings).values({ organisationId: org });
});

/** Somebody who holds no role. */
async function learner(): Promise<Caller> {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  return { userId, token: await signIn.tokenFor(userId) };
}

function sent(method: 'get' | 'put', caller?: Caller, body?: object) {
  const { app } = loggedApp({ db: t.db, authenticate: signIn.authenticate });
  const call = request(app)[method](PATH);
  const signed = caller ? call.set('authorization', `Bearer ${caller.token}`) : call;
  return body ? signed.send(body) : signed;
}

describe('the emails and alerts somebody gets', () => {
  it('are turned off by themselves, and for nobody else', async () => {
    const [me, other] = [await learner(), await learner()];
    const off = { notice: 'course_assigned', channel: 'email', on: false };
    const saved = await sent('put', me, off);
    expect([saved.status, saved.body]).toEqual([200, { items: [off] }]);
    expect((await sent('get', me)).body).toEqual({ items: [off] });
    expect((await sent('get', other)).body).toEqual({ items: [{ ...off, on: true }] });
  });

  it('do not show what the company does not send, even when it is turned on', async () => {
    const me = await learner();
    const res = await sent('put', me, { ...DUE, on: true });
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ notice: 'course_assigned', channel: 'email', on: true }]);
  });

  it.each([
    ['the notice of a changed sign-in', { notice: 'own_sign_in', channel: 'email', on: false }],
    ['a way it is not sent', { ...DUE, channel: 'phone', on: false }],
    ['somebody else', { ...DUE, on: false, userId: '11111111-1111-4111-8111-111111111111' }],
  ])('are not changed for %s', async (_what, body) => {
    const me = await learner();
    expect((await sent('put', me, body)).status).toBe(400);
    const kept = await t.db.select().from(mutedNotices).where(eq(mutedNotices.userId, me.userId));
    expect(kept).toEqual([]);
  });

  it('need a sign-in, and an account that is not turned off', async () => {
    expect((await sent('get')).status).toBe(401);
    expect((await sent('put', undefined, { ...DUE, on: false })).status).toBe(401);
    const me = await learner();
    const gone = { status: 'deactivated', deactivatedAt: new Date() } as const;
    await t.db.update(users).set(gone).where(eq(users.id, me.userId));
    expect((await sent('put', me, { ...DUE, on: false })).status).toBe(403);
  });
});
