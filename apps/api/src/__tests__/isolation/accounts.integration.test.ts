import { eq } from 'drizzle-orm';
import { type JWTPayload } from 'jose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { companyCount, keepAccountsOf, schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { createApp, type AppOptions } from '../../app.js';
import { loadAssistantPrincipal, loadPrincipal } from '../../auth/principal.js';
import { type SignInAccounts } from '../../invites/accounts.js';
import { hashOf } from '../../invites/link.js';
import { fakeMailer } from '../../mail/mailer.js';
import { readyCourse } from '../../sample-courses/__tests__/ready-course.js';
import { startSignIn, type SignIn } from '../sign-in.js';

// One sign-in account that is a person in more than one company. Whatever a request says about
// companies, it may only ever reach the one the account belongs to and the page was made for.

let t: OpenTestDb;
let signIn: SignIn;
let app: ReturnType<typeof createApp>;
/** The services and directories an account is tied to at the sign-in server, by its subject. */
const tied = new Map<string, string[] | undefined>();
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
  signIn = await startSignIn(t.db, ({ subject }) => Promise.resolve(tied.get(subject) ?? []));
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(() => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'true');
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

const TIED_TO_NOBODY = () => Promise.resolve([]);

// What the realm says in every token of the web app: an outside service would be named.
const REPORTED = { sign_in_service_reported: true };
/** Gives a company its own sign-in service, and says how a sign-in through it looks. */
async function serviceOf(organisationId: string) {
  const alias = `sso-${++serial}`;
  await t.db.insert(schema.signInServices).values({ alias, organisationId });
  return { saml_idp: alias };
}

const allowAssistants = (organisationId: string) =>
  t.db
    .insert(schema.mcpSettings)
    .values({ version: 1, organisationId, enabled: true, claude: true, chatgpt: true })
    .onConflictDoNothing();

