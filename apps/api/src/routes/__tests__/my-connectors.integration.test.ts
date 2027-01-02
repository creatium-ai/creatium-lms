import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleDriveProvider } from '@open-lms/connectors/providers';
import { startFakeGoogle, type FakeGoogle } from '@open-lms/connectors/testing';
import { readableRecords, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { allAudit } from '../../__tests__/people.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { logTo } from '../../http/request-context.js';
import { secretBox } from '../../modules/connectors/secret-box.js';
import { type Connectors } from '../../modules/connectors/settings.js';
import { forgetEnded } from '../../modules/connectors/forget-ended.js';
import { syncDue } from '../../modules/connectors/sync.js';

const MINE = '/me/connectors';
const DRIVE = `${MINE}/google_drive`;
const APPS = '/admin/connector-apps';
const RETURN_URL = 'https://lms.example.test/connections/return';
const installKey = randomBytes(32);
let t: OpenTestDb;
let signIn: SignIn;
let google: FakeGoogle;
let connectors: Connectors;
let server: ReturnType<typeof loggedApp>;
let org: string;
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
  google.files.set('ada', [
    { id: 'f1', name: 'Secret plan', webViewLink: 'https://docs.google.com/document/d/f1/edit' },
    { id: 'f2', name: 'Secret notes', webViewLink: 'https://evil.example.test/f2' },
    { id: 'f3', name: 'Secret sheet' },
  ]);
  google.files.set('bo', [{ id: 'b1', name: 'Secret of Bo' }]);
  const personal = { returnUrl: RETURN_URL, providers: [googleDriveProvider()] };
  connectors = { box: secretBox(installKey), personal };
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, connectors });
  org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'admin');
  // Neither holds a role: connecting your own account needs none.
  ada = await signIn.caller(org);
  bo = await signIn.caller(org);
  await saveApp().expect(204);
  return () => google.close();
});

const as = (caller: Caller) => ({ authorization: `Bearer ${caller.token}` });
const saveApp = (body: object = google.app, by = admin) =>
  request(server.app).put(`${APPS}/google_drive`).set(as(by)).send(body);
const start = (by: Caller) => request(server.app).post(`${DRIVE}/sign-in`).set(as(by));
const finish = (by: Caller, body: { state: string; code: string }) =>
  request(server.app).post(`${MINE}/finish`).set(as(by)).send(body);
const urlFor = async (by: Caller): Promise<string> => (await start(by).expect(200)).body.url;
const connect = async (by: Caller, account: string) =>
  finish(by, google.approve(await urlFor(by), account)).expect(200);
const disconnect = (by: Caller) => request(server.app).delete(DRIVE).set(as(by));
const mine = async (by: Caller) =>
  (await request(server.app).get(MINE).set(as(by)).expect(200)).body.items;
const sync = (using = connectors) => syncDue(t.db, using, logTo(server.logger));
const read = async ({ userId }: Caller) =>
  (await readableRecords(t.db, { organisationId: org, userId, limit: 10 })).map((r) => r.title);
const connections = () => t.db.select().from(schema.connectorConnections);
const actions = async () =>
  (await allAudit(t))
    .filter((row) => row.organisationId === org)
    .map(({ action, actorId }) => [action, actorId]);

