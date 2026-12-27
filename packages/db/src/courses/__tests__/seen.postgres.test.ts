import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ageAttempt, seedEnrolment, VIDEO_CONTENT } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { showing } from '../../__tests__/seen-parts.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { launchCourse } from '../launch.js';
import { reportProgress } from '../progress.js';

const { attempts } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('reports of one video at the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'seen_parts');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });

  afterAll(async () => {
    await pg.close();
  });

  it('all keep the parts they tell of, and add the time once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { id: _enrolment, ...who } = await seedEnrolment(db, org, VIDEO_CONTENT);
      const launched = await launchCourse(db, who);
      if (launched.status !== 'launched') {
        throw new Error(`the launch was refused: ${launched.status}`);
      }
      const { attempt, launchId } = launched;
      await ageAttempt(db, attempt.id, 60);
      const parts: [number, number][] = [
        [0, 10],
        [100, 110],
        [200, 210],
        [300, 310],
      ];
      const results = await Promise.all(
        parts.map((part) =>
          reportProgress(db, {
            ...who,
            attemptId: attempt.id,
            launchId,
            watchedSeconds: 40,
            positionSeconds: part[1],
            addSeen: showing(part),
          }),
        ),
      );
      expect(results.map(({ status }) => status)).toEqual(['ok', 'ok', 'ok', 'ok']);
      const [row] = await db.select().from(attempts).where(eq(attempts.id, attempt.id));
      expect(row).toMatchObject({ timeSpentSeconds: 40, state: { seen: parts } });
    }
  });
});
