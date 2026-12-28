import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COACHES_NOTICE } from '@open-lms/contracts';
import { type PersonalProvider, type RecordKind } from '@open-lms/connectors';
import { latestOwnRecords, recordConsent, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { logTo } from '../../http/request-context.js';
import { CONSENT_NOTICES } from '../../modules/context/consent-notices.js';
import { secretBox } from '../../modules/connectors/secret-box.js';
import { type Connectors } from '../../modules/connectors/settings.js';
import { syncDue } from '../../modules/connectors/sync.js';

const MINE = '/me/connectors';
const box = secretBox(randomBytes(32));

/** A stand-in that lets anyone in and holds one record of each of its kinds. */
const provider = (id: string, kinds: RecordKind[]): PersonalProvider => ({
  id,
  name: id,
  kinds,
  signInUrl: ({ state }) => `https://${id}.example.test/?state=${state}`,
  finish: async () => 'made-up-token',
  refusesApp: async () => false,
  open: () => ({
    check: async () => {},
    records: async function* () {
      yield* kinds.map((kind) => ({ kind, id, title: `${id} ${kind}`, allowedPrincipals: [] }));
    },
  }),
  revoke: async () => {},
});
const connectors: Connectors = {
  box,
  personal: {
    returnUrl: 'https://lms.example.test/connections/return',
    providers: [
      provider('linear', ['ticket']),
      provider('jira', ['ticket']),
      provider('hubspot', ['account', 'deal']),
      provider('google_calendar', ['meeting']),
    ],
  },
};

let t: OpenTestDb;
let signIn: SignIn;
let server: ReturnType<typeof loggedApp>;
let org: string;
let ada: Caller;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, connectors });
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  ada = await signIn.caller(org);
  for (const { id } of connectors.personal?.providers ?? []) {
    const owner = { organisationId: org, provider: id, use: 'app' } as const;
    const app = { organisationId: org, provider: id, clientId: 'client' };
    await t.db.insert(schema.connectorApps).values({ ...app, ...box.seal('made-up', owner) });
  }
});

const as = (caller: Caller) => ({ authorization: `Bearer ${caller.token}` });

async function connect(id: string, coachesNotice: string | undefined = COACHES_NOTICE, by = ada) {
  const asked = request(server.app).post(`${MINE}/${id}/sign-in`).set(as(by));
  const { body } = await (coachesNotice ? asked.query({ coachesNotice }) : asked).expect(200);
  const state = new URL(body.url).searchParams.get('state');
  await request(server.app)
    .post(`${MINE}/finish`)
    .set(as(by))
    .send({ state, code: 'c' })
    .expect(200);
}
const connectUnasked = (id: string) => connect(id, '');
const answer = (id: string, allowed: boolean, by = ada) =>
  request(server.app).put(`${MINE}/${id}/coaches`).set(as(by)).send({ allowed });
const disconnect = (id: string) =>
  request(server.app).delete(`${MINE}/${id}`).set(as(ada)).expect(204);

async function shown(by = ada): Promise<Record<string, boolean | null>> {
  const { body } = await request(server.app).get(MINE).set(as(by)).expect(200);
  return Object.fromEntries(
    body.items.map((item: { provider: string; coachesMayUse: boolean | null }) => [
      item.provider,
      item.coachesMayUse,
    ]),
  );
}
/** The sources the person says yes to now. */
const agreed = async ({ userId } = ada) => {
  const { consents } = schema;
  const rows = await t.db
    .select()
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.granted, true)));
  return rows.map(({ source }) => source).sort();
};
const history = async () =>
  (
    await t.db
      .select()
      .from(schema.consentEvents)
      .where(eq(schema.consentEvents.userId, ada.userId))
      .orderBy(schema.consentEvents.recordedAt)
  ).map(({ source, granted, noticeVersion }) => [source, granted, noticeVersion]);
const usable = async () => {
  await syncDue(t.db, connectors, logTo(server.logger));
  const ask = { organisationId: org, userId: ada.userId, kind: 'ticket' as const, limit: 5 };
  return (await latestOwnRecords(t.db, ask)).map(({ title }) => title);
};

describe('connecting beside the line about coaches', () => {
  it('is a yes to what the account holds, kept with the version of the line', async () => {
    await connect('hubspot');
    expect(await agreed()).toEqual(['crm']);
    expect(await history()).toEqual([['crm', true, COACHES_NOTICE]]);
    expect(await shown()).toMatchObject({ hubspot: true, linear: false });
  });

  it.each([
    { page: 'does not have the line', notice: '' },
    { page: 'has an older line', notice: 'v0' },
  ])('is no yes when the page $page', async ({ notice }) => {
    await connect('linear', notice);
    expect(await agreed()).toEqual([]);
    expect(await shown()).toMatchObject({ linear: false });
    expect(await usable()).toEqual([]);
  });

  it('is no yes for a calendar, which coaches get nothing from', async () => {
    await connect('google_calendar');
    expect(await agreed()).toEqual([]);
    expect(await shown()).toMatchObject({ google_calendar: null });
    await answer('google_calendar', true).expect(404);
  });
});

