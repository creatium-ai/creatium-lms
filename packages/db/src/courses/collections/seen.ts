import { and, eq, isNotNull, or, sql } from 'drizzle-orm';
import { collectionEntries, enrolments, type GroupModeName } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { groupsSeen, isShared, type SeenGroup, shareGroup } from '../groups/together.js';
import { type OpenCollection } from './standing.js';

/** How groups do it, where that is for the reader to know, and whose entries there are to see. */
export interface EntryGroups {
  mode: GroupModeName;
  /** Null for a set that is gone. */
  setId: string | null;
  items: SeenGroup[];
}

/** Where nobody reads what others add, the groups change nothing and are not spoken of. */
export async function groupsFor(
  db: Database,
  open: OpenCollection,
  userId: string,
): Promise<{ groups?: EntryGroups }> {
  const { groupMode: mode, groupSetId: setId, form } = open;
  return mode === null || form.seenBy !== 'everyone'
    ? {}
    : { groups: { mode, setId, items: await groupsSeen(db, open, userId) } };
}

/**
 * What others let the caller read: what was let in, never what was written for the authors alone,
 * and where groups part people only what those the caller shares with wrote. What was written for
 * one group alone stays with it, whatever the lesson says now.
 */
export const shared = (open: OpenCollection, userId: string) =>
  open.form.seenBy === 'everyone'
    ? and(
        isNotNull(collectionEntries.approvedAt),
        eq(collectionEntries.onlyAuthors, false),
        isShared(open, userId, enrolments.userId),
        or(
          eq(collectionEntries.ownGroup, false),
          shareGroup(collectionEntries.ownGroupSetId, userId, enrolments.userId),
        ),
      )
    : sql`false`;
