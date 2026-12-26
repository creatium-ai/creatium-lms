import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { newScimToken } from '../../scim/auth.js';
import { type Db } from './things.js';
import { openTwoOrganisations, type Ask, type TwoOrganisations } from './two-organisations.js';

// Some things are looked up by a word and not by an id: an email, a user name, the name of a team.
// Another organisation may have the same word. It is answered as a word nobody has.

const USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
const THEIR_UNIT = 'Only the others have this team';
const GONE = 'gone@example.test';
const directory = newScimToken();
const headers = { authorization: `Bearer ${directory.token}`, host: 'lms.example.test' };

const post = (path: string, body: object, type?: string): Ask => ({
  route: `POST ${path}`,
  with: () => ({ path, body, type }),
});
const file = (path: string, ...lines: string[]) =>
  post(path, Buffer.from(lines.join('\n') + '\n'), 'text/csv');
const user = (given: object): Ask => ({
  ...post('/scim/v2/Users', { schemas: [USER], active: true, ...given }, 'application/scim+json'),
  headers,
});

const byEmail: [string, (email: string) => Ask][] = [
  ['adding a person', (email) => post('/people', { email, displayName: 'New' })],
  ['an invite', (email) => post('/invites', { emails: [email] })],
  ['checking a file', (email) => file('/people/import/check', 'email,name', `${email},New`)],
  [
    'importing a file that also updates',
    (email) => file('/people/import?updateExisting=true', 'email,name', `${email},New`),
  ],
  ['importing a file', (email) => file('/people/import', 'email,name', `${email},New`)],
  ['the company directory', (email) => user({ userName: email })],
];

let two: TwoOrganisations;
let db: Db;
let theirs: string[];

beforeAll(async () => {
  let mineOrg = '';
  two = await openTwoOrganisations(async (_ask, opened, organisationId) => {
    db = opened;
    mineOrg = organisationId;
    await db
      .insert(schema.scimTokens)
      .values({ id: directory.id, organisationId, label: 'Test', tokenHash: directory.tokenHash });
  });
  const people = await db.select().from(schema.users);
  const others = people.filter((one) => one.organisationId !== mineOrg);
  theirs = others.map(({ email }) => email);
  const { organisationId } = others[0];
  await db.insert(schema.orgUnits).values({ organisationId, name: THEIR_UNIT, kind: 'team' });
  await db.insert(schema.users).values({
    organisationId,
    email: GONE,
    status: 'deactivated',
    source: 'scim',
    sourceId: 'gone-1',
    scimUserName: GONE,
    deactivatedAt: new Date(),
    scimDeletedAt: new Date(),
  });
});
afterAll(async () => {
  await two.close();
});

/** The answer, without the word itself and what is new every time. */
async function answer(one: Ask, word: string) {
  const { reply } = await two.ask(one);
  const text = reply.text
    .replaceAll(word, 'it')
    .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id')
    .replace(/"[^"]*\d{4}-\d\d-\d\dT[^"]*"/g, '"time"')
    .replace(/invite\/[\w.~-]+/g, 'invite/link')
    .replace(/"version":"(\\.|[^"])*"/g, '"version"');
  return { ...reply, text };
}

describe('an email of another organisation', () => {
  it.each(byEmail)('is new here: %s', async (_name, ask) => {
    const nobody = 'nobody-has-this@example.test';
    const unknown = await answer(ask(nobody), nobody);
    expect(unknown.status).toBeLessThan(300);
    for (const email of new Set(theirs)) {
      expect(await answer(ask(email), email)).toEqual(unknown);
    }
  });
});

describe('a team name of another organisation', () => {
  it('can be used here too', async () => {
    const ask = (name: string) => post('/org-units', { name, kind: 'team', parentId: null });
    const unknown = await answer(ask('Nobody has this'), 'Nobody has this');
    expect(unknown.status).toBe(201);
    expect(await answer(ask(THEIR_UNIT), THEIR_UNIT)).toEqual(unknown);
  });

  it('does not place anyone from a file', async () => {
    const ask = (name: string) =>
      file('/people/import/check', 'email,name,team', `new@example.test,New,${name}`);
    const unknown = await answer(ask('Nobody has this'), 'Nobody has this');
    expect(await answer(ask(THEIR_UNIT), THEIR_UNIT)).toEqual(unknown);
  });
});

describe('someone another organisation’s directory removed', () => {
  it.each([
    ['their user name', { userName: GONE }],
    ['their directory id', { userName: 'new@example.test', externalId: 'gone-1' }],
  ])('does not come back here by %s', async (_name, given) => {
    const before = await db.select().from(schema.users).where(eq(schema.users.email, GONE));
    const { reply, theirs: rows } = await two.ask(user(given));
    expect(reply.status).toBe(201);
    expect(reply.text).not.toContain(before[0].id);
    expect(rows.some((row) => row.includes(GONE) && !row.includes('deactivated'))).toBe(false);
  });
});

it('the last admin stays, however many admins the others have', async () => {
  const leads = (await db.select().from(schema.users)).filter((one) => one.externalId !== null);
  const admins = leads.map(({ id, organisationId }) => ({
    userId: id,
    organisationId,
    role: 'it_admin' as const,
  }));
  await db.insert(schema.roleAssignments).values(admins).onConflictDoNothing();
  const body = { schemas: [PATCH], Operations: [{ op: 'replace', path: 'active', value: false }] };
  const { reply } = await two.ask({
    route: 'PATCH /Users/:id',
    headers,
    with: ({ lead }) => ({
      path: `/scim/v2/Users/${lead}`,
      body,
      type: 'application/scim+json',
    }),
  });
  expect(reply).toMatchObject({ status: 409 });
});
