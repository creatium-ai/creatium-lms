import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { seedLtiTool, TOOL_VALUES } from '../../__tests__/lti-seeds.js';
import { seedItem, seedModule, toolItem } from '../../__tests__/module-seeds.js';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type LtiToolRow } from '../../lti/tools.js';
import { type PeopleActor } from '../../people/index.js';
import { courseItems, courses, libraryItems, ltiAddons, ltiTools, webhooks } from '../../schema.js';
import { changeWebhookEvents } from '../../webhooks/index.js';
import {
  addonNow,
  countStaying,
  installAddon,
  setAddonPaused,
  updateAddon,
  type AddonEdit,
  type AddonNow,
} from '../index.js';

const ADMINS = policy('roles');
const DOMAIN = 'tool.example.test';
const ABOUT = {
  domain: DOMAIN,
  hosts: [DOMAIN],
  maker: 'A made-up maker',
  description: 'Made up.',
  asked: { fields: ['name' as const], roster: 'off' as const, events: [] },
};
const webhook = (path: string) => ({
  id: crypto.randomUUID(),
  url: `https://${DOMAIN}/${path}`,
  events: ['course.completed' as const],
  secret: { sealedKey: 'sealed', sealedWith: 'k1' },
  limit: 1,
});
let t: OpenTestDb;
let admin: PeopleActor;
let now: AddonNow;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
  await installAddon(t.db, admin, ADMINS, {
    ...ABOUT,
    tool: TOOL_VALUES,
    webhook: webhook('hook'),
  });
  now = await seenNow();
});

const seenNow = async () => (await addonNow(t.db, admin.organisationId, DOMAIN)) as AddonNow;
const update = (changes: Partial<AddonEdit> = {}, by = admin) =>
  updateAddon(t.db, by, ADMINS, {
    ...ABOUT,
    ...{ seen: now.seen, tool: {}, webhooks: { ends: [] }, ...changes },
  });
const itsWebhooks = () => t.db.select().from(webhooks).where(eq(webhooks.toolId, now.tool.id));

it('takes what the new file says, keeps its ids and its pause, and is in the log', async () => {
  await setAddonPaused(t.db, admin, ADMINS, now.tool.id, { paused: true });
  const hosts = [DOMAIN, 'next.example.test'];
  const tool = { loginUrl: 'https://next.example.test/login', allowedFields: ['name' as const] };
  const updated = (await update({ hosts, tool, description: undefined })) as LtiToolRow;
  const { id, clientId, name } = now.tool;
  expect(updated).toMatchObject({ id, clientId, name, ...tool });
  const [addon] = await t.db.select().from(ltiAddons).where(eq(ltiAddons.toolId, id));
  expect(addon).toMatchObject({ hosts, description: null });
  expect(addon.pausedAt).not.toBeNull();
  const log = (await auditAbout(t.db, id)).map(({ action }) => action);
  expect(log).toContain('addon.updated');
});

it('changes nothing when anything of it was changed since it was seen', async () => {
  await t.db.update(ltiTools).set({ roster: 'names' }).where(eq(ltiTools.id, now.tool.id));
  expect(await update({ maker: 'Somebody else' })).toBe('changed_meanwhile');
  expect((await seenNow()).addon.maker).toBe(ABOUT.maker);
});

it('gives the place of the webhook that ends to the one that comes', async () => {
  const [old] = now.webhooks;
  const adds = webhook('next');
  expect(await update({ webhooks: { ends: [], adds } })).toBe('too_many');
  expect((await itsWebhooks()).map(({ id }) => id)).toEqual([old.id]);
  expect(typeof (await update({ webhooks: { ends: [old.id], adds } }))).not.toBe('string');
  expect((await itsWebhooks()).map(({ id }) => id)).toEqual([adds.id]);
});

it('keeps a webhook with its secret, and changes when it is told', async () => {
  const [{ id }] = now.webhooks;
  const keeps = { id, events: ['person.enrolled' as const] };
  await update({ webhooks: { ends: [], keeps } });
  expect(await itsWebhooks()).toMatchObject([{ ...keeps, sealedSecret: 'sealed' }]);
  // A page that was open before cannot save over it.
  const late = { id, events: ['course.completed' as const], revision: 0 };
  expect(await changeWebhookEvents(t.db, admin, ADMINS, late)).toBe('changed_meanwhile');
});

const OLD = TOOL_VALUES.targetLinkUri;
const NEXT = `https://${DOMAIN}/next`;

