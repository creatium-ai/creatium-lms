import { setTimeout as sleep } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENDED, OPEN, setEnd } from '../../__tests__/access-end.js';
import { launchCmi5, seedCmi5Package } from '../../__tests__/cmi5-seeds.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  COACH_CONTENT,
  seedEnrolment,
  unnamed,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import { scoreFor, seedToolLessons, startedLesson } from '../../__tests__/lti-lesson-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import { LINK_ITEM } from '../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { commitCounting, launchScorm, seedScormPackage } from '../../__tests__/scorm-seeds.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { recordLtiScore } from '../../lti/scores.js';
import * as schema from '../../schema.js';
import { setPublished } from '../authoring.js';
import { changeCmi5Session } from '../cmi5/session.js';
import { changeByHand, enrolByHand } from '../enrol-by-hand.js';
import { removeEnrolment } from '../enrolments.js';
import { launchItem } from '../items/launch.js';
import { recordLaunchResult } from '../launch-result.js';
import { launchCourse } from '../launch.js';
import { findMyCourse } from '../my-course.js';

const url = process.env.TEST_POSTGRES_URL;
const NOT_MADE = { kind: null, contentUrl: null, completionRule: null, published: false };

/** Readies someone while access is open, and answers with the write they try next. */
type Write = () => Promise<{ who: SeededEnrolment; write: () => Promise<string> }>;

