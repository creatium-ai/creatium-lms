import { afterAll, beforeAll, expect, it } from 'vitest';
import { openRealPostgres } from '../../__tests__/real-postgres.js';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { singleOrganisation } from '../../mail-settings.js';
import { claimArrival, startArrival } from '../../move/arrival.js';
import { companyArrivals, organisations, users } from '../../schema.js';
import type { Database } from '../../sign-in.js';
import { readJobsAsAdmin } from '../admin.js';
import { startJob } from '../runs.js';

let t: OpenTestDb;
let company: string;
const broken = 'broken';

async function seedMove(db: Database) {
  const [{ id: organisationId }] = await db
    .insert(organisations)
    .values({ name: 'Test' })
    .returning();
  const [{ id: adminId }] = await db
    .insert(users)
    .values({ organisationId, email: 'admin@example.test' })
    .returning();
  await db.insert(companyArrivals).values({
    organisationId,
    adminId,
    origin: 'https://old.example.test',
    company: 'Test',
    sealedKey: 'sealed',
    sealedWith: 'key',
    counts: {},
    files: 0,
    bytes: 0,
  });
  return organisationId;
}

beforeAll(async () => {
  t = await openTestDb();
  company = await seedMove(t.db);
});

afterAll(() => t.close());

it.each([
  ['connected', null, true],
  ['copying', broken, true],
  ['copying', null, false],
  ['finishing', 'gone', true],
  ['finishing', 'later', false],
  ['opening', broken, false],
  ['canceling', broken, false],
] as const)('matches the worker at %s with trouble %s', async (step, trouble, blocked) => {
  await t.db.update(companyArrivals).set({ step, trouble, worker: null, workerUntil: null });
  expect(await readJobsAsAdmin(t.db, company, singleOrganisation)).toMatchObject({
    importState: blocked ? 'blocked' : 'ready',
  });
  const claimed = await claimArrival(t.db, crypto.randomUUID());
  expect(!claimed).toBe(blocked);
});

const url = process.env.TEST_POSTGRES_URL;

it.skipIf(!url)('the list and the check are read together', async () => {
  const pg = await openRealPostgres(url, 'job_list');
  try {
    const id = await seedMove(pg.db);
    const result = await readJobsAsAdmin(pg.db, id, async (tx) => {
      const allowed = await singleOrganisation(tx);
      await startArrival(pg.db, id);
      await startJob(pg.db, 'company-import');
      return allowed;
    });
    expect(result).toEqual({ runs: [], importState: 'blocked' });
    expect(await readJobsAsAdmin(pg.db, id, singleOrganisation)).toMatchObject({
      runs: [{ name: 'company-import' }],
      importState: 'ready',
    });
  } finally {
    await pg.close();
  }
});
