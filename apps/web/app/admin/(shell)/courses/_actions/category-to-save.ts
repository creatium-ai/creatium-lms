import 'server-only';
import { fetchCourse } from '../../../../_api/courses';
import { failureOf, type Failure } from './outcome';

export interface AskedCategory {
  values: { category: string };
  /** The one the form showed as saved. Left as it was, it is not sent. */
  shownCategory?: string;
  /**
   * An earlier save of another category got no answer: when the course was last changed, as the
   * form opened with it.
   */
  unansweredSince?: string;
}

/**
 * `category` is undefined when it stays as it is. `readAt`: when the course was last changed, if a
 * lost save turned out to be stored.
 */
export type CategoryToSave =
  | { ok: true; category: string | null | undefined; readAt?: string }
  | { ok: false; failure: Failure };

/**
 * The category, only when it is not the one the form opened with: somebody may have renamed that
 * since, and sending it would bring the old name back. A save that got no answer may have been
 * stored, and its category renamed since. So the course is read first, and it is sent again only
 * when nothing at all was changed in between. Otherwise the author decides.
 */
export async function categoryToSave(id: string, asked: AskedCategory): Promise<CategoryToSave> {
  const wanted = asked.values.category.trim() || null;
  const chosen = asked.values.category === asked.shownCategory ? undefined : wanted;
  if (asked.unansweredSince === undefined) {
    return { ok: true, category: chosen };
  }
  const now = await fetchCourse(id);
  if (!now.ok) {
    return { ok: false, failure: failureOf(now) };
  }
  const stored = now.data.category;
  if (stored === wanted) {
    return { ok: true, category: undefined, readAt: now.data.updatedAt };
  }
  return now.data.updatedAt === asked.unansweredSince
    ? { ok: true, category: chosen }
    : { ok: false, failure: { kind: 'category_moved', category: stored ?? '' } };
}
