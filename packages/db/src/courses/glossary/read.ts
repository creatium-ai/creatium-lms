import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { courses, courseGlossaries, courseTerms } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { notDeleted, notDeletedIn } from '../not-deleted.js';
import { rowsOf } from '../raw.js';
import { GLOSSARY_LIMITS } from './hold.js';

export interface TermRow {
  id: string;
  term: string;
  meaning: string;
}
export interface GlossaryForAuthor {
  suggestions: boolean;
  terms: TermRow[];
  /** The oldest that wait, and how many there are. */
  waiting: TermRow[];
  waitingCount: number;
}
export interface GlossaryForLearner {
  suggestions: boolean;
  terms: TermRow[];
  /** What this person suggested and was not accepted, or not yet. */
  mine: (TermRow & { declined: boolean })[];
}
export interface GlossaryKey {
  organisationId: string;
  courseId: string;
}
export type MyGlossaryKey = GlossaryKey & { userId: string };

const WORDS = { id: courseTerms.id, term: courseTerms.term, meaning: courseTerms.meaning };
const inCourse = ({ organisationId, courseId }: GlossaryKey) =>
  and(eq(courseTerms.courseId, courseId), eq(courseTerms.organisationId, organisationId));

const acceptedTerms = (db: Database, key: GlossaryKey): Promise<TermRow[]> =>
  db
    .select(WORDS)
    .from(courseTerms)
    .where(and(inCourse(key), eq(courseTerms.state, 'accepted')))
    .orderBy(sql`lower(${courseTerms.term})`, asc(courseTerms.id));

export async function takesSuggestions(db: Database, key: GlossaryKey): Promise<boolean> {
  const { courseId, organisationId, suggestions } = courseGlossaries;
  const [row] = await db
    .select({ suggestions })
    .from(courseGlossaries)
    .where(and(eq(courseId, key.courseId), eq(organisationId, key.organisationId)));
  return (row as typeof row | undefined)?.suggestions ?? false;
}

/** For those who may change the course. Undefined when the company has no such course. */
export async function readGlossary(
  db: Database,
  key: GlossaryKey,
): Promise<GlossaryForAuthor | undefined> {
  const course = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(eq(courses.id, key.courseId), eq(courses.organisationId, key.organisationId), notDeleted),
    );
  if (course.length === 0) {
    return undefined;
  }
  const waits = and(inCourse(key), eq(courseTerms.state, 'waiting'));
  const waiting = await db
    .select(WORDS)
    .from(courseTerms)
    .where(waits)
    .orderBy(asc(courseTerms.createdAt), asc(courseTerms.id))
    .limit(GLOSSARY_LIMITS.shown);
  return {
    suggestions: await takesSuggestions(db, key),
    terms: await acceptedTerms(db, key),
    waiting,
    waitingCount: await db.$count(courseTerms, waits),
  };
}

/** The enrolment of someone who has the course now: it is published, and their access is open. */
export async function openEnrolment(db: Database, key: MyGlossaryKey): Promise<string | undefined> {
  const [row] = await rowsOf<{ id: string }>(
    db,
    sql`select e.id from enrolments e
      join courses c on c.id=e.course_id and c.organisation_id=e.organisation_id
      where e.user_id=${key.userId} and e.organisation_id=${key.organisationId}
        and e.course_id=${key.courseId} and e.removed_at is null and ${stillOpen()}
        and c.published and ${notDeletedIn('c')}`,
  );
  return row?.id;
}

/** Undefined for everybody who does not have the course, whether or not there is anything to read. */
export async function readMyGlossary(
  db: Database,
  key: MyGlossaryKey,
): Promise<GlossaryForLearner | undefined> {
  if ((await openEnrolment(db, key)) === undefined) {
    return undefined;
  }
  const mine = await db
    .select({ ...WORDS, state: courseTerms.state })
    .from(courseTerms)
    .where(
      and(
        inCourse(key),
        eq(courseTerms.suggestedBy, key.userId),
        inArray(courseTerms.state, ['waiting', 'declined']),
      ),
    )
    .orderBy(desc(courseTerms.createdAt), desc(courseTerms.id))
    .limit(GLOSSARY_LIMITS.aDay);
  return {
    suggestions: await takesSuggestions(db, key),
    terms: await acceptedTerms(db, key),
    mine: mine.map(({ state, ...words }) => ({ ...words, declined: state === 'declined' })),
  };
}
