import { McpSettings, type McpToolGroup } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { seedTree, type Tree } from '../../__tests__/org-tree-world.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { ask, toolsOf } from './ask.js';
import { assistantApp, assistantToken } from './assistant-app.js';

type Args = Record<string, unknown>;

interface SwitchCases<T extends string> {
  group: McpToolGroup;
  tools: readonly T[];
  /** Those the manager of one team has. */
  ofATeam: readonly T[];
  /** Fills the company, and gives arguments that answer with something in Sales for each tool. */
  seed: (w: World, tree: Tree) => Promise<Record<T, Args>>;
  /** What of it another company must never read. */
  theirs: RegExp;
}

type Who = 'admin' | 'auditor' | 'manager' | 'creator' | 'learner' | 'stranger';

/** One person of each kind; the manager holds Sales, and the stranger runs another company. */
async function seedPeople(w: World, { org, sales }: Tree): Promise<Record<Who, Actor>> {
  const manager = await w.actor([], org);
  const role = { organisationId: org, orgUnitId: sales, userId: manager.id, role: 'manager' };
  await w.db.insert(schema.roleAssignments).values(role);
  return {
    admin: await w.actor(['admin'], org),
    // Offered to nobody new, but kept by those who hold it.
    auditor: await w.actor(['auditor'], org),
    manager,
    creator: await w.actor(['author'], org),
    learner: await w.actor([], org),
    stranger: await w.actor(['admin'], w.otherOrg),
  };
}

/** Moves the switch of one group, as the settings page does. */
export async function turn(admin: Actor, group: McpToolGroup, on: boolean) {
  const now = McpSettings.parse((await admin.call('get', '/admin/mcp')).body);
  const { enabled, claude, chatgpt, version } = now;
  const body = { enabled, claude, chatgpt, version, groups: [{ id: group, on }] };
  expect((await admin.call('patch', '/admin/mcp', body)).status).toBe(200);
}

/** A group of tools for every role, with its switch on and off, with real assistant sign-ins. */
export function describeSwitch<T extends string>(cases: SwitchCases<T>): void {
  const { group, tools, ofATeam, seed, theirs } = cases;
  let w: World;
  let idp: FakeIdentityProvider;
  let app: ReturnType<typeof assistantApp>;
  let people: Record<Who, Actor>;
  let args: Record<T, Args>;

  beforeAll(async () => {
    w = await openWorld({ mcp: true });
    idp = await startIdentityProvider();
    app = assistantApp(w.db, idp);
    const tree = await seedTree(w.db);
    people = await seedPeople(w, tree);
    args = await seed(w, tree);
  });
  afterAll(async () => {
    await idp.close();
    await w.close();
  });

  /** The person's own assistant, with a token the sign-in server gave it. */
  async function assistantOf(who: Who) {
    const { id } = people[who];
    const row = await w.db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, id) });
    const token = await assistantToken(idp, row?.externalId ?? '');
    return {
      offered: async () => (await toolsOf(app, token)).map(({ name }) => name),
      use: (tool: T) => ask(app, token, tool, args[tool]),
    };
  }

  const has: [Who, readonly T[]][] = [
    ['admin', tools],
    ['auditor', tools],
    ['manager', ofATeam],
    ['creator', []],
    ['learner', []],
  ];
  const each = has.flatMap(([who, given]) =>
    tools.map((tool) => [who, tool, given.includes(tool)] as const),
  );

  it(`has no tool of ${group} before an admin turns them on`, async () => {
    for (const who of ['admin', 'stranger'] as const) {
      const { offered, use } = await assistantOf(who);
      const names = await offered();
      expect(names).toContain('list_courses_i_manage');
      expect(names.filter((name) => tools.some((tool) => tool === name))).toEqual([]);
      expect(await use(tools[0])).toMatchObject({ failed: true });
    }
  });

  describe(`with the tools of ${group} on`, () => {
    beforeAll(async () => {
      await turn(people.admin, group, true);
      await turn(people.stranger, group, true);
    });

    it.each(each)('%s and %s: %s', async (who, tool, given) => {
      const { offered, use } = await assistantOf(who);
      expect((await offered()).includes(tool)).toBe(given);
      const { failed, text } = await use(tool);
      expect(failed, text).toBe(!given);
      expect(text).toContain(given ? '"id"' : `Tool ${tool} not found`);
    });

    it.each(tools)('%s gives another company nothing', async (tool) => {
      const { failed, text } = await (await assistantOf('stranger')).use(tool);
      expect(text).not.toMatch(theirs);
      const asksById = Object.values(args[tool]).some((value) => /^[\da-f-]{36}$/.test(`${value}`));
      if (asksById) {
        expect([failed, JSON.parse(text)]).toMatchObject([true, { error: { code: 'not_found' } }]);
      } else {
        expect(JSON.parse(text)).toEqual({ items: [], nextCursor: null });
      }
    });
  });

  describe(`with the tools of ${group} off`, () => {
    beforeAll(() => turn(people.admin, group, false));
    afterAll(() => turn(people.admin, group, true));

    it.each(each)('%s and %s: gone, also where it was there (%s)', async (who, tool) => {
      const { offered, use } = await assistantOf(who);
      const names = await offered();
      expect(names).toContain('get_current_user');
      expect(names).not.toContain(tool);
      const { failed, text } = await use(tool);
      expect([failed, text]).toEqual([true, expect.stringContaining(`Tool ${tool} not found`)]);
    });

    it('leaves the pages, the other tools and other companies as they are', async () => {
      expect((await people.admin.call('get', '/people')).status).toBe(200);
      expect((await people.admin.call('get', '/progress/courses')).status).toBe(200);
      expect(await (await assistantOf('admin')).offered()).toContain('list_courses_i_manage');
      expect(await (await assistantOf('stranger')).offered()).toEqual(
        expect.arrayContaining([...tools]),
      );
    });
  });
}