describe('connecting my own Google Drive', () => {
  it('goes from the sign-in to my files, and disconnecting removes and revokes it all', async () => {
    expect(await mine(ada)).toMatchObject([
      { provider: 'google_drive', name: 'Google Drive', status: 'not_connected' },
    ]);
    const connected = await connect(ada, 'ada');
    expect(connected.body).toEqual({ provider: 'google_drive', name: 'Google Drive' });
    await sync();
    expect(await mine(ada)).toMatchObject([{ status: 'connected', records: 3 }]);
    const records = await readableRecords(t.db, {
      organisationId: org,
      userId: ada.userId,
      limit: 10,
    });
    expect(records).toContainEqual({
      provider: 'google_drive',
      kind: 'doc',
      id: 'f1',
      title: 'Secret plan',
      url: 'https://docs.google.com/document/d/f1/edit',
    });
    // A link that is not Google's is dropped, and the title stays.
    expect(records.find((r) => r.id === 'f2')).toMatchObject({ url: null });

    expect(google.tokens.size).toBe(1);
    await disconnect(ada).expect(204);
    expect(google.tokens.size).toBe(0);
    expect(await connections()).toEqual([]);
    expect(await read(ada)).toEqual([]);
    await disconnect(ada).expect(404);
    expect(await actions()).toEqual([
      ['connector_app.saved', admin.userId],
      ['connector.own_connected', ada.userId],
      ['connector.own_disconnected', ada.userId],
    ]);
  });

  it('asks Google for file names only, with PKCE and the return address', async () => {
    const asked = new URL(await urlFor(ada)).searchParams;
    expect(Object.fromEntries(asked)).toEqual({
      client_id: google.app.clientId,
      redirect_uri: RETURN_URL,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.metadata.readonly',
      access_type: 'offline',
      prompt: 'consent',
      state: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge_method: 'S256',
    });
  });

  it('keeps every person apart, the admin included', async () => {
    await connect(ada, 'ada');
    await connect(bo, 'bo');
    await sync();
    expect(await read(ada)).toHaveLength(3);
    expect(await read(bo)).toEqual(['Secret of Bo']);
    expect(await read(admin)).toEqual([]);
    expect(await mine(admin)).toMatchObject([{ status: 'not_connected', records: 0 }]);
    await disconnect(admin).expect(404);
    await disconnect(bo).expect(204);
    expect(await read(ada)).toHaveLength(3);
    const apps = await request(server.app).get(APPS).set(as(admin)).expect(200);
    expect(apps.body.items).toMatchObject([
      { people: 1, lastSyncedAt: expect.stringMatching(/^\d{4}-.*Z$/) },
    ]);
    expect(apps.text).not.toContain(ada.userId);
  });

  it('keeps tokens, secrets and titles out of answers, logs and the plain database', async () => {
    const connected = await connect(ada, 'ada');
    await sync();
    const [token] = google.tokens.keys();
    const apps = await request(server.app).get(APPS).set(as(admin));
    const stored = [await connections(), await t.db.select().from(schema.connectorApps)];
    const seen = JSON.stringify([connected.body, apps.body, server.lines(), stored]);
    expect(seen).not.toContain(token);
    expect(seen).not.toContain(google.app.clientSecret);
    expect(JSON.stringify(server.lines())).not.toMatch(/Secret|code-/);
  });
});

function pauseAfterValidation() {
  const checked = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const drive = googleDriveProvider();
  const personal = {
    returnUrl: RETURN_URL,
    providers: [
      {
        ...drive,
        open: (...args: Parameters<typeof drive.open>) => {
          const session = drive.open(...args);
          return {
            ...session,
            check: async (...checkArgs: Parameters<typeof session.check>) => {
              await session.check(...checkArgs);
              checked.resolve();
              await resume.promise;
            },
          };
        },
      },
    ],
  };
  connectors = { ...connectors, personal };
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, connectors });
  return { checked, resume };
}

