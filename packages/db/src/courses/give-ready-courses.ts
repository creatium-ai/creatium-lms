import { and, arrayContains, asc, eq, inArray, isNull, ne, not, or } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { SAMPLE_ORGANISATION_ID } from '../sample-data/ids.js';
import { organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import { type CourseRow } from './content-values.js';
import { addReadyCourses, readyCourseId, type ReadyCourse } from './ready-courses.js';
import { sameId } from './sample.js';

type ReadyCourses = readonly [ReadyCourse, ...ReadyCourse[]];

/** What a company remembers of a course it was given: the same for every company. */
const keyOf = ({ title }: ReadyCourse): string => sameId('ready-course', title);

/** A course that names companies is for those only. A company without an address is never named. */
const isFor = ({ onlyFor }: ReadyCourse, slug: string | null): boolean =>
  onlyFor === undefined || (slug !== null && onlyFor.includes(slug));

/**
 * The open company, held until the transaction ends, so a second giver waits and then finds what
 * the first one gave. With `skip`, a company someone else is busy with is passed over.
 */
async function holdCompany(tx: Transaction, organisationId: string, skip: boolean) {
  const [held] = await tx
    .select({ slug: organisations.slug, given: organisations.readyCourses })
    .from(organisations)
    .where(and(eq(organisations.id, organisationId), isNull(organisations.closedAt)))
    .for('no key update', skip ? { skipLocked: true } : {});
  return held;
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
    const company = await holdCompany(tx, organisationId, skipBusy);
    if (!company) {
      return false;
    }
    const { slug, given } = company;
    const [first, ...others] = ready.filter(
      (course) => isFor(course, slug) && !given.includes(keyOf(course)),
    );
    if (!first) {
      return false;
    }
    await addReadyCourses(tx, actor, [first, ...others]);
    await tx
      .update(organisations)
      .set({ readyCourses: [...given, ...[first, ...others].map(keyOf)] })
      .where(eq(organisations.id, organisationId));
    return true;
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
export async function hasReadyCourses(
  db: Database,
  organisationId: string,
  ready: ReadyCourses,
): Promise<boolean> {
  const [company] = await db
    .select({ slug: organisations.slug })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  return ready.some((course) => isFor(course, company.slug));
}

const lacks = (course: ReadyCourse) =>
  and(
    not(arrayContains(organisations.readyCourses, [keyOf(course)])),
    course.onlyFor && inArray(organisations.slug, course.onlyFor),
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
