import { and, arrayContains, asc, eq, inArray, isNull, ne, not, or } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { SAMPLE_ORGANISATION_ID } from '../sample-data/ids.js';
import { auditEvents, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import { holdAnyCategory } from './category-lock.js';
import { type CourseRow } from './content-values.js';
import { addReadyCourses, readyCourseId, type ReadyCourse } from './ready-courses.js';
import { sameId } from '../same-id.js';

type ReadyCourses = readonly [ReadyCourse, ...ReadyCourse[]];

/** What a company remembers of a course it was given: the same for every company. */
const keyOf = ({ title }: ReadyCourse): string => sameId('ready-course', title);

/** A course that names companies is for those only. */
const isFor = ({ onlyFor }: ReadyCourse, organisationId: string): boolean =>
  onlyFor === undefined || onlyFor.includes(organisationId);

/**
 * The open company, held until the transaction ends, so a second giver waits and then finds what
 * the first one gave. With `skip`, a company someone else is busy with is passed over.
 */
async function holdCompany(tx: Transaction, organisationId: string, skip: boolean) {
  const [held] = await tx
    .select({ given: organisations.readyCourses })
    .from(organisations)
    .where(and(eq(organisations.id, organisationId), isNull(organisations.closedAt)))
    .for('no key update', skip ? { skipLocked: true } : {});
  return held;
}

/**
 * Those the company does not have and never had. Before companies remembered what they were given,
 * setup could add these courses too, and the audit log still knows, also of one deleted since.
 */
async function neverMade(
  tx: Transaction,
  organisationId: string,
  courses: readonly ReadyCourse[],
): Promise<ReadyCourse[]> {
  const ids = courses.map((course) => readyCourseId(organisationId, course));
  const made = await tx
    .select({ id: auditEvents.targetId })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, organisationId),
        eq(auditEvents.targetType, 'course'),
        inArray(auditEvents.targetId, ids),
        eq(auditEvents.action, 'course.created'),
      ),
    );
  const known = new Set(made.map(({ id }) => id));
  return courses.filter((_course, index) => !known.has(ids[index]));
}

/**
 * Gives the actor's company the ready courses that are for it, each once in the company's life:
 * whatever its admins delete or rename afterwards stays that way. The courses and the note of what
 * was given are saved together. Answers whether any was given now.
 */
export function giveReadyCourses(
  db: Database,
  actor: AuditActor,
  ready: ReadyCourses,
  { skipBusy = false }: { skipBusy?: boolean } = {},
): Promise<boolean> {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    // Before the company, as every other save does: a rename finds the courses given here.
    await holdAnyCategory(tx, organisationId);
    const company = await holdCompany(tx, organisationId, skipBusy);
    if (!company) {
      return false;
    }
    const { given } = company;
    const due = ready.filter(
      (course) => isFor(course, organisationId) && !given.includes(keyOf(course)),
    );
    if (due.length === 0) {
      return false;
    }
    const [first, ...others] = await neverMade(tx, organisationId, due);
    if (first) {
      await addReadyCourses(tx, actor, [first, ...others]);
    }
    await tx
      .update(organisations)
      .set({ readyCourses: [...given, ...due.map(keyOf)] })
      .where(eq(organisations.id, organisationId));
    return first !== undefined;
  });
}

/** The first of the ready courses the company still has, under whatever name. */
export async function firstReadyCourse(
  db: Database,
  organisationId: string,
  ready: ReadyCourses,
): Promise<CourseRow | undefined> {
  for (const course of ready) {
    const found = await findCourse(db, organisationId, readyCourseId(organisationId, course));
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Whether any of the ready courses is for this company. */
export const hasReadyCourses = (organisationId: string, ready: ReadyCourses): boolean =>
  ready.some((course) => isFor(course, organisationId));

/** The ids the courses name that are no company's, open or closed. */
export async function unknownReadyCompanies(db: Database, ready: ReadyCourses): Promise<string[]> {
  const named = [...new Set(ready.flatMap(({ onlyFor }) => onlyFor ?? []))];
  const found = await db
    .select({ id: organisations.id })
    .from(organisations)
    .where(inArray(organisations.id, named));
  const known = new Set(found.map(({ id }) => id));
  return named.filter((id) => !known.has(id));
}

const lacks = (course: ReadyCourse) =>
  and(
    not(arrayContains(organisations.readyCourses, [keyOf(course)])),
    course.onlyFor && inArray(organisations.id, course.onlyFor),
  );

/**
 * The open companies that were never given a course that is for them, oldest first. Never the
 * sample organisation: removing it stops at rows it did not write.
 */
export async function companiesMissingReadyCourses(
  db: Database,
  ready: ReadyCourses,
): Promise<string[]> {
  const found = await db
    .select({ id: organisations.id })
    .from(organisations)
    .where(
      and(
        isNull(organisations.closedAt),
        ne(organisations.id, SAMPLE_ORGANISATION_ID),
        or(...ready.map(lacks)),
      ),
    )
    .orderBy(asc(organisations.createdAt), asc(organisations.id));
  return found.map(({ id }) => id);
}