describe('a sign-in that should not work', () => {
  it('is refused for anyone but the person who started it, and works once', async () => {
    const back = google.approve(await urlFor(ada), 'ada');
    await finish(bo, back).expect(400);
    await finish(ada, back).expect(200);
    await finish(ada, back).expect(400);
    expect(await connections()).toHaveLength(1);
  });

  it('is refused when it took too long, or a newer one was started', async () => {
    const late = google.approve(await urlFor(ada), 'ada');
    await t.db.update(schema.connectorSignIns).set({ expiresAt: new Date(Date.now() - 1000) });
    await finish(ada, late).expect(400);
    const first = google.approve(await urlFor(ada), 'ada');
    await urlFor(ada);
    await finish(ada, first).expect(400);
    expect(await connections()).toEqual([]);
  });

  it('refuses a validated sign-in when the previous grant was revoked before saving', async () => {
    await connect(ada, 'ada');
    const [previous] = await connections();
    if (!previous) {
      throw new Error('Expected an old connection');
    }
    const { organisationId, userId, provider, sealedKey, sealedWith } = previous;
    await t.db.delete(schema.connectorConnections);
    await t.db.insert(schema.endedConnectorKeys).values({
      id: crypto.randomUUID(),
      organisationId,
      userId,
      provider,
      sealedKey,
      sealedWith,
    });

    const { checked, resume } = pauseAfterValidation();
    const back = google.approve(await urlFor(ada), 'ada');
    const callback = finish(ada, back).then((response) => response);
    try {
      await Promise.race([checked.promise, callback]);
      await forgetEnded(t.db, connectors, logTo(server.logger));
      expect(await t.db.select().from(schema.endedConnectorKeys)).toEqual([]);
    } finally {
      resume.resolve();
    }

    const result = await callback;
    expect(result.status).toBe(400);
    expect(result.body.error.message).toMatch(/connect again/i);
    expect(await connections()).toEqual([]);
    await finish(ada, back).expect(400);
  });

  it.each(['expired', 'replaced'] as const)(
    'refuses a sign-in that was %s while checking the provider',
    async (change) => {
      const { checked, resume } = pauseAfterValidation();
      const back = google.approve(await urlFor(ada), 'ada');
      const callback = finish(ada, back).then((response) => response);
      let next: string | undefined;
      try {
        await Promise.race([checked.promise, callback]);
        if (change === 'expired') {
          await t.db.update(schema.connectorSignIns).set({ expiresAt: new Date(0) });
        } else {
          next = await urlFor(ada);
        }
      } finally {
        resume.resolve();
      }
      expect((await callback).status).toBe(400);
      expect(await connections()).toEqual([]);
      if (next) {
        await finish(ada, google.approve(next, 'ada')).expect(200);
        expect(await connections()).toHaveLength(1);
      }
    },
  );

  it('says what went wrong at Google, and stores nothing', async () => {
    const message = async (body: { state: string; code: string }, status: number) =>
      (await finish(ada, body).expect(status)).body.error.message;
    const unticked = google.approve(await urlFor(ada), 'ada', 'openid');
    expect(await message(unticked, 400)).toContain('was not allowed');
    const { state } = google.approve(await urlFor(ada), 'ada');
    expect(await message({ state, code: 'made-up' }, 400)).toContain('did not finish');
    const badApp = google.approve(await urlFor(ada), 'ada');
    google.app.clientSecret = 'changed-at-google';
    expect(await message(badApp, 409)).toContain('Tell your admin');
    expect(await connections()).toEqual([]);
  });
});

