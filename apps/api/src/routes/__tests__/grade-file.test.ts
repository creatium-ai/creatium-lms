import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorBody,
  GradeFileCheckResponse,
  GradeFileResponse,
  IMPORT_CHANGED_SINCE,
  LessonGrade,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  commitCounting,
  finishedAt,
  hideItem,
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
const WHY = 'Taken on paper';

let w: World;
let tree: Tree;
let admin: Caller;
/** Holds manager over Sales only, where Bo is. */
let manager: Caller;
let bo: Caller;
let course: InModules;
let enrolled: string;

/** Bo did "Quiz" with 40%, and did not start the others. The pass grade is 70%. */
beforeEach(async () => {
  course = await seedInModules(w.db, tree.org, [
    { ...LESSON, title: 'Quiz' },
    { ...LESSON, title: 'Talk' },
    { ...LESSON, title: 'Twice' },
    { ...LESSON, title: 'twice' },
  ]);
  for (const itemId of course.items) {
    await seedScormPackage(w.db, tree.org, course.courseId, { target: { itemId } });
  }
  const own = { organisationId: tree.org, userId: bo.id, courseId: course.courseId };
  [{ id: enrolled }] = await w.db.insert(schema.enrolments).values(own).returning();
  await played(0, 0.4);
});

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  manager = await w.signedIn(tree.org);
  bo = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  await place(w.db, tree.org, tree.sales, bo.id);
});
afterAll(() => w.close());

async function played(item: number, scoreScaled: number, completed = false) {
  const target = { itemId: course.items[item] };
  const { tokenHash } = await launchScorm(w.db, { ...course, userId: bo.id }, target);
  const result = { completed, success: 'passed', scoreRaw: null, scoreScaled } as const;
  await commitCounting(w.db, tokenHash, {}, result);
}
const emailOf = async (id: string): Promise<string> => {
  const [row] = await w.db.select().from(schema.users).where(eq(schema.users.id, id));
  return row.email;
};
const csv = (...lines: string[]): string => ['email,lesson,score,reason', ...lines].join('\n');
const send = (file: string, query = '/check', by = admin) =>
  w
    .as(by)
    .post(`/progress/courses/${course.courseId}/gradebook/spreadsheet${query}`)
    .set('content-type', 'text/csv')
    .send(file);
const check = async (file: string, by = admin) => {
  const res = await send(file, '/check', by);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return GradeFileCheckResponse.parse(res.body);
};
const save = (file: string, seen = '0'.repeat(128), by = admin) => send(file, `?seen=${seen}`, by);
const problemsOf = (body: unknown) => ErrorBody.parse(body).error.details?.map(({ path }) => path);

describe('checking a file of scores', () => {
  it('says of each line what it would do, or what is wrong with it', async () => {
    const mail = await emailOf(bo.id);
    const answer = await check(
      csv(
        `${mail.toUpperCase()},quiz,85%,${WHY}`,
        `${mail},Quiz,90,${WHY}`,
        `${mail},Talk,90,${WHY}`,
        `${mail},Twice,90,${WHY}`,
        `${mail},Nothing,90,${WHY}`,
        `${mail},Quiz,101,${WHY}`,
        `${mail},Quiz,90,`,
        `${mail},Quiz,90,Paper, and late`,
        `nobody@example.test,Quiz,90,${WHY}`,
        `${await emailOf(admin.id)},Quiz,90,${WHY}`,
      ),
    );
    expect(answer.rows[0]).toMatchObject({
      ...{ line: 2, outcome: 'new', now: 0.4, score: 85, lessonTitle: 'Quiz' },
    });
    expect(answer.rows[1]).toMatchObject({ reason: 'duplicate', otherLine: 2 });
    expect(answer.rows.slice(2).map(({ reason }) => reason)).toEqual([
      ...['not_started', 'ambiguous_lesson', 'unknown_lesson', 'bad_score', 'bad_reason'],
      // The admin does not have this course, so there is no score of their own either.
      ...['extra_cells', 'unknown_person', 'unknown_person'],
    ]);
    expect(answer.counts).toEqual({ new: 1, existing: 0, refused: 9 });
  });

  it('saves nothing, and gives no key when there is nothing to save', async () => {
    const answer = await check(csv(`${await emailOf(bo.id)},Talk,90,${WHY}`));
    expect(answer.seen).toBeUndefined();
    await check(csv(`${await emailOf(bo.id)},Quiz,90,${WHY}`));
    expect(await w.db.select().from(schema.gradeCorrections)).toEqual([]);
  });

  it.each([
    ['file.columns', 'email,lesson,score\na@example.test,Quiz,80'],
    ['file.empty', 'email,lesson,score,reason\n'],
  ])('refuses a whole file with %s', async (path, file) => {
    const res = await send(file);
    expect(res.status).toBe(400);
    expect(problemsOf(res.body)).toEqual([path]);
  });
});

