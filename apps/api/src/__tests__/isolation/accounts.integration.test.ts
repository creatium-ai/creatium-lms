import { eq } from 'drizzle-orm';
import { type JWTPayload } from 'jose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { createApp, type AppOptions } from '../../app.js';
import { loadAssistantPrincipal } from '../../auth/principal.js';
import { type SignInAccounts } from '../../invites/accounts.js';
import { hashOf } from '../../invites/link.js';
import { fakeMailer } from '../../mail/mailer.js';
import { startSignIn, type SignIn } from '../sign-in.js';

// One sign-in account that is a person in more than one company. Whatever a request says about
// companies, it may only ever reach the one the account belongs to and the page was made for.

let t: OpenTestDb;
let signIn: SignIn;
let app: ReturnType<typeof createApp>;
let serial = 0;

const accounts: SignInAccounts = {
  ensureFor: () => Promise.resolve(),
  canSignIn: () => Promise.resolve(false),
  firstPassword: {
    stateOf: () => Promise.resolve('none'),
    choose: () => Promise.resolve({ ok: true }),
  },
};

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(() => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  app = open();
});
afterEach(() => vi.unstubAllEnvs());

const open = (more: AppOptions = {}) =>
  createApp({
    ...more,
    db: t.db,
    authenticate: signIn.authenticate,
    invites: { mailer: fakeMailer(), accounts, webOrigin: 'https://learn.example.test' },
  });

interface Says {
  opened?: string;
  page?: string;
  invite?: string;
}

async function call(claims: JWTPayload, line: string, says: Says = {}, body?: object) {
  const [method, path] = line.split(' ');
  const sent = request(app)[method.toLowerCase() as 'get'](path);
  sent.set('authorization', `Bearer ${await signIn.idp.token(claims)}`);
  const headers = {
    [COMPANY_HEADERS.open]: says.opened,
    [COMPANY_HEADERS.page]: says.page,
    [COMPANY_HEADERS.invite]: says.invite,
  };
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined) {
      sent.set(name, value);
    }
  }
  const { status, body: answer } = await sent.send(body);
  return { status, body: answer, code: answer?.error?.code as string | undefined };
}

const give = (organisationId: string, userId: string, role: string) =>
  t.db.insert(schema.roleAssignments).values({ organisationId, userId, role });

/** An account that is an admin in the first company and a learner in the second. */
async function twoCompanies() {
  serial += 1;
  const claims = { sub: `shared-${serial}`, email: `shared${serial}@example.test` };
  const [first, second] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  const join = (org: string, day: number) =>
    seedPerson(t.db, org, {
      externalId: claims.sub,
      email: claims.email,
      status: 'active',
      linkedAt: new Date(Date.UTC(2026, 0, day)),
    });
  const [inFirst, inSecond] = [await join(first, 1), await join(second, 2)];
  await give(first, inFirst, 'it_admin');
  return { claims, first, second, inFirst, inSecond };
}

const RENAME = 'PUT /me/name';
const NAME = { displayName: 'Grace' };
const nameOf = async (id: string) => {
  const [row] = await t.db.select().from(schema.users).where(eq(schema.users.id, id));
  return row.displayName;
};

describe('the company of a request', () => {
  it('is the one last opened, with the roles held there and no other', async () => {
    const { claims, first, second } = await twoCompanies();
    const inFirst = await call(claims, 'GET /me', { opened: first });
    expect(inFirst.body).toMatchObject({ organisationId: first, roles: ['it_admin'] });
    const inSecond = await call(claims, 'GET /me', { opened: second });
    expect(inSecond.body).toMatchObject({ organisationId: second, roles: [], permissions: [] });
    // Being an admin elsewhere opens nothing here.
    expect((await call(claims, 'GET /people', { opened: second })).code).toBe('forbidden');
  });

  it('is never one the account does not belong to, whatever the request says', async () => {
    const { claims, first } = await twoCompanies();
    const stranger = await seedOrganisation(t.db);
    const { status, body } = await call(claims, 'GET /me', { opened: stranger });
    expect([status, body.organisationId]).toEqual([200, first]);
    expect((await call(claims, 'GET /me', { opened: stranger, page: stranger })).code).toBe(
      'company_changed',
    );
  });

  it('is asked of the database again each time, so leaving works at once', async () => {
    const { claims, first, second, inSecond } = await twoCompanies();
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, inSecond));
    const { body } = await call(claims, 'GET /me', { opened: second });
    expect(body.organisationId).toBe(first);
    expect((await call(claims, 'GET /me', { opened: second, page: second })).status).toBe(409);
  });

  it('says that there are more, and nothing about which', async () => {
    const { claims, first, second } = await twoCompanies();
    const { body } = await call(claims, 'GET /me', { opened: first });
    expect(body.manyLms).toBe(true);
    expect(JSON.stringify(body)).not.toContain(second);
    expect(body).not.toHaveProperty('elsewhere');
  });
});