describe('the company app', () => {
  it('is what makes a provider show up, and removing it disconnects everyone', async () => {
    await connect(ada, 'ada');
    await sync();
    const late = google.approve(await urlFor(bo), 'bo');
    await request(server.app).delete(`${APPS}/google_drive`).set(as(admin)).expect(204);
    expect(await connections()).toEqual([]);
    expect(await mine(ada)).toEqual([]);
    await start(ada).expect(404);
    await finish(bo, late).expect(400);
    await request(server.app).delete(`${APPS}/google_drive`).set(as(admin)).expect(404);
  });

  it('is left alone when another admin changed it since this one looked', async () => {
    const one = `${APPS}/google_drive`;
    const look = async () => {
      const res = await request(server.app).get(APPS).set(as(admin)).expect(200);
      return res.body.items[0].savedAt ?? 'none';
    };
    const save = (savedAt: string, app = google.app) =>
      request(server.app).put(one).query({ savedAt }).set(as(admin)).send(app);
    const remove = (savedAt: string) =>
      request(server.app).delete(one).query({ savedAt }).set(as(admin));

    const old = await look();
    await save(old).expect(204);
    await connect(ada, 'ada');
    await remove(old).expect(409);
    await remove('none').expect(409);
    google.otherApp = { clientId: 'other-client', clientSecret: 'other-secret' };
    await save('none', google.otherApp).expect(409);
    expect(await connections()).toHaveLength(1);

    const latest = await look();
    await remove(latest).expect(204);
    await save(latest).expect(409);
    expect(await mine(ada)).toEqual([]);
    await save('none').expect(204);
  });

  it('is only for an admin, and only for known providers', async () => {
    const body = google.app;
    for (const role of ['author', 'manager', 'auditor'] as const) {
      await saveApp(body, await signIn.caller(org, role)).expect(403);
    }
    await saveApp(body, await signIn.caller(org, 'it_admin')).expect(204);
    await saveApp(body, ada).expect(403);
    await request(server.app).get(APPS).set(as(ada)).expect(403);
    await request(server.app).delete(`${APPS}/google_drive`).set(as(ada)).expect(403);
    await request(server.app).put(`${APPS}/other`).set(as(admin)).send(body).expect(404);
    await saveApp({ clientId: 'two words', clientSecret: 'x' }).expect(400);
  });

  it('is not saved when Google does not know it, and the one from before stays', async () => {
    const saved = async () =>
      (await t.db.select().from(schema.connectorApps)).filter((app) => app.organisationId === org);
    const before = await saved();
    expect(before).toHaveLength(1);
    const { body } = await saveApp({ clientId: 'made-up', clientSecret: 'made-up-word' }).expect(
      400,
    );
    expect(body.error.details).toEqual([expect.objectContaining({ path: 'app' })]);
    expect(JSON.stringify([body, server.lines()])).not.toContain('made-up-word');
    expect(await saved()).toEqual(before);
  });

  it('is saved when Google cannot be reached to ask', async () => {
    await google.close();
    await saveApp({ clientId: 'later', clientSecret: 'word' }).expect(204);
  });

  it('is not shared with another organisation', async () => {
    const other = await signIn.caller(await seedOrganisation(t.db));
    expect(await mine(other)).toEqual([]);
    await start(other).expect(404);
  });
});

