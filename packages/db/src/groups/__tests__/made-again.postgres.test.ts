import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { auditEvents, organisations } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { createGroupByHand } from '../by-hand.js';

// The in-process database has one connection, so two tries never meet there.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 25;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two tries of one press', { timeout: 120_000 }, () => {
  let pg: RealPostgres;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'group_made_again');
  });
  afterAll(() => pg.close());

  it('make one group with one record when they arrive together', async () => {
    const db = pg.db as unknown as Database;
    const [{ id: organisationId }] = await pg.db
      .insert(organisations)
      .values({ name: 'Training' })
      .returning();
    const actor = { id: null, organisationId, requestId: null };
    for (let round = 0; round < ROUNDS; round += 1) {
      const asked = { name: `Group ${round}`, key: crypto.randomUUID() };
      const both = await Promise.all([1, 2].map(() => createGroupByHand(db, actor, asked)));
      const ids = both.map((outcome) => (outcome.ok ? outcome.group.id : outcome.refused));
      expect(ids[1]).toBe(ids[0]);
    }
    const mine = eq(auditEvents.organisationId, organisationId);
    expect(await pg.db.$count(auditEvents, mine)).toBe(ROUNDS);
  });
});
