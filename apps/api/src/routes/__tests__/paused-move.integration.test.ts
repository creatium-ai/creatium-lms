import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';
import { endOverdueMoves } from '../../move/overdue.js';

const { organisations, roleAssignments, users } = schema;
const PATH = '/admin/paused-move';

let t: OpenTestDb;
let signIn: SignIn;
let world: ReturnType<typeof loggedApp>;
let oak: string;
let admin: string;
let subject: string;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  world = loggedApp({ db: t.db, authenticate: signIn.authenticate });
  oak = await seedOrganisation(t.db);
  admin = (await signIn.caller(oak, 'it_admin')).userId;
  subject = await subjectOf(admin);
});
afterEach(() => vi.unstubAllEnvs());

const subjectOf = async (id: string) =>
  (await t.db.select().from(users).where(eq(users.id, id)))[0].externalId as string;
const send = (path: string, body: object) => request(world.app).post(path).send(body);

type Method = 'get' | 'post' | 'delete';
async function ask(
  line: string,
  sub = subject,
  headers: Record<string, string> = {},
  claims: object = {},
) {
  const at = { auth_time: Math.floor(Date.now() / 1000), sign_in_service_reported: true };
  const token = await signIn.idp.token({ sub, ...at, ...claims });
  const [method, path] = line.split(' ') as [Method, string];
  const asked = request(world.app)[method](path);
  return asked.set({ authorization: `Bearer ${token}`, ...headers });
}

/** Makes the code, uses it and pauses the company, all through the API. */
async function pause(): Promise<string> {
  const { code } = (await ask('post /admin/move/code')).body;
  const { key } = (await send('/move/connect', { code })).body;
  expect((await send('/move/pause', { key })).status).toBe(204);
  return key;
}

