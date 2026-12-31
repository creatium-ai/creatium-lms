import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { ACCEPT, REVISE, seedAssignment } from './assignment-seeds.js';

const url = process.env.TEST_POSTGRES_URL;
const TIMES = Array.from({ length: 6 }, (_, index) => index);

describe.runIf(url)('hand-ins at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'hand_ins');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await real.close();
  });

  const rowsOf = (attemptId: string) =>
    db.select().from(schema.handIns).where(eq(schema.handIns.attemptId, attemptId));

  it('keep one version of a double click, and say yes to each press', async () => {
    const a = await seedAssignment(db, org);
    const id = randomUUID();
    const said = await Promise.all(TIMES.map(() => a.handIn('My plan', id)));
    expect(new Set(said.map(({ status }) => status))).toEqual(new Set(['handed_in_now']));
    expect(await rowsOf(a.attemptId)).toHaveLength(1);
  });

  it('keep one version of two tabs, and refuse the other', async () => {
    const a = await seedAssignment(db, org);
    const said = await Promise.all(TIMES.map((tab) => a.handIn(`Plan ${tab}`)));
    expect(said.filter(({ status }) => status === 'handed_in_now')).toHaveLength(1);
    expect(await rowsOf(a.attemptId)).toHaveLength(1);
  });

  it('take one answer of two trainers', async () => {
    const a = await seedAssignment(db, org);
    const id = await a.handedIn();
    const said = await Promise.all([a.review(id, ACCEPT), a.review(id, REVISE)]);
    expect(said.map(({ status }) => status).sort()).toEqual(['reviewed', 'saved']);
  });
});
