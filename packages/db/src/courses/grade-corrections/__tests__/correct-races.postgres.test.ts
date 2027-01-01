import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { judgeByAverage } from '../../../__tests__/pass-grade-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { saveCourseGrading } from '../../course-grades.js';
import { seedCorrectable } from './correction-seeds.js';

const url = process.env.TEST_POSTGRES_URL;
const TIMES = Array.from({ length: 6 }, (_, index) => index);

describe.runIf(url)('corrections at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'corrections');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
    judgeByAverage();
  });
  afterAll(async () => {
    await real.close();
  });

  it('keep the first, and tell every other trainer', async () => {
    const a = await seedCorrectable(db, org);
    await a.accepted();
    const said = await Promise.all(TIMES.map((place) => a.correct({ score: 70 + place })));
    expect(said.filter(({ status }) => status === 'saved')).toHaveLength(1);
    expect(said.filter(({ status }) => status === 'changed_meanwhile')).toHaveLength(5);
    expect((await a.read())?.corrections).toHaveLength(1);
  });

  it('keep one of a double click, and say yes to each press', async () => {
    const a = await seedCorrectable(db, org);
    await a.accepted();
    const said = await Promise.all(TIMES.map(() => a.correct()));
    expect(new Set(said.map(({ status }) => status))).toEqual(new Set(['saved']));
    expect((await a.read())?.corrections).toHaveLength(1);
  });

  it('and a lower pass grade complete the course, whichever comes first', async () => {
    for (const _time of TIMES) {
      const a = await seedCorrectable(db, org);
      await a.accepted({ score: 10 });
      const weights = [{ itemId: a.items[0], weight: 1 }];
      const actor = { organisationId: org, id: null, requestId: null };
      const [saved, corrected] = await Promise.all([
        saveCourseGrading(db, actor, {
          courseId: a.courseId,
          was: { enabled: true, weights, passPercent: 70 },
          settings: { enabled: true, weights, passPercent: 50 },
        }),
        a.correct({ score: 60 }),
      ]);
      expect(saved).toMatchObject({ passPercent: 50 });
      expect(corrected).toMatchObject({ status: 'saved' });
      expect(await finishedAt(db, a.id)).not.toBeNull();
    }
  });
});
