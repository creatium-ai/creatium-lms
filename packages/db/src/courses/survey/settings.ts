import { randomUUID } from 'node:crypto';
import { and, eq, isNotNull } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { SURVEY_FIELDS, type SurveyField } from '../../audit-course-survey.js';
import { courses, courseSurveys, surveyAnswers, type SurveyQuestionJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { notDeleted } from '../not-deleted.js';

export interface SurveySettings {
  enabled: boolean;
  withNames: boolean;
  questions: SurveyQuestionJson[];
}
/** An `id` is one the survey has. Left out, the question or option is new and gets one. */
export interface SavedQuestion {
  id?: string;
  kind: SurveyQuestionJson['kind'];
  text: string;
  options: { id?: string; text: string }[];
}
export type SurveyWanted = Omit<SurveySettings, 'questions'> & {
  questions: SavedQuestion[];
  was?: SurveySettings;
};
export type SaveSurveyResult = 'saved' | 'not_found' | 'changed';

const NONE: SurveySettings = { enabled: false, withNames: false, questions: [] };
const settings = {
  enabled: courseSurveys.enabled,
  withNames: courseSurveys.withNames,
  questions: courseSurveys.questions,
};

/** Undefined when the company has no such course. */
export async function findSurvey(
  db: Database,
  key: { organisationId: string; courseId: string },
): Promise<SurveySettings | undefined> {
  const [row] = await db
    .select({ course: courses.id, survey: settings })
    .from(courses)
    .leftJoin(courseSurveys, eq(courseSurveys.courseId, courses.id))
    .where(
      and(eq(courses.id, key.courseId), eq(courses.organisationId, key.organisationId), notDeleted),
    );
  return row && (row.survey ?? NONE);
}

/** Null for an id the survey does not have, or a question that became one of another kind. */
function numbered(
  before: readonly SurveyQuestionJson[],
  { id, kind, text, options }: SavedQuestion,
): SurveyQuestionJson | null {
  const known = before.find((question) => question.id === id);
  if (id !== undefined && known?.kind !== kind) {
    return null;
  }
  const had = new Set(known?.options.map((option) => option.id));
  return options.every((option) => option.id === undefined || had.has(option.id))
    ? {
        id: id ?? randomUUID(),
        kind,
        text,
        options: options.map((option) => ({ id: option.id ?? randomUUID(), text: option.text })),
      }
    : null;
}

// Built here in one order of keys; what Postgres gives back has an order of its own.
const plain = (questions: readonly SurveyQuestionJson[]) =>
  questions.map(({ id, kind, text, options }) => [
    id,
    kind,
    text,
    options.map((option) => [option.id, option.text]),
  ]);
const said = (survey: SurveySettings, field: SurveyField): string =>
  JSON.stringify(field === 'questions' ? plain(survey.questions) : survey[field]);

// The course is held, so a first survey of it cannot be saved twice at once.
async function heldSurvey(tx: Transaction, { organisationId }: AuditActor, courseId: string) {
  const [course] = await tx
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for('no key update');
  if (!course) {
    return undefined;
  }
  const [survey] = await tx
    .select(settings)
    .from(courseSurveys)
    .where(eq(courseSurveys.courseId, courseId))
    .for('update');
  return survey ?? NONE;
}

/** Under the survey lock, finish the previous round without publishing incomplete groups. */
async function closeRound(tx: Transaction, courseId: string): Promise<void> {
  await tx
    .update(surveyAnswers)
    .set({ waitingFor: null })
    .where(and(eq(surveyAnswers.courseId, courseId), isNotNull(surveyAnswers.waitingFor)));
}

/** Saves what a course asks, and records what changed. Answers given before keep what they are. */
export const saveSurvey = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  { was, ...wanted }: SurveyWanted,
): Promise<SaveSurveyResult> =>
  db.transaction(async (tx) => {
    const before = await heldSurvey(tx, actor, courseId);
    if (!before) {
      return 'not_found';
    }
    const questions = wanted.questions.map((question) => numbered(before.questions, question));
    if (questions.includes(null)) {
      return 'changed';
    }
    const survey = { ...wanted, questions: questions.filter((question) => question !== null) };
    const changed = SURVEY_FIELDS.filter((field) => said(survey, field) !== said(before, field));
    // An exact replay needs no write, even if it still carries the earlier snapshot.
    if (changed.length === 0) {
      return 'saved';
    }
    if (was && SURVEY_FIELDS.some((field) => said(was, field) !== said(before, field))) {
      return 'changed';
    }
    await tx
      .insert(courseSurveys)
      .values({ courseId, organisationId: actor.organisationId, ...survey })
      .onConflictDoUpdate({
        target: courseSurveys.courseId,
        set: { ...survey, updatedAt: new Date() },
      });
    if (changed.includes('questions')) {
      await closeRound(tx, courseId);
    }
    await recordAudit(tx, actor, {
      action: 'course.survey_changed',
      targetId: courseId,
      details: { changed },
    });
    return 'saved';
  });
