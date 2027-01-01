import {
  cutText,
  MAX_POLL_OPTIONS,
  MAX_TITLE_LENGTH,
  MIN_POLL_OPTIONS,
  PollInput,
  type PollShown,
} from '@open-lms/contracts';
import { newId } from '../../../../_ui/new-id';
import { changedTo, oneLine, type DraftItem } from './draft';
import { isUnseen } from './item-form';
import { POLL_ERRORS } from './poll-copy';

export interface PollAnswer {
  id: string;
  text: string;
}

/** What is typed about a poll. */
export interface PollValues {
  title: string;
  question: string;
  answers: readonly PollAnswer[];
  many: boolean;
  showResults: PollShown;
  withNames: boolean;
  optional: boolean;
}

export interface PollErrors {
  title?: string;
  question?: string;
  /** Under each answer it is about, by its id. */
  answers?: Readonly<Record<string, string>>;
}

export type PollCheck = { ok: true; item: DraftItem } | { ok: false; errors: PollErrors };

const emptyAnswer = (): PollAnswer => ({ id: newId(), text: '' });

export const emptyPoll = (): PollValues => ({
  title: '',
  question: '',
  answers: Array.from({ length: MIN_POLL_OPTIONS }, emptyAnswer),
  many: false,
  showResults: 'after_answer',
  withNames: false,
  optional: false,
});

/** A poll that is called after its question goes on doing so. */
export function pollValuesOf({ title, content, optional }: DraftItem): PollValues {
  if (content.kind !== 'poll') {
    return { ...emptyPoll(), title };
  }
  const { question, options, many, showResults, withNames } = content;
  return {
    title: title === cutText(question, MAX_TITLE_LENGTH) ? '' : title,
    question,
    answers: options,
    many,
    showResults,
    withNames,
    optional: optional ?? false,
  };
}

/** What learners see: what was typed, else the question. */
export const nameOfPoll = ({ title, question }: PollValues): string =>
  cutText(oneLine(title) || oneLine(question), MAX_TITLE_LENGTH);

export const isPollTyped = ({ title, question, answers }: PollValues): boolean =>
  [title, question, ...answers.map(({ text }) => text)].some((text) => text.trim() !== '');

export const withAnswer = (answers: readonly PollAnswer[]): readonly PollAnswer[] =>
  answers.length < MAX_POLL_OPTIONS ? [...answers, emptyAnswer()] : answers;

export const canTakeOut = (answers: readonly PollAnswer[]): boolean =>
  answers.length > MIN_POLL_OPTIONS;

/** An empty line is no answer, as long as enough are left. */
function filled(answers: readonly PollAnswer[]): PollAnswer[] {
  const typed = answers.map(({ id, text }) => ({ id, text: oneLine(text) }));
  const written = typed.filter(({ text }) => text !== '');
  return written.length < MIN_POLL_OPTIONS ? typed : written;
}

function answerErrors(answers: readonly PollAnswer[]): Record<string, string> {
  const before = new Set<string>();
  const errors: Record<string, string> = {};
  for (const { id, text } of answers) {
    const said = text.toLowerCase();
    if (text === '') {
      errors[id] = POLL_ERRORS.empty;
    } else if (before.has(said)) {
      errors[id] = POLL_ERRORS.twice;
    }
    before.add(said);
  }
  return errors;
}

function errorsOf(values: PollValues, answers: PollAnswer[], was: DraftItem | null): PollErrors {
  const inAnswers = answerErrors(answers);
  const isAsked = oneLine(values.question) !== '';
  return {
    ...(isAsked ? {} : { question: POLL_ERRORS.question }),
    ...(isAsked && isUnseen(nameOfPoll(values), was) ? { title: POLL_ERRORS.title } : {}),
    ...(Object.keys(inAnswers).length > 0 ? { answers: inAnswers } : {}),
  };
}

/** The lesson as typed: a new one, or what it becomes. */
export function checkPoll(values: PollValues, was: DraftItem | null, key: string): PollCheck {
  const options = filled(values.answers);
  const errors = errorsOf(values, options, was);
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const { many, showResults, withNames, optional } = values;
  const question = oneLine(values.question);
  const read = PollInput.safeParse({
    kind: 'poll',
    question,
    options,
    many,
    showResults,
    withNames,
  });
  if (!read.success) {
    return { ok: false, errors: { question: POLL_ERRORS.question } };
  }
  const typed = {
    title: nameOfPoll(values),
    description: was?.description ?? null,
    content: { ...read.data, options },
    optional,
  };
  return {
    ok: true,
    item: was ? changedTo(was, typed) : { key, id: null, started: false, ...typed },
  };
}
