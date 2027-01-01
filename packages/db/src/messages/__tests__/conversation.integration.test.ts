import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, type TestDb } from '../../__tests__/test-db.js';
import {
  messageConversations,
  messages,
  notificationReceipts,
  notifications,
  users,
} from '../../schema.js';
import { countUnopened, myNotifications, openAllNotifications } from '../../notifications/index.js';
import {
  blockOther,
  deleteMyMessage,
  MESSAGE_LIMITS,
  myConversations,
  readConversation,
  readUpTo,
  sendMessage,
} from '../index.js';
import { type Me } from '../names.js';
import { company, RUNS, write, wrote } from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const page = { limit: 50 };
async function pair() {
  const c = await company(db);
  const [ana, ben] = [await c.person('Ana Ruiz'), await c.person('Ben Ode')];
  await c.together(ana, ben);
  return { c, ana, ben };
}
const read = (me: Me, id: string) => readConversation(db, me, { id, roles: RUNS, page });
const noticesOf = (me: Me) => countUnopened(db, me);

describe('a conversation', () => {
  it('is one for two people, whoever began, and nobody else can open it', async () => {
    const { c, ana, ben } = await pair();
    const first = await wrote(db, ana, ben, 'Hi');
    const second = await wrote(db, ben, ana, 'Hello');
    expect(second.conversationId).toBe(first.conversationId);
    expect(await read(ana, first.conversationId)).toMatchObject({
      person: { id: ben.id, name: 'Ben Ode' },
      canWrite: true,
      blocked: false,
      messages: [
        { text: 'Hello', mine: false },
        { text: 'Hi', mine: true },
      ],
    });
    const cara = await c.person();
    expect(await read(cara, first.conversationId)).toBeUndefined();
    expect(await myConversations(db, cara, page)).toEqual([]);
  });

  it('stays readable when the two share nothing any more', async () => {
    const { ana, ben } = await pair();
    const { conversationId } = await wrote(db, ana, ben, 'Hi');
    await db.execute(sql`delete from enrolments where user_id = ${ben.id}`);
    expect(await read(ana, conversationId)).toMatchObject({
      canWrite: false,
      messages: [{ text: 'Hi' }],
    });
  });

  it('never says that the other one blocked me', async () => {
    const { ana, ben } = await pair();
    const { conversationId } = await wrote(db, ana, ben);
    await blockOther(db, ben, { conversationId, blocked: true });
    expect(await read(ana, conversationId)).toMatchObject({ canWrite: false, blocked: false });
    expect(await read(ben, conversationId)).toMatchObject({ canWrite: false, blocked: true });
  });

  it('goes with either of the two when they are deleted', async () => {
    const { ana, ben } = await pair();
    const { conversationId } = await wrote(db, ana, ben);
    await db.delete(users).where(eq(users.id, ben.id));
    expect(await myConversations(db, ana, page)).toEqual([]);
    expect(await db.$count(messages, eq(messages.conversationId, conversationId))).toBe(0);
    expect(await db.$count(notifications, eq(notifications.conversationId, conversationId))).toBe(
      0,
    );
  });
});

