import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  finishedAt,
  saveItems,
  seedInModules,
  setHidden,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { stored } from '../../__tests__/course-seeds.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
  roundOf,
} from '../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { lessonMarks } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { launchItem } from '../items/launch.js';
import { markLesson, unmarkLesson } from '../items/lesson-mark.js';
import { lessonHistory } from '../lesson-history.js';
import { lessonReport } from '../lesson-report.js';
import { findMyCourse } from '../my-course.js';
import { listPersonCourses } from '../person-courses.js';
import { confirmCompletion } from '../progress.js';

const REASON = 'Attended the class on site';
const DONE = { status: 'marked', lessonCompleted: true, changed: true };

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let who: InModules;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
  who = await seedInModules(t.db, org, [{}, {}]);
});

const scope = () => wholeOrganisation(org);
const ofLesson = (itemId: string) => ({ courseId: who.courseId, userId: who.userId, itemId });
async function mark(itemId: string, reason = REASON) {
  const result = await markLesson(t.db, actor, { ...ofLesson(itemId), reason });
  expect(result).toMatchObject(DONE);
  return 'mark' in result && result.mark ? result.mark.id : '';
}
const undo = (itemId: string, markId: string) =>
  unmarkLesson(t.db, actor, { ...ofLesson(itemId), markId });
async function finish(itemId: string) {
  const opened = await launchItem(t.db, { ...who, itemId });
  const attemptId = 'attempt' in opened ? opened.attempt.id : opened.status;
  return confirmCompletion(t.db, { ...who, attemptId });
}
const marks = () => t.db.select().from(lessonMarks).where(eq(lessonMarks.enrolmentId, who.id));
const historyOf = async (itemId: string) =>
  (await lessonHistory(t.db, { scope: scope(), ...who }))?.find(({ id }) => id === itemId);
const countsOf = async () => {
  const found = await findMyCourse(t.db, who);
  return 'course' in found ? found.course.itemCounts : found.status;
};

/** Both lessons marked, the certificate given, and the renewal begun. */
async function markedAndRenewed() {
  await giveCertificates(t.db, who);
  const ids = [await mark(who.items[0]), await mark(who.items[1])];
  expect(await awardsOf(t.db, who)).toHaveLength(1);
  await expiresIn(t.db, who, 20);
  expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
  return ids;
}

