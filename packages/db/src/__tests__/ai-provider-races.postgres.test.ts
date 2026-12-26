import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findAiKey, removeAiProvider, saveAiProvider } from '../ai-provider.js';
import { type PeopleActor } from '../people/types.js';
import * as schema from '../schema.js';
import { policy } from './people.js';
import { MIGRATIONS_FOLDER } from './test-db.js';

const { aiProviderKeys, organisations, roleAssignments, users } = schema;
const access = policy('roles');

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const unique = (): string => crypto.randomUUID();

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins and one key, on real Postgres', { timeout: 120_000 }, () => {
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  });
  afterAll(async () => {
    await pool.end();
  });

  const admin = async (organisationId: string): Promise<PeopleActor> => {
    const person = { organisationId, email: `${unique()}@example.test`, status: 'active' as const };
    const [{ id }] = await db
      .insert(users)
      .values({ ...person, externalId: unique() })
      .returning();
    await db.insert(roleAssignments).values({ organisationId, userId: id, role: 'it_admin' });
    return { id, organisationId, requestId: unique() };
  };
  const save = (actor: PeopleActor, lastFour: string, seenChangedAt: Date | null) =>
    saveAiProvider(db, actor, access, {
      provider: 'openai',
      model: 'm1',
      endpoint: null,
      key: { sealedKey: `sealed-${lastFour}`, sealedWith: 'k1', lastFour },
      seenChangedAt,
    });
  /** Two admins who both have the page open on the same key. */
  async function bothSee() {
    const [{ id: org }] = await db.insert(organisations).values({ name: unique() }).returning();
    const [a, b] = [await admin(org), await admin(org)];
    await save(a, '0000', null);
    // Older than what either of them does next.
    const seen = new Date('2026-01-02T03:04:05.678Z');
    const own = eq(aiProviderKeys.organisationId, org);
    await db.update(aiProviderKeys).set({ changedAt: seen }).where(own);
    return { org, a, b, seen };
  }

  it('keeps the first of two new keys, whoever comes first', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { org, a, b, seen } = await bothSee();
      const [one, other] = await Promise.all([save(a, '0001', seen), save(b, '0002', seen)]);
      expect([one, other].sort()).toEqual(['moved', 'saved']);
      const first = one === 'saved' ? '0001' : '0002';
      expect(await findAiKey(db, org, 'openai')).toMatchObject({ lastFour: first });
    }
  });

  it('never removes a key that was replaced at the same moment', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { org, a, b, seen } = await bothSee();
      const [saved, removed] = await Promise.all([
        save(a, '0001', seen),
        removeAiProvider(db, b, access, 'openai', seen),
      ]);
      const left = (await findAiKey(db, org, 'openai'))?.lastFour;
      // The second of them sees what the first one did.
      expect([
        ['saved', 'moved', '0001'],
        ['moved', 'done', undefined],
      ]).toContainEqual([saved, removed, left]);
    }
  });
});
