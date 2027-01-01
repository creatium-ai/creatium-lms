import { sql } from 'drizzle-orm';
import { check, jsonb, type AnyPgColumn } from 'drizzle-orm/pg-core';

/** Which questions a lesson asks: chosen ones in order, or a number from a category for each try. */
export interface QuestionSet {
  questionIds: string[];
  category: string | null;
  count: number | null;
  passPercent: number;
  /** Null for as many as someone needs. */
  tries: number | null;
  showAnswers: boolean;
}

/** Only a lesson of questions has one. */
export const questionSetColumn = () => jsonb('question_set').$type<QuestionSet>();

export const fitsQuestions = (t: Record<'kind' | 'questionSet', AnyPgColumn>) =>
  check(
    'course_items_questions_fit_kind',
    sql`(${t.questionSet} is not null) = (${t.kind} = 'questions')`,
  );
