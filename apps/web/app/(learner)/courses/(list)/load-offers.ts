import 'server-only';
import { fetchCatalog } from '../../../_api/course-catalog';
import type { Me } from '../../../_api/me';
import { coverOf } from '../../_courses/cover';
import type { CourseOffer } from '../../_courses/offers';
import { usesSample } from '../../_home/uses-sample';

/** The courses the person can join. None when they could not be read: their own still show. */
export async function loadOffers({ hasCatalog }: Pick<Me, 'hasCatalog'>): Promise<CourseOffer[]> {
  if (!hasCatalog || usesSample()) {
    return [];
  }
  const result = await fetchCatalog();
  return result.ok
    ? result.data.courses.map((course) => ({
        id: course.id,
        title: course.title,
        cover: coverOf(course),
      }))
    : [];
}
