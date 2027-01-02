import { and, eq, sql } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { changeByHand } from '../change-by-hand.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { courseBackups as backups } from '../schema.js';
import { type Database } from '../sign-in.js';
import { isKept } from './files.js';

/**
 * Takes one file away at once: nobody finds it any more, and it no longer counts. The clean-up
 * removes its bytes from storage, as it does for one that a newer file replaced.
 */
export const deleteCourseBackup = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'deleted' | 'not_found' | 'not_allowed'> =>
  changeByHand(db, async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    // A file that is just being kept may replace the same one.
    await holdOpenCompany(tx, organisationId, 'no key update');
    const [gone] = await tx
      .update(backups)
      .set({ replacedAt: sql`now()` })
      .where(and(eq(backups.id, id), eq(backups.organisationId, organisationId), isKept))
      .returning({ courseId: backups.courseId, name: backups.title });
    if (!gone) {
      return 'not_found';
    }
    const { courseId: targetId, name } = gone;
    await recordAudit(tx, actor, { action: 'course.backup_deleted', targetId, details: { name } });
    return 'deleted';
  });
