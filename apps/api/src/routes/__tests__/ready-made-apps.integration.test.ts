import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { googleDriveProvider } from '@open-lms/connectors/providers';
import { startFakeGoogle, type FakeGoogle } from '@open-lms/connectors/testing';
import { readableRecords, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { eq, isNotNull, sql } from 'drizzle-orm';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { logTo } from '../../http/request-context.js';
import { secretBox } from '../../modules/connectors/secret-box.js';
import { type Connectors } from '../../modules/connectors/settings.js';
import { syncDue } from '../../modules/connectors/sync.js';

const MINE = '/me/connectors';
const DRIVE = `${MINE}/google_drive`;
const APP = '/admin/connector-apps/google_drive';
const box = secretBox(randomBytes(32));
const { connectorApps, connectorConnections, connectorSignIns } = schema;
/** An app of a company, which the service knows as well. */
const OWN = { clientId: 'own-client', clientSecret: 'own-secret' };

let t: OpenTestDb;
let signIn: SignIn;
let google: FakeGoogle;
let shared: FakeGoogle['app'];
let server: ReturnType<typeof loggedApp>;

/** One company, with an admin and a learner. */
interface Company {
  org: string;
  admin: Caller;
  learner: Caller;
}
let one: Company;
let two: Company;

const connectorsWith = (app?: FakeGoogle['app']): Connectors => ({
  box,
  personal: {
    returnUrl: 'https://lms.example.test/connections/return',
    providers: [googleDriveProvider()],
    readyMade: new Map(app ? [['google_drive', app]] : []),
  },
});
let connectors: Connectors;
/** Starts the server again with this ready-made app, or with none. */
function restart(app?: FakeGoogle['app']): void {
  connectors = connectorsWith(app);
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, connectors });
}

async function company(): Promise<Company> {
  const org = await seedOrganisation(t.db);
  return { org, admin: await signIn.caller(org, 'admin'), learner: await signIn.caller(org) };
}

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  await t.db.delete(connectorConnections);
  google = await startFakeGoogle();
  google.files.set('ann', [{ id: 'a1', name: 'Plan of Ann' }]);
  google.files.set('ben', [{ id: 'b1', name: 'Plan of Ben' }]);
  google.otherApp = OWN;
  shared = google.app;
  restart(shared);
  one = await company();
  two = await company();
  return () => google.close();
});

const as = (caller: Caller) => ({ authorization: `Bearer ${caller.token}` });
const turnOn = ({ admin }: Company, query = {}) =>
  request(server.app).put(`${APP}/ready-made`).query(query).set(as(admin));
const turnOff = ({ admin }: Company) => request(server.app).delete(APP).set(as(admin));
const saveOwn = ({ admin }: Company, body: object) =>
  request(server.app).put(APP).set(as(admin)).send(body);
const start = (by: Caller) => request(server.app).post(`${DRIVE}/sign-in`).set(as(by));
const finish = (by: Caller, body: object) =>
  request(server.app).post(`${MINE}/finish`).set(as(by)).send(body);
const approve = async (by: Caller, account: string) =>
  google.approve((await start(by).expect(200)).body.url, account);
const connect = async ({ learner }: Company, account: string) =>
  finish(learner, await approve(learner, account)).expect(200);
const disconnect = ({ learner }: Company) => request(server.app).delete(DRIVE).set(as(learner));
const sync = () => syncDue(t.db, connectors, logTo(server.logger));
const syncAll = async () => {
  await t.db.update(connectorConnections).set({ nextSyncAt: sql`now()` });
  await sync();
};
const files = async ({ org, learner }: Company) => {
  const ask = { organisationId: org, userId: learner.userId, limit: 10 };
  return (await readableRecords(t.db, ask)).map(({ title }) => title);
};
const shown = async ({ learner }: Company) =>
  (await request(server.app).get(MINE).set(as(learner)).expect(200)).body.items[0];
const listed = async ({ admin }: Company) =>
  (await request(server.app).get('/admin/connector-apps').set(as(admin)).expect(200)).body.items[0];
const connectionsOf = ({ org }: Company) =>
  t.db.select().from(connectorConnections).where(eq(connectorConnections.organisationId, org));

async function bothConnected(second = 'ben'): Promise<void> {
  await turnOn(one).expect(204);
  await turnOn(two).expect(204);
  await connect(one, 'ann');
  await connect(two, second);
  await sync();
}