describe('a page left open in another tab', () => {
  it('can neither write to nor read from the company opened since', async () => {
    const { claims, first, second, inFirst, inSecond } = await twoCompanies();
    const old = { opened: second, page: first };
    expect(await call(claims, RENAME, old, NAME)).toMatchObject({
      status: 409,
      code: 'company_changed',
    });
    expect((await call(claims, 'GET /me', old)).code).toBe('company_changed');
    expect([await nameOf(inFirst), await nameOf(inSecond)]).toEqual([null, null]);
  });

  it('is refused a write when it does not say which company it is of', async () => {
    const { claims, second, inSecond } = await twoCompanies();
    expect((await call(claims, RENAME, { opened: second }, NAME)).code).toBe('company_changed');
    expect(await nameOf(inSecond)).toBeNull();
  });

  it('works on in the company it was made for', async () => {
    const { claims, second, inFirst, inSecond } = await twoCompanies();
    const right = { opened: second, page: second };
    expect((await call(claims, RENAME, right, NAME)).status).toBeLessThan(300);
    expect([await nameOf(inFirst), await nameOf(inSecond)]).toEqual([null, 'Grace']);
  });

  it('is not asked of an account that has one company', async () => {
    const org = await seedOrganisation(t.db);
    const id = await seedPerson(t.db, org, { externalId: 'alone', status: 'active' });
    expect((await call({ sub: 'alone' }, RENAME, {}, NAME)).status).toBeLessThan(300);
    expect(await nameOf(id)).toBe('Grace');
  });
});

describe('a sign-in that is not for every company', () => {
  it("through one company's own service opens the first company only", async () => {
    const { claims, first, second } = await twoCompanies();
    const school = { ...claims, saml_idp: 'a-school' };
    expect((await call(school, 'GET /me', { opened: second })).body.organisationId).toBe(first);
    const { body } = await call(school, 'GET /me/lms');
    expect(body.items.map(({ id }: { id: string }) => id)).toEqual([first]);
    expect(body.canCreate).toBe(false);
    const made = await call(school, 'POST /me/lms', { page: first }, lms());
    expect(made.code).toBe('forbidden');
  });

  it('by an assistant is for the first company, and ends with it', async () => {
    const { claims, first, inFirst } = await twoCompanies();
    await t.db
      .insert(schema.mcpSettings)
      .values({
        version: 1,
        organisationId: first,
        enabled: true,
        claude: true,
        chatgpt: true,
      })
      .onConflictDoNothing();
    const token = {
      subject: claims.sub,
      email: claims.email,
      emailVerified: true,
      assistantClient: 'claude' as const,
    };
    expect((await loadAssistantPrincipal(t.db, token)).organisationId).toBe(first);
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, inFirst));
    await expect(loadAssistantPrincipal(t.db, token)).rejects.toMatchObject({
      code: 'deactivated',
    });
  });
});

