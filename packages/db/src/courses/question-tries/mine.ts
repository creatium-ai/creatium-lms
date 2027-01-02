import { isDeepStrictEqual } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import {
  type AskedQuestionJson,
  type GivenAnswerJson,
  questionTries,
  type QuestionSet,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess } from '../access.js';
import { type AttemptState } from '../attempt-state.js';
import { saveContentResult } from '../content-result.js';
import { holdAttempt } from '../items/total.js';
import { type AttemptOwner } from '../progress.js';
import { draw } from './draw.js';
import {
  type QuestionsRefusal,
  type QuestionTryRow,
  type Standing,
  standingOf,
  triesOf,
} from './rows.js';

/** How far a learner is with one lesson of questions. The tries come with the newest first. */
export interface MyQuestions {
  set: QuestionSet;
  tries: QuestionTryRow[];
  canBegin: boolean;
}

type Kept = MyQuestions & {
  /** Set when this changed how far the learner is. */
  attempt: AttemptState | null;
};

export type MyQuestionsResult = ({ status: 'found' } & MyQuestions) | { status: QuestionsRefusal };

/**
 * `no_try`: the lesson is passed, or every try is used. `nothing_to_ask`: its category has no
 * question any more.
 */
export type BeginTryResult =
  ({ status: 'begun' } & Kept) | { status: QuestionsRefusal | 'no_try' | 'nothing_to_ask' };

/**
 * `not_next`: another question is next, or this one was answered differently. `not_an_answer`: it
 * names an option that the question does not have, or is for another kind of question.
 */
export type AnswerResult =
  | ({ status: 'answered'; asked: AskedQuestionJson; given: GivenAnswerJson } & Kept)
  | { status: QuestionsRefusal | 'not_next' | 'not_an_answer' };

const isRunning = (row: QuestionTryRow | undefined): row is QuestionTryRow =>
  row?.finishedAt === null;

async function mineOf(
  db: Database,
  owner: AttemptOwner,
  { set, done, past }: Omit<Standing, 'enrolmentId'>,
): Promise<MyQuestions> {
  const tries = await triesOf(db, owner);
  const isLeft = set.tries === null || tries.length < set.tries;
  return { set, tries, canBegin: !done && !past && isLeft && !isRunning(tries.at(0)) };
}

/** What the caller did in one lesson of questions, while the course is open to them. */
export async function myQuestions(db: Database, owner: AttemptOwner): Promise<MyQuestionsResult> {
  const found = await standingOf(db, owner);
  return typeof found === 'string'
    ? { status: found }
    : { status: 'found', ...(await mineOf(db, owner, found)) };
}

/**
 * The attempt and then the enrolment are held, so a second press and the end of someone's access
 * each come wholly before this or after it.
 */
const asLearner = <Result>(
  db: Database,
  owner: AttemptOwner,
  work: (tx: Transaction, standing: Standing) => Promise<Result>,
): Promise<Result | { status: QuestionsRefusal }> =>
  db.transaction(async (tx) => {
    const early = await standingOf(tx, owner);
    if (typeof early === 'string') {
      return { status: early };
    }
    await holdAttempt(tx, sql`${owner.attemptId}::uuid`);
    await holdAccess(tx, sql`${early.enrolmentId}::uuid`);
    const standing = await standingOf(tx, owner);
    return typeof standing === 'string' ? { status: standing } : work(tx, standing);
  });

const noteResult = async (tx: Transaction, attemptId: string, completed: boolean) =>
  (await saveContentResult(tx, attemptId, { completed, progress: null, totalTimeSeconds: 0 })) ??
  null;

/** Begins a try, or goes on with the one that runs. */
export const beginTry = (db: Database, owner: AttemptOwner): Promise<BeginTryResult> =>
  asLearner<BeginTryResult>(db, owner, async (tx, standing) => {
    const before = await mineOf(tx, owner, standing);
    const [newest] = before.tries;
    if (!standing.past && isRunning(newest)) {
      return { status: 'begun', ...before, attempt: null };
    }
    if (!before.canBegin) {
      return { status: 'no_try' };
    }
    const { organisationId, attemptId } = owner;
    const asked = await draw(tx, organisationId, standing.set);
    if (asked.length === 0) {
      return { status: 'nothing_to_ask' };
    }
    await tx.insert(questionTries).values({
      organisationId,
      attemptId,
      number: (newest?.number ?? 0) + 1,
      questions: asked,
      passPercent: standing.set.passPercent,
    });
    const attempt = await noteResult(tx, attemptId, false);
    return { status: 'begun', ...(await mineOf(tx, owner, standing)), attempt };
  });

/** Reads an answer to a question: what was chosen, in words, and whether it is right. */
export type Judge = (asked: AskedQuestionJson) => GivenAnswerJson | undefined;

export interface SentAnswer extends AttemptOwner {
  tryId: string;
  /** Of the question, from 1. */
  place: number;
  judge: Judge;
}

const WHOLE = 100;

/** What the try comes to once its last question is answered. */
function resultOf({ questions, passPercent }: QuestionTryRow, answers: readonly GivenAnswerJson[]) {
  if (answers.length < questions.length) {
    return {};
  }
  const right = answers.filter((answer) => answer.right).length;
  // Rounded down, so a score never looks like enough where it is not.
  const score = Math.floor((WHOLE * right) / questions.length);
  return { score, passed: score >= passPercent, finishedAt: new Date() };
}

async function keep(
  tx: Transaction,
  { attemptId }: AttemptOwner,
  row: QuestionTryRow,
  given: GivenAnswerJson,
): Promise<AttemptState | null> {
  const answers = [...row.answers, given];
  const result = resultOf(row, answers);
  await tx
    .update(questionTries)
    .set({ answers, ...result })
    .where(eq(questionTries.id, row.id));
  return result.passed === undefined ? null : noteResult(tx, attemptId, result.passed);
}

/** Where the learner is once the answer is kept: the last one can finish the lesson. */
const since = (standing: Standing, attempt: AttemptState | null): Standing => ({
  ...standing,
  done: standing.done || (attempt !== null && attempt.completedAt !== null),
});

/** Keeps the answer to the question that is next. The last one ends the try. */
export const answerQuestion = (db: Database, sent: SentAnswer): Promise<AnswerResult> =>
  asLearner<AnswerResult>(db, sent, async (tx, standing) => {
    const before = await mineOf(tx, sent, standing);
    const row = before.tries.find(({ id }) => id === sent.tryId.toLowerCase());
    const asked = row?.questions[sent.place - 1];
    if (!row || !asked) {
      return { status: 'not_found' };
    }
    const given = sent.judge(asked);
    if (!given) {
      return { status: 'not_an_answer' };
    }
    const answer = { status: 'answered', asked, given } as const;
    const earlier = row.answers[sent.place - 1];
    if (earlier && isDeepStrictEqual(earlier, given)) {
      // The same press twice.
      return { ...answer, ...before, attempt: null };
    }
    if (earlier || row.answers.length !== sent.place - 1 || standing.past) {
      return { status: 'not_next' };
    }
    const attempt = await keep(tx, sent, row, given);
    return { ...answer, ...(await mineOf(tx, sent, since(standing, attempt))), attempt };
  });
