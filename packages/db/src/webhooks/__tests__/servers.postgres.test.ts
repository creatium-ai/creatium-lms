import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { webhookDeliveries } from '../../schema.js';
import { listWebhooks, noteWebhookDelivery, takeWebhookDeliveries } from '../index.js';
import { add, companyWithWebhook } from './world.js';

// Several servers at once. Needs TEST_POSTGRES_URL.
const url = process.env.TEST_POSTGRES_URL;
const SERVERS = 6;
const MESSAGES = 200;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('several servers', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'webhooks_servers');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg.close());

  it('send each message once', async () => {
    const { org, webhook } = await companyWithWebhook(db);
    await db.insert(webhookDeliveries).values(
      Array.from({ length: MESSAGES }, () => ({
        ...{ organisationId: org, webhookId: webhook.id, event: 'test' },
        happenedAt: sql`now()`,
      })),
    );
    const sent: string[] = [];
    const server = async () => {
      for (let batch = await takeWebhookDeliveries(db, webhook.id, 7); batch.length > 0;) {
        for (const taken of batch) {
          sent.push(taken.id);
          expect(await noteWebhookDelivery(db, taken, { httpStatus: 200 })).toBeDefined();
        }
        batch = await takeWebhookDeliveries(db, webhook.id, 7);
      }
    };
    await Promise.all(Array.from({ length: SERVERS }, server));
    expect(sent).toHaveLength(MESSAGES);
    expect(new Set(sent).size).toBe(MESSAGES);
  });

  it('never leave a company with more addresses than it may have', async () => {
    const { org, admin } = await companyWithWebhook(db);
    await Promise.all(Array.from({ length: 12 }, () => add(db, admin)));
    expect(await listWebhooks(db, org)).toHaveLength(5);
  });
});
