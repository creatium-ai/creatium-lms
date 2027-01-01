import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Gradebook, MyCourseGrades } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  commitCounting,
  finishedAt,
  launchScorm,
  seedInModules,
  seedScormPackage,
  type InModules,
} from '@open-lms/db/testing';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

const LESSON = { kind: 'scorm', contentUrl: null, completionRule: 'content_reports' } as const;
const [PRACTICE, EXAM] = [
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
];
const CATEGORIES = [
  { id: PRACTICE, name: 'Practice', weight: 1 },
  { id: EXAM, name: 'Final test', weight: 3 },
];
const LEVELS = [
  { name: '=Developing', from: 0 },
  { name: 'Proficient', from: 85 },
];

let w: World;
let tree: Tree;
let admin: Caller;
let learner: Caller;
let course: InModules;
let enrolmentId: string;

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
});
afterAll(() => w.close());

beforeEach(async () => {
  learner = await w.signedIn(tree.org);
  await place(w.db, tree.org, tree.leeds, learner.id);
  course = await seedInModules(w.db, tree.org, [
    { ...LESSON, title: 'First' },
    { ...LESSON, title: 'Second' },
    { ...LESSON, title: 'Exam' },
  ]);
  for (const itemId of course.items) {
    await seedScormPackage(w.db, tree.org, course.courseId, { target: { itemId } });
  }
  const { courseId } = course;
  const [enrolment] = await w.db
    .insert(schema.enrolments)
    .values({ organisationId: tree.org, userId: learner.id, courseId })
    .returning();
  enrolmentId = enrolment.id;
});

async function score(item: number, scoreScaled: number | null, completed = true) {
  const who = { ...course, userId: learner.id };
  const { tokenHash } = await launchScorm(w.db, who, { itemId: course.items[item] });
  await commitCounting(w.db, tokenHash, {}, { completed, settled: true, scoreScaled });
}

const rules = (extras: object) => ({
  enabled: true,
  weights: course.items.map((itemId, index) => ({
    itemId,
    weight: 1,
    ...('categories' in extras && { categoryId: index < 2 ? PRACTICE : EXAM }),
  })),
  ...extras,
});
const change = (settings: object, was: object = { enabled: false }) =>
  w.as(admin).put(`/courses/${course.courseId}/grade-settings`).send({ settings, was });
const mark = (item: number) =>
  w
    .as(admin)
    .put(
      `/courses/${course.courseId}/enrolments/${learner.id}/lessons/${course.items[item]}/completion`,
    )
    .send({ reason: 'Sat in on the class' })
    .expect(200);
const isFinished = async () => (await finishedAt(w.db, enrolmentId)) !== null;
async function mine() {
  const res = await w.as(learner).get(`/me/courses/${course.courseId}/grades`).expect(200);
  return MyCourseGrades.parse(res.body);
}

describe('a pass grade', () => {
  it('completes the course for the grade people are shown, and not before', async () => {
    await change(rules({ passPercent: 70 })).expect(200);
    await score(0, 1);
    await score(1, 0.5);
    await score(2, 0.5);
    expect(await isFinished()).toBe(false);
    expect(await mine()).toMatchObject({ passPercent: 70, completed: false });
    await score(2, 0.6);
    expect(await isFinished()).toBe(true);
    expect(await mine()).toMatchObject({ grade: { score: 0.7 }, completed: true });
  });

  it('goes by weights and categories, and by no optional lesson', async () => {
    await change(rules({ passPercent: 80, categories: CATEGORIES })).expect(200);
    await w.db
      .update(schema.courseItems)
      .set({ optional: true })
      .where(eq(schema.courseItems.id, course.items[1]));
    await score(0, 0.5);
    await score(1, 0);
    // A quarter of 50% and three quarters of 90%.
    await score(2, 0.9);
    expect(await isFinished()).toBe(true);
  });

  it('is waited for while a lesson has no score', async () => {
    await change(rules({ passPercent: 10 })).expect(200);
    await score(0, 1);
    await score(1, 1);
    await score(2, null);
    expect(await isFinished()).toBe(false);
    expect(await mine()).toMatchObject({ grade: { missing: [course.items[2]] } });
  });

  it('still holds who failed when the other lessons are marked by hand', async () => {
    await change(rules({ passPercent: 70 })).expect(200);
    await score(0, 0.5);
    await mark(1);
    await mark(2);
    expect(await isFinished()).toBe(false);
    expect(await mine()).toMatchObject({
      grade: { status: 'graded', score: 0.5 },
      completed: false,
    });
    await score(0, 0.8);
    expect(await isFinished()).toBe(true);
  });

  it('is not asked of somebody whose every lesson was marked by hand', async () => {
    await change(rules({ passPercent: 70 })).expect(200);
    for (const item of [0, 1, 2]) {
      await mark(item);
    }
    expect(await isFinished()).toBe(true);
    expect(await mine()).toMatchObject({ grade: { status: 'marked' }, completed: true });
  });

  it('finishes people when it goes, and is refused outside 1 to 100', async () => {
    const strict = rules({ passPercent: 90 });
    await change(strict).expect(200);
    for (const item of [0, 1, 2]) {
      await score(item, 0.5);
    }
    await change(rules({ passPercent: 0 }), strict).expect(400);
    expect(await isFinished()).toBe(false);
    await change(rules({}), strict).expect(200);
    expect(await isFinished()).toBe(true);
  });
});

describe('categories and levels', () => {
  it('are in the gradebook, its file and what the learner sees', async () => {
    await change(rules({ categories: CATEGORIES, levels: LEVELS })).expect(200);
    await score(0, 1);
    expect(await mine()).toMatchObject({
      categories: CATEGORIES,
      levels: LEVELS,
      grade: { soFar: 1, categories: [{ score: 1, final: false }, { score: null }] },
    });
    await score(1, 0.6);
    await score(2, 0.5);

    const path = `/progress/courses/${course.courseId}/gradebook`;
    const book = Gradebook.parse((await w.as(admin).get(path).expect(200)).body);
    expect(book).toMatchObject({ categories: CATEGORIES, levels: LEVELS });
    const row = book.items.find((one) => one.enrolmentId === enrolmentId);
    expect(row?.grade).toMatchObject({
      status: 'graded',
      score: 0.575,
      categories: [{ score: 0.8 }, { score: 0.5 }],
    });

    const file = await w.as(admin).get(`${path}/export`).expect(200);
    const [header, ...lines] = file.text.trimEnd().split('\r\n');
    expect(header).toContain('"Exam","Practice","Final test","Course grade","Level"');
    expect(lines.some((line) => line.endsWith(`"80%","50%","57%","'=Developing"`))).toBe(true);
  });

  it('are refused where a lesson names a category that is not there', async () => {
    const [practice] = CATEGORIES;
    await change(rules({ categories: [practice] })).expect(400);
  });
});
