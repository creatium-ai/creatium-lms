import type { Course } from '../../../../_api/course-shape';

export interface MaybePictured {
  /** Its uploaded picture before another was sent, when that got no answer. */
  coverBefore?: string | null;
}

/** Whether the course has another picture than before one was sent that got no answer. */
export const hasLostPicture = (
  { coverVersion }: Pick<Course, 'coverVersion'>,
  { coverBefore }: MaybePictured,
): boolean => coverBefore !== undefined && (coverVersion ?? null) !== coverBefore;
