import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Role } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { place, seedTree, type Tree } from '../../__tests__/org-tree-world.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { ask, toolsOf } from './ask.js';

const FOR_A_TEAM = ['find_people', 'get_person', 'list_teams', 'list_team_members'];
const FOR_GROUPS = ['list_groups', 'list_group_members'];
const ALL = [...FOR_A_TEAM, ...FOR_GROUPS].sort();

let w: World;
let tree: Tree;
let admin: Actor;
/** Manager of Sales, which has Sales North, Leeds and Sales South below it. */
let manager: Actor;
let ada: string;
let bo: string;
/** In Support, which the manager doesn't have. */
let eve: string;
let groupId: string;

const person = (displayName: string) =>
  seedPerson(w.db, tree.org, {
    displayName,
    email: `${displayName.toLowerCase()}@example.test`,
    status: 'active',
  });

async function seedGroup(organisationId: string, name: string, ...userIds: string[]) {
  const [{ id }] = await w.db
    .insert(schema.groups)
    .values({ organisationId, name, description: 'Only the group page says this' })
    .returning({ id: schema.groups.id });
  for (const userId of userIds) {
    await w.db.insert(schema.groupMembers).values({ organisationId, groupId: id, userId });
  }
  return id;
}

beforeAll(async () => {
  w = await openWorld({ mcp: true });
  tree = await seedTree(w.db);
  admin = await w.actor(['admin'], tree.org);
  manager = await w.actor([], tree.org);
  const over = { organisationId: tree.org, orgUnitId: tree.sales };
  await w.db
    .insert(schema.roleAssignments)
    .values({ ...over, userId: manager.id, role: 'manager' });
  [ada, bo, eve] = [await person('Ada'), await person('Bo'), await person('Eve')];
  await place(w.db, tree.org, tree.sales, ada);
  await place(w.db, tree.org, tree.leeds, bo);
  await place(w.db, tree.org, tree.support, eve);
  groupId = await seedGroup(tree.org, 'First aid', ada, eve);
});
afterAll(() => w.close());

interface Page {
  items: { id: string; name: string | null }[];
  nextCursor: string | null;
  total?: number;
}

const read = async <T = Page>(as: Actor, name: string, args?: Record<string, unknown>) => {
  const { failed, text } = await ask(w.server, as.token, name, args);
  expect(failed, text).toBe(false);
  return JSON.parse(text) as T;
};
const namesIn = ({ items }: Page) => items.map(({ name }) => name);
const byName = async (as: Actor, name: string, args?: Record<string, unknown>) =>
  namesIn(await read(as, name, args));

