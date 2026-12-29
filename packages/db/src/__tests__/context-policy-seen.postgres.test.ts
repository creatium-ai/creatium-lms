import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ContextFieldName } from '../audit-context.js';
import { saveContextPolicy } from '../context-policies.js';
import { auditEvents, contextPolicies } from '../schema.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;
const was: ContextFieldName[] = ['role', 'deals'];
const STOPS: ContextFieldName[] = ['role'];
const ALLOWS: ContextFieldName[] = ['role', 'deals', 'team'];

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins with one item open, at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'policy_seen');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it.each([
    ['the one who stops the deals goes first', [STOPS, ALLOWS]],
    ['the one who allows the team goes first', [ALLOWS, STOPS]],
  ])('only one is saved and recorded: %s', async (_, lists) => {
    const actor = {
      id: crypto.randomUUID(),
      organisationId: await seedOrganisation(db),
      requestId: null,
    };
    for (let round = 0; round < ROUNDS; round += 1) {
      const itemId = crypto.randomUUID();
      await saveContextPolicy(db, actor, { itemId, allowedFields: was });
      const recorded = await db.$count(auditEvents);
      const results = await Promise.all(
        lists.map((allowedFields) => saveContextPolicy(db, actor, { itemId, allowedFields, was })),
      );
      expect(results.filter((one) => one === 'changed_meanwhile')).toHaveLength(1);
      const saved = lists[results.findIndex((one) => one !== 'changed_meanwhile')];
      const rows = await db.select().from(contextPolicies);
      expect(rows.find((row) => row.itemId === itemId)?.allowedFields).toEqual(saved);
      expect(await db.$count(auditEvents)).toBe(recorded + 1);
    }
  });
});
