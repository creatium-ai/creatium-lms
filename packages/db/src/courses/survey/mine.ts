import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import {
  courses,
  courseSurveys,
  enrolments,
  surveyAnswers,
  surveyAsked,
  type SurveyAnswersJson,
  type SurveyQuestionJson,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess, stillOpen } from '../access.js';
import { notDeleted } from '../not-deleted.js';
import { reviewOf } from './review.js';
import { type SurveySettings } from './settings.js';

/** The same number as SURVEY_GROUP in @open-lms/contracts; an API test keeps them equal. */
export const SHOWN_TOGETHER = 3;

export interface MySurveyKey {
  organisationId: string;
  userId: string;
  courseId: string;
}
export type GivenAnswer = { questionId: string } & SurveyAnswersJson[string];
export interface SurveySent {
  /** What the learner was told about their name. */
  withNames: boolean;
  review?: string;
  answers: readonly GivenAnswer[];
}
type OfferedSurvey = Omit<SurveySettings, 'enabled'> & { review: string };

export type MySurveyResult =
  { status: 'found'; survey: OfferedSurvey | null } | { status: 'not_found' | 'not_enrolled' };
/** `closed`: nothing is asked of this person now. `changed`: not what they were shown. */
export type SurveyDone = 'done' | 'not_found' | 'not_enrolled' | 'closed' | 'changed';

async function findAsked(db: Database | Transaction, key: MySurveyKey) {
  const [row] = await db
    .select({
      enrolmentId: enrolments.id,
      completedAt: enrolments.completedAt,
      outcome: surveyAsked.outcome,
      enabled: courseSurveys.enabled,
      withNames: courseSurveys.withNames,
      questions: courseSurveys.questions,
    })
    .from(courses)
    .leftJoin(
      enrolments,
      and(
        eq(enrolments.courseId, courses.id),
        eq(enrolments.userId, key.userId),
        isNull(enrolments.removedAt),
        stillOpen(sql`${enrolments}`),
      ),
    )
    .leftJoin(surveyAsked, eq(surveyAsked.enrolmentId, enrolments.id))
    .leftJoin(courseSurveys, eq(courseSurveys.courseId, courses.id))
    .where(
      and(eq(courses.id, key.courseId), eq(courses.organisationId, key.organisationId), notDeleted),
    );
  if (!row) {
    return { status: 'not_found' } as const;
  }
  const { enrolmentId, completedAt, outcome, enabled, withNames, questions } = row;
  if (enrolmentId === null) {
    return { status: 'not_enrolled' } as const;
  }
  const form =
    completedAt && enabled && questions ? { withNames: withNames === true, questions } : null;
  const survey = form && { ...form, review: reviewOf(form) };
  return { status: 'found', enrolmentId, outcome, survey } as const;
}

/** What a person is asked about a course they finished, until they send or skip it. */
export async function findMySurvey(db: Database, key: MySurveyKey): Promise<MySurveyResult> {
  const asked = await findAsked(db, key);
  return asked.status === 'found'
    ? { status: 'found', survey: asked.outcome === null ? asked.survey : null }
    : asked;
}

function fits(questions: readonly SurveyQuestionJson[], answer: GivenAnswer): boolean {
  const question = questions.find(({ id }) => id === answer.questionId);
  if ('optionId' in answer) {
    return question?.options.some(({ id }) => id === answer.optionId) ?? false;
  }
  return question?.kind === ('stars' in answer ? 'stars' : 'text');
}

function matchesReview(survey: OfferedSurvey, sent: SurveySent): boolean {
  return (
    sent.withNames === survey.withNames &&
    (sent.review === undefined || sent.review === survey.review) &&
    sent.answers.every((answer) => fits(survey.questions, answer))
  );
}

const byQuestion = (answers: readonly GivenAnswer[]): SurveyAnswersJson =>
  Object.fromEntries(answers.map(({ questionId, ...value }) => [questionId, value]));

// Only group submissions that answered the same questions, even when some are optional.
async function showWaiting(tx: Transaction, courseId: string, waitingFor: string): Promise<void> {
  const waiting = and(
    eq(surveyAnswers.courseId, courseId),
    eq(surveyAnswers.shown, false),
    eq(surveyAnswers.waitingFor, waitingFor),
  );
  const [{ people }] = await tx.select({ people: count() }).from(surveyAnswers).where(waiting);
  if (people >= SHOWN_TOGETHER) {
    await tx.update(surveyAnswers).set({ shown: true, waitingFor: null }).where(waiting);
  }
}

async function keepAnswers(
  tx: Transaction,
  { organisationId, courseId, userId }: MySurveyKey,
  { withNames, answers }: SurveySent,
): Promise<void> {
  const given = byQuestion(answers);
  const waitingFor = withNames ? null : Object.keys(given).sort().join(',');
  await tx.insert(surveyAnswers).values({
    waitingFor,
    organisationId,
    courseId,
    ...(withNames ? { userId, answeredAt: new Date() } : {}),
    shown: withNames,
    answers: given,
  });
  if (waitingFor !== null) {
    await showWaiting(tx, courseId, waitingFor);
  }
}

/**
 * Held to the end: two people who send at once are counted one after the other, and the choice about
 * names stays as it was read.
 */
async function holdSurvey(tx: Transaction, key: MySurveyKey): Promise<void> {
  const { courseId, organisationId } = courseSurveys;
  await tx
    .select({ courseId })
    .from(courseSurveys)
    .where(and(eq(courseId, key.courseId), eq(organisationId, key.organisationId)))
    .for('update');
}

/** Without `sent`, the person skips it. Asked again after either, it is done and changes nothing. */
export const finishMySurvey = (
  db: Database,
  key: MySurveyKey,
  sent?: SurveySent,
): Promise<SurveyDone> =>
  db.transaction(async (tx) => {
    await holdSurvey(tx, key);
    const asked = await findAsked(tx, key);
    if (asked.status !== 'found') {
      return asked.status;
    }
    const { enrolmentId, outcome, survey } = asked;
    if (outcome !== null) {
      return 'done';
    }
    if (survey === null) {
      return 'closed';
    }
    if (sent && !matchesReview(survey, sent)) {
      return 'changed';
    }
    if (!(await holdAccess(tx, sql`${enrolmentId}`))) {
      return 'not_enrolled';
    }
    await tx.insert(surveyAsked).values({
      enrolmentId,
      organisationId: key.organisationId,
      outcome: sent ? 'sent' : 'skipped',
    });
    if (sent) {
      await keepAnswers(tx, key, sent);
    }
    return 'done';
  });
