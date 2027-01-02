import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findAiCoach, saveAiCoach, type AiCoachValues } from '../ai-coach.js';
import { seedActor } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;
const WAS: AiCoachValues = { isOn: true, remembers: true, name: 'Ada', url: null };
const OFF: AiCoachValues = { ...WAS, isOn: false };
const RENAMED: AiCoachValues = { ...WAS, name: 'Bea' };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins with the coach open, at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'coach_seen');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it.each([
    ['the one who switches it off goes first', [OFF, RENAMED]],
    ['the one who renames it goes first', [RENAMED, OFF]],
  ])('only one is saved: %s', async (_, edits) => {
    const org = await seedOrganisation(db);
    const actor = await seedActor(db, org, 'admin');
    for (let round = 0; round < ROUNDS; round += 1) {
      await saveAiCoach(db, actor, WAS);
      const results = await Promise.all(edits.map((edit) => saveAiCoach(db, actor, edit, WAS)));
      const statuses = results.map(({ status }) => status);
      expect([...statuses].sort()).toEqual(['changed_meanwhile', 'saved']);
      const saved = edits[statuses.indexOf('saved')];
      expect(await findAiCoach(db, org)).toMatchObject(saved);
    }
  });
});