describe('lessons marked by hand, in a course taken again for the certificate', () => {
  it('are to do again: one lesson does not finish the course', async () => {
    await markedAndRenewed();
    expect(await countsOf()).toEqual({ total: 2, completed: 0 });
    await finish(who.items[0]);
    expect(await countsOf()).toEqual({ total: 2, completed: 1 });
    expect(await roundOf(t.db, who)).toMatchObject([{ progress: 0.5, completedAt: null }, {}]);
    expect(await awardsOf(t.db, who)).toHaveLength(1);
    expect((await renewalsOf(t.db, who))[0].finishedAt).toBeNull();
    await finish(who.items[1]);
    expect(await awardsOf(t.db, who)).toHaveLength(2);
  });

  it('can be marked anew, which finishes the new round once', async () => {
    const [old] = await markedAndRenewed();
    await mark(who.items[0], 'Came to the class again');
    expect(await awardsOf(t.db, who)).toHaveLength(1);
    await mark(who.items[1]);
    expect(await awardsOf(t.db, who)).toHaveLength(2);
    expect((await renewalsOf(t.db, who))[0].finishedAt).toBeInstanceOf(Date);
    const kept = await marks();
    expect(kept).toHaveLength(4);
    expect(kept.find(({ id }) => id === old)).toMatchObject({ reason: REASON, markedBy: actor.id });
  });

  it('count once when a mark is undone and given again in the new round', async () => {
    await markedAndRenewed();
    const id = await mark(who.items[0]);
    await undo(who.items[0], id);
    await mark(who.items[0]);
    expect(await countsOf()).toEqual({ total: 2, completed: 1 });
    expect(await roundOf(t.db, who)).toMatchObject([{ progress: 0.5 }]);
    await mark(who.items[1]);
    expect(await awardsOf(t.db, who)).toHaveLength(2);
    expect(await marks()).toHaveLength(4);
  });

  it('keep what was done before when the only mark of the new round is undone', async () => {
    const [old] = await markedAndRenewed();
    const before = await stored.attemptsOf(t.db, who.id);
    const id = await mark(who.items[0]);
    expect(await undo(who.items[0], old)).toEqual({ status: 'mark_changed' });
    expect(await undo(who.items[0], id)).toMatchObject({ changed: true, lessonCompleted: false });
    expect(await stored.attemptsOf(t.db, who.id)).toEqual(before);
    expect(await undo(who.items[0], old)).toMatchObject({ changed: false });
    expect(await marks()).toHaveLength(2);
  });

  it('stand for the staff as from before, until the lesson is done again', async () => {
    await markedAndRenewed();
    const [first, second] = who.items;
    expect(await historyOf(first)).toMatchObject({ earlier: true, mark: { reason: REASON } });
    const report = await lessonReport(t.db, { scope: scope(), courseId: who.courseId });
    expect(report?.map(({ finished }) => finished)).toEqual([1, 1]);
    await launchItem(t.db, { ...who, itemId: first });
    expect(await historyOf(first)).toMatchObject({ earlier: true });
    await finish(first);
    expect(await historyOf(first)).not.toHaveProperty('earlier');
    await mark(second, 'Came to the class again');
    const again = await historyOf(second);
    expect(again).toMatchObject({ mark: { reason: 'Came to the class again' } });
    expect(again).not.toHaveProperty('earlier');
  });

  it('do not take the visits of the first round away from it', async () => {
    await giveCertificates(t.db, who);
    await finish(who.items[0]);
    await mark(who.items[1]);
    await expiresIn(t.db, who, 20);
    await renew(t.db, who);
    const attemptOf = async () => {
      const list = await listPersonCourses(t.db, { scope: scope(), userId: who.userId, limit: 5 });
      return list?.items[0].attempt;
    };
    expect(await attemptOf()).not.toHaveProperty('unopened');
    expect(await historyOf(who.items[0])).toMatchObject({ earlier: true, mark: null });
    await mark(who.items[0]);
    expect(await attemptOf()).toMatchObject({ unopened: true });
  });
});

describe('a course marked as completed by hand, while its certificate is renewed', () => {
  const day = '2026-06-01';
  const byHand = () => markComplete(t.db, actor, { ...ofLesson(''), day, reason: REASON });
  const standing = async () =>
    (await awardsOf(t.db, who)).filter(({ withdrawnAt }) => withdrawnAt === null);

  it('counts once when the mark is undone and given again', async () => {
    await giveCertificates(t.db, who);
    expect(await byHand()).toMatchObject({ status: 'marked' });
    await expiresIn(t.db, who, 20);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    await takeBackMark(t.db, actor, ofLesson(''));
    expect(await finishedAt(t.db, who.id)).toBeNull();
    expect((await renewalsOf(t.db, who))[0].finishedAt).toBeInstanceOf(Date);
    await byHand();
    expect(await standing()).toHaveLength(1);
    await finish(who.items[0]);
    await finish(who.items[1]);
    expect(await standing()).toHaveLength(1);
  });

  it('goes on being renewed when they had completed it themselves as well', async () => {
    await giveCertificates(t.db, who);
    await byHand();
    await finish(who.items[0]);
    await finish(who.items[1]);
    await expiresIn(t.db, who, 20);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    await takeBackMark(t.db, actor, ofLesson(''));
    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
    expect((await renewalsOf(t.db, who))[0].finishedAt).toBeNull();
  });
});

describe('a mark on a hidden lesson', () => {
  const hide = (itemId: string, hidden = true) =>
    saveItems(t.db, who, (tx) => setHidden(tx, itemId, hidden));

  it('counts for nothing until learners see the lesson, and can be undone meanwhile', async () => {
    const [first, second] = who.items;
    await hide(first);
    const id = await mark(first);
    expect(await countsOf()).toEqual({ total: 1, completed: 0 });
    expect(await roundOf(t.db, who)).toMatchObject([{ progress: 0, completedAt: null }]);
    await hide(first, false);
    expect(await countsOf()).toEqual({ total: 2, completed: 1 });
    expect(await roundOf(t.db, who)).toMatchObject([{ progress: 0.5 }]);
    await hide(first);
    expect(await undo(first, id)).toMatchObject({ changed: true });
    await mark(second);
    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
  });
});
