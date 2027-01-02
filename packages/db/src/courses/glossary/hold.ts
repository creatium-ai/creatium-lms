import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { openScene, stillAllowed } from '../../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { courses, courseTerms } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { notDeleted } from '../not-deleted.js';

/** The same numbers as in @open-lms/contracts; an API test keeps them equal. */
export const GLOSSARY_LIMITS = { terms: 200, waiting: 5, aDay: 10, shown: 50 } as const;

export type TermRefused = { status: 'not_allowed' | 'not_found' };

/**
 * Runs a change of an author's with the course held to the end, so that two of them, or one and a
 * suggestion, come after each other: what is counted or looked for stays as it was read.
 */
export const asAuthor = <T>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  courseId: string,
  change: (tx: Transaction) => Promise<T>,
): Promise<T | TermRefused> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return { status: 'not_allowed' };
    }
    const held = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
      .for('no key update');
    await holdOpenCompany(tx, organisationId, 'share');
    if (!(await stillAllowed(scene))) {
      return { status: 'not_allowed' };
    }
    return held.length === 0 ? { status: 'not_found' } : change(tx);
  });

const accepted = (courseId: string) =>
  and(eq(courseTerms.courseId, courseId), eq(courseTerms.state, 'accepted'));

/** The accepted term that is this word already, in whatever case it is written. */
export async function idOfWord(
  tx: Transaction,
  courseId: string,
  term: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: courseTerms.id })
    .from(courseTerms)
    .where(and(accepted(courseId), sql`lower(${courseTerms.term}) = lower(${term})`));
  return (row as typeof row | undefined)?.id;
}

export const isFull = async (tx: Transaction, courseId: string): Promise<boolean> =>
  (await tx.$count(courseTerms, accepted(courseId))) >= GLOSSARY_LIMITS.terms;

export async function termById(tx: Transaction, id: string) {
  const [row] = await tx.select().from(courseTerms).where(eq(courseTerms.id, id));
  return row as typeof row | undefined;
}
