import { eq } from 'drizzle-orm';
import { type Express } from 'express';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { AUDIENCE, ISSUER } from '../../__tests__/identity-provider.js';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';
import { createAuthenticate } from '../authenticate.js';
import { loadAssistantPrincipal, loadPrincipal } from '../principal.js';
import { createTokenVerifier } from '../token.js';

const path = '/Training/Editors';
let t: OpenTestDb;
let app: Express;
let key: CryptoKey;

beforeAll(async () => {
  t = await openTestDb();
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
  key = privateKey;
  // Exercise real signed access tokens and verification without a listening server.
  const jwks = JSON.stringify({ keys: [await exportJWK(publicKey)] });
  const jwksUrl = new URL('data:application/json,' + encodeURIComponent(jwks));
  const verify = createTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, jwksUrl });
  const authenticate = createAuthenticate(verify, (claims, asked) =>
    loadPrincipal(t.db, claims, undefined, asked, async () => []),
  );
  app = createApp({ db: t.db, authenticate });
});

afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());

async function visit(
  organisationId: string,
  claims: JWTPayload,
  status = 200,
  page = organisationId,
) {
  const token = await new SignJWT({ sign_in_service_reported: true, ...claims })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt' })
    .setIssuedAt(claims.iat)
    .setExpirationTime('5m')
    .sign(key);
  const response = await localRequest(app, 'GET', '/me', undefined, {
    authorization: 'Bearer ' + token,
    [COMPANY_HEADERS.open]: organisationId,
    [COMPANY_HEADERS.page]: page,
  });
  expect(response.status).toBe(status);
  return response.body;
}

async function link(organisationId: string, directoryPath = path) {
  const [group] = await t.db
    .insert(schema.groups)
    .values({ organisationId, directoryPath, name: directoryPath })
    .returning();
  return group.id;
}

async function member(sub = crypto.randomUUID()) {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId, { externalId: sub, status: 'active' });
  const groupId = await link(organisationId);
  const call = (groups?: unknown, extra: JWTPayload = {}) =>
    visit(organisationId, { sub, groups, ...extra });
  return { organisationId, id, groupId, call, sub };
}

const held = (userId: string) =>
  t.db.select().from(schema.groupMembers).where(eq(schema.groupMembers.userId, userId));

it('joins on first sign-in, then handles membership and role loss separately', async () => {
  const organisationId = await seedOrganisation(t.db);
  const sub = crypto.randomUUID();
  const email = sub + '@example.test';
  const userId = await seedPerson(t.db, organisationId, { email });
  const groupId = await link(organisationId);
  await t.db
    .insert(schema.groupRoleMappings)
    .values({ organisationId, groupPath: path, role: 'author' });
  const claims = { sub, email, email_verified: true, groups: [path, path] };
  expect(await visit(organisationId, claims)).toMatchObject({ id: userId, roles: ['author'] });
  const before = await held(userId);
  expect(before).toMatchObject([{ organisationId, groupId, source: 'directory' }]);
  expect(await visit(organisationId, { sub })).toMatchObject({ roles: [] });
  expect(await held(userId)).toEqual(before);
  await visit(organisationId, { sub, groups: [] });
  expect(await held(userId)).toEqual([]);
});

it('never replaces memberships from a school list, broken paths or an oversized claim', async () => {
  const { id, groupId, call, organisationId } = await member();
  vi.stubEnv('COMPANY_SIGN_UP_PROVIDERS', 'school');
  await link(organisationId, '/Other');
  await call([path]);
  const before = await held(id);
  expect(before).toMatchObject([{ groupId }]);
  const school = { saml_idp: 'school', saml_groups: { school: ['/Other'] } };
  for (const groups of [undefined, ['/Other', 1], ['/Other', 'bad'], Array(501).fill('/Other')]) {
    await call(groups, school);
    expect(await held(id)).toEqual(before);
  }
  await call([path + '/Lead', path.toLowerCase()]);
  expect(await held(id)).toEqual([]);
});

it('updates only the open company when two companies use the same path and subject', async () => {
  const first = await member();
  const second = await member(first.sub);
  await second.call([path]);
  expect(await held(first.id)).toEqual([]);
  expect(await held(second.id)).toMatchObject([{ groupId: second.groupId }]);
  await first.call([path]);
  await second.call([]);
  expect(await held(first.id)).toMatchObject([{ groupId: first.groupId }]);
  expect(await held(second.id)).toEqual([]);
});

it('applies one complete list when two different sign-ins arrive together', async () => {
  const { id, organisationId, groupId, call } = await member();
  const other = await link(organisationId, '/Other');
  const shared = await link(organisationId, '/Shared');
  await Promise.all([call([path, '/Shared']), call(['/Other', '/Shared'])]);
  const ids = (await held(id)).map((row) => row.groupId).sort();
  expect([[groupId, shared].sort(), [other, shared].sort()]).toContainEqual(ids);
});

