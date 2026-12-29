import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ageAttempt, seedEnrolment, VIDEO_CONTENT } from '../../__tests__/course-seeds.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { VIDEO_ITEM } from '../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { attempts } from '../../schema.js';
import { launchItem } from '../items/launch.js';
import { launchCourse } from '../launch.js';
import { reportProgress } from '../progress.js';

const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('video resume position when equal-time reports arrive', () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'video_resume_order');
    db = pg.db as unknown as TestDb;
  }, 120_000);

  afterAll(() => pg?.close());

  async function videoReader(kind: 'course' | 'lesson' = 'course') {
    const org = await seedOrganisation(db);
    const [learner, itemId] =
      kind === 'course'
        ? ([await seedEnrolment(db, org, VIDEO_CONTENT), undefined] as const)
        : await seedInModules(db, org, [VIDEO_ITEM]).then(
            (enrolment) => [enrolment, enrolment.items[0]] as const,
          );
    const open = async () => {
      const launch = itemId
        ? await launchItem(db, { ...learner, itemId })
        : await launchCourse(db, learner);
      if (launch.status !== 'launched') {
        throw new Error('Expected a playable video');
      }
      const owner = {
        organisationId: org,
        userId: learner.userId,
        attemptId: launch.attempt.id,
        launchId: launch.launchId,
      };
      const report = (positionSeconds: number, watchedSeconds: number, sequence?: number) =>
        reportProgress(db, {
          ...owner,
          positionSeconds,
          watchedSeconds,
          ...(sequence === undefined ? {} : { reportSequence: sequence }),
        });
      return { ...launch, report };
    };
    return { open };
  }

  it.each([
    [300, 20],
    [20, 300],
  ])(
    'resumes at the newer paused seek when reports arrive at %i then %i',
    async (first, second) => {
      const { open } = await videoReader();
      const launch = await open();
      await ageAttempt(db, launch.attempt.id, 60);
      const sequence = (place: number) => (place === 300 ? 1 : 2);
      expect(await launch.report(first, 60, sequence(first))).toMatchObject({ status: 'ok' });
      expect(await launch.report(second, 60, sequence(second))).toMatchObject({ status: 'ok' });

      const [stored] = await db.select().from(attempts).where(eq(attempts.id, launch.attempt.id));
      expect(stored).toMatchObject({ timeSpentSeconds: 60 });
      expect(await open()).toMatchObject({
        status: 'launched',
        attempt: { positionSeconds: 20 },
      });
    },
  );

  it('keeps legacy watched-time ordering until the launch receives a sequence', async () => {
    const { open } = await videoReader();
    const launch = await open();
    await ageAttempt(db, launch.attempt.id, 60);
    expect(await launch.report(300, 60)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 300 },
    });
    expect(await launch.report(20, 59)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 300 },
    });
    expect(await launch.report(20, 60)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 20 },
    });
    expect(await launch.report(40, 60, 1)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 40 },
    });
    expect(await launch.report(120, 60, 1)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 40 },
    });
    expect(await launch.report(150, 60)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 40 },
    });
    expect(await launch.report(40, 60, 1)).toMatchObject({
      status: 'ok',
      attempt: { positionSeconds: 40, timeSpentSeconds: 60, completedAt: null },
    });
  });

  it.each(['course', 'lesson'] as const)(
    'starts a fresh sequence on relaunching a video %s',
    async (kind) => {
      const { open } = await videoReader(kind);
      const first = await open();
      await ageAttempt(db, first.attempt.id, 60);
      expect(await first.report(300, 60, 9)).toMatchObject({ status: 'ok' });
      const second = await open();
      expect(second.attempt.positionSeconds).toBe(300);
      expect(await first.report(400, 60, 10)).toMatchObject({ status: 'superseded' });
      expect(await second.report(20, 60, 1)).toMatchObject({
        status: 'ok',
        attempt: { positionSeconds: 20, timeSpentSeconds: 60, completedAt: null },
      });
    },
  );
});
