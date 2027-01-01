import 'server-only';
import { fetchCatalog } from '../../../_api/course-catalog';
import type { Me } from '../../../_api/me';
import { coverOf } from '../../_courses/cover';
import type { CourseOffer } from '../../_courses/offers';
import { usesSample } from '../../_home/uses-sample';

export interface Offered {
  offers: CourseOffer[];
  /** Some course can be joined with a code. */
  hasCodes: boolean;
}

/** The courses the person can join, or null when the list could not load. */
export async function loadOffers({
  hasCatalog,
  catalogCheckFailed,
}: Pick<Me, 'hasCatalog' | 'catalogCheckFailed'>): Promise<Offered | null> {
  if ((!hasCatalog && !catalogCheckFailed) || usesSample()) {
    return { offers: [], hasCodes: false };
  }
  const result = await fetchCatalog().catch(() => null);
  return result?.ok
    ? {
        hasCodes: result.data.hasCodes === true,
        offers: result.data.courses.map((course) => ({
          id: course.id,
          title: course.title,
          cover: coverOf(course),
          ...(course.needsCode && { needsCode: true as const }),
        })),
      }
    : null;
}
