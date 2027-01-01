import {
  ConversationMessages,
  Conversations,
  LearnerNotifications,
  MessagePeople,
  MessageReports,
  SentMessage,
  type Role,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openWorld, type SignedInActor, type World } from '../../__tests__/world.js';

const MINE = '/me/messages';
const ADMIN = '/admin/messages';
let w: World;
let admin: SignedInActor;
let ana: SignedInActor;
let ben: SignedInActor;
let courseId: string;
beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['it_admin']);
});
afterAll(async () => {
  await w.close();
});
beforeEach(async () => {
  await w.db.delete(schema.messageSettings);
  courseId = await seedCourse(w.db, w.org);
  [ana, ben] = [await w.actor(), await w.actor()];
  await w.db
    .insert(schema.enrolments)
    .values([ana, ben].map(({ id }) => ({ organisationId: w.org, userId: id, courseId })));
});

const turnOn = () => admin.call('put', ADMIN, { enabled: true, version: 0 });
const body = (more: object = {}) => ({
  ...{ id: crypto.randomUUID(), personId: ben.id, text: 'Hello' },
  ...more,
});
const sent = async (more: object = {}) =>
  SentMessage.parse((await ana.call('post', MINE, body(more))).body);

describe('messages between people', () => {
  it('are not there until an admin turns them on', async () => {
    const unopened = '/me/notifications/unopened';
    expect((await ana.call('get', MINE)).status).toBe(404);
    expect((await ana.call('post', MINE, body())).status).toBe(404);
    expect((await ana.call('get', unopened)).body).toEqual({ count: 0 });
    expect((await ana.call('put', ADMIN, { enabled: true, version: 0 })).status).toBe(403);
    expect((await turnOn()).body).toEqual({ enabled: true, version: 1, reports: 0 });
    expect((await ana.call('get', MINE)).body).toEqual({ off: false, items: [], nextCursor: null });
    expect((await ana.call('get', unopened)).body).toEqual({ count: 0, messages: true });
  });

  it('go from one to the other, with a notice that leads there', async () => {
    await turnOn();
    const people = await ana.call('get', `${MINE}/people?courseId=${courseId}`);
    expect(MessagePeople.parse(people.body).items.map(({ id }) => id)).toEqual([ben.id]);
    expect(JSON.stringify(people.body)).not.toContain('@');
    const { conversationId, id: messageId } = await sent({ text: 'Hi\nhttps://example.test' });
    const inbox = LearnerNotifications.parse((await ben.call('get', '/me/notifications')).body);
    expect(inbox.items).toMatchObject([{ conversationId, title: 'New message' }]);

    const list = Conversations.parse((await ben.call('get', MINE)).body);
    expect(list.items).toMatchObject([{ id: conversationId, unread: true, mine: false }]);
    const one = `${MINE}/${conversationId}`;
    const read = ConversationMessages.parse((await ben.call('get', one)).body);
    expect(read).toMatchObject({ person: { id: ana.id }, items: [{ id: messageId }] });
    expect((await ben.call('put', `${one}/read`, { messageId })).status).toBe(204);
    expect((await ben.call('get', '/me/notifications')).body.items).toEqual([]);
    expect((await ben.call('delete', `${one}/messages/${messageId}`)).status).toBe(404);
    expect((await ana.call('delete', `${one}/messages/${messageId}`)).status).toBe(204);
  });

  it.each<[string, Role[], number]>([
    ['', ['author'], 404],
    [' and is an auditor', ['author', 'auditor'], 404],
    [' and sees all progress', ['author', 'manager'], 200],
  ])('are begun by who runs a course%s: %s, %i', async (_what, roles, status) => {
    await turnOn();
    const author = await w.actor(roles);
    await w.db.insert(schema.auditEvents).values({
      ...{ organisationId: w.org, actorId: author.id, requestId: 'request' },
      ...{ action: 'course.updated', targetType: 'course', targetId: courseId, details: {} },
    });
    const people = await author.call('get', `${MINE}/people?courseId=${courseId}`);
    expect(people.status).toBe(status);
    expect((await author.call('get', `${MINE}/people/${ben.id}`)).status).toBe(status);
    const places = (await author.call('get', `${MINE}/places`)).body;
    expect(places.courses).toHaveLength(status === 200 ? 1 : 0);
    expect((await author.call('post', MINE, body())).status).toBe(status === 200 ? 201 : 404);
  });

  it('come a page at a time, the newest first', async () => {
    await turnOn();
    for (const text of ['One', 'Two', 'Three']) {
      await sent({ text });
    }
    const { conversationId } = await sent({ text: 'Four' });
    const one = `${MINE}/${conversationId}?limit=3`;
    const first = ConversationMessages.parse((await ben.call('get', one)).body);
    expect(first.items.map(({ text }) => text)).toEqual(['Four', 'Three', 'Two']);
    const rest = await ben.call('get', `${one}&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(rest.body).toMatchObject({ items: [{ text: 'One' }], nextCursor: null });
  });

  it.each([
    ['no words', { text: ' ' }],
    ['too many', { text: 'a'.repeat(2001) }],
    ['a hidden character', { text: 'a\u0000b' }],
    ['something more', { html: '<b>' }],
    ['no person', { personId: 'ben' }],
  ])('are refused with %s', async (_what, more) => {
    await turnOn();
    expect((await ana.call('post', MINE, body(more))).status).toBe(400);
  });

  it('give one answer for somebody who is not there, blocked me or shares nothing', async () => {
    await turnOn();
    const { conversationId } = await sent();
    await ben.call('put', `${MINE}/${conversationId}/blocked`, { blocked: true });
    const stranger = await w.actor();
    const answers = await Promise.all(
      [ben.id, stranger.id, crypto.randomUUID()].map((personId) =>
        ana.call('post', MINE, body({ personId })),
      ),
    );
    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
    expect(new Set(answers.map((one) => one.body.error.message)).size).toBe(1);
  });

  it('stop for somebody who turned them off', async () => {
    await turnOn();
    expect((await ben.call('put', `${MINE}/mine`, { on: false })).status).toBe(204);
    expect((await ana.call('post', MINE, body())).status).toBe(404);
    expect((await ben.call('get', MINE)).body.off).toBe(true);
  });
});

describe('what an admin sees', () => {
  it('is a reported message, and no conversation', async () => {
    await turnOn();
    const { conversationId, id } = await sent({ text: 'Bad words' });
    const one = `${MINE}/${conversationId}`;
    expect((await admin.call('get', one)).status).toBe(404);
    expect((await admin.call('get', `${ADMIN}/reports`)).body).toEqual({ items: [] });
    expect((await ben.call('post', `${one}/messages/${id}/report`)).status).toBe(204);
    const reports = MessageReports.parse((await admin.call('get', `${ADMIN}/reports`)).body);
    expect(reports.items).toMatchObject([
      { about: { id: ana.id }, reporter: { id: ben.id }, lines: [{ text: 'Bad words' }] },
    ]);
    expect((await ana.call('get', `${ADMIN}/reports`)).status).toBe(403);
    const path = `${ADMIN}/reports/${reports.items[0].id}`;
    expect((await admin.call('delete', path)).status).toBe(204);
    expect((await admin.call('delete', path)).status).toBe(404);
  });

  it('is told when somebody else changed the switch first', async () => {
    await turnOn();
    expect((await admin.call('put', ADMIN, { enabled: false, version: 0 })).status).toBe(409);
    const kept = eq(schema.messageSettings.organisationId, w.org);
    const [row] = await w.db.select().from(schema.messageSettings).where(kept);
    expect(row.enabled).toBe(true);
  });
});