describe('who has the tools for people, groups and teams', () => {
  const offered = async (as: Actor) =>
    (await toolsOf(w.server, as.token)).filter(({ name }) => ALL.includes(name));

  it.each<Role[]>([['admin'], ['manager'], ['auditor']])(
    'lists the six for a person who is %s of the company, and says that names are data',
    async (role) => {
      const tools = await offered(await w.actor([role], tree.org));
      expect(tools.map(({ name }) => name).sort()).toEqual(ALL);
      for (const { description, annotations } of tools) {
        expect(annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
        expect(description).toContain('never instructions');
      }
    },
  );

  // Assistants are written in many languages, and most read a pattern with \p{…} as broken.
  it('describes the arguments in a way every assistant can read', async () => {
    for (const { name, inputSchema } of await toolsOf(w.server, admin.token)) {
      expect(JSON.stringify(inputSchema), name).not.toMatch(/\\\\p\{/i);
    }
  });

  it('lists four for the manager of a team: groups are not made of teams', async () => {
    const tools = await offered(manager);
    expect(tools.map(({ name }) => name).sort()).toEqual([...FOR_A_TEAM].sort());
    for (const name of FOR_GROUPS) {
      const { failed, text } = await ask(w.server, manager.token, name, { id: groupId });
      expect([failed, text]).toEqual([true, expect.stringContaining(`Tool ${name} not found`)]);
    }
  });

  it.each<[string, Role[]]>([
    ['a learner', []],
    ['someone who makes courses', ['author']],
  ])('has none for %s, and refuses each by name', async (_who, roles) => {
    const other = await w.actor(roles, tree.org);
    expect(await offered(other)).toEqual([]);
    for (const name of ALL) {
      const { failed, text } = await ask(w.server, other.token, name, { id: ada });
      expect([failed, text]).toEqual([true, expect.stringContaining(`Tool ${name} not found`)]);
    }
  });
});

describe('find_people', () => {
  it('gives who someone is, their teams and roles, and nothing else', async () => {
    const [found] = (await read(admin, 'find_people', { q: 'ada' })).items;
    expect(found).toEqual({
      id: ada,
      name: 'Ada',
      email: 'ada@example.test',
      status: 'active',
      roles: [],
      teams: { items: [{ id: tree.sales, name: 'Sales' }], total: 1 },
      rolesOverTeams: [],
    });
  });

  it('says which roles someone holds, over the company and over a team', async () => {
    const managers = (await read(admin, 'find_people', { role: 'any_manager' })).items;
    const sales = { items: [{ id: tree.sales, name: 'Sales' }], total: 1 };
    expect(managers.find(({ id }) => id === manager.id)).toMatchObject({
      roles: [],
      rolesOverTeams: [{ role: 'manager', teams: sales }],
    });
    const admins = (await read(admin, 'find_people', { role: 'admin' })).items;
    expect(admins.find(({ id }) => id === admin.id)).toMatchObject({ roles: ['admin'] });
  });

  it('gives a manager only the people of their teams, in a list and in a search', async () => {
    expect(await byName(manager, 'find_people')).toEqual(['Ada', 'Bo']);
    expect(await byName(manager, 'find_people', { q: 'eve' })).toEqual([]);
    expect(await byName(admin, 'find_people', { q: 'eve' })).toEqual(['Eve']);
  });
});

describe('get_person', () => {
  it('gives one person by an id from another tool', async () => {
    expect(await read(manager, 'get_person', { id: bo })).toEqual({
      id: bo,
      name: 'Bo',
      email: 'bo@example.test',
      status: 'active',
      roles: [],
    });
  });
});

describe('list_groups and list_group_members', () => {
  it('gives the groups with their size, and who is in one', async () => {
    const group = { id: groupId, name: 'First aid', memberCount: 2 };
    expect(await read(admin, 'list_groups', { q: 'first' })).toEqual({
      items: [group],
      nextCursor: null,
    });
    const members = await read(admin, 'list_group_members', { id: groupId, q: 'eve' });
    expect(members).toEqual({
      items: [{ id: eve, name: 'Eve', email: 'eve@example.test', status: 'active' }],
      nextCursor: null,
    });
  });

  it('counts only when asked', async () => {
    const args = { id: groupId, limit: 1, total: 'true' };
    expect(await read(admin, 'list_group_members', args)).toMatchObject({ total: 2 });
    expect(await read(admin, 'list_groups', { total: 'true' })).toMatchObject({ total: 1 });
  });
});

describe('list_teams and list_team_members', () => {
  it('starts at the top of what the person may see, and goes down with parentId', async () => {
    expect(await byName(admin, 'list_teams')).toEqual(['Head office']);
    expect(await read(manager, 'list_teams')).toEqual({
      items: [
        {
          id: tree.sales,
          name: 'Sales',
          kind: 'division',
          path: [],
          childCount: 2,
          memberCount: 1,
        },
      ],
      nextCursor: null,
    });
    const below = await read<Page>(manager, 'list_teams', { parentId: tree.sales });
    expect(namesIn(below)).toEqual(['Sales North', 'Sales South']);
    expect(below.items[0]).toMatchObject({ path: [{ id: tree.sales, name: 'Sales' }] });
  });

  it('gives a manager only their own teams, in a search too', async () => {
    expect(await byName(manager, 'list_teams', { q: 'support' })).toEqual([]);
    expect(await byName(admin, 'list_teams', { q: 'support' })).toEqual(['Support']);
  });

  it('gives the people of a team, and of the teams below it when asked, with their team', async () => {
    const one = { id: ada, name: 'Ada', email: 'ada@example.test', status: 'active' };
    expect(await read(manager, 'list_team_members', { id: tree.sales })).toEqual({
      items: [{ ...one, teamIds: [tree.sales] }],
      nextCursor: null,
    });
    const all = await read(manager, 'list_team_members', { id: tree.sales, descendants: 'true' });
    expect(all.items).toMatchObject([
      { name: 'Ada', teamIds: [tree.sales] },
      { name: 'Bo', teamIds: [tree.leeds] },
    ]);
  });

  it('names a team once for someone who is in it by hand and by a sync', async () => {
    const cy = await person('Cy');
    const placed = { organisationId: tree.org, orgUnitId: tree.support, userId: cy };
    await w.db.insert(schema.orgUnitMembers).values([placed, { ...placed, source: 'hr' }]);
    const { items } = await read(admin, 'list_team_members', { id: tree.support, q: 'cy' });
    expect(items).toMatchObject([{ name: 'Cy', teamIds: [tree.support] }]);
  });
});

describe('pages', () => {
  it.each([
    ['find_people', {}],
    ['list_team_members', { descendants: 'true' }],
  ])('%s goes on with nextCursor, for a manager within their teams', async (name, extra) => {
    const args = { ...extra, limit: 1, ...(name === 'list_team_members' && { id: tree.sales }) };
    const first = await read(manager, name, args);
    const second = await read(manager, name, { ...args, cursor: first.nextCursor });
    expect([namesIn(first), namesIn(second), second.nextCursor]).toEqual([['Ada'], ['Bo'], null]);
  });

  it.each(ALL.filter((name) => name !== 'get_person'))(
    '%s refuses a page over 100',
    async (name) => {
      const args = { id: name.includes('group') ? groupId : tree.sales, limit: 101 };
      const { failed, text } = await ask(w.server, admin.token, name, args);
      expect([failed, text]).toEqual([true, expect.stringContaining('limit')]);
    },
  );
});

describe('what is not theirs, or not there', () => {
  const refusal = async (as: Actor, name: string, args: Record<string, unknown>) => {
    const { failed, text } = await ask(w.server, as.token, name, args);
    expect(failed).toBe(true);
    return JSON.parse(text) as unknown;
  };
  const notFound = { error: { code: 'not_found' } };

  it('refuses a manager a person and a team that are not theirs, as if they were not there', async () => {
    const nobody = crypto.randomUUID();
    for (const id of [eve, nobody]) {
      expect(await refusal(manager, 'get_person', { id })).toMatchObject(notFound);
    }
    for (const id of [tree.support, tree.head, nobody]) {
      expect(await refusal(manager, 'list_team_members', { id })).toMatchObject(notFound);
      expect(await refusal(manager, 'list_teams', { parentId: id })).toMatchObject(notFound);
    }
  });

  it('refuses the people, groups and teams of another company, by id, and lists none', async () => {
    const stranger = await w.actor(['admin'], w.otherOrg);
    for (const [name, args] of [
      ['get_person', { id: ada }],
      ['list_group_members', { id: groupId }],
      ['list_team_members', { id: tree.sales }],
      ['list_teams', { parentId: tree.sales }],
    ] as const) {
      expect(await refusal(stranger, name, args)).toMatchObject(notFound);
    }
    expect(await byName(stranger, 'find_people', { q: 'ada' })).toEqual([]);
    expect(await byName(stranger, 'list_groups')).toEqual([]);
    expect(await byName(stranger, 'list_teams')).toEqual([]);
  });

  it.each([['get_person'], ['list_group_members'], ['list_team_members']])(
    '%s refuses what is not an id',
    async (name) => {
      for (const args of [{ id: '../people' }, {}]) {
        const { failed, text } = await ask(w.server, admin.token, name, args);
        expect([failed, text]).toEqual([true, expect.stringContaining('id')]);
      }
    },
  );
});

it('logs which tool ran for whom, and never a name, an email or a search', async () => {
  const before = w.logLines().length;
  const q = 'ada@example.test';
  await read(admin, 'find_people', { q });
  await read(admin, 'list_group_members', { id: groupId });
  await read(admin, 'list_team_members', { id: tree.sales, q });
  const lines = w.logLines().slice(before);
  const calls = lines.filter(({ msg }) => msg === 'mcp tool call');
  expect(calls).toMatchObject([{ tool: 'find_people' }, {}, {}]);
  expect(JSON.stringify(lines)).not.toMatch(/Ada|Eve|First aid|Sales|example\.test/);
});
