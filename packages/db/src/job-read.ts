import { and, eq, isNotNull, ne, or, sql } from 'drizzle-orm';
import {
  jobRoles as jobs,
  learnerProfiles as profiles,
  learnerSkillLevels as levels,
  roleSkillTargets as goals,
  skills,
  users,
} from './schema.js';
import { nameAfter, type PersonPosition } from './org-unit-people.js';
import type { UnitCursor } from './org-units-read.js';
import type { Database } from './sign-in.js';

type Page = { limit: number; after?: UnitCursor };
type JobPage = { limit: number; after?: PersonPosition; afterTarget?: UnitCursor };
const skillName = sql`lower(${skills.name})`;
function afterSkill(after?: UnitCursor) {
  return after && sql`(${skillName}, ${skills.id}) > (lower(${after.name}), ${after.id})`;
}

function skillPage<T extends { skillId: string; name: string }>(rows: T[], limit: number) {
  const last = rows[limit - 1];
  const next = rows.length > limit ? { name: last.name, id: last.skillId } : null;
  return { items: rows.slice(0, limit), next };
}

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
  page: JobPage,
  targetLimit: number,
) {
  const [job] = await db
    .select(title)
    .from(jobs)
    .where(and(eq(jobs.organisationId, org), eq(jobs.id, id)));
  if (!job) {
    return null;
  }
  const targets = await targetPage(db, org, id, targetLimit, page.afterTarget);
  const members = await peoplePage(db, org, id, page);
  return { ...asTitle(job), targets: targets.items, nextTarget: targets.next, ...members };
}

async function targetPage(
  db: Database,
  org: string,
  id: string,
  limit: number,
  after?: UnitCursor,
) {
  const rows = await db
    .select({ skillId: skills.id, name: skills.name, targetLevel: goals.targetLevel })
    .from(goals)
    .innerJoin(skills, and(eq(skills.id, goals.skillId), eq(skills.organisationId, org)))
    .where(and(eq(goals.organisationId, org), eq(goals.jobRoleId, id), afterSkill(after)))
    .orderBy(skillName, skills.id)
    .limit(limit + 1);
  return skillPage(rows, limit);
}

async function peoplePage(db: Database, org: string, id: string, { limit, after }: JobPage) {
  const own = and(eq(profiles.organisationId, org), eq(profiles.jobRoleId, id));
  const name = sql<string>`coalesce(${users.displayName},${users.email})`;
  const beyond = after && sql`(${name}, ${users.id}) > (${nameAfter(org, after)}, ${after.id})`;
  const rows = await db
    .select({ id: users.id, name })
    .from(profiles)
    .innerJoin(users, and(eq(users.id, profiles.userId), eq(users.organisationId, org)))
    .where(and(own, beyond))
    .orderBy(name, users.id)
    .limit(limit + 1);
  return {
    people: rows.slice(0, limit),
    next: rows.length > limit ? rows[limit - 1] : null,
    peopleCount: await db.$count(profiles, own),
  };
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
  const { items, next } = skillPage(await standings(db, org, id, page, job?.id), page.limit);
  return {
    title: job ? asTitle(job) : null,
    skills: items,
    next,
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
        afterSkill(page.after),
        or(isNotNull(levels.level), isNotNull(goals.targetLevel)),
      ),
    )
    .orderBy(skillName, skills.id)
    .limit(page.limit + 1);
}
