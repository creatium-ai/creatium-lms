import { ErrorBody, Group } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AUDIENCE, ISSUER, startIdentityProvider } from '../../__tests__/identity-provider.js';
import { createApp } from '../../app.js';
import { createAuthenticate } from '../../auth/authenticate.js';
import { loadPrincipal } from '../../auth/principal.js';
import { createTokenVerifier } from '../../auth/token.js';

let db: Awaited<ReturnType<typeof openTestDb>>;
let identity: Awaited<ReturnType<typeof startIdentityProvider>>;

beforeAll(async () => {
  db = await openTestDb();
  identity = await startIdentityProvider();
});

afterAll(async () => {
  await identity?.close();
  await db?.close();
});

async function signIn(organisationId: string, subject: string) {
  const id = await seedPerson(db.db, organisationId, { status: 'active', externalId: subject });
  await db.db.insert(schema.roleAssignments).values({ organisationId, userId: id, role: 'admin' });
  return { id, token: await identity.token({ sub: subject }) };
}

it('denies reads and writes from a signed session after an admin deactivates its account', async () => {
  const organisationId = await seedOrganisation(db.db);
  const actor = await signIn(organisationId, 'signed-in-admin');
  const admin = await signIn(organisationId, 'other-admin');
  const verify = createTokenVerifier({
    issuer: ISSUER,
    audience: AUDIENCE,
    jwksUrl: identity.jwksUrl,
  });
  const authenticate = createAuthenticate(verify, (claims, asked) =>
    loadPrincipal(db.db, claims, undefined, asked),
  );
  const app = createApp({ db: db.db, authenticate });
  const session = (token: string) => request.agent(app).set('authorization', 'Bearer ' + token);
  const actorSession = session(actor.token);
  const adminSession = session(admin.token);

  const group = await actorSession.post('/groups').send({ name: 'Review team' }).expect(201);
  const { id } = Group.parse(group.body);
  const path = '/groups/' + id;
  const before = await actorSession.get(path).expect(200);
  const stopped = await adminSession.post('/people/' + actor.id + '/deactivate').expect(200);
  expect(stopped.body.status).toBe('deactivated');

  const write = await actorSession.patch(path).send({ description: 'Disallowed edit' }).expect(403);
  const read = await actorSession.get(path).expect(403);
  for (const response of [write, read]) {
    expect(ErrorBody.parse(response.body).error.code).toBe('deactivated');
  }
  const after = await adminSession.get(path).expect(200);
  expect(Group.parse(after.body)).toEqual(Group.parse(before.body));
});
