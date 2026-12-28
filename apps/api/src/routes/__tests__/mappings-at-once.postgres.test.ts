import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  meetAt,
  openRealWorld,
  POSTGRES_URL,
  statusesOf,
  type RealWorld,
} from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';

const PATH = '/admin/group-role-mappings';

describe.skipIf(!POSTGRES_URL)('two admins who map one group at the same moment', () => {
  let world: RealWorld;
  let one: Actor;
  let two: Actor;

  beforeAll(async () => {
    world = await openRealWorld('mappings_at_once');
  });
  afterAll(() => world.close());
  beforeEach(async () => {
    [one, two] = await world.twoAdmins();
  });

  const grant = (groupPath: string, role = 'author') => ({ groupPath, role });
  const add = (by: Actor, body: object) => () => by.call('post', PATH, body);
  const all = async () =>
    (await one.call('get', PATH)).body.items
      .map((item: { groupPath: string; role: string }) => `${item.groupPath} ${item.role}`)
      .sort();

  it.each(['group_role_mappings', 'audit_events'])('make it once (%s)', async (table) => {
    const sent = await meetAt(world.real, table, [
      add(one, grant('/Sales')),
      add(two, grant('/Sales')),
    ]);

    expect(statusesOf(sent).sort()).toEqual([201, 409]);
    expect(await all()).toEqual(['/Sales author']);
  });

  it('do not turn two into the same', async () => {
    const first = (await add(one, grant('/Sales'))()).body.id;
    const second = (await add(one, grant('/Support'))()).body.id;
    const rename = (by: Actor, id: string) => () =>
      by.call('patch', `${PATH}/${id}`, { groupPath: '/Both' });

    const sent = await meetAt(world.real, 'audit_events', [
      rename(one, first),
      rename(two, second),
    ]);

    expect(statusesOf(sent)).toEqual([200, 409]);
    expect(await all()).toEqual(['/Both author', '/Support author']);
  });

  it('change different fields of one, and both stay', async () => {
    const { id } = (await add(one, grant('/Sales'))()).body;

    const sent = await meetAt(world.real, 'audit_events', [
      () => one.call('patch', `${PATH}/${id}`, { groupPath: '/New' }),
      () => two.call('patch', `${PATH}/${id}`, { role: 'manager' }),
    ]);

    expect(statusesOf(sent)).toEqual([200, 200]);
    expect(await all()).toEqual(['/New manager']);
  });
});