describe('turning a service on with the ready-made app', () => {
  it('needs no details, and lets learners of that company connect', async () => {
    expect(await listed(one)).toMatchObject({ readyMade: true, uses: null });
    await start(one.learner).expect(404);
    await turnOn(one).expect(204);
    expect(await listed(one)).toMatchObject({ uses: 'ready_made', clientId: null });
    await connect(one, 'ann');
    await sync();
    expect(await files(one)).toEqual(['Plan of Ann']);
  });

  it('changes nothing for another company', async () => {
    await turnOn(one).expect(204);
    expect(await listed(two)).toMatchObject({ uses: null });
    expect(await shown(two)).toBeUndefined();
    await start(two.learner).expect(404);
  });

  it('is for an admin only, and only for a service that has one', async () => {
    await turnOn({ ...one, admin: one.learner }).expect(403);
    restart();
    await turnOn(one).expect(404);
    expect(await listed(one)).toMatchObject({ readyMade: false, uses: null });
  });

  it('is refused when the service does not know the app of the server', async () => {
    restart({ ...shared, clientSecret: 'mistyped' });
    const { body } = await turnOn(one).expect(400);
    expect(body.error.details).toEqual([expect.objectContaining({ path: 'app' })]);
    expect(await listed(one)).toMatchObject({ uses: null });
  });

  it('is refused when the page shows less than there is', async () => {
    await saveOwn(one, OWN).expect(204);
    await turnOn(one, { savedAt: 'none' }).expect(409);
    expect(await listed(one)).toMatchObject({ uses: 'own', clientId: OWN.clientId });
  });

  it('keeps its details out of the database, the answers and the log', async () => {
    await bothConnected();
    const answers = [await listed(one), await shown(one)];
    const stored = [
      await t.db.select().from(connectorApps),
      await t.db.select().from(connectorConnections),
    ];
    for (const text of [answers, stored, server.lines()].map((part) => JSON.stringify(part))) {
      expect(text).not.toContain(shared.clientSecret);
    }
    expect(JSON.stringify(answers)).not.toContain(shared.clientId);
  });
});

describe('a sign-in through the ready-made app', () => {
  it('ends only with the person of the company it was started in', async () => {
    await turnOn(one).expect(204);
    await turnOn(two).expect(204);
    const back = await approve(one.learner, 'ann');
    await finish(two.learner, back).expect(400);
    await finish(one.admin, back).expect(400);
    expect(await connectionsOf(two)).toEqual([]);
    await finish(one.learner, back).expect(200);
    expect(await connectionsOf(one)).toMatchObject([{ userId: one.learner.userId }]);
    expect(await connectionsOf(two)).toEqual([]);
  });

  it('shows each person their own account only', async () => {
    await bothConnected();
    expect(await files(one)).toEqual(['Plan of Ann']);
    expect(await files(two)).toEqual(['Plan of Ben']);
    expect(await files({ ...one, learner: one.admin })).toEqual([]);
  });

  it('cannot be finished once the company uses its own app', async () => {
    await turnOn(one).expect(204);
    const back = await approve(one.learner, 'ann');
    await saveOwn(one, OWN).expect(204);
    await finish(one.learner, back).expect(400);
    expect(await connectionsOf(one)).toEqual([]);
  });

  it('cannot be finished once the company turned it off', async () => {
    await turnOn(one).expect(204);
    const back = await approve(one.learner, 'ann');
    await turnOff(one).expect(204);
    await finish(one.learner, back).expect(400);
    expect(await connectionsOf(one)).toEqual([]);
    expect(await t.db.select().from(connectorSignIns)).toEqual([]);
  });
});

describe('what one company or person ends', () => {
  it('leaves the other company connected when it is turned off', async () => {
    await bothConnected();
    await turnOff(one).expect(204);
    expect(await connectionsOf(one)).toEqual([]);
    await syncAll();
    expect(await files(two)).toEqual(['Plan of Ben']);
    expect(await shown(two)).toMatchObject({ status: 'connected' });
  });

  // Google forgets the whole app for an account when one of its tokens is taken back.
  it('never asks the service to forget an account that another company has too', async () => {
    await bothConnected('ann');
    await disconnect(one).expect(204);
    expect(google.revokedWith).toBeUndefined();
    await syncAll();
    expect(await files(two)).toEqual(['Plan of Ann']);
  });

  it('is not asked for someone who is deactivated either', async () => {
    await bothConnected('ann');
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, one.learner.userId));
    await syncAll();
    expect(await connectionsOf(one)).toEqual([]);
    expect(google.revokedWith).toBeUndefined();
    expect(await files(two)).toEqual(['Plan of Ann']);
  });
});

