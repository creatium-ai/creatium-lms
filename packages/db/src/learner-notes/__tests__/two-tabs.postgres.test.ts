import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedEnrolment } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { learnerNotes } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import {
  changeLearnerNote,
  createLearnerNote,
  listLearnerNotes,
  MAX_LEARNER_NOTES,
} from '../index.js';

// Two writers at once need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two tabs at the same moment', () => {
  let pg: RealPostgres;
  let db: Database;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'learner_notes_tabs');
    db = pg.db as unknown as Database;
  }, 60_000);
  afterAll(() => pg?.close());

  async function learnerWith(count: number) {
    const seeds = pg.db as unknown as TestDb;
    const organisationId = await seedOrganisation(seeds);
    const { userId, courseId } = await seedEnrolment(seeds, organisationId);
    const learner = { organisationId, userId };
    const note = (text: string) => ({ id: randomUUID(), courseId, text, atSeconds: null });
    if (count > 0) {
      const rows = Array.from({ length: count }, () => ({ ...note('Old'), ...learner }));
      await db.insert(learnerNotes).values(rows);
    }
    return { learner, note };
  }

  it('do not go over the limit together', async () => {
    const { learner, note } = await learnerWith(MAX_LEARNER_NOTES - 1);
    const tabs = [1, 2, 3, 4].map((tab) => createLearnerNote(db, learner, note(`Tab ${tab}`)));
    const answers = await Promise.all(tabs);
    expect(answers.filter((refused) => refused === null)).toHaveLength(1);
    expect(answers.filter((refused) => refused === 'full')).toHaveLength(3);
  });

  it('keep one note that both send, and the words of one of two changes', async () => {
    const { learner, note } = await learnerWith(0);
    const same = note('Same');
    const sent = [same, same].map((one) => createLearnerNote(db, learner, one));
    expect(await Promise.all(sent)).toEqual([null, null]);
    const changes = ['One', 'Two'].map((text) =>
      changeLearnerNote(db, learner, { id: same.id, version: 1, text, atSeconds: null }),
    );
    const answers = await Promise.all(changes);
    expect([...answers].sort()).toEqual(['changed', null]);
    const [kept] = await listLearnerNotes(db, learner);
    expect(kept).toMatchObject({ text: answers[0] === null ? 'One' : 'Two', version: 2 });
  });
});
