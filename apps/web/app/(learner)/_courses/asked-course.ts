import 'server-only';
import type { ApiResult } from '../../_api/call';
import type { MyCourseList } from '../../_api/my-course';
import { lastCourseOf } from '../_home/last-course';
import { loadTotals } from '../_learning/load';
import { currentTheme } from '../_themes/current';

/**
 * The course the list opens on, as the home does: the one in the address, else the one kept in the
 * account, else for a theme with totals the one they were in last.
 */
export async function askedCourse(
  inAddress: string | string[] | undefined,
  reading: Promise<ApiResult<MyCourseList>>,
): Promise<string | null> {
  if (typeof inAddress === 'string') {
    return inAddress;
  }
  const { showsTotals } = await currentTheme();
  // Started before the list is here, so a person who picked none does not wait longer.
  const adding = showsTotals ? loadTotals() : undefined;
  const list = await reading;
  const kept = list.ok ? list.data.activeCourseId : null;
  return kept ?? (adding && lastCourseOf(await adding)) ?? null;
}
