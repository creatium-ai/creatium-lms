import { and, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { CompanyLimitError } from '../company-limits.js';
import { courses } from '../schema.js';
import { holdAnyCategory, holdCategoriesAlone } from './category-lock.js';
import { categoriesInUse, filedAs } from './category-spelling.js';

/** How many a company can have. The lists and the picker show all of them at once. */
export const MAX_COURSE_CATEGORIES = 200;

type Names = readonly (string | null | undefined)[];

const key = sql`lower(${courses.category})`;
// Deleted courses count: each can come back with its category, and a rename reaches them too.
const ofCompany = (organisationId: string) =>
  and(eq(courses.organisationId, organisationId), isNotNull(courses.category));

/** How many of the names no course of the company has. */
async function countNew(tx: Transaction, organisationId: string, names: Names): Promise<number> {
  const given = names.filter(Boolean);
  if (given.length === 0) {
    return 0;
  }
  const { rows } = (await tx.execute(sql`
    select count(distinct lower(name))::int as count from unnest(${sql.param(given)}::text[]) name
    where not exists (
      select from ${courses} where ${ofCompany(organisationId)} and ${key} = lower(name)
    )`)) as unknown as { rows: { count: number }[] };
  return rows[0].count;
}

/**
 * For a save that says which categories it files courses under, if any. To be taken before any row,
 * as a rename does. One that adds a category has them alone, so that `requireRoom` counts what is
 * there; the others share them, and only a rename or a new category waits for those.
 *
 * Looked up while they are shared, as a rename may have come first. The share is then given back,
 * by going back to the savepoint: two who keep theirs and ask for all would wait for each other.
 *
 * Answers the names in their order, each as it is to be stored.
 */
export async function holdCategories(
  tx: Transaction,
  organisationId: string,
  names: Names,
): Promise<Names> {
  if (!names.some(Boolean)) {
    return names;
  }
  await tx.execute(sql`savepoint categories_shared`);
  await holdAnyCategory(tx, organisationId);
  const hasNew = (await countNew(tx, organisationId, names)) > 0;
  if (hasNew) {
    await tx.execute(sql`rollback to savepoint categories_shared`);
  }
  await tx.execute(sql`release savepoint categories_shared`);
  if (!hasNew) {
    return names;
  }
  await holdCategoriesAlone(tx, organisationId);
  const inUse = await categoriesInUse(tx, organisationId);
  return names.map((name) => name && filedAs(inUse, name));
}

/**
 * Throws when the names would give the company more categories than it can have. `moved`: the course
 * that is filed under them from now on, which may be the last one of the category it leaves. A
 * company that had more before there was a limit keeps them.
 */
export async function requireRoom(
  tx: Transaction,
  organisationId: string,
  names: Names,
  moved?: string,
): Promise<void> {
  if ((await countNew(tx, organisationId, names)) === 0) {
    return;
  }
  // Held already, unless the last course of the category left it, or was deleted for good, since
  // `holdCategories` looked. Only then can two who share wait for each other: Postgres ends one.
  await holdCategoriesAlone(tx, organisationId);
  const added = await countNew(tx, organisationId, names);
  const staying = moved === undefined ? undefined : ne(courses.id, moved);
  const [{ now, kept }] = await tx
    .select({
      now: sql<number>`count(distinct ${key})::int`,
      kept: sql<number>`(count(distinct ${key}) filter (where ${staying ?? sql`true`}))::int`,
    })
    .from(courses)
    .where(ofCompany(organisationId));
  if (kept + added > Math.max(now, MAX_COURSE_CATEGORIES)) {
    throw new CompanyLimitError('categories', MAX_COURSE_CATEGORIES);
  }
}
