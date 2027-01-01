import { CourseCatalog } from '@open-lms/contracts';
import { offersOf, type OfferList } from '../_courses/offers';
import { callLearnerApi, type ClientResult } from './learner-api';

/** The next page of the courses the person can join. */
export async function fetchOffers(cursor: string): Promise<ClientResult<OfferList>> {
  const page = await callLearnerApi({
    method: 'GET',
    path: `/me/catalog?${new URLSearchParams({ cursor, codes: 'true' }).toString()}`,
    shape: CourseCatalog,
  });
  return page.ok ? { ok: true, data: offersOf(page.data) } : page;
}
