import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { eq, inArray } from 'drizzle-orm';
import { type Express } from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { CompanySignInPass, CompanySignUpResponse, ErrorBody } from '@open-lms/contracts';
import { companyCount, getSetup, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { createApp } from '../../app.js';
import { loadPrincipal } from '../../auth/principal.js';
import { type RouteInfo } from '../../http/route.js';
import {
  type InvitedPerson,
  type PasswordChosen,
  type SignInAccounts,
} from '../../invites/accounts.js';
import { fakeMailer, type Mailer } from '../../mail/mailer.js';
import { buildApiDocument } from '../../openapi/document.js';
import {
  ADMIN,
  fakeHttp,
  ok,
  SETTINGS,
  tokenAnswer,
} from '../../sign-in-accounts/__tests__/fake-http.js';
import { giveToEveryCompany } from '../../sample-courses/give.js';
import { loadSampleCourses, type SampleCourses } from '../../sample-courses/settings.js';
import { readyCourse } from '../../sample-courses/__tests__/ready-course.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

const START = '/company-sign-up';
const CONFIRM = START + '/confirm';
const IP = '192.0.2.8';
const PASSWORD = 'a sample passphrase';
let t: OpenTestDb;
let mailer = fakeMailer();
let logs = captureLogs();
let accounts: SignInAccounts;
let company: { name: string; slug: string; email: string };
let chosen: InvitedPerson[];
let result: PasswordChosen | Error;
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  serial++;
  company = {
    name: 'Pine School',
    slug: 'pine-' + serial,
    email: 'team' + serial + '@example.test',
  };
  mailer = fakeMailer();
  logs = captureLogs();
  chosen = [];
  result = { ok: true };
  accounts = {
    ensureFor: () => Promise.resolve(),
    canSignIn: () => Promise.resolve(false),
    firstPassword: {
      stateOf: () => Promise.resolve('none'),
      choose: (person) => {
        chosen.push(person);
        return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
      },
    },
  };
});

function server(send: Mailer = mailer, sampleCourses?: SampleCourses) {
  return createApp({
    db: t.db,
    logger: createLogger({ service: 'test', destination: logs.stream }),
    invites: { mailer: send, accounts, webOrigin: 'https://learn.example.test' },
    sampleCourses,
  });
}

// Exercise Express, including request parsing and error handling, without a listening socket.
async function call(app: Express, path: string, data?: object, ip = IP, peer = '127.0.0.1') {
  const socket = new Socket();
  Object.defineProperty(socket, 'remoteAddress', { value: peer });
  const req = new IncomingMessage(socket);
  req.method = data ? 'POST' : 'GET';
  req.url = path;
  req.headers['x-forwarded-for'] = ip;
  if (data) {
    const json = Buffer.from(JSON.stringify(data));
    req.headers['content-type'] = 'application/json';
    req.headers['content-length'] = String(json.length);
    req.push(json);
  }
  req.push(null);
  const res = new ServerResponse(req);
  const body = await new Promise<unknown>((resolve) => {
    res.end = (chunk: unknown) => {
      resolve(JSON.parse(String(chunk)));
      res.emit('finish');
      return res;
    };
    app(req, res);
  });
  expect(res.getHeader('Cache-Control')).toBe('no-store');
  return { status: res.statusCode, body };
}

const routes = (app: Express) =>
  (app.locals.routes as RouteInfo[]).filter((r) => r.path.startsWith(START));

async function sent(app: Express, details = company) {
  const before = mailer.sent.length;
  const answer = await call(app, START, details);
  expect(answer.status).toBe(200);
  await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
  const { id } = CompanySignUpResponse.parse(answer.body);
  const code = /\b\d{6}\b/.exec(mailer.sent[before].text)?.[0];
  expect(code).toBeDefined();
  return { id, code: code!, password: PASSWORD };
}

const pending = (id: string) =>
  t.db.select().from(schema.companySignUps).where(eq(schema.companySignUps.id, id));
