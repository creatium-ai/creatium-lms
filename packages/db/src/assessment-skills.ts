import { and, eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { type NewCourseItem } from './courses/file/new-course.js';
import { notDeletedIn } from './courses/not-deleted.js';
import { assessmentSkills, skills } from './schema.js';

export interface Selection {
  skillIds?: string[];
}

// Qualify the outer table explicitly so the subquery never compares against its own id.
export const courseSkillIds = sql<string[]>`(
  select coalesce(json_agg(skill_id order by skill_id), '[]')
  from assessment_skills where course_item_id = course_items.id)`;

export const courseSkillNames = sql<string[]>`(
  select coalesce(json_agg(s.name order by s.name), '[]')
  from assessment_skills a join skills s on s.id = a.skill_id
  where a.course_item_id = course_items.id)`;

export const librarySkillIds = sql<string[]>`(
  select coalesce(json_agg(skill_id order by skill_id), '[]')
  from assessment_skills where library_item_id = library_items.id)`;

export const assessmentCount = sql<number>`(
  select count(*)::int from assessment_skills a
  left join course_items i on i.id = a.course_item_id
  left join courses c on c.id = i.course_id
  left join library_items l on l.id = a.library_item_id
  where a.skill_id = skills.id and (
    (i.activity = 'assessment' and i.removed_at is null and c.id is not null and ${notDeletedIn('c')})
    or (l.activity = 'assessment' and l.archived_at is null)))`;

interface Assessment extends Selection {
  kind: string;
  activity?: string | null;
}

const eligible = (item: Assessment) =>
  (item.kind === 'link' || item.kind === 'lti') && item.activity === 'assessment';

export function selected(item: Assessment): string[] {
  return eligible(item) ? [...new Set(item.skillIds?.map((id) => id.toLowerCase()))].sort() : [];
}

/** Hold the selected skills until their links are written, including when a skill is being removed. */
export async function haveSkills(tx: Transaction, organisationId: string, items: Assessment[]) {
  const ids = new Set(items.flatMap(selected));
  if (ids.size === 0) {
    return true;
  }
  const found = await tx
    .select({ id: skills.id })
    .from(skills)
    .where(and(eq(skills.organisationId, organisationId), inArray(skills.id, [...ids])))
    .for('key share');
  return found.length === ids.size;
}

export async function setLibrarySkills(
  tx: Transaction,
  organisationId: string,
  libraryItemId: string,
  content: Assessment,
) {
  await tx.delete(assessmentSkills).where(eq(assessmentSkills.libraryItemId, libraryItemId));
  const rows = selected(content).map((skillId) => ({ organisationId, libraryItemId, skillId }));
  if (rows.length) {
    await tx.insert(assessmentSkills).values(rows);
  }
}

/** Copies retain only skills that still exist in the destination company. */
export async function addCourseSkills(
  tx: Transaction,
  organisationId: string,
  items: (Assessment & { id: string })[],
) {
  const rows = items.flatMap((item) => selected(item).map((skill) => ({ item: item.id, skill })));
  if (rows.length) {
    await tx.execute(sql`
      insert into assessment_skills (organisation_id, course_item_id, skill_id)
      select s.organisation_id, a.item, s.id
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as a(item uuid, skill uuid)
      join skills s on s.id = a.skill and s.organisation_id = ${organisationId}
    `);
  }
}

/** Portable files name skills. Never create a new one or borrow another company's id. */
export async function importCourseSkills(
  tx: Transaction,
  organisationId: string,
  items: NewCourseItem[],
) {
  const rows = items.flatMap(({ id, content }) =>
    eligible(content) ? (content.skillNames ?? []).map((name) => ({ item: id, name })) : [],
  );
  if (rows.length) {
    await tx.execute(sql`
      insert into assessment_skills (organisation_id, course_item_id, skill_id)
      select distinct s.organisation_id, a.item, s.id
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as a(item uuid, name text)
      join skills s on lower(s.name) = lower(a.name) and s.organisation_id = ${organisationId}
    `);
  }
}
