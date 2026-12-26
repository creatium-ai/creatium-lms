import { and, count, eq, sql, type SQL } from 'drizzle-orm';
import { surveyAnswers, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type Page, toPage } from '../paging.js';

interface CourseKey {
  organisationId: string;
  courseId: string;
}
/** How often one value was given: a number of stars, or an option. Null for a text. */
export interface SurveyTally {
  questionId: string;
  value: string | null;
  count: number;
}
export interface SurveyTextRow {
  text: string;
  userId: string | null;
  name: string | null;
  answeredAt: Date | null;
}
export interface SurveyTextsAsked extends CourseKey {
  questionId: string;
  limit: number;
  /** The place of the last one of the page before. */
  after?: string;
}

const shownOf = ({ organisationId, courseId }: CourseKey): SQL | undefined =>
  and(
    eq(surveyAnswers.courseId, courseId),
    eq(surveyAnswers.organisationId, organisationId),
    surveyAnswers.shown,
  );

/** How many people's answers are shown, and how often each value was given. */
export async function tallySurvey(
  db: Database,
  key: CourseKey,
): Promise<{ answers: number; tallies: SurveyTally[] }> {
  const value = sql<string | null>`coalesce(given.value ->> 'stars', given.value ->> 'optionId')`;
  const [[{ answers }], tallies] = await Promise.all([
    db.select({ answers: count() }).from(surveyAnswers).where(shownOf(key)),
    db
      .select({ questionId: sql<string>`given.key`, value, count: count() })
      .from(surveyAnswers)
      .innerJoin(sql`jsonb_each(${surveyAnswers.answers}) as given`, sql`true`)
      .where(shownOf(key))
      .groupBy(sql`given.key`, value)
      .orderBy(sql`given.key`, value),
  ]);
  return { answers, tallies };
}

/**
 * The texts people wrote for one question, in an order that means nothing: not when they wrote, and
 * another one for each question, so two texts cannot be told to be one person's.
 */
export async function listSurveyTexts(
  db: Database,
  { questionId, limit, after, ...key }: SurveyTextsAsked,
): Promise<Page<SurveyTextRow, string>> {
  const written = sql<string>`${surveyAnswers.answers} -> ${questionId}::text ->> 'text'`;
  const place = sql<string>`md5(${surveyAnswers.id}::text || ${questionId}::text)`;
  const rows = await db
    .select({
      place,
      text: written,
      userId: surveyAnswers.userId,
      // Someone added by email alone has no name yet. Null only for an answer without a name.
      name: sql<string | null>`coalesce(${users.displayName}, ${users.email})`,
      answeredAt: surveyAnswers.answeredAt,
    })
    .from(surveyAnswers)
    .leftJoin(users, eq(users.id, surveyAnswers.userId))
    .where(
      and(
        shownOf(key),
        sql`${written} is not null`,
        after === undefined ? undefined : sql`${place} > ${after}`,
      ),
    )
    .orderBy(place)
    .limit(limit + 1);
  const { items, next } = toPage(rows, limit, (row) => row.place);
  return { items: items.map(({ place: _place, ...row }) => row), next };
}
