import { McpSettings, type McpToolGroup } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { place, seedTree, type Tree } from '../../__tests__/org-tree-world.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { ask, toolsOf } from './ask.js';
import { assistantApp, assistantToken } from './assistant-app.js';

const TOOLS = [
  'find_people',
  'get_person',
  'list_groups',
  'list_group_members',
  'list_teams',
  'list_team_members',
] as const;
type Tool = (typeof TOOLS)[number];
const OF_A_TEAM: readonly Tool[] = ['find_people', 'get_person', 'list_teams', 'list_team_members'];

let w: World;
let idp: FakeIdentityProvider;
let app: ReturnType<typeof assistantApp>;
let tree: Tree;
let args: Record<Tool, Record<string, unknown>>;
const people: Record<string, Actor> = {};

beforeAll(async () => {
  w = await openWorld({ mcp: true });
  idp = await startIdentityProvider();
  app = assistantApp(w.db, idp);
  tree = await seedTree(w.db);
  const { org: organisationId, sales: orgUnitId } = tree;
  people.admin = await w.actor(['admin'], organisationId);
  people.manager = await w.actor([], organisationId);
  people.creator = await w.actor(['author'], organisationId);
  people.learner = await w.actor([], organisationId);
  people.stranger = await w.actor(['admin'], w.otherOrg);
  await w.db
    .insert(schema.roleAssignments)
    .values({ organisationId, orgUnitId, userId: people.manager.id, role: 'manager' });
  const ada = await seedPerson(w.db, organisationId, { displayName: 'Ada', status: 'active' });
  await place(w.db, organisationId, orgUnitId, ada);
  const [group] = await w.db
    .insert(schema.groups)
    .values({ organisationId, name: 'First aid' })
    .returning({ id: schema.groups.id });
  await w.db.insert(schema.groupMembers).values({ organisationId, groupId: group.id, userId: ada });
  args = {
    find_people: { q: 'ada' },
    get_person: { id: ada },
    list_groups: {},
    list_group_members: { id: group.id },
    list_teams: { parentId: orgUnitId },
    list_team_members: { id: orgUnitId },
  };
});
afterAll(async () => {
  await idp.close();
  await w.close();
});

/** The person's own assistant, with a token the sign-in server gave it. */
async function assistantOf(who: string) {
  const { id } = people[who];
  const row = await w.db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, id) });
  const token = await assistantToken(idp, row?.externalId ?? '');
  return {
    offered: async () => (await toolsOf(app, token)).map(({ name }) => name),
    use: (tool: Tool) => ask(app, token, tool, args[tool]),
  };
}

async function turnOff(...groupsOff: McpToolGroup[]) {
  const { admin } = people;
  const { groups: _, ...now } = McpSettings.parse((await admin.call('get', '/admin/mcp')).body);
  const { enabled, claude, chatgpt, version } = now;
  const body = { enabled, claude, chatgpt, version, groupsOff };
  expect((await admin.call('patch', '/admin/mcp', body)).status).toBe(200);
}

const WHO: [string, readonly Tool[]][] = [
  ['admin', TOOLS],
  ['manager', OF_A_TEAM],
  ['creator', []],
  ['learner', []],
];
const CASES = WHO.flatMap(([who, theirs]) =>
  TOOLS.map((tool) => [who, tool, theirs.includes(tool)] as const),
);

describe('with the tools for people on', () => {
  beforeAll(() => turnOff());

  it.each(CASES)('%s and %s: %s', async (who, tool, theirs) => {
    const { offered, use } = await assistantOf(who);
    expect((await offered()).includes(tool)).toBe(theirs);
    const { failed, text } = await use(tool);
    expect(failed, text).toBe(!theirs);
    expect(text).toContain(theirs ? '"id"' : `Tool ${tool} not found`);
  });

  it.each(TOOLS)('%s gives another company nothing', async (tool) => {
    const { failed, text } = await (await assistantOf('stranger')).use(tool);
    expect(text).not.toMatch(/Ada|First aid|Sales/);
    if ('id' in args[tool] || 'parentId' in args[tool]) {
      expect([failed, JSON.parse(text)]).toMatchObject([true, { error: { code: 'not_found' } }]);
    } else {
      expect(JSON.parse(text)).toEqual({ items: [], nextCursor: null });
    }
  });
});

describe('with the tools for people off', () => {
  beforeAll(() => turnOff('people'));
  afterAll(() => turnOff());

  it.each(CASES)('%s and %s: gone, also where it was there (%s)', async (who, tool) => {
    const { offered, use } = await assistantOf(who);
    const names = await offered();
    expect(names).toContain('get_current_user');
    expect(names).not.toContain(tool);
    const { failed, text } = await use(tool);
    expect([failed, text]).toEqual([true, expect.stringContaining(`Tool ${tool} not found`)]);
  });

  it('leaves the pages, the other tools and other companies as they are', async () => {
    expect((await people.admin.call('get', '/people')).status).toBe(200);
    expect(await (await assistantOf('admin')).offered()).toContain('list_courses_i_manage');
    expect(await (await assistantOf('stranger')).offered()).toEqual(expect.arrayContaining(TOOLS));
  });
});
