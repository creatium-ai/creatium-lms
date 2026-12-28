import { and, eq, type SQL } from 'drizzle-orm';
import { surveyAnswers } from '../../schema.js';
import { type Database } from '../../sign-in.js';

interface PersonKey {
  organisationId: string;
  userId: string;
}

/**
 * The survey answers that are known to be one person's: those given with a name. Whatever reads or
 * erases a person's data finds them here. The others name nobody, so they are not found and stay.
 */
export const surveyAnswersOf = ({ organisationId, userId }: PersonKey): SQL | undefined =>
  and(eq(surveyAnswers.organisationId, organisationId), eq(surveyAnswers.userId, userId));

export const listSurveyAnswersOf = (db: Database, person: PersonKey) =>
  db
    .select({
      courseId: surveyAnswers.courseId,
      answeredAt: surveyAnswers.answeredAt,
      answers: surveyAnswers.answers,
    })
    .from(surveyAnswers)
    .where(surveyAnswersOf(person))
    .orderBy(surveyAnswers.answeredAt, surveyAnswers.id);
