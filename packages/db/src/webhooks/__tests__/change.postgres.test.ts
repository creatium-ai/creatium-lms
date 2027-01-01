import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { addWebhook, changeWebhook, renewWebhookSecret } from '../change.js';
import { findWebhook, listWebhooks } from '../read.js';
import { LIMIT, madeWebhook, newWebhook, RULES } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'webhooks');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  async function twoAdmins() {
    const org = await seedOrganisation(db);
    const one = await seedActor(db, org, 'it_admin');
    return { org, one, two: await seedActor(db, org, 'it_admin') };
  }

  it('only one of them gets the last place', async () => {
    const { org, one, two } = await twoAdmins();
    for (let count = 1; count < LIMIT; count += 1) {
      await madeWebhook(db, one);
    }
    const second = await whileChanging(
      pg,
      (other) => addWebhook(partOf(other), one, RULES, newWebhook()),
      () => addWebhook(db, two, RULES, newWebhook()),
    );
    expect(second).toEqual({ ok: false, refused: 'too_many' });
    expect(await listWebhooks(db, org)).toHaveLength(LIMIT);
  });

  it('a change that saw the old address never lands on a new secret', async () => {
    const { org, one, two } = await twoAdmins();
    const seen = await madeWebhook(db, one);
    const secret = { sealedSecret: 'sealed-second', sealedWith: 'a-key' };
    const second = await whileChanging(
      pg,
      (other) => renewWebhookSecret(partOf(other), one, RULES, seen, secret),
      () => changeWebhook(db, two, RULES, seen, { isOn: false }),
    );
    expect(second).toEqual({ ok: false, refused: 'changed' });
    expect(await findWebhook(db, org, seen.id)).toMatchObject({ isOn: true, ...secret });
  });
});