const companies = () =>
  t.db.select().from(schema.organisations).where(eq(schema.organisations.slug, company.slug));

it.each([undefined, 'false', '1', 'TRUE'])(
  'leaves every sign-up path unregistered with setting %s',
  async (flag) => {
    vi.stubEnv('COMPANY_SIGN_UP', flag);
    const app = server();
    expect(routes(app)).toEqual([]);
    expect(logs.lines()).toEqual([]);
    expect((await call(app, START)).status).toBe(404);
    expect((await call(app, CONFIRM, {})).status).toBe(404);
  },
);

it.each(['mail', 'addresses', 'accounts', 'lookup', 'limits'])(
  'disables sign-up with one warning for missing or invalid %s',
  (missing) => {
    if (missing === 'lookup') {
      delete accounts.canSignIn;
    }
    if (missing === 'addresses') {
      vi.stubEnv('COMPANY_ADDRESSES', 'false');
    }
    if (missing === 'accounts') {
      accounts = { ensureFor: () => Promise.resolve() };
    }
    if (missing === 'limits') {
      vi.stubEnv('COMPANY_SIGN_UP_CODE_TRIES', '6');
    }
    const app = server(missing === 'mail' ? { ...mailer, configured: false } : mailer);
    expect(routes(app)).toEqual([]);
    expect(logs.lines()).toMatchObject([
      { level: 40, msg: expect.stringContaining('COMPANY_SIGN_UP') },
    ]);
  },
);

it('exposes only public, documented routes and never takes a password in step one', async () => {
  const app = server();
  expect(routes(app).map((r) => r.access)).toEqual(Array(5).fill('public'));
  expect(buildApiDocument(routes(app)).problems).toEqual([]);
  expect(await call(app, START)).toEqual({
    status: 200,
    body: { enabled: true, passwordRequired: true },
  });
  expect((await call(app, START, { ...company, password: PASSWORD })).status).toBe(400);
  expect(mailer.sent).toHaveLength(0);
  expect(JSON.stringify(logs.lines())).not.toContain(PASSWORD);
});

it('answers identically for an existing person in any company, and mails them a code too', async () => {
  const app = server();
  const email = 'existing@example.test';
  await seedPerson(t.db, await seedOrganisation(t.db), {
    email,
    status: 'deactivated',
    deactivatedAt: new Date(),
  });
  const fresh = await call(app, START, company);
  const known = await call(app, START, { ...company, email: ' Existing@EXAMPLE.TEST ' });
  for (const answer of [fresh, known]) {
    expect(answer.status).toBe(200);
    expect(CompanySignUpResponse.parse(answer.body)).toEqual(answer.body);
  }
  expect(fresh.body).not.toEqual(known.body);
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
  const notice = mailer.sent.find((m) => m.to === email);
  expect(notice?.text).toContain('You already have an account');
  const code = /\b\d{6}\b/.exec(notice?.text ?? '')?.[0];
  expect(code).toBeDefined();
  // Even the right code never makes a company or sets a password for them.
  const id = CompanySignUpResponse.parse(known.body).id;
  expect((await call(app, CONFIRM, { id, code, password: PASSWORD })).status).toBe(400);
  expect(chosen).toHaveLength(0);
});

it.each([
  ['accounts stay in one LMS', {}, false],
  ['they can have several', { COMPANY_SHARED_ACCOUNTS: 'true' }, true],
  [
    'nobody makes a second',
    { COMPANY_SHARED_ACCOUNTS: 'true', COMPANY_SIGN_UP_MORE: 'off' },
    false,
  ],
])('names the new LMS in the mail to someone who has one: %s', async (_when, settings, named) => {
  for (const [name, value] of Object.entries(settings)) {
    vi.stubEnv(name, value);
  }
  await seedPerson(t.db, await seedOrganisation(t.db), { email: company.email });
  expect((await call(server(), START, company)).status).toBe(200);
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
  expect(mailer.sent[0].text).toContain('You already have an account');
  expect(mailer.sent[0].text.includes('also makes Pine School')).toBe(named);
});

