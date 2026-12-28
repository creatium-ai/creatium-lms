import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findAiCoach, findAiCoachPicture, saveAiCoachPicture } from '../ai-coach.js';
import { seedActor } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;
const picture = (name: string) => ({
  contentType: 'image/png' as const,
  bytes: Buffer.from(name),
});

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins with the picture of the coach open', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'coach_picture');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it.each([
    ['both replace it', [picture('ada'), picture('bea')]],
    ['one replaces it and one removes it', [picture('ada'), null]],
    ['one removes it and one replaces it', [null, picture('bea')]],
  ])('only one is saved when %s at once', async (_, edits) => {
    const org = await seedOrganisation(db);
    const actor = await seedActor(db, org, 'admin');
    for (let round = 0; round < ROUNDS; round += 1) {
      await saveAiCoachPicture(db, actor, picture(`first ${round}`));
      const seen = (await findAiCoach(db, org)).picture?.version;
      const results = await Promise.all(
        edits.map((edit) => saveAiCoachPicture(db, actor, edit, seen)),
      );
      const statuses = results.map(({ status }) => status);
      expect([...statuses].sort()).toEqual(['changed_meanwhile', 'saved']);
      const saved = edits[statuses.indexOf('saved')];
      expect((await findAiCoachPicture(db, org))?.bytes).toEqual(saved?.bytes);
    }
  });
});
