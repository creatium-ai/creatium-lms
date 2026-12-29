import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { scimClient } from '../../__tests__/scim.js';

const USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
const GROUP = 'urn:ietf:params:scim:schemas:core:2.0:Group';
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
/** An emoji is two parts in a text. Here only the first one is left. */
const HALF = 'bad \ud800 end';

let t: OpenTestDb;
let client: Awaited<ReturnType<typeof scimClient>>;

beforeAll(async () => {
  t = await openTestDb();
  client = await scimClient(t, await seedOrganisation(t.db));
});
afterAll(() => t.close());

const refusedFor = (attribute: string) => ({
  status: 400,
  body: { status: '400', scimType: 'invalidValue', detail: expect.stringMatching(attribute) },
});
const person = { schemas: [USER], userName: 'ada@example.test' };

describe('half a character from a directory', () => {
  it.each([
    ['userName', '/Users', { ...person, userName: HALF }],
    ['externalId', '/Users', { ...person, externalId: HALF }],
    ['displayName', '/Groups', { schemas: [GROUP], displayName: HALF }],
  ])('is an invalid value of %s at %s', async (attribute, path, body) => {
    expect(await client.call('post', path, body)).toMatchObject(refusedFor(`: ${attribute}$`));
  });

  it('finds nobody in a filter', async () => {
    const found = await client.call('get', '/Users?filter=userName%20eq%20%22%5Cud800%22');
    expect(found).toMatchObject({ status: 200, body: { totalResults: 0 } });
  });

  it('does not prevent disabling a person or updating their name', async () => {
    const made = await client.call('post', '/Users', person);
    const { id } = made.body as { id: string };
    const path = '/Users/' + id;
    const name = { givenName: HALF, familyName: 'L🌿\udfff' };
    const update = { ...person, active: false, displayName: HALF, name };
    expect(await client.call('put', path, update)).toMatchObject({ status: 200 });
    expect(await client.call('get', path)).toMatchObject({
      body: {
        active: false,
        displayName: 'bad � end',
        name: { givenName: 'bad � end', familyName: 'L🌿�' },
      },
    });
    const change = { op: 'replace', value: { displayName: HALF } };
    const Operations = [{ op: 'replace', path: 'active', value: true }, change];
    const sent = { schemas: [PATCH], Operations };
    expect(await client.call('patch', `/Users/${id}`, sent)).toMatchObject({
      status: 200,
      body: { active: true, displayName: 'bad � end' },
    });
  });

  it('ignores broken unused attributes and lets a directory remove a member', async () => {
    const input = { ...person, userName: 'member@example.test', title: HALF };
    const made = await client.call('post', '/Users', input);
    expect(made.status).toBe(201);
    const member = { value: (made.body as { id: string }).id };
    const group = { schemas: [GROUP], displayName: 'Team', members: [member] };
    const saved = await client.call('post', '/Groups', group);
    expect(saved.status).toBe(201);
    const path = '/Groups/' + (saved.body as { id: string }).id;
    const remove = { op: 'remove', path: 'members', value: [{ ...member, display: HALF }] };
    expect(
      await client.call('patch', path, { schemas: [PATCH], Operations: [remove] }),
    ).toMatchObject({ status: 200 });
    expect(await client.call('get', path)).toMatchObject({ body: { members: [] } });
  });
});
