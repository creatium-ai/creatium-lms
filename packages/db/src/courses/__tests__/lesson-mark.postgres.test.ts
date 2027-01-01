import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, seedInModules } from '../../__tests__/course-item-seeds.js';
import { stored } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { auditEvents } from '../../schema.js';
import { launchItem } from '../items/launch.js';
import { markLesson } from '../items/lesson-mark.js';
import { confirmCompletion } from '../progress.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(
  'a marked lesson and a change of the same moment',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let org: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'lesson_mark');
      db = pg.db as unknown as TestDb;
      org = await seedOrganisation(db);
    });
    afterAll(async () => {
      await pg.close();
    });

    const actor = () => ({ organisationId: org, id: null, requestId: null });

    it('completes the course when the learner finishes the other lesson', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const who = await seedInModules(db, org, [{}, {}]);
        const opened = await launchItem(db, { ...who, itemId: who.items[0] });
        const attemptId = 'attempt' in opened ? opened.attempt.id : '';
        await Promise.all([
          confirmCompletion(db, { ...who, attemptId }),
          markLesson(db, actor(), { ...who, itemId: who.items[1], reason: 'Shown on site' }),
        ]);
        expect(await finishedAt(db, who.id)).toBeInstanceOf(Date);
      }
    });

    it('is kept and recorded once when it is pressed twice', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const who = await seedInModules(db, org, [{}, {}]);
        const lesson = { ...who, itemId: who.items[0], reason: 'Shown on site' };
        const answers = await Promise.all([1, 2].map(() => markLesson(db, actor(), lesson)));
        expect(answers.map(({ status }) => status)).toEqual(['marked', 'marked']);
        const kept = await db
          .select()
          .from(auditEvents)
          .where(eq(auditEvents.targetId, who.userId));
        expect(kept).toHaveLength(1);
        expect(await stored.attemptsOf(db, who.id)).toHaveLength(1);
      }
    });
  },
);
