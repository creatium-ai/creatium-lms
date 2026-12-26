import type { SectionMessage } from '../_course/section-parts';
import { categoriesInUseAction } from './actions';
import { goneText, renamedAlreadyText, mergedAlreadyText, unknownText } from './category-copy';
import { sameCategory } from './same-category';

/** A rename that was sent and got no answer. */
export interface Tried {
  from: string;
  to: string;
  merge: boolean;
}

/**
 * What to say when a category is gone that one of these may have renamed. The person's own rename
 * is not put on somebody else: the new name being there ends it.
 */
export async function afterTries(from: string, tried: readonly Tried[]): Promise<SectionMessage> {
  const inUse = await categoriesInUseAction().catch(() => null);
  if (inUse === null) {
    return { ok: false, text: unknownText(from) };
  }
  for (const { to, merge } of tried) {
    const now = inUse.find(({ name }) => sameCategory(name, to));
    if (now) {
      // A name that was in use before the merge shows nothing of where the courses went.
      return merge
        ? { ok: false, text: mergedAlreadyText(from, now.name) }
        : { ok: true, text: renamedAlreadyText(from, now.name) };
    }
  }
  return { ok: false, text: goneText(from) };
}
