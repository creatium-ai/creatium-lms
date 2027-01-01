import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import express from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { type SignInAccounts } from '../../invites/accounts.js';
import { inviteSetup, type InviteSetup } from '../../invites/setup.js';
import { fakeMailer } from '../../mail/mailer.js';
import { registerCompanyRoutes } from '../companies.js';
import { registerCompanyRegistration } from '../company-registration.js';

const SETTINGS = '/company-registration';
const REQUESTS = `${SETTINGS}/requests`;
const JOIN = '/join-company';
const CHECK = `${JOIN}/check`;
const WEB = 'https://learn.example.test';
const ACCOUNTS: SignInAccounts = {
  ensureFor: () => Promise.resolve(),
  join: () => Promise.resolve({ ok: true }),
};

let t: OpenTestDb;
let org: string;
let slug: string;
let domain: string;
let email: string;
let admin: Principal;
let mailer = fakeMailer();
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());
beforeEach(async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  serial += 1;
  slug = `pine-${serial}`;
  domain = `${slug}.example`;
  email = `lea@${domain}`;
  mailer = fakeMailer();
  org = await seedOrganisation(t.db);
  await t.db
    .update(schema.organisations)
    .set({ slug, name: 'Pine School' })
    .where(eq(schema.organisations.id, org));
  admin = { ...(await seedPrincipal(t, org, 'it_admin')), email: `admin@${domain}` };
  const own = { email: admin.email };
  await t.db.update(schema.users).set(own).where(eq(schema.users.id, admin.id));
});

/** One API process: it keeps the counts of its limits. */
function server(who: Principal = admin, more: Partial<InviteSetup> = {}) {
  const invites = inviteSetup({ mailer, accounts: ACCOUNTS, webOrigin: WEB, ...more });
  const { app } = testApp((api) => {
    const joining = registerCompanyRegistration(api, () => t.db, { invites, log: vi.fn() });
    registerCompanyRoutes(api, () => t.db, express(), joining);
  }, signedInAs(who));
  return request(app);
}
type Server = ReturnType<typeof server>;

const turnOn = (api: Server, changes: object = {}) =>
  api
    .put(SETTINGS)
    .send({ enabled: true, needsApproval: false, domains: [domain], revision: 0, ...changes });
const ask = (api: Server, body: object = {}) =>
  api.post(JOIN).send({ company: slug, email, ...body });

const CODE = /\b(?:\d{6}|[B-Z][2-9B-Z]{9})\b/;
/** The id of a request, and the code from its mail. */
async function asked(api: Server, address = email): Promise<{ id: string; code: string }> {
  const before = mailer.sent.length;
  const { body } = await ask(api, { email: address }).expect(200);
  await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
  const mail = mailer.sent.at(-1);
  expect(mail?.to).toBe(address);
  return { id: body.id, code: CODE.exec(mail?.text ?? '')?.[0] ?? '' };
}
const personWith = async (address: string) =>
  (await t.db.select().from(schema.users).where(eq(schema.users.email, address))).at(0);

describe('the setting', () => {
  it('is off until an admin turns it on, and the sign-in page then offers it', async () => {
    const api = server();
    const off = { enabled: false, needsApproval: true, domains: [], revision: 0, blocked: null };
    expect((await api.get(SETTINGS).expect(200)).body).toEqual({ ...off, ownDomain: domain });
    expect((await api.get(`/companies/${slug}`).expect(200)).body).not.toHaveProperty('joining');
    const { body } = await turnOn(api).expect(200);
    expect(body).toMatchObject({ enabled: true, domains: [domain], revision: 1 });
    const shown = (await api.get(`/companies/${slug}`).expect(200)).body;
    expect(shown.joining).toBe(true);
    // The page is public, so it must not say which addresses work.
    expect(JSON.stringify(shown)).not.toContain(domain);
  });

  it('refuses a public mail service, a save from an older page, and one without a domain', async () => {
    const api = server();
    await turnOn(api, { domains: ['gmail.com'] }).expect(400);
    await turnOn(api, { domains: [] }).expect(400);
    await turnOn(api).expect(200);
    const { body } = await turnOn(api, { needsApproval: true }).expect(409);
    expect(body.error.details).toMatchObject([{ path: 'body.revision' }]);
  });

  it('is for who may change the company, and the list for who may add people', async () => {
    const api = server(await seedPrincipal(t, org, 'manager'));
    await api.get(SETTINGS).expect(403);
    await turnOn(api).expect(403);
    await api.get(REQUESTS).expect(403);
    await api.post(`${REQUESTS}/${randomUUID()}/approve`).expect(403);
    await api.delete(`${REQUESTS}/${randomUUID()}`).expect(403);
  });

  it('cannot be turned on without mail, and says so', async () => {
    const api = server(admin, { mailer: { ...mailer, configured: false } });
    expect((await api.get(SETTINGS).expect(200)).body.blocked).toBe('not_set_up');
    await turnOn(api).expect(409);
  });

  it('cannot be turned on next to the company’s own sign-in', async () => {
    await t.db.insert(schema.signInServices).values({ alias: `sso-${slug}`, organisationId: org });
    const api = server();
    expect((await api.get(SETTINGS).expect(200)).body.blocked).toBe('own_sign_in');
    await turnOn(api).expect(409);
  });
});

it('has no public page where companies have no address', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  const api = server();
  await ask(api).expect(404);
  await api.post(CHECK).send({ id: randomUUID(), code: '015237' }).expect(404);
  expect((await api.get(SETTINGS).expect(200)).body.blocked).toBe('not_set_up');
});

