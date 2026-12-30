import { and, asc, desc, eq, exists, notExists, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { isHeldOpen, openOrganisation } from '../../company-access.js';
import { pagesAreGone } from '../../lesson-pages/gone.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type EnrolmentKey } from '../enrolment-page.js';
import { daysAgo, keptUntil } from '../kept-days.js';
import { notDeleted } from '../not-deleted.js';
import { A_RUN, allOf, isAfter, oneByOne, type OnFailed } from '../one-by-one.js';
import { type Page, toPage } from '../paging.js';
import { timeText } from '../raw.js';
import { type CourseItemRow } from './values.js';

const { attempts, courseItems, courses } = schema;

/** How many days an item that was taken out can be brought back. */
export const REMOVED_ITEM_DAYS = 30;

const keptSince = daysAgo(REMOVED_ITEM_DAYS);
// Before media references were retained, hidden uploads could lose their only source.
export const canComeBack = sql`${courseItems.removedAt} >= ${keptSince}
  and (${courseItems.kind} <> 'file' or ${courseItems.fileId} is not null)
  and (${courseItems.kind} <> 'video' or ${courseItems.videoId} is not null
    or ${courseItems.contentUrl} is not null)`;

const startedBy = (db: Database | Transaction) =>
  db.select({ id: attempts.id }).from(attempts).where(eq(attempts.itemId, courseItems.id));

export interface RemovedItemRow extends Pick<CourseItemRow, 'id' | 'title' | 'kind'> {
  /** Someone has opened it: what they did comes back with it. */
  started: boolean;
  removedAt: Date;
  /** Tells this removal from an earlier or later one of the same item. */
  removal: string;
  keptUntil: Date;
}

export interface RemovedItemFilter {
  organisationId: string;
  courseId: string;
  after?: EnrolmentKey;
  limit: number;
}

/** What was taken out of a course and can come back, the last one first. */
export async function listRemovedItems(
  db: Database,
  { organisationId, courseId, after, limit }: RemovedItemFilter,
): Promise<Page<RemovedItemRow, EnrolmentKey> | undefined> {
  const mine = and(eq(courses.id, courseId), eq(courses.organisationId, organisationId));
  const [course] = await db.select({ id: courses.id }).from(courses).where(and(mine, notDeleted));
  if (!course) {
    return undefined;
  }
  const { id, title, kind, removedAt } = courseItems;
  const from = after && sql`(${removedAt}, ${id}) < (${after.at}::timestamptz, ${after.id}::uuid)`;
  const rows = await db
    .select({
      item: { id, title, kind },
      removedAt: sql<Date>`${removedAt}`.mapWith(removedAt),
      at: timeText(sql`${removedAt}`),
      started: exists(startedBy(db)).mapWith(Boolean),
    })
    .from(courseItems)
    .where(and(eq(courseItems.courseId, courseId), canComeBack, from))
    .orderBy(desc(removedAt), desc(id))
    .limit(limit + 1);
  const page = toPage(rows, limit, ({ at, item }) => ({ at, id: item.id }));
  const items = page.items.map(({ item, at, ...row }) => ({
    ...item,
    ...row,
    removal: at,
    keptUntil: keptUntil(row.removedAt, REMOVED_ITEM_DAYS),
  }));
  return { items, next: page.next };
}

export interface OldItem {
  itemId: string;
  courseId: string;
  organisationId: string;
}

/** What the clean-up may take. It is asked for the list, and again for each when it goes. */
const isOld = (db: Database | Transaction) =>
  and(sql`${courseItems.removedAt} < ${keptSince}`, notExists(startedBy(db)));

function oldOnes(db: Database, limit: number, after?: EnrolmentKey) {
  const { id, courseId, organisationId, removedAt } = courseItems;
  return db
    .select({ one: { itemId: id, courseId, organisationId }, id, at: timeText(sql`${removedAt}`) })
    .from(courseItems)
    .where(and(isOld(db), openOrganisation(organisationId), isAfter(removedAt, id, after)))
    .orderBy(asc(removedAt), asc(id))
    .limit(limit);
}

/**
 * Deletes what was taken out a month ago and nobody had started. One that somebody did stays
 * hidden, with their work. Safe on several servers at once. Answers how many went.
 */
export async function deleteOldItems(
  db: Database,
  onFailed: OnFailed<OldItem>,
  limit = A_RUN,
): Promise<number> {
  const remove = (one: OldItem) =>
    db.transaction(async (tx) => {
      // It can close since the list was read, and keeps everything then.
      if (!(await isHeldOpen(tx, one.organisationId))) {
        return false;
      }
      // Permanent course deletion locks the course before touching its pages and lessons.
      const [course] = await tx
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.id, one.courseId))
        .for('update', { skipLocked: true });
      if (!course) {
        return false;
      }
      const gone = await tx
        .delete(courseItems)
        .where(and(eq(courseItems.id, one.itemId), isOld(tx)))
        .returning({ pageId: courseItems.pageId });
      const pages = gone.flatMap(({ pageId }) => pageId ?? []);
      await pagesAreGone(tx, pages);
      return gone.length > 0;
    });
  const all = allOf((batch, after) => oldOnes(db, batch, after), limit);
  return oneByOne(all, remove, onFailed, limit);
}