/** What opens the tool, each in the three places an address is kept, with its address. */
async function opens(toolId: string, contentUrl: string, ltiParams?: string) {
  const { title: _title, ...content } = { ...toolItem(toolId), contentUrl, ltiParams };
  const whole = await seedCourse(t.db, admin.organisationId, content);
  const made = { published: false, kind: null, contentUrl: null, completionRule: null };
  const courseId = await seedCourse(t.db, admin.organisationId, made);
  const module = await seedModule(t.db, { organisationId: admin.organisationId, courseId });
  const lesson = await seedItem(t.db, module, 0, { title: 'A lesson', ...content });
  const item = await seedLibraryItem(t.db, admin.organisationId, { title: 'An item', ...content });
  const { contentUrl: url, modulesRevision: revision, ltiParams: params } = courses;
  const course = async (id: string) =>
    (await t.db.select({ url, revision, params }).from(courses).where(eq(courses.id, id)))[0];
  return async () => {
    const [asWhole, around] = [await course(whole), await course(courseId)];
    const [its] = await t.db.select().from(courseItems).where(eq(courseItems.id, lesson));
    const [offered] = await t.db.select().from(libraryItems).where(eq(libraryItems.id, item));
    return {
      at: [asWhole.url, its.contentUrl, offered.contentUrl],
      revisions: [asWhole.revision, around.revision],
      params: [asWhole.params, its.ltiParams, offered.ltiParams].map(
        (kept) => kept && JSON.parse(kept),
      ),
      offeredAt: offered.updatedAt,
    };
  };
}

it('moves what opens at its address, and keeps what was chosen in it', async () => {
  const { id } = now.tool;
  // Its choice says nothing of where the address came from, as all did at first.
  const params = JSON.stringify({ toolId: id, url: OLD, custom: {} });
  const moved = await opens(id, OLD);
  const chosen = await opens(id, OLD, params);
  const elsewhere = await opens(id, `${OLD}?activity=2`);
  const ofOther = await opens((await seedLtiTool(t.db, admin.organisationId)).id, OLD);
  const kept = [chosen, elsewhere, ofOther];
  const before = await Promise.all(kept.map((read) => read()));

  await update({ tool: { targetLinkUri: NEXT } });
  // A page that was open before cannot save the old address again.
  expect(await moved()).toMatchObject({ at: [NEXT, NEXT, NEXT], revisions: [1, 1] });
  expect((await moved()).params).toEqual([null, null, null]);
  expect(await Promise.all(kept.map((read) => read()))).toEqual(before);

  now = await seenNow();
  await update({ maker: 'Somebody else' });
  expect(await moved()).toMatchObject({ at: [NEXT, NEXT, NEXT], revisions: [1, 1] });
});

it('moves what was chosen in it without an address, with the address in the choice', async () => {
  const { id } = now.tool;
  const choice = { toolId: id, url: OLD, toolAddress: true, custom: { activity: 'one' } };
  const chosen = await opens(id, OLD, JSON.stringify(choice));
  // An older server changed only the tool or the address since.
  const ofOther = { ...choice, toolId: crypto.randomUUID() };
  const other = await opens(id, OLD, JSON.stringify(ofOther));
  const before = await chosen();
  await update({ tool: { targetLinkUri: NEXT } });
  const after = await chosen();
  const next = { ...choice, url: NEXT };
  expect(after).toMatchObject({ at: [NEXT, NEXT, NEXT], params: [next, next, next] });
  expect(after.revisions).toEqual([1, 1]);
  // Somebody who has it open is told that it changed.
  expect(after.offeredAt.getTime()).toBeGreaterThan(before.offeredAt.getTime());
  expect(await other()).toMatchObject({ at: [OLD, OLD, OLD], params: [ofOther, ofOther, ofOther] });
});

it('counts what stays, without what is in a deleted course', async () => {
  const { tool } = now;
  const choice = { toolId: tool.id, url: OLD, custom: {} };
  await opens(tool.id, OLD);
  await opens(tool.id, OLD, JSON.stringify({ ...choice, toolAddress: true }));
  expect(await countStaying(t.db, tool)).toBe(0);
  await opens(tool.id, OLD, JSON.stringify(choice));
  const own = `${OLD}?activity=2`;
  await opens(tool.id, own, JSON.stringify({ ...choice, url: own }));
  await opens((await seedLtiTool(t.db, admin.organisationId)).id, own);
  expect(await countStaying(t.db, tool)).toBe(6);
  const ofCompany = eq(courses.organisationId, admin.organisationId);
  await t.db.update(courses).set({ published: false, deletedAt: new Date() }).where(ofCompany);
  expect(await countStaying(t.db, tool)).toBe(2);
});

it('moves nothing when the update is refused', async () => {
  const stays = await opens(now.tool.id, OLD);
  await update({ tool: { targetLinkUri: NEXT }, seen: 'another' });
  expect((await stays()).at).toEqual([OLD, OLD, OLD]);
});

it('is refused to somebody who may not, and for another company', async () => {
  expect(await update({}, await seedActor(t.db, admin.organisationId, 'learner'))).toBe(
    'not_allowed',
  );
  const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
  expect(await update({}, other)).toBe('changed_meanwhile');
});
