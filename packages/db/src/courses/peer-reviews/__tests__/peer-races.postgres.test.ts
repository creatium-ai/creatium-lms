import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { seedPeers, standing } from './peer-seeds.js';

const url = process.env.TEST_POSTGRES_URL;

describe.runIf(url)('reviews at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'peer_reviews');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await real.close();
  });

  it('give no work to more people than it gets, and one work to a double click', async () => {
    const a = await seedPeers(db, org, 6, 1);
    await Promise.all(a.people.map((who) => who.handIn()));
    await Promise.all([...a.people, ...a.people].map((who) => who.take()));
    const rows = await a.rows();
    expect(new Set(rows.map(({ hand_ins: work }) => work.id)).size).toBe(rows.length);
    const by = rows.map(({ peer_reviews: review }) => review.reviewerAttemptId);
    expect(new Set(by).size).toBe(rows.length);
    expect(rows.length).toBeGreaterThanOrEqual(5);
  });

  it('complete everybody when the last reviews arrive together', async () => {
    const a = await seedPeers(db, org, 2, 1);
    await Promise.all(a.people.map((who) => who.handIn()));
    const ids: string[] = [];
    for (const who of a.people) {
      ids.push(standing(await who.take()).toReview?.id ?? '');
    }
    const said = await Promise.all(a.people.map((who, at) => who.send(ids[at])));
    expect(said.map(({ status }) => status)).toEqual(['found', 'found']);
    expect(await Promise.all(a.people.map((who) => who.isDone()))).toEqual([true, true]);
  });
});
