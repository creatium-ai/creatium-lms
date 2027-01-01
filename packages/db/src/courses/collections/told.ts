import { type Database } from '../../sign-in.js';
import { groupsSeen } from '../groups/together.js';
import { type CollectionForm } from './rows.js';
import { type OpenCollection } from './standing.js';

/** Who would read an entry, as the caller was told while writing. The lesson can say more since. */
export interface Told {
  seenBy?: CollectionForm['seenBy'];
  /** The set of groups, when no other group would read it. Null for a set that is gone. */
  ownGroupIn?: string | null;
}

/** Written for the authors alone, by the form as it is now or as the writer saw it. */
export const isForAuthors = ({ form }: OpenCollection, { seenBy }: Told): boolean =>
  [form.seenBy, seenBy].includes('authors');

const inSet = (ownGroupSetId: string | null) => ({ ownGroup: true, ownGroupSetId });

/**
 * What an entry keeps when it is for one group alone: as the writer saw it, or else as the lesson is
 * now. Somebody without a group is told that nobody else reads it, also where groups look at each
 * other's. Nothing where others may read it.
 */
export async function ownGroupOf(
  db: Database,
  open: OpenCollection,
  { ownGroupIn, userId }: Told & { userId: string },
): Promise<Partial<ReturnType<typeof inSet>>> {
  if (ownGroupIn !== undefined) {
    return inSet(ownGroupIn);
  }
  if (open.groupMode === null) {
    return {};
  }
  const isAlone = open.groupMode === 'apart' || (await groupsSeen(db, open, userId)).length === 0;
  return isAlone ? inSet(open.groupSetId) : {};
}