async function call(claims: JWTPayload, line: string, says: Says = {}, body?: object) {
  const [method, path] = line.split(' ');
  const sent = request(app)[method.toLowerCase() as 'get'](path);
  sent.set('authorization', `Bearer ${await signIn.idp.token({ ...REPORTED, ...claims })}`);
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

async function oneCompany() {
  const claims = { sub: `one-${++serial}`, email: `one${serial}@example.test` };
  const first = await seedOrganisation(t.db);
  const { sub: externalId, email } = claims;
  const id = await seedPerson(t.db, first, { externalId, email, status: 'active' });
  await give(first, id, 'it_admin');
  return { claims, first };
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

it('one account has an active course of its own in each company', async () => {
  const { claims, first, second, inFirst, inSecond } = await twoCompanies();
  const enrolled = async (organisationId: string, userId: string) => {
    const courseId = await seedCourse(t.db, organisationId);
    await t.db.insert(schema.enrolments).values({ organisationId, userId, courseId });
    return courseId;
  };
  const [mineInFirst, mineInSecond] = [
    await enrolled(first, inFirst),
    await enrolled(second, inSecond),
  ];
  const pick = (org: string, courseId: string) =>
    call(claims, 'PUT /me/active-course', { opened: org, page: org }, { courseId });
  const active = async (org: string) =>
    (await call(claims, 'GET /me/courses', { opened: org })).body.activeCourseId;

  expect((await pick(first, mineInFirst)).status).toBe(200);
  expect([await active(first), await active(second)]).toEqual([mineInFirst, null]);
  expect((await pick(second, mineInFirst)).code).toBe('not_found');
  expect((await pick(second, mineInSecond)).status).toBe(200);
  expect([await active(first), await active(second)]).toEqual([mineInFirst, mineInSecond]);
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
  it("through a company's own service opens that company and no other", async () => {
    const { claims, first, second } = await twoCompanies();
    const sso = { ...claims, ...(await serviceOf(second)) };
    for (const opened of [first, second, undefined]) {
      const { body } = await call(sso, 'GET /me', { opened });
      expect(body).toMatchObject({ organisationId: second, roles: [], permissions: [] });
      expect(body).not.toHaveProperty('manyLms');
    }
    expect((await call(sso, 'GET /people', { opened: first, page: first })).status).toBe(409);
    const { body } = await call(sso, 'GET /me/lms');
    expect(body.items.map(({ id }: { id: string }) => id)).toEqual([second]);
    expect(body.canCreate).toBe(false);
    const made = await call(sso, 'POST /me/lms', { page: second }, lms());
    expect(made.code).toBe('forbidden');
  });

  it("through a company's own service opens nothing for someone who is not in it", async () => {
    const { claims, first } = await twoCompanies();
    const sso = await serviceOf(await seedOrganisation(t.db));
    const { status, code } = await call({ ...claims, ...sso }, 'GET /me', { opened: first });
    expect([status, code]).toEqual([403, 'not_registered']);
  });

  it('through a service without a company opens nothing, once accounts are shared', async () => {
    const { claims, first } = await twoCompanies();
    const alone = { sub: `alone-${++serial}`, saml_idp: 'nobody-knows' };
    const org = await seedOrganisation(t.db);
    await seedPerson(t.db, org, { externalId: alone.sub, status: 'active' });
    const both = { ...claims, saml_idp: 'nobody-knows' };
    expect((await call(both, 'GET /me', { opened: first })).code).toBe('not_registered');
    expect((await call(alone, 'GET /me')).code).toBe('not_registered');

    // Before that it is as it always was for one LMS, and never a guess between two.
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
    expect((await call(alone, 'GET /me')).body.organisationId).toBe(org);
    expect((await call(both, 'GET /me', { opened: first })).code).toBe('not_registered');
  });

  it('is refused for two LMSs when the realm does not say who vouched for it', async () => {
    const silent = { sign_in_service_reported: undefined };
    const { claims, first } = await twoCompanies();
    const got = await call({ ...claims, ...silent }, 'GET /me', { opened: first });
    expect(got.code).toBe('not_registered');
    const org = await seedOrganisation(t.db);
    await seedPerson(t.db, org, { externalId: `silent-${++serial}`, status: 'active' });
    const one = await call({ sub: `silent-${serial}`, ...silent }, 'GET /me');
    expect(one.body.organisationId).toBe(org);
  });

  it('through a service trusted for all opens the one asked for, unless a company owns it', async () => {
    const { claims, first, second } = await twoCompanies();
    const google = { ...claims, saml_idp: 'google' };
    expect((await call(google, 'GET /me', { opened: second })).body.organisationId).toBe(second);
    await t.db.insert(schema.signInServices).values({ alias: 'google', organisationId: first });
    const { body } = await call(google, 'GET /me', { opened: second });
    await t.db.delete(schema.signInServices).where(eq(schema.signInServices.alias, 'google'));
    expect(body.organisationId).toBe(first);
  });

  it('by an assistant is for the first company, and ends with it', async () => {
    const { claims, first, inFirst } = await twoCompanies();
    await allowAssistants(first);
    const token = {
      subject: claims.sub,
      email: claims.email,
      emailVerified: true,
      serviceReported: true as const,
      assistantClient: 'claude' as const,
    };
    expect((await loadAssistantPrincipal(t.db, token, TIED_TO_NOBODY)).organisationId).toBe(first);
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, inFirst));
    await expect(loadAssistantPrincipal(t.db, token, TIED_TO_NOBODY)).rejects.toMatchObject({
      code: 'deactivated',
    });
  });
});

it('by an assistant connected through a company is for that company alone', async () => {
  const { claims, first, second } = await twoCompanies();
  const { saml_idp: provider } = await serviceOf(second);
  await allowAssistants(first);
  await allowAssistants(second);
  const token = { subject: claims.sub, emailVerified: false, assistantClient: 'claude' as const };
  const by = (more: object) => loadAssistantPrincipal(t.db, { ...token, ...more }, TIED_TO_NOBODY);
  expect((await by({ provider })).organisationId).toBe(second);
  await expect(by({})).rejects.toMatchObject({ code: 'not_registered' });
  await expect(by({ provider: 'unknown' })).rejects.toMatchObject({ code: 'not_registered' });
});