describe('a company with an app of its own', () => {
  it('uses that one, whatever the server has', async () => {
    await saveOwn(one, OWN).expect(204);
    await turnOn(two).expect(204);
    expect((await start(one.learner).expect(200)).body.url).toContain('client_id=own-client');
    expect((await start(two.learner).expect(200)).body.url).toContain(shared.clientId);
  });

  it('asks its people to connect again after changing to it, and nobody else', async () => {
    await bothConnected();
    await saveOwn(one, OWN).expect(204);
    expect(await shown(one)).toMatchObject({ status: 'needs_reconnecting' });
    expect(await files(one)).toEqual([]);
    expect(await shown(two)).toMatchObject({ status: 'connected' });
    google.requests.length = 0;
    await sync();
    expect(google.requests).toEqual([]);
  });

  it('asks them again after changing back to the ready-made one', async () => {
    await saveOwn(one, shared).expect(204);
    await connect(one, 'ann');
    await sync();
    await turnOn(one).expect(204);
    expect(await shown(one)).toMatchObject({ status: 'needs_reconnecting' });
    await connect(one, 'ann');
    await sync();
    expect(await files(one)).toEqual(['Plan of Ann']);
  });
});

describe('a ready-made app that the server changes or loses', () => {
  const week = sql`now() - interval '8 days'`;

  it('asks people to connect again when it is another app', async () => {
    await bothConnected();
    google.app = { clientId: 'another', clientSecret: 'another-secret' };
    restart(google.app);
    google.requests.length = 0;
    await syncAll();
    expect(google.requests).toEqual([]);
    expect(await shown(one)).toMatchObject({ status: 'needs_reconnecting' });
    await connect(one, 'ann');
    await sync();
    expect(await files(one)).toEqual(['Plan of Ann']);
  });

  it('keeps people connected when only its secret is new', async () => {
    await bothConnected();
    google.app = { ...shared, clientSecret: 'newer-secret' };
    restart(google.app);
    await syncAll();
    expect(await shown(one)).toMatchObject({ status: 'connected' });
  });

  it('says at once that it does not work, and lets people disconnect', async () => {
    await bothConnected();
    restart();
    expect(await shown(one)).toMatchObject({ status: 'failed', problem: 'app_refused' });
    await start(one.learner).expect(404);
    await disconnect(one).expect(204);
    expect(await shown(one)).toBeUndefined();
    expect(await connectionsOf(one)).toEqual([]);
  });

  it('goes on when it is put back in time', async () => {
    await bothConnected();
    restart();
    await syncAll();
    expect(await connectionsOf(one)).toHaveLength(1);
    restart(shared);
    await syncAll();
    expect(await shown(one)).toMatchObject({ status: 'connected' });
  });

  const missingFor = (days: number) =>
    t.db
      .update(connectorConnections)
      .set({ appMissingSince: sql`now() - make_interval(days => ${days})` })
      .where(isNotNull(connectorConnections.appMissingSince));

  it('leaves nothing behind after a week, and nothing of a company’s own app is touched', async () => {
    await turnOn(one).expect(204);
    await connect(one, 'ann');
    await saveOwn(two, shared).expect(204);
    await connect(two, 'ben');
    await sync();
    restart();
    await sync();
    await missingFor(6);
    await sync();
    expect(await connectionsOf(one)).toHaveLength(1);
    await missingFor(8);
    await sync();
    expect(await connectionsOf(one)).toEqual([]);
    expect(await connectionsOf(two)).toHaveLength(1);
  });

  it('counts the week from when the app went missing, not from the last read', async () => {
    await bothConnected();
    await t.db.update(connectorConnections).set({ lastSyncedAt: week, connectedAt: week });
    restart();
    await sync();
    expect(await connectionsOf(one)).toHaveLength(1);
  });

  it('starts a new week when the app was back in between', async () => {
    await bothConnected();
    restart();
    await sync();
    await missingFor(6);
    restart(shared);
    await sync();
    expect(await connectionsOf(one)).toMatchObject([{ appMissingSince: null }]);
  });

  it('deletes nothing while the return address is missing', async () => {
    await bothConnected();
    restart();
    await sync();
    await missingFor(8);
    await syncDue(t.db, { box }, logTo(server.logger));
    expect(await connectionsOf(one)).toHaveLength(1);
  });
});
