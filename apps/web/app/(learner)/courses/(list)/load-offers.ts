import 'server-only';
import { fetchCatalog } from '../../../_api/course-catalog';
import type { Me } from '../../../_api/me';
import { pictureOf } from '../../../admin/(shell)/courses/_cover/picture';
import type { CourseOffer } from '../../_courses/offers';
import { usesSample } from '../../_home/uses-sample';

/** The courses the person can join. None when they could not be read: their own still show. */
export async function loadOffers({ hasCatalog }: Pick<Me, 'hasCatalog'>): Promise<CourseOffer[]> {
  if (!hasCatalog || usesSample()) {
    return [];
  }
  const result = await fetchCatalog();
  return result.ok
    ? result.data.courses.map(({ id, title, coverPhoto }) => ({
        id,
        title,
        cover: pictureOf({ title, coverPhoto, thumbnailUrl: null }),
      }))
    : [];
}
