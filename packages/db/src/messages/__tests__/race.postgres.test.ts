import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { countUnopened } from '../../notifications/index.js';
import { messageConversations, messages } from '../../schema.js';
import { blockOther, MESSAGE_LIMITS } from '../index.js';
import { company, write, wrote } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two messages at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'messages');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  async function pair() {
    const c = await company(db);
    const [ana, ben] = [await c.person(), await c.person()];
    await c.together(ana, ben);
    return { ana, ben };
  }

  it('from both sides make one conversation, and nobody waits for the other forever', async () => {
    const { ana, ben } = await pair();
    const sent = await Promise.all([write(db, ana, ben), write(db, ben, ana)]);
    expect(sent.map(({ ok }) => ok)).toEqual([true, true]);
    const ofAna = eq(messageConversations.organisationId, ana.organisationId);
    expect(await db.$count(messageConversations, ofAna)).toBe(1);
    expect([await countUnopened(db, ana), await countUnopened(db, ben)]).toEqual([1, 1]);
  });

  it('from one person never pass the limit together', async () => {
    const { ana, ben } = await pair();
    const many = Array.from({ length: MESSAGE_LIMITS.inMinute + 5 }, () => write(db, ana, ben));
    const sent = await Promise.all(many);
    expect(sent.filter(({ ok }) => ok)).toHaveLength(MESSAGE_LIMITS.inMinute);
    expect(await db.$count(messages, eq(messages.senderId, ana.id))).toBe(MESSAGE_LIMITS.inMinute);
  });

  it('a message sent while the other one blocks me does not arrive', async () => {
    const { ana, ben } = await pair();
    const { conversationId } = await wrote(db, ana, ben);
    const sent = await whileChanging(
      pg,
      (other) => blockOther(partOf(other), ben, { conversationId, blocked: true }),
      () => write(db, ana, ben),
    );
    expect(sent).toEqual({ ok: false, refused: 'unreachable' });
  });
});