describe.runIf(url)('access taken away between a write’s check and its write', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'access_races');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });

  afterAll(async () => {
    await real.close();
  });

  const packaged = async (seed: typeof seedScormPackage | typeof seedCmi5Package) => {
    const who = await seedEnrolment(db, org, NOT_MADE);
    await seed(db, org, who.courseId);
    await setPublished(db, unnamed(org), who.courseId, true);
    return who;
  };

  const aScore = async () => {
    const who = await seedLtiLearner(db, org);
    const launch = await startedLaunch(db, who);
    const score = {
      lineItemId: launch.lineItemId,
      subject: launch.subject,
      scoreGiven: 1,
      scoreMaximum: 1,
      comment: null,
      timestamp: new Date().toISOString(),
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      completed: true,
    };
    const scope = { toolId: who.toolId, organisationId: org };
    return { who, write: () => recordLtiScore(db, scope, score) };
  };

  const aLessonScore = async () => {
    const who = await seedToolLessons(db, org);
    const started = await startedLesson(db, who, who.items[0]);
    const scope = { toolId: who.toolId, organisationId: org };
    return { who, write: () => recordLtiScore(db, scope, scoreFor(started)) };
  };

  const WRITES: [string, Write, refused: string][] = [
    [
      'launching a lesson',
      async () => {
        const who = await seedInModules(db, org, [LINK_ITEM]);
        const request = { ...who, itemId: who.items[0] };
        return { who, write: async () => (await launchItem(db, request)).status };
      },
      'refused',
    ],
    [
      'a SCORM commit',
      async () => {
        const who = await packaged(seedScormPackage);
        const { tokenHash } = await launchScorm(db, who);
        return { who, write: async () => (await commitCounting(db, tokenHash)).status };
      },
      'refused',
    ],
    [
      'a cmi5 request',
      async () => {
        const who = await packaged(seedCmi5Package);
        const { grantId } = await launchCmi5(db, who);
        const write = () =>
          changeCmi5Session(db, grantId, async (session) => ({
            answer: session?.refusal ?? 'saved',
          }));
        return { who, write };
      },
      'refused',
    ],
    [
      'the result of a coach session',
      async () => {
        const who = await seedEnrolment(db, org, COACH_CONTENT);
        const launched = await launchCourse(db, who);
        const launchId = launched.status === 'launched' ? launched.launchId : '';
        const report = { ...who, launchId };
        return { who, write: async () => (await recordLaunchResult(db, report)).status };
      },
      'refused',
    ],
    ['a score of an outside tool', aScore, 'refused'],
    ['a score of a lesson that is an outside tool', aLessonScore, 'refused'],
  ];

  const isWaiting = async (): Promise<boolean> => {
    const { rows } = await real.pool.query(`select 1 from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`);
    return rows.length > 0;
  };

  type Change = (other: TestDb) => Promise<unknown>;

  /**
   * Makes a change and keeps it uncommitted until the write is waiting for it. What `meanwhile`
   * does then is part of the change. The change may open a transaction of its own: inside this one
   * it is a savepoint, and commits nothing yet.
   */
  async function whileChanging(change: Change, write: () => unknown, meanwhile?: Change) {
    let answer: Promise<unknown> | undefined;
    let done = false;
    await db.transaction(async (tx) => {
      const other = tx as unknown as TestDb;
      await change(other);
      answer = Promise.resolve(write()).finally(() => (done = true));
      while (!done && !(await isWaiting())) {
        await sleep(20);
      }
      expect(done, 'the write did not wait for the change').toBe(false);
      await meanwhile?.(other);
    });
    return answer;
  }

  /** Everything a write could leave behind: the attempts, the course's own among them. */
  const written = async (who: SeededEnrolment) => {
    const result = await db.execute(sql`select
      (select coalesce(jsonb_agg(to_jsonb(a) order by a.number), '[]') from attempts a
         where a.enrolment_id = e.id) as "attempts",
      (select count(*) from launch_results r join attempts a on a.id = r.attempt_id
         where a.enrolment_id = e.id)::int as "results",
      (select count(*) from lti_results where user_id = e.user_id)::int as "scores"
      from enrolments e where e.user_id = ${who.userId} and e.course_id = ${who.courseId}`);
    return (result as unknown as { rows: object[] }).rows[0];
  };

  const CHANGES: [string, (other: TestDb, who: SeededEnrolment) => Promise<unknown>][] = [
    ['their end is set to a day past', (other, who) => setEnd(other, who, ENDED)],
    ['they are taken out of the course', (other, who) => removeEnrolment(other, who)],
  ];

  describe.each(CHANGES)('when %s', (_change, change) => {
    it.each(WRITES)('refuses %s and writes nothing', async (_name, ready) => {
      const { who, write } = await ready();
      const before = await written(who);
      const answer = await whileChanging((other) => change(other, who), write);
      expect(['access_ended', 'not_enrolled', 'item_not_found']).toContain(answer);
      expect(await written(who)).toEqual(before);
    });
  });

  // Every writer holds the attempt and then the enrolment. A score that held the enrolment while it
  // waits here would wait for ever for a writer that wants the enrolment next.
  it('a score of an outside tool waits for the attempt before it holds the enrolment', async () => {
    const { who, write } = await aScore();
    let free = 0;
    const answer = await whileChanging(
      (other) =>
        other.execute(sql`select 1 from attempts where enrolment_id = ${who.enrolmentId}
          for no key update`),
      write,
      async (other) => {
        const found = await other.execute(sql`select 1 from enrolments
          where id = ${who.enrolmentId} for no key update skip locked`);
        free = (found as unknown as { rows: object[] }).rows.length;
      },
    );
    expect(free).toBe(1);
    expect(answer).toBe('recorded');
  });

  it('makes a second admin wait for the first end, and refuses what they had not seen', async () => {
    const who = await seedEnrolment(db, org, COACH_CONTENT);
    const { courseId, userId } = who;
    const end = { at: new Date('2990-05-10T23:59:59.000Z'), was: null };
    const write = async () =>
      (await changeByHand(db, unnamed(org), { courseId, userId, end })).status;
    expect(await whileChanging((other) => setEnd(other, who, OPEN), write)).toBe('end_moved');
  });

  it('makes a second admin who enrolls them again wait and be refused the same way', async () => {
    const who = await seedEnrolment(db, org, COACH_CONTENT);
    const { courseId, userId } = who;
    const end = { at: new Date('2990-05-10T23:59:59.000Z'), was: null };
    const write = async () =>
      (await enrolByHand(db, unnamed(org), { courseId, userId, end })).status;
    expect(await whileChanging((other) => setEnd(other, who, OPEN), write)).toBe('end_moved');
  });

  describe('a lesson launch refused at the last check', () => {
    const rows = async ({ id }: SeededEnrolment) =>
      (await db.select().from(schema.attempts).where(eq(schema.attempts.enrolmentId, id))).map(
        ({ itemId, lastActivityAt }) => ({ itemId, lastActivityAt }),
      );
    const state = async (who: SeededEnrolment) => {
      const found = await findMyCourse(db, who);
      return found.status === 'found' && found.course.state;
    };
    const refusedByAnEnd = async (who: SeededEnrolment & { items: string[] }) => {
      const request = { ...who, itemId: who.items[0] };
      const launch = async () => (await launchItem(db, request)).status;
      expect(await whileChanging((other) => setEnd(other, who, ENDED), launch)).toBe(
        'access_ended',
      );
    };

    it('leaves a course nobody has touched not started, with no attempt at all', async () => {
      const who = await seedInModules(db, org, [LINK_ITEM]);
      await refusedByAnEnd(who);
      expect(await state(who)).toBe('not_started');
      expect(await rows(who)).toEqual([]);
    });

    it('leaves the last activity of a started course as it was', async () => {
      const who = await seedInModules(db, org, [LINK_ITEM, LINK_ITEM]);
      await launchItem(db, { ...who, itemId: who.items[1] });
      await db.execute(sql`update attempts set last_activity_at = now() - interval '1 day'
        where enrolment_id = ${who.id}`);
      const before = await rows(who);
      await refusedByAnEnd(who);
      expect(await rows(who)).toEqual(before);
    });
  });
});