it('names the new LMS in the mail to someone whose account has none yet', async () => {
  accounts = {
    ...accounts,
    canSignIn: () => Promise.resolve(true),
    passFor: () => Promise.resolve(undefined),
  };
  expect((await call(server(), START, company)).status).toBe(200);
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
  expect(mailer.sent[0].text).toContain('also makes Pine School');
});

it('keeps the same public answer but sends no sign-up mail to a closed company', async () => {
  const app = server();
  const [closed, open] = await t.db
    .insert(schema.organisations)
    .values([{ name: 'Cedar School', closedAt: new Date() }, { name: 'Birch School' }])
    .returning();
  const closedEmail = 'team@cedar.example.test';
  const openEmail = 'team@birch.example.test';
  await seedPerson(t.db, closed.id, { email: closedEmail });
  await seedPerson(t.db, open.id, { email: openEmail });
  // The public response comes before delivery. Wait for the later request's mail to arrive.
  for (const email of [closedEmail.toUpperCase(), openEmail]) {
    const answer = await call(app, START, { ...company, email });
    expect(answer.status).toBe(200);
    expect(CompanySignUpResponse.parse(answer.body)).toEqual(answer.body);
  }
  await vi.waitFor(() => expect(mailer.sent.map((mail) => mail.to)).toContain(openEmail));
  expect(mailer.sent.map((mail) => mail.to)).toEqual([openEmail]);
  expect(mailer.sent[0].text).toMatch(/\b\d{6}\b/);
  expect(chosen).toHaveLength(0);
});

it('never waits for the mail server, whether or not the email is known', async () => {
  const { promise, resolve } = Promise.withResolvers<{ outcome: 'sent' }>();
  const app = server({ configured: true, send: () => promise });
  const email = 'known@example.test';
  await seedPerson(t.db, await seedOrganisation(t.db), { email });
  try {
    for (const address of [email, company.email]) {
      const res = await call(app, START, { ...company, email: address });
      expect(res.status).toBe(200);
    }
  } finally {
    resolve({ outcome: 'sent' });
  }
});

it('shows the next free address both before sending and if taken while the code is in the mail', async () => {
  const app = server();
  const body = await sent(app);
  await t.db.insert(schema.organisations).values({ name: 'Another school', slug: company.slug });
  const slug = company.slug + '-2';
  expect(await call(app, START + '/address?slug=' + company.slug)).toEqual({
    status: 200,
    body: { slug },
  });
  expect((await call(app, START + '/address?slug=admin')).status).toBe(400);
  for (const answer of [await call(app, START, company), await call(app, CONFIRM, body)]) {
    expect(answer.status).toBe(409);
    expect(ErrorBody.parse(answer.body).error.details).toEqual([
      { path: 'body.slug', message: slug },
    ]);
  }
  expect(mailer.sent).toHaveLength(1);
  expect(chosen).toHaveLength(0);
});

it('keeps the first code valid when another browser starts with the same email', async () => {
  const app = server();
  const { id, code } = await sent(app);
  const other = { name: 'Elm School', slug: 'elm-school', email: company.email };
  const second = await call(app, START, other, '192.0.2.9');
  expect(second.status).toBe(200);
  expect(CompanySignUpResponse.parse(second.body).id).not.toBe(id);

  const checked = await call(app, START + '/check', { id, code });
  expect(checked).toMatchObject({ status: 200, body: { proof: expect.any(String) } });
});

it('lets each code work with its own request after a resend', async () => {
  const app = server();
  const first = await sent(app);
  const resend = await sent(app);
  expect(resend.id).not.toBe(first.id);
  for (const { id, code } of [first, resend]) {
    expect(await call(app, START + '/check', { id, code })).toMatchObject({
      status: 200,
      body: { proof: expect.any(String) },
    });
  }
});

