import 'server-only';
import { fetchOffer } from '../../_api/course-catalog';
import type { Me } from '../../_api/me';
import { offersOf, type OfferList } from '../_courses/offers';

export interface LinkedOffer {
  courseId: string;
  /** Nothing in it: only the code of the course opens it, and the company does not list it. */
  offers: OfferList;
}

/** How the person can join the course of a link, or null when they cannot or nobody could say. */
export async function loadOffer(
  { hasCatalog, catalogCheckFailed }: Pick<Me, 'hasCatalog' | 'catalogCheckFailed'>,
  courseId: string,
): Promise<LinkedOffer | null> {
  if (!hasCatalog && !catalogCheckFailed) {
    return null;
  }
  const result = await fetchOffer(courseId).catch(() => null);
  if (!result?.ok) {
    return null;
  }
  const { items, hasCodes } = offersOf(result.data);
  const mine = items.filter(({ id }) => id === courseId.toLowerCase());
  return mine.length > 0 || hasCodes
    ? { courseId: courseId.toLowerCase(), offers: { items: mine, nextCursor: null } }
    : null;
}
