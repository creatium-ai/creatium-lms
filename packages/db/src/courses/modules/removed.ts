import { and, asc, desc, eq, exists, isNotNull, notExists, or, sql } from 'drizzle-orm';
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
import { isAt } from '../played.js';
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
  db.select({ id: attempts.id }).from(attempts).where(isAt(courseItems.id));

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

const expired = sql`${courseItems.removedAt} < ${keptSince}`;
const hasMedia = or(isNotNull(courseItems.fileId), isNotNull(courseItems.videoId));

function oldOnes(db: Database, limit: number, after?: EnrolmentKey) {
  const { id, courseId, organisationId, removedAt } = courseItems;
  return db
    .select({ one: { itemId: id, courseId, organisationId }, id, at: timeText(sql`${removedAt}`) })
    .from(courseItems)
    .where(
      and(
        expired,
        or(notExists(startedBy(db)), hasMedia),
        openOrganisation(organisationId),
        isAfter(removedAt, id, after),
      ),
    )
    .orderBy(asc(removedAt), asc(id))
    .limit(limit);
}

async function cleanOne(tx: Transaction, one: OldItem) {
  if (!(await isHeldOpen(tx, one.organisationId))) {
    return;
  }
  // Restore and permanent course deletion both hold the course before changing its items.
  const [course] = await tx
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.id, one.courseId))
    .for('update', { skipLocked: true });
  if (!course) {
    return;
  }
  const named = and(eq(courseItems.id, one.itemId), expired);
  const gone = await tx
    .delete(courseItems)
    .where(and(named, notExists(startedBy(tx))))
    .returning({ pageId: courseItems.pageId });
  if (gone.length) {
    await pagesAreGone(
      tx,
      gone.flatMap(({ pageId }) => pageId ?? []),
    );
    return 'deleted' as const;
  }
  const released = await tx
    .update(courseItems)
    .set({ fileId: null, moreFileIds: [], videoId: null })
    .where(and(named, exists(startedBy(tx)), hasMedia))
    .returning({ id: courseItems.id });
  return released.length ? ('released' as const) : undefined;
}

/** After the restore window, delete unused lessons and release media from lessons with attempts. */
export async function cleanOldItems(db: Database, onFailed: OnFailed<OldItem>, limit = A_RUN) {
  const outcome = { deleted: 0, released: 0 };
  if (limit <= 0) {
    return outcome;
  }
  const all = allOf((batch, after) => oldOnes(db, batch, after), limit);
  await oneByOne(
    all,
    async (one) => {
      const cleaned = await db.transaction((tx) => cleanOne(tx, one));
      if (!cleaned) {
        return false;
      }
      outcome[cleaned] += 1;
      return true;
    },
    onFailed,
    limit,
  );
  return outcome;
}

/** Counts the lessons that were permanently deleted. */
export async function deleteOldItems(db: Database, onFailed: OnFailed<OldItem>, limit = A_RUN) {
  return (await cleanOldItems(db, onFailed, limit)).deleted;
}
