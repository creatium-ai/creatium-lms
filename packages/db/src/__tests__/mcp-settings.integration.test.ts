import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getMcpSettings, type McpSettingsInput, updateMcpSettings } from '../mcp-settings.js';
import { roleAssignments, type McpToolGroupName } from '../schema.js';
import { pageOf } from './audit-log.js';
import { policy, seedActor, auditAbout } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
const access = policy('roles');
const start = { enabled: true, chatgpt: true, claude: true, write: false, version: 0 };
// They show other people's data, so an admin turns them on.
const defaults = { ...start, groupsOff: ['people', 'progress'] as McpToolGroupName[] };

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

it('takes the same change sent again as saved, once', async () => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'it_admin');
  const save = (input: McpSettingsInput) => updateMcpSettings(db, admin, access, input);
  const turn: McpSettingsInput = { ...start, claude: false, groups: [{ id: 'people', on: true }] };
  const first = await save(turn);
  expect(first).toMatchObject({ status: 'updated', settings: { version: 1 } });
  expect(await save(turn)).toEqual(first);
  expect(await auditAbout(db, org)).toHaveLength(1);
  // Someone else turned something since: the old page is told so, and undoes nothing.
  const other = { ...start, version: 1, claude: false, chatgpt: false };
  expect((await save(other)).status).toBe('updated');
  expect(await save(turn)).toEqual({ status: 'conflict' });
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
  expect(await updateMcpSettings(db, admin, access, defaults)).toEqual({ status: 'conflict' });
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
    const details = async () => (await auditAbout(db, org)).map((event) => event.details);
    return { org, save, details };
  }

  it('start with those that show other people, also in a row that does not name them', async () => {
    const org = await seedOrganisation(t.db);
    expect((await getMcpSettings(t.db, org)).groupsOff).toEqual(['people', 'progress']);
    await t.db.execute(
      sql`insert into mcp_settings (organisation_id, enabled, chatgpt, claude, version)
          values (${org}, true, true, false, 3)`,
    );
    expect((await getMcpSettings(t.db, org)).groupsOff).toEqual(['people', 'progress']);
  });

  it('move only when they are named, and the record says only what moved', async () => {
    const { org, save, details } = await world();
    const first = await save({ ...start, groups: [{ id: 'courses', on: false }] });
    expect(first.groupsOff).toEqual(['courses', 'people', 'progress']);
    const second = await save({
      ...start,
      version: 1,
      groups: [
        { id: 'progress', on: false },
        { id: 'people', on: true },
      ],
    });
    expect(second).toEqual({ ...defaults, groupsOff: ['courses', 'progress'], version: 2 });
    expect(await getMcpSettings(t.db, org)).toEqual(second);
    expect(await details()).toEqual(
      expect.arrayContaining([
        { changed: ['tools'], toolsOff: ['courses'] },
        { changed: ['tools'], toolsOn: ['people'] },
      ]),
    );
  });

  it.each([
    ['no groups', undefined],
    ['an empty list', []],
  ])('stay as they are with %s', async (_what, groups) => {
    const { save, details } = await world();
    const saved = await save({ ...start, claude: false, groups });
    expect(saved).toEqual({ ...defaults, claude: false, version: 1 });
    expect(await details()).toEqual([{ changed: ['claude'] }]);
  });

  it('are no change when they are named as they are', async () => {
    const { save, details } = await world();
    const saved = await save({ ...start, groups: [{ id: 'people', on: false }] });
    expect(saved).toEqual(defaults);
    expect(await details()).toEqual([]);
  });
});
