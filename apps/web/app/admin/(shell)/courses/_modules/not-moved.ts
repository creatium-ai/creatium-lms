import { placeOf } from './changes';
import type { Draft, DraftItem } from './draft';

/** The list before anyone changed it, as someone else saved it, as it was left here, and now. */
interface Lists {
  base: Draft;
  stored: Draft;
  mine: Draft;
  draft: Draft;
}

const moduleOf = (draft: Draft, key: string): string | undefined => placeOf(draft, key)?.moduleKey;

/**
 * What was moved to another module here and is not in it now. A module that they removed or filled
 * takes nothing, so the move cannot be done again.
 */
export function notMoved({ base, stored, mine, draft }: Lists): DraftItem[] {
  return draft
    .flatMap(({ items }) => items)
    .filter(({ key }) => {
      const put = moduleOf(mine, key);
      const was = moduleOf(base, key);
      // One that was added here and saved after all: only they can have moved it since.
      const isArrived = was === undefined && moduleOf(stored, key) !== undefined;
      return put !== undefined && !isArrived && ![was, moduleOf(draft, key)].includes(put);
    });
}
