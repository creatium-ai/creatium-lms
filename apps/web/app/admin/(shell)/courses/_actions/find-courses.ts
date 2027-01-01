import 'server-only';
import { CourseListQuery } from '@open-lms/contracts';
import { fetchCourses } from '../../../../_api/courses';
import { NOTHING, PICK_LIMIT, searchFor, startFor, type Found } from '../../people/_pick/find';

export interface CoursePick {
  id: string;
  title: string;
  published: boolean;
  createdAt?: string;
}

const CourseSearch = CourseListQuery.shape.search.unwrap();
const CourseCursor = CourseListQuery.shape.cursor.unwrap();

/** A page of courses whose title holds the text, or the first ones before anything is typed. */
export async function findCourses(
  text: unknown,
  after: unknown,
  only: { published?: true } = {},
): Promise<Found<CoursePick>> {
  const search = searchFor(CourseSearch, text);
  if (search === null) {
    return NOTHING;
  }
  const start = startFor(CourseCursor, after);
  if (start === null) {
    return { kind: 'failed' };
  }
  const query = new URLSearchParams({
    ...(search.q === undefined ? {} : { search: search.q }),
    ...start,
    ...(only.published && { published: 'true' }),
    limit: String(PICK_LIMIT),
  });
  const answer = await fetchCourses(query.toString());
  if (!answer.ok) {
    return { kind: 'failed' };
  }
  const items = answer.data.items.map(({ id, title, published, createdAt }) => ({
    id,
    title,
    published,
    createdAt,
  }));
  return { kind: 'found', items, next: answer.data.nextCursor };
}
