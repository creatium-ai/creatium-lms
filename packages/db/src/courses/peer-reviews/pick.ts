/** Someone who handed in, with the first version of their work. In the order they handed in. */
export interface Participant {
  attemptId: string;
  handInId: string;
  /** No trainer decided about it. */
  isUndecided: boolean;
  /** It has as many reviews as it gets. */
  isReviewed: boolean;
  /** They are not done with the lesson, so they can be counted on for the reviews they owe. */
  isOpen: boolean;
}

/** That somebody got this work, also when it was taken away again: they do not get it twice. */
export interface Given {
  handInId: string;
  /** Null for someone who was deleted: what they said still counts. */
  reviewerAttemptId: string | null;
  /** It was sent, or can still be expected. */
  counts: boolean;
  isSent: boolean;
}

export interface Taking {
  /** How many reviews each person gives and each work gets. */
  reviews: number;
  people: readonly Participant[];
  given: readonly Given[];
}

/** From here on enough people can still take a work, and it need not go first. */
const ENOUGH_LEFT = 2;

type Key = readonly number[];
const byKey = (left: Key, right: Key): number =>
  left.map((value, at) => value - right[at]).find((difference) => difference !== 0) ?? 0;

/** Counted once, so that a course with thousands of people is still quick. */
function countsOf({ reviews, people, given }: Taking) {
  const had = new Map<string, number>();
  const gave = new Map<string | null, number>();
  const seen = new Map<string, Set<string | null>>();
  const add = <Id>(counts: Map<Id, number>, id: Id) => counts.set(id, (counts.get(id) ?? 0) + 1);
  // What nobody sent yet about the work of someone who left is not expected any more.
  const present = new Set(people.map(({ handInId }) => handInId));
  for (const { handInId, reviewerAttemptId, counts, isSent } of given) {
    seen.set(handInId, (seen.get(handInId) ?? new Set()).add(reviewerAttemptId));
    if (counts && (isSent || present.has(handInId))) {
      add(had, handInId);
      add(gave, reviewerAttemptId);
    }
  }
  const owes = new Set(
    people
      .filter(({ attemptId, isOpen }) => isOpen && (gave.get(attemptId) ?? 0) < reviews)
      .map(({ attemptId }) => attemptId),
  );
  return {
    hadOf: (handInId: string) => had.get(handInId) ?? 0,
    gaveOf: (attemptId: string) => gave.get(attemptId) ?? 0,
    hasSeen: (attemptId: string, handInId: string) => seen.get(handInId)?.has(attemptId) ?? false,
    /** How many of those who owe a review could still take this work. */
    canTake: ({ attemptId, handInId }: Participant) => {
      const before = [...(seen.get(handInId) ?? [])].filter(
        (id) => id !== null && owes.has(id),
      ).length;
      return owes.size - before - (owes.has(attemptId) ? 1 : 0);
    },
  };
}

/**
 * The work to give to this person: never their own, and never one they had. First comes the one
 * that few others can still take, or its author would be left waiting at the end. Then the one
 * with the fewest reviews. Work that has all of its reviews is only for somebody whose own work
 * has them too and who still owes one, when nothing else is there: nobody waits for that.
 */
export function pickWork(taking: Taking, attemptId: string): string | undefined {
  const { reviews, people } = taking;
  const { hadOf, gaveOf, hasSeen, canTake } = countsOf(taking);
  const me = people.find((one) => one.attemptId === attemptId);
  if (!me) {
    return undefined;
  }
  const mayGoOver = me.isOpen && me.isReviewed && gaveOf(attemptId) < reviews;
  const keyOf = (one: Participant, at: number): Key => {
    const had = hadOf(one.handInId);
    const lacks = reviews - had;
    const spare = canTake(one) - lacks;
    return [lacks > 0 ? 0 : 1, Math.min(spare, ENOUGH_LEFT), had, gaveOf(one.attemptId), at];
  };
  const [first] = people
    .map((one, at) => ({ one, at }))
    .filter(
      ({ one }) =>
        one !== me &&
        one.isUndecided &&
        !hasSeen(attemptId, one.handInId) &&
        (mayGoOver || hadOf(one.handInId) < reviews),
    )
    .map(({ one, at }) => ({ one, key: keyOf(one, at) }))
    .sort((left, right) => byKey(left.key, right.key));
  return first?.one.handInId;
}

/** Who gets this work next when a trainer asks: whoever owes a review, then who gave the fewest. */
export function pickReviewer(
  taking: Taking,
  handInId: string,
  mayGet: (attemptId: string) => boolean,
): string | undefined {
  const { gaveOf, hasSeen } = countsOf(taking);
  const [first] = taking.people
    .map((one, at) => ({ one, key: [one.isOpen ? 0 : 1, gaveOf(one.attemptId), at] }))
    .filter(
      ({ one }) =>
        one.handInId !== handInId && !hasSeen(one.attemptId, handInId) && mayGet(one.attemptId),
    )
    .sort((left, right) => byKey(left.key, right.key));
  return first?.one.attemptId;
}