describe('an account that a company can sign in', () => {
  const NONE = { roles: [], permissions: [] };

  it('opens that company alone, also with a password chosen since', async () => {
    const { claims, first, second } = await twoCompanies();
    const { saml_idp: alias } = await serviceOf(second);
    // With another account of whoever set this up linked to it as well.
    tied.set(claims.sub, [alias, 'google']);
    for (const by of [claims, { ...claims, saml_idp: 'google' }]) {
      const { body } = await call(by, 'GET /me', { opened: first });
      expect(body).toMatchObject({ organisationId: second, ...NONE });
    }
    const made = await call(claims, 'POST /me/lms', { page: second }, lms());
    expect(made.code).toBe('forbidden');
  });

  it('opens that company alone when it comes from its directory, which no token names', async () => {
    const { claims, first, second } = await twoCompanies();
    tied.set(claims.sub, ['directory:d-1']);
    expect((await call(claims, 'GET /me', { opened: first })).code).toBe('not_registered');
    await t.db
      .insert(schema.signInServices)
      .values({ alias: 'directory:d-1', organisationId: second });
    const { body } = await call(claims, 'GET /me', { opened: first });
    expect(body).toMatchObject({ organisationId: second, ...NONE });
  });

  it('opens none when several companies can, or when nobody can tell', async () => {
    const { claims, first, second } = await twoCompanies();
    const both = [await serviceOf(first), await serviceOf(second)];
    tied.set(
      claims.sub,
      both.map(({ saml_idp }) => saml_idp),
    );
    expect((await call(claims, 'GET /me', { opened: first })).code).toBe('not_registered');
    // Through one of them it is clear which.
    const through = await call({ ...claims, ...both[1] }, 'GET /me');
    expect(through.body.organisationId).toBe(second);

    const token = { subject: claims.sub, emailVerified: true, serviceReported: true as const };
    const unknown = loadPrincipal(t.db, token, undefined, { writes: false });
    await expect(unknown).rejects.toMatchObject({ code: 'not_registered' });
  });
});

