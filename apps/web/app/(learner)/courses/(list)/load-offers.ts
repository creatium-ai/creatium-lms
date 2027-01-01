import 'server-only';
import { fetchCatalog } from '../../../_api/course-catalog';
import type { Me } from '../../../_api/me';
import { coverOf } from '../../_courses/cover';
import type { CourseOffer } from '../../_courses/offers';
import { usesSample } from '../../_home/uses-sample';

/** The courses the person can join, or null when the list could not load. */
export async function loadOffers({
  hasCatalog,
  catalogCheckFailed,
}: Pick<Me, 'hasCatalog' | 'catalogCheckFailed'>): Promise<CourseOffer[] | null> {
  if ((!hasCatalog && !catalogCheckFailed) || usesSample()) {
    return [];
  }
  const result = await fetchCatalog().catch(() => null);
  return result?.ok
    ? result.data.courses.map((course) => ({
        id: course.id,
        title: course.title,
        cover: coverOf(course),
        ...(course.join && { way: course.join }),
      }))
    : null;
}
