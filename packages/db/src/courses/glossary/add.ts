import { recordAudit } from '../../audit.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { courseTerms } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { asAuthor, idOfWord, isFull, termById, type TermRefused } from './hold.js';
import { type TermRow } from './read.js';

/** `id` is made by the caller, so the same call asked twice is one term. */
export type NewTerm = TermRow & { courseId: string };
/**
 * `known`: the course explains this word already. `full`: it has as many terms as it can.
 * `taken`: the id stands for something else.
 */
export type TermSaved =
  { status: 'saved'; term: TermRow } | TermRefused | { status: 'known' | 'full' | 'taken' };

/** Adds a term that an author wrote. People in the course see it at once. */
export const addTerm = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { courseId, id, term, meaning }: NewTerm,
): Promise<TermSaved> =>
  asAuthor<TermSaved>(db, actor, policy, courseId, async (tx) => {
    const saved = { status: 'saved', term: { id, term, meaning } } as const;
    const there = await termById(tx, id);
    if (there) {
      const isSame = there.term === term && there.meaning === meaning;
      const isHere = there.courseId === courseId && there.state === 'accepted';
      return isSame && isHere ? saved : { status: 'taken' };
    }
    if ((await idOfWord(tx, courseId, term)) !== undefined) {
      return { status: 'known' };
    }
    if (await isFull(tx, courseId)) {
      return { status: 'full' };
    }
    const { organisationId } = actor;
    await tx
      .insert(courseTerms)
      .values({ id, organisationId, courseId, term, meaning, state: 'accepted' });
    await recordAudit(tx, actor, {
      action: 'course.term_added',
      targetId: courseId,
      details: { title: term },
    });
    return saved;
  });