describe('the notice in the bell', () => {
  it('is one for a conversation until it is read, and has no words of it', async () => {
    const { ana, ben } = await pair();
    await wrote(db, ana, ben, 'A secret');
    const last = await wrote(db, ana, ben, 'Another');
    expect(await noticesOf(ben)).toBe(1);
    expect(await noticesOf(ana)).toBe(0);
    const [notice] = await myNotifications(db, ben, page);
    expect(notice).toMatchObject({
      conversationId: last.conversationId,
      message: 'From Ana Ruiz',
    });
    const kept = await db
      .select()
      .from(notifications)
      .where(eq(notifications.conversationId, last.conversationId));
    expect(JSON.stringify(kept)).not.toMatch(/secret|Ana/);

    await readUpTo(db, ben, { conversationId: last.conversationId, messageId: last.id });
    expect(await noticesOf(ben)).toBe(0);
    expect((await myConversations(db, ben, page))[0].unread).toBe(false);
    await wrote(db, ana, ben);
    expect(await noticesOf(ben)).toBe(1);
  });

  it('is new again for a later message once all were marked as read', async () => {
    const { ana, ben } = await pair();
    await wrote(db, ana, ben);
    const ofBen = eq(notificationReceipts.userId, ben.id);
    const before = new Date(Date.now() - 60_000);
    await db.update(notificationReceipts).set({ sentAt: before, pushedAt: before }).where(ofBen);
    const receipts = () => db.select().from(notificationReceipts).where(ofBen);
    // Before it is opened, another message changes nothing.
    await wrote(db, ana, ben);
    expect(await receipts()).toMatchObject([{ sentAt: before, pushedAt: before }]);

    await openAllNotifications(db, ben);
    expect(await noticesOf(ben)).toBe(0);
    await wrote(db, ana, ben);
    expect(await noticesOf(ben)).toBe(1);
    const [receipt, ...more] = await receipts();
    expect(more).toEqual([]);
    // Without a time here, the next round of phone alerts takes it.
    expect(receipt).toMatchObject({ openedAt: null, pushedAt: null });
    expect(receipt.sentAt.getTime()).toBeGreaterThan(before.getTime());
  });

  it('goes when my own newer message is read, with the one that came before it', async () => {
    const { ana, ben } = await pair();
    await wrote(db, ana, ben);
    const { id: messageId, conversationId } = await wrote(db, ben, ana);
    expect(await readUpTo(db, ben, { conversationId, messageId })).toBe(true);
    expect(await noticesOf(ben)).toBe(0);
    expect((await myConversations(db, ben, page))[0].unread).toBe(false);
  });

  it('stays while a newer message waits, and an older one never makes it unread again', async () => {
    const { ana, ben } = await pair();
    const old = await wrote(db, ana, ben);
    const last = await wrote(db, ana, ben);
    const upTo = ({ id: messageId, conversationId }: typeof old) =>
      readUpTo(db, ben, { conversationId, messageId });
    await upTo(old);
    expect(await noticesOf(ben)).toBe(1);
    await upTo(last);
    await upTo(old);
    expect((await myConversations(db, ben, page))[0].unread).toBe(false);
  });

  it('goes with the message it was about', async () => {
    const { ana, ben } = await pair();
    const { id: messageId, conversationId } = await wrote(db, ana, ben);
    expect(await deleteMyMessage(db, ana, { conversationId, messageId })).toBe(true);
    expect(await noticesOf(ben)).toBe(0);
  });
});

describe('deleting', () => {
  it('empties my message for both, and never one of the other person', async () => {
    const { ana, ben } = await pair();
    const { id: messageId, conversationId } = await wrote(db, ana, ben, 'Oops');
    expect(await deleteMyMessage(db, ben, { conversationId, messageId })).toBe(false);
    await deleteMyMessage(db, ana, { conversationId, messageId });
    expect((await read(ben, conversationId))?.messages).toMatchObject([{ text: null }]);
    const [row] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(row.body).toBeNull();
  });
});

describe('sending again', () => {
  it('adds nothing for the same message, and refuses its id for another', async () => {
    const { ana, ben } = await pair();
    const given = { id: crypto.randomUUID(), personId: ben.id, text: 'Hi' };
    const first = await sendMessage(db, ana, RUNS, given);
    expect(await sendMessage(db, ana, RUNS, given)).toEqual(first);
    const used = { ok: false, refused: 'used_id' };
    expect(await sendMessage(db, ana, RUNS, { ...given, text: 'Other' })).toEqual(used);
    expect(await sendMessage(db, ben, RUNS, { ...given, personId: ana.id })).toEqual(used);
    expect(await db.$count(messages, eq(messages.senderId, ana.id))).toBe(1);
  });
});

describe('the limits of one person', () => {
  const LIMITED = { ok: false, refused: 'limit' };

  it('hold in a minute, also after messages were deleted', async () => {
    const { ana, ben } = await pair();
    for (let i = 0; i < MESSAGE_LIMITS.inMinute; i += 1) {
      const { id: messageId, conversationId } = await wrote(db, ana, ben);
      await deleteMyMessage(db, ana, { conversationId, messageId });
    }
    expect(await write(db, ana, ben)).toEqual(LIMITED);
    expect((await write(db, ben, ana)).ok).toBe(true);
    const earlier = sql`created_at - interval '2 minutes'`;
    await db.update(messages).set({ createdAt: earlier }).where(eq(messages.senderId, ana.id));
    expect((await write(db, ana, ben)).ok).toBe(true);
  });

  it('hold for the new people of a day, and not for an answer', async () => {
    const { c, ana, ben } = await pair();
    await wrote(db, ben, ana);
    const others = await Promise.all(
      Array.from({ length: MESSAGE_LIMITS.newPeopleInDay + 1 }, () => c.person()),
    );
    await c.together(ana, ...others);
    await db.insert(messageConversations).values(
      others.slice(1).map(({ id }) => {
        const [firstUserId, secondUserId] = [ana.id, id].toSorted();
        const startedByFirst = firstUserId === ana.id;
        const lastMessageAt = new Date();
        return {
          ...{ organisationId: c.organisationId, lastMessageAt },
          firstUserId,
          secondUserId,
          startedByFirst,
        };
      }),
    );
    expect(await write(db, ana, others[0])).toEqual(LIMITED);
    expect((await write(db, ana, ben)).ok).toBe(true);
  });
});
