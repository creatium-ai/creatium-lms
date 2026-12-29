import type { ApiResult } from '../../_api/call';
import type { CourseTotals } from '../_learning/model';

/**
 * The course the person was in last, of those not finished yet. The list of courses does not say
 * it: there a course of several lessons has no moment of its own.
 */
export const lastCourseOf = (totals: ApiResult<CourseTotals>): string | undefined =>
  totals.ok
    ? (totals.data.lastUnfinishedCourseId ??
      totals.data.recent.find(({ percent, added }) => percent !== null || (added ?? 0) > 0)?.id)
    : undefined;
