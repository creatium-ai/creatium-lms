import { and, eq, sql } from 'drizzle-orm';
import { assessmentCount } from './assessment-skills.js';
import { recordAudit, type AuditActor } from './audit.js';
import { changeByHand } from './change-by-hand.js';
import { faultOf } from './db-fault.js';
import { skills, roleSkillTargets } from './schema.js';
import { type Database } from './sign-in.js';

const fields = { id: skills.id, name: skills.name };
interface SkillRow {
  id: string;
  name: string;
}

export async function listSkills(
  db: Database,
  organisationId: string,
  limit: number,
  after?: SkillRow,
): Promise<{
  items: (SkillRow & { titleCount: number; assessmentCount: number })[];
  next: SkillRow | null;
}> {
  const key = sql`lower(${skills.name})`;
  const items = await db
    .select({
      ...fields,
      assessmentCount,
      titleCount: db.$count(
        roleSkillTargets,
        and(
          eq(roleSkillTargets.organisationId, organisationId),
          eq(roleSkillTargets.skillId, skills.id),
        ),
      ),
    })
    .from(skills)
    .where(
      and(
        eq(skills.organisationId, organisationId),
        after && sql`(${key}, ${skills.id}) > (lower(${after.name}), ${after.id})`,
      ),
    )
    .orderBy(key, skills.id)
    .limit(limit + 1);
  const more = items.length > limit;
  return {
    items: items.slice(0, limit),
    next: more ? { id: items[limit - 1].id, name: items[limit - 1].name } : null,
  };
}

export type SkillResult = SkillRow | 'not_found' | 'name_taken';

export async function saveSkill(
  db: Database,
  actor: AuditActor,
  name: string,
  id?: string,
): Promise<SkillResult> {
  const { organisationId } = actor;
  try {
    return await changeByHand(db, async (tx) => {
      if (id === undefined) {
        const [row] = await tx.insert(skills).values({ organisationId, name }).returning(fields);
        await recordAudit(tx, actor, { action: 'skill.created', targetId: row.id, details: {} });
        return row;
      }

      const match = and(eq(skills.organisationId, organisationId), eq(skills.id, id));
      const [current] = await tx.select(fields).from(skills).where(match).for('update');
      if (!current || current.name === name) {
        return current ?? 'not_found';
      }
      // Keep the id referenced by learner levels and job targets.
      const [row] = await tx.update(skills).set({ name }).where(match).returning(fields);
      await recordAudit(tx, actor, { action: 'skill.renamed', targetId: id, details: {} });
      return row;
    });
  } catch (error) {
    if (faultOf(error).constraint === 'skills_org_lower_name') {
      return 'name_taken';
    }
    throw error;
  }
}
