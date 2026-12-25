import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { groupRow, membershipsOf, seedGroup } from '../../__tests__/groups.js';
import { scimClient } from '../../__tests__/scim.js';

const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
const NOT_VALID = 'One or more attribute values are not valid';
const RENAME = 'Only SCIM-managed groups can be renamed or deleted';
const EXTERNAL_ID = 'Only SCIM-managed groups can have an externalId';
// In every wrong value below, to show that none of it comes back.
const SECRET = 'pat-private';
const LONG = SECRET.repeat(100);

let t: OpenTestDb;
let org: string;
let ada: string;
let client: Awaited<ReturnType<typeof scimClient>>;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  ada = await seedPerson(t.db, org);
  client = await scimClient(t, org);
});

afterAll(async () => {
  await t.close();
});

const patch = (path: string, ...Operations: object[]) =>
  client.call('patch', path, { schemas: [PATCH], Operations });

describe('a value that is not valid', () => {
  async function detailOf(call: ReturnType<typeof patch>): Promise<string> {
    const res = await call.expect(400);
    expect(res.body.scimType).toBe('invalidValue');
    expect(res.text).not.toContain(SECRET);
    return res.body.detail as string;
  }

  const userName = 'ada@example.test';
  it.each([
    ['userName', { userName: '' }],
    ['userName', {}],
    ['externalId', { userName, externalId: LONG }],
    ['displayName', { userName, displayName: LONG }],
    ['name.givenName', { userName, name: { givenName: LONG } }],
    ['name', { userName, name: { givenName: 'a'.repeat(150), familyName: 'b'.repeat(150) } }],
    ['active', { userName, active: SECRET }],
    ['emails.value', { userName, emails: [{ value: SECRET }] }],
    ['emails', { userName: SECRET }],
    ['schemas', { userName, schemas: [SECRET] }],
    ['userName, active', { userName: LONG, active: SECRET }],
  ])('is answered with %s when a person is sent', async (names, body) => {
    expect(await detailOf(client.call('post', '/Users', body))).toBe(`${NOT_VALID}: ${names}`);
  });

  it.each([
    ['userName', { path: 'userName', value: '' }],
    ['externalId', { path: 'externalId', value: LONG }],
    ['displayName', { path: 'displayName', value: LONG }],
    ['name.familyName', { path: 'name.familyName', value: LONG }],
    ['name.familyName', { path: 'name', value: { familyName: LONG } }],
    ['active', { path: 'active', value: SECRET }],
    ['active', { value: { active: SECRET } }],
    ['emails.value', { path: 'emails', value: [{ value: SECRET }] }],
    ['emails.value', { path: 'emails[type eq "work"]', value: { value: SECRET } }],
    ['emails.value', { path: 'emails[type eq "work"].value', value: SECRET }],
  ])('is answered with %s when a person is changed (%#)', async (names, operation) => {
    const call = patch(`/Users/${ada}`, { op: 'replace', ...operation });
    expect(await detailOf(call)).toBe(`${NOT_VALID}: ${names}`);
  });

  it.each([
    ['displayName', {}],
    ['displayName', { displayName: LONG }],
    ['externalId', { displayName: 'Staff', externalId: LONG }],
    ['schemas', { displayName: 'Staff', schemas: [SECRET] }],
    ['members.value', { displayName: 'Staff', members: [{ value: SECRET }, { value: LONG }] }],
    [
      'members.type',
      { displayName: 'Staff', members: [{ value: crypto.randomUUID(), type: SECRET }] },
    ],
  ])('is answered with %s when a group is sent (%#)', async (names, body) => {
    expect(await detailOf(client.call('post', '/Groups', body))).toBe(`${NOT_VALID}: ${names}`);
  });

  it.each([
    ['displayName', { op: 'replace', path: 'displayName', value: LONG }],
    ['externalId', { op: 'replace', value: { externalId: LONG } }],
    ['members.value', { op: 'add', path: 'members', value: [{ value: SECRET }] }],
    ['members.value', { op: 'remove', path: 'members', value: [{ value: SECRET }] }],
    ['members.value', { op: 'remove', path: `members[value eq "${SECRET}"]` }],
  ])('is answered with %s when a group is changed (%#)', async (names, operation) => {
    const id = await seedGroup(t, org, { source: 'scim' });
    expect(await detailOf(patch(`/Groups/${id}`, operation))).toBe(`${NOT_VALID}: ${names}`);
  });

  it('has no name when the value is in no attribute', async () => {
    const call = patch(`/Users/${ada}`, { op: 'replace', value: SECRET });
    expect(await detailOf(call)).toBe(NOT_VALID);
  });
});

describe('an externalId for a group SCIM did not create', () => {
  let id: string;
  let name: string;

  beforeEach(async () => {
    name = `Made by hand ${crypto.randomUUID()}`;
    id = await seedGroup(t, org, { name });
  });

  it('is refused on PATCH with the reason, and nothing else of the request is done', async () => {
    const res = await patch(
      `/Groups/${id}`,
      { op: 'add', path: 'members', value: [{ value: ada }] },
      { op: 'replace', path: 'externalId', value: 'hr-1' },
    ).expect(403);

    expect(res.body).toMatchObject({ scimType: 'mutability', detail: EXTERNAL_ID });
    expect(await membershipsOf(t, id)).toEqual([]);
    expect(await groupRow(t, id)).toMatchObject({ source: 'manual', sourceId: null });
  });

  it('is left out on PUT, which still replaces the members', async () => {
    const body = { displayName: name, externalId: 'hr-1', members: [{ value: ada }] };

    const res = await client.call('put', `/Groups/${id}`, body).expect(200);

    expect(res.body).not.toHaveProperty('externalId');
    expect(res.body.members).toMatchObject([{ value: ada }]);
    expect(await membershipsOf(t, id)).toEqual([`${ada} scim`]);
    expect(await groupRow(t, id)).toMatchObject({ source: 'manual', sourceId: null });
  });

  it('does not hide that the group cannot be renamed', async () => {
    const body = { displayName: 'Another name', externalId: 'hr-1' };
    const put = await client.call('put', `/Groups/${id}`, body).expect(403);
    const patched = await patch(`/Groups/${id}`, { op: 'replace', value: body }).expect(403);
    const deleted = await client.call('delete', `/Groups/${id}`).expect(403);
    for (const res of [put, patched, deleted]) {
      expect(res.body).toMatchObject({ scimType: 'mutability', detail: RENAME });
    }
  });
});
