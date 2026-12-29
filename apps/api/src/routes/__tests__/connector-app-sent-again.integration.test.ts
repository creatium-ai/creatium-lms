import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { googleDriveProvider } from '@open-lms/connectors/providers';
import { startFakeGoogle, type FakeGoogle } from '@open-lms/connectors/testing';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { allAudit } from '../../__tests__/people.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { secretBox } from '../../modules/connectors/secret-box.js';

// The answer to a change can get lost on its way. The admin then presses the button once more, with
// the time of the save that the page still shows.

const APPS = '/admin/connector-apps';
const DRIVE = `${APPS}/google_drive`;
const OTHER = { clientId: 'other-client', clientSecret: 'other-secret' };
const [key, nextKey] = [randomBytes(32), randomBytes(32)];

let t: OpenTestDb;
let signIn: SignIn;
let google: FakeGoogle;
let server: ReturnType<typeof loggedApp>;
let org: string;
let admin: Caller;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});

function start(box = secretBox(key)): void {
  const connectors = {
    box,
    personal: {
      returnUrl: 'https://lms.example.test/connections/return',
      providers: [googleDriveProvider()],
      readyMade: new Map([['google_drive', google.app]]),
    },
  };
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, connectors });
}

beforeEach(async () => {
  google = await startFakeGoogle();
  google.otherApp = OTHER;
  start();
  org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'admin');
  return () => google.close();
});

const signedIn = () => ({ authorization: `Bearer ${admin.token}` });
const shown = async () => {
  const { body } = await request(server.app).get(APPS).set(signedIn()).expect(200);
  return body.items[0];
};
const save = (savedAt: string, app: object = google.app) =>
  request(server.app).put(DRIVE).query({ savedAt }).set(signedIn()).send(app);
const useReadyMade = (savedAt: string) =>
  request(server.app).put(`${DRIVE}/ready-made`).query({ savedAt }).set(signedIn());
const remove = (savedAt: string) =>
  request(server.app).delete(DRIVE).query({ savedAt }).set(signedIn());
const records = async () =>
  (await allAudit(t)).filter((row) => row.organisationId === org).map(({ action }) => action);

it('is saved once when the same app is sent again', async () => {
  await save('none').expect(204);
  const { savedAt } = await shown();
  await save('none').expect(204);
  expect(await shown()).toMatchObject({ savedAt, uses: 'own' });
  expect(await records()).toEqual(['connector_app.saved']);
});

it('is found to be the same also after the server got a new key', async () => {
  await save('none').expect(204);
  start(secretBox(nextKey, key));
  await save('none').expect(204);
  expect(await records()).toEqual(['connector_app.saved']);
});

it('is still refused when somebody saved another app, or the same one with another secret', async () => {
  await save('none', OTHER).expect(204);
  await save('none').expect(409);
  await save('none', { ...OTHER, clientSecret: 'a-secret-from-before' }).expect(400);
  expect(await shown()).toMatchObject({ clientId: OTHER.clientId });
});

it('is one choice when the ready-made app is chosen twice', async () => {
  await useReadyMade('none').expect(204);
  await useReadyMade('none').expect(204);
  await save('none').expect(409);
  expect(await shown()).toMatchObject({ uses: 'ready_made' });
  expect(await records()).toEqual(['connector_app.saved']);
});

it('is gone when it is removed twice, and one that somebody added since stays', async () => {
  await save('none').expect(204);
  const { savedAt } = await shown();
  await remove(savedAt).expect(204);
  await remove(savedAt).expect(204);
  await save('none').expect(204);
  await remove(savedAt).expect(409);
  expect(await records()).toEqual([
    'connector_app.saved',
    'connector_app.removed',
    'connector_app.saved',
  ]);
});