describe('an account that a company could sign in before', () => {
  const NONE = { roles: [], permissions: [] };
  const open = async (claims: JWTPayload, opened: string) =>
    (await call(claims, 'GET /me', { opened })).body;

  it('opens that company alone after its service or directory is gone', async () => {
    for (const directory of [false, true]) {
      const { claims, first, second } = await twoCompanies();
      const alias = directory ? `directory:${++serial}` : (await serviceOf(second)).saml_idp;
      await t.db
        .insert(schema.signInServices)
        .values({ alias, organisationId: second })
        .onConflictDoNothing();
      tied.set(claims.sub, [alias]);
      await open(claims, first);
      // Deleted in Keycloak, and taken off the company here.
      tied.set(claims.sub, []);
      await t.db.delete(schema.signInServices).where(eq(schema.signInServices.alias, alias));
      for (const by of [claims, { ...claims, saml_idp: 'google' }]) {
        expect(await open(by, first)).toMatchObject({ organisationId: second, ...NONE });
      }
      expect((await call(claims, 'POST /me/lms', { page: second }, lms())).code).toBe('forbidden');
    }
  });

  it('is known from before accounts were shared', async () => {
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
    const { claims, first, second } = await twoCompanies();
    expect(await open({ ...claims, ...(await serviceOf(second)) }, first)).toMatchObject(NONE);
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'true');
    expect(await open(claims, first)).toMatchObject({ organisationId: second, ...NONE });
  });

  it('opens nothing when that service never had a company, or when there were several', async () => {
    const { claims, first, second } = await twoCompanies();
    tied.set(claims.sub, ['lost-sso']);
    await call(claims, 'GET /me', { opened: first });
    tied.set(claims.sub, []);
    expect((await call(claims, 'GET /me', { opened: first })).code).toBe('not_registered');

    const other = await twoCompanies();
    for (const org of [other.first, other.second]) {
      await call({ ...other.claims, ...(await serviceOf(org)) }, 'GET /me');
    }
    const got = await call(other.claims, 'GET /me', { opened: other.first });
    expect(got.code).toBe('not_registered');
    expect(second).toBeDefined();
  });

  it('opens that company alone when its service got it only after the first sign-in', async () => {
    const { claims, first, second } = await twoCompanies();
    const alias = `late-${++serial}`;
    const mapped = eq(schema.signInServices.alias, alias);
    const seen = async () => (await call(claims, 'GET /me', { opened: first })).body;
    tied.set(claims.sub, [alias]);
    expect((await seen()).error.code).toBe('not_registered');
    await t.db.insert(schema.signInServices).values({ alias, organisationId: second });
    expect(await seen()).toMatchObject({ organisationId: second, ...NONE });

    // Still linked to a service that is nobody's now: whoever runs it is not known.
    await t.db.delete(schema.signInServices).where(mapped);
    expect((await seen()).error.code).toBe('not_registered');
    tied.set(claims.sub, []);
    expect(await seen()).toMatchObject({ organisationId: second, ...NONE });
    expect((await call(claims, 'GET /people', { opened: first })).code).toBe('forbidden');
  });

  it.each(['given to a company', 'trusted for all'])(
    'opens nothing when the alias of its old service is %s later',
    async (later) => {
      const { claims, first, second } = await twoCompanies();
      const alias = `again-${++serial}`;
      const seen = async () => (await call(claims, 'GET /me', { opened: first })).code;
      tied.set(claims.sub, [alias]);
      expect(await seen()).toBe('not_registered');
      tied.set(claims.sub, []);
      if (later === 'trusted for all') {
        vi.stubEnv('COMPANY_SIGN_UP_PROVIDERS', `google,${alias}`);
      } else {
        await t.db.insert(schema.signInServices).values({ alias, organisationId: second });
      }
      expect(await seen()).toBe('not_registered');
      // Linked to it now, so it is the service of today that counts.
      tied.set(claims.sub, [alias]);
      expect(await seen()).toBeUndefined();
    },
  );

  it('counts for an assistant, and opens nothing while nobody can tell who signed in', async () => {
    const { claims, first, second } = await twoCompanies();
    await allowAssistants(first);
    await allowAssistants(second);
    await call({ ...claims, ...(await serviceOf(second)) }, 'GET /me');
    const reported = { subject: claims.sub, emailVerified: true, serviceReported: true as const };
    const assistant = { ...reported, assistantClient: 'claude' as const };
    const found = await loadAssistantPrincipal(t.db, assistant, TIED_TO_NOBODY);
    expect(found.organisationId).toBe(second);

    const silent = { subject: claims.sub, emailVerified: true };
    const asked = { writes: false };
    for (const unknown of [
      loadAssistantPrincipal(t.db, assistant),
      loadPrincipal(t.db, reported, undefined, asked),
      loadPrincipal(t.db, silent, undefined, asked, TIED_TO_NOBODY),
    ]) {
      await expect(unknown).rejects.toMatchObject({ code: 'not_registered' });
    }
  });

  it.each(['select', 'insert'] as const)('opens nothing when %s fails', async (step) => {
    const { claims, first, second } = await twoCompanies();
    const { saml_idp: alias } = await serviceOf(second);
    const works = t.db[step].bind(t.db) as (...given: unknown[]) => unknown;
    const broken = vi.spyOn(t.db, step).mockImplementation(((...given: unknown[]) => {
      const built = works(...given);
      if (step === 'insert' && given[0] === schema.vouchedAccounts) {
        throw new Error('cannot write');
      }
      const { from } = built as { from?: (table: unknown) => unknown };
      return from
        ? {
            from: (table: unknown) => {
              if (step === 'select' && table === schema.vouchedAccounts) {
                throw new Error('cannot read');
              }
              return from.call(built, table);
            },
          }
        : built;
    }) as never);
    tied.set(claims.sub, [alias]);
    const { status, body } = await call(claims, 'GET /me', { opened: first });
    broken.mockRestore();
    expect(status).toBe(500);
    expect(body).not.toHaveProperty('organisationId');
  });
});