describe('an invite', () => {
  const invite = async (email: string) => {
    const org = await seedOrganisation(t.db);
    const userId = await seedPerson(t.db, org, { email });
    const secret = `Link-${crypto.randomUUID()}`;
    await t.db.insert(schema.personInvites).values({
      organisationId: org,
      userId,
      tokenHash: hashOf(secret),
      expiresAt: new Date(Date.now() + 3_600_000),
      lastSentAt: new Date(),
    });
    return { org, userId, secret };
  };

  it('adds the company to the account that has the invited, proven email', async () => {
    const { claims, first } = await twoCompanies();
    const { org, secret } = await invite(claims.email);
    // Signing in alone never adds it: an admin could otherwise pull any account in.
    expect((await call(claims, 'GET /me')).body.organisationId).toBe(first);
    const { body } = await call(claims, 'GET /me', { invite: secret });
    expect(body.organisationId).toBe(org);
    expect((await call(claims, 'GET /me', { opened: org })).body.organisationId).toBe(org);
  });

  it.each([
    ['another email', { email: 'someone-else@example.test' }],
    ['an email nobody proved', { email_verified: false }],
    ["a sign-in one company's own service vouches for", { saml_idp: 'a-school' }],
  ])('adds nothing for %s', async (_case, wrong) => {
    const { claims, first } = await twoCompanies();
    const { secret, userId } = await invite(claims.email);
    const { body } = await call({ ...claims, ...wrong }, 'GET /me', { invite: secret });
    expect(body.organisationId).toBe(first);
    const [row] = await t.db.select().from(schema.users).where(eq(schema.users.id, userId));
    expect(row.externalId).toBeNull();
  });

  it('adds nothing on an install where companies do not sign themselves up', async () => {
    const { claims, first } = await twoCompanies();
    const { secret } = await invite(claims.email);
    vi.stubEnv('COMPANY_SIGN_UP', 'false');
    expect((await call(claims, 'GET /me', { invite: secret })).body.organisationId).toBe(first);
  });

  it('answers an admin the same for an email that has an account elsewhere', async () => {
    const { claims, first } = await twoCompanies();
    const other = await twoCompanies();
    const ask = async (email: string) => {
      const says = { opened: first, page: first };
      const { status, body } = await call(claims, 'POST /invites', says, { emails: [email] });
      const text = JSON.stringify(body).replaceAll(email, 'them');
      return { status, text: text.replace(/[\da-f]{8}-[\da-f-]{27}|\d{4}-[\d-]+T[\d:.]+Z/g, 'x') };
    };
    const known = await ask(other.claims.email);
    expect(known).toEqual(await ask('nobody-yet@example.test'));
    expect(known.status).toBeLessThan(300);
  });
});

const lms = (given: object = {}) => ({ name: 'Pine School', slug: `pine-${++serial}`, ...given });

describe('making another LMS', () => {
  it('makes the caller its admin, and says it is theirs in the list', async () => {
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    const body = lms({ look: { mainColor: '#224466', accentColor: '#EBB136' } });
    const made = await call(claims, 'POST /me/lms', page, body);
    expect(made).toMatchObject({ status: 201, body: { id: expect.any(String) } });

    const me = await call(claims, 'GET /me', { opened: made.body.id });
    expect(me.body).toMatchObject({ organisationId: made.body.id, roles: ['it_admin'] });
    const { items, canCreate } = (await call(claims, 'GET /me/lms', page)).body;
    expect(canCreate).toBe(true);
    expect(items).toHaveLength(3);
    expect(items.filter(({ open: is }: { open: boolean }) => is)).toMatchObject([{ id: first }]);
  });

  it('gives the new LMS, and no other, what every company starts with', async () => {
    const given: string[] = [];
    app = open({
      onLmsMade: async (_db, organisationId) => {
        given.push(organisationId);
      },
    });
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    const made = await call(claims, 'POST /me/lms', page, lms());
    await call(claims, 'POST /me/lms', page, { ...lms(), slug: 'no' });
    expect(given).toEqual([made.body.id]);
  });

  it('is for an admin of an LMS they have, in whichever they are now', async () => {
    const { claims, second } = await twoCompanies();
    const page = { opened: second, page: second };
    expect((await call(claims, 'POST /me/lms', page, lms())).status).toBe(201);

    const org = await seedOrganisation(t.db);
    const learner = { sub: `learner-${++serial}`, email: `learner${serial}@example.test` };
    await seedPerson(t.db, org, { externalId: learner.sub, email: learner.email });
    expect((await call(learner, 'GET /me')).body).not.toHaveProperty('manyLms');
    expect((await call(learner, 'POST /me/lms', {}, lms())).code).toBe('forbidden');
  });

  it('is not for a person who only reads an LMS', async () => {
    const org = await seedOrganisation(t.db);
    const auditor = { sub: `auditor-${++serial}`, email: `auditor${serial}@example.test` };
    const person = await seedPerson(t.db, org, { externalId: auditor.sub, email: auditor.email });
    await give(org, person, 'auditor');
    expect((await call(auditor, 'POST /me/lms', { page: org }, lms())).code).toBe('forbidden');
  });

  it('needs the one-time code wherever admins need one', async () => {
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    expect((await call(claims, 'POST /me/lms', page, lms())).code).toBe('forbidden');
    const proven = { ...claims, amr: ['pwd', 'otp'] };
    expect((await call(proven, 'POST /me/lms', page, lms())).status).toBe(201);
  });

  it('stops at the most per account, and tells a taken address apart', async () => {
    vi.stubEnv('COMPANY_SIGN_UP_MAX_PER_ACCOUNT', '1');
    app = open();
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    const body = lms();
    expect((await call(claims, 'POST /me/lms', page, body)).status).toBe(201);
    const again = await call(claims, 'POST /me/lms', page, lms());
    expect(again).toMatchObject({ status: 409, code: 'conflict' });
    expect(JSON.stringify(again.body)).toContain('account_limit');

    const other = await twoCompanies();
    const there = { opened: other.first, page: other.first };
    const taken = await call(other.claims, 'POST /me/lms', there, { ...lms(), slug: body.slug });
    expect(taken.status).toBe(409);
    expect(JSON.stringify(taken.body)).toContain('body.slug');
  });

  it.each([
    ['COMPANY_SIGN_UP', 'false'],
    ['COMPANY_SIGN_UP_MORE', 'off'],
  ])('is off with %s=%s', async (name, value) => {
    vi.stubEnv(name, value);
    app = open();
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    expect((await call(claims, 'GET /me/lms', page)).body.canCreate).toBe(false);
    expect((await call(claims, 'POST /me/lms', page, lms())).code).toBe('forbidden');
  });
});

