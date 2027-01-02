import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { setAddonPaused } from '../../addons/index.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { subjectOf } from '../../lti/launches.js';
import { ltiAddons, organisations, scimTokens, webhookDeliveries } from '../../schema.js';
import {
  addTestDelivery,
  endLateWebhookDeliveries,
  noteWebhookDelivery,
  removeOldWebhookDeliveries,
  removeWebhook,
  renewWebhookSecret,
  takeWebhookDeliveries,
  webhooksToSend,
} from '../index.js';
import {
  add,
  ADMINS,
  companyWithWebhook,
  EVERYTHING,
  messagesOf,
  seedDirectorySync,
  webhookOfTool,
} from './world.js';

let t: OpenTestDb;
let world: Awaited<ReturnType<typeof companyWithWebhook>>;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  world = await companyWithWebhook(t.db, ['person.enrolled']);
  await seedEnrolment(t.db, world.org);
});

const take = () => takeWebhookDeliveries(t.db, world.webhook.id, 10);
const rows = () => messagesOf(t.db, world.org);
const change = (values: Partial<Record<'sendAt' | 'createdAt' | 'endedAt', unknown>>) =>
  t.db
    .update(webhookDeliveries)
    .set(values as object)
    .where(eq(webhookDeliveries.organisationId, world.org));
const ago = (days: number) => sql`now() - ${days}::int * interval '24 hours'`;

describe('a message', () => {
  it('is taken by one server, and by another only after its time ran out', async () => {
    expect(await webhooksToSend(t.db)).toContain(world.webhook.id);
    const [taken] = await take();
    expect(taken).toMatchObject({ url: world.webhook.url, sealedSecret: 'sealed', tries: 1 });
    expect(taken.happenedAt).toMatch(/^\d{4}-\d\d-\d\dT[\d:]{8}\.\d{3}Z$/);
    expect(await take()).toEqual([]);
    expect(await webhooksToSend(t.db)).not.toContain(world.webhook.id);
    await change({ sendAt: ago(0) });
    const [again] = await take();
    expect(again).toMatchObject({ id: taken.id, tries: 2 });
    // The first server is late: the message is no longer its own.
    expect(await noteWebhookDelivery(t.db, taken, {})).toBeUndefined();
    expect(await noteWebhookDelivery(t.db, again, { httpStatus: 200 })).toMatchObject({
      ...{ state: 'sent', httpStatus: 200, failure: null },
    });
  });

  it('is tried eight times, later each time, and then no more', async () => {
    const waits: number[] = [];
    for (let n = 1; n <= 8; n += 1) {
      await change({ sendAt: ago(0) });
      const [taken] = await take();
      const row = await noteWebhookDelivery(t.db, taken, { failure: 'NO_ANSWER' });
      expect(row?.state).toBe(n < 8 ? 'waiting' : 'failed');
      if (row?.state === 'waiting') {
        waits.push(Math.round((row.sendAt.getTime() - Date.now()) / 60_000));
      }
    }
    expect(waits).toEqual([1, 5, 30, 120, 360, 720, 1440]);
    await change({ sendAt: ago(0) });
    expect(await take()).toEqual([]);
  });

  it('is given up after three days, and forgotten a month after its end', async () => {
    await change({ createdAt: ago(2) });
    await endLateWebhookDeliveries(t.db);
    expect(await rows()).toMatchObject([{ state: 'waiting' }]);
    await change({ createdAt: ago(4), sendAt: ago(1) });
    await endLateWebhookDeliveries(t.db);
    expect(await rows()).toMatchObject([{ state: 'failed', failure: 'TOO_LATE' }]);
    await removeOldWebhookDeliveries(t.db);
    expect(await rows()).toHaveLength(1);
    await change({ endedAt: ago(31) });
    await removeOldWebhookDeliveries(t.db);
    expect(await rows()).toEqual([]);
  });

  it('stays here while the company is closed', async () => {
    const isIt = eq(organisations.id, world.org);
    await t.db.update(organisations).set({ closedAt: new Date() }).where(isIt);
    expect(await webhooksToSend(t.db)).not.toContain(world.webhook.id);
    expect(await take()).toEqual([]);
    expect(await rows()).toMatchObject([{ tries: 0 }]);
  });
});

describe('the id of a person in a message', () => {
  /** Who each webhook is told of once somebody gets a course. */
  const told = async (webhookId: string) => {
    const taken = await takeWebhookDeliveries(t.db, webhookId, 10);
    expect(JSON.stringify(taken)).not.toMatch(/userId/);
    return taken.map(({ personId }) => personId);
  };

  it('is random, stays the same, and is another one for each webhook', async () => {
    const second = await companyWithWebhook(t.db, ['person.enrolled']);
    const { userId } = await seedEnrolment(t.db, second.org);
    const [first] = await told(second.webhook.id);
    expect(first).toMatch(/^[\da-f-]{36}$/);
    expect(first).not.toBe(userId);
    const course = await seedCourse(t.db, second.org);
    await enrolByHand(t.db, unnamed(second.org), { courseId: course, userId });
    expect(await told(second.webhook.id)).toEqual([first]);
    const other = await add(t.db, second.admin);
    const another = await seedCourse(t.db, second.org);
    await enrolByHand(t.db, unnamed(second.org), { courseId: another, userId });
    const [there] = await told(typeof other === 'string' ? other : other.id);
    expect(there).toMatch(/^[\da-f-]{36}$/);
    expect([first, userId]).not.toContain(there);
  });

  it('is the one of the launches when the webhook belongs to an outside tool', async () => {
    const { toolId, webhookId } = await webhookOfTool(t.db, world.admin);
    const { userId } = await seedEnrolment(t.db, world.org);
    const launch = { organisationId: world.org, toolId, userId };
    const personIds = await told(webhookId);
    const sub = await t.db.transaction((tx) => subjectOf(tx, launch));
    expect(personIds).toEqual([sub]);
  });

  it('is ours for the system that manages the people, and only while the directory syncs', async () => {
    await seedDirectorySync(t.db, world.org);
    const made = await add(t.db, world.admin, EVERYTHING, undefined, { directoryIds: true });
    const id = typeof made === 'string' ? made : made.id;
    const { userId } = await seedEnrolment(t.db, world.org);
    const revoke = (revokedAt: Date | null) =>
      t.db.update(scimTokens).set({ revokedAt }).where(eq(scimTokens.organisationId, world.org));
    await revoke(new Date());
    expect(await webhooksToSend(t.db)).not.toContain(id);
    expect(await told(id)).toEqual([]);
    await revoke(null);
    expect(await told(id)).toEqual([userId]);
  });
});

