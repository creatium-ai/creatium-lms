import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { judgeByAverage } from '../../../__tests__/pass-grade-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { correctByFile, placesOf, type DecideCorrections } from '../index.js';
import { seedCorrectable } from './correction-seeds.js';

const url = process.env.TEST_POSTGRES_URL;
const TIMES = Array.from({ length: 5 }, (_, index) => index);

describe.runIf(url)('files of scores at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'grade-files');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
    judgeByAverage();
  });
  afterAll(() => real.close());

  async function seedFile() {
    const a = await seedCorrectable(db, org);
    await a.accepted();
    const actor = { organisationId: org, id: a.trainer, requestId: null };
    /** What was checked: a first correction, unless there is one by now. */
    const decide: DecideCorrections = async (tx) => {
      const [place] = await placesOf(tx, org, [a.id]).then((places) =>
        places.filter(({ lessonId }) => lessonId === a.items[0]),
      );
      const { attemptId, corrections: seen } = place;
      const asked = { enrolmentId: a.id, userId: a.userId, attemptId, seen };
      return seen === 0 ? [{ ...asked, score: 85, reason: 'On paper' }] : 'changed_since';
    };
    return { ...a, save: () => correctByFile(db, actor, a.courseId, decide) };
  }

  it('save one of them, and the person completes the course once', async () => {
    const a = await seedFile();
    const said = await Promise.all(TIMES.map(() => a.save()));
    expect(said.filter(({ status }) => status === 'saved')).toEqual([
      { status: 'saved', events: [expect.objectContaining({ type: 'course_completed' })] },
    ]);
    expect(said.filter(({ status }) => status === 'changed_since')).toHaveLength(4);
    expect((await a.read())?.corrections).toHaveLength(1);
    expect(await finishedAt(db, a.id)).not.toBeNull();
  });

  it('never write over a correction by hand that came first', async () => {
    for (const _time of TIMES) {
      const a = await seedFile();
      const [file, hand] = await Promise.all([a.save(), a.correct({ score: 50 })]);
      const saved = [file, hand].filter(({ status }) => status === 'saved');
      expect(saved).toHaveLength(1);
      expect((await a.read())?.corrections).toHaveLength(1);
    }
  });
});
