import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { seedOrganisation } from '@open-lms/db/testing';
import type { AdminNotification, LearnerNotification } from '@open-lms/contracts';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const adminPath = '/admin/notifications';
const inbox = '/me/notifications';
const everyone = { kind: 'everyone' };
const draft = { title: 'Update', message: 'Private text', audience: everyone };
const scheduled = { ...draft, sendAt: new Date(Date.now() + 86400000).toISOString() };
const get = 'get';
const post = 'post';
const put = 'put';
const remove = 'delete';
const adminRole = 'it_admin';
const opened = '/opened';
const byId = (id: string) => adminPath + '/' + id;
const mark = (id: string) => inbox + '/' + id + opened;
const count = async (person: Actor) =>
  (await person.call(get, inbox + '/unopened')).body as { count: number };
let world: World;
let admin: Actor;
beforeAll(async () => {
  world = await openWorld();
  admin = await world.actor([adminRole]);
});
afterAll(() => world.close());

async function create(body: object, as = admin) {
  const response = await as.call(post, adminPath, body);
  expect(response.status).toBe(201);
  return response.body as AdminNotification;
}

it('requires sign-in and platform management on every admin route', async () => {
  await request(world.server).get(inbox).expect(401);
  const allowed = await world.actor(['admin']);
  expect((await allowed.call(get, adminPath)).status).toBe(200);
  const path = byId(crypto.randomUUID());
  for (const actor of [await world.actor(), await world.actor(['manager'])]) {
    expect((await actor.call(get, adminPath)).status).toBe(403);
    expect((await actor.call(post, adminPath, draft)).status).toBe(403);
    expect((await actor.call(remove, path)).status).toBe(403);
  }
  expect(
    (await admin.call(post, adminPath, { ...draft, organisationId: world.otherOrg })).status,
  ).toBe(400);
  expect((await admin.call(post, adminPath, { ...draft, message: 'a'.repeat(301) })).status).toBe(
    400,
  );
});

it('keeps sent notifications and audits only the title on create and delete', async () => {
  const later = await create(scheduled);
  expect(later).toMatchObject({ state: 'scheduled', recipients: 0, opened: 0 });
  const path = byId(later.id);
  const other = await world.actor([adminRole], world.otherOrg);
  expect((await other.call(remove, path)).status).toBe(404);
  expect((await admin.call(remove, path)).status).toBe(204);
  const { auditEvents } = schema;
  const events = await world.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.targetId, later.id));
  expect(events.map((e) => e.action).sort()).toEqual([
    'notification.created',
    'notification.deleted',
  ]);
  for (const event of events) {
    expect(event.actorId).toBe(admin.id);
    expect(event.details).toEqual({ title: draft.title });
  }
  const sent = await create(draft);
  expect((await admin.call(remove, byId(sent.id))).status).toBe(404);
  expect((await other.call(get, adminPath)).body).toEqual({ items: [], nextCursor: null });
});

it('pages both lists and marks only personal receipts', async () => {
  const learner = await world.actor();
  const first = await create(draft);
  const last = await create({ ...draft, title: 'Latest' });
  const outsider = await world.actor();
  expect((await outsider.call(put, mark(last.id))).status).toBe(404);
  expect(await count(learner)).toEqual({ count: 2 });
  expect((await learner.call(put, mark(first.id))).status).toBe(204);
  expect((await learner.call(put, mark(first.id))).status).toBe(204);
  expect(await count(learner)).toEqual({ count: 1 });
  for (const [actor, path] of [
    [learner, inbox],
    [admin, adminPath],
  ] as const) {
    const start = path + '?limit=1';
    const page = (await actor.call(get, start)).body as {
      items: LearnerNotification[];
      nextCursor: string;
    };
    expect(page.items.map((item) => item.id)).toEqual([last.id]);
    const next = await actor.call(get, start + '&cursor=' + page.nextCursor);
    expect(next.body).toMatchObject({ items: [{ id: first.id }] });
  }
  expect((await learner.call(put, inbox + opened)).status).toBe(204);
  expect(await count(learner)).toEqual({ count: 0 });
  expect((await count(admin)).count).toBeGreaterThanOrEqual(2);
  const list = await admin.call(get, adminPath + '?limit=1');
  expect(list.body).toMatchObject({ items: [{ ...last, opened: 1 }] });
  expect(Object.keys(last).sort()).toEqual([
    'audience',
    'id',
    'opened',
    'recipients',
    'reminder',
    'sendAt',
    'state',
    'title',
  ]);
});

async function sendHistoricalNotice(actor: Actor, title: string, at: string) {
  const { id } = await create({ ...draft, title }, actor);
  const time = sql`${at}::timestamptz`;
  await world.db
    .update(schema.notifications)
    .set({ sendAt: time, sentAt: time })
    .where(eq(schema.notifications.id, id));
  await world.db
    .update(schema.notificationReceipts)
    .set({ sentAt: time })
    .where(eq(schema.notificationReceipts.notificationId, id));
  return id;
}

