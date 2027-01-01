// The questions of a lesson in the mock API: the same paths, statuses and shapes as the real ones
// (apps/api/src/routes/my-questions.ts). Every try asks the same three, by attempt.
import { randomUUID } from 'node:crypto';
import {
  AnswerQuestionBody,
  sameAnswer,
  type AnswerShown,
  type AskedQuestion,
  type CourseContent,
  type GivenAnswer,
  type MyQuestions,
  type TryResult,
} from '@open-lms/contracts';
import { withItems, type MockEnrolment } from './courses.ts';
import {
  complete,
  courseRefusal,
  NOT_FOUND,
  NOT_VALID,
  ok as told,
  refuse,
  type Answer,
} from './learning.ts';
import type { Session } from './sessions.ts';

const option = (last: number, text: string) => ({
  id: `7c7c7c7c-0000-4000-8000-${String(last).padStart(12, '0')}`,
  text,
});
const ASK = option(1, 'Ask what they compare it with');
const NOD = option(4, 'Repeat it in your own words');
const LISTEN = option(5, 'Let them finish');

interface Known {
  question: AskedQuestion;
  rightIds: readonly string[];
  accepted: readonly string[];
  explanation: string | null;
}

const QUESTIONS: readonly Known[] = [
  {
    question: {
      kind: 'single',
      text: 'A customer says the price is too high. What do you do first?',
      options: [ASK, option(2, 'Offer a discount')],
    },
    rightIds: [ASK.id],
    accepted: [],
    explanation: 'You cannot answer a price before you know what it is compared with.',
  },
  {
    question: {
      kind: 'multiple',
      text: 'How do you show that you listen?',
      options: [option(3, 'Look at your phone'), NOD, LISTEN],
    },
    rightIds: [NOD.id, LISTEN.id],
    accepted: [],
    explanation: null,
  },
  {
    question: {
      kind: 'text',
      text: 'What do we call a call to somebody who does not expect it?',
      options: [],
    },
    rightIds: [],
    accepted: ['Cold call'],
    explanation: null,
  },
];

interface Try {
  id: string;
  answers: { given: string; right: boolean }[];
}

// By attempt, the newest try first.
const tries = new Map<string, Try[]>();
const of = (attemptId: string): Try[] => tries.get(attemptId) ?? [];
const isOver = ({ answers }: Try): boolean => answers.length === QUESTIONS.length;

type QuestionSet = Extract<CourseContent, { kind: 'questions' }>;

function resultOf(one: Try | undefined, { passPercent }: QuestionSet): TryResult | null {
  if (!one) {
    return null;
  }
  const right = one.answers.filter((answer) => answer.right).length;
  const score = Math.floor((100 * right) / QUESTIONS.length);
  return { score, right, total: QUESTIONS.length, passed: score >= passPercent };
}

function mine(attemptId: string, set: QuestionSet): MyQuestions {
  const all = of(attemptId);
  const newest = all.at(0);
  const running = newest && !isOver(newest) ? newest : null;
  const at = running?.answers.length ?? 0;
  const last = resultOf(all.find(isOver), set);
  const hasLeft = set.tries === null || all.length < set.tries;
  return {
    passPercent: set.passPercent,
    tries: set.tries,
    count: QUESTIONS.length,
    triesUsed: all.length,
    running: running && {
      tryId: running.id,
      place: at + 1,
      total: QUESTIONS.length,
      question: QUESTIONS[at].question,
    },
    last,
    canBegin: !running && !last?.passed && hasLeft,
  };
}

interface Found {
  item: MockEnrolment;
  set: QuestionSet;
}

function found(session: Session, attemptId: string): Found | { refused: Answer } {
  const item = withItems(session.enrolments).find((held) => held.attempt?.attemptId === attemptId);
  const refused = courseRefusal(item);
  if (refused || item?.course.content?.kind !== 'questions') {
    return { refused: refused ?? NOT_FOUND };
  }
  return { item, set: item.course.content };
}

/** Reads how far a learner is, or begins a try. */
export function answerMyTries(session: Session, attemptId: string, begins: boolean): Answer {
  const held = found(session, attemptId);
  if ('refused' in held) {
    return held.refused;
  }
  const now = mine(attemptId, held.set);
  if (!begins || now.running) {
    return told(now);
  }
  if (!now.canBegin) {
    return refuse(409, 'conflict');
  }
  tries.set(attemptId, [{ id: randomUUID(), answers: [] }, ...of(attemptId)]);
  return told(mine(attemptId, held.set));
}

function isRight({ rightIds, accepted }: Known, answer: GivenAnswer): boolean {
  if ('text' in answer) {
    return accepted.map(sameAnswer).includes(sameAnswer(answer.text));
  }
  const { optionIds } = answer;
  return optionIds.length === rightIds.length && optionIds.every((id) => rightIds.includes(id));
}

const shownOf = ({ rightIds, accepted, explanation }: Known, right: boolean): AnswerShown => ({
  right,
  rightOptionIds: [...rightIds],
  accepted: [...accepted],
  explanation,
});

/** False when it is not about the question that is next. The same answer may come twice. */
function keepAnswer({ answers }: Try, place: number, answer: Try['answers'][number]): boolean {
  if (answers[place - 1]?.given === answer.given) {
    return true;
  }
  if (answers.length !== place - 1) {
    return false;
  }
  answers.push(answer);
  return true;
}

/** Takes the answer to the question that is next. */
export function answerMyQuestion(
  session: Session,
  [attemptId, tryId]: readonly [string, string],
  sent: unknown,
): Answer {
  const held = found(session, attemptId);
  if ('refused' in held) {
    return held.refused;
  }
  const body = AnswerQuestionBody.safeParse(sent);
  const one = of(attemptId).find(({ id }) => id === tryId);
  if (!body.success || !one) {
    return body.success ? NOT_FOUND : NOT_VALID;
  }
  const { place, answer } = body.data;
  const known = QUESTIONS[place - 1];
  const right = isRight(known, answer);
  if (!keepAnswer(one, place, { given: JSON.stringify(answer), right })) {
    return refuse(409, 'conflict');
  }
  const now = mine(attemptId, held.set);
  const { attempt } = held.item;
  if (now.last?.passed && attempt) {
    complete(held.item, attempt, new Date().toISOString());
  }
  return told({ ...now, shown: held.set.showAnswers ? shownOf(known, right) : null });
}