describe('a no to the source while the person is at the provider', () => {
  it('stands when they come back: the account is connected, and coaches get nothing', async () => {
    const path = `${MINE}/linear/sign-in`;
    const asked = request(server.app)
      .post(path)
      .set(as(ada))
      .query({ coachesNotice: COACHES_NOTICE });
    const state = new URL((await asked.expect(200)).body.url).searchParams.get('state');
    const no = { granted: false, noticeVersion: CONSENT_NOTICES.tickets };
    await request(server.app).put('/me/consents/tickets').set(as(ada)).send(no).expect(200);

    const back = request(server.app).post(`${MINE}/finish`).set(as(ada));
    await back.send({ state, code: 'c' }).expect(200);

    expect(await agreed()).toEqual([]);
    expect(await shown()).toMatchObject({ linear: false });
    expect(await usable()).toEqual([]);
    await answer('linear', true).expect(204);
    expect(await usable()).toEqual(['linear ticket']);
  });
});

describe('a yes to a newer version of the line', () => {
  it('is recorded, although the older yes still stands', async () => {
    const older = { source: 'tickets', granted: true, noticeVersion: 'v0' } as const;
    await recordConsent(t.db, { organisationId: org, userId: ada.userId, ...older });
    await connect('linear');
    expect(await history()).toEqual([
      ['tickets', true, 'v0'],
      ['tickets', true, COACHES_NOTICE],
    ]);
    expect(await agreed()).toEqual(['tickets']);
  });

  it('is recorded once for the same version', async () => {
    await connect('linear');
    await connect('jira');
    expect(await history()).toEqual([['tickets', true, COACHES_NOTICE]]);
  });
});

describe('the switch on a connection', () => {
  it('says yes later for a connection made before the line existed', async () => {
    await connectUnasked('linear');
    await answer('linear', true).expect(204);
    expect(await agreed()).toEqual(['tickets']);
    expect(await usable()).toEqual(['linear ticket']);
  });

  it('turns one account off and leaves another of the same kind on', async () => {
    await connect('linear');
    await connect('jira');
    expect(await usable()).toEqual(['jira ticket', 'linear ticket']);
    await answer('linear', false).expect(204);
    expect(await usable()).toEqual(['jira ticket']);
    expect(await agreed()).toEqual(['tickets']);
    await answer('jira', false).expect(204);
    expect(await usable()).toEqual([]);
    expect(await agreed()).toEqual([]);
  });

  it('stays off when the person connects again', async () => {
    await connect('linear');
    await answer('linear', false).expect(204);
    await connect('linear');
    expect(await shown()).toMatchObject({ linear: false });
    expect(await agreed()).toEqual([]);
  });

  it('acts on the caller only', async () => {
    const bo = await signIn.caller(org);
    await connect('linear');
    await answer('linear', false, bo).expect(404);
    expect(await agreed()).toEqual(['tickets']);
    expect(await agreed(bo)).toEqual([]);
    expect(await shown(bo)).toMatchObject({ linear: false });
  });
});

describe('a no to a whole source', () => {
  const withdraw = (source: string, by = ada) =>
    request(server.app)
      .put(`/me/consents/${source}`)
      .set(as(by))
      .send({ granted: false, noticeVersion: COACHES_NOTICE })
      .expect(200);

  it('turns off every account it covers, and no other', async () => {
    await connect('linear');
    await connect('jira');
    await connect('hubspot');
    await withdraw('tickets');
    expect(await shown()).toMatchObject({ linear: false, jira: false, hubspot: true });
    expect(await agreed()).toEqual(['crm']);
    expect(await usable()).toEqual([]);
  });

  it('leaves the others off when one of them is turned on again', async () => {
    await connect('linear');
    await connect('jira');
    await withdraw('tickets');
    await answer('jira', true).expect(204);
    expect(await shown()).toMatchObject({ linear: false, jira: true });
    expect(await usable()).toEqual(['jira ticket']);
  });

  it('changes nothing for anyone else', async () => {
    const bo = await signIn.caller(org);
    await connect('linear');
    await withdraw('tickets', bo);
    expect(await shown()).toMatchObject({ linear: true });
    expect(await agreed()).toEqual(['tickets']);
  });
});

describe('disconnecting', () => {
  it('takes the yes back, unless another account still needs it', async () => {
    await connect('linear');
    await connect('jira');
    await disconnect('linear');
    expect(await agreed()).toEqual(['tickets']);
    await disconnect('jira');
    expect(await agreed()).toEqual([]);
    expect(await history()).toEqual([
      ['tickets', true, COACHES_NOTICE],
      ['tickets', false, COACHES_NOTICE],
    ]);
  });

  it('needs a new yes for the next connection', async () => {
    await connect('linear');
    await disconnect('linear');
    await connectUnasked('linear');
    expect(await shown()).toMatchObject({ linear: false });
    expect(await usable()).toEqual([]);
  });
});
