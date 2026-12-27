import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveItems, seedInModules, type InModules } from '../../__tests__/course-item-seeds.js';
import { seedEnrolment, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { applyAllPaths, seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { seedItem } from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { findMyPath } from '../../learning-paths/mine.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { findActiveCourse, pickActiveCourse } from '../active-course.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { launchItem } from '../items/launch.js';
import { findMyOutline } from '../items/outline.js';
import { listCourseLearners, listMyCourses } from '../lists.js';
import { findMyCourse } from '../my-course.js';
import { readMySummary } from '../my-summary.js';
import { listPersonCourses } from '../person-courses.js';
import { confirmCompletion } from '../progress.js';

const REASON = 'Attended the class on site';
const TRAINER = 'Robin Vale';
const DAY = '2026-12-01';

let t: OpenTestDb;
let org: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, org, { displayName: TRAINER });
  actor = { id, organisationId: org, requestId: null };
});

const mark = (who: SeededEnrolment, by = actor) =>
  markComplete(t.db, by, { ...who, day: DAY, reason: REASON });

async function finish(who: InModules, itemId: string): Promise<void> {
  const launched = await launchItem(t.db, { ...who, itemId });
  const attemptId = 'attempt' in launched ? launched.attempt.id : '';
  await confirmCompletion(t.db, { ...who, attemptId });
}

const summaryOf = ({ organisationId, userId }: SeededEnrolment) =>
  readMySummary(t.db, {
    organisationId,
    userId,
    asOf: new Date(),
    months: 6,
    recent: 4,
    dueSoonDays: 14,
  });

/** What every read of the learner says about the one course they have. */
async function seenBy(who: InModules) {
  const mine = await findMyCourse(t.db, who);
  const outline = await findMyOutline(t.db, who);
  const list = await listMyCourses(t.db, { ...who, limit: 10 });
  const { reopened, lastUnfinishedCourseId, recent, courses } = await summaryOf(who);
  const flags = [
    mine.status === 'found' && mine.course,
    outline.status === 'found' && outline.outline.course,
    list.items[0],
  ].map((course) => (course ? [course.state, course.completedByHand ?? false] : []));
  return {
    flags,
    completed: courses.completed,
    reopened,
    toGoOnWith: lastUnfinishedCourseId ?? null,
    added: recent[0]?.added ?? 0,
    active: await findActiveCourse(t.db, who),
  };
}

const FINISHED = { completed: 1, reopened: 0, toGoOnWith: null, added: 0, active: null };
const three = (flag: [string, boolean]) => [flag, flag, flag];

async function begun(): Promise<InModules> {
  const who = await seedInModules(t.db, org, [{}, {}]);
  await finish(who, who.items[0]);
  await pickActiveCourse(t.db, who);
  return who;
}

const oneMoreLesson = (who: InModules) =>
  saveItems(t.db, who, (tx) => seedItem(tx, who.module, who.items.length));

describe('a course marked as completed, for its learner', () => {
  it('is finished, and the lessons left are not new ones', async () => {
    const who = await begun();
    expect(await seenBy(who)).toMatchObject({ completed: 0, active: who.courseId });
    await mark(who);
    expect(await seenBy(who)).toEqual({ ...FINISHED, flags: three(['completed', true]) });
  });

  it('stays finished when a lesson is added', async () => {
    const who = await begun();
    await mark(who);
    await oneMoreLesson(who);
    expect(await seenBy(who)).toEqual({ ...FINISHED, flags: three(['completed', true]) });
  });

  it('is like any other once they did every lesson: one added later is new', async () => {
    const who = await begun();
    await mark(who);
    await finish(who, who.items[1]);
    expect(await seenBy(who)).toEqual({ ...FINISHED, flags: three(['completed', false]) });
    await oneMoreLesson(who);
    expect(await seenBy(who)).toMatchObject({
      flags: three(['completed', false]),
      reopened: 1,
      added: 1,
      toGoOnWith: who.courseId,
      active: who.courseId,
    });
  });

  it('is open again as far as their lessons say when the mark is taken back', async () => {
    const who = await begun();
    await mark(who);
    await takeBackMark(t.db, actor, who);
    expect(await seenBy(who)).toMatchObject({
      flags: three(['in_progress', false]),
      completed: 0,
      toGoOnWith: who.courseId,
      active: who.courseId,
    });
  });

  it('has the day of the mark while the mark stands, also once they did every lesson', async () => {
    const who = await begun();
    const pathId = await seedPath(t.db, org, [who.courseId]);
    await seedAssignment(t.db, org, pathId, { kind: 'person', userId: who.userId });
    await applyAllPaths(t.db, org);
    const days = async () => {
      const mine = await findMyCourse(t.db, who);
      const outline = await findMyOutline(t.db, who);
      const onPath = await findMyPath(t.db, who, pathId);
      return [
        mine.status === 'found' && mine.course.completedDay,
        outline.status === 'found' && outline.outline.course.completedDay,
        onPath?.courses[0].completedDay ?? undefined,
      ];
    };
    expect(await days()).toEqual([undefined, undefined, undefined]);
    await mark(who);
    expect(await days()).toEqual([DAY, DAY, DAY]);
    await finish(who, who.items[1]);
    expect(await days()).toEqual([DAY, DAY, DAY]);
  });

  it('is not among the courses they were last in, unless they opened it', async () => {
    const unopened = await seedInModules(t.db, org, [{}]);
    await mark(unopened);
    expect(await summaryOf(unopened)).toMatchObject({ courses: { completed: 1 }, recent: [] });
    const opened = await begun();
    await mark(opened);
    expect((await summaryOf(opened)).recent).toMatchObject([{ courseId: opened.courseId }]);
  });

  it('never tells them who marked it or why', async () => {
    const who = await begun();
    await mark(who);
    const answers = JSON.stringify([
      await findMyCourse(t.db, who),
      await findMyOutline(t.db, who),
      await listMyCourses(t.db, { ...who, limit: 10 }),
      await summaryOf(who),
    ]);
    expect(answers).not.toContain(REASON);
    expect(answers).not.toContain(TRAINER);
    expect(answers).not.toContain(actor.id);
  });
});

describe('a course marked as completed, in the reports', () => {
  const inReports = async (who: SeededEnrolment) => {
    const scope = wholeOrganisation(org);
    const learners = await listCourseLearners(t.db, { scope, courseId: who.courseId, limit: 10 });
    const theirs = await listPersonCourses(t.db, { scope, userId: who.userId, limit: 10 });
    return [learners?.items[0], theirs?.items[0]];
  };

  it('says who marked it and why', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    for (const item of await inReports(who)) {
      expect(item).toMatchObject({
        completedAt: new Date('2026-12-01T10:00:00.000Z'),
        completionMark: { byName: TRAINER, reason: REASON, day: DAY },
        attempt: null,
      });
    }
  });

  it('gives no name for somebody without one, and never their address', async () => {
    const who = await seedEnrolment(t.db, org);
    const nameless = await seedPerson(t.db, org, { displayName: null });
    await mark(who, { ...actor, id: nameless });
    for (const item of await inReports(who)) {
      expect(item?.completionMark).toEqual({ byName: null, reason: REASON, day: DAY });
    }
  });

  it('says nothing of a mark when there is none', async () => {
    const who = await seedInModules(t.db, org, [{}]);
    await finish(who, who.items[0]);
    for (const item of await inReports(who)) {
      expect(item?.completedAt).toBeInstanceOf(Date);
      expect(item).not.toHaveProperty('completionMark');
    }
  });
});