describe.each([
  ['COMPANY_SHARED_ACCOUNTS', 'false'],
  ['COMPANY_SHARED_ACCOUNTS', undefined],
  ['COMPANY_SIGN_UP', 'false'],
  ['COMPANY_ADDRESSES', 'false'],
])('with accounts not shared, by %s=%s', (setting, value) => {
  const turnOff = () => vi.stubEnv(setting, value);
  beforeEach(turnOff);
  const SILENT = { sign_in_service_reported: undefined };
  const keptFor = (subject: string, ...companies: (string | null)[]) =>
    t.db.insert(schema.vouchedAccounts).values(
      companies.map((organisationId) => ({
        subject,
        alias: `kept-${++serial}`,
        organisationId,
      })),
    );
  const by = ({ sub }: JWTPayload, more: object = { serviceReported: true }) =>
    loadAssistantPrincipal(
      t.db,
      { subject: sub ?? '', emailVerified: true, assistantClient: 'claude', ...more },
      askedNobody,
    );
  const askedNobody = vi.fn(TIED_TO_NOBODY);
  const seen = async (claims: JWTPayload, opened?: string) => {
    const { body, code } = await call(claims, 'GET /me', { opened });
    return (body.organisationId ?? code) as string;
  };

  it('an account kept for one company opens that one alone', async () => {
    const { claims, first, second } = await twoCompanies();
    await allowAssistants(first);
    await allowAssistants(second);
    await keptFor(claims.sub, second);
    for (const way of [claims, { ...claims, saml_idp: 'google' }]) {
      expect(await seen(way, first)).toBe(second);
    }
    expect((await by(claims)).organisationId).toBe(second);
    // Nobody can tell who signed it in, and it has two.
    expect(await seen({ ...claims, ...SILENT }, second)).toBe('not_registered');
    await expect(by(claims, {})).rejects.toMatchObject({ code: 'not_registered' });
  });

  it.each([
    ['still linked', true, {}],
    ['no longer linked', false, {}],
    ['by Google', true, { saml_idp: 'google' }],
  ])('it stays so when the setting was on before: %s', async (_case, link, way) => {
    vi.stubEnv(setting, 'true');
    const { claims, first, second } = await twoCompanies();
    tied.set(claims.sub, [(await serviceOf(second)).saml_idp]);
    expect(await seen(claims, first)).toBe(second);
    if (!link) {
      tied.set(claims.sub, []);
    }
    turnOff();
    expect(await seen({ ...claims, ...way }, first)).toBe(second);
    const asked = { opened: first, page: first };
    expect((await call({ ...claims, ...way }, 'GET /people', asked)).code).toBe('company_changed');
  });

  it('a service that gets its company now opens it alone, once its accounts are kept', async () => {
    const { claims, first, second } = await twoCompanies();
    const alias = `late-${++serial}`;
    await t.db
      .insert(schema.vouchedAccounts)
      .values({ subject: claims.sub, alias, organisationId: null });
    await t.db.insert(schema.signInServices).values({ alias, organisationId: second });
    await keepAccountsOf(t.db, { alias, organisationId: second }, [claims.sub]);
    for (const way of [claims, { ...claims, saml_idp: 'google' }, { ...claims, saml_idp: alias }]) {
      expect(await seen(way, first)).toBe(second);
    }
    const asked = { opened: first, page: first };
    expect((await call(claims, 'GET /people', asked)).code).toBe('company_changed');
  });

  it('an account kept for several opens none, but for the sign-in of one of them', async () => {
    const { claims, first, second } = await twoCompanies();
    await allowAssistants(first);
    await keptFor(claims.sub, first, second);
    expect(await seen(claims, first)).toBe('not_registered');
    expect(await seen({ ...claims, ...SILENT }, first)).toBe('not_registered');
    await expect(by(claims)).rejects.toMatchObject({ code: 'not_registered' });
    expect(await seen({ ...claims, ...(await serviceOf(second)) }, first)).toBe(second);
  });

  it('nothing changes for one LMS, also when its service never had a company', async () => {
    for (const kept of ['nothing', 'without a company', 'for its own']) {
      const { claims, first } = await oneCompany();
      await allowAssistants(first);
      if (kept !== 'nothing') {
        await keptFor(claims.sub, kept === 'for its own' ? first : null);
      }
      const ways = [claims, { ...claims, ...SILENT }, { ...claims, saml_idp: 'google' }];
      for (const way of [...ways, { ...claims, saml_idp: 'nobody-knows' }]) {
        expect(await seen(way)).toBe(first);
      }
      expect((await by(claims)).organisationId).toBe(first);
      expect((await by(claims, {})).organisationId).toBe(first);
    }
  });

  it('an account of no company still opens the LMS asked for', async () => {
    const { claims, first, second } = await twoCompanies();
    expect([await seen(claims, second), await seen(claims, first)]).toEqual([second, first]);
    await keptFor(claims.sub, null);
    expect([await seen(claims, second), await seen(claims, first)]).toEqual([second, first]);
  });

  it('the sign-in server is not asked', async () => {
    const { claims, first } = await twoCompanies();
    await keptFor(claims.sub, first);
    askedNobody.mockClear();
    const token = { subject: claims.sub, emailVerified: true, serviceReported: true as const };
    await loadPrincipal(t.db, token, undefined, { writes: false }, askedNobody);
    await allowAssistants(first);
    await by(claims);
    expect(askedNobody).not.toHaveBeenCalled();
  });
});

