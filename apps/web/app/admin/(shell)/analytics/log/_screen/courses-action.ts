'use server';

import { ReportCourseListQuery } from '@open-lms/contracts';
import { fetchReportCourses } from '../../../../../_api/courses';
import { NOTHING, PICK_LIMIT, searchFor, startFor, type Found } from '../../../people/_pick/find';

export interface ReportCoursePick {
  id: string;
  title: string;
}

const { search: Search, cursor: Cursor } = ReportCourseListQuery.shape;

/** A page of the courses this person may report on, whose title holds the text. */
export async function findReportCourses(
  text: unknown,
  after: unknown,
): Promise<Found<ReportCoursePick>> {
  // A server action: both arguments are untrusted input.
  const asked = searchFor(Search.unwrap(), text);
  if (asked === null) {
    return NOTHING;
  }
  const start = startFor(Cursor.unwrap(), after);
  if (start === null) {
    return { kind: 'failed' };
  }
  const query = new URLSearchParams({
    ...(asked.q === undefined ? {} : { search: asked.q }),
    ...start,
    limit: String(PICK_LIMIT),
  });
  const answer = await fetchReportCourses(query.toString());
  return answer.ok
    ? {
        kind: 'found',
        items: answer.data.items.map(({ id, title }) => ({ id, title })),
        next: answer.data.nextCursor,
      }
    : { kind: 'failed' };
}
