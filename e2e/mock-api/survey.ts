// The survey routes of the mock API: the same paths, permission, statuses and shapes as the real
// ones (apps/api/src/routes/course-survey.ts and my-survey.ts). Nothing is asked until a test says
// so, and each token has its own surveys.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import {
  AnswerSurveyBody,
  SaveSurveyBody,
  type CourseSurvey,
  type SurveyQuestion,
  type SurveyText,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { withItems } from './courses.ts';
import { permissionsNow, personaFailure, readJson, send, tokenOf, whoCalls } from './people.ts';
import { sessionFor } from './sessions.ts';

/** `asked` turns the sample survey on for one course, `answered` gives it answers too. */
export interface SurveyControl {
  courseId: string;
  state: 'asked' | 'answered';
  withNames?: boolean;
}

const ADMIN = /^\/courses\/([^/]+)\/survey(?:\/questions\/([^/]+)\/texts)?$/;
const MINE = /^\/me\/courses\/([^/]+)\/survey(\/skip)?$/;
const CONTROL_PATH = '/__survey/control';
const TWELVE = 12;
const NONE: CourseSurvey = {
  enabled: false,
  withNames: false,
  questions: [],
  answers: 0,
  results: [],
};
const id = (last: number): string => `5e5e5e5e-0000-4000-8000-${String(last).padStart(12, '0')}`;

export const SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  { id: id(1), kind: 'stars', text: 'How useful was this course?', options: [] },
  {
    id: id(2),
    kind: 'choice',
    text: 'How was the pace?',
    options: [
      { id: id(21), text: 'Too slow' },
      { id: id(22), text: 'Just right' },
      { id: id(23), text: 'Too fast' },
    ],
  },
  { id: id(3), kind: 'text', text: 'What would you change?', options: [] },
];
const WRITTEN = [
  'More practice before the last part.',
  'Nothing. The short videos were just right for a busy week.',
  'A checklist I can print and keep at my desk.',
];
const WRITERS = ['Grace Mbeki', 'Tomás Herrera', 'Ada Lindqvist'];
const WHEN = '2026-12-14T09:00:00.000Z';

// By token, then by course.
const surveys = new Map<string, Map<string, CourseSurvey>>();
const surveysOf = (token: string): Map<string, CourseSurvey> => {
  const known = surveys.get(token) ?? new Map<string, CourseSurvey>();
  surveys.set(token, known);
  return known;
};

const RESULTS: CourseSurvey['results'] = [
  {
    questionId: id(1),
    answered: TWELVE,
    average: 4.25,
    counts: [
      { value: '3', count: 2 },
      { value: '4', count: 5 },
      { value: '5', count: 5 },
    ],
  },
  {
    questionId: id(2),
    answered: 11,
    average: null,
    counts: [
      { value: id(21), count: 2 },
      { value: id(22), count: 8 },
      { value: id(23), count: 1 },
    ],
  },
  { questionId: id(3), answered: WRITTEN.length, average: null, counts: [] },
];

const sample = ({ state, withNames = false }: SurveyControl): CourseSurvey => ({
  enabled: true,
  withNames,
  questions: [...SURVEY_QUESTIONS],
  answers: state === 'answered' ? TWELVE : 0,
  results: SURVEY_QUESTIONS.map(
    ({ id: questionId }) =>
      (state === 'answered' && RESULTS.find((one) => one.questionId === questionId)) || {
        questionId,
        answered: 0,
        average: null,
        counts: [],
      },
  ),
});

const ok = (body: unknown): Answer => ({ status: 200, body });

function save(token: string, courseId: string, raw: unknown): Answer {
  const body = SaveSurveyBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { was, ...wanted } = body.data;
  const before = surveysOf(token).get(courseId) ?? NONE;
  const { enabled, withNames } = before;
  if (was && !isDeepStrictEqual(was, { enabled, withNames, questions: before.questions })) {
    return failure('conflict');
  }
  const questions = wanted.questions.map((question) => ({
    ...question,
    id: question.id ?? randomUUID(),
    options: question.options.map((option) => ({ ...option, id: option.id ?? randomUUID() })),
  }));
  const results = questions.map(
    ({ id: questionId }) =>
      before.results.find((one) => one.questionId === questionId) ?? {
        questionId,
        answered: 0,
        average: null,
        counts: [],
      },
  );
  const saved = { ...before, ...wanted, questions, results };
  surveysOf(token).set(courseId, saved);
  return ok(saved);
}

function textsOf(survey: CourseSurvey, questionId: string): Answer {
  const answered = survey.results.find((one) => one.questionId === questionId)?.answered ?? 0;
  const items: SurveyText[] = WRITTEN.slice(0, answered).map((text, index) =>
    survey.withNames
      ? { text, by: { id: id(100 + index), name: WRITERS[index] ?? '', at: WHEN } }
      : { text },
  );
  return ok({ items, nextCursor: null });
}

async function answerAdmin(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const [, courseId = '', questionId] = ADMIN.exec(url.pathname) ?? [];
  if (req.method === 'PUT') {
    return save(caller.token, courseId, await readJson(req));
  }
  const survey = surveysOf(caller.token).get(courseId) ?? NONE;
  return questionId === undefined ? ok(survey) : textsOf(survey, questionId);
}

/** Why these answers are not taken, if they are not: malformed, or the learner was told otherwise. */
function refusalOf(survey: CourseSurvey, raw: unknown): Answer | null {
  const sent = AnswerSurveyBody.safeParse(raw);
  if (!sent.success) {
    return failure('validation_failed');
  }
  return sent.data.withNames === survey.withNames ? null : failure('conflict');
}

const heldBy = (token: string, courseId: string) =>
  withItems(sessionFor(token)?.enrolments ?? []).find(({ course }) => course.id === courseId);

const shownTo = (survey: CourseSurvey | undefined): Answer =>
  ok({ survey: survey ? { withNames: survey.withNames, questions: survey.questions } : null });

/** What a learner is asked: only about a course they completed, until they send or skip it. */
async function answerMine(req: IncomingMessage, url: URL): Promise<Answer> {
  const token = tokenOf(req);
  const [, courseId = '', skips] = MINE.exec(url.pathname) ?? [];
  const held = heldBy(token, courseId);
  if (!held) {
    return failure('not_found');
  }
  const survey = held.completedAt === null ? undefined : surveysOf(token).get(courseId);
  if (req.method === 'GET') {
    return shownTo(survey);
  }
  if (!survey) {
    return failure('conflict');
  }
  const refusal = skips === undefined ? refusalOf(survey, await readJson(req)) : null;
  if (refusal === null) {
    surveysOf(token).delete(courseId);
  }
  return refusal ?? shownTo(undefined);
}

export const isSurveyPath = (pathname: string): boolean =>
  ADMIN.test(pathname) || MINE.test(pathname) || pathname === CONTROL_PATH;

/** Answers one request about a survey, or one of a test's control requests. */
export async function answerSurvey(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const control = (await readJson(req)) as SurveyControl;
    surveysOf(url.searchParams.get('token') ?? '').set(control.courseId, sample(control));
    return send(res, ok({ status: 'ok' }));
  }
  send(res, await (MINE.test(url.pathname) ? answerMine(req, url) : answerAdmin(req, url)));
}
