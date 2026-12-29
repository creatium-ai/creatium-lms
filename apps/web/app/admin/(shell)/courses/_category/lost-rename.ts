import type { SectionMessage } from '../_course/section-parts';
import { categoriesInUseAction } from './actions';
import {
  eitherText,
  goneText,
  mergedAlreadyText,
  renamedAlreadyText,
  unknownText,
} from './category-copy';
import type { CategoryInUse } from './rename';
import { inUseAs } from './same-category';

/** A rename that was sent and got no answer. */
export interface Tried {
  from: string;
  to: string;
  merge: boolean;
}

/** The names that were sent and are in use now, each with whether it was in use before too. */
function thereNow(tried: readonly Tried[], inUse: readonly CategoryInUse[]) {
  const found = new Map<string, boolean>();
  const names = inUse.map(({ name }) => name);
  for (const { to, merge } of tried) {
    const now = inUseAs(names, to);
    if (now !== undefined) {
      found.set(now, merge || found.get(now) === true);
    }
  }
  return [...found].map(([name, wasThere]) => ({ name, wasThere }));
}

/**
 * What to say when a category is gone that one of these may have renamed. The person's own rename
 * is not put on somebody else: the new name being there ends it. With two of them there, a
 * colleague may have made one, and which one has the courses is not known.
 */
export async function afterTries(from: string, tried: readonly Tried[]): Promise<SectionMessage> {
  const inUse = await categoriesInUseAction().catch(() => null);
  if (inUse === null) {
    return { ok: false, text: unknownText(from) };
  }
  const [one, ...more] = thereNow(tried, inUse);
  if (!one) {
    return { ok: false, text: goneText(from) };
  }
  if (more.length > 0) {
    return {
      ok: false,
      text: eitherText(
        from,
        [one, ...more].map(({ name }) => name),
      ),
    };
  }
  // A name that was in use before the merge shows nothing of where the courses went.
  return one.wasThere
    ? { ok: false, text: mergedAlreadyText(from, one.name) }
    : { ok: true, text: renamedAlreadyText(from, one.name) };
}
