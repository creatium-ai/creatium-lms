import { and, eq, isNotNull, ne, or, sql } from 'drizzle-orm';
import {
  jobRoles as jobs,
  learnerProfiles as profiles,
  learnerSkillLevels as levels,
  roleSkillTargets as goals,
  skills,
  users,
} from './schema.js';
import type { Database } from './sign-in.js';

type Page = { limit: number; offset: number };
const title = { id: jobs.id, name: jobs.name, source: jobs.source };
const asTitle = (row: Pick<typeof jobs.$inferSelect, 'id' | 'name' | 'source'>) => ({
  id: row.id,
  name: row.name,
  manual: row.source === 'manual',
});

export async function readJob(
  db: Database,
  org: string,
  id: string,
  page: Page,
  maxTargets: number,
) {
  const [job] = await db
    .select(title)
    .from(jobs)
    .where(and(eq(jobs.organisationId, org), eq(jobs.id, id)));
  if (!job) {
    return null;
  }
  const targets = await db
    .select({ skillId: skills.id, name: skills.name, targetLevel: goals.targetLevel })
    .from(goals)
    .innerJoin(skills, and(eq(skills.id, goals.skillId), eq(skills.organisationId, org)))
    .where(and(eq(goals.organisationId, org), eq(goals.jobRoleId, id)))
    .orderBy(skills.name, skills.id)
    .limit(maxTargets + 1);
  if (targets.length > maxTargets) {
    return 'too_many' as const;
  }
  const own = and(eq(profiles.organisationId, org), eq(profiles.jobRoleId, id));
  const name = sql<string>`coalesce(${users.displayName},${users.email})`;
  const people = await db
    .select({ id: users.id, name })
    .from(profiles)
    .innerJoin(users, and(eq(users.id, profiles.userId), eq(users.organisationId, org)))
    .where(own)
    .orderBy(name, users.id)
    .limit(page.limit)
    .offset(page.offset);
  return { ...asTitle(job), targets, people, peopleCount: await db.$count(profiles, own) };
}

export async function readPersonJob(
  db: Database,
  org: string,
  id: string,
  page: Page,
  canManage = false,
) {
  const [person] = await db
    .select({ id: users.id, title })
    .from(users)
    .leftJoin(profiles, and(eq(profiles.userId, users.id), eq(profiles.organisationId, org)))
    .leftJoin(jobs, and(eq(jobs.id, profiles.jobRoleId), eq(jobs.organisationId, org)))
    .where(
      and(
        eq(users.id, id),
        eq(users.organisationId, org),
        canManage ? undefined : ne(users.status, 'deactivated'),
      ),
    );
  if (!person) {
    return null;
  }
  const job = person.title;
  const rows = await standings(db, org, id, page, job?.id);
  return {
    title: job ? asTitle(job) : null,
    skills: rows.slice(0, page.limit),
    more: rows.length > page.limit,
  };
}
function standings(db: Database, org: string, id: string, page: Page, job?: string) {
  return db
    .select({
      skillId: skills.id,
      name: skills.name,
      level: levels.level,
      target: goals.targetLevel,
    })
    .from(skills)
    .leftJoin(
      levels,
      and(eq(levels.skillId, skills.id), eq(levels.organisationId, org), eq(levels.userId, id)),
    )
    .leftJoin(
      goals,
      job
        ? and(eq(goals.skillId, skills.id), eq(goals.organisationId, org), eq(goals.jobRoleId, job))
        : sql`false`,
    )
    .where(
      and(
        eq(skills.organisationId, org),
        or(isNotNull(levels.level), isNotNull(goals.targetLevel)),
      ),
    )
    .orderBy(skills.name, skills.id)
    .limit(page.limit + 1)
    .offset(page.offset);
}
