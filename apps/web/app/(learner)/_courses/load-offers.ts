import 'server-only';
import { fetchCatalog } from '../../_api/course-catalog';
import type { Me } from '../../_api/me';
import { usesSample } from '../_home/uses-sample';
import { NO_OFFERS, offersOf, type OfferList } from './offers';

/** The first page of the courses the person can join, or null when it could not load. */
export async function loadOffers({
  hasCatalog,
  catalogCheckFailed,
}: Pick<Me, 'hasCatalog' | 'catalogCheckFailed'>): Promise<OfferList | null> {
  if ((!hasCatalog && !catalogCheckFailed) || usesSample()) {
    return NO_OFFERS;
  }
  const result = await fetchCatalog().catch(() => null);
  return result?.ok ? offersOf(result.data) : null;
}
