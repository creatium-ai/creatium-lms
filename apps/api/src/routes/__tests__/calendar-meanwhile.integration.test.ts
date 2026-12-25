import type * as Db from '@open-lms/db';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loggedApp, type LoggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';

/** Runs once, after it is known whose calendar it is and before the courses are read. */
let meanwhile: () => Promise<unknown> = () => Promise.resolve();

vi.mock('@open-lms/db', async (original) => {
  const db = await original<typeof Db>();
  const calendarOwner: typeof Db.calendarOwner = async (...asked) => {
    const owner = await db.calendarOwner(...asked);
    await meanwhile();
    return owner;
  };
  return { ...db, calendarOwner };
});

let t: OpenTestDb;
let signIn: SignIn;
let on: LoggedApp;
let org: string;
let userId: string;
let token: string;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  meanwhile = () => Promise.resolve();
  org = await seedOrganisation(t.db);
  userId = await seedPerson(t.db, org, { status: 'active' });
  token = await signIn.tokenFor(userId);
  const invites = { webOrigin: 'https://learn.example.test' };
  on = loggedApp({ db: t.db, authenticate: signIn.authenticate, invites });
});

const mine = (method: 'post' | 'delete') =>
  request(on.app)[method]('/me/calendar-link').set('authorization', `Bearer ${token}`);

it.each([
  ['replaced', (since: string) => mine('post').send({ replaces: since }).expect(200)],
  ['turned off', () => mine('delete').expect(200)],
  [
    'ended with its person',
    () =>
      t.db
        .update(schema.users)
        .set({ status: 'deactivated', deactivatedAt: new Date() })
        .where(eq(schema.users.id, userId)),
  ],
  [
    'closed with its company',
    () =>
      t.db
        .update(schema.organisations)
        .set({ closedAt: new Date() })
        .where(eq(schema.organisations.id, org)),
  ],
])('a link that is %s while its calendar is read opens nothing', async (_, happens) => {
  const { body } = await mine('post').send({ replaces: null });
  const path = `/calendar/${new URL(body.url as string).pathname.split('/').at(-1)?.slice(0, -4)}`;
  expect((await request(on.app).get(path)).status).toBe(200);
  meanwhile = () => Promise.resolve(happens(body.since as string));
  const res = await request(on.app).get(path);
  expect(res.status).toBe(404);
  // An empty calendar would take every entry away and say that nothing is wrong.
  expect(res.text).not.toContain('VCALENDAR');
});
