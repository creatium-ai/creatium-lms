import { eq } from 'drizzle-orm';
import { type JWTPayload } from 'jose';
import { expect, it, vi } from 'vitest';
import { ErrorBody, MyLmsList, NewLmsResponse, type Role } from '@open-lms/contracts';
import { companyCount, schema } from '@open-lms/db';
import { sharedMembers } from '../../__tests__/shared-member.js';
import { type SignInAccounts } from '../../invites/accounts.js';
import { fakeMailer } from '../../mail/mailer.js';

const member = sharedMembers();
const accounts: SignInAccounts = {
  ensureFor: () => Promise.resolve(),
  canSignIn: () => Promise.resolve(false),
  firstPassword: {
    stateOf: () => Promise.resolve('none'),
    choose: () => Promise.resolve({ ok: true }),
  },
};

const start = (roles: Role[] = []) => member([roles, []], { accounts, mailer: fakeMailer() });
const path = '/me/lms';
const body = { name: 'Practice', slug: 'practice' };

async function cannotCreate(account: Awaited<ReturnType<typeof start>>, claims: JWTPayload = {}) {
  const { db, second, session } = account;
  const count = await companyCount(db);
  const call = await session(claims);
  const list = await call(second.org, 'get', path).expect(200);
  expect(MyLmsList.parse(list.body).canCreate).toBe(false);
  const reply = await call(second.org, 'post', path)
    .send({ name: 'Restricted', slug: 'restricted' })
    .expect(403);
  expect(ErrorBody.parse(reply.body).error.code).toBe('forbidden');
  expect(await companyCount(db)).toBe(count);
}

it('a verified learner allowed to start an LMS gets admin rights only in the new one', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_MORE', 'anyone');
  const { first, second, session } = await start();
  const call = await session();
  const list = await call(second.org, 'get', path).expect(200);
  expect(MyLmsList.parse(list.body).canCreate).toBe(true);
  const made = await call(second.org, 'post', path).send(body).expect(201);
  const { id } = NewLmsResponse.parse(made.body);
  await call(id, 'get', '/people').expect(200);
  await call(first.org, 'get', '/people').expect(403);
  await call(second.org, 'get', '/people').expect(403);
});

it('an existing admin cannot create an LMS with an unverified email', async () => {
  await cannotCreate(await start(['admin']), { email_verified: false });
});

it('opening creation to everyone still excludes a company-only sign-in', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_MORE', 'anyone');
  const account = await start();
  const alias = 'staff-login';
  await account.db
    .insert(schema.signInServices)
    .values({ alias, organisationId: account.second.org });
  await cannotCreate(account, { saml_idp: alias });
});

it('losing the last admin grant takes effect even with the creation page still open elsewhere', async () => {
  const { db, first, second, session } = await start(['admin']);
  const call = await session();
  const before = await call(second.org, 'get', path).expect(200);
  expect(MyLmsList.parse(before.body).canCreate).toBe(true);
  await db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, first.id));
  await call(second.org, 'post', path).send({ name: 'New LMS', slug: 'new-lms' }).expect(403);
  const after = await call(second.org, 'get', path).expect(200);
  expect(MyLmsList.parse(after.body).canCreate).toBe(false);
});

it('a closed company cannot supply the admin role for starting another one', async () => {
  const account = await start(['it_admin']);
  await account.db
    .update(schema.organisations)
    .set({ closedAt: new Date() })
    .where(eq(schema.organisations.id, account.first.org));
  await cannotCreate(account);
});

it('switching to a different membership does not reset the account limit', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_MAX_PER_ACCOUNT', '1');
  const { first, second, session } = await start(['admin']);
  const call = await session();
  await call(first.org, 'post', path).send({ name: 'Workshop', slug: 'workshop' }).expect(201);
  const list = await call(second.org, 'get', path).expect(200);
  expect(MyLmsList.parse(list.body).canCreate).toBe(false);
  const refused = await call(second.org, 'post', path)
    .send({ name: 'Training', slug: 'training' })
    .expect(409);
  expect(ErrorBody.parse(refused.body).error.details).toContainEqual({
    path: 'companies',
    message: 'account_limit',
  });
});
