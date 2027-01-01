import { MOST_PLACES, type JoinRules } from '@open-lms/contracts';

/** The rules as the card has them: the places as they were typed. */
export interface RulesDraft {
  askFirst: boolean;
  places: string;
}

export const draftOf = ({ askFirst, places }: JoinRules): RulesDraft => ({
  askFirst,
  places: places === null ? '' : String(places),
});

/** Null when the places are no number that can be saved. */
export function rulesOf({ askFirst, places }: RulesDraft): JoinRules | null {
  const typed = places.trim();
  if (typed === '') {
    return { askFirst, places: null };
  }
  const count = /^\d{1,6}$/.test(typed) ? Number(typed) : 0;
  return count >= 1 && count <= MOST_PLACES ? { askFirst, places: count } : null;
}
