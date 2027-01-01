import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { removeLtiTool } from '../../lti/tools.js';
import { type PeopleActor } from '../../people/index.js';
import { auditEvents } from '../../schema.js';
import {
  changeWebhookEvents,
  listWebhooks,
  removeWebhook,
  renewWebhookSecret,
  resealWebhookSecret,
} from '../index.js';
import { add, ADMINS, EVERYTHING, seedDirectorySync, webhookOfTool } from './world.js';

let t: OpenTestDb;
let admin: PeopleActor;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const list = () => listWebhooks(t.db, admin.organisationId);
const URL_WITH_KEY = 'https://hooks.example.test/in?key=made-up';

it('is added, changed and removed, each in the log with the host alone', async () => {
  const made = await add(t.db, admin, ['course.completed'], URL_WITH_KEY);
  const { id } = made as { id: string };
  const edit = { id, events: EVERYTHING };
  const change = (revision = 0) => changeWebhookEvents(t.db, admin, ADMINS, { ...edit, revision });
  expect(await change(1)).toBe('changed_meanwhile');
  expect(await change()).toMatchObject({ events: EVERYTHING, revision: 1 });
  // Sent twice: it is there already, and the log has it once.
  expect(await change()).toMatchObject({ events: EVERYTHING, revision: 1 });
  expect(await removeWebhook(t.db, admin, ADMINS, id)).toBe('removed');
  expect(await removeWebhook(t.db, admin, ADMINS, id)).toBe('not_found');
  const log = await auditAbout(t.db, admin.organisationId);
  const webhookHost = 'hooks.example.test';
  expect(log.map(({ action, details }) => [action, details])).toEqual([
    ['webhook.added', { webhookHost, webhookEvents: ['course.completed'] }],
    ['webhook.changed', { webhookHost, webhookEvents: EVERYTHING }],
    ['webhook.removed', { webhookHost }],
  ]);
  expect(JSON.stringify(log)).not.toContain('made-up');
});

it('is there once for each address, and five times at most', async () => {
  expect(await add(t.db, admin, EVERYTHING, URL_WITH_KEY)).toMatchObject({ url: URL_WITH_KEY });
  expect(await add(t.db, admin, EVERYTHING, URL_WITH_KEY)).toBe('already_there');
  for (let n = 0; n < 4; n += 1) {
    await add(t.db, admin);
  }
  expect(await add(t.db, admin)).toBe('too_many');
  expect(await list()).toHaveLength(5);
});

it('is for somebody who may do it, in their own company', async () => {
  const made = (await add(t.db, admin)) as { id: string };
  const reader = await seedActor(t.db, admin.organisationId, 'learner');
  expect(await add(t.db, reader)).toBe('not_allowed');
  expect(await removeWebhook(t.db, reader, ADMINS, made.id)).toBe('not_allowed');
  const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
  expect(await removeWebhook(t.db, other, ADMINS, made.id)).toBe('not_found');
  const asked = { id: made.id, events: EVERYTHING, revision: 0 };
  expect(await changeWebhookEvents(t.db, other, ADMINS, asked)).toBe('not_found');
  expect(await list()).toHaveLength(1);
  expect(await t.db.$count(auditEvents, eq(auditEvents.actorId, other.id))).toBe(0);
});

it('belongs only to a tool of the company, and goes with it', async () => {
  const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
  const { toolId } = await webhookOfTool(t.db, admin);
  expect(await add(t.db, other, EVERYTHING, undefined, { toolId })).toBe('no_tool');
  await add(t.db, admin);
  expect(await list()).toHaveLength(2);
  expect(await removeLtiTool(t.db, admin, ADMINS, toolId)).toBe('removed');
  expect(await list()).toMatchObject([{ toolId: null }]);
  expect(await add(t.db, admin, EVERYTHING, undefined, { toolId })).toBe('no_tool');
  const log = await auditAbout(t.db, admin.organisationId);
  expect(log.map(({ action }) => action)).toContain('webhook.removed');
});

it('has the ids of the directory sync only while there is one, which the log says', async () => {
  const ids = { directoryIds: true };
  expect(await add(t.db, admin, EVERYTHING, undefined, ids)).toBe('no_directory');
  await seedDirectorySync(t.db, admin.organisationId);
  expect(await add(t.db, admin, EVERYTHING, undefined, ids)).toMatchObject(ids);
  expect(await auditAbout(t.db, admin.organisationId)).toMatchObject([
    { action: 'webhook.added', details: { webhookIds: 'directory' } },
  ]);
});

it('keeps a secret that was sealed again meanwhile', async () => {
  await add(t.db, admin);
  const [row] = await list();
  const sealedAs = (sealedKey: string, sealedWith: string) => ({
    secret: { sealedKey, sealedWith },
  });
  await resealWebhookSecret(t.db, row, sealedAs('new', 'k2'));
  await resealWebhookSecret(t.db, row, sealedAs('late', 'k3'));
  expect(await list()).toMatchObject([{ sealedSecret: 'new', sealedWith: 'k2' }]);
});

it('keeps the secret before a new one, each in the log and for who saw the newest', async () => {
  const { id } = (await add(t.db, admin, EVERYTHING, URL_WITH_KEY)) as { id: string };
  const [asItWas] = await list();
  const oldUntil = new Date('2027-01-02T10:00:00.000Z');
  const secret = { sealedKey: 'second', sealedWith: 'k2' };
  const renew = (by: PeopleActor, revision: number) =>
    renewWebhookSecret(t.db, by, ADMINS, { id, revision, secret, oldUntil });
  const now = {
    ...{ sealedSecret: 'second', sealedWith: 'k2', revision: 1 },
    ...{ oldSealedSecret: 'sealed', oldSealedWith: 'k1', oldSecretUntil: oldUntil },
  };
  expect(await renew(admin, 0)).toMatchObject(now);
  expect(await renew(admin, 0)).toBe('changed_meanwhile');
  const learner = await seedActor(t.db, admin.organisationId, 'learner');
  expect(await renew(learner, 1)).toBe('not_allowed');
  const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
  expect(await renew(other, 1)).toBe('not_found');
  await resealWebhookSecret(t.db, asItWas, { oldSecret: { sealedKey: 'late', sealedWith: 'k3' } });
  expect(await list()).toMatchObject([now]);
  const log = await auditAbout(t.db, admin.organisationId);
  expect(log.slice(1).map(({ action, details }) => [action, details])).toEqual([
    ['webhook.secret_renewed', { webhookHost: 'hooks.example.test' }],
  ]);
});
