import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from './audit.js';
import { constraintOf, sqlStateOf, SQLSTATE } from './groups/failures.js';
import { jobRoles, learnerProfiles, roleSkillTargets } from './schema.js';
import type { Database } from './sign-in.js';

const { organisationId: owner, id, name, source } = jobRoles;
const fields = { id, name, manual: sql<boolean>`${source} = 'manual'` };
type Position = { id: string; name: string };
type Title = Position & { manual: boolean };

export async function listJobRoles(
  db: Database,
  organisationId: string,
  limit: number,
  after?: Position,
): Promise<{
  items: (Title & { skillCount: number; peopleCount: number })[];
  next: Position | null;
}> {
  const key = sql`lower(${name})`;
  const beyond = after && sql`(${key}, ${id}) > (lower(${after.name}), ${after.id})`;
  const rows = await db
    .select({
      ...fields,
      skillCount: db.$count(
        roleSkillTargets,
        and(
          eq(roleSkillTargets.organisationId, organisationId),
          eq(roleSkillTargets.jobRoleId, id),
        ),
      ),
      peopleCount: db.$count(
        learnerProfiles,
        and(eq(learnerProfiles.organisationId, organisationId), eq(learnerProfiles.jobRoleId, id)),
      ),
    })
    .from(jobRoles)
    .where(and(eq(owner, organisationId), beyond))
    .orderBy(key, id)
    .limit(limit + 1);
  const last = rows[limit - 1];
  return {
    items: rows.slice(0, limit),
    next: rows.length > limit ? { id: last.id, name: last.name } : null,
  };
}

async function createTitle(tx: Transaction, actor: AuditActor, title: string): Promise<Title> {
  const [created] = await tx
    .insert(jobRoles)
    .values({ organisationId: actor.organisationId, name: title })
    .returning(fields);
  await recordAudit(tx, actor, { action: 'job_role.created', targetId: created.id, details: {} });
  return created;
}

type Saved = Title | { refused: 'not_found' | 'synced' | 'name_taken' | 'changed' };

async function renameTitle(
  tx: Transaction,
  actor: AuditActor,
  title: string,
  previous: Position,
): Promise<Saved> {
  const own = and(eq(owner, actor.organisationId), eq(id, previous.id));
  const [current] = await tx.select(fields).from(jobRoles).where(own).for('update');
  if (!current) {
    return { refused: 'not_found' };
  }
  if (!current.manual) {
    return { refused: 'synced' };
  }
  // A retry after a lost response has the old name, but the locked row is already up to date.
  if (current.name === title) {
    return current;
  }
  if (current.name !== previous.name) {
    return { refused: 'changed' };
  }
  const [renamed] = await tx.update(jobRoles).set({ name: title }).where(own).returning(fields);
  await recordAudit(tx, actor, { action: 'job_role.renamed', targetId: previous.id, details: {} });
  return renamed;
}

export async function saveJobRole(
  db: Database,
  actor: AuditActor,
  title: string,
  previous?: Position,
): Promise<Saved> {
  try {
    return await db.transaction<Saved>((tx) =>
      previous ? renameTitle(tx, actor, title, previous) : createTitle(tx, actor, title),
    );
  } catch (error) {
    if (
      sqlStateOf(error) === SQLSTATE.unique &&
      constraintOf(error) === 'job_roles_org_lower_name'
    ) {
      return { refused: 'name_taken' };
    }
    throw error;
  }
}
