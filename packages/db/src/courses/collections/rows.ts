import { and, eq, isNull, or, type SQL, sql } from 'drizzle-orm';
import {
  attempts,
  collectionEntries,
  courseItems,
  courses,
  enrolments,
  type EntryAnswer,
  users,
} from '../../schema.js';
import { hasText } from '../../search-text.js';
import { type Database } from '../../sign-in.js';
import { type EnrolmentKey } from '../enrolment-page.js';
import { notDeleted } from '../not-deleted.js';
import { type Page, toPage } from '../paging.js';
import { itemOfAttempt } from '../played.js';
import { countedInReports } from '../progress-counts.js';
import { timeText } from '../raw.js';

export type EntryRow = typeof collectionEntries.$inferSelect;
export type EntryKind = 'short_text' | 'long_text' | 'number' | 'date' | 'link' | 'choice';

/** The form of a collection, as the API writes it in `course_items.collection`. */
export interface CollectionForm {
  fields: {
    id: string;
    label: string;
    type: EntryKind;
    required: boolean;
    options?: string[];
    /** Taken out by the author: nobody reads or fills it in. */
    hidden?: true;
  }[];
  seenBy: 'everyone' | 'authors';
  approval: boolean;
  entriesNeeded: number;
}

export const formOf = (written: string): CollectionForm => JSON.parse(written) as CollectionForm;

/** What was filled in as it is kept, or null for answers that do not fit the form. */
export type CheckAnswers = (fields: CollectionForm['fields']) => EntryAnswer[] | null;

export interface FoundEntry {
  entry: EntryRow;
  enrolmentId: string;
  writer: { id: string; name: string | null };
  lesson: { id: string; title: string };
  form: CollectionForm;
  /** Of a round that a renewal set aside. */
  past: boolean;
}

export interface EntriesPage {
  search?: string;
  after?: EnrolmentKey;
  limit: number;
}

/** In the name of who wrote it, or in a field that is still shown. */
const isFound = (search: string): SQL | undefined =>
  or(
    hasText(users.displayName, search),
    sql`exists (
      select 1 from jsonb_array_elements(${collectionEntries.answers}) given
      join jsonb_array_elements(${courseItems.collection}::jsonb -> 'fields') field
        on field ->> 'id' = given ->> 'fieldId' and field -> 'hidden' is null
      where ${hasText(sql`(given ->> 'value')`, search)})`,
  );

const WHAT = {
  entry: collectionEntries,
  enrolmentId: enrolments.id,
  writer: { id: users.id, name: users.displayName },
  lesson: { id: courseItems.id, title: courseItems.title },
  form: courseItems.collection,
  past: sql<boolean>`${attempts.pastItemId} is not null`,
  key: timeText(sql`${collectionEntries.createdAt}`),
};

/**
 * Entries of people who are in the course now, in every round, for the lessons it has now. Someone
 * who is taken out takes their entries along, and brings them back.
 */
const entriesWhere = (db: Database, organisationId: string, where: SQL | undefined) =>
  db
    .select(WHAT)
    .from(collectionEntries)
    .innerJoin(attempts, eq(attempts.id, collectionEntries.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(courseItems, itemOfAttempt)
    .where(
      and(
        eq(collectionEntries.organisationId, organisationId),
        eq(enrolments.organisationId, organisationId),
        eq(courseItems.kind, 'collection'),
        isNull(courseItems.removedAt),
        countedInReports,
        notDeleted,
        where,
      ),
    );

type Selected = Awaited<ReturnType<typeof entriesWhere>>[number];
const toFound = ({ key: _key, form, ...found }: Selected): FoundEntry => ({
  ...found,
  form: formOf(form ?? '{"fields":[]}'),
});

/** One page, the newest first. */
export async function listEntries(
  db: Database,
  organisationId: string,
  where: SQL | undefined,
  { search, after, limit }: EntriesPage,
): Promise<Page<FoundEntry, EnrolmentKey>> {
  const { createdAt, id } = collectionEntries;
  const older = after && sql`(${createdAt}, ${id}) < (${after.at}::timestamptz, ${after.id}::uuid)`;
  const found = search === undefined ? undefined : isFound(search);
  const rows = await entriesWhere(db, organisationId, and(where, found, older))
    .orderBy(sql`${createdAt} desc`, sql`${id} desc`)
    .limit(limit + 1);
  const { items, next } = toPage(rows, limit, ({ key, entry }) => ({ at: key, id: entry.id }));
  return { items: items.map(toFound), next };
}

export async function findEntry(
  db: Database,
  organisationId: string,
  entryId: string,
  where: SQL | undefined,
): Promise<FoundEntry | undefined> {
  const one = and(eq(collectionEntries.id, entryId), where);
  const [row] = await entriesWhere(db, organisationId, one);
  return row && toFound(row);
}