describe('saving a file of scores', () => {
  it('corrects each score once, and a second try finds them there', async () => {
    const file = csv(`${await emailOf(bo.id)},Quiz,85,${WHY}`);
    const { seen } = await check(file);
    const first = await save(file, seen);
    expect(GradeFileResponse.parse(first.body)).toEqual({ corrected: 1, existing: 0, leftOut: 0 });
    const again = await save(file, seen);
    expect(GradeFileResponse.parse(again.body)).toEqual({ corrected: 0, existing: 1, leftOut: 0 });
    const one = `/progress/courses/${course.courseId}/gradebook/${bo.id}/lessons/${course.items[0]}`;
    const { corrections } = LessonGrade.parse((await w.as(admin).get(one)).body);
    expect(corrections).toEqual([expect.objectContaining({ number: 1, score: 85, reason: WHY })]);
  });

  it('saves nothing when a score was corrected after the check, or without one', async () => {
    const file = csv(`${await emailOf(bo.id)},Quiz,85,${WHY}`);
    expect((await save(file)).status).toBe(409);
    const { seen } = await check(file);
    const other = csv(`${await emailOf(bo.id)},Quiz,60,${WHY}`);
    expect((await save(other, (await check(other)).seen)).status).toBe(200);
    const res = await save(file, seen);
    expect(res.status).toBe(409);
    expect(problemsOf(res.body)).toEqual([IMPORT_CHANGED_SINCE]);
    expect((await check(file)).rows[0]).toMatchObject({ outcome: 'new', now: 0.6 });
  });

  it('completes the course of someone who reaches the pass grade this way', async () => {
    const { courses } = schema;
    for (const itemId of course.items.slice(1)) {
      await hideItem(w.db, itemId);
    }
    await w.db
      .update(courses)
      .set({ gradesEnabled: true, gradePassPercent: 70 })
      .where(eq(courses.id, course.courseId));
    await played(0, 0.4, true);
    expect(await finishedAt(w.db, enrolled)).toBeNull();
    const file = csv(`${await emailOf(bo.id)},Quiz,85,${WHY}`);
    await save(file, (await check(file)).seen);
    expect(await finishedAt(w.db, enrolled)).not.toBeNull();
  });
});

describe('who may send a file of scores', () => {
  it('a manager, for the people of their teams only', async () => {
    const cara = await w.signedIn(tree.org);
    const { courseId } = course;
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: tree.org, userId: cara.id, courseId });
    const lines = [`${await emailOf(bo.id)},Quiz,85,${WHY}`, `${await emailOf(cara.id)},Quiz,85,x`];
    const { rows } = await check(csv(...lines), manager);
    expect(rows.map(({ reason, outcome }) => reason ?? outcome)).toEqual(['new', 'unknown_person']);
  });

  it('not for their own score', async () => {
    const boss = await w.signedIn(tree.org, 'admin');
    const { courseId } = course;
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: tree.org, userId: boss.id, courseId });
    const { rows } = await check(csv(`${await emailOf(boss.id)},Quiz,85,${WHY}`), boss);
    expect(rows[0]?.reason).toBe('own');
  });

  it('not an auditor, and not a learner', async () => {
    const auditor = await w.signedIn(tree.org, 'auditor');
    for (const who of [auditor, bo]) {
      expect((await send(csv('a,b,1,c'), '/check', who)).status).toBe(403);
      expect((await save(csv('a,b,1,c'), undefined, who)).status).toBe(403);
    }
  });
});