it('locks out five wrong guesses across instances and checks expiry', async () => {
  const app = server();
  const body = await sent(app);
  const wrong = body.code === '100000' ? '200000' : '100000';
  for (let i = 0; i < 5; i++) {
    expect((await call(app, CONFIRM, { ...body, code: wrong })).status).toBe(400);
  }
  expect(await pending(body.id)).toMatchObject([{ tries: 5 }]);
  expect((await call(server(), CONFIRM, body)).status).toBe(400);
  const next = await sent(app);
  await t.db
    .update(schema.companySignUps)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.companySignUps.id, next.id));
  expect((await call(app, CONFIRM, next)).status).toBe(400);
  expect(chosen).toHaveLength(0);
});

it('creates one company and account when different requests for the same email confirm at once', async () => {
  const app = server();
  const first = await sent(app);
  const otherSlug = company.slug + '-other';
  const other = await sent(app, { ...company, slug: otherSlug });
  expect(await pending(first.id)).toHaveLength(1);
  expect(await pending(other.id)).toHaveLength(1);
  const requests = [first, other];
  const results = await Promise.all(requests.map((body) => call(app, CONFIRM, body)));
  expect(results.map(({ status }) => status).sort()).toEqual([200, 400]);
  expect(chosen).toHaveLength(1);
  const made = await t.db
    .select()
    .from(schema.organisations)
    .where(inArray(schema.organisations.slug, [company.slug, otherSlug]));
  expect(made).toMatchObject([{ id: chosen[0].organisationId }]);
  const people = await t.db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, company.email));
  expect(people).toMatchObject([
    { id: chosen[0].personId, organisationId: chosen[0].organisationId },
  ]);
  const loser = requests[results.findIndex(({ status }) => status === 400)];
  expect(await pending(loser.id)).toEqual([]);
});

it('creates one company on simultaneous confirmations and signs the new IT admin straight in', async () => {
  const app = server();
  const body = await sent(app);
  const confirm = () => call(app, CONFIRM, body);
  expect((await Promise.all([confirm(), confirm()])).map((res) => res.status).sort()).toEqual([
    200, 400,
  ]);
  expect(chosen).toEqual([
    {
      email: company.email,
      personId: expect.any(String),
      organisationId: expect.any(String),
      secondStep: true,
      mailboxProven: true,
      name: expect.any(Object),
    },
  ]);
  const { organisationId, personId } = chosen[0];
  expect(await pending(body.id)).toMatchObject([{ organisationId, personId }]);
  expect(await companies()).toHaveLength(1);
  expect(await getSetup(t.db, organisationId)).toMatchObject({
    choices: null,
    completedAt: null,
  });
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
  const person = await loadPrincipal(t.db, {
    subject: crypto.randomUUID(),
    email: company.email,
    emailVerified: true,
  });
  expect(person).toMatchObject({ organisationId, id: personId, roles: ['it_admin'] });
  expect(JSON.stringify(await pending(body.id))).not.toContain(PASSWORD);
  expect(JSON.stringify(logs.lines())).not.toContain(PASSWORD);
});

it('returns a pass once for the confirmed Keycloak user and keeps it out of storage and logs', async () => {
  const user = { id: 'new-admin', email: company.email };
  const waiting = [ok([user]), ok([]), ok([]), ok([{ name: SETTINGS.adminRole }])];
  const { http } = fakeHttp(
    tokenAnswer(),
    ok([]), // Sending the code
    ok([]), // Checking the account on confirmation
    ok([]), // Looking again before creation
    { ...ok(undefined, 201), location: `${ADMIN}/users/${user.id}` },
    ...waiting, // Assigning the role for MFA
    ...waiting, // Checking again before setting a password
    ok(undefined, 204),
  );
  accounts = keycloakAccounts(SETTINGS, { http, log: () => undefined });
  const app = server();
  const body = await sent(app);
  const result = await call(app, CONFIRM, body);
  expect(result).toEqual({ status: 200, body: { ok: true, signInPass: expect.any(String) } });
  const pass = CompanySignInPass.parse((result.body as { signInPass: string }).signInPass);
  expect(Buffer.from(pass.split('.')[0], 'base64url').toString()).toBe(user.id);
  expect(JSON.stringify(await pending(body.id))).not.toContain(pass);
  expect(JSON.stringify(logs.lines())).not.toContain(pass);
  const replay = await call(app, CONFIRM, body);
  expect(replay.status).toBe(400);
  expect(replay.body).not.toHaveProperty('signInPass');
});

