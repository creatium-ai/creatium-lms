import { and, eq, inArray } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { courseItems, courseModules, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { holdCategories, requireRoom } from './category-limit.js';
import { type LinkedCourse, rowsOf } from './linked-modules.js';
import { notDeleted } from './not-deleted.js';
import { sameText } from './same-text.js';
import { inSmallLetters, sameId } from '../same-id.js';

/** A title of the file that courses of the company have already, and how many of them do. */
export interface TitleHere {
  title: string;
  courses: number;
}

export interface DraftImport {
  /** Stands for this one import: the same key makes the same courses, so it makes them once. */
  key: string;
  /** No two have the same title. */
  courses: readonly LinkedCourse[];
  /** Whether the titles that are here now are as they were when the caller was told of them. */
  isSeen: (here: TitleHere[]) => boolean;
}

/**
 * `already_made`: courses of this import are here, however they were changed since. `changed_since`:
 * a course with one of the titles came or went after the check. `busy`: something else held the company for too long.
 */
export type DraftImportResult =
  | { status: 'made'; ids: string[] }
  | { status: 'already_made'; courses: number }
  | { status: 'not_allowed' | 'changed_since' | 'busy' };

/** Which of these titles a course of the company has, in the order given. See `sameText`. */
export async function titlesHere(
  db: Database | Transaction,
  organisationId: string,
  titles: readonly string[],
): Promise<TitleHere[]> {
  const rows = await db
    .select({ title: courses.title })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), notDeleted));
  const count = new Map<string, number>();
  for (const { title } of rows) {
    const key = sameText(title);
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return titles.flatMap((title) => {
    const found = count.get(sameText(title));
    return found === undefined ? [] : [{ title, courses: found }];
  });
}

type Draft = LinkedCourse & { id: string };

async function write(tx: Transaction, actor: PeopleActor, drafts: readonly Draft[]) {
  const { organisationId } = actor;
  await tx.insert(courses).values(
    drafts.map(({ id, title, description, category, objectives }) => ({
      ...{ id, organisationId, title, description, category, objectives },
      hasModules: true,
    })),
  );
  const rows = drafts.map(({ id: courseId, modules }) =>
    rowsOf({ organisationId, courseId }, modules),
  );
  await tx.insert(courseModules).values(rows.flatMap(({ modules }) => modules));
  await tx.insert(courseItems).values(rows.flatMap(({ items }) => items.map(({ row }) => row)));
  await recordAudit(
    tx,
    actor,
    drafts.map(({ id }) => ({ action: 'course.created', targetId: id, details: {} })),
  );
}

async function importAll(
  tx: Transaction,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { key, courses: asked, isSeen }: DraftImport,
): Promise<DraftImportResult> {
  const { organisationId } = actor;
  // The order of the locks: the categories, who asks, the company, then the rows of courses. A
  // rename of a category waits for this, and finds the courses made here.
  const typed = asked.map(({ category }) => category);
  const categories = await holdCategories(tx, organisationId, typed);
  if (!(await openScene(tx, actor, policy))) {
    return { status: 'not_allowed' };
  }
  // Two imports queue here, so the second finds the titles and the courses of the first.
  await holdOpenCompany(tx, organisationId, 'no key update');

  // The company is part of every id: whatever key is sent, it finds and makes nothing elsewhere.
  const drafts = asked.map((course, at) => ({
    ...course,
    category: categories[at] ?? null,
    id: sameId('course-import', organisationId, inSmallLetters(key), course.title),
  }));
  const ids = drafts.map(({ id }) => id);
  // Also those that are deleted: their ids are taken for as long as they can come back.
  const made = await tx.select({ id: courses.id }).from(courses).where(inArray(courses.id, ids));
  if (made.length > 0) {
    return { status: 'already_made', courses: made.length };
  }
  const titles = asked.map(({ title }) => title);
  if (!isSeen(await titlesHere(tx, organisationId, titles))) {
    return { status: 'changed_since' };
  }
  await requireRoom(tx, organisationId, categories);
  await write(tx, actor, drafts);
  return { status: 'made', ids };
}

/** Makes every course as a draft, or none. It changes no course that is here and enrols nobody. */
export async function importDrafts(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  asked: DraftImport,
): Promise<DraftImportResult> {
  try {
    return await changeByHand(db, (tx) => importAll(tx, actor, policy, asked));
  } catch (err) {
    if (isBusy(err)) {
      return { status: 'busy' };
    }
    throw err;
  }
}