describe('one email that two companies added before its first sign-in', () => {
  /** One by SCIM and one by hand, each with its own sign-in service. */
  async function waitingInTwo() {
    const claims = { sub: `twice-${++serial}`, email: `twice${serial}@example.test` };
    const [a, b] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
    const inA = await seedPerson(t.db, a, { email: claims.email, source: 'scim' });
    const inB = await seedPerson(t.db, b, { email: claims.email });
    await give(a, inA, 'it_admin');
    const byA = { ...claims, ...(await serviceOf(a)) };
    const byB = { ...claims, ...(await serviceOf(b)) };
    const linked = async () => {
      const mine = eq(schema.users.externalId, claims.sub);
      return (await t.db.select().from(schema.users).where(mine)).map(({ id }) => id).sort();
    };
    return { claims, a, b, inA, inB, byA, byB, linked };
  }

  it("lets each company's own service in there, and nowhere else", async () => {
    const { claims, a, b, inA, inB, byA, byB, linked } = await waitingInTwo();
    expect((await call(claims, 'GET /me')).code).toBe('not_registered');
    const inTheirs = await call(byB, 'GET /me', { opened: a });
    expect(inTheirs.body).toMatchObject({ organisationId: b, roles: [] });
    expect(await linked()).toEqual([inB]);
    const inOurs = await call(byA, 'GET /me');
    expect(inOurs.body).toMatchObject({ organisationId: a, roles: ['it_admin'] });
    expect(await linked()).toEqual([inA, inB].sort());
  });

  it('ties the account to one of them only while accounts are not shared', async () => {
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
    const { inB, byA, byB, linked } = await waitingInTwo();
    expect((await call(byB, 'GET /me')).status).toBe(200);
    expect((await call(byA, 'GET /me')).code).toBe('not_registered');
    expect(await linked()).toEqual([inB]);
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
    await t.db
      .insert(schema.signInServices)
      .values({ alias: 'a-school', organisationId: first })
      .onConflictDoUpdate({
        target: schema.signInServices.alias,
        set: { organisationId: first },
      });
    const { secret, userId } = await invite(claims.email);
    const refused = await call({ ...claims, ...wrong }, 'GET /me', {
      opened: first,
      invite: secret,
    });
    // Said in words, so nobody is taken to another LMS instead.
    expect([refused.status, refused.code]).toEqual([409, 'invite_not_accepted']);
    const [row] = await t.db.select().from(schema.users).where(eq(schema.users.id, userId));
    expect(row.externalId).toBeNull();
  });

  it('adds nothing on an install where companies do not sign themselves up', async () => {
    const { claims, first } = await twoCompanies();
    const { secret } = await invite(claims.email);
    vi.stubEnv('COMPANY_SIGN_UP', 'false');
    expect((await call(claims, 'GET /me', { invite: secret })).body.organisationId).toBe(first);
  });

  it.each(['false', undefined])('is refused in plain words with sharing %s', async (value) => {
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', value);
    const { claims, first } = await oneCompany();
    const { secret, userId } = await invite(claims.email);
    const refused = await call(claims, 'GET /me', { invite: secret });
    expect([refused.status, refused.code]).toEqual([409, 'invite_not_accepted']);
    const [row] = await t.db.select().from(schema.users).where(eq(schema.users.id, userId));
    expect(row.externalId).toBeNull();

    // The same words for a link that was never one, so they tell nothing about the account.
    const unknown = await call(claims, 'GET /me', { invite: 'never-a-link' });
    expect(unknown.body.error.message).toBe(refused.body.error.message);
    expect((await call(claims, 'GET /me')).body.organisationId).toBe(first);
  });

  it("is still a person's first one with sharing off, also when two companies added them", async () => {
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
    const claims = { sub: `new-${++serial}`, email: `new${serial}@example.test` };
    await invite(claims.email);
    const { org, secret } = await invite(claims.email);
    expect((await call(claims, 'GET /me', { invite: secret })).body.organisationId).toBe(org);
    expect((await call(claims, 'GET /me', { invite: secret })).status).toBe(200);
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
    app = open({ sampleCourses: [readyCourse('Fire')] });
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    const made = await call(claims, 'POST /me/lms', page, lms());
    await call(claims, 'POST /me/lms', page, { ...lms(), slug: 'no' });
    const given = await t.db.select().from(schema.courses).where(eq(schema.courses.title, 'Fire'));
    expect(given.map(({ organisationId }) => organisationId)).toEqual([made.body.id]);
  });

  it('leaves the setup of the new LMS to do, so its Home offers to finish it', async () => {
    const { claims, first } = await twoCompanies();
    const { body } = await call(claims, 'POST /me/lms', { opened: first, page: first }, lms());
    const setup = await call(claims, 'GET /admin/setup', { opened: body.id, page: body.id });
    expect(setup).toMatchObject({ status: 200, body: { completedAt: null } });
  });

  it('warns the server when it takes the last place, and not when it was refused', async () => {
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    const logs = captureLogs();
    const limit = (await companyCount(t.db)) + 1;
    vi.stubEnv('COMPANY_SIGN_UP_MAX_COMPANIES', String(limit));
    app = open({ logger: createLogger({ service: 'test', destination: logs.stream }) });
    const reached = () =>
      logs.lines().filter(({ msg }) => String(msg).startsWith('company limit reached'));

    expect((await call(claims, 'POST /me/lms', page, lms())).status).toBe(201);
    expect(reached()).toMatchObject([{ level: 40, companies: limit, limit }]);
    expect((await call(claims, 'POST /me/lms', page, lms())).status).toBe(409);
    expect(reached()).toHaveLength(1);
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
    const { body } = await call(learner, 'GET /me/lms');
    expect(body).toMatchObject({ canCreate: false, whyNot: 'not_admin' });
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
    // They are an admin, so "only admins may" would be wrong.
    expect((await call(claims, 'GET /me/lms', page)).body).not.toHaveProperty('whyNot');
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
    const { body: list } = await call(claims, 'GET /me/lms', page);
    expect(list).toMatchObject({ canCreate: false, whyNot: 'limit' });

    const other = await twoCompanies();
    const there = { opened: other.first, page: other.first };
    const taken = await call(other.claims, 'POST /me/lms', there, { ...lms(), slug: body.slug });
    expect(taken.status).toBe(409);
    expect(JSON.stringify(taken.body)).toContain('body.slug');
  });

  it.each([
    ['COMPANY_SIGN_UP', 'false'],
    ['COMPANY_SHARED_ACCOUNTS', 'false'],
    ['COMPANY_SHARED_ACCOUNTS', undefined],
    ['COMPANY_SIGN_UP_MORE', 'off'],
  ])('is off with %s=%s', async (name, value) => {
    vi.stubEnv(name, value);
    app = open();
    const { claims, first } = await twoCompanies();
    const page = { opened: first, page: first };
    const { canCreate, oneEach, whyNot } = (await call(claims, 'GET /me/lms', page)).body;
    expect(canCreate).toBe(false);
    expect(whyNot).toBeUndefined();
    expect(oneEach).toBe(name === 'COMPANY_SIGN_UP_MORE' ? undefined : true);
    expect((await call(claims, 'POST /me/lms', page, lms())).code).toBe('forbidden');
  });
});

it('shows neither the list nor New LMS while accounts are not shared', async () => {
  const { claims } = await oneCompany();
  expect((await call(claims, 'GET /me')).body.manyLms).toBe(true);
  vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
  app = open();
  expect((await call(claims, 'GET /me')).body).not.toHaveProperty('manyLms');
  const two = await twoCompanies();
  expect((await call(two.claims, 'GET /me')).body).not.toHaveProperty('manyLms');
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