describe('an admin whose company is paused for a move', () => {
  it('sees it and cancels it, and the key of the new LMS stops working', async () => {
    expect((await ask(`get ${PATH}`)).status).toBe(404);
    const key = await pause();
    expect((await ask('get /me')).body.error.code).toBe('company_closed');
    expect((await ask('delete /admin/move')).body.error.code).toBe('company_closed');

    const seen = await ask(`get ${PATH}`);
    expect(seen.status).toBe(200);
    expect(seen.body.organisationId).toBe(oak);
    const hours = (Date.parse(seen.body.opensAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(11.9);
    expect(hours).toBeLessThanOrEqual(12.01);

    expect((await ask(`delete ${PATH}`)).status).toBe(204);
    expect((await ask('get /me')).status).toBe(200);
    expect((await ask(`delete ${PATH}`)).status).toBe(404);
    expect((await send('/move/rows', { key, table: 'users', after: null })).status).toBe(404);
    expect((await send('/move/pause', { key })).status).toBe(404);
    expect((await ask('get /me')).status).toBe(200);
  });

  it('is the only one who can: not other people of it, and not a person who left', async () => {
    const author = await subjectOf((await signIn.caller(oak, 'author')).userId);
    const learner = await subjectOf((await signIn.caller(oak)).userId);
    const left = await signIn.caller(oak, 'admin');
    const gone = { status: 'deactivated' as const, deactivatedAt: new Date() };
    await t.db.update(users).set(gone).where(eq(users.id, left.userId));
    const pine = await seedOrganisation(t.db);
    const other = await subjectOf((await signIn.caller(pine, 'it_admin')).userId);
    await pause();
    expect((await ask(`delete ${PATH}`, author)).status).toBe(403);
    expect((await ask(`delete ${PATH}`, learner)).status).toBe(403);
    expect((await ask(`delete ${PATH}`, await subjectOf(left.userId))).status).toBe(404);
    expect((await ask(`delete ${PATH}`, other)).status).toBe(404);
    expect((await request(world.app).delete(PATH)).status).toBe(401);
    expect((await ask('get /me')).body.error.code).toBe('company_closed');
  });

  it('is nobody any more when the role came from a group they left', async () => {
    await pause();
    const [mapping] = await t.db
      .insert(schema.groupRoleMappings)
      .values({ organisationId: oak, groupPath: '/admins', role: 'admin' })
      .returning();
    await t.db
      .update(roleAssignments)
      .set({ source: `idp-group:${mapping.id}` })
      .where(and(eq(roleAssignments.userId, admin), eq(roleAssignments.organisationId, oak)));
    expect((await ask(`delete ${PATH}`)).status).toBe(404);
  });

  it('cannot open a company that the operator closed', async () => {
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, oak));
    expect((await ask(`get ${PATH}`)).status).toBe(404);
    expect((await ask(`delete ${PATH}`)).status).toBe(404);
  });

  /** An account that is also in a company that is open. Its admin company is paused. */
  async function alsoInPine() {
    vi.stubEnv('COMPANY_SIGN_UP', 'true');
    vi.stubEnv('COMPANY_ADDRESSES', 'true');
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'true');
    await pause();
    const pine = await seedOrganisation(t.db);
    await seedPerson(t.db, pine, { externalId: subject, status: 'active' });
    return pine;
  }

  it('must say which LMS it is about when the account has another one', async () => {
    const pine = await alsoInPine();
    expect((await ask('get /me')).status).toBe(200);
    expect((await ask(`get ${PATH}`)).body.organisationId).toBe(oak);
    expect((await ask(`delete ${PATH}`)).body.error.code).toBe('company_changed');
    const page = (id: string) => ({ [COMPANY_HEADERS.page]: id });
    const wrong = await ask(`delete ${PATH}`, subject, page(pine));
    expect(wrong.body.error.code).toBe('company_changed');
    expect((await ask(`delete ${PATH}`, subject, page(oak))).status).toBe(204);
  });

  it('cannot use the sign-in service of another company for it', async () => {
    const pine = await alsoInPine();
    await t.db.insert(schema.signInServices).values({ alias: 'pine-sso', organisationId: pine });
    const through = { saml_idp: 'pine-sso' };
    expect((await ask(`get ${PATH}`, subject, {}, through)).status).toBe(404);
    const page = { [COMPANY_HEADERS.page]: oak };
    expect((await ask(`delete ${PATH}`, subject, page, through)).status).toBe(404);
  });

  it('needs to say who vouched for the account, once it is kept for the company and has two', async () => {
    await pause();
    const kept = { subject, alias: 'oak-sso', organisationId: oak };
    await t.db.insert(schema.vouchedAccounts).values(kept);
    const unsaid = { sign_in_service_reported: undefined };
    expect((await ask(`get ${PATH}`, subject, {}, unsaid)).body.organisationId).toBe(oak);
    const pine = await seedOrganisation(t.db);
    await seedPerson(t.db, pine, { externalId: subject, status: 'active' });
    const page = { [COMPANY_HEADERS.page]: oak };
    expect((await ask(`get ${PATH}`, subject, page, unsaid)).status).toBe(404);
    expect((await ask(`delete ${PATH}`, subject, page, unsaid)).status).toBe(404);
    expect((await ask(`get ${PATH}`, subject, page)).body.organisationId).toBe(oak);
  });

  it('finds the company open again when the time is over', async () => {
    const key = await pause();
    await t.db.execute(sql`update company_moves set connected_at = connected_at - interval '2 days',
      paused_at = paused_at - interval '2 days' where organisation_id = ${oak}`);
    await t.db.execute(
      sql`update organisations set closed_at = closed_at - interval '2 days' where id = ${oak}`,
    );
    expect((await send('/move/rows', { key, table: 'users', after: null })).status).toBe(404);
    await endOverdueMoves(t.db, 12, () => undefined);
    expect((await ask('get /me')).status).toBe(200);
    // The new LMS may throw its copy away: the company is open here.
    expect((await send('/move/cancel', { key })).status).toBe(204);
    expect((await send('/move/finish', { key })).status).toBe(404);
  });

  it('cannot cancel once the new LMS is the one in use', async () => {
    const key = await pause();
    expect((await send('/move/finish', { key })).status).toBe(204);
    expect((await send('/move/finish', { key })).status).toBe(204);
    expect((await ask(`get ${PATH}`)).status).toBe(404);
    expect((await ask(`delete ${PATH}`)).status).toBe(404);
    const canceled = await send('/move/cancel', { key });
    expect([canceled.status, canceled.body.error.code]).toEqual([409, 'conflict']);
    expect((await send('/move/cancel', { key: 'x'.repeat(43) })).status).toBe(404);
    expect((await ask('get /me')).body.error.code).toBe('company_closed');
  });

  it('has none of this unless MOVE_OUT is on', async () => {
    await pause();
    vi.stubEnv('MOVE_OUT', '');
    world = loggedApp({ db: t.db, authenticate: signIn.authenticate });
    expect((await ask(`get ${PATH}`)).status).toBe(404);
    expect((await ask(`delete ${PATH}`)).status).toBe(404);
    expect((await ask('get /me')).body.error.code).toBe('company_closed');
  });
});
