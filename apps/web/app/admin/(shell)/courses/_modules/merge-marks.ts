import type { Draft, DraftItem, DraftModule } from './draft';
import { sameText, type Marked } from './marks';
import { datesOf, sameDates, sameOpening, samePeople, type DraftOpening } from './opening';

/**
 * When something opens and for whom, each as it was changed here, or else as someone else saved it
 * since.
 */
export function openingAgain(
  mine: DraftOpening,
  was: DraftOpening,
  theirs: DraftOpening,
): DraftOpening {
  const dates = datesOf(sameDates(mine, was) ? theirs : mine);
  const people = (samePeople(mine, was) ? theirs : mine)?.people;
  if (!people) {
    return dates;
  }
  return { ...dates, people };
}

/** The same of a module, which one side can have taken out. */
export const openedAgain = (
  mine: DraftOpening,
  was: DraftModule | undefined,
  theirs: DraftModule | undefined,
): DraftOpening => (was && theirs ? openingAgain(mine, was.opens, theirs.opens) : mine);

export const sameTitle = (one: { title: string }, other: { title: string }): boolean =>
  one.title === other.title;

export const sameHidden = (one: Marked, other: Marked): boolean =>
  Boolean(one.hidden) === Boolean(other.hidden);

export const sameOpens = (one: Marked, other: Marked): boolean =>
  sameOpening(one.opens, other.opens);

/** What two authors can change of one module, each on its own. */
export const MODULE_ASPECTS: readonly ((one: DraftModule, other: DraftModule) => boolean)[] = [
  sameTitle,
  sameHidden,
  sameOpens,
  sameText,
];

export const sameModule = (one: DraftModule, other: DraftModule): boolean =>
  MODULE_ASPECTS.every((same) => same(one, other));

/** An item with the key of the module it is in. Its place among the others there is left out. */
export interface Placed extends DraftItem {
  moduleKey: string;
}

export const placedIn = (draft: Draft): Placed[] =>
  draft.flatMap(({ key, items }) => items.map((item) => ({ ...item, moduleKey: key })));

export const placedAt = (draft: Draft, key: string): Placed | undefined =>
  placedIn(draft).find((item) => item.key === key);