async function oneNotification(actor: Actor, path: string, cursor: string | null = null) {
  const query = new URLSearchParams({ limit: '1' });
  if (cursor) {
    query.set('cursor', cursor);
  }
  const result = await actor.call(get, `${path}?${query}`);
  expect(result.status).toBe(200);
  return result.body as {
    items: { id: string; opened: boolean | number }[];
    nextCursor: string | null;
  };
}

async function readTiedNotifications(
  actor: Actor,
  path: string,
  cursor: string | null,
  ids: string[],
) {
  const items: Awaited<ReturnType<typeof oneNotification>>['items'] = [];
  for (const id of [...ids].sort().reverse()) {
    expect(cursor).toEqual(expect.any(String));
    const page = await oneNotification(actor, path, cursor);
    expect(page.items.map((item) => item.id)).toEqual([id]);
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  expect(cursor).toBeNull();
  return items;
}

it('keeps a notification cursor stable across tied times and new deliveries', async () => {
  const org = await seedOrganisation(world.db);
  const writer = await world.actor([adminRole], org);
  const older = '2026-01-01T10:00:00.123455Z';
  const boundary = '2026-01-01T10:00:00.123456Z';
  const newer = '2026-01-01T10:00:00.123457Z';
  const beforeJoining = await sendHistoricalNotice(writer, 'Before the learner joined', older);
  const learner = await world.actor([], org);
  const peerOrg = await seedOrganisation(world.db);
  const peer = await world.actor([adminRole], peerOrg);
  const peerLearner = await world.actor([], peerOrg);
  const peerOnly = await sendHistoricalNotice(peer, 'Other company', older);
  const tied = [
    await sendHistoricalNotice(writer, 'One', older),
    await sendHistoricalNotice(writer, 'Two', older),
  ];
  const first = await sendHistoricalNotice(writer, 'Boundary', boundary);
  const firstInbox = await oneNotification(learner, inbox);
  const firstHistory = await oneNotification(writer, adminPath);
  for (const page of [firstInbox, firstHistory]) {
    expect(page.items.map(({ id }) => id)).toEqual([first]);
    expect(page.nextCursor).toEqual(expect.any(String));
  }

  expect((await learner.call(put, mark(tied[0]))).status).toBe(204);
  const arrival = await sendHistoricalNotice(writer, 'New delivery', newer);
  const rows = await readTiedNotifications(learner, inbox, firstInbox.nextCursor, tied);
  expect(rows.find(({ id }) => id === tied[0])).toMatchObject({ opened: true });
  await readTiedNotifications(writer, adminPath, firstHistory.nextCursor, [...tied, beforeJoining]);

  for (const [actor, path] of [
    [learner, inbox],
    [writer, adminPath],
  ] as const) {
    expect((await oneNotification(actor, path)).items.map(({ id }) => id)).toEqual([arrival]);
  }
  for (const [actor, path, cursor] of [
    [peer, adminPath, firstHistory.nextCursor],
    [peerLearner, inbox, firstInbox.nextCursor],
  ] as const) {
    expect(await oneNotification(actor, path, cursor)).toMatchObject({
      items: [{ id: peerOnly }],
      nextCursor: null,
    });
  }
});

it('limits each company to 20 creates including canceled ones', async () => {
  const other = await world.actor([adminRole], world.otherOrg);
  const first = await other.call(post, adminPath, scheduled);
  const { id } = first.body as AdminNotification;
  expect((await other.call(remove, byId(id))).status).toBe(204);
  for (let i = 1; i < 20; i++) {
    expect((await other.call(post, adminPath, scheduled)).status).toBe(201);
  }
  const denied = await other.call(post, adminPath, draft);
  expect(denied.status).toBe(429);
  expect(denied.text).toContain('20 notifications');
  expect((await create(scheduled)).state).toBe('scheduled');
});

it('finds by words in both lists, and one by its id for the admin of its company', async () => {
  const learner = await world.actor();
  const given = await create({ ...draft, title: 'Ladder week', message: 'Hold the rails.' });
  await create({ ...draft, title: 'Other' });
  const ids = async (who: Actor, path: string) =>
    ((await who.call(get, path)).body as { items: { id: string }[] }).items.map(({ id }) => id);
  for (const words of ['ladder', 'RAILS']) {
    expect(await ids(admin, `${adminPath}?search=${words}`)).toEqual([given.id]);
    expect(await ids(learner, `${inbox}?search=${words}`)).toEqual([given.id]);
  }
  expect(await ids(admin, `${adminPath}?id=${given.id}`)).toEqual([given.id]);
  const other = await world.actor([adminRole], world.otherOrg);
  expect(await ids(other, `${adminPath}?id=${given.id}`)).toEqual([]);
  expect((await learner.call(get, `${inbox}?id=${given.id}`)).status).toBe(400);
  expect((await admin.call(get, `${adminPath}?search=`)).status).toBe(400);
});
