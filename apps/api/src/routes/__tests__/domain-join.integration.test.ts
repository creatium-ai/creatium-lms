import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  CompanySignInPass,
  CompanySignUpResponse,
  DomainJoinResponse,
  ErrorBody,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { loadPrincipal } from '../../auth/principal.js';
import { type RouteInfo } from '../../http/route.js';
import { buildApiDocument } from '../../openapi/document.js';
import { ADMIN, ok } from '../../sign-in-accounts/__tests__/fake-http.js';
import {
  inviteAfterRequest,
  joinWorld,
  newAccount,
  seedJoinCompany,
  protectAccount,
} from './domain-join-world.js';

let t: OpenTestDb;
let serial = 0;
let slug: string;
let org: string;
let email: string;
let path: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());
beforeEach(async () => {
  slug = 'learning-' + ++serial;
  ({ path, email, org } = await seedJoinCompany(t.db, slug));
});

const wrongFor = (code: string) => (code.startsWith('0') ? '1' : '0') + code.slice(1);
const world = () => joinWorld(t.db, path, email);
const people = () => t.db.select().from(schema.users).where(eq(schema.users.organisationId, org));

it('publishes only the join switch and documents access without allowing role input', async () => {
  const { app } = world();
  const routes = (app.locals.routes as RouteInfo[]).filter((r) => r.path.includes('/join'));
  expect(routes.map((r) => r.access)).toEqual(['public', 'public']);
  expect(buildApiDocument(routes).problems).toEqual([]);
  const { body } = await localRequest(app, 'get', path);
  const brand = { name: 'Elm & Oak', look: null, icon: null, logo: null, signIn: null };
  expect(body).toEqual({ ...brand, joinByDomain: true });
  const post = (body: object) => localRequest(app, 'post', path + '/join', body);
  expect((await post({ email, role: 'admin' })).status).toBe(400);
  expect((await post({ email: 'alex+tag@school.example' })).status).toBe(400);
  expect((await post({ email: 'a@not-valid' })).status).toBe(400);
  expect((await post({ email: 'x'.repeat(260) + '@example.org' })).status).toBe(400);
});