describe('a message for an add-on', () => {
  const HOSTS = ['tool.example.test'];

  it('waits while the add-on is paused or its host is not on the list', async () => {
    const { toolId, webhookId } = await webhookOfTool(t.db, world.admin);
    await t.db.insert(ltiAddons).values({
      ...{ toolId, organisationId: world.org, domain: HOSTS[0], hosts: HOSTS, maker: 'A maker' },
      asked: { fields: [], roster: 'off', events: [] },
    });
    // With a secret before this one, neither of them signs anything for it.
    await renewWebhookSecret(t.db, world.admin, ADMINS, {
      ...{ id: webhookId, revision: 0, oldUntil: new Date(Date.now() + 3_600_000) },
      secret: { sealedKey: 'next', sealedWith: 'k1' },
    });
    await seedEnrolment(t.db, world.org);
    const due = async (hosts?: string[]) => (await webhooksToSend(t.db, hosts)).includes(webhookId);
    const takenWith = async (hosts?: string[]) =>
      (await takeWebhookDeliveries(t.db, webhookId, 10, hosts)).length;
    const testWith = (hosts?: string[]) =>
      addTestDelivery(t.db, world.admin, ADMINS, webhookId, hosts);

    // No list at all stops every add-on, and no other webhook.
    expect([await due(), await takenWith()]).toEqual([false, 0]);
    expect(await webhooksToSend(t.db)).toContain(world.webhook.id);
    expect(await due(['other.example.test'])).toBe(false);
    expect(await testWith([])).toBe('stopped');

    await setAddonPaused(t.db, world.admin, ADMINS, toolId, { paused: true });
    expect([await due(HOSTS), await takenWith(HOSTS)]).toEqual([false, 0]);
    expect(await testWith(HOSTS)).toBe('stopped');

    await setAddonPaused(t.db, world.admin, ADMINS, toolId, { paused: false });
    expect([await due(HOSTS), await takenWith(HOSTS)]).toEqual([true, 1]);
  });

  it('is dropped when an admin chooses so, and no other message is', async () => {
    const { toolId, webhookId } = await webhookOfTool(t.db, world.admin);
    await t.db.insert(ltiAddons).values({
      ...{ toolId, organisationId: world.org, domain: HOSTS[0], hosts: HOSTS, maker: 'A maker' },
      asked: { fields: [], roster: 'off', events: [] },
    });
    await seedEnrolment(t.db, world.org);
    const taken = () => takeWebhookDeliveries(t.db, webhookId, 10, HOSTS);
    const [sent] = await taken();
    await noteWebhookDelivery(t.db, sent, {});
    await seedEnrolment(t.db, world.org);
    const turn = (paused: boolean) =>
      setAddonPaused(t.db, world.admin, ADMINS, toolId, { paused, dropWaiting: true });
    const left = async () =>
      (await rows()).filter((row) => row.webhookId === webhookId).map(({ state }) => state);

    // It is not paused, so nothing changes.
    await turn(false);
    await turn(true);
    expect((await left()).sort()).toEqual(['sent', 'waiting']);
    await turn(false);
    expect(await left()).toEqual(['sent']);
    expect(await taken()).toEqual([]);
    expect(await take()).toHaveLength(3);
  });
});

describe('a test', () => {
  const test = () => addTestDelivery(t.db, world.admin, ADMINS, world.webhook.id);

  it('is about nobody, is tried once, and can be sent five times in ten minutes', async () => {
    const taken = await test();
    expect(taken).toMatchObject({ event: 'test', personId: null, courseId: null, tries: 1 });
    if (typeof taken === 'string') {
      throw new Error(taken);
    }
    expect(await noteWebhookDelivery(t.db, taken, { failure: 'NO_ANSWER' })).toMatchObject({
      state: 'failed',
    });
    for (let n = 0; n < 4; n += 1) {
      expect(await test()).toMatchObject({ event: 'test' });
    }
    expect(await test()).toBe('too_many');
  });

  it('is counted for the company, also of an address that was removed', async () => {
    for (let n = 0; n < 5; n += 1) {
      await test();
    }
    await removeWebhook(t.db, world.admin, ADMINS, world.webhook.id);
    const made = await add(t.db, world.admin);
    const next = typeof made === 'string' ? made : made.id;
    expect(await addTestDelivery(t.db, world.admin, ADMINS, next)).toBe('too_many');
    const other = await companyWithWebhook(t.db);
    expect(await addTestDelivery(t.db, other.admin, ADMINS, other.webhook.id)).toMatchObject({
      event: 'test',
    });
  });
});