it('leaves membership alone for deactivated people and assistant requests', async () => {
  const { organisationId, sub, id } = await member();
  const inactive = crypto.randomUUID();
  const userId = await seedPerson(t.db, organisationId, {
    externalId: inactive,
    status: 'deactivated',
    deactivatedAt: new Date(),
  });
  await visit(organisationId, { sub: inactive, groups: [path] }, 403);
  expect(await held(userId)).toEqual([]);
  await loadAssistantPrincipal(t.db, {
    subject: sub,
    emailVerified: false,
    assistantClient: 'claude',
    directoryGroups: [path],
    issuedAt: Date.now() / 1000,
  });
  expect(await held(id)).toEqual([]);
});

it('does not change the open company from a stale tab or an ambiguous write', async () => {
  const first = await member();
  const second = await member(first.sub);
  await second.call([path]);
  const before = await held(second.id);
  const claims = { sub: first.sub, groups: [] };
  expect(await visit(second.organisationId, claims, 409, first.organisationId)).toMatchObject({
    error: { code: 'company_changed' },
  });
  expect(await held(second.id)).toEqual(before);
  await expect(
    loadPrincipal(
      t.db,
      {
        subject: first.sub,
        emailVerified: false,
        directoryGroups: [],
        issuedAt: Date.now() / 1000,
        serviceReported: true,
      },
      undefined,
      { opened: second.organisationId, writes: true },
    ),
  ).rejects.toMatchObject({ code: 'company_changed' });
  expect(await held(second.id)).toEqual(before);
});

it('keeps existing membership when the account cannot use the invitation', async () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const who = await member();
  await who.call([path]);
  await expect(
    loadPrincipal(
      t.db,
      {
        subject: who.sub,
        emailVerified: false,
        directoryGroups: [],
        issuedAt: Date.now() / 1000,
      },
      undefined,
      { invite: crypto.randomUUID(), writes: false },
    ),
  ).rejects.toMatchObject({ code: 'invite_not_accepted' });
  expect(await held(who.id)).toMatchObject([{ groupId: who.groupId }]);
});

it('ignores the list of an older token that is still good, but not one from the future', async () => {
  const { id, call } = await member();
  const now = Math.floor(Date.now() / 1000);
  await call([path], { iat: now - 60 });
  await call([], { iat: now - 120 });
  expect(await held(id)).toHaveLength(1);
  // A sign-in server whose clock is a year ahead must not shut out every later token.
  await call([], { iat: now + 365 * 24 * 60 * 60 });
  expect(await held(id)).toEqual([]);
  await call([path], { iat: Math.ceil(Date.now() / 1000) + 1 });
  expect(await held(id)).toHaveLength(1);
});

it('lets a person in when the change has to wait, and says so in the log', async () => {
  const { id, sub } = await member();
  const log = vi.fn();
  const claims = {
    subject: sub,
    emailVerified: false,
    serviceReported: true as const,
    directoryGroups: [path],
    issuedAt: Date.now() / 1000,
  };
  const busy = Object.assign(new Error('canceling statement due to lock timeout'), {
    code: '55P03',
  });
  const transaction = vi.spyOn(t.db, 'transaction').mockRejectedValueOnce(busy);
  try {
    expect(await loadPrincipal(t.db, claims, log)).toMatchObject({ id });
  } finally {
    transaction.mockRestore();
  }
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'info', id }));
  expect(await held(id)).toEqual([]);
  await loadPrincipal(t.db, claims, log);
  expect(await held(id)).toHaveLength(1);
});

it('asks the database nothing more in a company without a link', async () => {
  const { id, groupId, sub } = await member();
  const linkTo = (directoryPath: string | null) =>
    t.db.update(schema.groups).set({ directoryPath }).where(eq(schema.groups.id, groupId));
  const reads = vi.spyOn(t.db, 'execute');
  const claims = {
    subject: sub,
    emailVerified: false,
    serviceReported: true as const,
    directoryGroups: [path],
    issuedAt: Date.now() / 1000,
  };
  try {
    await linkTo(null);
    expect(await loadPrincipal(t.db, claims)).not.toHaveProperty('followsDirectory');
    expect(reads).not.toHaveBeenCalled();
    await linkTo(path);
    expect(await loadPrincipal(t.db, claims)).toHaveProperty('followsDirectory', true);
    expect(reads).toHaveBeenCalled();
  } finally {
    reads.mockRestore();
  }
  expect(await held(id)).toHaveLength(1);
});