it('opens one learner account only after proof, even with simultaneous confirmations', async () => {
  const { ask, confirm, mailer, fake } = world();
  const proof = await ask(email.toUpperCase());
  expect(mailer.sent[0].to).toBe(email);
  expect(mailer.sent[0].html).toContain('Elm &amp; Oak');
  expect(fake.asked).toEqual([]);
  expect(await people()).toEqual([]);
  const [row] = await t.db
    .select()
    .from(schema.domainJoinCodes)
    .where(eq(schema.domainJoinCodes.id, proof.id));
  expect(row.codeHash).toMatch(/^[a-f0-9]{64}$/);
  expect((await confirm(proof, '/companies/another')).status).toBe(400);
  expect((await confirm({ ...proof, role: 'author' })).status).toBe(400);
  newAccount(fake);
  const results = await Promise.all([confirm(proof), confirm(proof)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  const result = DomainJoinResponse.parse(results.find((r) => r.status === 200)?.body);
  expect(result).toMatchObject({ outcome: 'created', email });
  expect(CompanySignInPass.safeParse(result.signInPass).success).toBe(true);
  expect(JSON.stringify(fake.asked)).not.toContain('lms-admin');
  expect(await people()).toHaveLength(1);
  const person = await loadPrincipal(t.db, { subject: 'account', email, emailVerified: true });
  expect(person).toMatchObject({ organisationId: org, roles: [] });
  expect((await confirm(proof)).status).toBe(400);
});

it('gives strangers the same receipt and failure across companies and addresses', async () => {
  const { send, confirm, ask, mailer } = world();
  const answers = await Promise.all([
    send('someone@gmail.com'),
    send('alex@sub.' + slug + '.example'),
    send(email, '/companies/missing'),
  ]);
  for (const answer of answers) {
    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe('no-store');
    expect(CompanySignUpResponse.parse(answer.body)).toEqual(answer.body);
  }
  const known = await ask();
  const wrong = wrongFor(known.code);
  const failure = async (id: string) => {
    const result = await confirm({ id, code: wrong });
    expect(result.status).toBe(400);
    return ErrorBody.parse(result.body).error.details;
  };
  const unknown = CompanySignUpResponse.parse(answers[0].body);
  expect(await failure(unknown.id)).toEqual(await failure(known.id));
  expect(mailer.sent).toHaveLength(1);
});

it('takes as long to refuse a code that was never sent as a wrong one', async () => {
  const { confirm, ask } = world();
  const known = await ask();
  for (const id of [known.id, crypto.randomUUID()]) {
    const began = performance.now();
    expect((await confirm({ id, code: wrongFor(known.code) })).status).toBe(400);
    expect(performance.now() - began).toBeGreaterThan(490);
  }
});

it('checks the switch, company and sign-in service again after sending', async () => {
  const { ask, confirm, fake, app } = world();
  const proof = await ask();
  await t.db
    .update(schema.domainJoinSettings)
    .set({ enabled: false })
    .where(eq(schema.domainJoinSettings.organisationId, org));
  expect((await confirm(proof)).status).toBe(400);
  expect((await localRequest(app, 'get', path)).body).not.toHaveProperty('joinByDomain');
  await t.db
    .update(schema.domainJoinSettings)
    .set({ enabled: true })
    .where(eq(schema.domainJoinSettings.organisationId, org));
  await t.db.insert(schema.signInServices).values({ organisationId: org, alias: slug });
  expect((await confirm(proof)).status).toBe(400);
  await t.db
    .update(schema.organisations)
    .set({ closedAt: new Date() })
    .where(eq(schema.organisations.id, org));
  expect((await confirm(proof)).status).toBe(400);
  expect(fake.asked).toEqual([]);
  expect(await people()).toEqual([]);
});

it('does not create a second account or let a deactivated person back in', async () => {
  const { ask, confirm, fake } = world();
  const id = await seedPerson(t.db, org, { email, status: 'active', externalId: slug });
  expect((await confirm(await ask())).body).toEqual({ outcome: 'existing', email });
  await t.db
    .update(schema.users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(schema.users.id, id));
  expect((await confirm(await ask())).body).toEqual({ outcome: 'unavailable', email });
  expect(fake.asked).toEqual([]);
});

it('rolls back on a sign-in outage and retries the same code without a second seat', async () => {
  const { ask, confirm, code, fake } = world();
  const proof = await ask();
  code.on = false;
  expect((await confirm(proof)).status).toBe(503);
  expect(await people()).toEqual([]);
  code.on = true;
  fake.next(ok([], 503));
  expect((await confirm(proof)).status).toBe(503);
  expect(await people()).toEqual([]);
  newAccount(fake);
  expect((await confirm(proof)).status).toBe(200);
  expect(await people()).toHaveLength(1);
});

it('finishes with the account that a half-done join left on the sign-in server', async () => {
  const { ask, confirm, fake } = world();
  const proof = await ask();
  // The account is made, then the server is gone before the mark that lets a code in.
  fake.next(ok([]), { ...ok(undefined, 201), location: ADMIN + '/users/left' });
  fake.next(ok([], 503), ok([], 503));
  expect((await confirm(proof)).status).toBe(503);
  expect(await people()).toEqual([]);
  const left = { id: 'left', email, enabled: true, emailVerified: true };
  const mark = { id: 'mark', name: 'lms-signs-in-by-code' };
  fake.next(ok([left]), ok([]), ok([]), ok([]), ok([mark]), ok(undefined, 204));
  expect((await confirm(proof)).body).toEqual({ outcome: 'created', email });
  expect(await people()).toHaveLength(1);
});

it.each(['disabled', 'renamed', 'managed'])(
  'leaves a %s sign-in account alone and spends the proof',
  async (kind) => {
    const { ask, confirm, fake } = world();
    await protectAccount(t.db, kind, org, email, fake);
    const proof = await ask();
    expect((await confirm(proof)).body).toEqual({ outcome: 'unavailable', email });
    expect((await people()).some((row) => row.email === email)).toBe(false);
    expect((await confirm(proof)).status).toBe(400);
  },
);

it('counts requests and checks at the public routes and returns a retry time', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_JOINS_PER_COMPANY', '1');
  vi.stubEnv('COMPANY_SIGN_UP_JOINS_PER_IP', '1');
  const { ask, send, confirm } = world();
  const proof = await ask();
  const refused = await send('other@example.test');
  expect(refused.status).toBe(429);
  expect(refused.headers['retry-after']).toBeDefined();
  const wrong = wrongFor(proof.code);
  for (let tries = 0; tries < 3; tries++) {
    expect((await confirm({ ...proof, code: wrong })).status).toBe(400);
  }
  expect((await confirm(proof)).status).toBe(429);
  expect(await people()).toEqual([]);
});

it('recognizes an invite issued after the request for an international domain', async () => {
  const domain = 'xn--bcher-kva.' + slug + '.example';
  await t.db.insert(schema.domainJoinDomains).values({ organisationId: org, domain });
  const { ask, confirm, fake, mailer } = world();
  const proof = await ask('ALEX@BÜCHER.' + slug + '.example');
  const address = 'alex@' + domain;
  expect(mailer.sent[0].to).toBe(address);
  await inviteAfterRequest(t.db, org, address);
  expect((await confirm(proof)).body).toEqual({ outcome: 'invite', email: address });
  expect(await people()).toHaveLength(1);
  expect(fake.asked).toEqual([]);
});
