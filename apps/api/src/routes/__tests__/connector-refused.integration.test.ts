import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ConnectorError, type PersonalProvider } from '@open-lms/connectors';
import { googleDriveProvider } from '@open-lms/connectors/providers';
import { startFakeGoogle, type FakeGoogle } from '@open-lms/connectors/testing';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { logTo } from '../../http/request-context.js';
import { secretBox } from '../../modules/connectors/secret-box.js';
import { type Connectors } from '../../modules/connectors/settings.js';
import { syncDue } from '../../modules/connectors/sync.js';

// What the admin is told when a provider refuses the company's app, as for a secret that expired.
const MINE = '/me/connectors';
const DRIVE = `${MINE}/google_drive`;
const APPS = '/admin/connector-apps';
const RETURN_URL = 'https://lms.example.test/connections/return';
const HOUR_MS = 3_600_000;
let t: OpenTestDb;
let signIn: SignIn;
let google: FakeGoogle;
let connectors: Connectors;
let server: ReturnType<typeof loggedApp>;
let admin: Caller;
let ada: Caller;
let bo: Caller;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  await t.db.delete(schema.connectorConnections);
  google = await startFakeGoogle();
  google.files.set('ada', [{ id: 'a1', name: 'Plan of Ada' }]);
  google.files.set('bo', [{ id: 'b1', name: 'Plan of Bo' }]);
  const personal = { returnUrl: RETURN_URL, providers: [googleDriveProvider()] };
  connectors = { box: secretBox(randomBytes(32)), personal };
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, connectors });
  const org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'admin');
  ada = await signIn.caller(org);
  bo = await signIn.caller(org);
  await saveApp();
  await connect(ada, 'ada');
  await connect(bo, 'bo');
  await sync();
  return () => google.close();
});

const as = (caller: Caller) => ({ authorization: `Bearer ${caller.token}` });
const saveApp = () =>
  request(server.app).put(`${APPS}/google_drive`).set(as(admin)).send(google.app).expect(204);
async function connect(by: Caller, account: string) {
  const { body } = await request(server.app).post(`${DRIVE}/sign-in`).set(as(by)).expect(200);
  const back = google.approve(body.url, account);
  await request(server.app).post(`${MINE}/finish`).set(as(by)).send(back).expect(200);
}
const sync = (using = connectors) => syncDue(t.db, using, logTo(server.logger));
const again = (by: Caller) => request(server.app).post(`${DRIVE}/sync`).set(as(by)).expect(202);
const mine = async (by: Caller) =>
  (await request(server.app).get(MINE).set(as(by)).expect(200)).body.items[0];
const refused = async (): Promise<boolean> =>
  (await request(server.app).get(APPS).set(as(admin)).expect(200)).body.items[0].refused;
const titles = async ({ userId }: Caller) => {
  const { connectorConnections: account, connectorRecords: record } = schema;
  const rows = await t.db
    .select({ title: record.title })
    .from(record)
    .innerJoin(account, eq(account.id, record.connectionId))
    .where(eq(account.userId, userId));
  return rows.map(({ title }) => title);
};

it('keeps the failure until a read succeeds, and reads by itself once the app is saved', async () => {
  expect(await refused()).toBe(false);
  google.app.clientSecret = 'new-at-google';
  await again(ada);
  await sync();
  expect(await refused()).toBe(true);
  // Asking for another read says nothing yet, though Bo was read well before.
  await again(ada);
  expect(await refused()).toBe(true);
  await sync();
  expect(await refused()).toBe(true);

  google.files.set('ada', [{ id: 'a2', name: 'Newer plan' }]);
  await saveApp();
  expect(await mine(ada)).toMatchObject({ status: 'failed', problem: 'app_refused' });
  expect(await refused()).toBe(true);
  await sync();
  expect(await titles(ada)).toEqual(['Newer plan']);
  expect(await mine(ada)).toMatchObject({ status: 'connected', problem: null });
  expect(await refused()).toBe(false);
});

it('stays when the next try does not reach Google', async () => {
  google.app.clientSecret = 'new-at-google';
  await again(ada);
  await sync();
  google.fail = { status: 500, body: {} };
  await again(ada);
  await sync();
  expect(await refused()).toBe(true);
  google.fail = undefined;
  await saveApp();
  await sync();
  expect(await refused()).toBe(false);
});

it('is over once somebody else was read through the app after it', async () => {
  const { connectorConnections: account } = schema;
  await t.db
    .update(account)
    .set({ problem: 'app_refused', nextSyncAt: new Date(Date.now() + HOUR_MS) })
    .where(and(eq(account.userId, ada.userId), eq(account.provider, 'google_drive')));
  expect(await refused()).toBe(true);
  await again(bo);
  await sync();
  expect(await refused()).toBe(false);
  // Nor does it come back when Ada's next read is due, or asked for.
  await again(ada);
  expect(await refused()).toBe(false);
  expect(await mine(ada)).toMatchObject({ status: 'failed', problem: 'unavailable' });
  await sync();
  expect(await mine(ada)).toMatchObject({ status: 'connected', problem: null });
});

it('does not count what is wrong with one account, or with Google', async () => {
  for (const [token, account] of google.tokens) {
    if (account === 'ada') {
      google.tokens.delete(token);
    }
  }
  await again(ada);
  await sync();
  expect(await mine(ada)).toMatchObject({ problem: 'key_refused' });
  google.fail = { status: 500, body: {} };
  await again(bo);
  await sync();
  expect(await mine(bo)).toMatchObject({ problem: 'unavailable' });
  expect(await refused()).toBe(false);
});

it.each([
  ['during it', 0],
  // A save that began before the read and ended after it began keeps the time it began at.
  ['by a save that had begun before', HOUR_MS],
])('reads again at once when a read used the old app, saved %s', async (_when, earlier) => {
  const drive = googleDriveProvider();
  let reads = 0;
  const open: PersonalProvider['open'] = (...given) => ({
    ...drive.open(...given),
    async *records() {
      reads += 1;
      if (reads === 1) {
        await saveApp();
        await t.db.update(schema.connectorApps).set({ savedAt: new Date(Date.now() - earlier) });
        throw new ConnectorError('app_refused');
      }
      yield { kind: 'doc', id: 'a3', title: 'Read after', allowedPrincipals: [] };
    },
  });
  await again(ada);
  await sync({
    ...connectors,
    personal: { returnUrl: RETURN_URL, providers: [{ ...drive, open }] },
  });
  expect(reads).toBe(2);
  expect(await titles(ada)).toEqual(['Read after']);
  expect(await refused()).toBe(false);
});

it('waits as before when the app stayed the same', async () => {
  google.app.clientSecret = 'new-at-google';
  await again(ada);
  await sync();
  const { connectorConnections: account } = schema;
  const [row] = await t.db.select().from(account).where(eq(account.userId, ada.userId));
  expect(Number(row.nextSyncAt)).toBeGreaterThan(Date.now() + HOUR_MS / 2);
});
