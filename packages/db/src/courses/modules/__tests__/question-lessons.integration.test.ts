import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { questionsItem } from '../../../__tests__/module-seeds.js';
import { seedQuestion } from '../../../__tests__/question-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { courseItems, questions, type QuestionSet } from '../../../schema.js';
import { readCourseGrading } from '../../course-grades.js';
import { saveCourseModules } from '../index.js';

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const draft = () => seedCourse(t.db, org, EMPTY);

function save(courseId: string, set: Partial<QuestionSet>, revision = 0, id?: string) {
  const { title, ...content } = questionsItem(set);
  const items = [{ id, title, description: null, content }];
  const modules = [{ title: 'One', items }];
  return saveCourseModules(t.db, unnamed(org), { courseId, revision, modules });
}
const itemsOf = (courseId: string) =>
  t.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));

describe('a lesson of questions', () => {
  it('is kept with its settings, and can bring a score', async () => {
    const courseId = await draft();
    const set = { questionIds: [await seedQuestion(t.db, org)], passPercent: 60, tries: 3 };
    expect(await save(courseId, set)).toMatchObject({ status: 'saved' });
    const [item] = await itemsOf(courseId);
    expect(item).toMatchObject({
      kind: 'questions',
      contentUrl: null,
      completionRule: 'on_result',
      questionSet: { ...set, category: null, count: null, showAnswers: true },
    });
    const grading = await readCourseGrading(t.db, { organisationId: org, courseId });
    expect(grading).toMatchObject({ hasScores: false, lessons: [{ id: item.id }] });
  });

  it('asks only questions of its company, and a category that has some', async () => {
    const elsewhere = await seedQuestion(t.db, await seedOrganisation(t.db), {
      category: 'Theirs',
    });
    const courseId = await draft();
    const refused = { status: 'no_such_question' };
    expect(await save(courseId, { questionIds: [elsewhere] })).toEqual(refused);
    expect(await save(courseId, { category: 'Theirs', count: 2 })).toEqual(refused);
    expect(await itemsOf(courseId)).toEqual([]);
    await seedQuestion(t.db, org, { category: 'Ours' });
    expect(await save(courseId, { category: 'ours', count: 2 })).toMatchObject({ status: 'saved' });
  });

  it('can still be changed when its category has no more questions', async () => {
    const id = await seedQuestion(t.db, org, { category: 'Gone soon' });
    const courseId = await draft();
    const set = { category: 'Gone soon', count: 1 };
    await save(courseId, set);
    const [item] = await itemsOf(courseId);
    await t.db.update(questions).set({ archivedAt: new Date() }).where(eq(questions.id, id));
    const changed = await save(courseId, { ...set, tries: 2 }, 1, item.id);
    expect(changed).toMatchObject({ status: 'saved' });
    expect(await itemsOf(courseId)).toMatchObject([{ id: item.id, questionSet: { tries: 2 } }]);
  });
});
