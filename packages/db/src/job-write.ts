import { and, eq, inArray } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from './audit.js';
import {
  jobRoles as jobs,
  learnerProfiles as profiles,
  roleSkillTargets as goals,
  skills,
  users,
} from './schema.js';
import type { Database } from './sign-in.js';

type Target = { skillId: string; targetLevel: number };
type Change = { expected: Target[]; targets: Target[] };
type Result = 'saved' | 'not_found' | 'changed' | 'synced' | 'missing_skill';

function same(rows: Target[], next: Target[]): boolean {
  const levels = new Map(rows.map((row) => [row.skillId, row.targetLevel]));
  return (
    rows.length === next.length && next.every((row) => levels.get(row.skillId) === row.targetLevel)
  );
}

async function lockSkills(tx: Transaction, org: string, { expected, targets }: Change) {
  const ids = [...new Set([...expected, ...targets].map((row) => row.skillId))];
  if (!ids.length) {
    return true;
  }
  const rows = await tx
    .select({ id: skills.id })
    .from(skills)
    .where(and(eq(skills.organisationId, org), inArray(skills.id, ids)))
    .orderBy(skills.id)
    .for('share');
  return rows.length === ids.length;
}

export function saveJobTargets(db: Database, actor: AuditActor, jobRoleId: string, change: Change) {
  const { organisationId } = actor;
  const { expected, targets } = change;
  return db.transaction<Result>(async (tx) => {
    // Serialize even the first edit when there are no targets to lock.
    const [job] = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.organisationId, organisationId), eq(jobs.id, jobRoleId)))
      .for('update');
    if (!job) {
      return 'not_found';
    }
    if (!(await lockSkills(tx, organisationId, change))) {
      return 'missing_skill';
    }
    const own = and(eq(goals.organisationId, organisationId), eq(goals.jobRoleId, jobRoleId));
    const rows = await tx.select().from(goals).where(own).for('update');
    if (same(rows, targets)) {
      return 'saved';
    }
    if (!same(rows, expected)) {
      return 'changed';
    }
    await replaceTargets(tx, organisationId, jobRoleId, targets);
    await recordAudit(tx, actor, {
      action: 'job_role.targets_updated',
      targetId: jobRoleId,
      details: {},
    });
    return 'saved';
  });
}

async function replaceTargets(
  tx: Transaction,
  organisationId: string,
  jobRoleId: string,
  targets: Target[],
) {
  await tx
    .delete(goals)
    .where(and(eq(goals.organisationId, organisationId), eq(goals.jobRoleId, jobRoleId)));
  if (targets.length) {
    const rows = targets.map(({ skillId, targetLevel }) => ({
      organisationId,
      jobRoleId,
      skillId,
      targetLevel,
    }));
    await tx.insert(goals).values(rows);
  }
}

async function manualTitles(
  tx: Transaction,
  org: string,
  current: string | null,
  next: string | null,
): Promise<Result> {
  const ids = [...new Set([current, next].filter((id) => id !== null))];
  if (!ids.length) {
    return 'saved';
  }
  const rows = await tx
    .select({ source: jobs.source })
    .from(jobs)
    .where(and(eq(jobs.organisationId, org), inArray(jobs.id, ids)))
    .orderBy(jobs.id)
    .for('share');
  if (rows.length !== ids.length) {
    return 'not_found';
  }
  return rows.every((row) => row.source === 'manual') ? 'saved' : 'synced';
}

export function setJobTitle(
  db: Database,
  actor: AuditActor,
  userId: string,
  jobRoleId: string | null,
) {
  const { organisationId } = actor;
  return db.transaction<Result>(async (tx) => {
    const [person] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organisationId, organisationId), eq(users.id, userId)))
      .for('update');
    if (!person) {
      return 'not_found';
    }
    const own = and(eq(profiles.organisationId, organisationId), eq(profiles.userId, userId));
    const [profile] = await tx.select().from(profiles).where(own).for('update');
    const current = profile?.jobRoleId ?? null;
    const allowed = await manualTitles(tx, organisationId, current, jobRoleId);
    if (allowed !== 'saved' || current === jobRoleId) {
      return allowed;
    }
    if (profile) {
      await tx.update(profiles).set({ jobRoleId }).where(own);
    } else {
      await tx.insert(profiles).values({ organisationId, userId, jobRoleId });
    }
    await recordAudit(tx, actor, {
      action: 'person.job_title_changed',
      targetId: userId,
      details: {},
    });
    return 'saved';
  });
}
