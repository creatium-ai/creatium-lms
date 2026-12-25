import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getMcpSettings, type McpSettingsInput, updateMcpSettings } from '../mcp-settings.js';
import { MCP_TOOL_GROUPS, roleAssignments, type McpToolGroupName } from '../schema.js';
import { pageOf } from './audit-log.js';
import { policy, seedActor, auditAbout } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
const access = policy('roles');
const defaults = {
  enabled: true,
  chatgpt: true,
  claude: true,
  // They show other people's data, so an admin turns them on.
  groupsOff: ['people', 'progress'] as McpToolGroupName[],
  version: 0,
};

it('preserves existing access until configured and scopes preferences and audit to one organisation', async () => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'it_admin');
  expect(await getMcpSettings(db, org)).toEqual(defaults);
  const input = { ...defaults, chatgpt: false };
  const settings = { ...input, version: 1 };
  expect(await updateMcpSettings(db, admin, access, input)).toEqual({
    status: 'updated',
    settings,
  });
  expect(await getMcpSettings(db, org)).toEqual(settings);
  expect(await getMcpSettings(db, await seedOrganisation(db))).toEqual(defaults);
  const page = await pageOf(db, org);
  expect(page.events).toMatchObject([
    {
      action: 'mcp.settings_updated',
      subject: { type: 'organisation', id: org, status: 'active' },
      details: { changed: ['chatgpt'] },
    },
  ]);
  const peer = await seedOrganisation(db);
  const other = await seedActor(db, peer, 'it_admin');
  await updateMcpSettings(db, other, access, input);
  expect(await updateMcpSettings(db, admin, access, { ...settings, enabled: false })).toEqual({
    status: 'updated',
    settings: { ...settings, enabled: false, version: 2 },
  });
  expect(await getMcpSettings(db, org)).toEqual({ ...settings, enabled: false, version: 2 });
  expect(await getMcpSettings(db, peer)).toEqual(settings);
});

it('rejects unknown and stale versions without mutating the settings or audit log', async () => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'it_admin');
  const write = (version: number) =>
    updateMcpSettings(db, admin, access, { ...defaults, claude: false, version });
  expect(await updateMcpSettings(db, admin, access, defaults)).toEqual({
    status: 'updated',
    settings: defaults,
  });
  expect(await auditAbout(db, org)).toHaveLength(0);
  expect(await write(1)).toEqual({ status: 'conflict' });
  expect((await write(0)).status).toBe('updated');
  expect(await write(0)).toEqual({ status: 'conflict' });
  const saved = { ...defaults, claude: false, version: 1 };
  expect(await write(1)).toEqual({ status: 'updated', settings: saved });
  expect(await auditAbout(db, org)).toHaveLength(1);
  expect((await updateMcpSettings(db, admin, access, { ...saved, enabled: false })).status).toBe(
    'updated',
  );
  expect(await write(1)).toEqual({ status: 'conflict' });
  expect(await getMcpSettings(db, org)).toEqual({ ...saved, enabled: false, version: 2 });
  expect(await auditAbout(db, org)).toHaveLength(2);
});

it('rechecks permissions inside the transaction after the administrator loses access', async () => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'it_admin');
  await db.delete(roleAssignments).where(eq(roleAssignments.userId, admin.id));
  expect(await updateMcpSettings(db, admin, access, { ...defaults, enabled: false })).toEqual({
    status: 'not_allowed',
  });
  expect(await getMcpSettings(db, org)).toEqual(defaults);
  expect(await auditAbout(db, org)).toHaveLength(0);
});

describe('the groups of tools that are off', () => {
  async function world() {
    const { db } = t;
    const org = await seedOrganisation(db);
    const admin = await seedActor(db, org, 'it_admin');
    const save = async (input: McpSettingsInput) => {
      const result = await updateMcpSettings(db, admin, access, input);
      if (result.status !== 'updated') {
        throw new Error(`not saved: ${result.status}`);
      }
      return result.settings;
    };
    /** A save by an admin who was shown every group. */
    const move = (input: McpSettingsInput) => save({ ...input, groupsShown: MCP_TOOL_GROUPS });
    const details = async () => (await auditAbout(db, org)).map((event) => event.details);
    return { org, save, move, details };
  }

  it('are kept in one order, and the record says which were turned off and on', async () => {
    const { org, move, details } = await world();
    const saved = await move({ ...defaults, groupsOff: ['progress', 'courses'] });
    expect(saved).toEqual({ ...defaults, groupsOff: ['courses', 'progress'], version: 1 });
    expect(await getMcpSettings(t.db, org)).toEqual(saved);

    await move({ ...saved, groupsOff: ['courses', 'people'] });

    expect(await details()).toEqual(
      expect.arrayContaining([
        { changed: ['tools'], toolsOff: ['courses'], toolsOn: ['people'] },
        { changed: ['tools'], toolsOff: ['people'], toolsOn: ['progress'] },
      ]),
    );
  });

  it('stay as they are for a caller that does not name them', async () => {
    const { save, move, details } = await world();
    const first = await move({ ...defaults, groupsOff: ['people'] });
    const { groupsOff: _groups, ...older } = first;
    const saved = await save({ ...older, claude: false });
    expect(saved).toEqual({ ...first, claude: false, version: 2 });
    expect(await details()).toContainEqual({ changed: ['claude'] });
  });

  it('are no change when the same ones are named in another order', async () => {
    const { move, details } = await world();
    const saved = await move({ ...defaults, groupsOff: ['learning', 'people'] });
    expect(await move({ ...saved, groupsOff: ['people', 'learning'] })).toEqual(saved);
    expect(await details()).toHaveLength(1);
  });

  it('start with those that show other people, also in a row that does not name them', async () => {
    const org = await seedOrganisation(t.db);
    expect((await getMcpSettings(t.db, org)).groupsOff).toEqual(['people', 'progress']);
    await t.db.execute(
      sql`insert into mcp_settings (organisation_id, enabled, chatgpt, claude, version)
          values (${org}, true, true, false, 3)`,
    );
    expect((await getMcpSettings(t.db, org)).groupsOff).toEqual(['people', 'progress']);
  });

  it('are on once an admin who is shown them turns them on, and the record says only that', async () => {
    const { org, move, details } = await world();
    await move({ ...defaults, groupsOff: ['progress'] });
    expect((await getMcpSettings(t.db, org)).groupsOff).toEqual(['progress']);
    expect(await details()).toEqual([{ changed: ['tools'], toolsOn: ['people'] }]);
  });

  it('keep the state they had when the admin was not shown them, whatever the save says', async () => {
    const { save, move, details } = await world();
    const groupsShown = ['learning', 'courses'] as const;

    const first = await save({ ...defaults, groupsOff: ['courses'], groupsShown });
    expect(first.groupsOff).toEqual(['courses', 'people', 'progress']);
    expect(await details()).toEqual([{ changed: ['tools'], toolsOff: ['courses'] }]);

    const on = await move({ ...first, groupsOff: ['progress'] });
    const last = await save({ ...on, groupsOff: ['people'], groupsShown });
    expect(last).toEqual(on);
    expect(await details()).toHaveLength(2);
  });

  it('do not move at all for a caller that does not say what was shown', async () => {
    const { save, details } = await world();
    const saved = await save({ ...defaults, groupsOff: ['learning'] });
    expect(saved).toEqual(defaults);
    expect(await details()).toEqual([]);
  });
});