it('falls back to ordinary sign-in if issuing a pass fails after the company was created', async () => {
  const app = server();
  const body = await sent(app);
  result = {
    ok: true,
    issueSignInPass: () => {
      throw new Error('sample signer error');
    },
  };
  expect(await call(app, CONFIRM, body)).toEqual({ status: 200, body: { ok: true } });
  expect(await companies()).toHaveLength(1);
  expect(JSON.stringify(logs.lines())).not.toContain('sample signer error');
});

it('keeps the code on a sign-in failure and password refusal without logging an exception or creating twice', async () => {
  const app = server();
  const body = await sent(app);
  result = new Error(PASSWORD);
  expect((await call(app, CONFIRM, body)).status).toBe(503);
  result = { ok: false, refused: 'rules', rule: PASSWORD };
  const refused = await call(app, CONFIRM, body);
  expect(ErrorBody.parse(refused.body).error.details?.[0].path).toBe('body.password');
  expect(JSON.stringify(refused)).not.toContain(PASSWORD);
  expect(await companies()).toEqual([]);
  result = { ok: true };
  expect(await call(app, CONFIRM, { ...body, password: 'a different sample phrase' })).toEqual({
    status: 200,
    body: { ok: true },
  });
  expect(await companies()).toHaveLength(1);
  expect(JSON.stringify(logs.lines())).not.toContain(PASSWORD);
});

it('keeps mail budgets separate by client and by normalized address', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_MAILS_PER_EMAIL', '1');
  vi.stubEnv('COMPANY_SIGN_UP_MAILS_PER_IP', '1');
  const app = server();
  const other = { ...company, email: 'other@example.test' };
  expect((await call(app, START, company)).status).toBe(200);
  expect((await call(app, START, other)).status).toBe(429);
  expect(
    (await call(app, START, { ...company, email: company.email.toUpperCase() }, '192.0.2.9'))
      .status,
  ).toBe(429);
  expect((await call(app, START, other, '192.0.2.10')).status).toBe(200);
});

it('applies a shared mail ceiling only by explicit setting, and logs why mail stopped', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_MAILS_TOTAL', '1');
  const app = server();
  await sent(app);
  expect(
    (await call(app, START, { ...company, email: 'new@example.test' }, '192.0.2.11')).status,
  ).toBe(429);
  expect(JSON.stringify(logs.lines())).toContain('COMPANY_SIGN_UP_MAILS_TOTAL');
});

it('says who has an account in the mail if the sign-in server knows a usable account before its first LMS visit', async () => {
  accounts.canSignIn = async (email) => email === company.email;
  const answer = await call(server(), START, company);
  expect(answer.status).toBe(200);
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
  expect(mailer.sent[0].text).toContain('You already have an account');
  expect(mailer.sent[0].text).toMatch(/\b\d{6}\b/);
});

it('logs a failed delivery without the mail contents and returns the usual response', async () => {
  const app = server({
    configured: true,
    send: async (mail) => {
      throw new Error(mail.to + ' ' + mail.text);
    },
  });
  const answer = await call(app, START, company);
  expect(answer.status).toBe(200);
  expect(CompanySignUpResponse.parse(answer.body)).toEqual(answer.body);
  await vi.waitFor(() => expect(JSON.stringify(logs.lines())).toContain('mail could not be sent'));
  const log = JSON.stringify(logs.lines());
  expect(log).not.toContain(company.email);
  expect(log).not.toContain(company.name);
  expect(log).not.toContain('Your sign-up code');
});