describe('the list of LMSs in a profile', () => {
  type Listed = { id: string; roles: string[]; unitRoles: string[] };
  const listed = async (claims: JWTPayload, says: Says) =>
    (await call(claims, 'GET /me/lms', says)).body.items as Listed[];

  it('names the role held in each, whichever is open', async () => {
    const { claims, first, second, inSecond } = await twoCompanies();
    await give(second, inSecond, 'author');
    for (const opened of [first, second]) {
      const roles = (await listed(claims, { opened })).map((one) => [one.id, one.roles]);
      expect(Object.fromEntries(roles)).toEqual({ [first]: ['it_admin'], [second]: ['author'] });
    }
  });

  it("never shows another account's, nor anyone else in the same ones", async () => {
    const mine = await twoCompanies();
    const theirs = await twoCompanies();
    const colleague = await signIn.caller(mine.first, 'manager');
    const items = await listed(mine.claims, { opened: theirs.first });
    expect(items.map(({ id }) => id).sort()).toEqual([mine.first, mine.second].sort());
    const text = JSON.stringify(items);
    for (const other of [theirs.first, theirs.second, colleague.userId, 'manager', '@']) {
      expect(text).not.toContain(other);
    }
  });

  it('leaves out a membership that was switched off, and a closed LMS', async () => {
    const { claims, first, inSecond } = await twoCompanies();
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, inSecond));
    expect((await listed(claims, {})).map(({ id }) => id)).toEqual([first]);

    const other = await twoCompanies();
    await t.db
      .update(schema.organisations)
      .set({ closedAt: new Date() })
      .where(eq(schema.organisations.id, other.first));
    expect((await listed(other.claims, {})).map(({ id }) => id)).toEqual([other.second]);
  });

  it.each(['PUT', 'PATCH', 'POST', 'DELETE'])(
    'takes no role from the person by %s',
    async (method) => {
      const { claims, first, second, inSecond } = await twoCompanies();
      const says = { opened: second, page: second };
      const body = { id: second, role: 'it_admin', roles: ['it_admin'] };
      const ways = [
        '/me/lms',
        `/people/${inSecond}/roles/it_admin`,
        `/people/${inSecond}/unit-roles`,
      ];
      // Being an admin of the first one does not help in the second.
      for (const path of ways) {
        const { status } = await call(claims, `${method} ${path}`, says, body);
        expect(status).toBeGreaterThanOrEqual(400);
      }
      const roles = (await listed(claims, { opened: first })).map((one) => [one.id, one.roles]);
      expect(Object.fromEntries(roles)).toEqual({ [first]: ['it_admin'], [second]: [] });
    },
  );
});

describe('an admin of one company', () => {
  it('deactivates the person there, and nowhere else', async () => {
    const { claims, first, second, inFirst } = await twoCompanies();
    const boss = await signIn.caller(first, 'it_admin');
    const res = await request(app)
      .post(`/people/${inFirst}/deactivate`)
      .set('authorization', `Bearer ${boss.token}`);
    expect(res.status).toBeLessThan(300);
    const { status, body } = await call(claims, 'GET /me', { opened: first });
    expect([status, body.organisationId]).toEqual([200, second]);
  });
});
