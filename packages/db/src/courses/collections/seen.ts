import { and, isNotNull, sql } from 'drizzle-orm';
import { collectionEntries, enrolments, type GroupModeName } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { groupsSeen, isShared, type SeenGroup } from '../groups/together.js';
import { type OpenCollection } from './standing.js';

/** How groups do it, where that is for the reader to know, and whose entries there are to see. */
export interface EntryGroups {
  mode: GroupModeName;
  items: SeenGroup[];
}

/** Where nobody reads what others add, the groups change nothing and are not spoken of. */
export async function groupsFor(
  db: Database,
  open: OpenCollection,
  userId: string,
): Promise<{ groups?: EntryGroups }> {
  const { groupMode: mode, form } = open;
  return mode === null || form.seenBy !== 'everyone'
    ? {}
    : { groups: { mode, items: await groupsSeen(db, open, userId) } };
}

/** What others let the caller read: what was let in, and where groups part them only some of it. */
export const shared = (open: OpenCollection, userId: string) =>
  open.form.seenBy === 'everyone'
    ? and(isNotNull(collectionEntries.approvedAt), isShared(open, userId, enrolments.userId))
    : sql`false`;
