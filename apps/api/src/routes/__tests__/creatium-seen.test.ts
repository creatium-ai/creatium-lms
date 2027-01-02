import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { NO_CREATIUM } from '../../modules/creatium/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/creatium';
const OLD = 'sk_live_made-up-0001';
// A numeric suffix can turn up in unrelated request IDs and timestamps.
const NEW_SUFFIX = 'QZ9R';
const NEW = `sk_live_made-up-${NEW_SUFFIX}`;
const MINE = 'sk_live_made-up-0003';
const creatium = { ...NO_CREATIUM, status: 'ready' as const, box: secretBox(randomBytes(32)) };
let t: OpenTestDb;
let signIn: SignIn;
let server: ReturnType<typeof loggedApp>;
let admin: Caller;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, creatium });
  admin = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
});

const as = (test: request.Test, by = admin) => test.set({ authorization: `Bearer ${by.token}` });
const save = (key: string, seenChangedAt?: string) =>
  as(request(server.app).put(PATH)).send({ key, seenChangedAt });
const remove = (seenChangedAt: string, by = admin) =>
  as(request(server.app).delete(PATH).query({ seenChangedAt }), by);
const keyNow = async () => (await as(request(server.app).get(PATH))).body.key;
const aboutWhatWasSeen = ({ body }: request.Response) => {
  const { code, details } = ErrorBody.parse(body).error;
  expect([code, details?.map(({ path }) => path)]).toEqual(['conflict', ['seenChangedAt']]);
};

it('keeps a key a colleague saved since the page was opened', async () => {
  const seen = (await save(OLD).expect(200)).body.key.changedAt;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await save(NEW).expect(200);
  const refused = [await save(MINE, seen), await save(MINE, 'none'), await remove(seen)];
  refused.forEach(aboutWhatWasSeen);
  expect(await keyNow()).toMatchObject({ lastFour: NEW_SUFFIX });
  expect(JSON.stringify([refused.map(({ text }) => text), server.lines()])).not.toContain(
    NEW_SUFFIX,
  );
});

it('changes and removes the key that was seen', async () => {
  await save(OLD, 'none').expect(200);
  await save(NEW, (await keyNow()).changedAt).expect(200);
  await remove('none').expect(409);
  await remove((await keyNow()).changedAt).expect(200);
  await remove('none').expect(404);
});

it('tells another organisation nothing of the key', async () => {
  const seen = (await save(OLD).expect(200)).body.key.changedAt;
  const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
  await remove(seen, other).expect(404);
  await remove('none', other).expect(404);
  expect(await keyNow()).toMatchObject({ lastFour: '0001' });
});

it('refuses a time that is none', async () => {
  await save(OLD, 'yesterday').expect(400);
  await remove('yesterday').expect(400);
});