describe('after connecting', () => {
  it('stores the new token when the provider replaces it at every use', async () => {
    google.renews = true;
    await connect(ada, 'ada');
    for (const _ of [1, 2]) {
      await request(server.app).post(`${DRIVE}/sync`).set(as(ada)).expect(202);
      await sync();
      expect(await mine(ada)).toMatchObject([{ status: 'connected', records: 3 }]);
    }
    await disconnect(ada).expect(204);
    expect(google.tokens.size).toBe(0);
  });

  it('asks me to connect again when I took the access back at Google', async () => {
    await connect(ada, 'ada');
    google.tokens.clear();
    await sync();
    expect(await mine(ada)).toMatchObject([
      { status: 'needs_reconnecting', problem: 'key_refused' },
    ]);
    await connect(ada, 'ada');
    await sync();
    expect(await mine(ada)).toMatchObject([{ status: 'connected' }]);
  });

  it('asks me to connect again as soon as the company changes to another app', async () => {
    await connect(ada, 'ada');
    await sync();
    await saveApp().expect(204);
    expect(await mine(ada)).toMatchObject([{ status: 'connected', problem: null }]);
    google.otherApp = { clientId: 'another-client', clientSecret: 'another-secret' };
    await saveApp(google.otherApp).expect(204);
    expect(await mine(ada)).toMatchObject([
      { status: 'needs_reconnecting', problem: 'key_refused', records: 3 },
    ]);
    // Asking for a read does not hide it behind a problem that passes.
    google.fail = { status: 500 };
    await request(server.app).post(`${DRIVE}/sync`).set(as(ada)).expect(202);
    await sync();
    expect(await mine(ada)).toMatchObject([
      { status: 'needs_reconnecting', problem: 'key_refused', records: 3 },
    ]);
  });

  it('does not take my sign-in to an app the company changed to while I was at Google', async () => {
    const drive = googleDriveProvider();
    const exchange = vi.fn(drive.finish);
    connectors.personal = { returnUrl: RETURN_URL, providers: [{ ...drive, finish: exchange }] };
    const back = google.approve(await urlFor(ada), 'ada');
    google.otherApp = { clientId: 'another-client', clientSecret: 'another-secret' };
    await saveApp(google.otherApp).expect(204);
    const { body } = await finish(ada, back).expect(400);
    expect(body.error.message).toContain('Connect again');
    expect(exchange).not.toHaveBeenCalled();
    expect(await connections()).toEqual([]);
  });

  it('asks me again when the company changes its app while I connect', async () => {
    await connect(ada, 'ada');
    const drive = googleDriveProvider();
    const another = { clientId: 'another-client', clientSecret: 'another-secret' };
    google.otherApp = another;
    const finishLate: typeof drive.finish = async (...given) => {
      const token = await drive.finish(...given);
      await saveApp(another).expect(204);
      return token;
    };
    connectors.personal = { returnUrl: RETURN_URL, providers: [{ ...drive, finish: finishLate }] };
    const back = google.approve(await urlFor(ada), 'ada');
    const { body } = await finish(ada, back).expect(400);
    expect(body.error.message).toContain('Connect again');
    expect(await mine(ada)).toMatchObject([
      { status: 'needs_reconnecting', problem: 'key_refused' },
    ]);
  });

  it('sends nothing when the company changes its app just before a sync asks Google', async () => {
    await connect(ada, 'ada');
    const drive = googleDriveProvider();
    const { connectorConnections: account } = schema;
    const asked = vi.fn();
    const changes: Promise<unknown>[] = [];
    const open: typeof drive.open = (...given) => {
      // What saving another app does to a sync that is under way.
      const ended = { problem: 'key_refused', nextSyncAt: null, syncClaim: null } as const;
      changes.push(t.db.update(account).set(ended).execute());
      return { ...drive.open(...given), records: asked };
    };
    connectors.personal = { returnUrl: RETURN_URL, providers: [{ ...drive, open }] };
    await sync();
    await Promise.all(changes);
    expect(changes).toHaveLength(1);
    expect(asked).not.toHaveBeenCalled();
    expect(await mine(ada)).toMatchObject([{ problem: 'key_refused' }]);
  });

  it('recovers by itself once the admin fixes the app secret', async () => {
    await connect(ada, 'ada');
    await sync();
    google.app.clientSecret = 'new-at-google';
    const again = () => request(server.app).post(`${DRIVE}/sync`).set(as(ada)).expect(202);
    await again();
    await sync();
    expect(await mine(ada)).toMatchObject([
      { status: 'failed', problem: 'app_refused', records: 3 },
    ]);
    await saveApp().expect(204);
    await again();
    await sync();
    expect(await mine(ada)).toMatchObject([{ status: 'connected', problem: null }]);
  });

  it('deletes and revokes the account of someone who is deactivated, and nobody elseÃ¢â‚¬â„¢s', async () => {
    await connect(ada, 'ada');
    await connect(bo, 'bo');
    await sync();
    const rows = await t.db.select().from(schema.users);
    for (const row of rows.filter(({ id }) => id === ada.userId)) {
      await request(server.app)
        .post(`/people/${row.id}/deactivate`)
        .set(as(admin))
        .expect((res) => expect(res.status).toBeLessThan(300));
    }
    google.requests = [];
    await sync();
    expect(google.requests.filter((line) => line.includes('/drive/'))).toEqual([]);
    expect([...google.tokens.values()]).toEqual(['bo']);
    expect(await connections()).toMatchObject([{ userId: bo.userId }]);
    expect(await read(ada)).toEqual([]);
    expect(await read(bo)).toEqual(['Secret of Bo']);
  });

  it('seals the token and the app secret again when the install key changes', async () => {
    await connect(ada, 'ada');
    const next = randomBytes(32);
    await sync({ ...connectors, box: secretBox(next, installKey) });
    await request(server.app).post(`${DRIVE}/sync`).set(as(ada)).expect(202);
    await sync({ ...connectors, box: secretBox(next) });
    expect(await mine(ada)).toMatchObject([{ status: 'connected', records: 3 }]);
  });
});