it('applies the configured company cap before any account is made', async () => {
  await seedOrganisation(t.db);
  vi.stubEnv('COMPANY_SIGN_UP_MAX_COMPANIES', '1');
  const app = server();
  const answer = await call(app, CONFIRM, await sent(app));
  expect(answer.status).toBe(409);
  expect(ErrorBody.parse(answer.body).error.details).toEqual([
    { path: 'companies', message: 'full' },
  ]);
  expect(await companies()).toEqual([]);
  expect(chosen).toHaveLength(0);
});

const aboutTheLimit = () =>
  logs.lines().filter(({ setting }) => setting === 'COMPANY_SIGN_UP_MAX_COMPANIES');

it('warns of the company limit once a company is made, never for one that was rolled back', async () => {
  for (let made = 0; made < 5; made += 1) {
    await seedOrganisation(t.db);
  }
  const limit = (await companyCount(t.db)) + 1;
  vi.stubEnv('COMPANY_SIGN_UP_MAX_COMPANIES', String(limit));
  const app = server();
  const body = await sent(app);
  const atStart = { level: 40, msg: 'companies near the limit', companies: limit - 1, limit };
  await vi.waitFor(() => expect(aboutTheLimit()).toMatchObject([atStart]));

  result = new Error('the sign-in server is down');
  expect((await call(app, CONFIRM, body)).status).toBeGreaterThanOrEqual(400);
  expect(aboutTheLimit()).toHaveLength(1);

  result = { ok: true };
  expect((await call(app, CONFIRM, body)).status).toBe(200);
  expect(aboutTheLimit()).toMatchObject([
    atStart,
    {
      level: 40,
      msg: 'company limit reached, no new company can be made',
      companies: limit,
      limit,
    },
  ]);
  const said = JSON.stringify(aboutTheLimit());
  expect(said).not.toContain(company.name);
  expect(said).not.toContain(company.slug);
});

const coursesOf = (organisationId: string) =>
  t.db.select().from(schema.courses).where(eq(schema.courses.organisationId, organisationId));

it('gives a new company the ready courses before the first sign-in', async () => {
  const app = server(mailer, [readyCourse('Fire'), readyCourse('Water')]);
  expect((await call(app, CONFIRM, await sent(app))).status).toBe(200);
  const [made] = await companies();
  expect(made.readyCourses).toHaveLength(2);
  expect((await coursesOf(made.id)).map(({ title }) => title).sort()).toEqual(['Fire', 'Water']);
  const others = await t.db.select().from(schema.courses);
  expect(others.every(({ organisationId }) => organisationId === made.id)).toBe(true);
});

it.each([
  ['the address it took', () => company.slug],
  ['another company', () => crypto.randomUUID()],
])('gives a new company no course that names %s', async (_what, named) => {
  const others = { ...readyCourse('Water'), onlyFor: [named()] };
  const app = server(mailer, [readyCourse('Fire'), others]);
  expect((await call(app, CONFIRM, await sent(app))).status).toBe(200);
  const [made] = await companies();
  expect((await coursesOf(made.id)).map(({ title }) => title)).toEqual(['Fire']);
});

it('completes the sign-up when the courses cannot be added, and they are added later', async () => {
  const app = server(mailer, [readyCourse('Fire'), readyCourse('')]);
  expect((await call(app, CONFIRM, await sent(app))).status).toBe(200);
  const [made] = await companies();
  expect(await coursesOf(made.id)).toEqual([]);
  expect(logs.lines()).toContainEqual(
    expect.objectContaining({
      msg: expect.stringContaining('ready-made content'),
      organisationId: made.id,
    }),
  );
  await giveToEveryCompany(t.db, [readyCourse('Fire')], () => undefined);
  expect(await coursesOf(made.id)).toMatchObject([{ title: 'Fire' }]);
});

it('adds nothing at sign-up when the file cannot be used', async () => {
  const env = { LMS_SAMPLE_COURSE_FILE: 'no-such-file.json' };
  const app = server(mailer, await loadSampleCourses(env, () => undefined));
  expect((await call(app, CONFIRM, await sent(app))).status).toBe(200);
  const [made] = await companies();
  expect(made.readyCourses).toEqual([]);
  expect(await coursesOf(made.id)).toEqual([]);
});
