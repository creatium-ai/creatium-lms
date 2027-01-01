import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { TOOL_VALUES } from '../../__tests__/lti-seeds.js';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { removeLtiTool } from '../../lti/tools.js';
import { type PeopleActor } from '../../people/index.js';
import { ltiAddons, ltiTools } from '../../schema.js';
import { addonsOf, installAddon, type NewAddon } from '../index.js';

const ADMINS = policy('roles');
const NEW: NewAddon = {
  domain: 'tool.example.test',
  hosts: ['tool.example.test'],
  maker: 'A made-up maker',
  asked: { fields: ['name'], roster: 'off', events: [] },
  tool: TOOL_VALUES,
};
const webhook = (limit = 5) => ({
  id: crypto.randomUUID(),
  url: 'https://tool.example.test/hook',
  events: ['course.completed' as const],
  secret: { sealedKey: 'sealed', sealedWith: 'k1' },
  limit,
});
let t: OpenTestDb;
let admin: PeopleActor;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const install = (changes: Partial<NewAddon> = {}, by = admin) =>
  installAddon(t.db, by, ADMINS, { ...NEW, ...changes });
const countTools = async () =>
  (await t.db.select().from(ltiTools)).filter(
    ({ organisationId }) => organisationId === admin.organisationId,
  ).length;

it('adds the tool, who makes it and its webhook, each in the log', async () => {
  const made = await install({ webhook: webhook() });
  const { id } = made as { id: string };
  const [addon] = await addonsOf(t.db, admin.organisationId, NEW.hosts);
  expect(addon).toMatchObject({ toolId: id, asked: NEW.asked });
  const actions = async (about: string) =>
    (await auditAbout(t.db, about)).map(({ action }) => action).sort();
  expect(await actions(id)).toEqual(['addon.installed', 'lti_tool.registered']);
  expect(await actions(admin.organisationId)).toContain('webhook.added');
});

it('leaves nothing behind when there is no room for its webhook', async () => {
  expect(await install({ webhook: webhook(0) })).toBe('too_many');
  expect(await countTools()).toBe(0);
});

it('is refused to somebody who may not add tools', async () => {
  const learner = await seedActor(t.db, admin.organisationId, 'learner');
  expect(await install({}, learner)).toBe('not_allowed');
  expect(await countTools()).toBe(0);
});

it('is there once, also for two admins at the same moment, until its tool is removed', async () => {
  const both = await Promise.all([install(), install()]);
  const [made] = both.filter((one) => typeof one !== 'string');
  expect(both).toContain('there');
  expect(await removeLtiTool(t.db, admin, ADMINS, made.id)).toBe('removed');
  expect(await t.db.select().from(ltiAddons)).not.toContainEqual(
    expect.objectContaining({ toolId: made.id }),
  );
  expect(typeof (await install())).not.toBe('string');
});
