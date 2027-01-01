import { and, eq, gt, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courses, courseTerms } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess } from '../access.js';
import { GLOSSARY_LIMITS, idOfWord, termById } from './hold.js';
import {
  openEnrolment,
  takesSuggestions,
  type GlossaryKey,
  type MyGlossaryKey,
  type TermRow,
} from './read.js';

/**
 * `closed`: the course takes no suggestions. `known`: it explains this word already, or this person
 * has it waiting. `waiting`, `today`: as many of theirs wait, or were sent today, as may.
 */
export type Suggested = 'saved' | 'not_found' | 'closed' | 'known' | 'waiting' | 'today' | 'taken';

/** Held to the end against a change of an author's: see `asAuthor`. */
const holdCourse = ({ organisationId, courseId }: GlossaryKey, tx: Transaction) =>
  tx
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId)))
    .for('share');

/** Holds the person's own enrolment, so two suggestions of theirs are counted one by one. */
async function hasCourse(tx: Transaction, key: MyGlossaryKey): Promise<boolean> {
  await holdCourse(key, tx);
  const enrolment = await openEnrolment(tx, key);
  return enrolment !== undefined && holdAccess(tx, sql`${enrolment}`);
}

async function overLimit(
  tx: Transaction,
  { courseId, userId }: MyGlossaryKey,
  term: string,
): Promise<'known' | 'waiting' | 'today' | null> {
  const mine = and(eq(courseTerms.courseId, courseId), eq(courseTerms.suggestedBy, userId));
  const waits = and(mine, eq(courseTerms.state, 'waiting'));
  const same = and(waits, sql`lower(${courseTerms.term}) = lower(${term})`);
  const isThere = (await idOfWord(tx, courseId, term)) !== undefined;
  if (isThere || (await tx.$count(courseTerms, same)) > 0) {
    return 'known';
  }
  if ((await tx.$count(courseTerms, waits)) >= GLOSSARY_LIMITS.waiting) {
    return 'waiting';
  }
  const today = and(mine, gt(courseTerms.createdAt, sql`now() - interval '1 day'`));
  return (await tx.$count(courseTerms, today)) >= GLOSSARY_LIMITS.aDay ? 'today' : null;
}

/** Sends a term to the authors of a course. Nobody else sees it until one of them accepts it. */
export const suggestTerm = (
  db: Database,
  key: MyGlossaryKey,
  { id, term, meaning }: TermRow,
): Promise<Suggested> =>
  db.transaction(async (tx) => {
    if (!(await hasCourse(tx, key))) {
      return 'not_found';
    }
    const { organisationId, courseId, userId } = key;
    // Asked again after its answer was lost: an author may have changed or decided on it since.
    const there = await termById(tx, id);
    if (there) {
      return there.suggestedBy === userId && there.courseId === courseId ? 'saved' : 'taken';
    }
    if (!(await takesSuggestions(tx, key))) {
      return 'closed';
    }
    const over = await overLimit(tx, key, term);
    if (over) {
      return over;
    }
    await tx.insert(courseTerms).values({
      ...{ id, organisationId, courseId, term, meaning },
      state: 'waiting',
      suggestedBy: userId,
    });
    return 'saved';
  });
