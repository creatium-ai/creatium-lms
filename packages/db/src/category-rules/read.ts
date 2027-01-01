import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { toPage, type Page } from '../courses/paging.js';
import { timeText } from '../courses/raw.js';
import { type RuleKey } from '../enrolment-rules/types.js';
import { dueOf } from '../learning-paths/assignment-read.js';
import { categoryRules, groups, orgUnits } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CategoryRuleRecord } from './types.js';

interface NamedRow {
  rule: typeof categoryRules.$inferSelect;
  groupName: string | null;
  unitName: string | null;
  courses: number;
}

function targetOf({ rule, groupName, unitName }: NamedRow): CategoryRuleRecord['target'] {
  if (rule.groupId !== null) {
    return { kind: 'group', groupId: rule.groupId, name: groupName ?? '' };
  }
  if (rule.orgUnitId !== null) {
    const { orgUnitId, includeDescendants } = rule;
    return { kind: 'unit', orgUnitId, includeDescendants, name: unitName ?? '' };
  }
  return { kind: 'organisation' };
}

const toRule = (row: NamedRow): CategoryRuleRecord => ({
  id: row.rule.id,
  category: row.rule.category,
  target: targetOf(row),
  due: dueOf(row.rule),
  courses: row.courses,
  createdAt: row.rule.createdAt,
});

const namedRules = (db: Database, where: SQL | undefined) =>
  db
    .select({
      rule: categoryRules,
      groupName: groups.name,
      unitName: orgUnits.name,
      courses: sql<number>`(select count(*)::int from courses c
        where c.organisation_id = ${categoryRules.organisationId} and c.published
          and c.deleted_at is null and lower(c.category) = lower(${categoryRules.category}))`,
      at: timeText(sql`${categoryRules.createdAt}`),
    })
    .from(categoryRules)
    .leftJoin(groups, eq(groups.id, categoryRules.groupId))
    .leftJoin(orgUnits, eq(orgUnits.id, categoryRules.orgUnitId))
    .where(where);

export async function findCategoryRule(
  db: Database,
  where: SQL | undefined,
): Promise<CategoryRuleRecord | undefined> {
  const [row] = await namedRules(db, where);
  return row && toRule(row);
}

export interface CategoryRuleList {
  organisationId: string;
  after?: RuleKey;
  limit: number;
}

/** The rules of every category of the company, oldest first. */
export async function listCategoryRules(
  db: Database,
  { organisationId, after, limit }: CategoryRuleList,
): Promise<Page<CategoryRuleRecord, RuleKey>> {
  const { createdAt, id } = categoryRules;
  const beyond = after
    ? sql`(${createdAt}, ${id}) > (${after.at}::timestamptz, ${after.id}::uuid)`
    : undefined;
  const rows = await namedRules(db, and(eq(categoryRules.organisationId, organisationId), beyond))
    .orderBy(asc(createdAt), asc(id))
    .limit(limit + 1);
  const page = toPage(rows, limit, (row) => ({ at: row.at, id: row.rule.id }));
  return { items: page.items.map(toRule), next: page.next };
}
