import { seedInModules } from '../../../__tests__/course-item-seeds.js';
import { questionsItem } from '../../../__tests__/module-seeds.js';
import { RIGHT_OPTION, WRONG_OPTION, seedQuestion } from '../../../__tests__/question-seeds.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import { type QuestionSet } from '../../../schema.js';
import { launchItem } from '../../items/launch.js';
import { answerQuestion, beginTry, myQuestions, type Judge } from '../index.js';

/** What was chosen, and whether that is right. The real judge is the API's. */
const judgeOf =
  (isRight: boolean): Judge =>
  () =>
    isRight
      ? { optionIds: [RIGHT_OPTION], words: ['The site lead'], right: true }
      : { optionIds: [WRONG_OPTION], words: ['The press'], right: false };

/** Someone who has opened a lesson of two questions, and what they can do in it. */
export async function seedQuestionLesson(
  db: TestDb,
  org: string,
  settings: Partial<QuestionSet> = {},
) {
  const first = await seedQuestion(db, org);
  const second = await seedQuestion(db, org, { text: 'And then?' });
  const set = { questionIds: [second, first], ...settings };
  const who = await seedInModules(db, org, [questionsItem(set)]);
  const { userId, courseId, items } = who;
  const opened = await launchItem(db, { organisationId: org, userId, courseId, itemId: items[0] });
  if (opened.status !== 'launched') {
    throw new Error(opened.status);
  }
  const attemptId = opened.attempt.id;
  const mine = { organisationId: org, userId, attemptId };
  const begin = (owner: Partial<typeof mine> = {}) => beginTry(db, { ...mine, ...owner });
  /** Begins, and answers with the try that runs. */
  const begun = async () => {
    const result = await begin();
    if (result.status !== 'begun') {
      throw new Error(result.status);
    }
    return result.tries[0];
  };
  const answer = (tryId: string, place: number, isRight = true, owner: Partial<typeof mine> = {}) =>
    answerQuestion(db, { ...mine, ...owner, tryId, place, judge: judgeOf(isRight) });
  /** A whole try, with these answers. */
  const finish = async (...answers: boolean[]) => {
    const { id } = await begun();
    let last;
    for (const [at, isRight] of answers.entries()) {
      last = await answer(id, at + 1, isRight);
    }
    return last;
  };
  const read = (owner: Partial<typeof mine> = {}) => myQuestions(db, { ...mine, ...owner });
  return { ...who, first, second, attemptId, mine, begin, begun, answer, finish, read };
}
