import { schema } from '@open-lms/db';
import { seedOrganisation } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  meetAt,
  openRealWorld,
  POSTGRES_URL,
  statusesOf,
  type RealWorld,
} from '../../__tests__/at-once.js';
import { scimClient } from '../../__tests__/scim.js';

const USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
const GROUP = 'urn:ietf:params:scim:schemas:core:2.0:Group';
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
const { groupMembers, groups, users } = schema;

describe.skipIf(!POSTGRES_URL)('two requests of a directory at the same moment', () => {
  let world: RealWorld;
  let org: string;
  let client: Awaited<ReturnType<typeof scimClient>>;

  beforeAll(async () => {
    world = await openRealWorld('scim_at_once');
  });
  afterAll(() => world.close());
  beforeEach(async () => {
    org = await seedOrganisation(world.db);
    client = await scimClient(world, org);
  });

  const post = (path: string, body: object) => async () => client.call('post', path, body);
  const patch =
    (path: string, ...Operations: object[]) =>
    async () =>
      client.call('patch', path, { schemas: [PATCH], Operations });
  const remove = (path: string) => async () => client.call('delete', path);
  const person = (userName: string, more = {}) => ({ schemas: [USER], userName, ...more });
  const team = (displayName: string, more = {}) => ({ schemas: [GROUP], displayName, ...more });
  const made = async (path: string, body: object) =>
    `${path}/${(await post(path, body)()).body.id as string}`;
  const idOf = (path: string) => path.split('/').at(-1) ?? '';
  const get = async (path: string) => (await client.call('get', path)).body;
  const member = (path: string) => ({ value: idOf(path) });
  const add = (group: string, who: string) =>
    patch(group, { op: 'add', path: 'members', value: [member(who)] });
  const membersOf = async (group: string) =>
    ((await get(group)).members as { value: string }[]).map(({ value }) => value).sort();

  it.each(['users', 'audit_events'])('make one person once (%s)', async (table) => {
    const create = post('/Users', person('ada@example.test', { externalId: 'ada' }));

    const sent = await meetAt(world.real, table, [create, create]);
    expect(statusesOf(sent).sort()).toEqual([201, 409]);

    expect(
      await world.db.$count(users, and(eq(users.organisationId, org), eq(users.source, 'scim'))),
    ).toBe(1);
  });

  it('change different things of one person, and both stay', async () => {
    const ada = await made('/Users', person('ada@example.test'));

    const sent = await meetAt(world.real, 'audit_events', [
      patch(ada, { op: 'replace', path: 'displayName', value: 'Ada' }),
      patch(ada, { op: 'replace', path: 'externalId', value: 'dir-1' }),
    ]);

    expect(statusesOf(sent)).toEqual([200, 200]);
    expect(await get(ada)).toMatchObject({ displayName: 'Ada', externalId: 'dir-1' });
  });

  it.each(['groups', 'audit_events'])('make one group once (%s)', async (table) => {
    const create = post('/Groups', team('Sales'));

    const sent = await meetAt(world.real, table, [create, create]);
    expect(statusesOf(sent).sort()).toEqual([201, 409]);

    expect(await world.db.$count(groups, eq(groups.organisationId, org))).toBe(1);
  });

  it('give two groups one name only once', async () => {
    const [one, two] = [await made('/Groups', team('One')), await made('/Groups', team('Two'))];
    const rename = (group: string) =>
      patch(group, { op: 'replace', path: 'displayName', value: 'Both' });

    const sent = await meetAt(world.real, 'groups', [rename(one), rename(two)]);

    expect(statusesOf(sent).sort()).toEqual([200, 409]);
  });

  it('put two people in one group, and both are in it', async () => {
    const ada = await made('/Users', person('ada@example.test'));
    const bob = await made('/Users', person('bob@example.test'));
    const group = await made('/Groups', team('Sales'));

    const sent = await meetAt(world.real, 'audit_events', [add(group, ada), add(group, bob)]);

    expect(statusesOf(sent)).toEqual([200, 200]);
    expect(await membersOf(group)).toEqual([idOf(ada), idOf(bob)].sort());
  });

  it('replace the people of one group, and only those of the last are in it', async () => {
    const ada = await made('/Users', person('ada@example.test'));
    const bob = await made('/Users', person('bob@example.test'));
    const group = await made('/Groups', team('Sales'));
    const replace = (who: string) => async () =>
      client.call('put', group, team('Sales', { members: [member(who)] }));

    const sent = await meetAt(world.real, 'audit_events', [replace(ada), replace(bob)]);

    expect(statusesOf(sent)).toEqual([200, 200]);
    expect(await membersOf(group)).toEqual([idOf(bob)]);
  });

  it('change one version of a group, and only the first does', async () => {
    const group = await made('/Groups', team('Sales'));
    const { version } = (await get(group)).meta;
    const rename = (displayName: string) => async () =>
      client.call('put', group, team(displayName)).set('if-match', version);

    const sent = await meetAt(world.real, 'audit_events', [rename('First'), rename('Second')]);

    expect(statusesOf(sent)).toEqual([200, 412]);
    expect((await get(group)).displayName).toBe('First');
  });

  it.each([
    ['before', (put: Send, take: Send) => [put, take]],
    ['after', (put: Send, take: Send) => [take, put]],
  ])('leave nobody in a group who is taken away: put there %s it', async (_, inOrder) => {
    const ada = await made('/Users', person('ada@example.test'));
    const group = await made('/Groups', team('Sales'));

    const sent = await meetAt(world.real, 'audit_events', inOrder(add(group, ada), remove(ada)));

    expect(statusesOf(sent).every((status) => status < 500 || status === 503)).toBe(true);
    expect((await client.call('get', ada)).status).toBe(404);
    expect(await world.db.$count(groupMembers, eq(groupMembers.userId, idOf(ada)))).toBe(0);
  });
});

type Send = () => ReturnType<Awaited<ReturnType<typeof scimClient>>['call']>;
