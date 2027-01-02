import { and, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../../audit.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { courseGlossaries, courseTerms } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type NewTerm, type TermSaved } from './add.js';
import { asAuthor, idOfWord, isFull, type TermRefused } from './hold.js';
import { takesSuggestions } from './read.js';

export interface TermKey {
  courseId: string;
  id: string;
}
export type TermEdit = NewTerm & { was: { term: string; meaning: string; waiting: boolean } };
export type TermEdited =
  TermSaved | { status: 'changed_meanwhile'; fields: ('term' | 'meaning' | 'waiting')[] };

const only = ({ organisationId }: PeopleActor, { courseId, id }: TermKey) =>
  and(
    eq(courseTerms.id, id),
    eq(courseTerms.courseId, courseId),
    eq(courseTerms.organisationId, organisationId),
  );

async function find(tx: Transaction, actor: PeopleActor, key: TermKey) {
  const [row] = await tx.select().from(courseTerms).where(only(actor, key)).for('update');
  return row as typeof row | undefined;
}
type Found = NonNullable<Awaited<ReturnType<typeof find>>>;

const seen = ({ term, meaning, state }: Found) => ({
  term,
  meaning,
  waiting: state === 'waiting',
});

/** What is not as the author saw it. One that was declined can never be saved. */
function changedSince(before: Found, was: TermEdit['was']): (keyof TermEdit['was'])[] {
  if (before.state === 'declined') {
    return ['waiting'];
  }
  const now = seen(before);
  return (['term', 'meaning', 'waiting'] as const).filter((field) => now[field] !== was[field]);
}

/** Why the words cannot be the course's now, or null. */
async function inTheWay(tx: Transaction, before: Found, { courseId, id, term }: TermEdit) {
  const other = await idOfWord(tx, courseId, term);
  if (other !== undefined && other !== id) {
    return { status: 'known' } as const;
  }
  const isNew = before.state !== 'accepted';
  return isNew && (await isFull(tx, courseId)) ? ({ status: 'full' } as const) : null;
}

/** Saves the words of a term for everybody in the course. One that waited is accepted by it. */
export const saveTerm = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  edit: TermEdit,
): Promise<TermEdited> =>
  asAuthor<TermEdited>(db, actor, policy, edit.courseId, async (tx) => {
    const { courseId, id, term, meaning } = edit;
    const saved = { status: 'saved', term: { id, term, meaning } } as const;
    const before = await find(tx, actor, edit);
    if (!before) {
      return { status: 'not_found' };
    }
    // The same save asked again finds nothing to change, whatever it says it saw.
    if (before.state === 'accepted' && before.term === term && before.meaning === meaning) {
      return saved;
    }
    const fields = changedSince(before, edit.was);
    if (fields.length > 0) {
      return { status: 'changed_meanwhile', fields };
    }
    const refused = await inTheWay(tx, before, edit);
    if (refused) {
      return refused;
    }
    await tx.update(courseTerms).set({ term, meaning, state: 'accepted' }).where(only(actor, edit));
    await recordAudit(tx, actor, {
      action: before.state === 'waiting' ? 'course.term_added' : 'course.term_changed',
      targetId: courseId,
      details: { title: term },
    });
    return saved;
  });

/** Takes an accepted term out of the glossary for good. */
export const deleteTerm = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  key: TermKey,
): Promise<{ status: 'deleted' } | TermRefused> =>
  asAuthor<{ status: 'deleted' } | TermRefused>(db, actor, policy, key.courseId, async (tx) => {
    const before = await find(tx, actor, key);
    if (before?.state !== 'accepted') {
      return { status: 'not_found' };
    }
    await tx.delete(courseTerms).where(only(actor, key));
    await recordAudit(tx, actor, {
      action: 'course.term_deleted',
      targetId: key.courseId,
      details: { title: before.term },
    });
    return { status: 'deleted' };
  });

export type TermDeclined = { status: 'declined' | 'changed_meanwhile' } | TermRefused;

/** Turns a suggestion away. Only the person who sent it is told. */
export const declineTerm = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  key: TermKey,
): Promise<TermDeclined> =>
  asAuthor<TermDeclined>(db, actor, policy, key.courseId, async (tx) => {
    const before = await find(tx, actor, key);
    if (!before) {
      return { status: 'not_found' };
    }
    if (before.state === 'accepted') {
      return { status: 'changed_meanwhile' };
    }
    if (before.state === 'waiting') {
      await tx.update(courseTerms).set({ state: 'declined' }).where(only(actor, key));
      await recordAudit(tx, actor, {
        action: 'course.term_declined',
        targetId: key.courseId,
        details: {},
      });
    }
    return { status: 'declined' };
  });

/** Lets people in the course suggest terms, or stops it. What they sent already stays. */
export const letSuggest = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { courseId, suggestions }: { courseId: string; suggestions: boolean },
): Promise<{ status: 'saved' } | TermRefused> =>
  asAuthor<{ status: 'saved' } | TermRefused>(db, actor, policy, courseId, async (tx) => {
    const { organisationId } = actor;
    if ((await takesSuggestions(tx, { organisationId, courseId })) !== suggestions) {
      await tx
        .insert(courseGlossaries)
        .values({ courseId, organisationId, suggestions })
        .onConflictDoUpdate({ target: courseGlossaries.courseId, set: { suggestions } });
      await recordAudit(tx, actor, {
        action: 'course.updated',
        targetId: courseId,
        details: { changed: ['glossary'] },
      });
    }
    return { status: 'saved' };
  });
