import { and, eq, inArray, sql } from 'drizzle-orm';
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
    await applyTargets(tx, organisationId, jobRoleId, change);
    await recordAudit(tx, actor, {
      action: 'job_role.targets_updated',
      targetId: jobRoleId,
      details: {},
    });
    return 'saved';
  });
}

async function removeTargets(tx: Transaction, org: string, job: string, ids: string[]) {
  const removed = await tx
    .delete(goals)
    .where(
      and(eq(goals.organisationId, org), eq(goals.jobRoleId, job), inArray(goals.skillId, ids)),
    )
    .returning({ updatedAt: goals.updatedAt });
  // Keep the latest change visible to learners even after the last target is gone.
  const latest = new Date(Math.max(...removed.map((row) => row.updatedAt.getTime())));
  const updatedAt = sql`greatest(clock_timestamp(), ${jobs.updatedAt}, ${latest.toISOString()}::timestamptz)`;
  await tx
    .update(jobs)
    .set({ updatedAt })
    .where(and(eq(jobs.organisationId, org), eq(jobs.id, job)));
}

async function applyTargets(
  tx: Transaction,
  organisationId: string,
  jobRoleId: string,
  { expected, targets }: Change,
) {
  const own = and(eq(goals.organisationId, organisationId), eq(goals.jobRoleId, jobRoleId));
  const before = new Map(expected.map((row) => [row.skillId, row.targetLevel]));
  const after = new Set(targets.map((row) => row.skillId));
  const removed = [...before.keys()].filter((id) => !after.has(id));
  if (removed.length) {
    await removeTargets(tx, organisationId, jobRoleId, removed);
  }
  const changed = targets.filter(
    (row) => before.has(row.skillId) && before.get(row.skillId) !== row.targetLevel,
  );
  for (const targetLevel of new Set(changed.map((row) => row.targetLevel))) {
    const ids = changed.filter((row) => row.targetLevel === targetLevel).map((row) => row.skillId);
    await tx
      .update(goals)
      .set({ targetLevel })
      .where(and(own, inArray(goals.skillId, ids)));
  }
  const added = targets.filter((row) => !before.has(row.skillId));
  if (added.length) {
    await tx.insert(goals).values(
      added.map(({ skillId, targetLevel }) => ({
        organisationId,
        jobRoleId,
        skillId,
        targetLevel,
      })),
    );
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

async function lockPerson(tx: Transaction, organisationId: string, userId: string) {
  const [person] = await tx
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), eq(users.id, userId)))
    .for('update');
  return person;
}

export function setJobTitle(
  db: Database,
  actor: AuditActor,
  userId: string,
  jobRoleId: string | null,
  expectedJobRoleId: string | null,
) {
  const { organisationId } = actor;
  return db.transaction<Result>(async (tx) => {
    const person = await lockPerson(tx, organisationId, userId);
    if (!person || (jobRoleId !== null && person.status === 'deactivated')) {
      return 'not_found';
    }
    const own = and(eq(profiles.organisationId, organisationId), eq(profiles.userId, userId));
    const [profile] = await tx.select().from(profiles).where(own).for('update');
    const current = profile?.jobRoleId ?? null;
    if (current !== expectedJobRoleId) {
      return 'changed';
    }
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
