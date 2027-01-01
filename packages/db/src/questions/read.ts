import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { toPage, type Page } from '../courses/paging.js';
import { timeText } from '../courses/raw.js';
import { questions } from '../schema.js';
import { hasText } from '../search-text.js';
import { type Database } from '../sign-in.js';
import { type QuestionFilter, type QuestionListKey, type QuestionRow } from './types.js';

/** More than anyone reads in a menu. A search still finds the questions of the others. */
const MOST_CATEGORIES = 200;

export const isQuestion = (organisationId: string, id: string) =>
  and(eq(questions.id, id), eq(questions.organisationId, organisationId));

export async function findQuestion(
  db: Database,
  organisationId: string,
  id: string,
): Promise<QuestionRow | undefined> {
  const [found] = await db.select().from(questions).where(isQuestion(organisationId, id));
  return found as QuestionRow | undefined;
}

/** By name. Two that differ only in case are one, as they are for courses. */
export async function questionCategories(db: Database, organisationId: string): Promise<string[]> {
  const key = sql`lower(${questions.category})`;
  const rows = await db
    .select({ name: sql<string>`min(${questions.category})` })
    .from(questions)
    .where(and(eq(questions.organisationId, organisationId), isNotNull(questions.category)))
    .groupBy(key)
    .orderBy(key)
    .limit(MOST_CATEGORIES);
  return rows.map(({ name }) => name);
}

export interface QuestionPage extends Page<QuestionRow, QuestionListKey> {
  /** How many fit the filter, over all pages. */
  total: number;
}

/** Newest first, searched by the words of the question. */
export async function listQuestions(db: Database, filter: QuestionFilter): Promise<QuestionPage> {
  const { organisationId, archived, search, category, after, limit } = filter;
  const fits = and(
    eq(questions.organisationId, organisationId),
    archived ? isNotNull(questions.archivedAt) : isNull(questions.archivedAt),
    search ? hasText(questions.text, search) : undefined,
    category ? sql`lower(${questions.category}) = lower(${category})` : undefined,
  );
  const further = after
    ? sql`(${questions.createdAt}, ${questions.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
    : undefined;
  const total = await db.$count(questions, fits);
  const rows = await db
    .select({ item: questions, at: timeText(sql`${questions.createdAt}`) })
    .from(questions)
    .where(and(fits, further))
    .orderBy(desc(questions.createdAt), desc(questions.id))
    .limit(limit + 1);
  const page = toPage(rows, limit, (row) => ({ at: row.at, id: row.item.id }));
  return { items: page.items.map(({ item }) => item), next: page.next, total };
}
