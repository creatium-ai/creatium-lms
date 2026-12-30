import { and, eq } from 'drizzle-orm';
import { recordAudit, type AuditActor } from './audit.js';
import { jobRoles, learnerProfiles, roleSkillTargets } from './schema.js';
import type { Database } from './sign-in.js';

export type JobDeleted =
  | { deleted: true }
  | { refused: 'not_found' | 'synced' }
  /** `people` have it, those who are deactivated too. */
  | { refused: 'in_use'; people: number };

/**
 * Deletes a job title made by hand that nobody has, with the skill levels it asks for. Nobody
 * loses a title by this: while someone has it, it is refused with how many do.
 */
export function deleteJobRole(db: Database, actor: AuditActor, id: string): Promise<JobDeleted> {
  const { organisationId } = actor;
  const own = and(eq(jobRoles.id, id), eq(jobRoles.organisationId, organisationId));
  return db.transaction<JobDeleted>(async (tx) => {
    // Locked before counting: who is given it at this moment waits, then finds no title.
    const [job] = await tx
      .select({ name: jobRoles.name, source: jobRoles.source })
      .from(jobRoles)
      .where(own)
      .for('update');
    if (!job) {
      return { refused: 'not_found' };
    }
    if (job.source !== 'manual') {
      return { refused: 'synced' };
    }
    const people = await tx.$count(
      learnerProfiles,
      and(eq(learnerProfiles.organisationId, organisationId), eq(learnerProfiles.jobRoleId, id)),
    );
    if (people > 0) {
      return { refused: 'in_use', people };
    }
    await tx
      .delete(roleSkillTargets)
      .where(
        and(
          eq(roleSkillTargets.organisationId, organisationId),
          eq(roleSkillTargets.jobRoleId, id),
        ),
      );
    await tx.delete(jobRoles).where(own);
    const details = { name: job.name };
    await recordAudit(tx, actor, { action: 'job_role.deleted', targetId: id, details });
    return { deleted: true };
  });
}
