import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Gradebook, LessonHistory, MyCourseGrades } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  commitCounting,
  launchScorm,
  seedInModules,
  seedScormPackage,
  type InModules,
} from '@open-lms/db/testing';
import {
  openWorld,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

const LESSON = { kind: 'scorm', contentUrl: null, completionRule: 'content_reports' } as const;
const REASON = 'Sat in on the class';
const LEFT_OUT = 'Marked complete';
const ONLY_MARKED = { status: 'marked' };

let w: World;
let tree: Tree;
let admin: Caller;
let learner: Caller;
let course: InModules;

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  learner = await w.signedIn(tree.org);
  course = await seedInModules(w.db, tree.org, [
    { ...LESSON, title: 'Quiz' },
    { ...LESSON, title: 'Exam' },
  ]);
  for (const itemId of course.items) {
    await seedScormPackage(w.db, tree.org, course.courseId, { target: { itemId } });
  }
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: tree.org, userId: learner.id, courseId: course.courseId });
  const weights = course.items.map((itemId) => ({ itemId, weight: 1 }));
  await w
    .as(admin)
    .put(`/courses/${course.courseId}/grade-settings`)
    .send({ was: { enabled: false }, settings: { enabled: true, weights } })
    .expect(200);
});
afterAll(() => w.close());

const bookPath = () => `/progress/courses/${course.courseId}/gradebook`;
const markPath = (item: number) =>
  `/courses/${course.courseId}/enrolments/${learner.id}/lessons/${course.items[item]}/completion`;
const mark = (item: number) => w.as(admin).put(markPath(item)).send({ reason: REASON }).expect(200);

async function undo(item: number) {
  const path = `/progress/courses/${course.courseId}/learners/${learner.id}/lessons`;
  const { body } = await w.as(admin).get(path).expect(200);
  const markId = LessonHistory.parse(body).items[item].mark?.id;
  await w.as(admin).delete(markPath(item)).send({ markId }).expect(200);
}

async function score(item: number, scoreScaled: number) {
  const by = { ...course, userId: learner.id };
  const { tokenHash } = await launchScorm(w.db, by, { itemId: course.items[item] });
  await commitCounting(w.db, tokenHash, {}, { success: 'passed', scoreRaw: null, scoreScaled });
}

async function inBook() {
  const { body } = await w.as(admin).get(bookPath()).expect(200);
  const row = Gradebook.parse(body).items.find(({ userId }) => userId === learner.id);
  return { grade: row?.grade, markedComplete: row?.markedComplete };
}
const mine = async () => {
  const path = `/me/courses/${course.courseId}/grades`;
  const { body } = await w.as(learner).get(path).expect(200);
  return { body: JSON.stringify(body), grades: MyCourseGrades.parse(body) };
};
/** The cells of the learner after the name. */
async function inFile() {
  const { text } = await w.as(admin).get(`${bookPath()}/export`).expect(200);
  const line = text.split('\r\n').find((one) => one.includes(LEFT_OUT) || one.includes('so far'));
  return line?.split('","').slice(1).join('|').replace('"', '');
}

describe('the grade of someone with lessons marked by hand', () => {
  it('has an end of its own when every lesson was marked and none has a score', async () => {
    await mark(0);
    expect(await inBook()).toMatchObject({
      grade: { status: 'pending', missing: [course.items[1]], soFar: null },
      markedComplete: [course.items[0]],
    });
    await mark(1);
    expect(await inBook()).toEqual({ grade: ONLY_MARKED, markedComplete: course.items });
    expect(await inFile()).toBe(`${LEFT_OUT}|${LEFT_OUT}|No grade, marked complete`);
  });

  it('tells the learner which lessons, and neither who marked them nor why', async () => {
    const { body, grades } = await mine();
    expect(grades).toMatchObject({ grade: ONLY_MARKED, markedComplete: course.items });
    expect(body).not.toContain(REASON);
    expect(body).not.toContain(admin.id);
  });

  it('counts a score that comes later, and waits again for a lesson after an undo', async () => {
    await score(0, 0.8);
    const counted = { grade: { status: 'graded', score: 0.8 }, markedComplete: [course.items[1]] };
    expect(await inBook()).toEqual(counted);
    expect((await mine()).grades).toMatchObject(counted);
    expect(await inFile()).toBe(`80%, passed|${LEFT_OUT}|80%`);
    await undo(1);
    expect(await inBook()).toEqual({
      grade: { status: 'pending', missing: [course.items[1]], soFar: 0.8 },
      markedComplete: [],
    });
    await undo(0);
    expect((await inBook()).grade).toMatchObject({ soFar: 0.8 });
  });

  it('counts a marked lesson again once a trainer corrected its score', async () => {
    const by = { ...course, userId: learner.id };
    await launchScorm(w.db, by, { itemId: course.items[1] });
    await mark(1);
    expect(await inBook()).toMatchObject({ markedComplete: [course.items[1]] });
    await w
      .as(admin)
      .post(`${bookPath()}/${learner.id}/lessons/${course.items[1]}/corrections`)
      .send({ score: 60, reason: REASON, seen: 0 })
      .expect(200);
    const counted = { grade: { status: 'graded', score: 0.7 }, markedComplete: [] };
    expect(await inBook()).toEqual(counted);
    expect((await mine()).grades).toMatchObject(counted);
  });
});
