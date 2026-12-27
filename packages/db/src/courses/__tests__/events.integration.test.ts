import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchCmi5, seedCmi5Package } from '../../__tests__/cmi5-seeds.js';
import { hideItem, seedInModules, type InModules } from '../../__tests__/course-item-seeds.js';
import {
  ageAttempt,
  COACH_CONTENT,
  seedEnrolment,
  stored,
  unnamed,
  VIDEO_CONTENT,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import { VIDEO_ITEM } from '../../__tests__/module-seeds.js';
import {
  commitCounting,
  launchAt,
  launchScorm,
  seedScormPackage,
} from '../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { recordLtiScore } from '../../lti/index.js';
import { setPublished } from '../authoring.js';
import { changeCmi5Session } from '../cmi5/session.js';
import { type LearningEvent } from '../events.js';
import { recordLaunchResult } from '../launch-result.js';
import { publishModules } from '../modules/publish.js';
import { readModules } from '../modules/read.js';
import { saveCourseModules } from '../modules/save.js';
import { confirmCompletion, reportProgress } from '../progress.js';

const UNSET = { kind: null, contentUrl: null, completionRule: null, published: false };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

async function open(who: SeededEnrolment, itemId: string | null = null) {
  const { organisationId, userId, courseId } = who;
  const result = await launchAt(t.db, { organisationId, userId, courseId, itemId });
  if (result.status !== 'launched') {
    throw new Error(`the launch was refused: ${result.status}`);
  }
  return { ...result, events: result.attempt.events };
}

const confirm = async (who: SeededEnrolment, attemptId: string) => {
  const result = await confirmCompletion(t.db, { ...who, attemptId });
  return result.status === 'ok' ? result.attempt.events : result.status;
};

const event = (
  type: LearningEvent['type'],
  who: SeededEnrolment,
  attemptId: string,
  itemId?: string,
): LearningEvent => ({
  type,
  organisationId: who.organisationId,
  userId: who.userId,
  courseId: who.courseId,
  attemptId,
  ...(itemId && { itemId }),
});

const courseAttempt = async (who: SeededEnrolment) =>
  (await stored.attemptsOf(t.db, who.id)).find(({ itemId }) => itemId === null)?.id as string;

describe('a course without modules', () => {
  it('starts once, however often it is launched', async () => {
    const who = await seedEnrolment(t.db, org);
    const first = await open(who);
    expect(first.events).toEqual([event('attempt_started', who, first.attempt.id)]);
    expect((await open(who)).events).toBeUndefined();
    expect((await open(who)).events).toBeUndefined();
  });

  it('starts and is completed by its first launch, when opening it is enough', async () => {
    const who = await seedEnrolment(t.db, org, { completionRule: 'on_open' });
    const first = await open(who);
    expect(first.events).toEqual([
      event('attempt_started', who, first.attempt.id),
      event('course_completed', who, first.attempt.id),
    ]);
    expect((await open(who)).events).toBeUndefined();
  });

  it('is completed once by the learner’s word', async () => {
    const who = await seedEnrolment(t.db, org, { completionRule: 'on_confirm' });
    const { attempt } = await open(who);
    expect(await confirm(who, attempt.id)).toEqual([event('course_completed', who, attempt.id)]);
    expect(await confirm(who, attempt.id)).toBeUndefined();
    expect((await open(who)).events).toBeUndefined();
  });

  it('is completed once by the report that reaches what is required', async () => {
    const who = await seedEnrolment(t.db, org, { ...VIDEO_CONTENT, durationSeconds: 100 });
    const { attempt, launchId } = await open(who);
    const report = async (watchedSeconds: number, launch = launchId) => {
      await ageAttempt(t.db, attempt.id, 90);
      const at = { ...who, attemptId: attempt.id, launchId: launch };
      const result = await reportProgress(t.db, { ...at, watchedSeconds, positionSeconds: 1 });
      return result.status === 'ok' ? result.attempt.events : result.status;
    };
    expect(await report(30)).toBeUndefined();
    expect(await report(100)).toEqual([event('course_completed', who, attempt.id)]);
    expect(await report(100)).toBeUndefined();
    const again = await open(who);
    expect(again.events).toBeUndefined();
    expect(await report(100, again.launchId)).toBeUndefined();
    expect(await report(100)).toBeUndefined();
  });

  it('is completed once by the result of a coach session', async () => {
    const who = await seedEnrolment(t.db, org, COACH_CONTENT);
    const { launchId, attempt } = await open(who);
    const result = async (launch: string, score?: number) => {
      const said = await recordLaunchResult(t.db, { ...who, launchId: launch, score });
      return said.status === 'recorded' ? said.attempt.events : said.status;
    };
    expect(await result(launchId)).toEqual([event('course_completed', who, attempt.id)]);
    expect(await result(launchId, 0.8)).toBeUndefined();
    expect(await result((await open(who)).launchId)).toBeUndefined();
  });

  it('is completed once by a SCORM package', async () => {
    const who = await seedEnrolment(t.db, org, UNSET);
    await seedScormPackage(t.db, org, who.courseId);
    await setPublished(t.db, unnamed(org), who.courseId, true);
    const { tokenHash, attemptId } = await launchScorm(t.db, who);
    const commit = async (hash: string, from: number, completed: boolean) => {
      const result = await commitCounting(t.db, hash, { from }, { completed });
      return result.status === 'stored' ? result.attempt.events : result.status;
    };
    expect(await commit(tokenHash, 0, false)).toBeUndefined();
    expect(await commit(tokenHash, 1, true)).toEqual([event('course_completed', who, attemptId)]);
    expect(await commit(tokenHash, 1, true)).toBeUndefined();
    expect(await commit(tokenHash, 2, true)).toBeUndefined();
    const again = await launchScorm(t.db, who);
    expect(await commit(again.tokenHash, 0, true)).toBeUndefined();
  });

  it('is completed once by a cmi5 package, and only a saved request says so', async () => {
    const who = await seedEnrolment(t.db, org, UNSET);
    await seedCmi5Package(t.db, org, who.courseId);
    await setPublished(t.db, unnamed(org), who.courseId, true);
    const { grantId, attemptId } = await launchCmi5(t.db, who);
    const said: LearningEvent[][] = [];
    const send = (grant: string, statements: { id: string; statement: object; storedAt: Date }[]) =>
      changeCmi5Session(
        t.db,
        grant,
        async () => ({
          answer: 'done',
          changes: {
            statements,
            result: { completed: true, progress: null, totalTimeSeconds: 0 },
          },
        }),
        (events) => said.push([...events]),
      );
    const one = { id: crypto.randomUUID(), statement: {}, storedAt: new Date() };
    await expect(send(grantId, [one, one])).rejects.toThrow();
    expect(said).toEqual([]);
    expect(await send(grantId, [one])).toBe('done');
    expect(said).toEqual([[event('course_completed', who, attemptId)]]);
    await send(grantId, []);
    await send((await launchCmi5(t.db, who)).grantId, []);
    expect(said.flat()).toHaveLength(1);
  });

  it('is completed once by the scores of a tool', async () => {
    const learner = await seedLtiLearner(t.db, org);
    const { lineItemId, subject, attemptId } = await startedLaunch(t.db, learner);
    const said: LearningEvent[] = [];
    const score = (completed: boolean, second: number) =>
      recordLtiScore(
        t.db,
        { toolId: learner.toolId, organisationId: org },
        {
          lineItemId,
          subject,
          scoreGiven: 1,
          scoreMaximum: 1,
          comment: null,
          timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString(),
          activityProgress: 'Completed',
          gradingProgress: 'FullyGraded',
          completed,
        },
        (events) => said.push(...events),
      );
    await score(false, 1);
    expect(said).toEqual([]);
    await score(true, 2);
    const who = { ...learner, id: learner.enrolmentId };
    expect(said).toEqual([event('course_completed', who, attemptId)]);
    expect(await score(true, 2)).toBe('stale');
    expect(await score(true, 3)).toBe('recorded');
    expect(said).toHaveLength(1);
  });
});

describe('a course made of modules', () => {
  const links = (count: number): Promise<InModules> =>
    seedInModules(t.db, org, Array<object>(count).fill({ completionRule: 'on_confirm' }));

  it('starts and completes each lesson once, and the course with the last one', async () => {
    const who = await links(2);
    const [one, two] = who.items;
    const first = await open(who, one);
    expect(first.events).toEqual([event('attempt_started', who, first.attempt.id, one)]);
    expect((await open(who, one)).events).toBeUndefined();
    expect(await confirm(who, first.attempt.id)).toEqual([
      event('lesson_completed', who, first.attempt.id, one),
    ]);
    expect(await confirm(who, first.attempt.id)).toBeUndefined();

    const last = await open(who, two);
    expect(await confirm(who, last.attempt.id)).toEqual([
      event('lesson_completed', who, last.attempt.id, two),
      event('course_completed', who, await courseAttempt(who)),
    ]);
    expect(await confirm(who, last.attempt.id)).toBeUndefined();
    expect((await open(who, two)).events).toBeUndefined();
  });

  it('says all three when opening its only lesson is enough', async () => {
    const who = await seedInModules(t.db, org, [{ completionRule: 'on_open' }]);
    const [item] = who.items;
    const { events, attempt } = await open(who, item);
    expect(events).toEqual([
      event('attempt_started', who, attempt.id, item),
      event('lesson_completed', who, attempt.id, item),
      event('course_completed', who, await courseAttempt(who)),
    ]);
    expect((await open(who, item)).events).toBeUndefined();
  });

  it('completes a video lesson once, whatever is reported later', async () => {
    const who = await seedInModules(t.db, org, [{ ...VIDEO_ITEM, durationSeconds: 60 }]);
    const [item] = who.items;
    const { attempt, launchId } = await open(who, item);
    const report = async () => {
      await ageAttempt(t.db, attempt.id, 90);
      const at = { ...who, attemptId: attempt.id, launchId };
      const result = await reportProgress(t.db, { ...at, watchedSeconds: 60, positionSeconds: 1 });
      return result.status === 'ok' ? result.attempt.events?.map(({ type }) => type) : result;
    };
    expect(await report()).toEqual(['lesson_completed', 'course_completed']);
    expect(await report()).toBeUndefined();
  });

  it('counts whom a new list of lessons finishes, once', async () => {
    const who = await links(2);
    await confirm(who, (await open(who, who.items[0])).attempt.id);
    const course = await stored.course(t.db, who.courseId);
    const { modules } = await readModules(t.db, course);
    const save = (revision: number, title: string) =>
      saveCourseModules(t.db, unnamed(org), {
        courseId: who.courseId,
        revision,
        modules: modules.map(({ id, items: [{ id: itemId }] }) => ({
          id,
          title,
          items: [{ id: itemId, title: 'The one left' }],
        })),
      });
    const saved = await save(course.modulesRevision, 'Shorter');
    expect(saved).toMatchObject({ status: 'saved', finished: 1 });
    const again = await save(course.modulesRevision + 1, 'Another name');
    expect(again.status).toBe('saved');
    expect(again).not.toHaveProperty('finished');
  });

  it('counts whom publishing finishes, once', async () => {
    const who = await links(2);
    await confirm(who, (await open(who, who.items[0])).attempt.id);
    await hideItem(t.db, who.items[1]);
    const publish = () => publishModules(t.db, unnamed(org), who.courseId);
    expect(await publish()).toMatchObject({ status: 'updated', finished: 1 });
    expect(await publish()).not.toHaveProperty('finished');
  });
});
