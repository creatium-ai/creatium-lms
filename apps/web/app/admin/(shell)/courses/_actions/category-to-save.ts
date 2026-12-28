import 'server-only';
import type { Course } from '../../../../_api/course-shape';
import { fetchCourse } from '../../../../_api/courses';
import { looksTheSame, sameCategory } from '../_category/same-category';
import { hasLostPicture, type MaybePictured } from './lost-picture';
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
  opened?: MaybePictured;
}

/**
 * `category` is undefined when it stays as it is. `readAt`: when the course was last changed, if a
 * lost save turned out to be stored.
 */
export type CategoryToSave =
  | { ok: true; category: string | null | undefined; readAt?: string }
  | { ok: false; failure: Failure };

/** Nothing was saved since, or a picture of its own, which leaves the category as it was. */
const isUntouched = (now: Course, { unansweredSince, shownCategory, opened }: AskedCategory) =>
  now.updatedAt === unansweredSince ||
  (opened !== undefined && hasLostPicture(now, opened) && (now.category ?? '') === shownCategory);

/**
 * The API files a course under the category in use that looks the same, in its spelling. Two of
 * them can look the same: one that the form had shown says nothing about the other that was sent.
 */
const hasArrived = (stored: string, wanted: string, { shownCategory }: AskedCategory): boolean =>
  sameCategory(stored, wanted) || (looksTheSame(stored, wanted) && stored !== shownCategory);

/**
 * The category, only when it is not the one the form opened with: somebody may have renamed that
 * since, and sending it would bring the old name back. A save that got no answer may have been
 * stored, and its category renamed since. So the course is read first, and it is sent again only
 * when nothing but its own picture was changed in between. Otherwise the author decides.
 */
export async function categoryToSave(id: string, asked: AskedCategory): Promise<CategoryToSave> {
  const wanted = asked.values.category.trim();
  const chosen = asked.values.category === asked.shownCategory ? undefined : wanted || null;
  if (asked.unansweredSince === undefined) {
    return { ok: true, category: chosen };
  }
  const now = await fetchCourse(id);
  if (!now.ok) {
    return { ok: false, failure: failureOf(now) };
  }
  const stored = now.data.category ?? '';
  const saved = { ok: true, category: undefined, readAt: now.data.updatedAt } as const;
  if (stored === wanted) {
    return saved;
  }
  if (isUntouched(now.data, asked)) {
    return { ok: true, category: chosen };
  }
  return hasArrived(stored, wanted, asked)
    ? saved
    : { ok: false, failure: { kind: 'category_moved', category: stored } };
}
