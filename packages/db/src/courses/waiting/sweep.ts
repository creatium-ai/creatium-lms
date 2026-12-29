import { and } from 'drizzle-orm';
import { openOrganisation } from '../../company-access.js';
import { waitingCourseChanges } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { isOver } from './rows.js';

/** Removes the changes whose time is over. A company that closed stays as it is. */
export async function sweepWaitingChanges(db: Database): Promise<number> {
  const gone = await db
    .delete(waitingCourseChanges)
    .where(and(isOver, openOrganisation(waitingCourseChanges.organisationId)))
    .returning({ id: waitingCourseChanges.id });
  return gone.length;
}