describe('asking to join', () => {
  it('answers everyone the same, and mails only an address that may join', async () => {
    const api = server();
    await turnOn(api).expect(200);
    const known = `known@${domain}`;
    await seedPerson(t.db, org, { email: known, status: 'active', externalId: known });
    const others = [
      { email: known },
      { email: `lea@team.${domain}` },
      { email: 'lea@gmail.com' },
      { company: 'no-such-company' },
    ];
    for (const body of others) {
      const answer = await ask(api, body).expect(200);
      expect(answer.body).toEqual({ id: expect.any(String) });
      // An id that led to no mail is refused like a wrong code.
      const check = { id: answer.body.id, code: '015237' };
      const refused = await api.post(CHECK).send(check).expect(400);
      expect(refused.body.error.details).toMatchObject([{ path: 'body.code' }]);
    }
    await asked(api);
    expect(mailer.sent.map(({ to }) => to)).toEqual([email]);
    expect(mailer.sent[0].text).toContain('Pine School');
  });

  it('does not mail while it is off', async () => {
    const api = server();
    await ask(api).expect(200);
    await turnOn(api).expect(200);
    await asked(api, `ben@${domain}`);
    expect(mailer.sent).toHaveLength(1);
  });

  it('stops after so many mails for one address', async () => {
    vi.stubEnv('COMPANY_SIGN_UP_MAILS_PER_EMAIL', '2');
    const api = server();
    await ask(api).expect(200);
    await ask(api).expect(200);
    const { headers } = await ask(api).expect(429);
    expect(Number(headers['retry-after'])).toBeGreaterThan(0);
  });

  it('stops after so many checks from one place', async () => {
    vi.stubEnv('COMPANY_SIGN_UP_CONFIRMS_PER_IP', '1');
    const api = server();
    const guess = { id: randomUUID(), code: '015237' };
    await api.post(CHECK).send(guess).expect(400);
    await api.post(CHECK).send(guess).expect(429);
  });
});

describe('a right code', () => {
  it('is longer after several wrong tries, and the one from before still works', async () => {
    const api = server();
    await turnOn(api).expect(200);
    const before = await asked(api);
    const { id } = await asked(api);
    for (let tries = 0; tries < 5; tries += 1) {
      await api.post(CHECK).send({ id, code: 'KM7PQ2RST4' }).expect(400);
    }
    expect(before.code).toMatch(/^\d{6}$/);
    const after = await asked(api);
    expect(after.code).toMatch(/^[B-Z][2-9B-Z]{9}$/);
    await api.post(CHECK).send(before).expect(200);
    await api
      .post(CHECK)
      .send({ ...after, code: after.code.toLowerCase() })
      .expect(200);
  });

  it('makes a learner and gives the link of an invite', async () => {
    const api = server();
    await turnOn(api).expect(200);
    const { body } = await api
      .post(CHECK)
      .send(await asked(api))
      .expect(200);
    expect(body).toEqual({ token: expect.any(String) });
    const person = await personWith(email);
    expect(person).toMatchObject({ organisationId: org, status: 'invited' });
    const roles = await t.db
      .select()
      .from(schema.roleAssignments)
      .where(eq(schema.roleAssignments.userId, person?.id ?? ''));
    expect(roles).toEqual([]);
  });

  it('only puts them on the list where an admin approves each person', async () => {
    const api = server();
    await turnOn(api, { needsApproval: true }).expect(200);
    const { body } = await api
      .post(CHECK)
      .send(await asked(api))
      .expect(200);
    expect(body).toEqual({ waiting: true });
    expect(await personWith(email)).toBeUndefined();
    const list = (await api.get(REQUESTS).expect(200)).body;
    expect(list).toMatchObject({ total: 1, items: [{ email }] });
  });
});

describe('the answer of an admin', () => {
  async function waiting(api: Server): Promise<string> {
    await turnOn(api, { needsApproval: true }).expect(200);
    await api
      .post(CHECK)
      .send(await asked(api))
      .expect(200);
    return (await api.get(REQUESTS).expect(200)).body.items[0].id;
  }

  it('sends an ordinary invite without a role when it is yes', async () => {
    const api = server();
    const id = await waiting(api);
    const { body } = await api.post(`${REQUESTS}/${id}/approve`).expect(200);
    expect(body).toEqual({ mail: 'sent' });
    expect(mailer.sent.at(-1)?.text).toContain('/invite/');
    expect(await personWith(email)).toMatchObject({ status: 'invited' });
    expect((await api.get(REQUESTS).expect(200)).body).toEqual({ items: [], total: 0 });
    await api.post(`${REQUESTS}/${id}/approve`).expect(404);
  });

  it('makes nobody and mails nobody when it is no', async () => {
    const api = server();
    const id = await waiting(api);
    const before = mailer.sent.length;
    await api.delete(`${REQUESTS}/${id}`).expect(204);
    await api.delete(`${REQUESTS}/${id}`).expect(404);
    expect(mailer.sent).toHaveLength(before);
    expect(await personWith(email)).toBeUndefined();
  });

  it('is never given to somebody of another company', async () => {
    const id = await waiting(server());
    const other = server(await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin'));
    await other.post(`${REQUESTS}/${id}/approve`).expect(404);
    await other.delete(`${REQUESTS}/${id}`).expect(404);
    expect((await other.get(REQUESTS).expect(200)).body.total).toBe(0);
  });
});
